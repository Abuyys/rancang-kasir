const pool = require('../../config/database');

class ProductRepository {
  async findAll({ search = '', categoryId = null, isActive = null, barcodeStatus = null, storeId = null, page = 1, limit = 20 } = {}) {
    let where = 'WHERE 1=1';
    const params = [];

    if (storeId) {
      where += ' AND p.store_id = ?';
      params.push(storeId);
    }
    if (search) {
      where += ' AND (p.name LIKE ? OR p.sku LIKE ? OR p.barcode LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (categoryId) {
      where += ' AND p.category_id = ?';
      params.push(categoryId);
    }
    if (isActive !== null) {
      where += ' AND p.is_active = ?';
      params.push(isActive);
    }
    if (barcodeStatus === 'with_barcode') {
      where += " AND (p.barcode IS NOT NULL AND TRIM(p.barcode) != '')";
    } else if (barcodeStatus === 'without_barcode') {
      where += " AND (p.barcode IS NULL OR TRIM(p.barcode) = '')";
    }

    const [countResult] = await pool.execute(
      `SELECT COUNT(*) as total FROM products p ${where}`, params
    );
    const total = countResult[0].total;

    const offset = (page - 1) * limit;
    const [rows] = await pool.query(
      `SELECT p.*, c.name as category_name, s.name as store_name, s.code as store_code
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN stores s ON s.id = p.store_id
       ${where}
       ORDER BY p.name ASC
       LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), parseInt(offset)]
    );

    return { data: rows, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findById(id) {
    const [rows] = await pool.execute(
      `SELECT p.*, c.name as category_name, s.name as store_name, s.code as store_code
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN stores s ON s.id = p.store_id
       WHERE p.id = ?`, [id]
    );
    return rows.length > 0 ? rows[0] : null;
  }

  async findBySku(sku, storeId = null) {
    let sql = 'SELECT id, sku, store_id FROM products WHERE sku = ?';
    const params = [sku];
    if (storeId) {
      sql += ' AND store_id = ?';
      params.push(storeId);
    }
    const [rows] = await pool.execute(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  async findByBarcode(barcode, storeId = null) {
    let sql = `SELECT p.*, c.name as category_name, s.name as store_name
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN stores s ON s.id = p.store_id
       WHERE p.barcode = ?`;
    const params = [barcode];
    if (storeId) {
      sql += ' AND p.store_id = ?';
      params.push(storeId);
    }
    const [rows] = await pool.execute(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  async create(data) {
    const [result] = await pool.execute(
      `INSERT INTO products (
        store_id, category_id, sku, barcode, barcode_type, barcode_source, barcode_generated_at,
        name, unit, cost_price, selling_price, stock, min_stock, is_active
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.store_id,
        data.category_id,
        data.sku,
        data.barcode || null,
        data.barcode_type || null,
        data.barcode_source || null,
        data.barcode_generated_at || null,
        data.name,
        data.unit || 'pcs',
        data.cost_price || 0,
        data.selling_price,
        data.stock || 0,
        data.min_stock || 0,
        data.is_active !== undefined ? data.is_active : true,
      ]
    );
    return result.insertId;
  }

  async update(id, data) {
    await pool.execute(
      `UPDATE products SET 
        category_id = ?, sku = ?, barcode = ?, barcode_type = ?, barcode_source = ?, barcode_generated_at = ?,
        name = ?, unit = ?, cost_price = ?, selling_price = ?, min_stock = ?, is_active = ? 
       WHERE id = ?`,
      [
        data.category_id,
        data.sku,
        data.barcode || null,
        data.barcode_type || null,
        data.barcode_source || null,
        data.barcode_generated_at || null,
        data.name,
        data.unit || 'pcs',
        data.cost_price || 0,
        data.selling_price,
        data.min_stock || 0,
        data.is_active !== undefined ? data.is_active : true,
        id,
      ]
    );
  }

  async updateStatus(id, isActive) {
    await pool.execute('UPDATE products SET is_active = ? WHERE id = ?', [isActive, id]);
  }

  async generateNextSku(storeId, conn = pool) {
    const [rows] = await conn.execute(
      "SELECT sku FROM products WHERE store_id = ? AND sku LIKE 'PRD-%'",
      [storeId]
    );
    let maxNum = 0;
    for (const r of rows) {
      const m = /^PRD-(\d+)$/i.exec(String(r.sku).trim());
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }
    let next = maxNum + 1;
    // Loop until guaranteed unused in this store
    while (true) {
      const candidate = `PRD-${String(next).padStart(4, '0')}`;
      const [exists] = await conn.execute(
        'SELECT id FROM products WHERE store_id = ? AND sku = ? LIMIT 1',
        [storeId, candidate]
      );
      if (exists.length === 0) return candidate;
      next++;
    }
  }

  async findAllForExport({ storeId = null } = {}) {
    let sql = `SELECT p.sku, p.barcode, p.name, c.name as category_name, p.unit, p.cost_price,
                      p.selling_price, p.stock, p.min_stock, p.is_active, s.name as store_name
               FROM products p
               LEFT JOIN categories c ON c.id = p.category_id
               LEFT JOIN stores s ON s.id = p.store_id
               WHERE 1=1`;
    const params = [];
    if (storeId) {
      sql += ' AND p.store_id = ?';
      params.push(storeId);
    }
    sql += ' ORDER BY p.name ASC';
    const [rows] = await pool.execute(sql, params);
    return rows;
  }
}

module.exports = new ProductRepository();
