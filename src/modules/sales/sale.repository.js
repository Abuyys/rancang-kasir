const pool = require('../../config/database');

class SaleRepository {
  async findAll({ userId = null, storeId = null, status = null, search = '', startDate = null, endDate = null, page = 1, limit = 20 } = {}) {
    let where = 'WHERE 1=1';
    const params = [];

    if (storeId) {
      where += ' AND s.store_id = ?';
      params.push(storeId);
    }
    if (userId) {
      where += ' AND s.user_id = ?';
      params.push(userId);
    }
    if (status) {
      where += ' AND s.status = ?';
      params.push(status);
    }
    if (search) {
      where += ' AND s.invoice_number LIKE ?';
      params.push(`%${search}%`);
    }
    if (startDate) {
      where += ' AND DATE(s.created_at) >= ?';
      params.push(startDate);
    }
    if (endDate) {
      where += ' AND DATE(s.created_at) <= ?';
      params.push(endDate);
    }

    const [countResult] = await pool.execute(`SELECT COUNT(*) as total FROM sales s ${where}`, params);
    const total = countResult[0].total;
    const offset = (page - 1) * limit;

    const [rows] = await pool.query(
      `SELECT s.*, u.name as cashier_name, cb.name as cancelled_by_name, st.name as store_name
       FROM sales s
       LEFT JOIN users u ON u.id = s.user_id
       LEFT JOIN users cb ON cb.id = s.cancelled_by
       LEFT JOIN stores st ON st.id = s.store_id
       ${where}
       ORDER BY s.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), parseInt(offset)]
    );

    return { data: rows, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async getPaymentSummary({ userId = null, storeId = null, status = null, search = '', startDate = null, endDate = null } = {}) {
    let where = "WHERE s.status != 'cancelled'";
    const params = [];

    if (storeId) {
      where += ' AND s.store_id = ?';
      params.push(storeId);
    }
    if (userId) {
      where += ' AND s.user_id = ?';
      params.push(userId);
    }
    if (status) {
      where += ' AND s.status = ?';
      params.push(status);
    }
    if (search) {
      where += ' AND s.invoice_number LIKE ?';
      params.push(`%${search}%`);
    }
    if (startDate) {
      where += ' AND DATE(s.created_at) >= ?';
      params.push(startDate);
    }
    if (endDate) {
      where += ' AND DATE(s.created_at) <= ?';
      params.push(endDate);
    }

    const [rows] = await pool.execute(
      `SELECT p.method,
              COALESCE(SUM(p.amount), 0) as total_amount,
              COUNT(DISTINCT s.id) as transaction_count
       FROM payments p
       JOIN sales s ON s.id = p.sale_id
       ${where}
       GROUP BY p.method`,
      params
    );

    const labels = {
      cash: 'Tunai',
      debit: 'Debit',
      qris: 'QRIS',
      transfer: 'Transfer',
      credit: 'Kredit',
      other: 'Lainnya',
    };
    const byMethod = new Map(rows.map(r => [r.method, {
      method: r.method,
      label: labels[r.method] || r.method,
      total_amount: parseFloat(r.total_amount) || 0,
      transaction_count: parseInt(r.transaction_count, 10) || 0,
    }]));
    const core = ['cash', 'debit', 'qris', 'transfer'].map(m => byMethod.get(m) || {
      method: m,
      label: labels[m],
      total_amount: 0,
      transaction_count: 0,
    });
    const extras = [...byMethod.values()].filter(r => !['cash', 'debit', 'qris', 'transfer'].includes(r.method) && (r.total_amount > 0 || r.transaction_count > 0));
    const methods = [...core, ...extras];
    const grandTotal = methods.reduce((sum, m) => sum + m.total_amount, 0);
    const totalTransactions = methods.reduce((sum, m) => sum + m.transaction_count, 0);

    return { methods, grandTotal, totalTransactions };
  }

  async findById(id) {
    const isNumeric = !isNaN(id) && !isNaN(parseFloat(id));
    let query = `
      SELECT s.*, u.name as cashier_name, cb.name as cancelled_by_name, st.name as store_name
      FROM sales s
      LEFT JOIN users u ON u.id = s.user_id
      LEFT JOIN users cb ON cb.id = s.cancelled_by
      LEFT JOIN stores st ON st.id = s.store_id
      WHERE ${isNumeric ? 's.id = ? OR s.invoice_number = ?' : 's.invoice_number = ?'}
    `;
    const params = isNumeric ? [id, id] : [id];

    const [rows] = await pool.execute(query, params);
    if (rows.length === 0) return null;

    const sale = rows[0];
    const [items] = await pool.execute(
      'SELECT si.*, p.stock as current_stock FROM sale_items si LEFT JOIN products p ON p.id = si.product_id WHERE si.sale_id = ?',
      [sale.id]
    );
    const [payments] = await pool.execute('SELECT * FROM payments WHERE sale_id = ?', [sale.id]);
    const [returns] = await pool.execute(
      `SELECT r.*, u.name as requester_name, ab.name as approver_name
       FROM returns r
       LEFT JOIN users u ON u.id = r.user_id
       LEFT JOIN users ab ON ab.id = r.approved_by
       WHERE r.sale_id = ? ORDER BY r.created_at DESC`,
      [sale.id]
    );

    sale.items = items;
    sale.payments = payments;
    sale.returns = returns;
    return sale;
  }

  async createSale(conn, data) {
    const createdAtSql = data.created_at ? '?' : 'NOW()';
    const params = [data.store_id, data.invoice_number, data.user_id, data.shift_id, data.subtotal, data.discount, data.total, data.paid_amount, data.change_amount, data.payment_method];
    if (data.created_at) params.push(data.created_at);
    const [result] = await conn.execute(
      `INSERT INTO sales (store_id, invoice_number, user_id, shift_id, subtotal, discount, tax, total, paid_amount, change_amount, payment_method, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 'completed', ${createdAtSql})`,
      params
    );
    return result.insertId;
  }

  async createSaleItem(conn, saleId, item) {
    await conn.execute(
      `INSERT INTO sale_items (sale_id, product_id, product_name_snapshot, sku_snapshot, quantity, unit_price, unit_cost, discount, subtotal)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [saleId, item.product_id, item.product_name_snapshot, item.sku_snapshot, item.quantity, item.unit_price, item.unit_cost, item.discount || 0, item.subtotal]
    );
  }

  async createPayment(conn, data) {
    const paidAtSql = data.paid_at ? '?' : 'NOW()';
    const params = [data.sale_id, data.method, data.amount, data.reference_number || null];
    if (data.paid_at) params.push(data.paid_at);
    await conn.execute(
      `INSERT INTO payments (sale_id, method, amount, reference_number, paid_at) VALUES (?, ?, ?, ?, ${paidAtSql})`,
      params
    );
  }

  async cancelSale(conn, saleId, userId, reason) {
    await conn.execute(
      `UPDATE sales
       SET status = 'cancelled', cancelled_at = NOW(), cancelled_by = ?, cancel_reason = ?
       WHERE id = ?`,
      [userId, reason, saleId]
    );
  }
}

module.exports = new SaleRepository();
