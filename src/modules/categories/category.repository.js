const pool = require('../../config/database');

class CategoryRepository {
  async findAll({ search = '', isActive = null, storeId = null, page = 1, limit = 20 } = {}) {
    let where = 'WHERE 1=1';
    const params = [];

    if (storeId) {
      where += ' AND c.store_id = ?';
      params.push(storeId);
    }

    if (search) {
      where += ' AND (c.name LIKE ? OR c.description LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }

    if (isActive !== null) {
      where += ' AND c.is_active = ?';
      params.push(isActive);
    }

    const [countResult] = await pool.execute(
      `SELECT COUNT(*) as total FROM categories c ${where}`,
      params
    );
    const total = countResult[0].total;

    const offset = (page - 1) * limit;
    const [rows] = await pool.query(
      `SELECT c.*, st.name as store_name, COUNT(p.id) as product_count 
       FROM categories c 
       LEFT JOIN stores st ON st.id = c.store_id
       LEFT JOIN products p ON p.category_id = c.id 
       ${where} 
       GROUP BY c.id 
       ORDER BY c.name ASC 
       LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), parseInt(offset)]
    );

    return { data: rows, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findAllActive(storeId = null) {
    let sql = 'SELECT id, store_id, name FROM categories WHERE is_active = TRUE';
    const params = [];
    if (storeId) {
      sql += ' AND store_id = ?';
      params.push(storeId);
    }
    sql += ' ORDER BY name ASC';
    const [rows] = await pool.execute(sql, params);
    return rows;
  }

  async findById(id) {
    const [rows] = await pool.query(
      `SELECT c.*, st.name as store_name, COUNT(p.id) as product_count 
       FROM categories c 
       LEFT JOIN stores st ON st.id = c.store_id
       LEFT JOIN products p ON p.category_id = c.id 
       WHERE c.id = ? 
       GROUP BY c.id`,
      [id]
    );
    return rows.length > 0 ? rows[0] : null;
  }

  async findByName(name, storeId = null) {
    let sql = 'SELECT id, store_id, name FROM categories WHERE name = ?';
    const params = [name];
    if (storeId) {
      sql += ' AND store_id = ?';
      params.push(storeId);
    }
    const [rows] = await pool.execute(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  async create({ store_id, name, description }) {
    const [result] = await pool.execute(
      'INSERT INTO categories (store_id, name, description) VALUES (?, ?, ?)',
      [store_id, name, description || null]
    );
    return result.insertId;
  }

  async update(id, { name, description }) {
    await pool.execute(
      'UPDATE categories SET name = ?, description = ? WHERE id = ?',
      [name, description || null, id]
    );
  }

  async updateStatus(id, isActive) {
    await pool.execute(
      'UPDATE categories SET is_active = ? WHERE id = ?',
      [isActive, id]
    );
  }

  async countProducts(categoryId) {
    const [rows] = await pool.execute(
      'SELECT COUNT(*) as total FROM products WHERE category_id = ?',
      [categoryId]
    );
    return rows[0].total;
  }

  async findAllForExport(storeId = null) {
    let sql = `SELECT c.name, c.description, c.is_active, s.name as store_name
               FROM categories c
               LEFT JOIN stores s ON s.id = c.store_id
               WHERE 1=1`;
    const params = [];
    if (storeId) {
      sql += ' AND c.store_id = ?';
      params.push(storeId);
    }
    sql += ' ORDER BY c.name ASC';
    const [rows] = await pool.execute(sql, params);
    return rows;
  }
}

module.exports = new CategoryRepository();
