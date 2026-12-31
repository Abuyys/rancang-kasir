const categoryRepository = require('./category.repository');
const { buildCsv, parseCsv, parseBool, pickField } = require('../../utils/csv');

class CategoryService {
  async getAll(options) {
    return await categoryRepository.findAll(options);
  }

  async getAllActive(storeId = null) {
    return await categoryRepository.findAllActive(storeId);
  }

  async getById(id) {
    const category = await categoryRepository.findById(id);
    if (!category) {
      throw Object.assign(new Error('Kategori tidak ditemukan.'), { statusCode: 404 });
    }
    return category;
  }

  async create({ name, description }, storeId = null) {
    const resolvedStoreId = parseInt(storeId, 10);
    if (!resolvedStoreId) {
      throw Object.assign(new Error('Pilih toko spesifik terlebih dahulu sebelum menambah kategori.'), { statusCode: 422 });
    }
    const existing = await categoryRepository.findByName(name, resolvedStoreId);
    if (existing) {
      throw Object.assign(new Error('Nama kategori sudah digunakan di toko ini.'), { statusCode: 409 });
    }
    const id = await categoryRepository.create({ store_id: resolvedStoreId, name, description });
    return await categoryRepository.findById(id);
  }

  async update(id, { name, description }) {
    const category = await categoryRepository.findById(id);
    if (!category) {
      throw Object.assign(new Error('Kategori tidak ditemukan.'), { statusCode: 404 });
    }
    const existing = await categoryRepository.findByName(name, category.store_id);
    if (existing && existing.id !== parseInt(id)) {
      throw Object.assign(new Error('Nama kategori sudah digunakan di toko ini.'), { statusCode: 409 });
    }
    await categoryRepository.update(id, { name, description });
    return await categoryRepository.findById(id);
  }

  async toggleStatus(id) {
    const category = await categoryRepository.findById(id);
    if (!category) {
      throw Object.assign(new Error('Kategori tidak ditemukan.'), { statusCode: 404 });
    }
    if (category.is_active) {
      const productCount = await categoryRepository.countProducts(id);
      if (productCount > 0) {
        throw Object.assign(
          new Error(`Kategori masih memiliki ${productCount} produk. Pindahkan atau nonaktifkan produk terlebih dahulu.`),
          { statusCode: 422 }
        );
      }
    }
    const newStatus = !category.is_active;
    await categoryRepository.updateStatus(id, newStatus);
    return await categoryRepository.findById(id);
  }

  async exportCsv(storeId = null) {
    const rows = await categoryRepository.findAllForExport(storeId);
    const headers = ['Nama Kategori', 'Deskripsi', 'Status'];
    const data = rows.map(c => [c.name, c.description || '', c.is_active ? 'Aktif' : 'Nonaktif']);
    return {
      csv: buildCsv(headers, data),
      filename: `kategori-${new Date().toISOString().split('T')[0]}.csv`,
    };
  }

  getImportTemplate() {
    const headers = ['Nama Kategori', 'Deskripsi', 'Status'];
    const sample = [
      ['Makanan Ringan', 'Snack, biskuit, keripik', 'Aktif'],
      ['Minuman Dingin', 'Air mineral, teh botol, kopi', 'Aktif'],
    ];
    return {
      csv: buildCsv(headers, sample),
      filename: 'template-import-kategori.csv',
    };
  }

  async importCsv(csvText, storeId) {
    const resolvedStoreId = parseInt(storeId, 10);
    if (!resolvedStoreId) {
      throw Object.assign(new Error('Pilih toko spesifik terlebih dahulu sebelum import kategori.'), { statusCode: 422 });
    }
    const { rows } = parseCsv(csvText);
    if (rows.length === 0) {
      throw Object.assign(new Error('File CSV kosong atau tidak memiliki baris data.'), { statusCode: 422 });
    }

    let imported = 0;
    let skipped = 0;
    const errors = [];

    for (const { rowNum, data } of rows) {
      try {
        const name = String(pickField(data, ['name', 'nama', 'nama_kategori'])).trim();
        if (!name || name.length < 2) throw new Error('Nama kategori wajib diisi (minimal 2 karakter).');
        const description = String(pickField(data, ['description', 'deskripsi'])).trim() || null;
        const isActive = parseBool(pickField(data, ['is_active', 'status', 'aktif']), true);

        const existing = await categoryRepository.findByName(name, resolvedStoreId);
        if (existing) throw new Error(`Kategori "${name}" sudah ada di toko ini.`);

        const id = await categoryRepository.create({ store_id: resolvedStoreId, name, description });
        if (!isActive) await categoryRepository.updateStatus(id, false);
        imported++;
      } catch (err) {
        skipped++;
        errors.push({ row: rowNum, message: err.message });
      }
    }

    return { imported, skipped, errors };
  }
}

module.exports = new CategoryService();
