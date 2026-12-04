const path = require("path");
const fs = require("fs");
const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const { db } = require("./db");
const { runSeed } = require("./seed");

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// 15 valid Lampung Kab/Kota from lampung_data.js
const dataFile = path.join(__dirname, "data", "lampung_data.js");
const rawJson = JSON.parse(
  fs
    .readFileSync(dataFile, "utf8")
    .replace(/^window\.LAMPUNG_DATA\s*=\s*/, "")
    .replace(/;\s*$/, "")
);
const VALID_KABKOTA = new Set(
  rawJson.kabupaten.features.map((f) => f.properties.nama_kabkota)
);

app.use(express.json());
app.use(
  session({
    secret: process.env.SESSION_SECRET || "sig-lampung-secret",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      maxAge: 1000 * 60 * 60 * 8,
    },
  })
);

function requireAdmin(req, res, next) {
  if (!req.session || !req.session.user) {
    return res.status(401).json({ error: "Harap login sebagai admin terlebih dahulu." });
  }
  if (req.session.user.role !== "admin") {
    return res.status(403).json({ error: "Akses ditolak. Hanya admin yang diizinkan." });
  }
  next();
}

function logAudit(username, aksi, ringkasan) {
  db.prepare(
    "INSERT INTO audit_log (waktu, username, aksi, ringkasan) VALUES (?, ?, ?, ?)"
  ).run(new Date().toISOString(), username, aksi, ringkasan);
}

function validateLatLon(lat, lon) {
  const latNum = Number(lat);
  const lonNum = Number(lon);
  if (!Number.isFinite(latNum) || latNum < -6.2 || latNum > -3.7) {
    return "Latitude harus angka di dalam wilayah Lampung (-6.2 s/d -3.7).";
  }
  if (!Number.isFinite(lonNum) || lonNum < 103.6 || lonNum > 105.9) {
    return "Longitude harus angka di dalam wilayah Lampung (103.6 s/d 105.9).";
  }
  return null;
}

// Auth endpoints
app.get("/api/me", (req, res) => {
  if (req.session && req.session.user) {
    return res.json({ loggedIn: true, user: req.session.user });
  }
  res.json({ loggedIn: false, user: null });
});

app.post("/api/login", (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: "Username dan password wajib diisi." });
  }
  const user = db
    .prepare("SELECT id, username, password_hash, role FROM users WHERE username = ?")
    .get(String(username).trim());
  if (!user || !bcrypt.compareSync(String(password), user.password_hash)) {
    return res.status(401).json({ error: "Username atau password salah." });
  }
  req.session.user = { id: user.id, username: user.username, role: user.role };
  logAudit(user.username, "LOGIN", "Admin berhasil login.");
  res.json({ loggedIn: true, user: req.session.user });
});

app.post("/api/logout", (req, res) => {
  const uname = req.session?.user?.username;
  req.session.destroy(() => {
    if (uname) logAudit(uname, "LOGOUT", "Admin logout.");
    res.json({ ok: true });
  });
});

// Public GET endpoints
app.get("/api/produksi", (req, res) => {
  const rows = db
    .prepare("SELECT id, kabkota, tahun, jumlah_produksi, satuan, sumber_data FROM produksi_jagung ORDER BY tahun DESC, kabkota ASC")
    .all();
  res.json(rows);
});

app.get("/api/industri", (req, res) => {
  const rows = db
    .prepare("SELECT id, nama_industri, alamat, desa, kecamatan, kabupaten, latitude, longitude, jenis, status_koordinat, sumber_koordinat FROM industri ORDER BY id ASC")
    .all();
  res.json(rows);
});

