const { body } = require('express-validator');

const storeValidation = [
  body('name').notEmpty().withMessage('Nama toko wajib diisi.').trim().isLength({ max: 150 }),
  body('code')
    .notEmpty().withMessage('Kode toko wajib diisi.')
    .trim()
    .isLength({ min: 2, max: 20 }).withMessage('Kode toko harus 2 sampai 20 karakter.')
    .matches(/^[A-Za-z0-9_-]+$/).withMessage('Kode toko hanya boleh huruf, angka, tanda hubung, atau garis bawah.'),
  body('invoice_prefix')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ min: 1, max: 20 }).withMessage('Prefix faktur maksimal 20 karakter.')
    .matches(/^[A-Za-z0-9_-]+$/).withMessage('Prefix faktur hanya boleh huruf, angka, tanda hubung, atau garis bawah.'),
  body('phone').optional({ checkFalsy: true }).trim().isLength({ max: 40 }),
  body('address').optional({ checkFalsy: true }).trim(),
  body('receipt_footer').optional({ checkFalsy: true }).trim().isLength({ max: 255 }),
];

module.exports = { storeValidation };
