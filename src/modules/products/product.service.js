const pool = require('../../config/database');
const productRepository = require('./product.repository');
const categoryRepository = require('../categories/category.repository');
const eanHelper = require('../../utils/ean13');
const { logActivity } = require('../../utils/audit-log');
const { buildCsv, csvTextCell, formatCleanNumber, parseCsv, parseNumber, parseBool, pickField } = require('../../utils/csv');

class ProductService {
  async getAll(options) {
    return await productRepository.findAll(options);
  }

  async getById(id) {
    const product = await productRepository.findById(id);
    if (!product) {
      throw Object.assign(new Error('Produk tidak ditemukan.'), { statusCode: 404 });
    }
    return product;
  }

  async getByBarcode(barcode, storeId = null) {
    if (!barcode || typeof barcode !== 'string') {
      throw Object.assign(new Error('Barcode tidak boleh kosong.'), { statusCode: 400 });
    }
    const cleaned = barcode.trim();
    const product = await productRepository.findByBarcode(cleaned, storeId);
    if (!product) {
      throw Object.assign(new Error(`Produk dengan barcode "${cleaned}" tidak ditemukan.`), { statusCode: 404 });
    }
    return product;
  }

  async create(data, userId = null, ipAddress = null, storeId = null) {
    const resolvedStoreId = parseInt(storeId || data.store_id, 10);
    if (!resolvedStoreId) {
      throw Object.assign(new Error('Pilih toko spesifik terlebih dahulu sebelum menambah produk.'), { statusCode: 422 });
    }
    data.store_id = resolvedStoreId;

    const category = await categoryRepository.findById(data.category_id);
    if (!category || Number(category.store_id) !== resolvedStoreId) {
      throw Object.assign(new Error('Kategori tidak ditemukan di toko ini.'), { statusCode: 422 });
    }

    const rawSku = data.sku !== undefined && data.sku !== null ? String(data.sku).trim() : '';
    if (!rawSku) {
      data.sku = await productRepository.generateNextSku(resolvedStoreId);
    } else {
      data.sku = rawSku;
      const existingSku = await productRepository.findBySku(data.sku, resolvedStoreId);
      if (existingSku) {
        throw Object.assign(new Error('SKU sudah digunakan di toko ini.'), { statusCode: 409 });
      }
    }

    if (data.min_stock === '' || data.min_stock === null || data.min_stock === undefined) {
      data.min_stock = 2;
    } else {
      const parsedMin = parseFloat(data.min_stock);
      if (isNaN(parsedMin) || parsedMin < 2) {
        throw Object.assign(new Error('Stok minimum tidak boleh kurang dari 2.'), { statusCode: 422 });
      }
      data.min_stock = parsedMin;
    }
    if (data.barcode && String(data.barcode).trim() !== '') {
      const cleanedBarcode = String(data.barcode).trim();
      const validation = eanHelper.validateBarcode(cleanedBarcode);
      if (!validation.valid) {
        throw Object.assign(new Error(validation.error || 'Format atau check-digit barcode tidak valid.'), { statusCode: 422 });
      }
      const existingBarcode = await productRepository.findByBarcode(cleanedBarcode, resolvedStoreId);
      if (existingBarcode) {
        throw Object.assign(new Error(`Barcode "${cleanedBarcode}" sudah digunakan oleh produk "${existingBarcode.name}" di toko ini.`), { statusCode: 409 });
      }
      data.barcode = cleanedBarcode;
      data.barcode_type = validation.type;
      data.barcode_source = (cleanedBarcode.startsWith('200') && validation.type === 'ean13') ? 'internal' : 'manufacturer';
      if (data.barcode_source === 'internal') {
        data.barcode_generated_at = new Date();
      }
    } else {
      data.barcode = null;
      data.barcode_type = null;
      data.barcode_source = null;
      data.barcode_generated_at = null;
    }

    if (parseFloat(data.selling_price) <= 0) {
      throw Object.assign(new Error('Harga jual harus lebih dari 0.'), { statusCode: 422 });
    }
    // Handle checkbox: is_active comes as '1' string or undefined
    data.is_active = data.is_active ? true : false;
    const id = await productRepository.create(data);

    if (data.barcode) {
      await logActivity(
        userId,
        'barcode_create',
        'product',
        String(id),
        `Tambah barcode ${data.barcode} (${data.barcode_type}) pada produk baru "${data.name}"`,
        ipAddress,
        resolvedStoreId
      );
    }

    return await productRepository.findById(id);
  }

