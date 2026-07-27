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
const { isEmailEnabled, verifyEmailTransport, getEmailSender } = require('../config/email');

// Verify a Firebase ID token and upsert the user record.
router.post('/verify', requireAuth, verify);

// Collapse a duplicate Firebase account onto the original email/password
// account when Google Sign-In on the same email created a second UID.
router.post('/link-google', requireAuth, linkGoogle);

/* ---------- Runtime email diagnostic (safe: no secrets returned) ---------- */
// GET /api/auth/email-status
// Confirms what the *running* server sees for email config, and (optionally)
// re-verifies the SMTP connection right now. Useful for post-deploy checks
// on hosts where the boot log is hard to inspect (Render, Railway, etc).
router.get('/email-status', async (req, res) => {
  const sender = getEmailSender();
  const apiKey = process.env.BREVO_API_KEY || '';
  const info = {
    configured: isEmailEnabled(),
    transport: 'brevo-api',
    apiKeyPresent: !!apiKey,
    apiKeyLooksValid: apiKey.startsWith('xkeysib-'),
    sender: sender ? sender.email : null,
    node: process.version,
  };

  if (req.query.verify === '1') {
    info.apiVerify = (await verifyEmailTransport()) ? 'ok' : 'failed';
  }
  res.json({ success: true, data: info });
});

/* ---------- Password reset by 6-digit PIN (public) ---------- */
// Request/resend a PIN send an email, so they're throttled per-IP.
router.post('/request-pin', pinRequestLimiter, requestPin);
router.post('/resend-pin', pinRequestLimiter, resendPin);
// Reset (verify PIN + set password) is NOT IP-throttled: the per-PIN attempt
// counter in the ResetPin model already bounds brute-force, and throttling
// here would lock users out after a couple of mistyped PINs.
router.post('/reset-password', resetPassword);

module.exports = router;
