const pool = require('../../config/database');

class ReportRepository {
  async getPeriodSummary(startDate, endDate, storeId = null) {
    const sf = storeId ? ' AND store_id = ?' : '';
    const ssf = storeId ? ' AND s.store_id = ?' : '';
    const rangeParams = storeId ? [startDate, endDate, storeId] : [startDate, endDate];

    // 1. Sales & Transactions
    const [salesRows] = await pool.execute(
      `SELECT COALESCE(SUM(subtotal), 0) as gross_sales,
              COALESCE(SUM(discount), 0) as total_discount,
              COALESCE(SUM(total), 0) as net_sales,
              COUNT(*) as transaction_count
       FROM sales
       WHERE status != 'cancelled'
         AND DATE(created_at) >= ?
         AND DATE(created_at) <= ?${sf}`,
      rangeParams
    );

    // 2. Returns (Refunds)
    const [returnRows] = await pool.execute(
      `SELECT COALESCE(SUM(total_refund), 0) as total_refund,
              COUNT(*) as return_count
       FROM returns
       WHERE status = 'completed'
         AND DATE(created_at) >= ?
         AND DATE(created_at) <= ?${sf}`,
      rangeParams
    );

    // 3. Gross Profit from sales items
    const [profitRows] = await pool.execute(
      `SELECT COALESCE(SUM((si.unit_price - si.unit_cost) * si.quantity - si.discount), 0) as gross_profit
       FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       WHERE s.status != 'cancelled'
         AND DATE(s.created_at) >= ?
         AND DATE(s.created_at) <= ?${ssf}`,
      rangeParams
    );

    // 4. Purchases (Received)
    const [purchaseRows] = await pool.execute(
      `SELECT COALESCE(SUM(total), 0) as total_purchases,
              COUNT(*) as purchase_count
       FROM purchases
       WHERE status = 'received'
         AND DATE(received_at) >= ?
         AND DATE(received_at) <= ?${sf}`,
      rangeParams
    );

    // 5. Operating Expenses
    const [expenseRows] = await pool.execute(
      `SELECT COALESCE(SUM(amount), 0) as total_expenses,
              COUNT(*) as expense_count
       FROM expenses
       WHERE DATE(expense_date) >= ?
         AND DATE(expense_date) <= ?${sf}`,
      rangeParams
    );

    const grossSales = parseFloat(salesRows[0].gross_sales);
    const totalDiscount = parseFloat(salesRows[0].total_discount);
    const netSales = parseFloat(salesRows[0].net_sales);
    const transactionCount = parseInt(salesRows[0].transaction_count);
    const totalRefund = parseFloat(returnRows[0].total_refund);
    const returnCount = parseInt(returnRows[0].return_count);
    const grossProfit = parseFloat(profitRows[0].gross_profit) - totalRefund;
    const totalPurchases = parseFloat(purchaseRows[0].total_purchases);
    const purchaseCount = parseInt(purchaseRows[0].purchase_count);
    const totalExpenses = parseFloat(expenseRows[0].total_expenses);
    const expenseCount = parseInt(expenseRows[0].expense_count);
    const netProfit = grossProfit - totalExpenses;

    return {
      grossSales,
      totalDiscount,
      netSales,
      transactionCount,
      totalRefund,
      returnCount,
      adjustedNetSales: Math.max(0, netSales - totalRefund),
      grossProfit: Math.max(0, grossProfit),
      totalPurchases,
      purchaseCount,
      totalExpenses,
      expenseCount,
      netProfit,
      avgTransactionValue: transactionCount > 0 ? netSales / transactionCount : 0,
    };
  }

