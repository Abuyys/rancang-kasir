const express = require('express');
const router = express.Router();
const ctrl = require('./store.controller');
const { storeValidation } = require('./store.validation');
const { handleValidation } = require('../../middlewares/validate.middleware');
const { requireAuth } = require('../../middlewares/auth.middleware');
const { requireRole } = require('../../middlewares/role.middleware');

// Admin-only store management & switcher
router.post('/stores/switch', requireAuth, requireRole('admin'), ctrl.switchStore.bind(ctrl));
router.get('/stores', requireAuth, requireRole('admin'), ctrl.index.bind(ctrl));
router.get('/stores/create', requireAuth, requireRole('admin'), ctrl.createForm.bind(ctrl));
router.post('/stores', requireAuth, requireRole('admin'), storeValidation, handleValidation, ctrl.create.bind(ctrl));
router.get('/stores/:id/edit', requireAuth, requireRole('admin'), ctrl.editForm.bind(ctrl));
router.post('/stores/:id', requireAuth, requireRole('admin'), storeValidation, handleValidation, ctrl.update.bind(ctrl));
router.post('/stores/:id/toggle-status', requireAuth, requireRole('admin'), ctrl.toggleStatus.bind(ctrl));

// API
router.get('/api/stores', requireAuth, requireRole('admin'), ctrl.apiIndex.bind(ctrl));
router.post('/api/stores', requireAuth, requireRole('admin'), storeValidation, handleValidation, ctrl.apiCreate.bind(ctrl));
router.put('/api/stores/:id', requireAuth, requireRole('admin'), storeValidation, handleValidation, ctrl.apiUpdate.bind(ctrl));

module.exports = router;
