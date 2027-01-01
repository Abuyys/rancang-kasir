const { body } = require('express-validator');

function normalizeItems(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') return Object.values(raw);
  return null;
}

const adjustmentValidation = [
  body('type').notEmpty().isIn(['in', 'out']).withMessage('Tipe harus "in" atau "out".'),
  body('reason').trim().notEmpty().withMessage('Alasan penyesuaian wajib diisi.').isLength({ max: 255 }),
  body().custom((val) => {
    const items = normalizeItems(val.items);
    if (items !== null) {
      if (items.length === 0) throw new Error('Pilih minimal 1 produk.');
      for (const it of items) {
        const pid = parseInt(it?.product_id, 10);
        const qty = parseFloat(it?.quantity);
        if (!Number.isInteger(pid) || pid < 1) throw new Error('Ada baris produk yang belum dipilih.');
        if (!Number.isFinite(qty) || qty <= 0) throw new Error('Jumlah setiap produk harus lebih dari 0.');
      }
      return true;
    }
    const pid = parseInt(val.product_id, 10);
    const qty = parseFloat(val.quantity);
    if (!Number.isInteger(pid) || pid < 1) throw new Error('Produk wajib dipilih.');
    if (!Number.isFinite(qty) || qty <= 0) throw new Error('Jumlah harus lebih dari 0.');
    return true;
  }),
];

module.exports = { adjustmentValidation, normalizeItems };
