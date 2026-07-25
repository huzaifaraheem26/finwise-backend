/**
 * ResetPin model.
 * ---------------
 * A short-lived, single-use 6-digit PIN for password-reset-by-email.
 *
 * Security notes:
 *  - `pin` stores a bcrypt HASH of the code, never the plaintext digits, so a
 *    database leak doesn't expose usable reset codes.
 *  - `expiresAt` is enforced two ways: checked in the controller (so we can
 *    return a friendly "PIN expired" message) AND by a MongoDB TTL index that
 *    physically deletes the document shortly after it lapses.
 *  - `used` flips to true the moment a PIN successfully resets a password, so
 *    a code can never be replayed.
 *
 * We keep at most one active PIN per email: request/resend delete prior PINs
 * for that address before inserting a fresh one.
 */
const mongoose = require('mongoose');

const resetPinSchema = new mongoose.Schema(
  {
    // Normalised (lowercased/trimmed) email the PIN was issued for.
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    // bcrypt hash of the 6-digit PIN — NOT the plaintext.
    pin: { type: String, required: true },
    // Absolute expiry instant (now + 15 min). Also drives the TTL index below.
    expiresAt: { type: Date, required: true },
    // Single-use guard.
    used: { type: Boolean, default: false },
    // Small abuse guard: how many wrong attempts have been made against this PIN.
    attempts: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// TTL index: Mongo deletes the doc once `expiresAt` passes (expireAfterSeconds: 0
// means "expire exactly at the date stored in this field"). Housekeeping only —
// the controller still checks expiry explicitly for a clean error message.
resetPinSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('ResetPin', resetPinSchema);
