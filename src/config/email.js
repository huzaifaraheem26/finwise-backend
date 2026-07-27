const nodemailer = require('nodemailer');

let transport;
let checked = false;

function getTransport() {
  if (checked) return transport;
  checked = true;

  let user = process.env.EMAIL_USER || '';
  let pass = process.env.EMAIL_PASS || '';
  pass = pass.replace(/\s/g, '');

  if (!user || !pass) {
    console.warn('⚠️  Email not configured (EMAIL_USER/EMAIL_PASS missing). Alerts will be logged only.');
    transport = null;
    return null;
  }

  // ✅ Brevo SMTP (Works on Render free tier)
  const host = process.env.SMTP_HOST || 'smtp-relay.brevo.com';
  const port = parseInt(process.env.SMTP_PORT) || 587;

  transport = nodemailer.createTransport({
    host: host,
    port: port,
    secure: false, // TLS
    auth: { 
      user: user, 
      pass: pass 
    },
    timeout: 60000,
    connectionTimeout: 60000,
    socketTimeout: 60000,
    tls: {
      rejectUnauthorized: false
    },
    debug: process.env.NODE_ENV === 'development',
    logger: process.env.NODE_ENV === 'development'
  });

  console.log(`✅ Email transport ready (${host}:${port}).`);
  return transport;
}

function isEmailEnabled() {
  const user = process.env.EMAIL_USER || '';
  const pass = (process.env.EMAIL_PASS || '').replace(/\s/g, '');
  return !!(user && pass);
}

async function verifyEmailTransport() {
  const t = getTransport();
  if (!t) return false;
  try {
    await t.verify();
    console.log('✅ Email SMTP connection verified.');
    return true;
  } catch (err) {
    console.warn('⚠️  Email transport verify failed:', err.message);
    if (err.code) console.warn('   Code:', err.code);
    if (err.response) console.warn('   Response:', err.response);
    return false;
  }
}

module.exports = { getTransport, isEmailEnabled, verifyEmailTransport };