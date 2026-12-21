const pool = require('../../config/database');
const purchaseRepository = require('./purchase.repository');
const { generatePurchaseNumber } = require('../../utils/invoice-number');

class PurchaseService {
  async getAll(options) { return await purchaseRepository.findAll(options); }

  async getById(id) {
    const purchase = await purchaseRepository.findById(id);
    if (!purchase) throw Object.assign(new Error('Pembelian tidak ditemukan.'), { statusCode: 404 });
    return purchase;
  }

  async create(data, userId, storeId) {
    const resolvedStoreId = parseInt(storeId, 10);
    if (!resolvedStoreId) {
      throw Object.assign(new Error('Pilih toko spesifik terlebih dahulu sebelum membuat pembelian.'), { statusCode: 422 });
    }
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      const purchaseNumber = await generatePurchaseNumber(conn, resolvedStoreId);

      // Calculate totals & verify every product belongs to this store
      let subtotal = 0;
      const items = data.items.filter(item => item.product_id && item.quantity > 0);
      if (items.length === 0) throw Object.assign(new Error('Minimal satu item produk.'), { statusCode: 422 });

      for (const item of items) {
        const [prodRows] = await conn.execute(
          'SELECT id FROM products WHERE id = ? AND store_id = ?',
          [item.product_id, resolvedStoreId]
        );
        if (prodRows.length === 0) {
          throw Object.assign(new Error(`Produk ID ${item.product_id} tidak ditemukan di toko ini.`), { statusCode: 422 });
        }
        item.quantity = parseFloat(item.quantity);
        item.unit_cost = parseFloat(item.unit_cost);
        subtotal += item.quantity * item.unit_cost;
      }

      const discount = parseFloat(data.discount) || 0;
      const total = subtotal - discount;

      const purchaseId = await purchaseRepository.create(conn, {
        store_id: resolvedStoreId,
        purchase_number: purchaseNumber,
        supplier_id: data.supplier_id,
        user_id: userId,
        supplier_invoice_number: data.supplier_invoice_number,
        subtotal, discount, total,
        status: 'received',
        notes: data.notes,
      });

      await purchaseRepository.createItems(conn, purchaseId, items);

      // Add purchased quantities directly into stock & record movements atomically
      for (const item of items) {
        const [productRows] = await conn.execute(
          'SELECT id, stock FROM products WHERE id = ? AND store_id = ? FOR UPDATE',
          [item.product_id, resolvedStoreId]
        );
        if (productRows.length === 0) {
          throw Object.assign(new Error(`Produk ID ${item.product_id} tidak ditemukan di toko ini.`), { statusCode: 422 });
        }

        const stockBefore = parseFloat(productRows[0].stock);
        const quantityChange = parseFloat(item.quantity);
        const stockAfter = stockBefore + quantityChange;

        await conn.execute(
          'UPDATE products SET stock = ?, cost_price = ? WHERE id = ?',
          [stockAfter, item.unit_cost, item.product_id]
        );

        await conn.execute(
          `INSERT INTO stock_movements (store_id, product_id, user_id, movement_type, quantity_change, stock_before, stock_after, reference_type, reference_id, note, created_at)
           VALUES (?, ?, ?, 'purchase', ?, ?, ?, 'purchase', ?, ?, NOW())`,
          [resolvedStoreId, item.product_id, userId, quantityChange, stockBefore, stockAfter, purchaseId, `Pembelian ${purchaseNumber}`]
        );
      }

      await conn.commit();
      return await purchaseRepository.findById(purchaseId);
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async receive(id, userId) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      // Lock purchase row
      const purchase = await purchaseRepository.findByIdForUpdate(conn, id);
      if (!purchase) throw Object.assign(new Error('Pembelian tidak ditemukan.'), { statusCode: 404 });
      if (purchase.status !== 'draft') throw Object.assign(new Error('Pembelian ini sudah diterima atau dibatalkan.'), { statusCode: 422 });

      // Get items
      const items = await purchaseRepository.getItemsByPurchaseId(conn, id);

      // Update stock for each item
      for (const item of items) {
        // Lock product row scoped to purchase's store
        const [productRows] = await conn.execute(
          'SELECT id, store_id, stock, name FROM products WHERE id = ? AND store_id = ? FOR UPDATE',
          [item.product_id, purchase.store_id]
        );
        if (productRows.length === 0) throw new Error(`Produk ID ${item.product_id} tidak ditemukan di toko pembelian ini.`);

        const product = productRows[0];
        const stockBefore = parseFloat(product.stock);
        const quantityChange = parseFloat(item.quantity);
        const stockAfter = stockBefore + quantityChange;

        // Update product stock
        await conn.execute('UPDATE products SET stock = ?, cost_price = ? WHERE id = ?',
          [stockAfter, item.unit_cost, item.product_id]);

        // Record stock movement
        await conn.execute(
          `INSERT INTO stock_movements (store_id, product_id, user_id, movement_type, quantity_change, stock_before, stock_after, reference_type, reference_id, note, created_at)
           VALUES (?, ?, ?, 'purchase', ?, ?, ?, 'purchase', ?, ?, NOW())`,
          [purchase.store_id, item.product_id, userId, quantityChange, stockBefore, stockAfter, id, `Penerimaan ${purchase.purchase_number}`]
        );
      }

      // Update purchase status
      await purchaseRepository.updateStatus(conn, id, 'received', { received_at: new Date() });
      await conn.commit();
      return await purchaseRepository.findById(id);
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async cancel(id) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const purchase = await purchaseRepository.findByIdForUpdate(conn, id);
      if (!purchase) throw Object.assign(new Error('Pembelian tidak ditemukan.'), { statusCode: 404 });
      if (purchase.status !== 'draft') throw Object.assign(new Error('Hanya pembelian draft yang bisa dibatalkan.'), { statusCode: 422 });
      await purchaseRepository.updateStatus(conn, id, 'cancelled');
      await conn.commit();
      return await purchaseRepository.findById(id);
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }
}

module.exports = new PurchaseService();
