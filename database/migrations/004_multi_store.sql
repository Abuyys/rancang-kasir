-- Migration 004: Multi-store support (per-store products, prices, stock, transactions, shifts, expenses)
-- Idempotent for MySQL 5.7/8.0 and MariaDB via INFORMATION_SCHEMA checks (safe to re-run, no DELIMITER needed).
-- Forward path: expand (add stores + nullable store_id) -> backfill existing data to default store -> enforce NOT NULL + FKs + composite unique indexes.
-- Rollback path: database/rollbacks/004_multi_store_down.sql

-- 1. Create stores table
CREATE TABLE IF NOT EXISTS stores (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  code VARCHAR(20) NOT NULL,
  address TEXT NULL,
  phone VARCHAR(40) NULL,
  invoice_prefix VARCHAR(20) NOT NULL DEFAULT 'INV',
  receipt_footer VARCHAR(255) NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE INDEX idx_stores_code (code)
) ENGINE=InnoDB;

-- 2. Seed default store from existing settings if stores table is empty
INSERT INTO stores (name, code, address, phone, invoice_prefix, receipt_footer, is_active)
SELECT
  COALESCE((SELECT setting_value FROM settings WHERE setting_key = 'store_name' LIMIT 1), 'Toko Utama'),
  'UTAMA',
  (SELECT setting_value FROM settings WHERE setting_key = 'store_address' LIMIT 1),
  (SELECT setting_value FROM settings WHERE setting_key = 'store_phone' LIMIT 1),
  COALESCE(NULLIF(TRIM((SELECT setting_value FROM settings WHERE setting_key = 'invoice_prefix' LIMIT 1)), ''), 'INV'),
  COALESCE((SELECT setting_value FROM settings WHERE setting_key = 'receipt_footer' LIMIT 1), 'Terima kasih atas kunjungan Anda!'),
  TRUE
WHERE NOT EXISTS (SELECT 1 FROM stores LIMIT 1);

SET @default_store_id = (SELECT id FROM stores ORDER BY id ASC LIMIT 1);

-- 3. users.store_id (NULL = central admin with access to all stores; non-NULL = cashier assigned to one store)
SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'store_id'),
  'SELECT 1',
  'ALTER TABLE users ADD COLUMN store_id BIGINT UNSIGNED NULL AFTER role'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

UPDATE users SET store_id = @default_store_id WHERE role = 'cashier' AND store_id IS NULL;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND INDEX_NAME = 'idx_users_store'),
  'SELECT 1',
  'ALTER TABLE users ADD INDEX idx_users_store (store_id)'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND CONSTRAINT_NAME = 'fk_users_store'),
  'SELECT 1',
  'ALTER TABLE users ADD CONSTRAINT fk_users_store FOREIGN KEY (store_id) REFERENCES stores(id) ON UPDATE CASCADE ON DELETE RESTRICT'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 4. products.store_id + per-store unique (sku, barcode)
SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'store_id'),
  'SELECT 1',
  'ALTER TABLE products ADD COLUMN store_id BIGINT UNSIGNED NULL AFTER id'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

UPDATE products SET store_id = @default_store_id WHERE store_id IS NULL;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'store_id' AND IS_NULLABLE = 'YES'),
  'ALTER TABLE products MODIFY COLUMN store_id BIGINT UNSIGNED NOT NULL',
  'SELECT 1'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND INDEX_NAME = 'idx_products_sku'),
  'ALTER TABLE products DROP INDEX idx_products_sku',
  'SELECT 1'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND INDEX_NAME = 'idx_products_barcode'),
  'ALTER TABLE products DROP INDEX idx_products_barcode',
  'SELECT 1'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND INDEX_NAME = 'idx_products_store'),
  'SELECT 1',
  'ALTER TABLE products ADD INDEX idx_products_store (store_id)'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND INDEX_NAME = 'idx_products_store_sku'),
  'SELECT 1',
  'ALTER TABLE products ADD UNIQUE INDEX idx_products_store_sku (store_id, sku)'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND INDEX_NAME = 'idx_products_store_barcode'),
  'SELECT 1',
  'ALTER TABLE products ADD UNIQUE INDEX idx_products_store_barcode (store_id, barcode)'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND CONSTRAINT_NAME = 'fk_products_store'),
  'SELECT 1',
  'ALTER TABLE products ADD CONSTRAINT fk_products_store FOREIGN KEY (store_id) REFERENCES stores(id) ON UPDATE CASCADE ON DELETE RESTRICT'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 5. cashier_shifts.store_id
SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cashier_shifts' AND COLUMN_NAME = 'store_id'),
  'SELECT 1',
  'ALTER TABLE cashier_shifts ADD COLUMN store_id BIGINT UNSIGNED NULL AFTER id'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

UPDATE cashier_shifts cs
LEFT JOIN users u ON u.id = cs.user_id
SET cs.store_id = COALESCE(u.store_id, @default_store_id)
WHERE cs.store_id IS NULL;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cashier_shifts' AND COLUMN_NAME = 'store_id' AND IS_NULLABLE = 'YES'),
  'ALTER TABLE cashier_shifts MODIFY COLUMN store_id BIGINT UNSIGNED NOT NULL',
  'SELECT 1'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cashier_shifts' AND INDEX_NAME = 'idx_shifts_store'),
  'SELECT 1',
  'ALTER TABLE cashier_shifts ADD INDEX idx_shifts_store (store_id)'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'cashier_shifts' AND CONSTRAINT_NAME = 'fk_shifts_store'),
  'SELECT 1',
  'ALTER TABLE cashier_shifts ADD CONSTRAINT fk_shifts_store FOREIGN KEY (store_id) REFERENCES stores(id) ON UPDATE CASCADE ON DELETE RESTRICT'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 6. sales.store_id
SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sales' AND COLUMN_NAME = 'store_id'),
  'SELECT 1',
  'ALTER TABLE sales ADD COLUMN store_id BIGINT UNSIGNED NULL AFTER id'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

UPDATE sales s
LEFT JOIN cashier_shifts cs ON cs.id = s.shift_id
SET s.store_id = COALESCE(cs.store_id, @default_store_id)
WHERE s.store_id IS NULL;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sales' AND COLUMN_NAME = 'store_id' AND IS_NULLABLE = 'YES'),
  'ALTER TABLE sales MODIFY COLUMN store_id BIGINT UNSIGNED NOT NULL',
  'SELECT 1'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sales' AND INDEX_NAME = 'idx_sales_store'),
  'SELECT 1',
  'ALTER TABLE sales ADD INDEX idx_sales_store (store_id)'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'sales' AND CONSTRAINT_NAME = 'fk_sales_store'),
  'SELECT 1',
  'ALTER TABLE sales ADD CONSTRAINT fk_sales_store FOREIGN KEY (store_id) REFERENCES stores(id) ON UPDATE CASCADE ON DELETE RESTRICT'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 7. purchases.store_id
SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'purchases' AND COLUMN_NAME = 'store_id'),
  'SELECT 1',
  'ALTER TABLE purchases ADD COLUMN store_id BIGINT UNSIGNED NULL AFTER id'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

UPDATE purchases SET store_id = @default_store_id WHERE store_id IS NULL;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'purchases' AND COLUMN_NAME = 'store_id' AND IS_NULLABLE = 'YES'),
  'ALTER TABLE purchases MODIFY COLUMN store_id BIGINT UNSIGNED NOT NULL',
  'SELECT 1'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'purchases' AND INDEX_NAME = 'idx_purchases_store'),
  'SELECT 1',
  'ALTER TABLE purchases ADD INDEX idx_purchases_store (store_id)'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'purchases' AND CONSTRAINT_NAME = 'fk_purchases_store'),
  'SELECT 1',
  'ALTER TABLE purchases ADD CONSTRAINT fk_purchases_store FOREIGN KEY (store_id) REFERENCES stores(id) ON UPDATE CASCADE ON DELETE RESTRICT'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 8. stock_movements.store_id
SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'stock_movements' AND COLUMN_NAME = 'store_id'),
  'SELECT 1',
  'ALTER TABLE stock_movements ADD COLUMN store_id BIGINT UNSIGNED NULL AFTER id'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

UPDATE stock_movements sm
LEFT JOIN products p ON p.id = sm.product_id
SET sm.store_id = COALESCE(p.store_id, @default_store_id)
WHERE sm.store_id IS NULL;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'stock_movements' AND COLUMN_NAME = 'store_id' AND IS_NULLABLE = 'YES'),
  'ALTER TABLE stock_movements MODIFY COLUMN store_id BIGINT UNSIGNED NOT NULL',
  'SELECT 1'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'stock_movements' AND INDEX_NAME = 'idx_smov_store'),
  'SELECT 1',
  'ALTER TABLE stock_movements ADD INDEX idx_smov_store (store_id)'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'stock_movements' AND CONSTRAINT_NAME = 'fk_smov_store'),
  'SELECT 1',
  'ALTER TABLE stock_movements ADD CONSTRAINT fk_smov_store FOREIGN KEY (store_id) REFERENCES stores(id) ON UPDATE CASCADE ON DELETE RESTRICT'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 9. returns.store_id
SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'returns' AND COLUMN_NAME = 'store_id'),
  'SELECT 1',
  'ALTER TABLE returns ADD COLUMN store_id BIGINT UNSIGNED NULL AFTER id'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

UPDATE returns r
LEFT JOIN sales s ON s.id = r.sale_id
SET r.store_id = COALESCE(s.store_id, @default_store_id)
WHERE r.store_id IS NULL;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'returns' AND COLUMN_NAME = 'store_id' AND IS_NULLABLE = 'YES'),
  'ALTER TABLE returns MODIFY COLUMN store_id BIGINT UNSIGNED NOT NULL',
  'SELECT 1'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'returns' AND INDEX_NAME = 'idx_returns_store'),
  'SELECT 1',
  'ALTER TABLE returns ADD INDEX idx_returns_store (store_id)'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'returns' AND CONSTRAINT_NAME = 'fk_returns_store'),
  'SELECT 1',
  'ALTER TABLE returns ADD CONSTRAINT fk_returns_store FOREIGN KEY (store_id) REFERENCES stores(id) ON UPDATE CASCADE ON DELETE RESTRICT'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 10. expenses.store_id
SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'expenses' AND COLUMN_NAME = 'store_id'),
  'SELECT 1',
  'ALTER TABLE expenses ADD COLUMN store_id BIGINT UNSIGNED NULL AFTER id'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

UPDATE expenses SET store_id = @default_store_id WHERE store_id IS NULL;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'expenses' AND COLUMN_NAME = 'store_id' AND IS_NULLABLE = 'YES'),
  'ALTER TABLE expenses MODIFY COLUMN store_id BIGINT UNSIGNED NOT NULL',
  'SELECT 1'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'expenses' AND INDEX_NAME = 'idx_expenses_store'),
  'SELECT 1',
  'ALTER TABLE expenses ADD INDEX idx_expenses_store (store_id)'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'expenses' AND CONSTRAINT_NAME = 'fk_expenses_store'),
  'SELECT 1',
  'ALTER TABLE expenses ADD CONSTRAINT fk_expenses_store FOREIGN KEY (store_id) REFERENCES stores(id) ON UPDATE CASCADE ON DELETE RESTRICT'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 11. activity_logs.store_id (nullable: global/system actions have NULL store_id)
SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'activity_logs' AND COLUMN_NAME = 'store_id'),
  'SELECT 1',
  'ALTER TABLE activity_logs ADD COLUMN store_id BIGINT UNSIGNED NULL AFTER user_id'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'activity_logs' AND INDEX_NAME = 'idx_logs_store'),
  'SELECT 1',
  'ALTER TABLE activity_logs ADD INDEX idx_logs_store (store_id)'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
