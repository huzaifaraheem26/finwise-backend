/**
 * Transaction model.
 *
 * Design note (FYP viva-relevant): `amount` is stored as a Number, NOT
 * encrypted. Every analytics/summary/budget endpoint depends on MongoDB
 * aggregation ($sum/$group) over amount, which is impossible on an
 * encrypted string. `description` is encrypted at rest via
 * encryptionService (see pre-save hook in the controller layer) since it
 * never needs to be aggregated. This is the standard trade-off between
 * queryability and field-level encryption.
 */
const mongoose = require('mongoose');
const { TRANSACTION_TYPES } = require('../utils/constants');
const { encrypt, decrypt } = require('../services/encryptionService');

const transactionSchema = new mongoose.Schema(
  {
    // Firebase UID of the owner — every query is scoped by this for isolation.
    userId: { type: String, required: true, index: true },
    type: { type: String, enum: TRANSACTION_TYPES, required: true },
    amount: { type: Number, required: true, min: 0 },
    category: { type: String, required: true, trim: true },
    // Stored encrypted (ciphertext string). Decrypted on read in the controller.
    description: { type: String, default: '' },
    date: { type: Date, required: true, default: Date.now, index: true },
    wallet: { type: String, default: 'Cash' },
    recurring: { type: Boolean, default: false },
    tags: { type: [String], default: [] },
  },
  { timestamps: true }
);

// Compound index for the most common access pattern: a user's transactions by date.
transactionSchema.index({ userId: 1, date: -1 });

// Encrypt the free-text description at rest before every save.
transactionSchema.pre('save', function encryptDescription(next) {
  if (this.isModified('description') && this.description) {
    this.description = encrypt(this.description);
  }
  next();
});

// Same for atomic updates (findOneAndUpdate) that touch description.
transactionSchema.pre('findOneAndUpdate', function encryptUpdateDescription(next) {
  const update = this.getUpdate() || {};
  if (update.description != null) {
    update.description = encrypt(update.description);
    this.setUpdate(update);
  } else if (update.$set && update.$set.description != null) {
    update.$set.description = encrypt(update.$set.description);
    this.setUpdate(update);
  }
  next();
});

/**
 * Serialise for the API response. Decrypts the description and exposes a
 * stable `id` field instead of Mongo's `_id`.
 */
transactionSchema.methods.toClient = function toClient() {
  return {
    id: this._id.toString(),
    type: this.type,
    amount: this.amount,
    category: this.category,
    description: decrypt(this.description),
    date: this.date,
    wallet: this.wallet,
    recurring: this.recurring,
    tags: this.tags,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

module.exports = mongoose.model('Transaction', transactionSchema);