// Admin write endpoints: Produksi
app.post("/api/produksi", requireAdmin, (req, res) => {
  const { kabkota, tahun, jumlah_produksi, satuan, sumber_data } = req.body || {};
  if (!VALID_KABKOTA.has(kabkota)) {
    return res.status(400).json({ error: "Wilayah harus salah satu dari 15 kab/kota di Provinsi Lampung." });
  }
  const thn = Number(tahun);
  const jml = Number(jumlah_produksi);
  if (!Number.isInteger(thn) || thn < 2000 || thn > 2100) {
    return res.status(400).json({ error: "Tahun harus berupa angka bulat valid (2000-2100)." });
  }
  if (!Number.isFinite(jml) || jml < 0) {
    return res.status(400).json({ error: "Jumlah produksi harus berupa angka >= 0." });
  }

  const sat = String(satuan || "ton").trim() || "ton";
  const sbr = String(sumber_data || "Input Admin").trim();

  const existing = db
    .prepare("SELECT id FROM produksi_jagung WHERE kabkota = ? AND tahun = ?")
    .get(kabkota, thn);

  if (existing) {
    db.prepare(
      "UPDATE produksi_jagung SET jumlah_produksi = ?, satuan = ?, sumber_data = ? WHERE id = ?"
    ).run(jml, sat, sbr, existing.id);
    logAudit(req.session.user.username, "UPDATE_PRODUKSI", `${kabkota} (${thn}) -> ${jml} ${sat}`);
    return res.json({ id: existing.id, updated: true });
  }

  const info = db
    .prepare(
      "INSERT INTO produksi_jagung (kabkota, tahun, jumlah_produksi, satuan, sumber_data) VALUES (?, ?, ?, ?, ?)"
    )
    .run(kabkota, thn, jml, sat, sbr);
  logAudit(req.session.user.username, "INSERT_PRODUKSI", `${kabkota} (${thn}) -> ${jml} ${sat}`);
  res.status(201).json({ id: info.lastInsertRowid, updated: false });
});

app.put("/api/produksi/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const { kabkota, tahun, jumlah_produksi, satuan, sumber_data } = req.body || {};
  if (!VALID_KABKOTA.has(kabkota)) {
    return res.status(400).json({ error: "Wilayah harus salah satu dari 15 kab/kota di Provinsi Lampung." });
  }
  const thn = Number(tahun);
  const jml = Number(jumlah_produksi);
  if (!Number.isInteger(thn) || thn < 2000 || thn > 2100 || !Number.isFinite(jml) || jml < 0) {
    return res.status(400).json({ error: "Tahun atau jumlah produksi tidak valid." });
  }
  const info = db
    .prepare(
      "UPDATE produksi_jagung SET kabkota = ?, tahun = ?, jumlah_produksi = ?, satuan = ?, sumber_data = ? WHERE id = ?"
    )
    .run(kabkota, thn, jml, String(satuan || "ton"), String(sumber_data || "Input Admin"), id);
  if (info.changes === 0) return res.status(404).json({ error: "Data produksi tidak ditemukan." });
  logAudit(req.session.user.username, "UPDATE_PRODUKSI", `ID ${id}: ${kabkota} (${thn}) -> ${jml}`);
  res.json({ ok: true });
});

app.delete("/api/produksi/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT kabkota, tahun FROM produksi_jagung WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ error: "Data produksi tidak ditemukan." });
  db.prepare("DELETE FROM produksi_jagung WHERE id = ?").run(id);
  logAudit(req.session.user.username, "DELETE_PRODUKSI", `Hapus ID ${id}: ${existing.kabkota} (${existing.tahun})`);
  res.json({ ok: true });
});

// Admin write endpoints: Industri
const VALID_JENIS = new Set(["UMKM", "Non-UMKM"]);
const VALID_STATUS = new Set([
  "Terverifikasi lokasi pabrik",
  "Terverifikasi alamat",
  "Belum terverifikasi",
]);

function validateIndustriPayload(body) {
  const { nama_industri, kabupaten, latitude, longitude, jenis, status_koordinat } = body || {};
  if (!nama_industri || !String(nama_industri).trim()) {
    return "Nama industri wajib diisi.";
  }
  if (!VALID_KABKOTA.has(kabupaten)) {
    return "Kabupaten harus salah satu dari 15 kab/kota di Provinsi Lampung.";
  }
  if (!VALID_JENIS.has(jenis)) {
    return "Jenis industri harus 'UMKM' atau 'Non-UMKM'.";
  }
  if (!VALID_STATUS.has(status_koordinat)) {
    return "Status koordinat tidak valid.";
  }
  const hasCoords = latitude !== null && latitude !== "" && latitude !== undefined &&
                    longitude !== null && longitude !== "" && longitude !== undefined;
  if (status_koordinat !== "Belum terverifikasi" || hasCoords) {
    const err = validateLatLon(latitude, longitude);
    if (err) return err;
  }
  return null;
}

