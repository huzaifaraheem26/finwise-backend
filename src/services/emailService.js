/**
 * emailService.js
 * ---------------
 * Sends professional, responsive HTML emails for budget alerts using the
 * Nodemailer transport configured in config/email.js (Gmail SMTP).
 *
 * All functions no-op gracefully (log + resolve) when email is not configured,
 * so the rest of the app never breaks because SMTP creds are missing.
 */

const { getTransport, isEmailEnabled } = require('../config/email');

/** Brand palette — kept in sync with the frontend theme (#76ABAE). */
const BRAND = {
  accent: '#76ABAE',
  accentDark: '#467073',
  danger: '#e85a5a',
  warning: '#e0a13a',
  text: '#1f2937',
  muted: '#6b7280',
  bg: '#f1f7f7',
};

/**
 * Wrap body content in a responsive email shell.
 * @param {string} innerHtml
 * @param {string} [footerText] Optional footer note (defaults to the budget-alert line).
 * @returns {string}
 */
function shell(innerHtml, footerText) {
  const footer =
    footerText ||
    "You're receiving this because budget alerts are enabled in your FINWISE account.";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
</head>
<body style="margin:0;padding:0;background:${BRAND.bg};font-family:Segoe UI,Arial,sans-serif;color:${BRAND.text};">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.bg};padding:24px 0;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 8px 32px rgba(28,43,45,0.12);">
        <tr>
          <td style="background:linear-gradient(135deg,${BRAND.accentDark},${BRAND.accent});padding:24px 32px;">
            <span style="font-size:20px;font-weight:800;color:#ffffff;letter-spacing:-0.02em;">FINWISE</span>
          </td>
        </tr>
        <tr><td style="padding:32px;">${innerHtml}</td></tr>
        <tr>
          <td style="padding:20px 32px;border-top:1px solid #eef2f2;">
            <p style="margin:0;font-size:12px;color:${BRAND.muted};">
              ${footer}
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/**
 * Build the budget alert email body.
 * @param {object} opts
 * @param {string} opts.displayName
 * @param {string} opts.category
 * @param {number} opts.spent
 * @param {number} opts.limit
 * @param {number} opts.percent
 * @param {boolean} opts.critical  true = 100%+, false = 80% warning
 */
function budgetAlertHtml({ displayName, category, spent, limit, percent, critical }) {
  const color = critical ? BRAND.danger : BRAND.warning;
  const heading = critical ? 'Budget Exceeded' : 'Budget Warning';
  const message = critical
    ? `You've reached <strong>${percent}%</strong> of your <strong>${category}</strong> budget. You're now over the limit you set.`
    : `Heads up — you've used <strong>${percent}%</strong> of your <strong>${category}</strong> budget for this period.`;
  const pct = Math.min(percent, 100);

  return shell(`
    <p style="margin:0 0 8px;font-size:14px;color:${BRAND.muted};">Hi ${displayName || 'there'},</p>
    <h1 style="margin:0 0 16px;font-size:22px;color:${color};">${heading}</h1>
    <p style="margin:0 0 24px;font-size:15px;line-height:1.6;">${message}</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;">
      <tr>
        <td style="font-size:13px;color:${BRAND.muted};padding-bottom:6px;">Spent</td>
        <td align="right" style="font-size:13px;color:${BRAND.muted};padding-bottom:6px;">Limit</td>
      </tr>
      <tr>
        <td style="font-size:20px;font-weight:700;color:${BRAND.text};">${spent.toLocaleString()}</td>
        <td align="right" style="font-size:20px;font-weight:700;color:${BRAND.text};">${limit.toLocaleString()}</td>
      </tr>
    </table>
    <div style="background:#eef2f2;border-radius:999px;height:10px;overflow:hidden;margin-bottom:8px;">
      <div style="width:${pct}%;height:10px;background:${color};border-radius:999px;"></div>
    </div>
    <p style="margin:0;font-size:13px;color:${BRAND.muted};">${percent}% of budget used</p>
  `);
}

