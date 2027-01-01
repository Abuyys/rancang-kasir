const pool = require('../../config/database');
const inventoryRepository = require('./inventory.repository');
const { buildCsv, csvTextCell, formatCleanNumber, parseCsv, parseNumber, pickField } = require('../../utils/csv');

class InventoryService {
  async getStockSummary(options) {
    return await inventoryRepository.getStockSummary(options);
  }

  async getMovements(options) {
    return await inventoryRepository.getMovements(options);
  }

  async createAdjustment({ store_id, product_id, type, quantity, reason, user_id }) {
    const resolvedStoreId = parseInt(store_id, 10);
    if (!resolvedStoreId) {
      throw Object.assign(new Error('Pilih toko spesifik terlebih dahulu sebelum menyesuaikan stok.'), { statusCode: 422 });
    }
    if (!reason || reason.trim() === '') {
      throw Object.assign(new Error('Alasan penyesuaian stok wajib diisi.'), { statusCode: 422 });
    }

    const qty = parseFloat(quantity);
    if (isNaN(qty) || qty <= 0) {
      throw Object.assign(new Error('Jumlah harus lebih dari 0.'), { statusCode: 422 });
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      const product = await inventoryRepository.getProductForUpdate(conn, product_id, resolvedStoreId);
      if (!product) throw Object.assign(new Error('Produk tidak ditemukan di toko ini.'), { statusCode: 404 });

      const stockBefore = parseFloat(product.stock);
      let quantityChange, movementType;

      if (type === 'in') {
        quantityChange = qty;
        movementType = 'adjustment_in';
      } else {
        quantityChange = -qty;
        movementType = 'adjustment_out';
      }

      const stockAfter = stockBefore + quantityChange;

      if (stockAfter < 0) {
        throw Object.assign(
          new Error(`Stok tidak boleh negatif. Stok saat ini: ${stockBefore}, pengurangan: ${qty}.`),
          { statusCode: 422 }
        );
      }

      await inventoryRepository.updateStock(conn, product_id, stockAfter);
      await inventoryRepository.createMovement(conn, {
        store_id: product.store_id,
        product_id, user_id, movement_type: movementType,
        quantity_change: quantityChange, stock_before: stockBefore, stock_after: stockAfter,
        reference_type: 'adjustment', note: reason,
      });

      await conn.commit();
      return { product_name: product.name, stockBefore, stockAfter, quantityChange };
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async createBulkAdjustment({ store_id, items, type, reason, user_id }) {
    const resolvedStoreId = parseInt(store_id, 10);
    if (!resolvedStoreId) {
      throw Object.assign(new Error('Pilih toko spesifik terlebih dahulu sebelum menyesuaikan stok.'), { statusCode: 422 });
    }
    if (!reason || reason.trim() === '') {
      throw Object.assign(new Error('Alasan penyesuaian stok wajib diisi.'), { statusCode: 422 });
    }
    if (!Array.isArray(items) || items.length === 0) {
      throw Object.assign(new Error('Pilih minimal 1 produk.'), { statusCode: 422 });
    }

    // Merge duplicate product rows and sort IDs for deterministic row locking
    const qtyByProduct = new Map();
    for (const raw of items) {
      const pid = parseInt(raw.product_id, 10);
      const qty = parseFloat(raw.quantity);
      if (!Number.isInteger(pid) || pid < 1) {
        throw Object.assign(new Error('Ada produk yang tidak valid.'), { statusCode: 422 });
      }
      if (!Number.isFinite(qty) || qty <= 0) {
        throw Object.assign(new Error('Jumlah setiap produk harus lebih dari 0.'), { statusCode: 422 });
      }
      qtyByProduct.set(pid, (qtyByProduct.get(pid) || 0) + qty);
    }

    const sortedEntries = [...qtyByProduct.entries()].sort((a, b) => a[0] - b[0]);
    const movementType = type === 'in' ? 'adjustment_in' : 'adjustment_out';
    const results = [];

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      for (const [productId, qty] of sortedEntries) {
        const product = await inventoryRepository.getProductForUpdate(conn, productId, resolvedStoreId);
        if (!product) {
          throw Object.assign(new Error(`Produk ID ${productId} tidak ditemukan di toko ini.`), { statusCode: 404 });
        }
        const stockBefore = parseFloat(product.stock);
        const quantityChange = type === 'in' ? qty : -qty;
        const stockAfter = stockBefore + quantityChange;

        if (stockAfter < 0) {
          throw Object.assign(
            new Error(`Stok "${product.name}" tidak boleh negatif. Saat ini: ${stockBefore}, pengurangan: ${qty}.`),
            { statusCode: 422 }
          );
        }

        await inventoryRepository.updateStock(conn, productId, stockAfter);
        await inventoryRepository.createMovement(conn, {
          store_id: product.store_id,
          product_id: productId,
          user_id,
          movement_type: movementType,
          quantity_change: quantityChange,
          stock_before: stockBefore,
          stock_after: stockAfter,
          reference_type: 'adjustment',
          note: reason.trim(),
        });
        results.push({ product_id: productId, product_name: product.name, stockBefore, stockAfter, quantityChange });
      }

      await conn.commit();
      return { count: results.length, results };
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async exportCsv(storeId = null) {
    const rows = await inventoryRepository.findAllForExport(storeId);
    const headers = ['SKU', 'Barcode', 'Nama Produk', 'Kategori', 'Satuan', 'Stok', 'Stok Minimum'];
    const data = rows.map(p => [
      p.sku,
      csvTextCell(p.barcode),
      p.name,
      p.category_name || '',
      p.unit || 'pcs',
      formatCleanNumber(p.stock),
      formatCleanNumber(p.min_stock),
    ]);
    return {
      csv: buildCsv(headers, data),
      filename: `persediaan-${new Date().toISOString().split('T')[0]}.csv`,
    };
  }

  async getImportTemplate(storeId = null) {
    const rows = await inventoryRepository.findAllForExport(storeId);
    const headers = ['SKU', 'Barcode', 'Nama Produk', 'Kategori', 'Satuan', 'Stok', 'Stok Minimum'];
    const data = rows.length > 0
      ? rows.map(p => [p.sku, csvTextCell(p.barcode), p.name, p.category_name || '', p.unit || 'pcs', formatCleanNumber(p.stock), formatCleanNumber(p.min_stock)])
      : [['PRD-0001', '', 'Contoh Produk', 'Makanan', 'pcs', 20, 2]];
    return {
      csv: buildCsv(headers, data),
      filename: 'template-update-stok.csv',
    };
  }

  async importCsv(csvText, userId, storeId) {
    const resolvedStoreId = parseInt(storeId, 10);
    if (!resolvedStoreId) {
      throw Object.assign(new Error('Pilih toko spesifik terlebih dahulu sebelum import stok.'), { statusCode: 422 });
    }
    const { rows } = parseCsv(csvText);
    if (rows.length === 0) {
      throw Object.assign(new Error('File CSV kosong atau tidak memiliki baris data.'), { statusCode: 422 });
    }

    let updated = 0;
    let skipped = 0;
    const errors = [];

    const conn = await pool.getConnection();
    try {
      for (const { rowNum, data } of rows) {
        try {
          const sku = String(pickField(data, ['sku', 'kode'])).trim();
          const barcode = String(pickField(data, ['barcode'])).trim();
          if (!sku && !barcode) throw new Error('SKU atau barcode wajib diisi.');

          const newStock = parseNumber(pickField(data, ['stock', 'stok', 'current_stock']), NaN);
          if (!Number.isFinite(newStock) || newStock < 0) {
            throw new Error('Stok tidak valid (harus angka >= 0).');
          }

          const minStockRaw = pickField(data, ['min_stock', 'min_stok', 'stok_minimum']);
          const newMinStock = minStockRaw === '' ? null : parseNumber(minStockRaw, NaN);
          if (newMinStock !== null && (!Number.isFinite(newMinStock) || newMinStock < 2)) {
            throw new Error('Stok minimum tidak boleh kurang dari 2.');
          }

          await conn.beginTransaction();
          const product = await inventoryRepository.findProductBySkuOrBarcodeForUpdate(conn, resolvedStoreId, sku, barcode);
          if (!product) {
            await conn.rollback();
            throw new Error(`Produk (${sku || barcode}) tidak ditemukan di toko ini.`);
          }

          const stockBefore = parseFloat(product.stock);
          const delta = newStock - stockBefore;

          if (newMinStock !== null) {
            await conn.execute('UPDATE products SET stock = ?, min_stock = ? WHERE id = ?', [newStock, newMinStock, product.id]);
          } else {
            await conn.execute('UPDATE products SET stock = ? WHERE id = ?', [newStock, product.id]);
          }

          if (delta !== 0) {
            await inventoryRepository.createMovement(conn, {
              store_id: resolvedStoreId,
              product_id: product.id,
              user_id: userId,
              movement_type: delta > 0 ? 'adjustment_in' : 'adjustment_out',
              quantity_change: delta,
              stock_before: stockBefore,
              stock_after: newStock,
              reference_type: 'csv_import',
              note: 'Update stok via Import CSV',
            });
          }

          await conn.commit();
          updated++;
        } catch (err) {
          try { await conn.rollback(); } catch (_) {}
          skipped++;
          errors.push({ row: rowNum, message: err.message });
        }
      }
    } finally {
      conn.release();
    }

    return { updated, skipped, errors };
  }
}

module.exports = new InventoryService();
