/**
 * Budget routes — all protected by Firebase auth middleware.
 * Mounted at /api/budgets in server.js.
 */
const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/budgetController');
const { verifyToken } = require('../middleware/auth');

router.use(verifyToken);

// Specific route before '/:id'.
router.get('/alerts', ctrl.alerts);

router.get('/', ctrl.list);
router.post('/', ctrl.create);
router.put('/:id', ctrl.update);
router.delete('/:id', ctrl.remove);

module.exports = router;
