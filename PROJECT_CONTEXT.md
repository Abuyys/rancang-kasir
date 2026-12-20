# PROJECT_CONTEXT — BarikLana POS (Minimarket POS)

File ini berisi ringkasan konteks projek agar bisa langsung melanjutkan pekerjaan (dan sesi chat Antigravity baru) di laptop lain dengan cepat.

---

## 1. Ringkasan Projek
- **Nama Aplikasi:** BarikLana POS (`minimarket-pos`)
- **Fungsi:** Aplikasi Web Kasir (POS) & manajemen minimarket (produk, kategori, supplier, pembelian, stok/opname, pengeluaran, retur, shift kasir, laporan, manajemen user, barcode & cetak label).
- **Tech Stack:**
  - Backend: Node.js, Express 4 (`express-ejs-layouts`, `express-session`, `express-mysql-session`, `helmet`, `morgan`, `express-rate-limit`, `express-validator`, `bcrypt`)
  - Frontend/View: EJS templates, CSS murni (`public/css/style.css`, `public/css/label-print.css`), Vanilla JS (`public/js/main.js`)
  - Database: MySQL (`mysql2`)
  - Barcode & QR: `bwip-js` (render SVG/PNG di server), `html5-qrcode` (scan kamera di browser)
  - Testing: Jest + Supertest

---

## 2. Repository & Deployment
- **Git Remote (`origin`):** `https://github.com/Abuyys/rancang-kasir.git`
- **Branch Utama:** `main`
- **Hosting Production:** DOM Cloud (`https://bariklanaa.sgp.dom.my.id`) dengan Nginx + Phusion Passenger
- **Perintah Update di Web Terminal DOM Cloud:**
  ```bash
  cd ~/public_html && git pull origin main && mkdir -p tmp && touch tmp/restart.txt
  ```

---

## 3. Struktur Folder Utama
- `src/app.js` — Inisialisasi Express, middleware keamanan (`helmet`), `trust proxy`, session MySQL, rate limiter, static files, routes, dan error handler.
- `src/server.js` — Entry point server (`PORT` dari `.env`, default `3000`).
- `src/config/env.js` — Konfigurasi environment variables.
- `src/config/database.js` — Koneksi pool MySQL.
- `src/modules/` — Modul fitur:
  - `auth`, `barcode`, `categories`, `dashboard`, `expenses`, `inventory`, `products`, `purchases`, `reports`, `returns`, `sales`, `settings`, `shifts`, `suppliers`, `users`
- `views/` — Template EJS:
  - `layouts/` (`main.ejs`, `auth.ejs`), `partials/` (`header.ejs`, `sidebar.ejs`)
  - Halaman: `auth`, `cashier`, `categories`, `dashboard`, `errors`, `expenses`, `inventory`, `labels`, `products`, `purchases`, `reports`, `returns`, `settings`, `shifts`, `suppliers`, `transactions`, `users`
- `public/css/` — `style.css` (utama + dark mode + responsif + dashboard CSS), `label-print.css` (cetak label barcode)
- `public/js/` — `main.js` (toast notification, loading button state, sidebar toggle, dll.), `html5-qrcode.min.js`
- `database/` — `run-migration.js`, `migrations/` (`001_create_tables.sql`, `002_create_activity_logs.sql`, `003_add_barcode_columns.sql`), `seeds/001_seed_admin.js`
- `tests/` — `barcode.test.js` (unit test tanpa DB), `barcode-integration.test.js` (membutuhkan MySQL aktif)

---

## 4. Setup Lokal di Laptop Baru
1. Pastikan **Git**, **Node.js**, dan **XAMPP (MySQL)** sudah terinstall.
2. Clone repo & install dependency:
   ```bash
   git clone https://github.com/Abuyys/rancang-kasir.git
   cd rancang-kasir
   npm install
   ```
3. Buat file `.env` dari `.env.example` (jangan commit `.env` ke Git):
   ```bash
   copy .env.example .env
   ```
   Sesuaikan `SESSION_SECRET` dan `DB_PASSWORD` (jika MySQL lokal memakai password).
4. Nyalakan **MySQL** di XAMPP, lalu jalankan migrasi & seed:
   ```bash
   npm run migrate
   npm run seed
   ```
   - `run-migration.js` otomatis membuat database `minimarket_pos` jika belum ada (aman juga untuk DB cloud karena statement `CREATE DATABASE`/`USE` di-strip).
   - Akun default seed: username `admin`, password `admin123`. (Ganti di production.)
   - Jika ingin membawa data lama, export `.sql` dari phpMyAdmin laptop lama lalu import ke laptop baru.
5. Jalankan server development:
   ```bash
   npm run dev
   ```
   Buka `http://localhost:3000`.

### Catatan Sync Antar Laptop
- Sebelum mulai kerja: `git pull origin main` (dan `npm install` bila `package.json` berubah).
- Setelah selesai kerja: `git add <file>`, `git commit -m "..."`, `git push origin main`.

---

