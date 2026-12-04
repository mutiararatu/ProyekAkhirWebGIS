const fs = require("fs");
const path = require("path");
const bcrypt = require("bcryptjs");
const { db } = require("./db");

function runSeed(triggeredBy = "seed") {
  const dataFile = path.join(__dirname, "data", "lampung_data.js");
  const rawText = fs.readFileSync(dataFile, "utf8");
  const jsonText = rawText
    .replace(/^window\.LAMPUNG_DATA\s*=\s*/, "")
    .replace(/;\s*$/, "");
  const raw = JSON.parse(jsonText);

  const adminUser = process.env.ADMIN_USER || "admin";
  const adminPass = process.env.ADMIN_PASSWORD || "lampung2025";
  const passwordHash = bcrypt.hashSync(adminPass, 10);

  const tx = db.transaction(() => {
    db.prepare("DELETE FROM users").run();
    db.prepare("DELETE FROM produksi_jagung").run();
    db.prepare("DELETE FROM industri").run();
    db.prepare("DELETE FROM audit_log").run();

    db.prepare(
      "INSERT INTO users (username, password_hash, role) VALUES (?, ?, 'admin')"
    ).run(adminUser, passwordHash);

    const insertProd = db.prepare(
      "INSERT INTO produksi_jagung (kabkota, tahun, jumlah_produksi, satuan, sumber_data) VALUES (?, ?, ?, ?, ?)"
    );
    for (const r of raw.produksi_tahunan) {
      insertProd.run(
        r.nama_kabkota,
        Number(r.tahun),
        Number(r.jumlah_produksi),
        r.satuan || "ton",
        "produksi-tanaman-jagung.csv (Lampung 2021-2025)"
      );
    }

    const insertInd = db.prepare(`
      INSERT INTO industri (
        nama_industri, alamat, desa, kecamatan, kabupaten,
        latitude, longitude, jenis, status_koordinat, sumber_koordinat
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const f of raw.industri.features) {
      const p = f.properties;
      const isFactory = (p.tingkat_presisi || "").toLowerCase().startsWith("titik pabrik");
      const statusKoordinat = isFactory
        ? "Terverifikasi lokasi pabrik"
        : "Terverifikasi alamat";

      insertInd.run(
        p.nama_industri,
        p.alamat || "",
        p.desa_kampung && p.desa_kampung !== "-" ? p.desa_kampung : "",
        p.kecamatan && p.kecamatan !== "-" ? p.kecamatan : "",
        p.kabupaten,
        Number(p.latitude),
        Number(p.longitude),
        p.jenis_industri === "Non-UMKM" ? "Non-UMKM" : "UMKM",
        statusKoordinat,
        p.sumber_koordinat || ""
      );
    }

    db.prepare(
      "INSERT INTO audit_log (waktu, username, aksi, ringkasan) VALUES (?, ?, ?, ?)"
    ).run(
      new Date().toISOString(),
      triggeredBy,
      "RESET_SEED",
      `Database diisi data awal (${raw.produksi_tahunan.length} baris produksi, ${raw.industri.features.length} industri).`
    );
  });

  tx();
}

if (require.main === module) {
  runSeed("cli-seed");
  const prodCount = db.prepare("SELECT COUNT(*) AS c FROM produksi_jagung").get().c;
  const indCount = db.prepare("SELECT COUNT(*) AS c FROM industri").get().c;
  const verCount = db
    .prepare("SELECT COUNT(*) AS c FROM industri WHERE status_koordinat != 'Belum terverifikasi'")
    .get().c;
  console.log(
    `Seed selesai: ${prodCount} produksi_jagung, ${indCount} industri (${verCount} terverifikasi, ${indCount - verCount} belum terverifikasi).`
  );
}

module.exports = { runSeed };
