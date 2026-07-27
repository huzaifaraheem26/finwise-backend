/**
 * config/email.js
 * ---------------
 * Email transport for FINWISE using Brevo's HTTP API (@getbrevo/brevo).
 *
 * WHY THE HTTP API (not SMTP): the backend runs on Render, whose free/starter
 * tiers block outbound SMTP ports (25 / 465 / 587). Nodemailer + Brevo SMTP
 * works locally but silently hangs and then times out in production. Brevo's
 * transactional-email HTTP API goes over HTTPS (443), which Render allows — so
 * it works in both environments.
 *
 * Required env vars:
 *   BREVO_API_KEY      v3 API key: Brevo dashboard → SMTP & API → API Keys.
 *                      It starts with "xkeysib-". NOTE: this is NOT the SMTP
 *                      key (EMAIL_PASS, "xsmtpsib-..."); the API needs its own key.
 *   EMAIL_FROM         Sender, e.g. `FINWISE <no-reply@finwise.app>`. The email
 *                      address MUST be a verified sender/domain in your Brevo
 *                      account, otherwise Brevo rejects the send.
 * Optional overrides:
 *   BREVO_SENDER_EMAIL / BREVO_SENDER_NAME   set the sender explicitly instead
 *                                            of parsing EMAIL_FROM.
 *
 * Everything no-ops gracefully (logs, returns null/false) when unconfigured so
 * the rest of the app keeps working without email creds.
 */

const { BrevoClient, BrevoError } = require('@getbrevo/brevo');

let client;
let checked = false;

/** Read the Brevo API key from env (trimmed of stray whitespace). */
function getApiKey() {
  return (process.env.BREVO_API_KEY || '').trim();
}

/**
 * Resolve the sender { name, email }. Prefers explicit BREVO_SENDER_* vars,
 * then parses EMAIL_FROM ("Name <email>" or a bare "email").
 * @returns {{name: string, email: string}|null} null when no sender configured.
 */
function getEmailSender() {
  const explicitEmail = (process.env.BREVO_SENDER_EMAIL || '').trim();
  if (explicitEmail) {
    return {
      name: (process.env.BREVO_SENDER_NAME || 'FINWISE').trim(),
      email: explicitEmail,
    };
  }

  const raw = (process.env.EMAIL_FROM || '').trim();
  if (!raw) return null;

  // "Name <email@host>" → capture name + address.
  const m = raw.match(/^\s*"?([^"<]*?)"?\s*<\s*([^>]+?)\s*>\s*$/);
  if (m) return { name: (m[1] || 'FINWISE').trim(), email: m[2].trim() };

  // Bare address with no display name.
  return { name: 'FINWISE', email: raw };
}

/** True when we have both an API key and a sender to send from. */
function isEmailEnabled() {
  return !!(getApiKey() && getEmailSender());
}

/**
 * Lazily build (and cache) the Brevo client. Returns null when unconfigured.
 * The result is memoised so we only log the config banner once.
 */
function getClient() {
  if (checked) return client;
  checked = true;

  const apiKey = getApiKey();
  const sender = getEmailSender();

  if (!apiKey || !sender) {
    console.warn(
      '⚠️  Email not configured (need BREVO_API_KEY + EMAIL_FROM/BREVO_SENDER_EMAIL). ' +
        'Emails will be logged only.'
    );
    client = null;
    return null;
  }

  client = new BrevoClient({ apiKey });
  console.log(`✅ Email ready via Brevo API (sender: ${sender.email}).`);
  return client;
}

/**
 * Send one transactional email via the Brevo HTTP API.
 * @param {object} opts
 * @param {string} opts.to        Recipient email address.
 * @param {string} [opts.toName]  Recipient display name.
 * @param {string} opts.subject
 * @param {string} opts.html      HTML body.
 * @param {string} [opts.text]    Plain-text fallback body.
 * @returns {Promise<{messageId: string|undefined}>}
 * @throws {Error} `EMAIL_NOT_CONFIGURED` when creds are missing, or the send error.
 */
async function sendEmail({ to, toName, subject, html, text }) {
  const c = getClient();
  if (!c) {
    const err = new Error('Email transport not configured');
    err.code = 'EMAIL_NOT_CONFIGURED';
    throw err;
  }

  const sender = getEmailSender();
  const recipient = toName ? { email: to, name: toName } : { email: to };

  try {
    const res = await c.transactionalEmails.sendTransacEmail({
      sender,
      to: [recipient],
      subject,
      htmlContent: html,
      ...(text ? { textContent: text } : {}),
    });
    return { messageId: res && res.messageId };
  } catch (err) {
    // Re-throw Brevo's structured errors with the status + body attached so
    // callers/logs get the real reason (bad key, unverified sender, etc.).
    if (err instanceof BrevoError) {
      const wrapped = new Error(
        `Brevo API error${err.statusCode ? ` ${err.statusCode}` : ''}: ` +
          (err.body ? JSON.stringify(err.body) : err.message)
      );
      wrapped.code = err.statusCode || 'BREVO_ERROR';
      wrapped.statusCode = err.statusCode;
      wrapped.body = err.body;
      throw wrapped;
    }
    throw err;
  }
}

/**
 * Best-effort startup/diagnostic check: confirms the API key is valid by
 * fetching the Brevo account. Never throws — logs and returns a boolean.
 * @returns {Promise<boolean>}
 */
async function verifyEmailTransport() {
  const c = getClient();
  if (!c) return false;
  try {
    const account = await c.account.getAccount();
    const who = account && (account.email || (account.plan && account.plan[0] && account.plan[0].type));
    console.log(`✅ Brevo API connection verified${who ? ` (account: ${account.email || who})` : ''}.`);
    return true;
  } catch (err) {
    console.warn('⚠️  Brevo API verify failed:', err.message);
    if (err.statusCode) console.warn('   Status:', err.statusCode);
    if (err.body) console.warn('   Body:', JSON.stringify(err.body));
    return false;
  }
}

module.exports = {
  isEmailEnabled,
  getEmailSender,
  sendEmail,
  verifyEmailTransport,
};
