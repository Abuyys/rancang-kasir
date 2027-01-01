const express = require('express');
const router = express.Router();
const ctrl = require('./inventory.controller');
const { adjustmentValidation } = require('./inventory.validation');
const { handleValidation } = require('../../middlewares/validate.middleware');
const { requireAuth } = require('../../middlewares/auth.middleware');
const { requireRole } = require('../../middlewares/role.middleware');
const { requireActiveStore } = require('../../middlewares/store.middleware');

router.get('/inventory', requireAuth, requireRole('admin', 'cashier'), ctrl.index.bind(ctrl));
router.get('/inventory/export/csv', requireAuth, requireRole('admin'), ctrl.exportCsv.bind(ctrl));
router.get('/inventory/import/template', requireAuth, requireRole('admin'), ctrl.importTemplate.bind(ctrl));
router.post('/inventory/import', requireAuth, requireRole('admin'), requireActiveStore, ctrl.importCsv.bind(ctrl));
router.get('/inventory/movements', requireAuth, requireRole('admin'), ctrl.movements.bind(ctrl));
router.get('/inventory/adjustments', requireAuth, requireRole('admin', 'cashier'), requireActiveStore, ctrl.adjustmentForm.bind(ctrl));
router.post('/inventory/adjustments', requireAuth, requireRole('admin', 'cashier'), requireActiveStore, adjustmentValidation, handleValidation, ctrl.createAdjustment.bind(ctrl));

router.get('/api/inventory', requireAuth, requireRole('admin', 'cashier'), ctrl.apiIndex.bind(ctrl));
router.get('/api/inventory/movements', requireAuth, requireRole('admin'), ctrl.apiMovements.bind(ctrl));
router.post('/api/inventory/adjustments', requireAuth, requireRole('admin', 'cashier'), requireActiveStore, adjustmentValidation, handleValidation, ctrl.apiCreateAdjustment.bind(ctrl));

module.exports = router;
