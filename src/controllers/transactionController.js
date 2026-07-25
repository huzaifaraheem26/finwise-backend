/**
 * Transaction controller.
 * All queries are scoped to req.user.uid so users only ever see their own data.
 */
const Transaction = require('../models/Transaction');
const { asyncHandler, ApiError } = require('../middleware/error');
const { buildTransactionQuery, paginate } = require('../utils/helpers');
const { validateTransaction } = require('../utils/validators');
const csvService = require('../services/csvService');
const emailService = require('../services/emailService');
const Budget = require('../models/Budget');
const { emitToUser } = require('../services/socketService');
const fs = require('fs');

/**
 * GET /api/transactions
 * Query: page, limit, category, type, startDate, endDate, search
 */
exports.list = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paginate(req.query);
  const query = buildTransactionQuery(req.user.uid, req.query);

  const [items, total] = await Promise.all([
    Transaction.find(query).sort({ date: -1, createdAt: -1 }).skip(skip).limit(limit),
    Transaction.countDocuments(query),
  ]);

  res.json({
    success: true,
    data: items.map((t) => t.toClient()),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

/** POST /api/transactions */
exports.create = asyncHandler(async (req, res) => {
  const errors = validateTransaction(req.body);
  if (errors.length) throw new ApiError(400, errors.join('; '));

  const tx = await Transaction.create({
    userId: req.user.uid,
    type: req.body.type,
    amount: req.body.amount,
    category: req.body.category,
    description: req.body.description || '',
    date: req.body.date || new Date(),
    wallet: req.body.wallet || 'Cash',
    recurring: !!req.body.recurring,
    tags: Array.isArray(req.body.tags) ? req.body.tags : [],
  });

  // Real-time: tell every open tab/device for this user.
  emitToUser(req.user.uid, 'transaction:created', tx.toClient());

  // Fire budget alert check in the background (never blocks the response).
  checkBudgetAlerts(req.user.uid, tx).catch((e) => console.error('[budget-alert]', e.message));

  res.status(201).json({ success: true, message: 'Transaction created', data: tx.toClient() });
});

/** PUT /api/transactions/:id */
exports.update = asyncHandler(async (req, res) => {
  const errors = validateTransaction(req.body, { partial: true });
  if (errors.length) throw new ApiError(400, errors.join('; '));

  const tx = await Transaction.findOneAndUpdate(
    { _id: req.params.id, userId: req.user.uid }, // ownership enforced in the filter
    req.body,
    { new: true, runValidators: true }
  );
  if (!tx) throw new ApiError(404, 'Transaction not found');

  emitToUser(req.user.uid, 'transaction:updated', tx.toClient());
  res.json({ success: true, message: 'Transaction updated', data: tx.toClient() });
});

/** DELETE /api/transactions/:id */
exports.remove = asyncHandler(async (req, res) => {
  const tx = await Transaction.findOneAndDelete({ _id: req.params.id, userId: req.user.uid });
  if (!tx) throw new ApiError(404, 'Transaction not found');

  emitToUser(req.user.uid, 'transaction:deleted', { id: req.params.id });
  res.json({ success: true, message: 'Transaction deleted' });
});

/**
 * GET /api/transactions/summary
 * Total income, expense, balance + per-category breakdown.
 */
exports.summary = asyncHandler(async (req, res) => {
  const uid = req.user.uid;

  const [totals] = await Transaction.aggregate([
    { $match: { userId: uid } },
    {
      $group: {
        _id: null,
        income: { $sum: { $cond: [{ $eq: ['$type', 'income'] }, '$amount', 0] } },
        expense: { $sum: { $cond: [{ $eq: ['$type', 'expense'] }, '$amount', 0] } },
      },
    },
  ]);

  const byCategory = await Transaction.aggregate([
    { $match: { userId: uid, type: 'expense' } },
    { $group: { _id: '$category', total: { $sum: '$amount' }, count: { $sum: 1 } } },
    { $sort: { total: -1 } },
  ]);

  const income = totals ? totals.income : 0;
  const expense = totals ? totals.expense : 0;

  res.json({
    success: true,
    data: {
      income,
      expense,
      balance: income - expense,
      categoryBreakdown: byCategory.map((c) => ({
        category: c._id,
        total: c.total,
        count: c.count,
        percentage: expense ? Math.round((c.total / expense) * 100) : 0,
      })),
    },
  });
});

/** GET /api/transactions/recent — last N (default 5) for the dashboard. */
exports.recent = asyncHandler(async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit, 10) || 5, 20);
  const items = await Transaction.find({ userId: req.user.uid })
    .sort({ date: -1, createdAt: -1 })
    .limit(limit);
  res.json({ success: true, data: items.map((t) => t.toClient()) });
});

