/**
 * Small, dependency-free helpers shared across controllers.
 */
const { DEFAULT_PAGE, DEFAULT_LIMIT, MAX_LIMIT } = require('./constants');

/**
 * Wraps an async route handler so thrown errors / rejected promises are
 * forwarded to Express's error middleware instead of crashing the process.
 */
const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

/** Standard success envelope so the frontend always sees the same shape. */
const sendSuccess = (res, data, status = 200, meta) => {
  const body = { success: true, data };
  if (meta) body.meta = meta;
  return res.status(status).json(body);
};

/**
 * Operational error with an attached HTTP status. Mirrors middleware/error's
 * ApiError so either import site works.
 */
class ApiError extends Error {
  constructor(statusCode, message, details) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = true;
  }
}

/**
 * Parse & clamp pagination query params.
 * @param {object} query  Express req.query
 * @returns {{page:number, limit:number, skip:number}}
 */
const paginate = (query = {}) => {
  let page = parseInt(query.page, 10);
  let limit = parseInt(query.limit, 10);
  if (!Number.isFinite(page) || page < 1) page = DEFAULT_PAGE;
  if (!Number.isFinite(limit) || limit < 1) limit = DEFAULT_LIMIT;
  if (limit > MAX_LIMIT) limit = MAX_LIMIT;
  return { page, limit, skip: (page - 1) * limit };
};

/**
 * Build a Mongo query object for a user's transactions from request filters.
 * Always scoped by userId so users only ever see their own data.
 * @param {string} userId  Firebase UID
 * @param {object} q       Express req.query (category, type, startDate, endDate, search)
 */
const buildTransactionQuery = (userId, q = {}) => {
  const query = { userId };

  if (q.type && (q.type === 'income' || q.type === 'expense')) {
    query.type = q.type;
  }
  if (q.category && q.category !== 'all') {
    query.category = q.category;
  }
  if (q.startDate || q.endDate) {
    query.date = {};
    if (q.startDate) {
      const d = new Date(q.startDate);
      if (!Number.isNaN(d.getTime())) query.date.$gte = d;
    }
    if (q.endDate) {
      const d = new Date(q.endDate);
      if (!Number.isNaN(d.getTime())) query.date.$lte = d;
    }
    if (Object.keys(query.date).length === 0) delete query.date;
  }
  if (q.search && String(q.search).trim()) {
    // Description is encrypted at rest, so search on category/wallet text.
    const rx = new RegExp(String(q.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    query.$or = [{ category: rx }, { wallet: rx }];
  }
  return query;
};

/** First & last moment of a given year/month (month is 1-based). */
const monthRange = (year, month) => {
  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
  return { start, end };
};

/** Whole days between two dates (>= 0). */
const daysBetween = (a, b) => {
  const ms = Math.abs(new Date(b).getTime() - new Date(a).getTime());
  return Math.floor(ms / (1000 * 60 * 60 * 24));
};

module.exports = {
  asyncHandler,
  sendSuccess,
  ApiError,
  paginate,
  buildTransactionQuery,
  monthRange,
  daysBetween,
};
