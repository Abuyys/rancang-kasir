const reportRepository = require('./report.repository');
const { buildCsv, formatCleanNumber } = require('../../utils/csv');

class ReportService {
  getDateRangeDefaults(startDate, endDate) {
    const today = new Date();
    const end = endDate || today.toISOString().split('T')[0];

    // Default start date: 30 days ago
    let start = startDate;
    if (!start) {
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(today.getDate() - 29);
      start = thirtyDaysAgo.toISOString().split('T')[0];
    }

    return { startDate: start, endDate: end };
  }

  async getReportData({ startDate, endDate, storeId = null }) {
    const dates = this.getDateRangeDefaults(startDate, endDate);

    const [summary, paymentMethods, cashiers, products, purchases, returns, expensesByCategory, recentExpenses] = await Promise.all([
      reportRepository.getPeriodSummary(dates.startDate, dates.endDate, storeId),
      reportRepository.getSalesByPaymentMethod(dates.startDate, dates.endDate, storeId),
      reportRepository.getSalesByCashier(dates.startDate, dates.endDate, storeId),
      reportRepository.getProductPerformance(dates.startDate, dates.endDate, 20, storeId),
      reportRepository.getPurchasesSummary(dates.startDate, dates.endDate, 20, storeId),
      reportRepository.getReturnsSummary(dates.startDate, dates.endDate, 20, storeId),
      reportRepository.getExpensesByCategory(dates.startDate, dates.endDate, storeId),
      reportRepository.getRecentExpenses(dates.startDate, dates.endDate, 20, storeId),
    ]);

    return {
      dates,
      summary,
      paymentMethods,
      cashiers,
      products,
      purchases,
      returns,
      expensesByCategory,
      recentExpenses,
    };
  }

  async exportSalesCsv({ startDate, endDate, storeId = null }) {
    const dates = this.getDateRangeDefaults(startDate, endDate);
    const rows = await reportRepository.getAllSalesForExport(dates.startDate, dates.endDate, storeId);

    const headers = ['No. Invoice', 'Toko', 'Tanggal', 'Kasir', 'Metode Pembayaran', 'Subtotal', 'Diskon', 'Total', 'Status'];
    const data = rows.map(r => [
      r.invoice_number,
      r.store_name || '-',
      new Date(r.created_at).toLocaleString('id-ID'),
      r.cashier_name || '-',
      r.payment_method,
      formatCleanNumber(r.subtotal),
      formatCleanNumber(r.discount),
      formatCleanNumber(r.total),
      r.status,
    ]);

    return {
      csv: buildCsv(headers, data),
      filename: `laporan-penjualan-${dates.startDate}-sd-${dates.endDate}.csv`,
    };
  }

  async exportProductsCsv(storeId = null) {
    const rows = await reportRepository.getAllProductsForExport(storeId);
    const headers = ['Toko', 'SKU', 'Nama Produk', 'Kategori', 'Harga Modal', 'Harga Jual', 'Stok Saat Ini', 'Batas Minimum', 'Satuan', 'Status'];
    const data = rows.map(p => [
      p.store_name || '-',
      p.sku,
      p.name,
      p.category_name || '-',
      formatCleanNumber(p.cost_price),
      formatCleanNumber(p.selling_price),
      formatCleanNumber(p.stock),
      formatCleanNumber(p.min_stock),
      p.unit,
      p.is_active ? 'Aktif' : 'Nonaktif',
    ]);

    const todayStr = new Date().toISOString().split('T')[0];
    return {
      csv: buildCsv(headers, data),
      filename: `katalog-produk-stok-${todayStr}.csv`,
    };
  }

  async exportExpensesCsv({ startDate, endDate, storeId = null }) {
    const dates = this.getDateRangeDefaults(startDate, endDate);
    const rows = await reportRepository.getAllExpensesForExport(dates.startDate, dates.endDate, storeId);

    const headers = ['Toko', 'Tanggal', 'Kategori', 'Nominal (Rp)', 'Keterangan', 'Pencatat'];
    const data = rows.map(r => [
      r.store_name || '-',
      new Date(r.expense_date).toLocaleDateString('id-ID'),
      r.category,
      formatCleanNumber(r.amount),
      r.description || '-',
      r.recorded_by || '-',
    ]);

    return {
      csv: buildCsv(headers, data),
      filename: `laporan-pengeluaran-${dates.startDate}-sd-${dates.endDate}.csv`,
    };
  }
}

module.exports = new ReportService();