  async update(id, data, userId = null, ipAddress = null) {
    const product = await productRepository.findById(id);
    if (!product) {
      throw Object.assign(new Error('Produk tidak ditemukan.'), { statusCode: 404 });
    }
    const category = await categoryRepository.findById(data.category_id);
    if (!category || Number(category.store_id) !== Number(product.store_id)) {
      throw Object.assign(new Error('Kategori tidak ditemukan di toko produk ini.'), { statusCode: 422 });
    }
    const rawSku = data.sku !== undefined && data.sku !== null ? String(data.sku).trim() : '';
    data.sku = rawSku || product.sku;
    const existingSku = await productRepository.findBySku(data.sku, product.store_id);
    if (existingSku && existingSku.id !== parseInt(id)) {
      throw Object.assign(new Error('SKU sudah digunakan produk lain di toko ini.'), { statusCode: 409 });
    }
    if (data.min_stock === '' || data.min_stock === null || data.min_stock === undefined) {
      data.min_stock = Math.max(2, parseFloat(product.min_stock) || 2);
    } else {
      const parsedMin = parseFloat(data.min_stock);
      if (isNaN(parsedMin) || parsedMin < 2) {
        throw Object.assign(new Error('Stok minimum tidak boleh kurang dari 2.'), { statusCode: 422 });
      }
      data.min_stock = parsedMin;
    }

    const oldBarcode = product.barcode;
    let barcodeChanged = false;

    if (data.barcode && String(data.barcode).trim() !== '') {
      const cleanedBarcode = String(data.barcode).trim();
      const validation = eanHelper.validateBarcode(cleanedBarcode);
      if (!validation.valid) {
        throw Object.assign(new Error(validation.error || 'Format atau check-digit barcode tidak valid.'), { statusCode: 422 });
      }
      const existingBarcode = await productRepository.findByBarcode(cleanedBarcode, product.store_id);
      if (existingBarcode && existingBarcode.id !== parseInt(id)) {
        throw Object.assign(new Error(`Barcode "${cleanedBarcode}" sudah digunakan oleh produk "${existingBarcode.name}" di toko ini.`), { statusCode: 409 });
      }
      data.barcode = cleanedBarcode;
      data.barcode_type = validation.type;
      data.barcode_source = (cleanedBarcode.startsWith('200') && validation.type === 'ean13') ? 'internal' : 'manufacturer';
      if (oldBarcode !== cleanedBarcode) {
        barcodeChanged = true;
        if (data.barcode_source === 'internal' && !product.barcode_generated_at) {
          data.barcode_generated_at = new Date();
        }
      }
    } else {
      if (oldBarcode) {
        barcodeChanged = true;
      }
      data.barcode = null;
      data.barcode_type = null;
      data.barcode_source = null;
      data.barcode_generated_at = null;
    }

    if (parseFloat(data.selling_price) <= 0) {
      throw Object.assign(new Error('Harga jual harus lebih dari 0.'), { statusCode: 422 });
    }
    data.is_active = data.is_active ? true : false;
    await productRepository.update(id, data);

    if (barcodeChanged) {
      await logActivity(
        userId,
        'barcode_update',
        'product',
        String(id),
        `Perubahan barcode produk "${product.name}" dari "${oldBarcode || '-'}" menjadi "${data.barcode || '-'}"`,
        ipAddress,
        product.store_id
      );
    }

    return await productRepository.findById(id);
  }

  async toggleStatus(id) {
    const product = await productRepository.findById(id);
    if (!product) {
      throw Object.assign(new Error('Produk tidak ditemukan.'), { statusCode: 404 });
    }
    const newStatus = !product.is_active;
    await productRepository.updateStatus(id, newStatus);
    return await productRepository.findById(id);
  }

  async exportCsv(storeId = null) {
    const rows = await productRepository.findAllForExport({ storeId });
    const headers = ['SKU', 'Barcode', 'Nama Produk', 'Kategori', 'Satuan', 'Harga Modal', 'Harga Jual', 'Stok', 'Stok Minimum', 'Status'];
    const data = rows.map(p => [
      p.sku,
      csvTextCell(p.barcode),
      p.name,
      p.category_name || '',
      p.unit || 'pcs',
      formatCleanNumber(p.cost_price),
      formatCleanNumber(p.selling_price),
      formatCleanNumber(p.stock),
      formatCleanNumber(p.min_stock ?? 2),
      p.is_active ? 'Aktif' : 'Nonaktif',
    ]);
    return {
      csv: buildCsv(headers, data),
      filename: `produk-${new Date().toISOString().split('T')[0]}.csv`,
    };
  }

