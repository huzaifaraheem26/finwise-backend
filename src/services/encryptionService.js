/**
 * encryptionService.js
 * ---------------------
 * AES encryption/decryption for sensitive string fields (e.g. transaction
 * descriptions) using crypto-js.
 *
 * DESIGN NOTE (important for the viva):
 *   We deliberately DO NOT encrypt `amount`. Analytics, summaries and budget
 *   spending all rely on MongoDB aggregation ($sum / $group over amount).
 *   Encrypting it to a ciphertext string would make DB-side math impossible
 *   and force every calculation into application memory. So numeric fields
 *   stay numeric; only free-text fields (description) are encrypted at rest.
 *
 * If ENCRYPTION_KEY is missing we fall back to identity (no-op) so the app
 * still boots in development — a warning is logged once at startup.
 */

const CryptoJS = require('crypto-js');

const KEY = process.env.ENCRYPTION_KEY || '';
const ENABLED = KEY.length >= 16;

if (!ENABLED) {
  // eslint-disable-next-line no-console
  console.warn(
    '[encryption] ENCRYPTION_KEY missing or too short (<16 chars). ' +
      'Sensitive fields will be stored as plain text. Set ENCRYPTION_KEY to enable.'
  );
}

// A stable marker lets us detect already-encrypted values and avoid
// double-encrypting / failing to decrypt legacy plain text.
const PREFIX = 'enc::';

/**
 * Encrypt a string. Returns the input unchanged when encryption is disabled
 * or the value is empty/non-string.
 * @param {string} plain
 * @returns {string}
 */
function encrypt(plain) {
  if (!ENABLED || plain == null || plain === '') return plain;
  const text = String(plain);
  const cipher = CryptoJS.AES.encrypt(text, KEY).toString();
  return PREFIX + cipher;
}

/**
 * Decrypt a value produced by encrypt(). If the value isn't our ciphertext
 * (e.g. legacy plain text or encryption disabled), it's returned as-is.
 * @param {string} value
 * @returns {string}
 */
function decrypt(value) {
  if (value == null || value === '') return value;
  const text = String(value);
  if (!text.startsWith(PREFIX)) return text; // not encrypted — return raw
  if (!ENABLED) return text; // can't decrypt without a key
  try {
    const bytes = CryptoJS.AES.decrypt(text.slice(PREFIX.length), KEY);
    const plain = bytes.toString(CryptoJS.enc.Utf8);
    return plain || text;
  } catch (_err) {
    return text; // corrupt/wrong key — fail soft
  }
}

module.exports = { encrypt, decrypt, isEnabled: () => ENABLED };
