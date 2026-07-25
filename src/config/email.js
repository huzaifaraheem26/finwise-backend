const nodemailer = require('nodemailer');

let transport;
let checked = false;

function getTransport() {
  if (checked) return transport;
  checked = true;

  let user = process.env.EMAIL_USER || '';
  let pass = process.env.EMAIL_PASS || '';

  // ✅ Auto-strip spaces from App Password
  pass = pass.replace(/\s/g, '');

  if (!user || !pass) {
    console.warn('⚠️  Email not configured (EMAIL_USER/EMAIL_PASS missing). Alerts will be logged only.');
    transport = null;
    return null;
  }

  // ✅ Explicit Gmail SMTP with STARTTLS (more reliable than 'service: gmail')
  transport = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 587,
    secure: false, // STARTTLS
    auth: { 
      user: user, 
      pass: pass 
    },
    timeout: 60000,
    connectionTimeout: 60000,
    socketTimeout: 60000,
    logger: process.env.NODE_ENV === 'development',
    debug: process.env.NODE_ENV === 'development'
  });

  console.log('✅ Email transport ready (Gmail SMTP).');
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