  async getSalesByPaymentMethod(startDate, endDate, storeId = null) {
    const sf = storeId ? ' AND s.store_id = ?' : '';
    const params = storeId ? [startDate, endDate, storeId] : [startDate, endDate];
    const [rows] = await pool.execute(
      `SELECT p.method,
              COALESCE(SUM(p.amount), 0) as total_amount,
              COUNT(DISTINCT s.id) as transaction_count
       FROM payments p
       JOIN sales s ON s.id = p.sale_id
       WHERE s.status != 'cancelled'
         AND DATE(s.created_at) >= ?
         AND DATE(s.created_at) <= ?${sf}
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
    return [...core, ...extras];
  }

  async getSalesByCashier(startDate, endDate, storeId = null) {
    const sf = storeId ? ' AND s.store_id = ?' : '';
    const params = storeId ? [startDate, endDate, storeId] : [startDate, endDate];
    const [rows] = await pool.execute(
      `SELECT u.id as user_id, u.name as cashier_name,
              COUNT(s.id) as transaction_count,
              COALESCE(SUM(s.total), 0) as total_sales
       FROM sales s
       JOIN users u ON u.id = s.user_id
       WHERE s.status != 'cancelled'
         AND DATE(s.created_at) >= ?
         AND DATE(s.created_at) <= ?${sf}
       GROUP BY u.id, u.name
       ORDER BY total_sales DESC`,
      params
    );
    return rows;
  }

  async getProductPerformance(startDate, endDate, limit = 20, storeId = null) {
    const sf = storeId ? ' AND s.store_id = ?' : '';
    const params = storeId ? [startDate, endDate, storeId, parseInt(limit)] : [startDate, endDate, parseInt(limit)];
    const [rows] = await pool.query(
      `SELECT si.product_id, si.product_name_snapshot as name, si.sku_snapshot as sku,
              SUM(si.quantity) as total_quantity_sold,
              SUM(si.subtotal) as total_revenue,
              SUM((si.unit_price - si.unit_cost) * si.quantity - si.discount) as total_profit
       FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       WHERE s.status != 'cancelled'
         AND DATE(s.created_at) >= ?
         AND DATE(s.created_at) <= ?${sf}
       GROUP BY si.product_id, si.product_name_snapshot, si.sku_snapshot
       ORDER BY total_quantity_sold DESC
       LIMIT ?`,
      params
    );
    return rows;
  }

  async getPurchasesSummary(startDate, endDate, limit = 20, storeId = null) {
    const sf = storeId ? ' AND p.store_id = ?' : '';
    const params = storeId ? [startDate, endDate, storeId, parseInt(limit)] : [startDate, endDate, parseInt(limit)];
    const [rows] = await pool.query(
      `SELECT p.purchase_number, sup.name as supplier_name, st.name as store_name,
              p.supplier_invoice_number as invoice_number, p.received_at, p.total
       FROM purchases p
       LEFT JOIN suppliers sup ON sup.id = p.supplier_id
       LEFT JOIN stores st ON st.id = p.store_id
       WHERE p.status = 'received'
         AND DATE(p.received_at) >= ?
         AND DATE(p.received_at) <= ?${sf}
       ORDER BY p.received_at DESC
       LIMIT ?`,
      params
    );
    return rows;
  }

  async getReturnsSummary(startDate, endDate, limit = 20, storeId = null) {
    const sf = storeId ? ' AND r.store_id = ?' : '';
    const params = storeId ? [startDate, endDate, storeId, parseInt(limit)] : [startDate, endDate, parseInt(limit)];
    const [rows] = await pool.query(
      `SELECT r.return_number, s.invoice_number, u.name as requester_name, st.name as store_name,
              r.total_refund, r.status, r.created_at, r.reason
       FROM returns r
       JOIN sales s ON s.id = r.sale_id
       LEFT JOIN users u ON u.id = r.user_id
       LEFT JOIN stores st ON st.id = r.store_id
       WHERE DATE(r.created_at) >= ?
         AND DATE(r.created_at) <= ?${sf}
       ORDER BY r.created_at DESC
       LIMIT ?`,
      params
    );
    return rows;
  }

  async getAllSalesForExport(startDate, endDate, storeId = null) {
    const sf = storeId ? ' AND s.store_id = ?' : '';
    const params = storeId ? [startDate, endDate, storeId] : [startDate, endDate];
    const [rows] = await pool.execute(
      `SELECT s.invoice_number, st.name as store_name, s.created_at, u.name as cashier_name,
              s.payment_method, s.subtotal, s.discount, s.total, s.status
       FROM sales s
       LEFT JOIN users u ON u.id = s.user_id
       LEFT JOIN stores st ON st.id = s.store_id
       WHERE DATE(s.created_at) >= ? AND DATE(s.created_at) <= ?${sf}
       ORDER BY s.created_at DESC`,
      params
    );
    return rows;
  }

  async getAllProductsForExport(storeId = null) {
    const sf = storeId ? 'WHERE p.store_id = ?' : '';
    const params = storeId ? [storeId] : [];
    const [rows] = await pool.execute(
      `SELECT st.name as store_name, p.sku, p.name, c.name as category_name, p.cost_price, p.selling_price,
              p.stock, p.min_stock, p.unit, p.is_active
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN stores st ON st.id = p.store_id
       ${sf}
       ORDER BY st.name ASC, p.name ASC`,
      params
    );
    return rows;
  }

  async getExpensesByCategory(startDate, endDate, storeId = null) {
    const sf = storeId ? ' AND store_id = ?' : '';
    const params = storeId ? [startDate, endDate, storeId] : [startDate, endDate];
    const [rows] = await pool.execute(
      `SELECT category,
              COALESCE(SUM(amount), 0) as total_amount,
              COUNT(*) as count
       FROM expenses
       WHERE DATE(expense_date) >= ?
         AND DATE(expense_date) <= ?${sf}
       GROUP BY category
       ORDER BY total_amount DESC`,
      params
    );
    return rows;
  }

  async getRecentExpenses(startDate, endDate, limit = 20, storeId = null) {
    const sf = storeId ? ' AND e.store_id = ?' : '';
    const params = storeId ? [startDate, endDate, storeId, parseInt(limit)] : [startDate, endDate, parseInt(limit)];
    const [rows] = await pool.query(
      `SELECT e.id, st.name as store_name, e.category, e.amount, e.description, e.expense_date, u.name as user_name
       FROM expenses e
       LEFT JOIN users u ON u.id = e.user_id
       LEFT JOIN stores st ON st.id = e.store_id
       WHERE DATE(e.expense_date) >= ?
         AND DATE(e.expense_date) <= ?${sf}
       ORDER BY e.expense_date DESC, e.id DESC
       LIMIT ?`,
      params
    );
    return rows;
  }

  async getAllExpensesForExport(startDate, endDate, storeId = null) {
    const sf = storeId ? ' AND e.store_id = ?' : '';
    const params = storeId ? [startDate, endDate, storeId] : [startDate, endDate];
    const [rows] = await pool.execute(
      `SELECT st.name as store_name, e.expense_date, e.category, e.amount, e.description, u.name as recorded_by
       FROM expenses e
       LEFT JOIN users u ON u.id = e.user_id
       LEFT JOIN stores st ON st.id = e.store_id
       WHERE DATE(e.expense_date) >= ? AND DATE(e.expense_date) <= ?${sf}
       ORDER BY e.expense_date DESC`,
      params
    );
    return rows;
  }
}

module.exports = new ReportRepository();
