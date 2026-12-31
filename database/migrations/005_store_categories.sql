-- Migration 005: Per-store categories (each store manages its own categories independently)
-- Idempotent for MySQL 5.7/8.0 and MariaDB via INFORMATION_SCHEMA checks (safe to re-run).
-- Rollback path: database/rollbacks/005_store_categories_down.sql

SET @default_store_id = (SELECT id FROM stores ORDER BY id ASC LIMIT 1);

-- 1. Add nullable store_id to categories
SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'categories' AND COLUMN_NAME = 'store_id'),
  'SELECT 1',
  'ALTER TABLE categories ADD COLUMN store_id BIGINT UNSIGNED NULL AFTER id'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. Drop global unique index on name BEFORE cloning shared categories into other stores
SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'categories' AND INDEX_NAME = 'idx_categories_name'),
  'ALTER TABLE categories DROP INDEX idx_categories_name',
  'SELECT 1'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 3. Assign existing categories to the first store using them (or default store if unused)
UPDATE categories c
LEFT JOIN (
  SELECT category_id, MIN(store_id) AS first_store_id
  FROM products
  GROUP BY category_id
) p ON p.category_id = c.id
SET c.store_id = COALESCE(p.first_store_id, @default_store_id)
WHERE c.store_id IS NULL;

-- 4. If products from another store still share a category owned by a different store, clone that category per store
INSERT INTO categories (store_id, name, description, is_active)
SELECT DISTINCT p.store_id, c.name, c.description, c.is_active
FROM products p
JOIN categories c ON c.id = p.category_id
WHERE p.store_id <> c.store_id
  AND NOT EXISTS (
    SELECT 1 FROM categories c2
    WHERE c2.store_id = p.store_id AND c2.name = c.name
  );

UPDATE products p
JOIN categories old_c ON old_c.id = p.category_id
JOIN categories new_c ON new_c.store_id = p.store_id AND new_c.name = old_c.name
SET p.category_id = new_c.id
WHERE p.store_id <> old_c.store_id;

-- 5. Enforce NOT NULL + indexes + foreign key
SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'categories' AND COLUMN_NAME = 'store_id' AND IS_NULLABLE = 'YES'),
  'ALTER TABLE categories MODIFY COLUMN store_id BIGINT UNSIGNED NOT NULL',
  'SELECT 1'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'categories' AND INDEX_NAME = 'idx_categories_store'),
  'SELECT 1',
  'ALTER TABLE categories ADD INDEX idx_categories_store (store_id)'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'categories' AND INDEX_NAME = 'idx_categories_store_name'),
  'SELECT 1',
  'ALTER TABLE categories ADD UNIQUE INDEX idx_categories_store_name (store_id, name)'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'categories' AND CONSTRAINT_NAME = 'fk_categories_store'),
  'SELECT 1',
  'ALTER TABLE categories ADD CONSTRAINT fk_categories_store FOREIGN KEY (store_id) REFERENCES stores(id) ON UPDATE CASCADE ON DELETE RESTRICT'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
