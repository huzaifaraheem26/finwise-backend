/**
 * Auth controller
 * -----------------------------------------------------------------------------
 * The frontend authenticates with Firebase (Email/Password + Google) and
 * receives a Firebase ID token. It sends that token here so the backend can:
 *   1. Verify it (done by the auth middleware before this controller runs).
 *   2. Upsert a matching User document in MongoDB (our own source of truth).
 *
 * There is no password handling on the backend — Firebase owns credentials.
 */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const ResetPin = require('../models/ResetPin');
const { asyncHandler, ApiError } = require('../middleware/error');
const { isFirebaseReady, getUserByEmail, getUserByUid, updateUserPassword, deleteUser } = require('../config/firebase');
const { sendPinEmail } = require('../services/emailService');

/* ---------- Password-reset-by-PIN configuration ---------- */
const PIN_TTL_MINUTES = 15; // PIN lifetime
const PIN_MAX_ATTEMPTS = 5; // wrong guesses before a PIN is burned
const BCRYPT_ROUNDS = 10;

/** Normalise an email for consistent lookups/storage. */
function normEmail(email) {
  return String(email || '').trim().toLowerCase();
}

/** Cryptographically-strong 6-digit PIN as a zero-padded string ("000000"–"999999"). */
function generatePin() {
  // randomInt is uniform and avoids modulo bias.
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

/** Basic RFC-ish email shape check — mirrors the frontend's `type=email`. */
function looksLikeEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/**
 * Issue a fresh PIN for `email`: hash it, replace any existing PINs for that
 * address, persist with a 15-minute expiry, and email the plaintext PIN.
 * Shared by request-pin and resend-pin (identical behaviour per the spec —
 * both delete the old PIN and send a new one).
 * @throws {ApiError} 503 if Firebase/email unavailable; propagates send errors.
 */
async function issuePin(email, displayName) {
  const pin = generatePin();
  const pinHash = await bcrypt.hash(pin, BCRYPT_ROUNDS);
  const expiresAt = new Date(Date.now() + PIN_TTL_MINUTES * 60 * 1000);

  // One active PIN per email: drop any prior codes before inserting the new one.
  await ResetPin.deleteMany({ email });
  await ResetPin.create({ email, pin: pinHash, expiresAt, used: false, attempts: 0 });

  // Send AFTER persisting so a send failure never leaves us without a record,
  // and so we can surface a clean "failed to send" without a usable PIN leaking.
  await sendPinEmail({ to: email, pin, displayName, expiryMins: PIN_TTL_MINUTES });
}

/**
 * POST /api/auth/request-pin   (also backs resend-pin)
 * Body: { email }
 * Verifies the account exists in Firebase, then issues + emails a PIN.
 *
 * Note: we DO reveal whether an account exists ("No account found…") because
 * the spec's error table requires that exact message. If account enumeration
 * is a concern, switch to a generic success response for unknown emails.
 */
const requestPin = asyncHandler(async (req, res) => {
  const email = normEmail(req.body.email);

  if (!email || !looksLikeEmail(email)) {
    throw new ApiError(400, 'Please enter a valid email address');
  }
  if (!isFirebaseReady()) {
    throw new ApiError(503, 'Server auth not configured. Add FIREBASE_* env vars.');
  }

  const fbUser = await getUserByEmail(email);
  if (!fbUser) {
    throw new ApiError(404, 'No account found with this email');
  }

  try {
    await issuePin(email, fbUser.displayName);
  } catch (err) {
    if (err && err.code === 'EMAIL_NOT_CONFIGURED') {
      throw new ApiError(503, 'Email service is not configured on the server. Contact support.');
    }
    // Surface Gmail's SMTP error class so the frontend can hint at the real cause.
    // eslint-disable-next-line no-console
    console.error(`[auth] PIN email send failed: code=${err.code} message=${err.message}`);
    const hint =
      err.code === 'EAUTH'
        ? 'Server email credentials rejected by provider.'
        : err.code === 'ETIMEDOUT' || err.code === 'ECONNECTION' || err.code === 'ESOCKET'
        ? 'Could not reach email server. Please try again in a moment.'
        : 'Failed to send email. Please try again.';
    throw new ApiError(502, hint);
  }

  res.json({ success: true, message: 'A 6-digit PIN has been sent to your email.' });
});

/**
 * POST /api/auth/reset-password
 * Body: { email, pin, newPassword }
 * Verifies the PIN (exists / not used / not expired / matches), marks it used,
 * and updates the Firebase password.
 */
const resetPassword = asyncHandler(async (req, res) => {
  const email = normEmail(req.body.email);
  const pin = String(req.body.pin || '').trim();
  const newPassword = String(req.body.newPassword || '');

  if (!email || !looksLikeEmail(email)) {
    throw new ApiError(400, 'Please enter a valid email address');
  }
  if (!/^\d{6}$/.test(pin)) {
    throw new ApiError(400, 'Invalid PIN. Please try again');
  }
  if (newPassword.length < 6) {
    throw new ApiError(400, 'Password must be at least 6 characters');
  }
  if (!isFirebaseReady()) {
    throw new ApiError(503, 'Server auth not configured. Add FIREBASE_* env vars.');
  }

  // Newest matching PIN for this email.
  const record = await ResetPin.findOne({ email }).sort({ createdAt: -1 });
  if (!record) {
    throw new ApiError(400, 'Invalid PIN. Please try again');
  }
  if (record.used) {
    throw new ApiError(400, 'PIN already used. Request a new one');
  }
  if (record.expiresAt.getTime() < Date.now()) {
    await ResetPin.deleteOne({ _id: record._id });
    throw new ApiError(400, 'PIN expired. Request a new one');
  }
  if (record.attempts >= PIN_MAX_ATTEMPTS) {
    await ResetPin.deleteOne({ _id: record._id });
    throw new ApiError(400, 'Too many incorrect attempts. Request a new one');
  }

  const matches = await bcrypt.compare(pin, record.pin);
  if (!matches) {
    record.attempts += 1;
    await record.save();
    throw new ApiError(400, 'Invalid PIN. Please try again');
  }

  // Look up the Firebase account and set the new password.
  const fbUser = await getUserByEmail(email);
  if (!fbUser) {
    throw new ApiError(404, 'No account found with this email');
  }

  await updateUserPassword(fbUser.uid, newPassword);

  // Burn the PIN so it can't be replayed, then clean up.
  record.used = true;
  await record.save();
  await ResetPin.deleteMany({ email });

  res.json({ success: true, message: 'Password updated. You can now sign in with your new password.' });
});

/**
 * POST /api/auth/resend-pin
 * Body: { email }
 * Same behaviour as request-pin: delete the old PIN, generate + email a new one.
 */
const resendPin = requestPin;

/**
 * POST /api/auth/verify
 * The auth middleware has already verified the token and attached req.user
 * (the decoded Firebase token). Here we sync a User record and return it.
 */
exports.verify = asyncHandler(async (req, res) => {
  const { uid, email, name, picture } = req.user;
  const normalizedEmail = normEmail(email);

  // Upsert: create on first login, otherwise return the existing record.
  // We only overwrite fields Firebase is authoritative about (email/photo)
  // and never clobber a displayName the user later customised on our side.
  let user = await User.findOne({ firebaseUid: uid });

  if (!user && normalizedEmail) {
    // No record for this UID, but a record with the same email may already
    // exist from a prior sign-up (typically: user created the account with
    // email/password, then later signed in with Google — Firebase may issue
    // a different UID if the project is misconfigured, or after account
    // linking the provider UID changes). Adopt the existing record onto
    // this UID instead of creating a duplicate, so all the user's
    // transactions/budgets/goals stay attached to them.
    user = await User.findOne({ email: normalizedEmail });
    if (user) {
      user.firebaseUid = uid;
      if (picture && !user.photoURL) user.photoURL = picture;
      await user.save();
    }
  }

  if (!user) {
    user = await User.create({
      firebaseUid: uid,
      email: normalizedEmail,
      displayName: name || (normalizedEmail ? normalizedEmail.split('@')[0] : 'User'),
      photoURL: picture || '',
    });
  } else {
    // Keep email/photo fresh from the identity provider.
    let dirty = false;
    if (normalizedEmail && user.email !== normalizedEmail) { user.email = normalizedEmail; dirty = true; }
    if (picture && user.photoURL !== picture) { user.photoURL = picture; dirty = true; }
    if (dirty) await user.save();
  }

  res.json({
    success: true,
    message: 'Token verified',
    data: user.toClient(),
  });
});

// Password-reset-by-PIN endpoints.
exports.requestPin = requestPin;
exports.resetPassword = resetPassword;
exports.resendPin = resendPin;

/**
 * POST /api/auth/link-google
 * Called by the client immediately after a successful Google sign-in when the
 * email matches an account that already has a password credential.
 *
 * Firebase may have created a second UID for the Google login (if the project
 * was ever configured with "multiple accounts per email"). If it did, we:
 *   1. move our Mongo User record onto the ORIGINAL (email/password) UID,
 *   2. delete the duplicate Google-only Firebase account,
 * so future logins with EITHER method resolve to the same identity and
 * email/password login keeps working.
 *
 * Requires a valid Firebase ID token in Authorization (middleware/auth.js).
 * The token's UID is treated as the caller; we NEVER take a UID from the body.
 */
exports.linkGoogle = asyncHandler(async (req, res) => {
  if (!isFirebaseReady()) {
    throw new ApiError(503, 'Server auth not configured. Add FIREBASE_* env vars.');
  }

  const callerUid = req.user.uid;
  const email = normEmail(req.user.email);
  if (!email) throw new ApiError(400, 'Token has no email claim');

  const caller = await getUserByUid(callerUid);
  if (!caller) throw new ApiError(404, 'Firebase user not found');

  // Every Firebase account that shares this email address.
  // getUserByEmail() only returns one — for the duplicate case we need to
  // check both the caller and the "canonical" record.
  const canonical = await getUserByEmail(email);
  if (!canonical || canonical.uid === callerUid) {
    // Already single-account: nothing to link. Make sure our Mongo record
    // is attached to this UID and return.
    await User.findOneAndUpdate(
      { email },
      { $set: { firebaseUid: callerUid } },
      { new: true }
    );
    return res.json({ success: true, linked: false, message: 'No linking needed' });
  }

  // Two Firebase accounts share the email. Prefer the one that has a
  // password provider (that's the account the user originally signed up with
  // and expects to keep logging into with email + password).
  const callerHasPassword = (caller.providerData || []).some((p) => p.providerId === 'password');
  const canonicalHasPassword = (canonical.providerData || []).some((p) => p.providerId === 'password');

  let keepUid;
  let dropUid;
  if (canonicalHasPassword && !callerHasPassword) {
    keepUid = canonical.uid; dropUid = callerUid;
  } else if (callerHasPassword && !canonicalHasPassword) {
    keepUid = callerUid; dropUid = canonical.uid;
  } else {
    // Both or neither have a password provider — keep the older account
    // (lower creationTime) so pre-existing app data wins.
    const callerCreated = Number(caller.metadata?.creationTime ? Date.parse(caller.metadata.creationTime) : 0);
    const canonicalCreated = Number(canonical.metadata?.creationTime ? Date.parse(canonical.metadata.creationTime) : 0);
    if (canonicalCreated && (!callerCreated || canonicalCreated <= callerCreated)) {
      keepUid = canonical.uid; dropUid = callerUid;
    } else {
      keepUid = callerUid; dropUid = canonical.uid;
    }
  }

  // Point the Mongo user at the surviving UID (adopts data if the doc was on
  // the other UID). Guaranteed one row per email by our own schema use.
  await User.findOneAndUpdate(
    { email },
    { $set: { firebaseUid: keepUid } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  // Remove the duplicate Firebase account. This is destructive in Firebase
  // but reversible on our side (the user simply signs in with the surviving
  // provider). We only delete after the Mongo record is safely repointed.
  await deleteUser(dropUid);

  res.json({
    success: true,
    linked: true,
    keptUid: keepUid,
    droppedUid: dropUid,
    message: 'Accounts merged. Sign in with either email/password or Google.',
  });
});
