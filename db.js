const path = require("path");
const fs = require("fs");
const Database = require("better-sqlite3");

// Minimal .env loader (no extra dependency needed)
function loadEnv() {
  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim();
    if (!(k in process.env)) process.env[k] = v;
  }
}

loadEnv();

const DB_PATH = path.join(__dirname, "database.db");
const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'user'))
  );

  CREATE TABLE IF NOT EXISTS produksi_jagung (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kabkota TEXT NOT NULL,
    tahun INTEGER NOT NULL,
    jumlah_produksi REAL NOT NULL CHECK (jumlah_produksi >= 0),
    satuan TEXT NOT NULL DEFAULT 'ton',
    sumber_data TEXT NOT NULL DEFAULT '',
    UNIQUE (kabkota, tahun)
  );

  CREATE TABLE IF NOT EXISTS industri (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nama_industri TEXT NOT NULL,
    alamat TEXT NOT NULL DEFAULT '',
    desa TEXT NOT NULL DEFAULT '',
    kecamatan TEXT NOT NULL DEFAULT '',
    kabupaten TEXT NOT NULL,
    latitude REAL,
    longitude REAL,
    jenis TEXT NOT NULL CHECK (jenis IN ('UMKM', 'Non-UMKM')),
    status_koordinat TEXT NOT NULL CHECK (status_koordinat IN (
      'Terverifikasi lokasi pabrik',
      'Terverifikasi alamat',
      'Belum terverifikasi'
    )),
    sumber_koordinat TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    waktu TEXT NOT NULL,
    username TEXT NOT NULL,
    aksi TEXT NOT NULL,
    ringkasan TEXT NOT NULL
  );
`);

module.exports = { db, loadEnv };
