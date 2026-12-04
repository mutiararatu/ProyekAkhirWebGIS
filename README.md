# WebGIS Keterkaitan Sentra Produksi Jagung & Industri Pakan Ternak (Provinsi Lampung)

Aplikasi WebGIS dengan backend **Node.js + Express** dan database **SQLite (`database.db`)** untuk mengelola data produksi jagung tahunan dan industri pakan ternak dengan kontrol akses **Admin**.

## 1. Instalasi & Menjalankan Aplikasi

```bash
npm install
npm run reset
npm start
```

Buka di browser: `http://localhost:3000`

## 2. Kredensial Admin Demo (`.env`)

- **Username:** `admin`
- **Password:** `lampung2025`

*(Password disimpan dalam bentuk hash bcrypt di tabel `users` pada `database.db`.)*

## 3. Struktur Folder

- `server.js` — Server Express, autentikasi sesi, validasi, dan REST API
- `db.js` — Koneksi SQLite (`database.db`) dan skema tabel (`users`, `produksi_jagung`, `industri`, `audit_log`)
- `seed.js` — Impor data awal produksi (2021–2025) dan 15 industri dari `data/lampung_data.js`
- `index.html`, `styles.css`, `app.js` — Antarmuka peta, Jenks Natural Breaks, jarak Euclidean `EPSG:32748`, grafik, dan tabel
- `admin.js`, `admin.css` — Fitur Login Admin, modal pembaruan produksi/industri, audit log, dan toast
- `data/lampung_data.js` — Geometri polygon 15 kabupaten/kota & titik representatif (*Point on Surface*)

## 4. Daftar Endpoint API

- `GET /api/me` — Status login saat ini
- `POST /api/login` — Login admin (`{ username, password }`)
- `POST /api/logout` — Logout
- `GET /api/produksi` — Ambil seluruh data produksi jagung (publik)
- `GET /api/industri` — Ambil seluruh data industri pakan (publik)
- `POST /api/produksi` — Tambah/perbarui produksi kab/kota & tahun (**admin**)
- `PUT /api/produksi/:id` — Ubah data produksi berdasarkan ID (**admin**)
- `POST /api/industri` — Tambah industri pakan (**admin**)
- `PUT /api/industri/:id` — Ubah industri pakan (**admin**)
- `DELETE /api/industri/:id` — Hapus industri pakan (**admin**)
- `GET /api/audit-log` — Riwayat perubahan admin (**admin**)
- `POST /api/reset` — Kembalikan database ke data awal (**admin**)

## 5. Reset Database ke Data Awal

Jalankan perintah berikut dari folder proyek:

```bash
npm run reset
```