## 5. Riwayat Perbaikan Penting (Terbaru ke Terlama)
- **`e626c4c`** — Membersihkan karakter UTF-8 BOM di `views/dashboard/index.ejs`.
- **`52b81d1`** — Menerapkan parameter eksplisit `textyoffset=-6` pada `views/labels/print.ejs` dan `views/products/detail.ejs`, serta mengubah default `textyoffset` di `barcode.service.js` & `barcode.controller.js` dari `-5` ke `-6`.
- **`b248e36`** — Menambahkan `textyoffset` pada `bwip-js` di `src/modules/barcode/barcode.service.js` & `barcode.controller.js` agar angka barcode tidak menabrak garis barcode. *(Commit ini juga menyertakan pemindahan CSS dashboard dari inline `views/dashboard/index.ejs` ke `public/css/style.css`, font `Inter` & cache-buster `style.css?v=2.0.0` di `views/layouts/main.ejs`, serta sistem Toast & loading button di `public/js/main.js`.)*
- **`19744df`** — Perbaikan responsif mobile:
  - Menghapus kurung kurawal penutup berlebih di `public/css/style.css` yang memutus media query `@media (max-width: 768px)`.
  - Menata header mobile (`.sidebar-toggle`, `.theme-toggle-btn`, `.btn-logout` ukuran kompak `36px x 36px`; menyembunyikan `.user-info` di mobile agar logo & teks `BarikLana` tidak tertimpa).
  - Menumpuk `.detail-grid` menjadi 1 kolom di mobile (2 kolom hanya di `min-width: 769px`).
  - Menambah `min-width` tabel dan `.product-dropdown` pada `views/purchases/detail.ejs` & `views/purchases/form.ejs` plus styling dark mode dropdown.
  - Menggunakan `minmax(0, 1fr)` pada `.quick-bar` & `.kpi-row` serta `overflow-x: hidden` di layout utama untuk mencegah horizontal scroll liar.
- **`08468ca` & `1318b13`** — Mengganti brand mobile dari MiniPOS ke BarikLana, mengecilkan logo header mobile, dan optimasi dashboard HP.
- **`3569e52`** — Mengatasi error **405 Not Allowed (Nginx)** di DOM Cloud: login menggunakan AJAX `fetch('/api/auth/login')` dan `helmet` memakai `referrerPolicy: { policy: 'same-origin' }`.
- **`22eb750`** — Membatasi `loginLimiter` hanya pada `POST` login (bukan `GET` halaman login).
- **`557abbc`** — Menambahkan `app.set('trust proxy', 1)` di `src/app.js` agar cookie session HTTPS bekerja di balik reverse proxy Nginx/Passenger DOM Cloud.
- **`42df81f`** — Mendukung migrasi database cloud dengan nama DB dinamis (`run-migration.js`).

---

## 6. Status Terakhir & Hal yang Perlu Dicek Selanjutnya
- **Status Git:** Sinkron dengan `origin/main` (hingga commit `e626c4c`, ditambah file konteks ini). File lokal `.agents/` dan `skills-lock.json` dibiarkan untracked di laptop asal karena hanya konfigurasi agent lokal.
- **Belum terverifikasi langsung di live/browser:**
  1. **Deploy DOM Cloud:** Pastikan sudah menjalankan `git pull origin main` dan restart Passenger di DOM Cloud agar fix responsif mobile (`v=2.0.0`), toast, dan barcode `textyoffset=-6` aktif di live.
  2. **Tampilan Mobile Dashboard (`/dashboard`):** Pemeriksaan via browser subagent sebelumnya gagal karena Chrome remote debugging belum aktif. Perlu verifikasi visual pada viewport `360px`–`375px` (header tidak tabrakan, KPI 2 kolom, quick bar 4 kolom, tidak ada horizontal overflow).
  3. **Tampilan Barcode (`views/labels/print.ejs`):** Pastikan di lokal (setelah MySQL XAMPP & `npm run dev` aktif) maupun di DOM Cloud, angka di bawah barcode sudah rapi dan tidak menabrak garis untuk `ean13`, `code128`, `ean8`, dan `upca` (catatan: periksa juga efek `textyoffset=-6` terhadap garis guard bar yang lebih panjang pada `ean13` jika diperlukan).
- **Catatan Test:**
  - `npx jest tests/barcode.test.js` → berjalan tanpa database (6 test lulus).
  - `npm test` → juga menjalankan `tests/barcode-integration.test.js` yang gagal jika MySQL lokal belum menyala.
- **Catatan Error Terakhir:** Error `ERR_CONNECTION_REFUSED` pada `localhost:3000` hanya karena MySQL di XAMPP dan server Node (`npm run dev`) belum dinyalakan di laptop asal.

---

## 7. Preferensi Kerja untuk Agent
- Gunakan Bahasa Indonesia yang santai, jelas, dan ringkas.
- Jika ada update yang perlu dijalankan di DOM Cloud, selalu sertakan perintah satu baris siap copy-paste:
  `cd ~/public_html && git pull origin main && mkdir -p tmp && touch tmp/restart.txt`
- Jangan pernah commit file `.env` atau kredensial asli ke repository.
- Selalu jalankan test yang relevan (minimal `npx jest tests/barcode.test.js` untuk perubahan barcode) sebelum commit.
