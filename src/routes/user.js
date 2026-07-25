/**
 * User routes — all protected by Firebase auth middleware.
 * Mounted at /api/user in server.js.
 */
const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/userController');
const { verifyToken } = require('../middleware/auth');

router.use(verifyToken);

router.get('/profile', ctrl.getProfile);
router.put('/profile', ctrl.updateProfile);
router.get('/stats', ctrl.getStats);

module.exports = router;
