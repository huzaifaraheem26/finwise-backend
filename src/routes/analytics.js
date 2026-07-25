/**
 * Analytics routes — all protected by Firebase auth middleware.
 * Mounted at /api/analytics in server.js.
 */
const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/analyticsController');
const { verifyToken } = require('../middleware/auth');

router.use(verifyToken);

router.get('/monthly', ctrl.monthly);
router.get('/categories', ctrl.categories);
router.get('/daily', ctrl.daily);
router.get('/prediction', ctrl.prediction); // Bonus: AI spending prediction

module.exports = router;
