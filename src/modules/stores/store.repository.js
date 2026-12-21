const pool = require('../../config/database');

class StoreRepository {
  async findAll({ search = '', isActive = null } = {}) {
    let where = 'WHERE 1=1';
    const params = [];

    if (search) {
      where += ' AND (s.name LIKE ? OR s.code LIKE ? OR s.address LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (isActive !== null) {
      where += ' AND s.is_active = ?';
      params.push(isActive ? 1 : 0);
    }

    const [rows] = await pool.execute(
      `SELECT s.*,
              (SELECT COUNT(*) FROM users u WHERE u.store_id = s.id AND u.role = 'cashier') as cashier_count,
              (SELECT COUNT(*) FROM products p WHERE p.store_id = s.id AND p.is_active = TRUE) as product_count,
              (SELECT COUNT(*) FROM cashier_shifts cs WHERE cs.store_id = s.id AND cs.status = 'open') as open_shift_count
       FROM stores s
       ${where}
       ORDER BY s.id ASC`,
      params
    );
    return rows;
  }

  async findAllActive() {
    const [rows] = await pool.execute(
      'SELECT id, name, code, address, phone, invoice_prefix, receipt_footer, is_active FROM stores WHERE is_active = TRUE ORDER BY id ASC'
    );
    return rows;
  }

  async findById(id) {
    const [rows] = await pool.execute('SELECT * FROM stores WHERE id = ?', [id]);
    return rows.length > 0 ? rows[0] : null;
  }

  async findByCode(code) {
    const [rows] = await pool.execute('SELECT id, code FROM stores WHERE code = ?', [code]);
    return rows.length > 0 ? rows[0] : null;
  }

  async countActive() {
    const [rows] = await pool.execute('SELECT COUNT(*) as total FROM stores WHERE is_active = TRUE');
    return parseInt(rows[0].total, 10);
  }

  async create(data) {
    const [result] = await pool.execute(
      `INSERT INTO stores (name, code, address, phone, invoice_prefix, receipt_footer, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        data.name,
        data.code,
        data.address || null,
        data.phone || null,
        data.invoice_prefix || 'INV',
        data.receipt_footer || null,
        data.is_active !== undefined ? (data.is_active ? 1 : 0) : 1,
      ]
    );
    return result.insertId;
  }

  async update(id, data) {
    await pool.execute(
      `UPDATE stores
       SET name = ?, code = ?, address = ?, phone = ?, invoice_prefix = ?, receipt_footer = ?, is_active = ?
       WHERE id = ?`,
      [
        data.name,
        data.code,
        data.address || null,
        data.phone || null,
        data.invoice_prefix || 'INV',
        data.receipt_footer || null,
        data.is_active ? 1 : 0,
        id,
      ]
    );
  }

  async updateStatus(id, isActive) {
    await pool.execute('UPDATE stores SET is_active = ? WHERE id = ?', [isActive ? 1 : 0, id]);
  }
}

module.exports = new StoreRepository();
