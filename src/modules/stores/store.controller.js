const storeService = require('./store.service');

function safeRefererPath(req) {
  const ref = req.get('referer');
  if (!ref) return '/dashboard';
  try {
    const parsed = new URL(ref);
    if (parsed.host !== req.get('host')) return '/dashboard';
    return parsed.pathname + parsed.search;
  } catch (e) {
    return '/dashboard';
  }
}

class StoreController {
  async index(req, res, next) {
    try {
      const { search, status } = req.query;
      const isActive = status === 'active' ? true : status === 'inactive' ? false : null;
      const stores = await storeService.getAll({ search: search || '', isActive });
      res.render('stores/index', {
        title: 'Kelola Toko / Cabang',
        storeList: stores,
        filters: { search: search || '', status: status || '' },
      });
    } catch (err) {
      next(err);
    }
  }

  createForm(req, res) {
    res.render('stores/form', { title: 'Tambah Toko / Cabang', store: null });
  }

  async create(req, res, next) {
    try {
      await storeService.create(req.body, req.session.user.id, req.ip);
      req.session.success_msg = 'Toko baru berhasil ditambahkan.';
      return res.redirect('/stores');
    } catch (err) {
      if ([409, 422].includes(err.statusCode)) {
        req.session.error_msg = err.message;
        return res.redirect('/stores/create');
      }
      next(err);
    }
  }

  async editForm(req, res, next) {
    try {
      const store = await storeService.getById(req.params.id);
      res.render('stores/form', { title: `Edit Toko - ${store.name}`, store });
    } catch (err) {
      next(err);
    }
  }

  async update(req, res, next) {
    try {
      await storeService.update(req.params.id, req.body, req.session.user.id, req.ip);
      req.session.success_msg = 'Data toko berhasil diperbarui.';
      return res.redirect('/stores');
    } catch (err) {
      if ([409, 422, 404].includes(err.statusCode)) {
        req.session.error_msg = err.message;
        return res.redirect(`/stores/${req.params.id}/edit`);
      }
      next(err);
    }
  }

  async toggleStatus(req, res) {
    try {
      const store = await storeService.toggleStatus(req.params.id, req.session.user.id, req.ip);
      if (!store.is_active && Number(req.session.activeStoreId) === Number(store.id)) {
        req.session.activeStoreId = null;
      }
      req.session.success_msg = `Status toko ${store.name} diubah menjadi ${store.is_active ? 'Aktif' : 'Nonaktif'}.`;
    } catch (err) {
      req.session.error_msg = err.message;
    }
    return res.redirect('/stores');
  }

  async switchStore(req, res) {
    const raw = req.body.store_id;
    const redirectTo = safeRefererPath(req);
    try {
      if (raw === 'all' || raw === '' || raw === null || raw === undefined) {
        req.session.activeStoreId = null;
        return res.redirect(redirectTo);
      }
      const id = parseInt(raw, 10);
      if (isNaN(id) || id <= 0) {
        req.session.error_msg = 'Pilihan toko tidak valid.';
        return res.redirect(redirectTo);
      }
      const store = await storeService.getById(id);
      if (!store.is_active) {
        req.session.error_msg = `Toko "${store.name}" sedang nonaktif.`;
        return res.redirect(redirectTo);
      }
      req.session.activeStoreId = Number(store.id);
      return res.redirect(redirectTo);
    } catch (err) {
      req.session.error_msg = err.message;
      return res.redirect(redirectTo);
    }
  }

  async apiIndex(req, res) {
    try {
      const stores = await storeService.getAllActive();
      res.json({ success: true, data: stores });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  async apiCreate(req, res) {
    try {
      const store = await storeService.create(req.body, req.session.user.id, req.ip);
      res.status(201).json({ success: true, message: 'Toko ditambahkan.', data: store });
    } catch (err) {
      res.status(err.statusCode || 500).json({ success: false, message: err.message });
    }
  }

  async apiUpdate(req, res) {
    try {
      const store = await storeService.update(req.params.id, req.body, req.session.user.id, req.ip);
      res.json({ success: true, message: 'Toko diperbarui.', data: store });
    } catch (err) {
      res.status(err.statusCode || 500).json({ success: false, message: err.message });
    }
  }
}

module.exports = new StoreController();