/** GET /api/transactions/export/csv — streams a CSV download of all rows. */
exports.exportCsv = asyncHandler(async (req, res) => {
  const items = await Transaction.find({ userId: req.user.uid }).sort({ date: -1 });
  const csv = csvService.toCsv(items.map((t) => t.toClient()));
  res.header('Content-Type', 'text/csv');
  res.attachment('transactions.csv');
  res.send(csv);
});

/** POST /api/transactions/import/csv — bulk insert from an uploaded file. */
exports.importCsv = asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, 'No CSV file uploaded (field name: "file")');

  let rows;
  try {
    rows = await csvService.parseFile(req.file.path);
  } finally {
    // Always clean up the temp upload, success or failure.
    fs.unlink(req.file.path, () => {});
  }

  const docs = [];
  const skipped = [];
  rows.forEach((row, i) => {
    const errors = validateTransaction(row);
    if (errors.length) { skipped.push({ row: i + 1, errors }); return; }
    docs.push({
      userId: req.user.uid,
      type: row.type,
      amount: Number(row.amount),
      category: row.category,
      description: row.description || '',
      date: row.date ? new Date(row.date) : new Date(),
      wallet: row.wallet || 'Cash',
    });
  });

  if (docs.length) await Transaction.insertMany(docs);
  emitToUser(req.user.uid, 'transaction:imported', { count: docs.length });

  res.json({
    success: true,
    message: `Imported ${docs.length} transactions`,
    data: { imported: docs.length, skipped },
  });
});

/** GET /api/transactions/backup — full JSON export of the user's data. */
exports.backup = asyncHandler(async (req, res) => {
  const items = await Transaction.find({ userId: req.user.uid }).sort({ date: -1 });
  res.header('Content-Type', 'application/json');
  res.attachment('finwise-backup.json');
  res.send(JSON.stringify({
    exportedAt: new Date().toISOString(),
    userId: req.user.uid,
    transactions: items.map((t) => t.toClient()),
  }, null, 2));
});

/** POST /api/transactions/restore — restore from a JSON backup body. */
exports.restore = asyncHandler(async (req, res) => {
  const list = Array.isArray(req.body.transactions) ? req.body.transactions : null;
  if (!list) throw new ApiError(400, 'Body must contain a "transactions" array');

  const docs = [];
  list.forEach((row) => {
    const errors = validateTransaction(row);
    if (!errors.length) {
      docs.push({
        userId: req.user.uid,
        type: row.type,
        amount: Number(row.amount),
        category: row.category,
        description: row.description || '',
        date: row.date ? new Date(row.date) : new Date(),
        wallet: row.wallet || 'Cash',
        recurring: !!row.recurring,
        tags: Array.isArray(row.tags) ? row.tags : [],
      });
    }
  });

  if (docs.length) await Transaction.insertMany(docs);
  res.json({ success: true, message: `Restored ${docs.length} transactions` });
});

/**
 * After each new expense, recompute that category's budget usage and email
 * the user when they cross 80% / 100%. Non-blocking helper.
 */
async function checkBudgetAlerts(uid, tx) {
  if (tx.type !== 'expense') return;
  const budget = await Budget.findOne({ userId: uid, category: tx.category });
  if (!budget || !budget.notifications) return;

  const [agg] = await Transaction.aggregate([
    { $match: { userId: uid, type: 'expense', category: tx.category } },
    { $group: { _id: null, spent: { $sum: '$amount' } } },
  ]);
  const spent = agg ? agg.spent : 0;
  const pct = budget.amount ? (spent / budget.amount) * 100 : 0;

  // Emit progress to connected clients regardless of threshold.
  emitToUser(uid, 'budget:progress', { category: budget.category, spent, amount: budget.amount, percentage: Math.round(pct) });

  if (pct >= 100) {
    await emailService.sendBudgetAlert(uid, budget, spent, 'critical');
  } else if (pct >= 80) {
    await emailService.sendBudgetAlert(uid, budget, spent, 'warning');
  }
}
