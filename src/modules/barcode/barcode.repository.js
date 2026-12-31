const pool = require('../../config/database');

class BarcodeRepository {
  /**
   * Find product by ID
   */
  async findById(id) {
    const [rows] = await pool.execute(
      `SELECT p.*, c.name as category_name
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`,
      [id]
    );
    return rows.length > 0 ? rows[0] : null;
  }

  /**
   * Find active product by barcode for POS scanning
   */
  async findActiveByBarcode(barcode, storeId = null) {
    const cleaned = String(barcode || '').trim();
    let sql = `SELECT p.*, c.name as category_name, s.name as store_name
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN stores s ON s.id = p.store_id
       WHERE p.barcode = ? AND p.is_active = 1`;
    const params = [cleaned];
    if (storeId) {
      sql += ' AND p.store_id = ?';
      params.push(storeId);
    }
    const [rows] = await pool.execute(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  /**
   * Check if barcode is used by another product
   */
  async findByBarcode(barcode, excludeId = null, storeId = null) {
    const cleaned = String(barcode || '').trim();
    let sql = 'SELECT id, store_id, sku, name, barcode, is_active FROM products WHERE barcode = ?';
    const params = [cleaned];

    if (storeId) {
      sql += ' AND store_id = ?';
      params.push(storeId);
    }
    if (excludeId) {
      sql += ' AND id != ?';
      params.push(excludeId);
    }

    const [rows] = await pool.execute(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  /**
   * Find all products without a barcode
   */
  async findProductsWithoutBarcode(storeId = null) {
    let sql = `SELECT id, store_id, sku, name, selling_price, cost_price, stock
       FROM products
       WHERE (barcode IS NULL OR TRIM(barcode) = '')`;
    const params = [];
    if (storeId) {
      sql += ' AND store_id = ?';
      params.push(storeId);
    }
    sql += ' ORDER BY id ASC';
    const [rows] = await pool.execute(sql, params);
    return rows;
  }

  /**
   * Find products by an array of IDs for label printing
   */
  async findByIds(ids, storeId = null) {
    if (!Array.isArray(ids) || ids.length === 0) return [];
    
    // Sanitize integers
    const cleanIds = ids.map(id => parseInt(id, 10)).filter(id => !isNaN(id) && id > 0);
    if (cleanIds.length === 0) return [];

    const placeholders = cleanIds.map(() => '?').join(',');
    let sql = `SELECT p.*, c.name as category_name, s.name as store_name
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN stores s ON s.id = p.store_id
       WHERE p.id IN (${placeholders})`;
    const params = [...cleanIds];
    if (storeId) {
      sql += ' AND p.store_id = ?';
      params.push(storeId);
    }
    sql += ' ORDER BY p.name ASC';
    const [rows] = await pool.execute(sql, params);
    return rows;
  }

  /**
   * Get next auto-increment product ID
   */
  async getNextProductId() {
    const [rows] = await pool.query(
      `SELECT AUTO_INCREMENT 
       FROM information_schema.TABLES 
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products'`
    );
    if (rows.length > 0 && rows[0].AUTO_INCREMENT) {
      return parseInt(rows[0].AUTO_INCREMENT, 10);
    }
    const [maxRows] = await pool.query('SELECT COALESCE(MAX(id), 0) + 1 AS next_id FROM products');
    return parseInt(maxRows[0].next_id, 10);
  }

  /**
   * Find all active products that have a valid barcode
   */
  async findAllWithBarcode(storeId = null) {
    let sql = `SELECT p.*, c.name as category_name, s.name as store_name
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN stores s ON s.id = p.store_id
       WHERE p.barcode IS NOT NULL AND TRIM(p.barcode) != '' AND p.is_active = 1`;
    const params = [];
    if (storeId) {
      sql += ' AND p.store_id = ?';
      params.push(storeId);
    }
    sql += ' ORDER BY p.name ASC';
    const [rows] = await pool.execute(sql, params);
    return rows;
  }

  /**
   * Find all active products for label picker modal
   */
  async findAllForPicker(storeId = null) {
    let sql = `SELECT p.id, p.store_id, p.sku, p.name, p.barcode, p.barcode_type, p.selling_price, p.stock, p.is_active, p.category_id, c.name as category_name, s.name as store_name
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN stores s ON s.id = p.store_id
       WHERE p.is_active = 1`;
    const params = [];
    if (storeId) {
      sql += ' AND p.store_id = ?';
      params.push(storeId);
    }
    sql += ' ORDER BY p.name ASC';
    const [rows] = await pool.execute(sql, params);
    return rows;
  }

  /**
   * Find all categories for filtering in picker
   */
  async findAllCategories(storeId = null) {
    let sql = 'SELECT id, name FROM categories WHERE 1=1';
    const params = [];
    if (storeId) {
      sql += ' AND store_id = ?';
      params.push(storeId);
    }
    sql += ' ORDER BY name ASC';
    const [rows] = await pool.execute(sql, params);
    return rows;
  }

  /**
   * Update barcode and metadata for a product
   */
  async updateBarcode(id, { barcode, barcode_type, barcode_source, barcode_generated_at }) {
    const [result] = await pool.execute(
      `UPDATE products
       SET barcode = ?,
           barcode_type = ?,
           barcode_source = ?,
           barcode_generated_at = ?,
           updated_at = NOW()
       WHERE id = ?`,
      [
        barcode,
        barcode_type,
        barcode_source,
        barcode_generated_at || null,
        id
      ]
    );
    return result.affectedRows > 0;
  }
}

module.exports = new BarcodeRepository();