/**
 * Build the password-reset PIN email.
 *
 * This is a self-contained, email-client-safe template (table layout, all
 * styles inline, no external CSS) rather than the generic `shell()`. The
 * design is deliberately minimal: a white card, the FINWISE wordmark with a
 * thin accent rule, the PIN on a soft tinted panel, and quiet supporting copy.
 * Shows ONLY the PIN (no reset link), per the PIN flow.
 *
 * @param {object} opts
 * @param {string} opts.displayName  Recipient's name (falls back to "there").
 * @param {string} opts.pin          The 6-digit PIN as a string.
 * @param {number} opts.expiryMins   Minutes until the PIN expires.
 * @returns {string} full HTML document
 */
function resetPinHtml({ displayName, pin, expiryMins }) {
  const name = displayName ? String(displayName).split(' ')[0] : 'there';
  const year = new Date().getFullYear();

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<meta name="x-apple-disable-message-reformatting"/>
<title>Your FINWISE password reset PIN</title>
</head>
<body style="margin:0;padding:0;background:#f4f6f6;-webkit-font-smoothing:antialiased;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${BRAND.text};">
  <!-- Preheader: shown in inbox preview, hidden in the body. -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">Your FINWISE verification PIN is ${pin}. It expires in ${expiryMins} minutes.</div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f6;padding:40px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:1px solid #e8ecec;border-radius:12px;">

        <!-- Brand -->
        <tr><td style="padding:32px 40px 0;">
          <span style="font-size:18px;font-weight:700;color:${BRAND.accentDark};letter-spacing:0.02em;">FINWISE</span>
          <!-- thin accent rule -->
          <div style="height:3px;width:36px;background:${BRAND.accent};border-radius:3px;margin-top:12px;"></div>
        </td></tr>

        <!-- Body copy -->
        <tr><td style="padding:28px 40px 0;">
          <h1 style="margin:0 0 14px;font-size:19px;font-weight:600;color:${BRAND.text};">Reset your password</h1>
          <p style="margin:0;font-size:15px;line-height:1.6;color:${BRAND.muted};">
            Hi ${name}, enter the verification code below to reset your FINWISE password.
          </p>
        </td></tr>

        <!-- PIN -->
        <tr><td style="padding:24px 40px 0;">
          <div style="background:#f6fafa;border:1px solid #e6efef;border-radius:10px;padding:22px;text-align:center;">
            <div style="font-size:34px;font-weight:700;letter-spacing:10px;color:${BRAND.accentDark};font-family:'SF Mono','Segoe UI',Consolas,monospace;">${pin}</div>
          </div>
          <p style="margin:12px 0 0;font-size:13px;line-height:1.5;color:${BRAND.muted};text-align:center;">
            Expires in ${expiryMins} minutes &middot; one-time use
          </p>
        </td></tr>

        <!-- Security note -->
        <tr><td style="padding:24px 40px 0;">
          <p style="margin:0;font-size:13px;line-height:1.6;color:${BRAND.muted};">
            Didn't request this? You can safely ignore this email — your password won't change
            unless someone enters this code. Never share it with anyone.
          </p>
        </td></tr>

        <!-- Footer -->
        <tr><td style="padding:28px 40px 32px;">
          <div style="border-top:1px solid #eef1f1;padding-top:16px;">
            <p style="margin:0;font-size:12px;line-height:1.5;color:#9aa5a5;">
              Automated security email from FINWISE &middot; please do not reply.<br/>
              &copy; ${year} FINWISE
            </p>
          </div>
        </td></tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/**
 * Send a password-reset PIN email.
 * Unlike budget alerts, this MUST surface failures to the caller (the reset
 * flow can't proceed if the email never sends), so it throws on send failure
 * rather than swallowing it.
 * @param {object} opts
 * @param {string} opts.to           Recipient email address.
 * @param {string} opts.pin          6-digit PIN.
 * @param {string} [opts.displayName] Recipient name for the greeting.
 * @param {number} [opts.expiryMins=15] Minutes until expiry (for copy only).
 * @returns {Promise<boolean>} true when sent.
 * @throws {Error} when email is not configured or the send fails.
 */
async function sendPinEmail({ to, pin, displayName, expiryMins = 15 }) {
  const transport = getTransport();
  if (!transport) {
    // Email is optional app-wide, but the PIN flow is useless without it.
    // In dev (no SMTP) we log the PIN so the flow is still testable, then
    // signal "not sent" so the controller can respond honestly.
    // eslint-disable-next-line no-console
    console.log(`[email] (dev) reset PIN for ${to}: ${pin} (expires in ${expiryMins}m)`);
    const err = new Error('Email transport not configured');
    err.code = 'EMAIL_NOT_CONFIGURED';
    throw err;
  }

  // IMPORTANT: the From address must match the authenticated Gmail account.
  // Gmail SMTP will rewrite spoofed From headers to the auth user anyway,
  // but many receivers (Outlook, corporate filters) spam-file the message
  // because the header address (e.g. no-reply@finwise.app) fails SPF/DKIM
  // against gmail.com. Force alignment here.
  const from = `FINWISE <${process.env.EMAIL_USER}>`;

  try {
    const info = await transport.sendMail({
      from,
      to,
      subject: `Your FINWISE password reset PIN: ${pin}`,
      html: resetPinHtml({ displayName, pin, expiryMins }),
      text: `Your FINWISE password reset PIN is ${pin}. It expires in ${expiryMins} minutes.`,
    });
    // eslint-disable-next-line no-console
    console.log(
      `[email] PIN sent to ${to} — messageId=${info.messageId} ` +
        `accepted=${JSON.stringify(info.accepted)} rejected=${JSON.stringify(info.rejected)} ` +
        `response=${info.response}`
    );
    return true;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(`[email] PIN send FAILED for ${to}: code=${err.code} message=${err.message}`);
    throw err;
  }
}

/**
 * Send a budget alert email.
 *
 * Signature matches the controller call: sendBudgetAlert(uid, budget, spent, level)
 *   uid    - Firebase UID of the owner (used to look up email + name)
 *   budget - Budget document ({ category, amount })
 *   spent  - current spend in that category
 *   level  - 'warning' (>=80%) | 'critical' (>=100%)
 *
 * Looks the user up so callers don't have to pass email/name. No-ops (logs)
 * when email is unconfigured or the user has no email on file.
 * @returns {Promise<boolean>} true if sent, false if skipped/failed
 */
async function sendBudgetAlert(uid, budget, spent, level) {
  const critical = level === 'critical';
  const percent = budget.amount ? Math.round((spent / budget.amount) * 100) : 0;

  if (!isEmailEnabled()) {
    // eslint-disable-next-line no-console
    console.log(
      `[email] skipped ${level} alert for ${budget.category} ` +
        `(${percent}%) — email not configured`
    );
    return false;
  }

  // Look up recipient. Required lazily to avoid a circular import at load time.
  // eslint-disable-next-line global-require
  const User = require('../models/User');
  const user = await User.findOne({ firebaseUid: uid });
  if (!user || !user.email) {
    // eslint-disable-next-line no-console
    console.warn(`[email] no email on file for user ${uid}; alert skipped`);
    return false;
  }

  const opts = {
    to: user.email,
    displayName: user.displayName,
    category: budget.category,
    spent,
    limit: budget.amount,
    percent,
    critical,
  };

  try {
    const transport = getTransport();
    const info = await transport.sendMail({
      from: `FINWISE <${process.env.EMAIL_USER}>`,
      to: opts.to,
      subject: critical
        ? `⚠️ ${opts.category} budget exceeded`
        : `${opts.category} budget at ${opts.percent}%`,
      html: budgetAlertHtml(opts),
      text: critical
        ? `You've reached ${opts.percent}% of your ${opts.category} budget.`
        : `Heads up — you've used ${opts.percent}% of your ${opts.category} budget.`,
    });
    // eslint-disable-next-line no-console
    console.log(
      `[email] alert sent to ${opts.to} — messageId=${info.messageId} accepted=${JSON.stringify(info.accepted)} rejected=${JSON.stringify(info.rejected)}`
    );
    return true;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(`[email] alert send FAILED for ${opts.to}: code=${err.code} message=${err.message}`);
    return false;
  }
}

module.exports = { sendBudgetAlert, budgetAlertHtml, sendPinEmail, resetPinHtml };
