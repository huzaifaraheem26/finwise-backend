/**
 * User controller — profile & aggregate stats.
 */
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const { asyncHandler, ApiError } = require('../middleware/error');
const { daysBetween } = require('../utils/helpers');

/** GET /api/user/profile */
exports.getProfile = asyncHandler(async (req, res) => {
  const user = await User.findOne({ firebaseUid: req.user.uid });
  if (!user) throw new ApiError(404, 'User not found');
  res.json({ success: true, data: user.toClient() });
});

/** PUT /api/user/profile — displayName, photoURL & preferences (currency, emailAlerts). */
exports.updateProfile = asyncHandler(async (req, res) => {
  const update = {};
  if (typeof req.body.displayName === 'string') update.displayName = req.body.displayName.trim();
  if (typeof req.body.photoURL === 'string') update.photoURL = req.body.photoURL.trim();
  // Preferences can arrive nested (preferences.currency) or flat (currency) for
  // convenience. Only whitelisted keys are written, using dot-paths so the rest
  // of the preferences sub-document is preserved.
  const prefs = req.body.preferences || {};
  const currency = req.body.currency != null ? req.body.currency : prefs.currency;
  const emailAlerts = req.body.emailAlerts != null ? req.body.emailAlerts : prefs.emailAlerts;
  if (typeof currency === 'string' && currency.trim()) {
    update['preferences.currency'] = currency.trim().toUpperCase();
  }
  if (typeof emailAlerts === 'boolean') {
    update['preferences.emailAlerts'] = emailAlerts;
  }

  const user = await User.findOneAndUpdate(
    { firebaseUid: req.user.uid },
    update,
    { new: true, runValidators: true }
  );
  if (!user) throw new ApiError(404, 'User not found');
  res.json({ success: true, message: 'Profile updated', data: user.toClient() });
});

/**
 * GET /api/user/stats
 * Total transactions, account age (days), lifetime income/expense/saved.
 */
exports.getStats = asyncHandler(async (req, res) => {
  const user = await User.findOne({ firebaseUid: req.user.uid });
  if (!user) throw new ApiError(404, 'User not found');

  const uid = req.user.uid;

  const [agg] = await Transaction.aggregate([
    { $match: { userId: uid } },
    {
      $group: {
        _id: null,
        totalTransactions: { $sum: 1 },
        totalIncome: { $sum: { $cond: [{ $eq: ['$type', 'income'] }, '$amount', 0] } },
        totalExpense: { $sum: { $cond: [{ $eq: ['$type', 'expense'] }, '$amount', 0] } },
      },
    },
  ]);

  const totalIncome = agg ? agg.totalIncome : 0;
  const totalExpense = agg ? agg.totalExpense : 0;

  res.json({
    success: true,
    data: {
      totalTransactions: agg ? agg.totalTransactions : 0,
      accountAgeDays: daysBetween(user.createdAt, new Date()),
      totalIncome,
      totalExpense,
      totalSaved: totalIncome - totalExpense,
      memberSince: user.createdAt,
    },
  });
});