app.post("/api/industri", requireAdmin, (req, res) => {
  const err = validateIndustriPayload(req.body);
  if (err) return res.status(400).json({ error: err });
  const b = req.body;
  const lat = b.latitude !== "" && b.latitude !== null && b.latitude !== undefined ? Number(b.latitude) : null;
  const lon = b.longitude !== "" && b.longitude !== null && b.longitude !== undefined ? Number(b.longitude) : null;

  const info = db
    .prepare(`
      INSERT INTO industri (
        nama_industri, alamat, desa, kecamatan, kabupaten,
        latitude, longitude, jenis, status_koordinat, sumber_koordinat
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      String(b.nama_industri).trim(),
      String(b.alamat || "").trim(),
      String(b.desa || "").trim(),
      String(b.kecamatan || "").trim(),
      b.kabupaten,
      lat,
      lon,
      b.jenis,
      b.status_koordinat,
      String(b.sumber_koordinat || "Input Admin").trim()
    );
  logAudit(req.session.user.username, "INSERT_INDUSTRI", `${b.nama_industri} (${b.kabupaten}, ${b.status_koordinat})`);
  res.status(201).json({ id: info.lastInsertRowid });
});

app.put("/api/industri/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const err = validateIndustriPayload(req.body);
  if (err) return res.status(400).json({ error: err });
  const b = req.body;
  const lat = b.latitude !== "" && b.latitude !== null && b.latitude !== undefined ? Number(b.latitude) : null;
  const lon = b.longitude !== "" && b.longitude !== null && b.longitude !== undefined ? Number(b.longitude) : null;

  const info = db
    .prepare(`
      UPDATE industri SET
        nama_industri = ?, alamat = ?, desa = ?, kecamatan = ?, kabupaten = ?,
        latitude = ?, longitude = ?, jenis = ?, status_koordinat = ?, sumber_koordinat = ?
      WHERE id = ?
    `)
    .run(
      String(b.nama_industri).trim(),
      String(b.alamat || "").trim(),
      String(b.desa || "").trim(),
      String(b.kecamatan || "").trim(),
      b.kabupaten,
      lat,
      lon,
      b.jenis,
      b.status_koordinat,
      String(b.sumber_koordinat || "").trim(),
      id
    );
  if (info.changes === 0) return res.status(404).json({ error: "Data industri tidak ditemukan." });
  logAudit(req.session.user.username, "UPDATE_INDUSTRI", `ID ${id}: ${b.nama_industri} (${b.status_koordinat})`);
  res.json({ ok: true });
});

app.delete("/api/industri/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT nama_industri FROM industri WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ error: "Data industri tidak ditemukan." });
  db.prepare("DELETE FROM industri WHERE id = ?").run(id);
  logAudit(req.session.user.username, "DELETE_INDUSTRI", `Hapus ID ${id}: ${existing.nama_industri}`);
  res.json({ ok: true });
});

// Audit log & Reset
app.get("/api/audit-log", requireAdmin, (req, res) => {
  const rows = db
    .prepare("SELECT id, waktu, username, aksi, ringkasan FROM audit_log ORDER BY id DESC LIMIT 100")
    .all();
  res.json(rows);
});

app.post("/api/reset", requireAdmin, (req, res) => {
  runSeed(req.session.user.username);
  res.json({ ok: true });
});

// Static frontend
app.use(express.static(__dirname));

// Auto-seed jika database masih kosong (penting saat deploy ke cloud seperti SnapDeploy/Render)
const existingUsers = db.prepare("SELECT COUNT(*) AS c FROM users").get().c;
if (existingUsers === 0) {
  runSeed("auto-startup");
  console.log("Database kosong terdeteksi -> auto-seed data awal selesai.");
}

app.listen(PORT, () => {
  console.log(`Server WebGIS berjalan di http://localhost:${PORT}`);
});
