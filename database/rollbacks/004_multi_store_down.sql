-- Rollback for 004_multi_store.sql
-- WARNING: Restoring global unique indexes on products (sku, barcode) will fail if two stores share the same SKU or barcode.
-- Back up the database before running this rollback in production.

ALTER TABLE activity_logs DROP INDEX idx_logs_store, DROP COLUMN store_id;

ALTER TABLE expenses DROP FOREIGN KEY fk_expenses_store, DROP INDEX idx_expenses_store, DROP COLUMN store_id;
ALTER TABLE returns DROP FOREIGN KEY fk_returns_store, DROP INDEX idx_returns_store, DROP COLUMN store_id;
ALTER TABLE stock_movements DROP FOREIGN KEY fk_smov_store, DROP INDEX idx_smov_store, DROP COLUMN store_id;
ALTER TABLE purchases DROP FOREIGN KEY fk_purchases_store, DROP INDEX idx_purchases_store, DROP COLUMN store_id;
ALTER TABLE sales DROP FOREIGN KEY fk_sales_store, DROP INDEX idx_sales_store, DROP COLUMN store_id;
ALTER TABLE cashier_shifts DROP FOREIGN KEY fk_shifts_store, DROP INDEX idx_shifts_store, DROP COLUMN store_id;

ALTER TABLE products
  DROP FOREIGN KEY fk_products_store,
  DROP INDEX idx_products_store_sku,
  DROP INDEX idx_products_store_barcode,
  DROP INDEX idx_products_store,
  DROP COLUMN store_id,
  ADD UNIQUE INDEX idx_products_sku (sku),
  ADD UNIQUE INDEX idx_products_barcode (barcode);

ALTER TABLE users DROP FOREIGN KEY fk_users_store, DROP INDEX idx_users_store, DROP COLUMN store_id;

DROP TABLE IF EXISTS stores;
