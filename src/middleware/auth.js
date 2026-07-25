/**
 * middleware/auth.js
 * ------------------
 * Verifies the Firebase ID token sent by the frontend in the
 * `Authorization: Bearer <token>` header. On success it attaches a `req.user`
 * object ({ uid, email, name, picture, dbUser }) and ensures a matching User
 * document exists in Mongo (lazy provisioning on first authenticated request).
 */
const { verifyIdToken, isFirebaseReady } = require('../config/firebase');
const User = require('../models/User');
const { ApiError } = require('./error');
const express = require('express');
const router = express.Router();

const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

const verifyToken = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    throw new ApiError(401, 'Missing authentication token');
  }

  if (!isFirebaseReady()) {
    throw new ApiError(503, 'Server auth not configured. Add FIREBASE_* env vars.');
  }

  let decoded;
  try {
    decoded = await verifyIdToken(token);
  } catch (err) {
    throw new ApiError(401, 'Invalid or expired authentication token');
  }

  req.user = {
    uid: decoded.uid,
    email: decoded.email || '',
    name: decoded.name || decoded.email || '',
    picture: decoded.picture || '',
  };

  // Lazy user provisioning
  const email = (req.user.email || '').trim().toLowerCase();
  let dbUser = await User.findOne({ firebaseUid: decoded.uid });
  if (!dbUser && email) {
    dbUser = await User.findOneAndUpdate(
      { email, firebaseUid: { $ne: decoded.uid } },
      { $set: { firebaseUid: decoded.uid } },
      { new: true }
    );
  }
  if (!dbUser) {
    dbUser = await User.findOneAndUpdate(
      { firebaseUid: decoded.uid },
      {
        $setOnInsert: {
          firebaseUid: decoded.uid,
          email,
          displayName: req.user.name,
          photoURL: req.user.picture,
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
  }
  req.user.dbUser = dbUser;

  next();
});

// ============================================
// 📧 EMAIL STATUS DIAGNOSTIC ENDPOINT
// ============================================
router.get('/email-status', async (req, res) => {
  try {
    const user = process.env.EMAIL_USER || '';
    let pass = process.env.EMAIL_PASS || '';
    const passRawLength = pass.length;
    const passStripped = pass.replace(/\s/g, '');
    const passStrippedLength = passStripped.length;

    let smtpVerify = 'not-tested';
    let smtpError = null;

    if (req.query.verify === '1') {
      try {
        const { getTransport } = require('../config/email');
        const transporter = getTransport();
        if (transporter) {
          await transporter.verify();
          smtpVerify = 'ok';
        } else {
          smtpVerify = 'failed';
          smtpError = { message: 'Transport not configured' };
        }
      } catch (err) {
        smtpVerify = 'failed';
        smtpError = {
          code: err.code || 'UNKNOWN',
          message: err.message || 'Unknown error',
          response: err.response || null
        };
      }
    }

    res.json({
      configured: !!(user && passStripped),
      userPresent: !!user,
      passPresent: !!passStripped,
      passRawLength,
      passStrippedLength,
      is16Chars: passStrippedLength === 16,
      smtpVerify,
      smtpError,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Exported under both names used across the route files.
module.exports = verifyToken;
module.exports.verifyToken = verifyToken;
module.exports.requireAuth = verifyToken;
module.exports.router = router;