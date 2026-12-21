const pool = require('../../config/database');

class AuthRepository {
  /**
   * Find user by username
   * @param {string} username
   * @returns {Promise<object|null>}
   */
  async findByUsername(username) {
    const [rows] = await pool.execute(
      `SELECT u.id, u.name, u.username, u.password_hash, u.role, u.store_id, u.is_active, u.last_login_at,
              s.name AS store_name, s.code AS store_code, s.is_active AS store_is_active
       FROM users u
       LEFT JOIN stores s ON s.id = u.store_id
       WHERE u.username = ?`,
      [username]
    );
    return rows.length > 0 ? rows[0] : null;
  }

  /**
   * Find user by ID
   * @param {number} id
   * @returns {Promise<object|null>}
   */
  async findById(id) {
    const [rows] = await pool.execute(
      `SELECT u.id, u.name, u.username, u.role, u.store_id, u.is_active, u.last_login_at, u.created_at,
              s.name AS store_name, s.code AS store_code, s.is_active AS store_is_active
       FROM users u
       LEFT JOIN stores s ON s.id = u.store_id
       WHERE u.id = ?`,
      [id]
    );
    return rows.length > 0 ? rows[0] : null;
  }

  /**
   * Update last login timestamp
   * @param {number} userId
   */
  async updateLastLogin(userId) {
    await pool.execute(
      'UPDATE users SET last_login_at = NOW() WHERE id = ?',
      [userId]
    );
  }
}

module.exports = new AuthRepository();
