function todayCompact() {
  const today = new Date();
  return today.getFullYear().toString() +
    String(today.getMonth() + 1).padStart(2, '0') +
    String(today.getDate()).padStart(2, '0');
}

async function getStoreInvoicePrefix(connOrPool, storeId) {
  const parsedId = parseInt(storeId, 10);
  if (!parsedId) {
    throw Object.assign(new Error('Store ID wajib diisi untuk nomor dokumen.'), { statusCode: 422 });
  }
  const [rows] = await connOrPool.query('SELECT invoice_prefix, code FROM stores WHERE id = ?', [parsedId]);
  if (rows.length === 0) return { storeId: parsedId, prefix: 'INV' };
  const raw = String(rows[0].invoice_prefix || rows[0].code || 'INV').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return { storeId: parsedId, prefix: raw || 'INV' };
}

async function nextSequence(connOrPool, table, column, prefix) {
  const [rows] = await connOrPool.query(
    `SELECT ${column} FROM ${table}
     WHERE ${column} LIKE ?
     ORDER BY ${column} DESC LIMIT 1`,
    [`${prefix}%`]
  );

  let seq = 1;
  if (rows.length > 0) {
    const lastSeq = parseInt(String(rows[0][column]).split('-').pop(), 10);
    if (!Number.isNaN(lastSeq)) seq = lastSeq + 1;
  }
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

/**
 * Generate unique invoice number per store (globally unique via store ID segment)
 * Format: <PREFIX>-<STORE_ID>-YYYYMMDD-XXXX
 */
async function generateInvoiceNumber(connOrPool, storeId, compactDate = null) {
  const { storeId: sid, prefix: storePrefix } = await getStoreInvoicePrefix(connOrPool, storeId);
  const datePart = compactDate && /^\d{8}$/.test(compactDate) ? compactDate : todayCompact();
  const prefix = `${storePrefix}-${sid}-${datePart}-`;
  return nextSequence(connOrPool, 'sales', 'invoice_number', prefix);
}

/**
 * Generate unique purchase number per store
 * Format: PUR-<STORE_ID>-YYYYMMDD-XXXX
 */
async function generatePurchaseNumber(connOrPool, storeId) {
  const sid = parseInt(storeId, 10);
  if (!sid) {
    throw Object.assign(new Error('Store ID wajib diisi untuk nomor pembelian.'), { statusCode: 422 });
  }
  const prefix = `PUR-${sid}-${todayCompact()}-`;
  return nextSequence(connOrPool, 'purchases', 'purchase_number', prefix);
}

/**
 * Generate unique return number per store
 * Format: RET-<STORE_ID>-YYYYMMDD-XXXX
 */
async function generateReturnNumber(connOrPool, storeId) {
  const sid = parseInt(storeId, 10);
  if (!sid) {
    throw Object.assign(new Error('Store ID wajib diisi untuk nomor retur.'), { statusCode: 422 });
  }
  const prefix = `RET-${sid}-${todayCompact()}-`;
  return nextSequence(connOrPool, 'returns', 'return_number', prefix);
}

module.exports = {
  generateInvoiceNumber,
  generatePurchaseNumber,
  generateReturnNumber,
};
