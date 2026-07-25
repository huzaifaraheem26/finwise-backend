/* eslint-disable no-console */
// Standalone diagnostic: proves whether MongoDB writes and email sends work
// from THIS machine with the current .env. Prints exact failure reasons.
require('dotenv').config();
const path = require('path');
const mongoose = require('mongoose');
const nodemailer = require('nodemailer');

async function testMongo() {
  console.log('\n=== MongoDB ===');
  const uri = process.env.MONGODB_URI;
  console.log('URI present:', !!uri);
  console.log('URI dbname segment:', uri ? new URL(uri.replace('mongodb+srv://', 'https://')).pathname : 'n/a');
  try {
    mongoose.set('strictQuery', true);
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
    const conn = mongoose.connection;
    console.log('Connected to:', conn.host, '/', conn.name);
    const Diag = mongoose.model('Diag', new mongoose.Schema({ note: String, at: Date }));
    const doc = await Diag.create({ note: 'diag-write', at: new Date() });
    console.log('Insert ok. _id:', doc._id.toString());
    const count = await Diag.countDocuments();
    console.log('Diag collection count:', count);
    await mongoose.disconnect();
  } catch (err) {
    console.error('Mongo FAILED:', err.name, '-', err.message);
    if (err.reason) console.error('  reason:', err.reason);
  }
}

async function testEmail() {
  console.log('\n=== Email ===');
  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_PASS;
  console.log('EMAIL_USER:', user || '(missing)');
  console.log('EMAIL_PASS present:', !!pass, 'length:', pass ? pass.length : 0);
  if (!user || !pass) return;
  const to = process.argv[2] || user;
  console.log('Sending test message to:', to);
  const transport = nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass: pass.replace(/\s+/g, '') },
  });
  try {
    await transport.verify();
    console.log('SMTP verify: OK');
  } catch (err) {
    console.error('SMTP verify FAILED:', err.message);
    return;
  }
  try {
    const info = await transport.sendMail({
      from: process.env.EMAIL_FROM || `FINWISE <${user}>`,
      to,
      subject: 'FINWISE diagnostic',
      text: 'If you can read this, Gmail SMTP is working from the backend.',
    });
    console.log('Send OK. messageId:', info.messageId);
    console.log('Accepted:', info.accepted, 'Rejected:', info.rejected);
  } catch (err) {
    console.error('Send FAILED:', err.message);
  }
}

(async () => {
  console.log('cwd:', process.cwd());
  console.log('env file:', path.resolve('.env'));
  await testMongo();
  await testEmail();
  process.exit(0);
})();
