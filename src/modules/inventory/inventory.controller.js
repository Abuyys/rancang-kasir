const inventoryService = require('./inventory.service');
const productService = require('../products/product.service');
const { normalizeItems } = require('./inventory.validation');

class InventoryController {
  async index(req, res, next) {
    try {
      const { search, low_stock, page } = req.query;
      const result = await inventoryService.getStockSummary({
        search, lowStock: low_stock === '1', storeId: req.storeId, page: parseInt(page) || 1, limit: 30,
      });
      res.render('inventory/index', {
        title: 'Persediaan', stocks: result.data,
        pagination: { page: result.page, totalPages: result.totalPages, total: result.total },
        filters: { search, low_stock },
      });
    } catch (err) { next(err); }
  }

  async movements(req, res, next) {
    try {
      const { product_id, type, page } = req.query;
      const result = await inventoryService.getMovements({
        productId: product_id || null, movementType: type || null, storeId: req.storeId,
        page: parseInt(page) || 1, limit: 30,
      });
      res.render('inventory/movements', {
        title: 'Riwayat Pergerakan Stok', movements: result.data,
        pagination: { page: result.page, totalPages: result.totalPages, total: result.total },
        filters: { product_id, type },
      });
    } catch (err) { next(err); }
  }

  async adjustmentForm(req, res, next) {
    try {
      const productsResult = await productService.getAll({ isActive: true, storeId: req.storeId, limit: 1000 });
      const isAdmin = req.session.user.role === 'admin';
      res.render('inventory/adjustment', {
        title: isAdmin ? 'Penyesuaian Stok' : 'Tambah Stok',
        products: productsResult.data,
      });
    } catch (err) { next(err); }
  }

  async createAdjustment(req, res, next) {
    try {
      if (req.session.user.role !== 'admin' && req.body.type !== 'in') {
        req.session.error_msg = 'Kasir hanya dapat menambah stok (stok masuk).';
        return res.redirect('/inventory/adjustments');
      }
      const items = normalizeItems(req.body.items);
      if (items !== null) {
        const bulk = await inventoryService.createBulkAdjustment({
          store_id: req.storeId,
          items,
          type: req.body.type,
          reason: req.body.reason,
          user_id: req.session.user.id,
        });
        req.session.success_msg = `Stok ${bulk.count} produk berhasil ${req.body.type === 'in' ? 'ditambah' : 'disesuaikan'}.`;
        return res.redirect('/inventory');
      }
      const result = await inventoryService.createAdjustment({
        store_id: req.storeId,
        product_id: req.body.product_id,
        type: req.body.type,
        quantity: req.body.quantity,
        reason: req.body.reason,
        user_id: req.session.user.id,
      });
      req.session.success_msg = `Stok ${result.product_name} berhasil ${req.body.type === 'in' ? 'ditambah' : 'disesuaikan'}. ${result.stockBefore} \u2192 ${result.stockAfter}`;
      return res.redirect('/inventory');
    } catch (err) {
      req.session.error_msg = err.message;
      return res.redirect('/inventory/adjustments');
    }
  }

  // API
  async apiIndex(req, res, next) {
    try {
      const { search, low_stock, page, limit } = req.query;
      const result = await inventoryService.getStockSummary({
        search, lowStock: low_stock === '1', storeId: req.storeId,
        page: parseInt(page) || 1, limit: parseInt(limit) || 30,
      });
      res.json({ success: true, data: result });
    } catch (err) { next(err); }
  }

  async apiMovements(req, res, next) {
    try {
      const { product_id, type, page, limit } = req.query;
      const result = await inventoryService.getMovements({
        productId: product_id || null, movementType: type || null, storeId: req.storeId,
        page: parseInt(page) || 1, limit: parseInt(limit) || 30,
      });
      res.json({ success: true, data: result });
    } catch (err) { next(err); }
  }

  async apiCreateAdjustment(req, res) {
    try {
      if (req.session.user.role !== 'admin' && req.body.type !== 'in') {
        return res.status(403).json({ success: false, message: 'Kasir hanya dapat menambah stok (stok masuk).' });
      }
      const items = normalizeItems(req.body.items);
      if (items !== null) {
        const result = await inventoryService.createBulkAdjustment({
          store_id: req.storeId,
          items,
          type: req.body.type,
          reason: req.body.reason,
          user_id: req.session.user.id,
        });
        return res.json({ success: true, message: `Stok ${result.count} produk berhasil disesuaikan.`, data: result });
      }
      const result = await inventoryService.createAdjustment({
        ...req.body, store_id: req.storeId, user_id: req.session.user.id,
      });
      res.json({ success: true, message: 'Stok berhasil disesuaikan.', data: result });
    } catch (err) {
      res.status(err.statusCode || 500).json({ success: false, message: err.message });
    }
  }

  async exportCsv(req, res, next) {
    try {
      const { csv, filename } = await inventoryService.exportCsv(req.storeId);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.status(200).send(csv);
    } catch (err) { next(err); }
  }

  async importTemplate(req, res, next) {
    try {
      const { csv, filename } = await inventoryService.getImportTemplate(req.storeId);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.status(200).send(csv);
    } catch (err) { next(err); }
  }

  async importCsv(req, res) {
    try {
      const summary = await inventoryService.importCsv(req.body?.csv_text, req.session?.user?.id, req.storeId);
      const msg = `Berhasil memperbarui stok ${summary.updated} produk (${summary.skipped} dilewati).`;
      return res.status(200).json({ success: true, message: msg, data: summary });
    } catch (err) {
      return res.status(err.statusCode || 500).json({ success: false, message: err.message });
    }
  }
}

module.exports = new InventoryController();