  getImportTemplate() {
    const headers = ['SKU', 'Barcode', 'Nama Produk', 'Kategori', 'Satuan', 'Harga Modal', 'Harga Jual', 'Stok', 'Stok Minimum', 'Status'];
    const sample = [
      ['', csvTextCell('8998866200317'), 'Contoh Indomie Goreng', 'Makanan', 'pcs', 2800, 3500, 24, 2, 'Aktif'],
      ['MN-001', '', 'Contoh Air Mineral 600ml', 'Minuman', 'botol', 2000, 3000, 12, 2, 'Aktif'],
    ];
    return {
      csv: buildCsv(headers, sample),
      filename: 'template-import-produk.csv',
    };
  }

  async importCsv(csvText, userId, storeId, ipAddress = null) {
    const resolvedStoreId = parseInt(storeId, 10);
    if (!resolvedStoreId) {
      throw Object.assign(new Error('Pilih toko spesifik terlebih dahulu sebelum import produk.'), { statusCode: 422 });
    }
    const { rows } = parseCsv(csvText);
    if (rows.length === 0) {
      throw Object.assign(new Error('File CSV kosong atau tidak memiliki baris data.'), { statusCode: 422 });
    }

    const catCache = new Map();
    const existingCats = await categoryRepository.findAll({ storeId: resolvedStoreId, limit: 10000 });
    existingCats.data.forEach(c => catCache.set(c.name.trim().toLowerCase(), c.id));

    let imported = 0;
    let skipped = 0;
    let createdCategories = 0;
    const errors = [];

    for (const { rowNum, data } of rows) {
      try {
        const name = String(pickField(data, ['name', 'nama', 'nama_produk'])).trim();
        if (!name || name.length < 2) {
          throw new Error('Nama produk wajib diisi (minimal 2 karakter).');
        }
        const categoryName = String(pickField(data, ['category', 'kategori'])).trim();
        if (!categoryName) {
          throw new Error('Kategori wajib diisi.');
        }

        const sellingPrice = parseNumber(pickField(data, ['selling_price', 'harga_jual']), NaN);
        if (!Number.isFinite(sellingPrice) || sellingPrice <= 0) {
          throw new Error('Harga jual harus berupa angka lebih dari 0.');
        }

        const costPrice = parseNumber(pickField(data, ['cost_price', 'harga_modal']), 0);
        if (!Number.isFinite(costPrice) || costPrice < 0) {
          throw new Error('Harga modal tidak valid.');
        }

        const stock = parseNumber(pickField(data, ['stock', 'stok']), 0);
        if (!Number.isFinite(stock) || stock < 0) {
          throw new Error('Stok tidak valid (harus >= 0).');
        }

        const minStockRaw = pickField(data, ['min_stock', 'min_stok', 'stok_minimum']);
        const minStock = minStockRaw === '' ? 2 : parseNumber(minStockRaw, 2);
        if (!Number.isFinite(minStock) || minStock < 2) {
          throw new Error('Stok minimum tidak boleh kurang dari 2.');
        }

        const rawSku = String(pickField(data, ['sku', 'kode'])).trim();
        const barcode = String(pickField(data, ['barcode'])).trim();
        const unit = String(pickField(data, ['unit', 'satuan'])).trim() || 'pcs';
        const isActive = parseBool(pickField(data, ['is_active', 'status', 'aktif']), true);

        const catKey = categoryName.toLowerCase();
        let categoryId = catCache.get(catKey);
        if (!categoryId) {
          categoryId = await categoryRepository.create({ store_id: resolvedStoreId, name: categoryName, description: null });
          catCache.set(catKey, categoryId);
          createdCategories++;
        }

        const created = await this.create({
          category_id: categoryId,
          sku: rawSku || undefined,
          barcode: barcode || null,
          name,
          unit,
          cost_price: costPrice,
          selling_price: sellingPrice,
          stock,
          min_stock: minStock,
          is_active: isActive ? '1' : '',
        }, userId, ipAddress, resolvedStoreId);

        if (stock > 0 && userId) {
          await pool.execute(
            `INSERT INTO stock_movements (store_id, product_id, user_id, movement_type, quantity_change, stock_before, stock_after, reference_type, reference_id, note, created_at)
             VALUES (?, ?, ?, 'adjustment_in', ?, 0, ?, 'csv_import', ?, 'Stok awal via Import CSV', NOW())`,
            [resolvedStoreId, created.id, userId, stock, stock, created.id]
          );
        }
        imported++;
      } catch (err) {
        skipped++;
        errors.push({ row: rowNum, message: err.message });
      }
    }

    return { imported, skipped, createdCategories, errors };
  }
}

module.exports = new ProductService();
