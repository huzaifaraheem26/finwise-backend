/**
 * App-wide constants — kept in one place so controllers, models, and the
 * frontend contract stay in sync.
 */
const TRANSACTION_TYPES = ['income', 'expense'];
const BUDGET_PERIODS = ['monthly', 'yearly'];
const NOTIFICATION_TYPES = ['budget_warning', 'budget_critical', 'system', 'info'];

module.exports = {
  TRANSACTION_TYPES,
  // Backwards-compatible alias.
  TX_TYPES: TRANSACTION_TYPES,
  BUDGET_PERIODS,
  NOTIFICATION_TYPES,

  // Budget alert thresholds (percent of allocated amount).
  BUDGET_WARN_PCT: 80,
  BUDGET_CRITICAL_PCT: 100,

  // Pagination defaults consumed by helpers.paginate().
  DEFAULT_PAGE: 1,
  DEFAULT_LIMIT: 20,
  MAX_LIMIT: 100,

  // Default seed categories (used when a user has none yet).
  DEFAULT_CATEGORIES: [
    { name: 'Food', icon: 'restaurant', color: '#E8664E', type: 'expense' },
    { name: 'Housing', icon: 'home', color: '#76ABAE', type: 'expense' },
    { name: 'Transport', icon: 'commute', color: '#5B8F92', type: 'expense' },
    { name: 'Shopping', icon: 'shopping_bag', color: '#C9A227', type: 'expense' },
    { name: 'Entertainment', icon: 'movie', color: '#8E7CC3', type: 'expense' },
    { name: 'Health', icon: 'medical_services', color: '#2FA37C', type: 'expense' },
    { name: 'Bills', icon: 'payments', color: '#467073', type: 'expense' },
    { name: 'Salary', icon: 'account_balance', color: '#2FA37C', type: 'income' },
    { name: 'Freelance', icon: 'work', color: '#76ABAE', type: 'income' },
    { name: 'Other', icon: 'more_horiz', color: '#8a999b', type: 'expense' },
  ],
};
