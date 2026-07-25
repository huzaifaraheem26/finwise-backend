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
const { getTransport, isEmailEnabled } = require('../config/email');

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
  const user = process.env.EMAIL_USER || '';
  const passRaw = process.env.EMAIL_PASS || '';
  const passStripped = passRaw.replace(/\s+/g, '');
  const from = process.env.EMAIL_FROM || '';
  const info = {
    configured: isEmailEnabled(),
    emailUser: user ? `${user.slice(0, 3)}***@${user.split('@')[1] || ''}` : null,
    passPresent: !!passRaw,
    passRawLength: passRaw.length,
    passStrippedLength: passStripped.length,
    fromHeaderConfigured: from || '(default → uses EMAIL_USER)',
    node: process.version,
  };

  if (req.query.verify === '1') {
    const t = getTransport();
    if (!t) {
      info.smtpVerify = 'skipped (transport not configured)';
    } else {
      try {
        await t.verify();
        info.smtpVerify = 'ok';
      } catch (err) {
        info.smtpVerify = 'failed';
        info.smtpError = {
          code: err.code || null,
          command: err.command || null,
          response: err.response || null,
          message: err.message,
        };
      }
    }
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
