/**
 * Rate limiting via express-rate-limit.
 * Global limiter: 100 requests / 15 minutes per IP (per the spec).
 * A stricter limiter is exported for expensive endpoints (CSV import).
 */
const rateLimit = require('express-rate-limit');

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,
  standardHeaders: true, // RateLimit-* headers
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many requests. Please try again in a few minutes.',
  },
});

// Tighter cap for bulk/expensive operations.
const strictLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many uploads. Please slow down.',
  },
});

// PIN *request* endpoints (request-pin / resend-pin) — these send an email, so
// we cap them to stop inbox spam: 10 emails / 15 min per IP. This deliberately
// does NOT cover the reset-password (verify) step: brute-forcing the PIN is
// already bounded by the per-PIN attempt counter in the ResetPin model (max 5
// wrong guesses before the code is burned), so throttling verifies by IP only
// locked legitimate users out mid-flow without adding real security.
const pinRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  // Don't count failed sends (e.g. unknown email 404) against the budget.
  skipFailedRequests: true,
  message: {
    success: false,
    error: 'Too many reset emails requested. Please wait a few minutes and try again.',
  },
});

module.exports = { apiLimiter, strictLimiter, pinRequestLimiter };
