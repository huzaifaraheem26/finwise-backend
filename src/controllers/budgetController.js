/**
 * Budget controller. Each budget is joined with live spending computed from
 * the user's expense transactions in the same category.
 */
const Budget = require('../models/Budget');
const Transaction = require('../models/Transaction');
const { asyncHandler, ApiError } = require('../middleware/error');
const { validateBudget } = require('../utils/validators');
const { emitToUser } = require('../services/socketService');

/** Sum expenses per category for a user in one aggregation, returned as a map. */
async function spendingByCategory(uid) {
  const rows = await Transaction.aggregate([
    { $match: { userId: uid, type: 'expense' } },
    { $group: { _id: '$category', spent: { $sum: '$amount' } } },
  ]);
  return rows.reduce((map, r) => { map[r._id] = r.spent; return map; }, {});
}

/** GET /api/budgets — all budgets with current spending + percentage. */
exports.list = asyncHandler(async (req, res) => {
  const [budgets, spending] = await Promise.all([
    Budget.find({ userId: req.user.uid }).sort({ createdAt: -1 }),
    spendingByCategory(req.user.uid),
  ]);

  res.json({
    success: true,
    data: budgets.map((b) => {
      const spent = spending[b.category] || 0;
      return {
        ...b.toClient(),
        spent,
        remaining: Math.max(b.amount - spent, 0),
        percentage: b.amount ? Math.round((spent / b.amount) * 100) : 0,
      };
    }),
  });
});

/** POST /api/budgets */
exports.create = asyncHandler(async (req, res) => {
  const errors = validateBudget(req.body);
  if (errors.length) throw new ApiError(400, errors.join('; '));

  const budget = await Budget.create({
    userId: req.user.uid,
    category: req.body.category,
    amount: req.body.amount,
    period: req.body.period || 'monthly',
    startDate: req.body.startDate || new Date(),
    endDate: req.body.endDate,
    notifications: req.body.notifications !== false,
  });

  emitToUser(req.user.uid, 'budget:created', budget.toClient());
  res.status(201).json({ success: true, message: 'Budget created', data: budget.toClient() });
});

/** PUT /api/budgets/:id */
exports.update = asyncHandler(async (req, res) => {
  const errors = validateBudget(req.body, { partial: true });
  if (errors.length) throw new ApiError(400, errors.join('; '));

  const budget = await Budget.findOneAndUpdate(
    { _id: req.params.id, userId: req.user.uid },
    req.body,
    { new: true, runValidators: true }
  );
  if (!budget) throw new ApiError(404, 'Budget not found');

  emitToUser(req.user.uid, 'budget:updated', budget.toClient());
  res.json({ success: true, message: 'Budget updated', data: budget.toClient() });
});

/** DELETE /api/budgets/:id */
exports.remove = asyncHandler(async (req, res) => {
  const budget = await Budget.findOneAndDelete({ _id: req.params.id, userId: req.user.uid });
  if (!budget) throw new ApiError(404, 'Budget not found');

  emitToUser(req.user.uid, 'budget:deleted', { id: req.params.id });
  res.json({ success: true, message: 'Budget deleted' });
});

/** GET /api/budgets/alerts — budgets currently at >=80% or >=100%. */
exports.alerts = asyncHandler(async (req, res) => {
  const [budgets, spending] = await Promise.all([
    Budget.find({ userId: req.user.uid }),
    spendingByCategory(req.user.uid),
  ]);

  const alerts = [];
  budgets.forEach((b) => {
    const spent = spending[b.category] || 0;
    const pct = b.amount ? (spent / b.amount) * 100 : 0;
    if (pct >= 80) {
      alerts.push({
        category: b.category,
        amount: b.amount,
        spent,
        percentage: Math.round(pct),
        level: pct >= 100 ? 'critical' : 'warning',
      });
    }
  });

  res.json({ success: true, data: alerts });
});
