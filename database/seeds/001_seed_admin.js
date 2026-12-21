const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');
require('dotenv').config();

async function seedAdmin() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT, 10) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'minimarket_pos',
  });

  try {
    // Ensure at least one default store exists when running seed on a fresh multi-store DB
    const [tables] = await connection.query("SHOW TABLES LIKE 'stores'");
    if (tables.length > 0) {
      const [stores] = await connection.query('SELECT id FROM stores LIMIT 1');
      if (stores.length === 0) {
        await connection.execute(
          `INSERT INTO stores (name, code, address, phone, invoice_prefix, receipt_footer, is_active)
           VALUES (?, ?, ?, ?, ?, ?, TRUE)`,
          ['Toko Utama', 'UTAMA', 'Jl. Contoh No. 123', '08123456789', 'INV', 'Terima kasih atas kunjungan Anda!']
        );
      }
    }

    const passwordHash = await bcrypt.hash('admin123', 10);

    await connection.execute(
      `INSERT INTO users (name, username, password_hash, role, store_id, is_active)
       VALUES (?, ?, ?, 'admin', NULL, TRUE)
       ON DUPLICATE KEY UPDATE name = VALUES(name)`,
      ['Administrator', 'admin', passwordHash]
    );

    console.log('✅ Admin user seeded successfully!');
    console.log('   Username: admin');
    console.log('   Password: admin123');
    console.log('   ⚠️  Ganti password ini segera di production!');
  } catch (err) {
    console.error('❌ Seeding failed:', err.message);
    process.exit(1);
  } finally {
    await connection.end();
  }
}

seedAdmin();
