const pool = require('../../config/database');

class ShiftRepository {
  async findAll({ userId = null, storeId = null, status = null, page = 1, limit = 20 } = {}) {
    let where = 'WHERE 1=1';
    const params = [];
    if (storeId) { where += ' AND cs.store_id = ?'; params.push(storeId); }
    if (userId) { where += ' AND cs.user_id = ?'; params.push(userId); }
    if (status) { where += ' AND cs.status = ?'; params.push(status); }

    const [countResult] = await pool.execute(`SELECT COUNT(*) as total FROM cashier_shifts cs ${where}`, params);
    const total = countResult[0].total;
    const offset = (page - 1) * limit;

    const [rows] = await pool.query(
      `SELECT cs.*, u.name as user_name, st.name as store_name
       FROM cashier_shifts cs
       LEFT JOIN users u ON u.id = cs.user_id
       LEFT JOIN stores st ON st.id = cs.store_id
       ${where}
       ORDER BY cs.opened_at DESC
       LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), parseInt(offset)]
    );
    return { data: rows, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findById(id) {
    const [rows] = await pool.execute(
      `SELECT cs.*, u.name as user_name, st.name as store_name
       FROM cashier_shifts cs
       LEFT JOIN users u ON u.id = cs.user_id
       LEFT JOIN stores st ON st.id = cs.store_id
       WHERE cs.id = ?`, [id]
    );
    return rows.length > 0 ? rows[0] : null;
  }

  async findOpenShift(userId, storeId = null) {
    let sql = `SELECT cs.*, st.name as store_name
       FROM cashier_shifts cs
       LEFT JOIN stores st ON st.id = cs.store_id
       WHERE cs.user_id = ? AND cs.status = "open"`;
    const params = [userId];
    if (storeId) {
      sql += ' AND cs.store_id = ?';
      params.push(storeId);
    }
    const [rows] = await pool.execute(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  async create(data) {
    const [result] = await pool.execute(
      'INSERT INTO cashier_shifts (store_id, user_id, opening_cash, opened_at, status) VALUES (?, ?, ?, NOW(), "open")',
      [data.store_id, data.user_id, data.opening_cash]
    );
    return result.insertId;
  }

  async getShiftSummary(conn, shiftId) {
    const [methodRows] = await conn.execute(
      `SELECT p.method,
              COALESCE(SUM(p.amount), 0) as total_amount,
              COUNT(DISTINCT s.id) as transaction_count
       FROM payments p
       JOIN sales s ON s.id = p.sale_id
       WHERE s.shift_id = ? AND s.status = 'completed'
       GROUP BY p.method`,
      [shiftId]
    );
    const [allSales] = await conn.execute(
      `SELECT COALESCE(SUM(total), 0) as total_sales, COUNT(*) as transaction_count
       FROM sales WHERE shift_id = ? AND status = 'completed'`, [shiftId]
    );

    const labels = {
      cash: 'Tunai',
      debit: 'Debit',
      qris: 'QRIS',
      transfer: 'Transfer',
      credit: 'Kredit',
      other: 'Lainnya',
    };
    const byMethod = new Map(methodRows.map(r => [r.method, {
      method: r.method,
      label: labels[r.method] || r.method,
      total: parseFloat(r.total_amount) || 0,
      count: parseInt(r.transaction_count, 10) || 0,
    }]));
    const core = ['cash', 'debit', 'qris', 'transfer'].map(m => byMethod.get(m) || {
      method: m,
      label: labels[m],
      total: 0,
      count: 0,
    });
    const extras = [...byMethod.values()].filter(r => !['cash', 'debit', 'qris', 'transfer'].includes(r.method) && (r.total > 0 || r.count > 0));
    const paymentBreakdown = [...core, ...extras];
    const cashEntry = byMethod.get('cash');

    return {
      totalCash: cashEntry ? cashEntry.total : 0,
      totalSales: parseFloat(allSales[0].total_sales),
      transactionCount: parseInt(allSales[0].transaction_count),
      paymentBreakdown,
    };
  }

  async closeShift(conn, id, data) {
    await conn.execute(
      `UPDATE cashier_shifts SET closing_cash_expected = ?, closing_cash_actual = ?, cash_difference = ?, closed_at = NOW(), status = 'closed', notes = ? WHERE id = ?`,
      [data.closing_cash_expected, data.closing_cash_actual, data.cash_difference, data.notes || null, id]
    );
  }
}

module.exports = new ShiftRepository();
