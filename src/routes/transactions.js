/** Transaction routes. */
const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/transactionController');
const { verifyToken } = require('../middleware/auth');
const { uploadCsv } = require('../middleware/upload');

// All transaction routes require auth.
router.use(verifyToken);

// Specific routes BEFORE parameterised ones to avoid /:id catching them.
router.get('/summary', ctrl.summary);
router.get('/recent', ctrl.recent);
router.get('/export/csv', ctrl.exportCsv);
router.post('/import/csv', uploadCsv.single('file'), ctrl.importCsv);
router.get('/backup', ctrl.backup);
router.post('/restore', ctrl.restore);
router.get('/', ctrl.list);
router.post('/', ctrl.create);
router.put('/:id', ctrl.update);
router.delete('/:id', ctrl.remove);

module.exports = router;
