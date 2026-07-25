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

  // Lazy user provisioning. First try by firebaseUid; if that misses, adopt
  // any existing record for the same email onto this UID so the user's
  // history (transactions, budgets, goals) survives a provider switch
  // (e.g. adding Google Sign-In to an email/password account).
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

// Exported under both names used across the route files.
module.exports = verifyToken;
module.exports.verifyToken = verifyToken;
module.exports.requireAuth = verifyToken;
