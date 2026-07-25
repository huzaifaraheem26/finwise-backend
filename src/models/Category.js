/**
 * Category model.
 * Ships with global defaults (userId = null, isCustom = false) and lets each
 * user add their own (userId set, isCustom = true).
 */
const mongoose = require('mongoose');
const { TRANSACTION_TYPES } = require('../utils/constants');

const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    icon: { type: String, default: 'category' }, // Material Symbols name
    color: { type: String, default: '#76ABAE' },
    type: { type: String, enum: TRANSACTION_TYPES, required: true },
    isCustom: { type: Boolean, default: false },
    // null for built-in categories shared by everyone; set for user-created.
    userId: { type: String, default: null, index: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Category', categorySchema);
