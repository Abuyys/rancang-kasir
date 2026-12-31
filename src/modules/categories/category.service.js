const categoryRepository = require('./category.repository');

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
}

module.exports = new CategoryService();
