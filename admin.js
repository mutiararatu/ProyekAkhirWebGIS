(function () {
  const RAW = window.LAMPUNG_DATA;
  const KAB_LIST = RAW.kabupaten.features
    .map((f) => f.properties.nama_kabkota)
    .sort((a, b) => a.localeCompare(b));

  let currentUser = null;
  let editingIndId = null;

  const btnLogin = document.getElementById("btnLoginAdmin");
  const btnLogout = document.getElementById("btnLogout");
  const adminBadge = document.getElementById("adminBadge");
  const btnOpenEditor = document.getElementById("btnOpenEditor");

  const loginModal = document.getElementById("loginModal");
  const adminModal = document.getElementById("adminModal");
  const toastEl = document.getElementById("toastNotice");

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    setTimeout(() => toastEl.classList.remove("show"), 2600);
  }

  function syncAuthUI() {
    const isAdmin = currentUser && currentUser.role === "admin";
    btnLogin.classList.toggle("admin-hidden", isAdmin);
    btnLogout.classList.toggle("admin-hidden", !isAdmin);
    adminBadge.classList.toggle("admin-hidden", !isAdmin);
    btnOpenEditor.classList.toggle("admin-hidden", !isAdmin);
  }

  async function checkAuth() {
    try {
      const res = await fetch("/api/me");
      const data = await res.json();
      currentUser = data.loggedIn ? data.user : null;
    } catch (e) {
      currentUser = null;
    }
    syncAuthUI();
  }

  // Login & Logout
  btnLogin.addEventListener("click", () => {
    document.getElementById("loginError").textContent = "";
    document.getElementById("loginForm").reset();
    loginModal.classList.add("open");
  });
  document.getElementById("btnCloseLogin").addEventListener("click", () => loginModal.classList.remove("open"));

  document.getElementById("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const username = document.getElementById("loginUser").value.trim();
    const password = document.getElementById("loginPass").value;
    const errEl = document.getElementById("loginError");
    errEl.textContent = "";
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        errEl.textContent = data.error || "Login gagal.";
        return;
      }
      currentUser = data.user;
      syncAuthUI();
      loginModal.classList.remove("open");
      showToast("Login admin berhasil");
    } catch (err) {
      errEl.textContent = "Gagal terhubung ke server.";
    }
  });

  btnLogout.addEventListener("click", async () => {
    await fetch("/api/logout", { method: "POST" });
    currentUser = null;
    syncAuthUI();
    adminModal.classList.remove("open");
    showToast("Berhasil logout");
  });

  // Populate Kab/Kota dropdowns
  function populateKabSelect(id) {
    const sel = document.getElementById(id);
    sel.innerHTML = KAB_LIST.map((k) => `<option value="${k}">${k}</option>`).join("");
  }
  populateKabSelect("admProdKab");
  populateKabSelect("admIndKab");

  // Admin Modal Tabs
  document.querySelectorAll(".admin-tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".admin-tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".admin-tab-pane").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(`adm-pane-${btn.dataset.pane}`).classList.add("active");
      if (btn.dataset.pane === "audit") loadAuditLog();
      if (btn.dataset.pane === "industri") renderAdminIndustryList();
      if (btn.dataset.pane === "produksi") renderAdminProdList();
    });
  });

  btnOpenEditor.addEventListener("click", () => {
    if (!currentUser || currentUser.role !== "admin") return;
    document.getElementById("admProdError").textContent = "";
    document.getElementById("admIndError").textContent = "";
    const curYr = document.getElementById("yearSelect").value || "2025";
    document.getElementById("admProdTahun").value = curYr;
    renderAdminProdList();
    renderAdminIndustryList();
    adminModal.classList.add("open");
  });
  document.getElementById("btnCloseAdminModal").addEventListener("click", () => adminModal.classList.remove("open"));

  // Tab A: List + Save/Edit/Delete Produksi Jagung
  async function renderAdminProdList() {
    const res = await fetch("/api/produksi");
    const list = await res.json();
    const tbody = document.querySelector("#admProdTable tbody");
    tbody.innerHTML = list
      .map(
        (r) => `
      <tr>
        <td><strong>${r.tahun}</strong></td>
        <td>${r.kabkota}</td>
        <td>${Number(r.jumlah_produksi).toLocaleString("id-ID")}</td>
        <td>${r.sumber_data || "-"}</td>
        <td style="white-space:nowrap;">
          <button type="button" class="btn-edit-sm" data-id="${r.id}">Edit</button>
          <button type="button" class="btn-danger-sm" data-id="${r.id}">Hapus</button>
        </td>
      </tr>`
      )
      .join("");

    tbody.querySelectorAll(".btn-edit-sm").forEach((b) => {
      b.addEventListener("click", () => {
        const item = list.find((x) => x.id === Number(b.dataset.id));
        if (!item) return;
        document.getElementById("admProdKab").value = item.kabkota;
        document.getElementById("admProdTahun").value = item.tahun;
        document.getElementById("admProdJumlah").value = item.jumlah_produksi;
        document.getElementById("admProdSatuan").value = item.satuan || "ton";
        document.getElementById("admProdSumber").value = item.sumber_data || "";
      });
    });

    tbody.querySelectorAll(".btn-danger-sm").forEach((b) => {
      b.addEventListener("click", async () => {
        if (!confirm("Hapus data produksi ini?")) return;
        const delRes = await fetch(`/api/produksi/${b.dataset.id}`, { method: "DELETE" });
        if (delRes.ok) {
          await renderAdminProdList();
          await window.refreshWebGISData();
          showToast("Data produksi dihapus");
        }
      });
    });
  }

  document.getElementById("admProdForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("admProdError");
    errEl.textContent = "";
    const payload = {
      kabkota: document.getElementById("admProdKab").value,
      tahun: Number(document.getElementById("admProdTahun").value),
      jumlah_produksi: Number(document.getElementById("admProdJumlah").value),
      satuan: document.getElementById("admProdSatuan").value.trim() || "ton",
      sumber_data: document.getElementById("admProdSumber").value.trim() || "Input Admin",
    };

    const res = await fetch("/api/produksi", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      errEl.textContent = data.error || "Gagal menyimpan produksi.";
      return;
    }
    await renderAdminProdList();
    adminModal.classList.remove("open");
    await window.refreshWebGISData({
      targetYear: payload.tahun,
      focusKabkota: payload.kabkota,
    });
    showToast("Data tersimpan");
  });

  // Tab B: Industri List + Create/Edit/Delete
  async function renderAdminIndustryList() {
    const res = await fetch("/api/industri");
    const list = await res.json();
    const tbody = document.querySelector("#admIndTable tbody");
    tbody.innerHTML = list
      .map(
        (ind) => `
      <tr>
        <td><strong>${ind.id}</strong></td>
        <td>${ind.nama_industri}</td>
        <td>${ind.kabupaten}</td>
        <td>${ind.jenis}</td>
        <td>${ind.status_koordinat}</td>
        <td style="white-space:nowrap;">
          <button type="button" class="btn-edit-sm" data-id="${ind.id}">Edit</button>
          <button type="button" class="btn-danger-sm" data-id="${ind.id}">Hapus</button>
        </td>
      </tr>`
      )
      .join("");

    tbody.querySelectorAll(".btn-edit-sm").forEach((b) => {
      b.addEventListener("click", () => {
        const item = list.find((x) => x.id === Number(b.dataset.id));
        if (!item) return;
        editingIndId = item.id;
        document.getElementById("admIndNama").value = item.nama_industri;
        document.getElementById("admIndKab").value = item.kabupaten;
        document.getElementById("admIndKec").value = item.kecamatan || "";
        document.getElementById("admIndDesa").value = item.desa || "";
        document.getElementById("admIndAlamat").value = item.alamat || "";
        document.getElementById("admIndJenis").value = item.jenis;
        document.getElementById("admIndStatus").value = item.status_koordinat;
        document.getElementById("admIndLat").value = item.latitude ?? "";
        document.getElementById("admIndLon").value = item.longitude ?? "";
        document.getElementById("admIndSumber").value = item.sumber_koordinat || "";
        document.getElementById("btnIndSubmit").textContent = "Perbarui Industri";
        document.getElementById("btnIndCancelEdit").classList.remove("admin-hidden");
      });
    });

    tbody.querySelectorAll(".btn-danger-sm").forEach((b) => {
      b.addEventListener("click", async () => {
        if (!confirm("Hapus data industri ini?")) return;
        const delRes = await fetch(`/api/industri/${b.dataset.id}`, { method: "DELETE" });
        if (delRes.ok) {
          await renderAdminIndustryList();
          await window.refreshWebGISData();
          showToast("Data tersimpan");
        }
      });
    });
  }

  function resetIndForm() {
    editingIndId = null;
    document.getElementById("admIndForm").reset();
    document.getElementById("btnIndSubmit").textContent = "Tambah Industri";
    document.getElementById("btnIndCancelEdit").classList.add("admin-hidden");
    document.getElementById("admIndError").textContent = "";
  }
  document.getElementById("btnIndCancelEdit").addEventListener("click", resetIndForm);

  document.getElementById("admIndForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("admIndError");
    errEl.textContent = "";
    const latVal = document.getElementById("admIndLat").value.trim();
    const lonVal = document.getElementById("admIndLon").value.trim();
    const payload = {
      nama_industri: document.getElementById("admIndNama").value.trim(),
      kabupaten: document.getElementById("admIndKab").value,
      kecamatan: document.getElementById("admIndKec").value.trim(),
      desa: document.getElementById("admIndDesa").value.trim(),
      alamat: document.getElementById("admIndAlamat").value.trim(),
      jenis: document.getElementById("admIndJenis").value,
      status_koordinat: document.getElementById("admIndStatus").value,
      latitude: latVal === "" ? null : Number(latVal),
      longitude: lonVal === "" ? null : Number(lonVal),
      sumber_koordinat: document.getElementById("admIndSumber").value.trim() || "Input Admin",
    };

    const url = editingIndId ? `/api/industri/${editingIndId}` : "/api/industri";
    const method = editingIndId ? "PUT" : "POST";
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      errEl.textContent = data.error || "Gagal menyimpan industri.";
      return;
    }
    const focusCoords =
      payload.status_koordinat !== "Belum terverifikasi" && payload.latitude && payload.longitude
        ? [payload.latitude, payload.longitude]
        : null;
    resetIndForm();
    adminModal.classList.remove("open");
    await window.refreshWebGISData({ focusLatLon: focusCoords });
    showToast("Data tersimpan");
  });

  // Tab C: Audit Log & Reset
  async function loadAuditLog() {
    const res = await fetch("/api/audit-log");
    if (!res.ok) return;
    const rows = await res.json();
    const tbody = document.querySelector("#admAuditTable tbody");
    tbody.innerHTML = rows
      .map(
        (r) => `
      <tr>
        <td class="mono">${new Date(r.waktu).toLocaleString("id-ID")}</td>
        <td><strong>${r.username}</strong></td>
        <td>${r.aksi}</td>
        <td>${r.ringkasan}</td>
      </tr>`
      )
      .join("");
  }

  document.getElementById("btnAdminReset").addEventListener("click", async () => {
    if (!confirm("Kembalikan seluruh data ke kondisi awal seed?")) return;
    const res = await fetch("/api/reset", { method: "POST" });
    if (res.ok) {
      adminModal.classList.remove("open");
      await window.refreshWebGISData({ targetYear: 2025 });
      showToast("Data berhasil di-reset ke data awal");
    }
  });

  checkAuth();
})();
