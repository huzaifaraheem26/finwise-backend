/** Auth routes. */
const express = require('express');
const router = express.Router();
const {
  verify,
  requestPin,
  resetPassword,
  resendPin,
  linkGoogle,
} = require('../controllers/authController');
const { requireAuth } = require('../middleware/auth');
const { pinRequestLimiter } = require('../middleware/rateLimit');

// Verify a Firebase ID token and upsert the user record.
router.post('/verify', requireAuth, verify);

// Collapse a duplicate Firebase account onto the original email/password
// account when Google Sign-In on the same email created a second UID.
router.post('/link-google', requireAuth, linkGoogle);

/* ---------- Password reset by 6-digit PIN (public) ---------- */
// Request/resend a PIN send an email, so they're throttled per-IP.
router.post('/request-pin', pinRequestLimiter, requestPin);
router.post('/resend-pin', pinRequestLimiter, resendPin);
// Reset (verify PIN + set password) is NOT IP-throttled: the per-PIN attempt
// counter in the ResetPin model already bounds brute-force, and throttling
// here would lock users out after a couple of mistyped PINs.
router.post('/reset-password', resetPassword);

module.exports = router;
