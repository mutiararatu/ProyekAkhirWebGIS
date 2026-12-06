(function () {
  const RAW = window.LAMPUNG_DATA;

  let yearlyProduction = {};
  let apiIndustries = [];
  let currentYear = 2025;
  let currentMode = "keterkaitan";
  let scaleFilter = "ALL";
  let precisionFilter = "ALL";
  let prodChartInstance = null;

  function lonLatToUtm48s(lonDeg, latDeg) {
    const a = 6378137.0;
    const f = 1.0 / 298.257223563;
    const e2 = f * (2.0 - f);
    const ep2 = e2 / (1.0 - e2);
    const k0 = 0.9996;
    const lon0 = (105.0 * Math.PI) / 180.0;
    const lat = (latDeg * Math.PI) / 180.0;
    const lon = (lonDeg * Math.PI) / 180.0;
    const sinLat = Math.sin(lat), cosLat = Math.cos(lat), tanLat = Math.tan(lat);
    const N = a / Math.sqrt(1.0 - e2 * sinLat * sinLat);
    const T = tanLat * tanLat;
    const C = ep2 * cosLat * cosLat;
    const A = cosLat * (lon - lon0);
    const M = a * (
      (1.0 - e2 / 4.0 - 3.0 * e2 * e2 / 64.0 - 5.0 * e2 * e2 * e2 / 256.0) * lat
      - (3.0 * e2 / 8.0 + 3.0 * e2 * e2 / 32.0 + 45.0 * e2 * e2 * e2 / 1024.0) * Math.sin(2.0 * lat)
      + (15.0 * e2 * e2 / 256.0 + 45.0 * e2 * e2 * e2 / 1024.0) * Math.sin(4.0 * lat)
      - (35.0 * e2 * e2 * e2 / 3072.0) * Math.sin(6.0 * lat)
    );
    const easting = 500000.0 + k0 * N * (
      A + (1.0 - T + C) * (A ** 3) / 6.0
      + (5.0 - 18.0 * T + T * T + 72.0 * C - 58.0 * ep2) * (A ** 5) / 120.0
    );
    const northing = 10000000.0 + k0 * (
      M + N * tanLat * (
        A * A / 2.0 + (5.0 - T + 9.0 * C + 4.0 * C * C) * (A ** 4) / 24.0
        + (61.0 - 58.0 * T + T * T + 600.0 * C - 330.0 * ep2) * (A ** 6) / 720.0
      )
    );
    return [easting, northing];
  }

  async function fetchDataFromAPI() {
    let prodRows = [];
    let indRows = [];
    try {
      if (window.location.protocol === "file:") throw new Error("offline-file");
      const [prodRes, indRes] = await Promise.all([
        fetch("/api/produksi"),
        fetch("/api/industri"),
      ]);
      if (!prodRes.ok || !indRes.ok) throw new Error("api-unavailable");
      prodRows = await prodRes.json();
      indRows = await indRes.json();
    } catch (e) {
      // Fallback otomatis untuk mode baca-saja (mis. dibuka langsung lewat file:///)
      prodRows = RAW.produksi_tahunan.map((r) => ({
        kabkota: r.nama_kabkota,
        tahun: Number(r.tahun),
        jumlah_produksi: Number(r.jumlah_produksi),
      }));
      indRows = RAW.industri.features.map((f, idx) => {
        const p = f.properties;
        const isFactory = (p.tingkat_presisi || "").toLowerCase().startsWith("titik pabrik");
        return {
          id: idx + 1,
          nama_industri: p.nama_industri,
          alamat: p.alamat || "",
          desa: p.desa_kampung && p.desa_kampung !== "-" ? p.desa_kampung : "",
          kecamatan: p.kecamatan && p.kecamatan !== "-" ? p.kecamatan : "",
          kabupaten: p.kabupaten,
          latitude: Number(p.latitude),
          longitude: Number(p.longitude),
          jenis: p.jenis_industri === "Non-UMKM" ? "Non-UMKM" : "UMKM",
          status_koordinat: isFactory ? "Terverifikasi lokasi pabrik" : "Terverifikasi alamat",
          sumber_koordinat: p.sumber_koordinat || "",
        };
      });
    }

    const byYear = {};
    prodRows.forEach((r) => {
      if (!byYear[r.tahun]) byYear[r.tahun] = {};
      byYear[r.tahun][r.kabkota] = Number(r.jumlah_produksi);
    });
    yearlyProduction = byYear;
    apiIndustries = indRows;

    const years = Object.keys(yearlyProduction).map(Number);
    if (years.length && !yearlyProduction[currentYear]) {
      currentYear = Math.max(...years);
    }
  }

  function jenksBreaks(values, k = 3) {
    const vals = [...values].sort((a, b) => a - b);
    const n = vals.length;
    if (n <= k) return [vals[0], ...vals];
    const mat1 = Array.from({ length: n + 1 }, () => Array(k + 1).fill(0));
    const mat2 = Array.from({ length: n + 1 }, () => Array(k + 1).fill(Infinity));
    for (let i = 1; i <= k; i++) { mat1[1][i] = 1; mat2[1][i] = 0; }
    for (let j = 1; j <= n; j++) mat2[j][1] = 0;
    for (let l = 2; l <= n; l++) {
      let s1 = 0, s2 = 0, w = 0, v = 0;
      for (let m = 1; m <= l; m++) {
        const i3 = l - m + 1;
        const val = vals[i3 - 1];
        s2 += val * val; s1 += val; w += 1;
        v = s2 - (s1 * s1) / w;
        const i4 = i3 - 1;
        if (i4 !== 0) {
          for (let j = 2; j <= k; j++) {
            if (mat2[l][j] >= v + mat2[i4][j - 1]) {
              mat1[l][j] = i3;
              mat2[l][j] = v + mat2[i4][j - 1];
            }
          }
        }
      }
      mat1[l][1] = 1; mat2[l][1] = v;
    }
    const kclass = Array(k + 1).fill(0);
    kclass[k] = vals[n - 1];
    kclass[0] = vals[0];
    let countNum = k, idx = n;
    while (countNum >= 2) {
      kclass[countNum - 1] = vals[mat1[idx][countNum] - 2];
      idx = mat1[idx][countNum] - 1;
      countNum--;
    }
    return kclass;
  }

  // Harmonious Corn-Gold -> Amber -> Emerald palette
  const PROD_COLORS = {
    Tinggi: "#15803d", // Emerald Green
    Sedang: "#eab308", // Corn Gold / Amber
    Rendah: "#fef08a", // Soft Light Corn
  };

  function fmtNum(n, dec = 0) {
    return Number(n).toLocaleString("id-ID", { maximumFractionDigits: dec, minimumFractionDigits: dec });
  }

  // Initialize Leaflet Map inside Scrollable Container (disable scrollWheelZoom so page scroll isn't trapped)
  const map = L.map("map", { zoomControl: true, scrollWheelZoom: false }).setView([-4.85, 105.05], 8);

  // Free, No-API-Key, file:// friendly basemaps (Esri) + optional OSM
  const basemaps = {
    esri_topo: L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 19, attribution: "Tiles &copy; Esri"
    }),
    esri_street: L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 19, attribution: "Tiles &copy; Esri"
    }),
    esri_light: L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 16, attribution: "Tiles &copy; Esri"
    }),
    satellite: L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 19, attribution: "Tiles &copy; Esri"
    }),
    osm: L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: "&copy; OpenStreetMap contributors"
    }),
  };
  let activeBasemap = basemaps.esri_topo.addTo(map);

  const layerGroups = {
    polygons: L.layerGroup().addTo(map),
    lines: L.layerGroup().addTo(map),
    repPoints: L.layerGroup(),
    digitasiSentra: L.layerGroup(),
    digitasiIndustri: L.layerGroup(),
    industries: L.layerGroup().addTo(map),
    labels: L.layerGroup().addTo(map),
  };

  const industryMarkersById = {};
  const kabLayersByCode = {};

  function getVerifiedIndustries() {
    return apiIndustries.filter(
      (ind) =>
        ind.status_koordinat !== "Belum terverifikasi" &&
        ind.latitude !== null &&
        ind.longitude !== null &&
        Number.isFinite(Number(ind.latitude)) &&
        Number.isFinite(Number(ind.longitude))
    );
  }

  function getComputedKabData() {
    const yrMap = yearlyProduction[currentYear] || {};
    const vals = RAW.kabupaten.features.map((f) => yrMap[f.properties.nama_kabkota] ?? 0);
    const breaks = jenksBreaks(vals, 3);

    const repByCode = Object.fromEntries(
      RAW.titik_representatif.features.map((f) => [f.properties.kode_bps, f])
    );
    const verified = getVerifiedIndustries()
      .filter((ind) => {
        if (scaleFilter !== "ALL" && ind.jenis !== scaleFilter) return false;
        if (precisionFilter === "FACTORY" && ind.status_koordinat !== "Terverifikasi lokasi pabrik") return false;
        return true;
      })
      .map((ind) => ({
        ...ind,
        utm: lonLatToUtm48s(Number(ind.longitude), Number(ind.latitude)),
      }));

    // Compute Euclidean nearest verified industry in EPSG:32748
    const distResults = RAW.kabupaten.features.map((f) => {
      const p = f.properties;
      const repF = repByCode[p.kode_bps];
      const [rx, ry] = [repF.properties.x_utm, repF.properties.y_utm];
      const [rlon, rlat] = repF.geometry.coordinates;

      let bestInd = null;
      let bestDistM = Infinity;
      for (const ind of verified) {
        const dM = Math.hypot(rx - ind.utm[0], ry - ind.utm[1]);
        if (dM < bestDistM) {
          bestDistM = dM;
          bestInd = ind;
        }
      }

      const nIndAll = apiIndustries.filter((i) => i.kabupaten === p.nama_kabkota).length;
      const distKm = bestInd ? Number((bestDistM / 1000.0).toFixed(2)) : null;
      return {
        feature: f,
        kode_bps: p.kode_bps,
        nama_kabkota: p.nama_kabkota,
        jumlah_produksi: yrMap[p.nama_kabkota] ?? 0,
        n_industri_direktori: nIndAll,
        bestInd,
        jarak_garis_lurus_km: distKm,
        repLatLon: [rlat, rlon],
      };
    });

    const validDists = distResults.map((r) => r.jarak_garis_lurus_km).filter((d) => d !== null);
    const dBreaks = validDists.length >= 3 ? jenksBreaks(validDists, 3) : [0, 30, 60, 90];

    const rows = distResults.map((r) => {
      const katProd = r.jumlah_produksi <= breaks[1] ? "Rendah" : r.jumlah_produksi <= breaks[2] ? "Sedang" : "Tinggi";
      let katJarak = "Belum tersedia";
      if (r.jarak_garis_lurus_km !== null) {
        katJarak = r.jarak_garis_lurus_km <= dBreaks[1] ? "Dekat" : r.jarak_garis_lurus_km <= dBreaks[2] ? "Sedang" : "Jauh";
      }
      return {
        ...r,
        kategori_produksi: katProd,
        nama_industri_terdekat: r.bestInd ? r.bestInd.nama_industri : "Belum ada industri terverifikasi",
        kategori_jarak: katJarak,
        tipologi_keterkaitan: `Produksi ${katProd} - Jarak ${katJarak}`,
      };
    });

    return { rows, breaks };
  }

  function createIndustryIcon(jenis) {
    if (jenis === "Non-UMKM") {
      return L.divIcon({
        className: "",
        iconSize: [18, 18],
        iconAnchor: [9, 13],
        html: `<svg width="18" height="18" viewBox="0 0 20 20"><polygon points="10,2 18,17 2,17" fill="#dc2626" stroke="#ffffff" stroke-width="2"/></svg>`,
      });
    }
    return L.divIcon({
      className: "",
      iconSize: [14, 14],
      iconAnchor: [7, 7],
      html: `<svg width="14" height="14" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="#2563eb" stroke="#ffffff" stroke-width="2"/></svg>`,
    });
  }

  function renderAll() {
    const { rows, breaks } = getComputedKabData();
    const rowByCode = Object.fromEntries(rows.map((r) => [r.kode_bps, r]));

    document.querySelectorAll(".yr-lbl").forEach((el) => (el.textContent = currentYear));
    document.getElementById("legendYear").textContent = currentYear;

    // 1. Polygons
    layerGroups.polygons.clearLayers();
    const useNeutralFill = currentMode === "industri" || currentMode === "jarak";

    L.geoJSON(RAW.kabupaten, {
      style: (feature) => {
        const r = rowByCode[feature.properties.kode_bps];
        return {
          fillColor: useNeutralFill ? "#e2e8f0" : PROD_COLORS[r.kategori_produksi],
          fillOpacity: useNeutralFill ? 0.35 : 0.72,
          color: "#334155",
          weight: 1.5,
        };
      },
      onEachFeature: (feature, layer) => {
        const r = rowByCode[feature.properties.kode_bps];
        kabLayersByCode[r.kode_bps] = layer;
        layer.on({
          mouseover: (e) => e.target.setStyle({ weight: 2.8, color: "#064e3b" }),
          mouseout: (e) => e.target.setStyle({ weight: 1.5, color: "#334155" }),
        });
        const pillCls = r.kategori_produksi === "Tinggi" ? "pill-tinggi" : r.kategori_produksi === "Sedang" ? "pill-sedang" : "pill-rendah";
        layer.bindPopup(`
          <div class="pop-card-head">
            <span class="pop-card-title">${r.nama_kabkota}</span>
            <span class="pop-pill ${pillCls}">${r.kategori_produksi}</span>
          </div>
          <div class="pop-card-body">
            <div class="pop-row"><span class="pop-k">Tahun Data</span><span class="pop-v">${currentYear}</span></div>
            <div class="pop-row"><span class="pop-k">Produksi Jagung</span><span class="pop-v">${fmtNum(r.jumlah_produksi, 1)} ton</span></div>
            <div class="pop-row"><span class="pop-k">Industri Terdaftar</span><span class="pop-v">${r.n_industri_direktori} unit</span></div>
            <div class="pop-row"><span class="pop-k">Industri Terdekat</span><span class="pop-v">${r.nama_industri_terdekat}</span></div>
            <div class="pop-row"><span class="pop-k">Jarak Garis Lurus</span><span class="pop-v">${fmtNum(r.jarak_garis_lurus_km, 2)} km (${r.kategori_jarak})</span></div>
            <div class="pop-row"><span class="pop-k">Tipologi</span><span class="pop-v">${r.tipologi_keterkaitan}</span></div>
            <div class="pop-note">Jarak dihitung dari titik representatif kab/kota (EPSG:32748); bukan bukti pasokan aktual.</div>
          </div>
        `);
      },
    }).addTo(layerGroups.polygons);

    // 2. Nearest Distance Lines (dynamically computed to verified industries)
    layerGroups.lines.clearLayers();
    rows.forEach((r) => {
      if (!r.bestInd || r.jarak_garis_lurus_km === null) return;
      const line = L.polyline(
        [r.repLatLon, [Number(r.bestInd.latitude), Number(r.bestInd.longitude)]],
        { color: "#0f172a", weight: 2, dashArray: "6, 5", opacity: 0.85 }
      );
      line.bindTooltip(`${r.nama_kabkota} → ${r.jarak_garis_lurus_km} km`, { sticky: true });
      line.bindPopup(`
        <div class="pop-card-head pop-head-ind">
          <span class="pop-card-title">Garis Jarak Terdekat</span>
        </div>
        <div class="pop-card-body">
          <div class="pop-row"><span class="pop-k">Wilayah Asal</span><span class="pop-v">${r.nama_kabkota}</span></div>
          <div class="pop-row"><span class="pop-k">Industri Terdekat</span><span class="pop-v">${r.nama_industri_terdekat}</span></div>
          <div class="pop-row"><span class="pop-k">Jarak Euclidean</span><span class="pop-v">${fmtNum(r.jarak_garis_lurus_km, 2)} km</span></div>
        </div>
      `);
      line.addTo(layerGroups.lines);
    });

    // 3. Representative Points
    layerGroups.repPoints.clearLayers();
    L.geoJSON(RAW.titik_representatif, {
      pointToLayer: (f, latlng) =>
        L.circleMarker(latlng, { radius: 4.5, fillColor: "#064e3b", color: "#fff", weight: 1.5, fillOpacity: 1 }),
      onEachFeature: (f, layer) => {
        layer.bindPopup(`
          <div class="pop-card-head"><span class="pop-card-title">${f.properties.nama_kabkota}</span></div>
          <div class="pop-card-body">
            <div class="pop-row"><span class="pop-k">Metode Titik</span><span class="pop-v">${f.properties.metode_titik}</span></div>
          </div>
        `);
      },
    }).addTo(layerGroups.repPoints);

    // 3b. Digitasi Sentra Produksi Jagung (2021-2025) & Digitasi Industri Pakan (Status Verifikasi)
    const DIG = window.DIGITASI_LAYERS || {};
    layerGroups.digitasiSentra.clearLayers();
    if (DIG.sentra_jagung) {
      L.geoJSON(DIG.sentra_jagung, {
        pointToLayer: (f, latlng) => {
          const kat = f.properties.kategori_sentra || "";
          const rad = kat === "Sentra Tinggi" ? 8 : kat === "Sentra Sedang" ? 6.5 : 5;
          return L.circleMarker(latlng, {
            radius: rad,
            fillColor: "#eab308",
            color: "#391d01",
            weight: 1.5,
            fillOpacity: 0.9,
          });
        },
        onEachFeature: (f, layer) => {
          const p = f.properties;
          layer.bindPopup(`
            <div class="pop-card-head"><span class="pop-card-title">${p.nama_lokasi}</span></div>
            <div class="pop-card-body">
              <div class="pop-row"><span class="pop-k">Jenis Objek</span><span class="pop-v">${p.jenis_objek}</span></div>
              <div class="pop-row"><span class="pop-k">Kategori (2021–2025)</span><span class="pop-v">${p.kategori_sentra}</span></div>
              <div class="pop-row"><span class="pop-k">Rata-rata 2021–2025</span><span class="pop-v">${fmtNum(p.rata_rata_2021_2025_ton)} ton</span></div>
              <div class="pop-row"><span class="pop-k">Produksi 2025</span><span class="pop-v">${fmtNum(p.produksi_2025_ton)} ton</span></div>
              <div class="pop-row"><span class="pop-k">Metode</span><span class="pop-v">${p.metode_digitasi}</span></div>
              <div class="pop-row"><span class="pop-k">Sumber</span><span class="pop-v">${p.sumber_data}</span></div>
            </div>
          `);
        },
      }).addTo(layerGroups.digitasiSentra);
    }

    layerGroups.digitasiIndustri.clearLayers();
    if (DIG.industri_pakan) {
      L.geoJSON(DIG.industri_pakan, {
        pointToLayer: (f, latlng) => {
          const isVer = f.properties.status_verifikasi === "Terverifikasi lokasi pabrik";
          return L.circleMarker(latlng, {
            radius: isVer ? 8 : 6,
            fillColor: isVer ? "#16a34a" : "#f97316",
            color: "#ffffff",
            weight: 1.8,
            dashArray: isVer ? null : "3 2",
            fillOpacity: 0.92,
          });
        },
        onEachFeature: (f, layer) => {
          const p = f.properties;
          layer.bindPopup(`
            <div class="pop-card-head pop-head-ind">
              <span class="pop-card-title">${p.nama_lokasi}</span>
              <span class="pop-pill ${p.skala_usaha === "Non-UMKM" ? "pill-nonumkm" : "pill-umkm"}">${p.skala_usaha}</span>
            </div>
            <div class="pop-card-body">
              <div class="pop-row"><span class="pop-k">ID</span><span class="pop-v">${p.id_industri}</span></div>
              <div class="pop-row"><span class="pop-k">Kab/Kota</span><span class="pop-v">${p.kabupaten_kota}</span></div>
              <div class="pop-row"><span class="pop-k">Alamat</span><span class="pop-v">${p.alamat || "-"}</span></div>
              <div class="pop-row"><span class="pop-k">Status Verifikasi</span><span class="pop-v">${p.status_verifikasi}</span></div>
              <div class="pop-row"><span class="pop-k">Koordinat</span><span class="pop-v">${p.latitude}, ${p.longitude}</span></div>
              <div class="pop-row"><span class="pop-k">Sumber</span><span class="pop-v">${p.sumber_data}</span></div>
            </div>
          `);
        },
      }).addTo(layerGroups.digitasiIndustri);
    }

    // 4. Labels
    layerGroups.labels.clearLayers();
    RAW.titik_representatif.features.forEach((f) => {
      const [lon, lat] = f.geometry.coordinates;
      const r = rowByCode[f.properties.kode_bps];
      const text = currentMode === "jarak"
        ? `${r.nama_kabkota} (${r.jarak_garis_lurus_km} km)`
        : r.nama_kabkota;
      L.marker([lat, lon], {
        interactive: false,
        icon: L.divIcon({ className: "kab-label", html: text, iconSize: [110, 18], iconAnchor: [55, 9] }),
      }).addTo(layerGroups.labels);
    });

    // 5. Industries (ONLY verified industries rendered on map per Rule 6)
    layerGroups.industries.clearLayers();
    Object.keys(industryMarkersById).forEach((k) => delete industryMarkersById[k]);
    getVerifiedIndustries().forEach((p) => {
      if (scaleFilter !== "ALL" && p.jenis !== scaleFilter) return;
      if (precisionFilter === "FACTORY" && p.status_koordinat !== "Terverifikasi lokasi pabrik") return;

      const marker = L.marker([Number(p.latitude), Number(p.longitude)], { icon: createIndustryIcon(p.jenis) });
      const indPill = p.jenis === "Non-UMKM" ? "pill-nonumkm" : "pill-umkm";
      marker.bindPopup(`
        <div class="pop-card-head pop-head-ind">
          <span class="pop-card-title">${p.nama_industri}</span>
          <span class="pop-pill ${indPill}">${p.jenis}</span>
        </div>
        <div class="pop-card-body">
          <div class="pop-row"><span class="pop-k">ID</span><span class="pop-v">IND-${String(p.id).padStart(2, "0")}</span></div>
          <div class="pop-row"><span class="pop-k">Kabupaten</span><span class="pop-v">${p.kabupaten}</span></div>
          <div class="pop-row"><span class="pop-k">Alamat</span><span class="pop-v">${p.alamat || "-"}</span></div>
          <div class="pop-row"><span class="pop-k">Koordinat</span><span class="pop-v">${p.latitude}, ${p.longitude}</span></div>
          <div class="pop-row"><span class="pop-k">Status</span><span class="pop-v">${p.status_koordinat}</span></div>
        </div>
      `);
      marker.addTo(layerGroups.industries);
      industryMarkersById[String(p.id)] = marker;
    });

    updateLayerVisibility();
    updateLegend(breaks);
    updateKPIs(rows);
    updateChartAndTypology(rows);
    updateAnalysisTable(rows);
    renderIndustryDirectory();
  }

  function updateLayerVisibility() {
    const sync = (chkId, grp) => {
      const on = document.getElementById(chkId).checked;
      if (on && !map.hasLayer(grp)) map.addLayer(grp);
      if (!on && map.hasLayer(grp)) map.removeLayer(grp);
    };
    sync("chkPolygons", layerGroups.polygons);
    sync("chkIndustries", layerGroups.industries);
    sync("chkLines", layerGroups.lines);
    sync("chkRepPoints", layerGroups.repPoints);
    sync("chkDigitasiSentra", layerGroups.digitasiSentra);
    sync("chkDigitasiIndustri", layerGroups.digitasiIndustri);
    sync("chkLabels", layerGroups.labels);
  }

  function updateLegend(breaks) {
    const el = document.getElementById("legendContent");
    const showProd = currentMode === "keterkaitan" || currentMode === "produksi";
    let html = "";
    if (showProd) {
      html += `
        <div class="leg-row"><span class="leg-swatch" style="background:${PROD_COLORS.Tinggi}"></span><span>Tinggi (&gt; ${fmtNum(breaks[2])} ton)</span></div>
        <div class="leg-row"><span class="leg-swatch" style="background:${PROD_COLORS.Sedang}"></span><span>Sedang (${fmtNum(breaks[1])} – ${fmtNum(breaks[2])} ton)</span></div>
        <div class="leg-row"><span class="leg-swatch" style="background:${PROD_COLORS.Rendah}"></span><span>Rendah (&le; ${fmtNum(breaks[1])} ton)</span></div>
      `;
    }
    html += `
      <div class="leg-row"><span class="leg-tri"></span><span>Industri Non-UMKM / PT (6 unit)</span></div>
      <div class="leg-row"><span class="leg-circ"></span><span>Industri UMKM / Kelompok (9 unit)</span></div>
      <div class="leg-row"><span class="leg-line"></span><span>Garis Jarak Terdekat (km)</span></div>
    `;
    el.innerHTML = html;
  }

  function updateKPIs(rows) {
    const total = rows.reduce((s, r) => s + r.jumlah_produksi, 0);
    const tinggi = rows.filter((r) => r.kategori_produksi === "Tinggi").map((r) => r.nama_kabkota);
    const dists = rows.map((r) => r.jarak_garis_lurus_km).filter((d) => d !== null);
    const verCount = getVerifiedIndustries().length;
    document.getElementById("kpiTotalProd").textContent = `${fmtNum(total, 0)} ton`;
    document.getElementById("kpiSentraTinggi").textContent = tinggi.length ? `${tinggi.length} Kab (${tinggi.join(", ")})` : "0";
    document.getElementById("kpiIndustri").textContent = `${apiIndustries.length} Unit (${verCount} Terverifikasi)`;
    document.getElementById("kpiJarak").textContent = dists.length ? `${Math.min(...dists)} – ${Math.max(...dists)} km` : "-";
  }

  function updateChartAndTypology(rows) {
    const sorted = [...rows].sort((a, b) => b.jumlah_produksi - a.jumlah_produksi);
    const ctx = document.getElementById("prodChart").getContext("2d");
    if (prodChartInstance) prodChartInstance.destroy();
    prodChartInstance = new Chart(ctx, {
      type: "bar",
      data: {
        labels: sorted.map((r) => r.nama_kabkota),
        datasets: [{
          label: `Produksi ${currentYear}`,
          data: sorted.map((r) => r.jumlah_produksi),
          backgroundColor: sorted.map((r) => PROD_COLORS[r.kategori_produksi]),
          borderColor: "#334155",
          borderWidth: 1,
          borderRadius: 6,
          borderSkipped: false,
        }],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => ` ${fmtNum(ctx.raw, 1)} ton (${sorted[ctx.dataIndex].kategori_produksi})`,
            },
          },
        },
        scales: {
          x: { grid: { color: "#f1f5f9" }, ticks: { font: { size: 10 } } },
          y: { grid: { display: false }, ticks: { font: { size: 10.5, weight: "600" } } },
        },
      },
    });

    const counts = {};
    rows.forEach((r) => { counts[r.tipologi_keterkaitan] = (counts[r.tipologi_keterkaitan] || 0) + 1; });
    document.getElementById("typologySummary").innerHTML = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `<div class="typ-row"><span>${k}</span><strong>${v} wilayah</strong></div>`)
      .join("");
  }

  function updateAnalysisTable(rows) {
    const sorted = [...rows].sort((a, b) => b.jumlah_produksi - a.jumlah_produksi);
    const tbody = document.querySelector("#analysisTable tbody");
    tbody.innerHTML = sorted.map((r) => `
      <tr data-kode="${r.kode_bps}">
        <td><strong>${r.nama_kabkota}</strong></td>
        <td>${fmtNum(r.jumlah_produksi, 1)}</td>
        <td>${r.kategori_produksi}</td>
        <td>${r.nama_industri_terdekat}</td>
        <td>${fmtNum(r.jarak_garis_lurus_km, 2)}</td>
        <td>${r.tipologi_keterkaitan}</td>
      </tr>
    `).join("");

    tbody.querySelectorAll("tr").forEach((tr) => {
      tr.addEventListener("click", () => {
        const lyr = kabLayersByCode[tr.dataset.kode];
        if (lyr) {
          document.getElementById("peta").scrollIntoView({ behavior: "smooth" });
          map.fitBounds(lyr.getBounds(), { padding: [40, 40] });
          lyr.openPopup();
        }
      });
    });
  }

  function renderIndustryDirectory() {
    const tbody = document.querySelector("#industryTable tbody");
    tbody.innerHTML = apiIndustries.map((p) => {
      const isVerified = p.status_koordinat !== "Belum terverifikasi";
      const badgeLabel = isVerified ? p.status_koordinat : "koordinat belum terverifikasi";
      return `
        <tr data-id="${p.id}">
          <td><strong>IND-${String(p.id).padStart(2, "0")}</strong></td>
          <td>${p.nama_industri}</td>
          <td>${p.jenis}</td>
          <td>${p.alamat || "-"}</td>
          <td>${p.kabupaten}</td>
          <td><span class="badge ${isVerified ? "badge-green" : "badge-gray"}">${badgeLabel}</span></td>
        </tr>
      `;
    }).join("");

    tbody.querySelectorAll("tr").forEach((tr) => {
      tr.addEventListener("click", () => {
        const m = industryMarkersById[tr.dataset.id];
        if (m) {
          document.getElementById("peta").scrollIntoView({ behavior: "smooth" });
          map.setView(m.getLatLng(), 13);
          m.openPopup();
        }
      });
    });
  }

  function populateYearSelect() {
    const sel = document.getElementById("yearSelect");
    const years = Object.keys(yearlyProduction).map(Number).sort((a, b) => b - a);
    sel.innerHTML = years.map((y) => `<option value="${y}" ${y === currentYear ? "selected" : ""}>${y}</option>`).join("");
  }

  // Event Listeners
  document.getElementById("yearSelect").addEventListener("change", (e) => {
    currentYear = Number(e.target.value);
    renderAll();
  });

  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".mode-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentMode = btn.dataset.mode;

      document.getElementById("chkPolygons").checked = true;
      document.getElementById("chkIndustries").checked = currentMode !== "produksi";
      document.getElementById("chkLines").checked = currentMode === "keterkaitan" || currentMode === "jarak";
      document.getElementById("chkRepPoints").checked = currentMode === "jarak";
      renderAll();
    });
  });

  document.querySelectorAll("#scaleFilter .chip").forEach((ch) => {
    ch.addEventListener("click", () => {
      document.querySelectorAll("#scaleFilter .chip").forEach((c) => c.classList.remove("active"));
      ch.classList.add("active");
      scaleFilter = ch.dataset.val;
      renderAll();
    });
  });

  document.querySelectorAll("#precisionFilter .chip").forEach((ch) => {
    ch.addEventListener("click", () => {
      document.querySelectorAll("#precisionFilter .chip").forEach((c) => c.classList.remove("active"));
      ch.classList.add("active");
      precisionFilter = ch.dataset.val;
      renderAll();
    });
  });

  ["chkPolygons", "chkIndustries", "chkLines", "chkRepPoints", "chkDigitasiSentra", "chkDigitasiIndustri", "chkLabels"].forEach((id) => {
    document.getElementById(id).addEventListener("change", updateLayerVisibility);
  });

  document.getElementById("basemapSelect").addEventListener("change", (e) => {
    map.removeLayer(activeBasemap);
    activeBasemap = basemaps[e.target.value].addTo(map);
  });

  // Ensure map renders cleanly in scrollable container
  window.addEventListener("resize", () => map.invalidateSize());

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-body").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add("active");
    });
  });

  // Search box
  document.getElementById("searchInput").addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    const box = document.getElementById("searchResults");
    if (!q) { box.innerHTML = ""; return; }
    const hits = [];
    RAW.kabupaten.features.forEach((f) => {
      if (f.properties.nama_kabkota.toLowerCase().includes(q)) {
        hits.push({ type: "kab", code: f.properties.kode_bps, label: f.properties.nama_kabkota, sub: "Kab/Kota" });
      }
    });
    apiIndustries.forEach((p) => {
      if (p.status_koordinat !== "Belum terverifikasi" && p.nama_industri.toLowerCase().includes(q)) {
        hits.push({ type: "ind", id: String(p.id), label: p.nama_industri, sub: p.jenis });
      }
    });
    box.innerHTML = hits.slice(0, 6).map((h) =>
      `<div class="search-item" data-type="${h.type}" data-ref="${h.code || h.id}"><span>${h.label}</span><span class="badge badge-gray">${h.sub}</span></div>`
    ).join("");
    box.querySelectorAll(".search-item").forEach((it) => {
      it.addEventListener("click", () => {
        if (it.dataset.type === "kab") {
          const lyr = kabLayersByCode[it.dataset.ref];
          if (lyr) { map.fitBounds(lyr.getBounds(), { padding: [40, 40] }); lyr.openPopup(); }
        } else {
          const m = industryMarkersById[it.dataset.ref];
          if (m) { map.setView(m.getLatLng(), 13); m.openPopup(); }
        }
      });
    });
  });

  // Export CSV
  document.getElementById("btnExportCsv").addEventListener("click", () => {
    const { rows } = getComputedKabData();
    const header = "kode_bps,nama_kabkota,tahun,produksi_ton,kategori_produksi,industri_terdekat,jarak_km,tipologi_keterkaitan\n";
    const body = rows.map((r) =>
      [r.kode_bps, `"${r.nama_kabkota}"`, currentYear, r.jumlah_produksi, r.kategori_produksi, `"${r.nama_industri_terdekat}"`, r.jarak_garis_lurus_km, `"${r.tipologi_keterkaitan}"`].join(",")
    ).join("\n");
    const blob = new Blob([header + body], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `analisis_keterkaitan_lampung_${currentYear}.csv`;
    a.click();
  });

  // Expose live refresh for admin.js
  window.refreshWebGISData = async function (opts = {}) {
    await fetchDataFromAPI();
    if (opts.targetYear && yearlyProduction[opts.targetYear]) {
      currentYear = Number(opts.targetYear);
    }
    populateYearSelect();
    renderAll();

    if (opts.focusKabkota) {
      const f = RAW.kabupaten.features.find((x) => x.properties.nama_kabkota === opts.focusKabkota);
      if (f && kabLayersByCode[f.properties.kode_bps]) {
        const lyr = kabLayersByCode[f.properties.kode_bps];
        document.getElementById("peta").scrollIntoView({ behavior: "smooth" });
        map.fitBounds(lyr.getBounds(), { padding: [40, 40] });
        lyr.openPopup();
      }
    } else if (opts.focusLatLon) {
      document.getElementById("peta").scrollIntoView({ behavior: "smooth" });
      map.setView(opts.focusLatLon, 12);
    }
  };

  // Boot
  (async function boot() {
    await fetchDataFromAPI();
    populateYearSelect();
    renderAll();
    setTimeout(() => {
      map.invalidateSize();
      map.fitBounds(L.geoJSON(RAW.kabupaten).getBounds(), { padding: [30, 30] });
    }, 150);
  })();
})();
