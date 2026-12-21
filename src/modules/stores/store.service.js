const storeRepository = require('./store.repository');
const { logActivity } = require('../../utils/audit-log');

class StoreService {
  async getAll(options) {
    return await storeRepository.findAll(options);
  }

  async getAllActive() {
    return await storeRepository.findAllActive();
  }

  async getById(id) {
    const store = await storeRepository.findById(id);
    if (!store) {
      throw Object.assign(new Error('Toko tidak ditemukan.'), { statusCode: 404 });
    }
    return store;
  }

  async create(data, adminId = null, ipAddress = null) {
    const code = String(data.code || '').trim().toUpperCase();
    const existing = await storeRepository.findByCode(code);
    if (existing) {
      throw Object.assign(new Error(`Kode toko "${code}" sudah digunakan.`), { statusCode: 409 });
    }

    const id = await storeRepository.create({
      name: String(data.name).trim(),
      code,
      address: data.address ? String(data.address).trim() : null,
      phone: data.phone ? String(data.phone).trim() : null,
      invoice_prefix: String(data.invoice_prefix || 'INV').trim().toUpperCase(),
      receipt_footer: data.receipt_footer ? String(data.receipt_footer).trim() : null,
      is_active: true,
    });

    await logActivity(adminId, 'store_create', 'store', id, `Tambah toko baru: ${data.name} (${code})`, ipAddress, id);
    return await storeRepository.findById(id);
  }

  async update(id, data, adminId = null, ipAddress = null) {
    const target = await this.getById(id);
    const code = String(data.code || target.code).trim().toUpperCase();
    const existing = await storeRepository.findByCode(code);
    if (existing && Number(existing.id) !== Number(id)) {
      throw Object.assign(new Error(`Kode toko "${code}" sudah digunakan toko lain.`), { statusCode: 409 });
    }

    const isActive = data.is_active !== undefined
      ? (data.is_active === true || data.is_active === '1' || data.is_active === 1)
      : !!target.is_active;

    if (!isActive && target.is_active) {
      const activeCount = await storeRepository.countActive();
      if (activeCount <= 1) {
        throw Object.assign(new Error('Minimal harus ada 1 toko aktif.'), { statusCode: 422 });
      }
    }

    await storeRepository.update(id, {
      name: String(data.name).trim(),
      code,
      address: data.address ? String(data.address).trim() : null,
      phone: data.phone ? String(data.phone).trim() : null,
      invoice_prefix: String(data.invoice_prefix || target.invoice_prefix || 'INV').trim().toUpperCase(),
      receipt_footer: data.receipt_footer ? String(data.receipt_footer).trim() : null,
      is_active: isActive,
    });

    await logActivity(adminId, 'store_update', 'store', id, `Perbarui toko: ${data.name} (${code})`, ipAddress, id);
    return await storeRepository.findById(id);
  }

  async toggleStatus(id, adminId = null, ipAddress = null) {
    const target = await this.getById(id);
    if (target.is_active) {
      const activeCount = await storeRepository.countActive();
      if (activeCount <= 1) {
        throw Object.assign(new Error('Minimal harus ada 1 toko aktif.'), { statusCode: 422 });
      }
    }
    const newStatus = !target.is_active;
    await storeRepository.updateStatus(id, newStatus);
    await logActivity(
      adminId,
      'store_toggle_status',
      'store',
      id,
      `Ubah status toko ${target.name} menjadi ${newStatus ? 'Aktif' : 'Nonaktif'}`,
      ipAddress,
      id
    );
    return await storeRepository.findById(id);
  }
}

module.exports = new StoreService();
