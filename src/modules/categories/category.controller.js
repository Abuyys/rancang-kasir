const categoryService = require('./category.service');
const { assertRecordStore } = require('../../middlewares/store.middleware');

class CategoryController {
  async index(req, res, next) {
    try {
      const { search, status, page } = req.query;
      const isActive = status === 'active' ? true : status === 'inactive' ? false : null;
      const result = await categoryService.getAll({
        search, isActive, storeId: req.storeId, page: parseInt(page) || 1, limit: 20,
      });
      res.render('categories/index', {
        title: 'Kategori', categories: result.data,
        pagination: { page: result.page, totalPages: result.totalPages, total: result.total },
        filters: { search, status },
      });
    } catch (err) { next(err); }
  }

  async createForm(req, res) {
    res.render('categories/form', { title: 'Tambah Kategori', category: null });
  }

  async create(req, res, next) {
    try {
      const { name, description } = req.body;
      await categoryService.create({ name, description }, req.storeId);
      req.session.success_msg = 'Kategori berhasil ditambahkan.';
      return res.redirect('/categories');
    } catch (err) {
      if ([409, 422].includes(err.statusCode)) {
        req.session.error_msg = err.message;
        return res.redirect('/categories/create');
      }
      next(err);
    }
  }

  async editForm(req, res, next) {
    try {
      const category = await categoryService.getById(req.params.id);
      assertRecordStore(category, req);
      res.render('categories/form', { title: 'Edit Kategori', category });
    } catch (err) { next(err); }
  }

  async update(req, res, next) {
    try {
      const existing = await categoryService.getById(req.params.id);
      assertRecordStore(existing, req);
      const { name, description } = req.body;
      await categoryService.update(req.params.id, { name, description });
      req.session.success_msg = 'Kategori berhasil diperbarui.';
      return res.redirect('/categories');
    } catch (err) {
      if ([409, 404].includes(err.statusCode)) {
        req.session.error_msg = err.message;
        return res.redirect(`/categories/${req.params.id}/edit`);
      }
      next(err);
    }
  }

  async toggleStatus(req, res, next) {
    try {
      const existing = await categoryService.getById(req.params.id);
      assertRecordStore(existing, req);
      await categoryService.toggleStatus(req.params.id);
      req.session.success_msg = 'Status kategori berhasil diubah.';
    } catch (err) {
      req.session.error_msg = err.message;
    }
    return res.redirect('/categories');
  }

  // ===== API =====
  async apiIndex(req, res, next) {
    try {
      const { search, status, page, limit } = req.query;
      const isActive = status === 'active' ? true : status === 'inactive' ? false : null;
      const result = await categoryService.getAll({
        search, isActive, storeId: req.storeId, page: parseInt(page) || 1, limit: parseInt(limit) || 20,
      });
      res.json({ success: true, data: result });
    } catch (err) { next(err); }
  }

  async apiCreate(req, res) {
    try {
      const category = await categoryService.create(req.body, req.storeId);
      res.status(201).json({ success: true, message: 'Kategori berhasil ditambahkan.', data: category });
    } catch (err) {
      res.status(err.statusCode || 500).json({ success: false, message: err.message });
    }
  }

  async apiUpdate(req, res) {
    try {
      const existing = await categoryService.getById(req.params.id);
      assertRecordStore(existing, req);
      const category = await categoryService.update(req.params.id, req.body);
      res.json({ success: true, message: 'Kategori berhasil diperbarui.', data: category });
    } catch (err) {
      res.status(err.statusCode || 500).json({ success: false, message: err.message });
    }
  }

  async apiToggleStatus(req, res) {
    try {
      const existing = await categoryService.getById(req.params.id);
      assertRecordStore(existing, req);
      const category = await categoryService.toggleStatus(req.params.id);
      res.json({ success: true, message: 'Status kategori berhasil diubah.', data: category });
    } catch (err) {
      res.status(err.statusCode || 500).json({ success: false, message: err.message });
    }
  }

  async exportCsv(req, res, next) {
    try {
      const { csv, filename } = await categoryService.exportCsv(req.storeId);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.status(200).send(csv);
    } catch (err) { next(err); }
  }

  async importTemplate(req, res) {
    const { csv, filename } = categoryService.getImportTemplate();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.status(200).send(csv);
  }

  async importCsv(req, res) {
    try {
      const summary = await categoryService.importCsv(req.body?.csv_text, req.storeId);
      const msg = `Berhasil mengimpor ${summary.imported} kategori (${summary.skipped} dilewati).`;
      return res.status(200).json({ success: true, message: msg, data: summary });
    } catch (err) {
      return res.status(err.statusCode || 500).json({ success: false, message: err.message });
    }
  }
}

module.exports = new CategoryController();
