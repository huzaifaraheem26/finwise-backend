/**
 * Nodemailer transport (Gmail SMTP).
 *
 * Degrades gracefully: if EMAIL_USER / EMAIL_PASS are absent, getTransport()
 * returns null and emailService logs the message instead of sending. Core
 * features never break because email is unconfigured.
 *
 * EMAIL_PASS must be a Gmail *App Password* (16 chars), not your login
 * password — generate at https://myaccount.google.com/apppasswords
 */
const nodemailer = require('nodemailer');

let transport;
let checked = false;

function getTransport() {
  if (checked) return transport;
  checked = true;

  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_PASS;
  if (!user || !pass) {
    // eslint-disable-next-line no-console
    console.warn('⚠️  Email not configured (EMAIL_USER/EMAIL_PASS missing). Alerts will be logged only.');
    transport = null;
    return null;
  }

  transport = nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass },
  });
  // eslint-disable-next-line no-console
  console.log('✅ Email transport ready (Gmail).');
  return transport;
}

function isEmailEnabled() {
  return !!(process.env.EMAIL_USER && process.env.EMAIL_PASS);
}

/**
 * Called once at startup to log whether email is active. Verifies the SMTP
 * connection when configured, but never throws — email is optional.
 */
async function verifyEmailTransport() {
  const t = getTransport();
  if (!t) return false;
  try {
    await t.verify();
    // eslint-disable-next-line no-console
    console.log('✅ Email SMTP connection verified.');
    return true;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('⚠️  Email transport verify failed:', err.message);
    return false;
  }
}

module.exports = { getTransport, isEmailEnabled, verifyEmailTransport };
