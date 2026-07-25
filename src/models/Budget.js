/**
 * Budget model.
 * A spending cap for a category over a period. Current spending is computed
 * on read by aggregating matching transactions — never stored here, so it
 * can't drift out of sync.
 */
const mongoose = require('mongoose');
const { BUDGET_PERIODS } = require('../utils/constants');

const budgetSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    category: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0 },
    period: { type: String, enum: BUDGET_PERIODS, default: 'monthly' },
    startDate: { type: Date, default: Date.now },
    endDate: { type: Date },
    notifications: { type: Boolean, default: true },
    // Tracks which alert threshold we've already emailed for, so we don't
    // spam the user every time they add a transaction (see budgetController).
    lastAlertLevel: { type: Number, default: 0 }, // 0 | 80 | 100
  },
  { timestamps: true }
);

budgetSchema.index({ userId: 1, category: 1 });

/** Serialise for API responses with a stable `id`. */
budgetSchema.methods.toClient = function toClient() {
  return {
    id: this._id.toString(),
    category: this.category,
    amount: this.amount,
    period: this.period,
    startDate: this.startDate,
    endDate: this.endDate,
    notifications: this.notifications,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

module.exports = mongoose.model('Budget', budgetSchema);
