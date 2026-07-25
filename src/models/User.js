/**
 * User model.
 * One document per Firebase-authenticated user. `firebaseUid` is the
 * canonical identity key that every other collection references.
 */
const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    firebaseUid: { type: String, required: true, unique: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    displayName: { type: String, trim: true, default: '' },
    photoURL: { type: String, default: '' },
    // Denormalised prefs so the frontend can round-trip settings without extra collections.
    preferences: {
      currency: { type: String, default: 'PKR' },
      emailAlerts: { type: Boolean, default: true },
    },
  },
  { timestamps: true } // adds createdAt + updatedAt
);

/** Serialise for API responses. Never leaks internal Mongo fields. */
userSchema.methods.toClient = function toClient() {
  return {
    id: this._id.toString(),
    firebaseUid: this.firebaseUid,
    email: this.email,
    displayName: this.displayName,
    photoURL: this.photoURL,
    preferences: this.preferences,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

module.exports = mongoose.model('User', userSchema);
