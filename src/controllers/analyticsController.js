/**
 * Analytics controller. All figures are computed with MongoDB aggregation
 * over the authenticated user's transactions, scoped by date where relevant.
 */
const Transaction = require('../models/Transaction');
const { asyncHandler } = require('../middleware/error');
const { predictNextMonth } = require('../services/predictionService');

/**
 * GET /api/analytics/monthly?year=2024&month=12
 * Income vs expense totals for a given month, plus a per-day series.
 */
exports.monthly = asyncHandler(async (req, res) => {
  const now = new Date();
  const year = parseInt(req.query.year, 10) || now.getUTCFullYear();
  const month = parseInt(req.query.month, 10) || now.getUTCMonth() + 1; // 1-12
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));

  const rows = await Transaction.aggregate([
    { $match: { userId: req.user.uid, date: { $gte: start, $lt: end } } },
    {
      $group: {
        _id: { day: { $dayOfMonth: '$date' }, type: '$type' },
        total: { $sum: '$amount' },
      },
    },
  ]);

  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const series = Array.from({ length: daysInMonth }, (_, i) => ({ day: i + 1, income: 0, expense: 0 }));
  let totalIncome = 0;
  let totalExpense = 0;
  rows.forEach((r) => {
    const bucket = series[r._id.day - 1];
    if (r._id.type === 'income') { bucket.income = r.total; totalIncome += r.total; }
    else { bucket.expense = r.total; totalExpense += r.total; }
  });

  res.json({
    success: true,
    data: {
      year, month, totalIncome, totalExpense,
      net: totalIncome - totalExpense,
      series,
    },
  });
});

/**
 * GET /api/analytics/categories?period=month|year|all
 * Expense breakdown by category with percentage of total.
 */
exports.categories = asyncHandler(async (req, res) => {
  const period = req.query.period || 'month';
  const match = { userId: req.user.uid, type: 'expense' };

  if (period !== 'all') {
    const now = new Date();
    const start = period === 'year'
      ? new Date(Date.UTC(now.getUTCFullYear(), 0, 1))
      : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    match.date = { $gte: start };
  }

  const rows = await Transaction.aggregate([
    { $match: match },
    { $group: { _id: '$category', total: { $sum: '$amount' }, count: { $sum: 1 } } },
    { $sort: { total: -1 } },
  ]);

  const grand = rows.reduce((s, r) => s + r.total, 0);
  res.json({
    success: true,
    data: {
      total: grand,
      categories: rows.map((r) => ({
        category: r._id,
        total: r.total,
        count: r.count,
        percentage: grand ? Math.round((r.total / grand) * 100) : 0,
      })),
    },
  });
});

/**
 * GET /api/analytics/daily?days=30
 * Daily spending totals for the last N days (line chart), zero-filled.
 */
exports.daily = asyncHandler(async (req, res) => {
  const days = Math.min(parseInt(req.query.days, 10) || 30, 365);
  const end = new Date();
  const start = new Date();
  start.setUTCDate(start.getUTCDate() - (days - 1));
  start.setUTCHours(0, 0, 0, 0);

  const rows = await Transaction.aggregate([
    { $match: { userId: req.user.uid, date: { $gte: start } } },
    {
      $group: {
        _id: { d: { $dateToString: { format: '%Y-%m-%d', date: '$date' } }, type: '$type' },
        total: { $sum: '$amount' },
      },
    },
  ]);

  // Build a zero-filled map of every day in range.
  const map = {};
  for (let i = 0; i < days; i++) {
    const d = new Date(start);
    d.setUTCDate(start.getUTCDate() + i);
    map[d.toISOString().slice(0, 10)] = { date: d.toISOString().slice(0, 10), income: 0, expense: 0 };
  }
  rows.forEach((r) => {
    const bucket = map[r._id.d];
    if (!bucket) return;
    if (r._id.type === 'income') bucket.income = r.total;
    else bucket.expense = r.total;
  });

  res.json({ success: true, data: Object.values(map) });
});

/**
 * GET /api/analytics/prediction
 * Bonus: next-month spending forecast via moving average of prior months.
 */
exports.prediction = asyncHandler(async (req, res) => {
  const rows = await Transaction.aggregate([
    { $match: { userId: req.user.uid, type: 'expense' } },
    {
      $group: {
        _id: { y: { $year: '$date' }, m: { $month: '$date' } },
        total: { $sum: '$amount' },
      },
    },
    { $sort: { '_id.y': 1, '_id.m': 1 } },
  ]);

  const monthlyTotals = rows.map((r) => r.total);
  res.json({ success: true, data: predictNextMonth(monthlyTotals) });
});
