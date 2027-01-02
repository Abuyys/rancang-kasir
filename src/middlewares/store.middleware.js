const storeRepository = require('../modules/stores/store.repository');

function safeRefererPath(req, fallback = '/stores') {
  const ref = req.get('referer');
  if (!ref) return fallback;
  try {
    const parsed = new URL(ref);
    if (parsed.host !== req.get('host')) return fallback;
    return parsed.pathname + parsed.search;
  } catch (e) {
    return fallback;
  }
}

/**
 * Attach active store context to req and res.locals for authenticated users.
 * Cashiers are ALWAYS locked to req.session.user.store_id (never read from query/body).
 * Admin can switch between all stores (null) or one active store via session.activeStoreId.
 */
async function attachStoreContext(req, res, next) {
  res.locals.stores = [];
  res.locals.activeStoreId = null;
  res.locals.activeStore = null;
  res.locals.isAllStores = false;
  req.storeId = null;
  req.activeStore = null;
  req.isAllStores = false;

  const user = req.session?.user;
  if (!user) return next();

  try {
    const stores = await storeRepository.findAllActive();
    res.locals.stores = stores;

    if (user.role === 'admin') {
      const savedId = req.session.activeStoreId ? parseInt(req.session.activeStoreId, 10) : null;
      const matched = savedId ? stores.find(s => Number(s.id) === savedId) : null;
      if (savedId && !matched) {
        req.session.activeStoreId = null;
      }
      req.storeId = matched ? Number(matched.id) : null;
      req.activeStore = matched || null;
      req.isAllStores = req.storeId === null;
    } else {
      const assignedId = user.store_id ? parseInt(user.store_id, 10) : null;
      const matched = assignedId ? stores.find(s => Number(s.id) === assignedId) : null;
      req.storeId = assignedId;
      req.activeStore = matched || null;
      req.isAllStores = false;
      req.storeInactive = !matched;
    }

    res.locals.activeStoreId = req.storeId;
    res.locals.activeStore = req.activeStore;
    res.locals.isAllStores = req.isAllStores;
    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Guard for write/operational routes that must operate on a single store.
 * Prevents admin in "Semua Toko" mode from inserting records without a target store.
 */
function requireActiveStore(req, res, next) {
  if (req.storeId && req.activeStore) {
    return next();
  }

  const msg = req.session?.user?.role === 'admin'
    ? 'Pilih toko spesifik terlebih dahulu pada dropdown toko di pojok kanan atas.'
    : 'Akun kasir belum terhubung ke toko aktif. Hubungi admin.';

  const wantsJson = req.path.startsWith('/api/') || (req.get('accept') || '').includes('application/json');
  if (wantsJson) {
    return res.status(422).json({ success: false, message: msg });
  }

  if (req.session) req.session.error_msg = msg;
  const fallback = req.session?.user?.role === 'admin' ? '/stores' : '/auth/login';
  return res.redirect(safeRefererPath(req, fallback));
}

/**
 * Verify a cashier cannot read or mutate records from another store.
 */
function assertRecordStore(record, req) {
  if (!req.session?.user || req.session.user.role === 'admin') return;
  if (!record || Number(record.store_id) !== Number(req.storeId)) {
    throw Object.assign(new Error('Anda tidak memiliki akses ke data toko lain.'), { statusCode: 403 });
  }
}

module.exports = {
  attachStoreContext,
  requireActiveStore,
  assertRecordStore,
};
