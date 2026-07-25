/**
 * Lightweight request-body validators. Kept dependency-free (no Joi/zod) to
 * stay within the "plain" spirit of the project and keep the bundle small.
 * Each validator returns { valid, errors, value } where `value` is a cleaned copy.
 */
const { TRANSACTION_TYPES, BUDGET_PERIODS } = require('./constants');

/*
 * Validators return an ARRAY of human-readable error strings.
 * An empty array means the payload is valid. Controllers use:
 *   const errors = validateTransaction(body);
 *   if (errors.length) throw new ApiError(400, errors.join('; '));
 */

const isNonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;
const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);
const toNumber = (v) => (typeof v === 'string' ? Number(v) : v);

/** Validate a transaction create/update payload. */
function validateTransaction(body, { partial = false } = {}) {
  const errors = [];
  const value = {};

  if (body.type !== undefined || !partial) {
    if (!TRANSACTION_TYPES.includes(body.type)) {
      errors.push(`type must be one of: ${TRANSACTION_TYPES.join(', ')}`);
    } else {
      value.type = body.type;
    }
  }

  if (body.amount !== undefined || !partial) {
    const amount = toNumber(body.amount);
    if (!isFiniteNumber(amount) || amount <= 0) {
      errors.push('amount must be a positive number');
    } else {
      value.amount = amount;
    }
  }

  if (body.category !== undefined || !partial) {
    if (!isNonEmptyString(body.category)) errors.push('category is required');
    else value.category = body.category.trim();
  }

  // Optional fields
  if (body.description !== undefined) value.description = String(body.description).slice(0, 500);
  if (body.wallet !== undefined) value.wallet = String(body.wallet).slice(0, 60);
  if (body.recurring !== undefined) value.recurring = Boolean(body.recurring);
  if (body.tags !== undefined) {
    value.tags = Array.isArray(body.tags)
      ? body.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 20)
      : [];
  }
  if (body.date !== undefined) {
    const d = new Date(body.date);
    if (isNaN(d.getTime())) errors.push('date is invalid');
    else value.date = d;
  }

  return errors;
}

/** Validate a budget create/update payload. */
function validateBudget(body, { partial = false } = {}) {
  const errors = [];
  const value = {};

  if (body.category !== undefined || !partial) {
    if (!isNonEmptyString(body.category)) errors.push('category is required');
    else value.category = body.category.trim();
  }
  if (body.amount !== undefined || !partial) {
    const amount = toNumber(body.amount);
    if (!isFiniteNumber(amount) || amount <= 0) errors.push('amount must be a positive number');
    else value.amount = amount;
  }
  if (body.period !== undefined) {
    if (!BUDGET_PERIODS.includes(body.period)) errors.push(`period must be one of: ${BUDGET_PERIODS.join(', ')}`);
    else value.period = body.period;
  }
  if (body.startDate !== undefined) {
    const d = new Date(body.startDate);
    if (isNaN(d.getTime())) errors.push('startDate is invalid');
    else value.startDate = d;
  }
  if (body.endDate !== undefined) {
    const d = new Date(body.endDate);
    if (isNaN(d.getTime())) errors.push('endDate is invalid');
    else value.endDate = d;
  }
  if (body.notifications !== undefined) value.notifications = Boolean(body.notifications);

  return errors;
}

module.exports = { validateTransaction, validateBudget, isNonEmptyString, isFiniteNumber };
