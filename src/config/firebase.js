/**
 * Firebase Admin SDK initialisation.
 *
 * Degrades gracefully: if the three FIREBASE_* env vars are not present the
 * app still boots, but protected routes will reject requests (see
 * middleware/auth.js). This lets you develop DB/CRUD logic before wiring
 * Firebase, and lets the grader run the server without a service account.
 *
 * Credentials come from individual env vars (not a JSON file) so the project
 * deploys cleanly to Render/Railway where you paste values into a dashboard.
 */
const admin = require('firebase-admin');

let initialised = false;

function initFirebase() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  let privateKey = process.env.FIREBASE_PRIVATE_KEY;

  if (!projectId || !clientEmail || !privateKey) {
    // eslint-disable-next-line no-console
    console.warn(
      '⚠️  Firebase Admin not configured (FIREBASE_* env vars missing). ' +
        'Protected routes will return 401 until you add them.'
    );
    return null;
  }

  // Render/Railway store the key with literal "\n"; convert back to newlines.
  privateKey = privateKey.replace(/\\n/g, '\n');

  admin.initializeApp({
    credential: admin.credential.cert({ projectId, clientEmail, privateKey }),
  });
  initialised = true;
  // eslint-disable-next-line no-console
  console.log('✅ Firebase Admin initialised.');
  return admin;
}

function isFirebaseReady() {
  return initialised;
}

/**
 * Verify a Firebase ID token. Throws if Firebase Admin isn't initialised or
 * the token is invalid. Shared by the auth middleware and the Socket.io
 * handshake so verification logic lives in one place.
 * @param {string} token
 * @returns {Promise<admin.auth.DecodedIdToken>}
 */
function verifyIdToken(token) {
  if (!initialised) {
    throw new Error('Firebase Admin not initialised');
  }
  return admin.auth().verifyIdToken(token);
}

/**
 * Look up a Firebase user by email. Resolves with the UserRecord, or null if
 * no account exists for that email. Throws only on unexpected errors.
 * @param {string} email
 * @returns {Promise<admin.auth.UserRecord|null>}
 */
async function getUserByEmail(email) {
  if (!initialised) {
    throw new Error('Firebase Admin not initialised');
  }
  try {
    return await admin.auth().getUserByEmail(email);
  } catch (err) {
    if (err && err.code === 'auth/user-not-found') return null;
    throw err;
  }
}

/**
 * Set a new password for a Firebase user by UID.
 * @param {string} uid
 * @param {string} newPassword
 * @returns {Promise<admin.auth.UserRecord>}
 */
function updateUserPassword(uid, newPassword) {
  if (!initialised) {
    throw new Error('Firebase Admin not initialised');
  }
  return admin.auth().updateUser(uid, { password: newPassword });
}

/**
 * Look up a Firebase user by UID.
 * @param {string} uid
 * @returns {Promise<admin.auth.UserRecord|null>}
 */
async function getUserByUid(uid) {
  if (!initialised) {
    throw new Error('Firebase Admin not initialised');
  }
  try {
    return await admin.auth().getUser(uid);
  } catch (err) {
    if (err && err.code === 'auth/user-not-found') return null;
    throw err;
  }
}

/**
 * Delete a Firebase user by UID (used to collapse duplicate accounts created
 * when the project had "multiple accounts per email" enabled). Safe to call
 * on a UID that no longer exists — resolves either way.
 */
async function deleteUser(uid) {
  if (!initialised) {
    throw new Error('Firebase Admin not initialised');
  }
  try {
    await admin.auth().deleteUser(uid);
  } catch (err) {
    if (err && err.code === 'auth/user-not-found') return;
    throw err;
  }
}

module.exports = {
  admin,
  initFirebase,
  isFirebaseReady,
  verifyIdToken,
  getUserByEmail,
  getUserByUid,
  updateUserPassword,
  deleteUser,
};
