/* ==========================================================================
   ScanMuh5 - SMK Muhammadiyah 5 Karanganyar
   Offline-First PWA v1.6
   - Kartu Pelajar PDF ukuran KTP (QR 50% kanan, teks hitam, tanpa NISN bawah foto)
   - Laporan WA Mingguan (Senin-Jumat, tombol otomatis muncul hari Jumat)
   - Rekap PDF Bulanan seluruh siswa dengan keterangan merah tebal
   ========================================================================== */

const APP_VERSION = "v1.6";
const AUTO_SEED_DUMMY_ON_GITHUB = true; // Ubah ke false jika sudah produksi penuh

const DB_NAME = "ScanMuh5_DB";
const DB_VERSION = 1;
let db = null;
let html5QrScanner = null;
let isCameraRunning = false;
let lastScannedCode = "";
let lastScannedTime = 0;

// ==================== 1. INISIALISASI INDEXEDDB ====================
function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (e) => {
      const database = e.target.result;
      if (!database.objectStoreNames.contains("students")) {
        database.createObjectStore("students", { keyPath: "nisn" });
      }
      if (!database.objectStoreNames.contains("activities")) {
        database.createObjectStore("activities", { keyPath: "id" });
      }
      if (!database.objectStoreNames.contains("logs")) {
        const logStore = database.createObjectStore("logs", {
          keyPath: "id",
          autoIncrement: true,
        });
        logStore.createIndex("nisn", "nisn", { unique: false });
        logStore.createIndex("tanggal", "tanggal", { unique: false });
      }
    };

    request.onsuccess = (e) => {
      db = e.target.result;
      resolve(db);
    };
    request.onerror = (e) => reject(e.target.error);
  });
}

function dbGetAll(storeName) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function dbGet(storeName, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

function dbPut(storeName, data) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const req = tx.objectStore(storeName).put(data);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function dbDelete(storeName, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const req = tx.objectStore(storeName).delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function seedDefaultActivities() {
  const existing = await dbGetAll("activities");
  if (existing.length === 0) {
    const defaults = [
      { id: "act_kedatangan", nama: "Kedatangan", mulai: "06:30", selesai: "07:15" },
      { id: "act_duha", nama: "Sholat Duha", mulai: "09:15", selesai: "09:45" },
      { id: "act_pulang", nama: "Pulang", mulai: "15:00", selesai: "16:30" },
    ];
    for (const act of defaults) {
      await dbPut("activities", act);
    }
  }
}

// ==================== 1B. DATA DUMMY UJICOBA ====================
function createDummyPhotoDataURL(initials, bgHex) {
  const canvas = document.createElement("canvas");
  canvas.width = 300;
  canvas.height = 400;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 300, 400);

  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(150, 395, 115, Math.PI, 0);
  ctx.fill();

  ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
  ctx.beginPath();
  ctx.arc(150, 165, 76, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 72px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(initials, 150, 170);

  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.fillRect(0, 362, 300, 38);
  ctx.fillStyle = "#fde68a";
  ctx.font = "bold 18px sans-serif";
  ctx.fillText("FOTO DUMMY", 150, 383);

  return canvas.toDataURL("image/jpeg", 0.85);
}

async function seedDummyDataIfNeeded() {
  const isGithubPages = window.location.hostname.endsWith("github.io");
  const existingStudents = await dbGetAll("students");

  const shouldSeed =
    (AUTO_SEED_DUMMY_ON_GITHUB && isGithubPages) || existingStudents.length === 0;

  if (!shouldSeed) return;

  const dummyStudents = [
    {
      nisn: "0081000001",
      nama: "Ahmad Fauzi Pratama",
      ttl: "Karanganyar, 12 Mei 2009",
      alamat: "Jl. Lawu No. 14, Karanganyar",
      no_wa_ortu: "081234567801",
      foto: createDummyPhotoDataURL("AF", "#b91c1c"),
      is_dummy: true,
    },
    {
      nisn: "0081000002",
      nama: "Siti Nurhaliza",
      ttl: "Surakarta, 24 Agustus 2009",
      alamat: "Tasikmadu, Karanganyar",
      no_wa_ortu: "081234567802",
      foto: createDummyPhotoDataURL("SN", "#1d4ed8"),
      is_dummy: true,
    },
    {
      nisn: "0081000003",
      nama: "Bagus Setiawan",
      ttl: "Karanganyar, 03 Januari 2009",
      alamat: "Jaten, Karanganyar",
      no_wa_ortu: "081234567803",
      foto: createDummyPhotoDataURL("BS", "#b91c1c"),
      is_dummy: true,
    },
    {
      nisn: "0081000004",
      nama: "Dewi Lestari",
      ttl: "Sragen, 19 November 2009",
      alamat: "Kebakkramat, Karanganyar",
      no_wa_ortu: "081234567804",
      foto: createDummyPhotoDataURL("DL", "#1d4ed8"),
      is_dummy: true,
    },
    {
      nisn: "0081000005",
      nama: "Rizky Ramadhan",
      ttl: "Karanganyar, 07 Juli 2009",
      alamat: "Colomadu, Karanganyar",
      no_wa_ortu: "081234567805",
      foto: createDummyPhotoDataURL("RR", "#0f766e"),
      is_dummy: true,
    },
  ];

  for (const s of dummyStudents) {
    await dbPut("students", s);
  }

  // Contoh log dummy agar status merah tebal (Tidak datang / Tidak melaksanakan / Pulang lebih awal) langsung terlihat saat uji coba
  const today = getTodayISO();
  const existingLogs = await dbGetAll("logs");
  const sampleLogs = [
    // Ahmad Fauzi: lengkap 3 kegiatan
    {
      nisn: "0081000001",
      nama_siswa: "Ahmad Fauzi Pratama",
      activity_id: "act_kedatangan",
      activity_nama: "Kedatangan",
      tanggal: today,
      waktu: "06:48:12",
      status: "Hadir",
    },
    {
      nisn: "0081000001",
      nama_siswa: "Ahmad Fauzi Pratama",
      activity_id: "act_duha",
      activity_nama: "Sholat Duha",
      tanggal: today,
      waktu: "09:20:05",
      status: "Hadir",
    },
    {
      nisn: "0081000001",
      nama_siswa: "Ahmad Fauzi Pratama",
      activity_id: "act_pulang",
      activity_nama: "Pulang",
      tanggal: today,
      waktu: "15:12:30",
      status: "Hadir",
    },
    // Siti Nurhaliza: datang & pulang, tidak sholat duha -> "Tidak melaksanakan"
    {
      nisn: "0081000002",
      nama_siswa: "Siti Nurhaliza",
      activity_id: "act_kedatangan",
      activity_nama: "Kedatangan",
      tanggal: today,
      waktu: "06:55:40",
      status: "Hadir",
    },
    {
      nisn: "0081000002",
      nama_siswa: "Siti Nurhaliza",
      activity_id: "act_pulang",
      activity_nama: "Pulang",
      tanggal: today,
      waktu: "15:08:11",
      status: "Hadir",
    },
    // Dewi Lestari: datang & duha, belum/tidak scan pulang -> "Pulang lebih awal"
    {
      nisn: "0081000004",
      nama_siswa: "Dewi Lestari",
      activity_id: "act_kedatangan",
      activity_nama: "Kedatangan",
      tanggal: today,
      waktu: "06:50:15",
      status: "Hadir",
    },
    {
      nisn: "0081000004",
      nama_siswa: "Dewi Lestari",
      activity_id: "act_duha",
      activity_nama: "Sholat Duha",
      tanggal: today,
      waktu: "09:25:00",
      status: "Hadir",
    },
    // Bagus Setiawan & Rizky Ramadhan: belum scan -> "Tidak datang"
  ];

  for (const log of sampleLogs) {
    const exists = existingLogs.some(
      (l) =>
        l.nisn === log.nisn &&
        l.activity_id === log.activity_id &&
        l.tanggal === log.tanggal
    );
    if (!exists) {
      await dbPut("logs", log);
    }
  }
}

// ==================== 1C. TOMBOL REFRESH & CLEAR CACHE ====================
async function forceRefreshAndUpdate() {
  if (!navigator.onLine) {
    alert(
      "HP sedang offline. Hubungkan ke internet terlebih dahulu agar pembaruan versi bisa diunduh setelah cache dibersihkan."
    );
    return;
  }

  const ok = confirm(
    "Bersihkan cache dan cek pembaruan versi terbaru dari GitHub?\n\nData siswa, foto, dan riwayat scan Anda tetap aman."
  );
  if (!ok) return;

  const headerBtn = document.getElementById("btn-force-refresh");
  if (headerBtn) headerBtn.textContent = "Memuat...";

  try {
    if ("caches" in window) {
      const cacheNames = await caches.keys();
      await Promise.all(cacheNames.map((name) => caches.delete(name)));
    }
    if ("serviceWorker" in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((reg) => reg.unregister()));
    }
  } catch (err) {
    console.warn("Gagal membersihkan sebagian cache:", err);
  }

  const cleanPath = window.location.origin + window.location.pathname;
  window.location.replace(`${cleanPath}?update=${Date.now()}`);
}

// ==================== 2. UTILITAS TANGGAL, STATUS & AUDIO ====================
const HARI_ID = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const BULAN_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"
];

function dateToISO(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getTodayISO() {
  return dateToISO(new Date());
}

function getNowTime() {
  return new Date().toTimeString().slice(0, 8);
}

function formatDateID(isoDate) {
  if (!isoDate) return "-";
  const [y, m, d] = isoDate.split("-");
  return `${d}/${m}/${y}`;
}

function formatDayDateID(isoDate) {
  if (!isoDate) return "-";
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return `${HARI_ID[dt.getDay()]}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
}

function getWeekMondayToFriday(refIsoDate) {
  const [y, m, d] = (refIsoDate || getTodayISO()).split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const day = dt.getDay(); // 0 = Minggu, 1 = Senin, ..., 5 = Jumat, 6 = Sabtu
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(dt);
  monday.setDate(dt.getDate() + diffToMonday);

  const days = [];
  for (let i = 0; i < 5; i++) {
    const cur = new Date(monday);
    cur.setDate(monday.getDate() + i);
    days.push(dateToISO(cur));
  }
  return days; // [Senin, Selasa, Rabu, Kamis, Jumat]
}

/**
 * Evaluasi status kegiatan per siswa per tanggal:
 * - Kedatangan tidak scan -> "Tidak datang" (merah tebal)
 * - Pulang tidak scan / scan lebih awal dari jam mulai -> "Pulang lebih awal" (merah tebal)
 * - Kegiatan lain tidak scan -> "Tidak melaksanakan" (merah tebal)
 * - Jika dilaksanakan tepat waktu -> jam pelaksanaan (HH:MM)
 */
function evaluateActivityStatus(activity, log) {
  const lowerName = (activity.nama || "").toLowerCase();
  const isKedatangan =
    activity.id === "act_kedatangan" || lowerName.includes("datang");
  const isPulang =
    activity.id === "act_pulang" || lowerName.includes("pulang");

  if (log) {
    const jamPendek = (log.waktu || "").slice(0, 5);
    // Jika kegiatan Pulang punya jam mulai & siswa scan sebelum jam mulai -> Pulang lebih awal
    if (isPulang && activity.mulai && jamPendek && jamPendek < activity.mulai) {
      return {
        text: `Pulang lebih awal (${jamPendek})`,
        isAlert: true,
      };
    }
    return {
      text: jamPendek || "Hadir",
      isAlert: false,
    };
  }

  if (isKedatangan) {
    return { text: "Tidak datang", isAlert: true };
  }
  if (isPulang) {
    return { text: "Pulang lebih awal", isAlert: true };
  }
  return { text: "Tidak melaksanakan", isAlert: true };
}

function playBeep(type = "success") {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === "success") {
      osc.frequency.value = 880;
      gain.gain.value = 0.2;
      osc.start();
      osc.stop(ctx.currentTime + 0.14);
    } else if (type === "duplicate") {
      osc.frequency.value = 520;
      gain.gain.value = 0.2;
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    } else {
      osc.frequency.value = 240;
      gain.gain.value = 0.25;
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    }
  } catch (_) {}
}

function compressImageBlob(blob, maxW = 300, maxH = 400, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement("canvas");
      canvas.width = maxW;
      canvas.height = maxH;
      const ctx = canvas.getContext("2d");

      const srcRatio = img.width / img.height;
      const dstRatio = maxW / maxH;
      let sx = 0, sy = 0, sw = img.width, sh = img.height;
      if (srcRatio > dstRatio) {
        sw = img.height * dstRatio;
        sx = (img.width - sw) / 2;
      } else {
        sh = img.width / dstRatio;
        sy = (img.height - sh) / 2;
      }

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, maxW, maxH);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, maxW, maxH);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Gagal memproses gambar"));
    };
    img.src = url;
  });
}

function generateQRDataURL(text, size = 256) {
  return new Promise((resolve) => {
    const holder = document.createElement("div");
    holder.style.position = "fixed";
    holder.style.left = "-9999px";
    document.body.appendChild(holder);

    new QRCode(holder, {
      text: String(text),
      width: size,
      height: size,
      colorDark: "#000000",
      colorLight: "#ffffff",
      correctLevel: QRCode.CorrectLevel.M,
    });

    setTimeout(() => {
      const canvas = holder.querySelector("canvas");
      const img = holder.querySelector("img");
      let dataUrl = "";
      if (canvas) {
        dataUrl = canvas.toDataURL("image/png");
      } else if (img && img.src) {
        dataUrl = img.src;
      }
      document.body.removeChild(holder);
      resolve(dataUrl);
    }, 30);
  });
}

// ==================== 3. NAVIGASI TAB SPA ====================
function initNavigation() {
  const navButtons = document.querySelectorAll(".nav-item");
  const sections = document.querySelectorAll(".tab-section");

  navButtons.forEach((btn) => {
    btn.addEventListener("click", async () => {
      const target = btn.dataset.tab;

      if (target !== "scan" && isCameraRunning) {
        await stopScanner();
      }

      navButtons.forEach((b) => b.classList.remove("active"));
      sections.forEach((s) => s.classList.remove("active"));

      btn.classList.add("active");
      document.getElementById(`tab-${target}`).classList.add("active");

      if (target === "scan") await refreshScanTab();
      if (target === "siswa") await renderSiswaList();
      if (target === "kegiatan") await renderKegiatanList();
      if (target === "kartu") await renderKartuTab();
      if (target === "laporan") await initLaporanTab();
    });
  });

  const badge = document.getElementById("offline-badge");
  const updateNetStatus = () => {
    if (navigator.onLine) {
      badge.textContent = "Online";
      badge.className = "status-pill online";
    } else {
      badge.textContent = "Offline";
      badge.className = "status-pill offline";
    }
  };
  window.addEventListener("online", updateNetStatus);
  window.addEventListener("offline", updateNetStatus);
  updateNetStatus();
}

// ==================== 4. FITUR SCAN BARCODE & KEGIATAN ====================
async function refreshScanTab() {
  const activities = await dbGetAll("activities");
  const select = document.getElementById("scan-activity-select");
  const currentVal = select.value;

  select.innerHTML = activities
    .map((a) => `<option value="${a.id}">${a.nama}</option>`)
    .join("");

  if (currentVal && activities.some((a) => a.id === currentVal)) {
    select.value = currentVal;
  }
  updateActivityInfo();
  await renderTodayScans();
}

async function updateActivityInfo() {
  const id = document.getElementById("scan-activity-select").value;
  const act = await dbGet("activities", id);
  const infoEl = document.getElementById("scan-activity-info");
  if (act && (act.mulai || act.selesai)) {
    infoEl.textContent = `Jadwal: ${act.mulai || "--:--"} s.d. ${act.selesai || "--:--"}`;
  } else {
    infoEl.textContent = "Jadwal fleksibel (tanpa batas jam)";
  }
}

async function startScanner() {
  const btn = document.getElementById("btn-toggle-camera");
  if (!html5QrScanner) {
    html5QrScanner = new Html5Qrcode("qr-reader");
  }

  try {
    await html5QrScanner.start(
      { facingMode: "environment" },
      { fps: 12, qrbox: { width: 230, height: 230 } },
      async (decodedText) => {
        const now = Date.now();
        if (decodedText === lastScannedCode && now - lastScannedTime < 2500) {
          return;
        }
        lastScannedCode = decodedText;
        lastScannedTime = now;
        await processScanNISN(decodedText.trim());
      },
      () => {}
    );
    isCameraRunning = true;
    btn.textContent = "Matikan Kamera";
    btn.classList.replace("btn-primary", "btn-danger");
  } catch (err) {
    alert("Kamera tidak dapat diakses. Pastikan izin kamera diaktifkan.\nDetail: " + err);
  }
}

async function stopScanner() {
  const btn = document.getElementById("btn-toggle-camera");
  if (html5QrScanner && isCameraRunning) {
    try {
      await html5QrScanner.stop();
    } catch (_) {}
  }
  isCameraRunning = false;
  btn.textContent = "Aktifkan Kamera Scan";
  btn.classList.replace("btn-danger", "btn-primary");
}

async function processScanNISN(nisn) {
  const feedbackEl = document.getElementById("scan-feedback");
  const activityId = document.getElementById("scan-activity-select").value;
  const activity = await dbGet("activities", activityId);

  if (!activity) {
    alert("Pilih kegiatan terlebih dahulu!");
    return;
  }

  const student = await dbGet("students", nisn);
  if (!student) {
    playBeep("error");
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    feedbackEl.className = "scan-feedback error";
    feedbackEl.innerHTML = `
      <div>
        <div>❌ NISN Tidak Terdaftar: <strong>${nisn}</strong></div>
        <small>Pastikan kartu milik siswa SMK Muhammadiyah 5 Karanganyar.</small>
      </div>
    `;
    return;
  }

  const today = getTodayISO();
  const allLogs = await dbGetAll("logs");
  const alreadyScanned = allLogs.find(
    (l) => l.nisn === nisn && l.activity_id === activityId && l.tanggal === today
  );

  if (alreadyScanned) {
    playBeep("duplicate");
    if (navigator.vibrate) navigator.vibrate(150);
    feedbackEl.className = "scan-feedback duplicate";
    feedbackEl.innerHTML = `
      ${student.foto ? `<img src="${student.foto}" alt="Foto" />` : ""}
      <div>
        <div>⚠️ SUDAH TERCATAT (${activity.nama})</div>
        <div><strong>${student.nama}</strong></div>
        <small>NISN: ${student.nisn} • Sudah scan pukul ${alreadyScanned.waktu}</small>
      </div>
    `;
    return;
  }

  const waktu = getNowTime();
  await dbPut("logs", {
    nisn: student.nisn,
    nama_siswa: student.nama,
    activity_id: activity.id,
    activity_nama: activity.nama,
    tanggal: today,
    waktu: waktu,
    status: "Hadir",
  });

  playBeep("success");
  if (navigator.vibrate) navigator.vibrate(80);

  feedbackEl.className = "scan-feedback success";
  feedbackEl.innerHTML = `
    ${student.foto ? `<img src="${student.foto}" alt="Foto" />` : ""}
    <div>
      <div>✅ BERHASIL - ${activity.nama.toUpperCase()}</div>
      <div><strong>${student.nama}</strong></div>
      <small>NISN: ${student.nisn} • Pukul ${waktu}</small>
    </div>
  `;

  await renderTodayScans();
}

async function renderTodayScans() {
  const today = getTodayISO();
  const logs = await dbGetAll("logs");
  const todayLogs = logs.filter((l) => l.tanggal === today).reverse();

  document.getElementById("today-scan-count").textContent = `Hari ini: ${todayLogs.length}`;
  const container = document.getElementById("recent-scans-list");

  if (todayLogs.length === 0) {
    container.innerHTML = `<p class="empty-state">Belum ada aktivitas scan hari ini.</p>`;
    return;
  }

  container.innerHTML = todayLogs
    .slice(0, 15)
    .map(
      (item) => `
      <div class="item-card">
        <div class="student-meta">
          <h4>${item.nama_siswa}</h4>
          <p><strong>${item.activity_nama}</strong> • Pukul ${item.waktu}</p>
        </div>
        <span class="badge-info">${item.nisn}</span>
      </div>
    `
    )
    .join("");
}

// ==================== 5. MANAJEMEN DATA SISWA, EXCEL & ZIP ====================
async function renderSiswaList() {
  const students = await dbGetAll("students");
  students.sort((a, b) => a.nama.localeCompare(b.nama));

  document.getElementById("total-siswa-badge").textContent = `${students.length} Siswa`;

  const query = document.getElementById("search-siswa").value.toLowerCase().trim();
  const filtered = students.filter(
    (s) =>
      s.nama.toLowerCase().includes(query) || String(s.nisn).toLowerCase().includes(query)
  );

  const listEl = document.getElementById("siswa-list");
  if (filtered.length === 0) {
    listEl.innerHTML = `<p class="empty-state">Tidak ada data siswa yang cocok.</p>`;
    return;
  }

  listEl.innerHTML = filtered
    .map(
      (s) => `
      <div class="item-card">
        <div class="student-row">
          ${
            s.foto
              ? `<img src="${s.foto}" class="student-avatar" alt="${s.nama}" />`
              : `<div class="student-avatar">NO FOTO</div>`
          }
          <div class="student-meta">
            <h4>${s.nama} ${s.is_dummy ? `<span class="badge-dummy">DUMMY</span>` : ""}</h4>
            <p>NISN: <strong>${s.nisn}</strong></p>
            <p>${s.ttl}</p>
          </div>
        </div>
        <div class="item-actions">
          <button class="btn btn-outline btn-sm" onclick="editSiswa('${s.nisn}')">Edit</button>
          <button class="btn btn-danger btn-sm" onclick="hapusSiswa('${s.nisn}')">Hapus</button>
        </div>
      </div>
    `
    )
    .join("");
}

function downloadExcelTemplate() {
  const sampleData = [
    {
      NISN: "0081234567",
      Nama: "Ahmad Fauzi",
      TTL: "Karanganyar, 12 Mei 2008",
      Alamat: "Jl. Lawu No. 45, Karanganyar",
      No_WA_Ortu: "081234567890",
    },
    {
      NISN: "0087654321",
      Nama: "Siti Rahmawati",
      TTL: "Surakarta, 20 September 2008",
      Alamat: "Tasikmadu, Karanganyar",
      No_WA_Ortu: "085612345678",
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sampleData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Data_Siswa");
  XLSX.writeFile(wb, "Template_Data_Siswa_ScanMuh5.xlsx");
}

async function handleImportExcel(file) {
  if (!file) return;
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array" });
  const sheetName = wb.SheetNames[0];
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: "" });

  if (rows.length === 0) {
    alert("File Excel kosong!");
    return;
  }

  let imported = 0;
  for (const row of rows) {
    const nisn = String(row.NISN || row.nisn || "").trim();
    const nama = String(row.Nama || row.NAMA || row.nama || "").trim();
    if (!nisn || !nama) continue;

    const existing = await dbGet("students", nisn);
    await dbPut("students", {
      nisn,
      nama,
      ttl: String(row.TTL || row.ttl || existing?.ttl || "-").trim(),
      alamat: String(row.Alamat || row.ALAMAT || row.alamat || existing?.alamat || "-").trim(),
      no_wa_ortu: String(
        row.No_WA_Ortu || row.WA || row.no_wa_ortu || existing?.no_wa_ortu || ""
      ).trim(),
      foto: existing?.foto || "",
      is_dummy: false,
    });
    imported++;
  }

  alert(`Berhasil mengimpor ${imported} data siswa.`);
  await renderSiswaList();
}

async function handleImportZipPhotos(file) {
  if (!file) return;
  const progressBox = document.getElementById("import-progress-box");
  const progressText = document.getElementById("import-progress-text");
  const progressBar = document.getElementById("import-progress-bar");

  progressBox.classList.remove("hidden");
  progressText.textContent = "Membaca arsip ZIP...";
  progressBar.style.width = "5%";

  try {
    const zip = await JSZip.loadAsync(file);
    const entries = Object.values(zip.files).filter(
      (entry) =>
        !entry.dir &&
        !entry.name.includes("__MACOSX") &&
        /\.(jpe?g|png|webp)$/i.test(entry.name)
    );

    if (entries.length === 0) {
      alert("Tidak ditemukan file gambar (.jpg/.png) di dalam ZIP.");
      progressBox.classList.add("hidden");
      return;
    }

    let matched = 0;
    let unmatched = 0;

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const baseName = entry.name
        .replace(/^.*[\\/]/, "")
        .replace(/\.[^/.]+$/, "")
        .trim();

      const student = await dbGet("students", baseName);
      if (student) {
        const blob = await entry.async("blob");
        const compressedBase64 = await compressImageBlob(blob, 300, 400, 0.8);
        student.foto = compressedBase64;
        await dbPut("students", student);
        matched++;
      } else {
        unmatched++;
      }

      const pct = Math.round(((i + 1) / entries.length) * 100);
      progressBar.style.width = `${pct}%`;
      progressText.textContent = `Memproses foto ${i + 1}/${entries.length} (Cocok: ${matched})...`;
    }

    alert(
      `Proses ZIP selesai!\n• Foto cocok dengan NISN: ${matched}\n• Nama file tidak cocok NISN: ${unmatched}`
    );
    await renderSiswaList();
  } catch (err) {
    alert("Gagal membaca file ZIP: " + err.message);
  } finally {
    progressBox.classList.add("hidden");
  }
}

window.editSiswa = async function (nisn) {
  const s = await dbGet("students", nisn);
  if (!s) return;

  document.getElementById("modal-siswa-title").textContent = "Edit Data Siswa";
  document.getElementById("siswa-edit-mode").value = "edit";
  document.getElementById("input-nisn").value = s.nisn;
  document.getElementById("input-nisn").readOnly = true;
  document.getElementById("input-nama").value = s.nama;
  document.getElementById("input-wa").value = s.no_wa_ortu || "";
  document.getElementById("input-ttl").value = s.ttl || "";
  document.getElementById("input-alamat").value = s.alamat || "";

  const prev = document.getElementById("preview-foto-single");
  if (s.foto) {
    prev.src = s.foto;
    prev.classList.remove("hidden");
  } else {
    prev.classList.add("hidden");
  }

  document.getElementById("modal-siswa").classList.remove("hidden");
};

window.hapusSiswa = async function (nisn) {
  if (!confirm(`Hapus siswa dengan NISN ${nisn}?`)) return;
  await dbDelete("students", nisn);
  await renderSiswaList();
};

// ==================== 6. KELOLA KEGIATAN BARCODE ====================
async function renderKegiatanList() {
  const activities = await dbGetAll("activities");
  const container = document.getElementById("kegiatan-list");

  container.innerHTML = activities
    .map(
      (a) => `
      <div class="item-card">
        <div class="student-meta">
          <h4>${a.nama}</h4>
          <p>Jadwal: ${a.mulai || "--:--"} s.d. ${a.selesai || "--:--"}</p>
        </div>
        <div class="btn-row">
          <button class="btn btn-outline btn-sm" onclick="editKegiatan('${a.id}')">Edit</button>
          <button class="btn btn-danger btn-sm" onclick="hapusKegiatan('${a.id}')">Hapus</button>
        </div>
      </div>
    `
    )
    .join("");
}

window.editKegiatan = async function (id) {
  const act = await dbGet("activities", id);
  if (!act) return;
  document.getElementById("form-kegiatan-title").textContent = "Edit Kegiatan";
  document.getElementById("kegiatan-id").value = act.id;
  document.getElementById("kegiatan-nama").value = act.nama;
  document.getElementById("kegiatan-mulai").value = act.mulai || "";
  document.getElementById("kegiatan-selesai").value = act.selesai || "";
  document.getElementById("btn-reset-kegiatan").classList.remove("hidden");
};

window.hapusKegiatan = async function (id) {
  if (!confirm("Hapus kegiatan ini? Riwayat scan lama tetap tersimpan.")) return;
  await dbDelete("activities", id);
  await renderKegiatanList();
};

// ==================== 7. CETAK KARTU PELAJAR PDF (UKURAN KTP - v1.5) ====================
async function renderKartuTab() {
  const students = await dbGetAll("students");
  students.sort((a, b) => a.nama.localeCompare(b.nama));

  const q = document.getElementById("print-search-siswa").value.toLowerCase().trim();
  const filtered = students.filter(
    (s) =>
      s.nama.toLowerCase().includes(q) || String(s.nisn).toLowerCase().includes(q)
  );

  const listEl = document.getElementById("card-preview-list");
  if (filtered.length === 0) {
    listEl.innerHTML = `<p class="empty-state">Tidak ada siswa yang dipilih.</p>`;
    return;
  }

  listEl.innerHTML = filtered
    .map(
      (s) => `
      <div class="item-card">
        <div class="student-row">
          ${
            s.foto
              ? `<img src="${s.foto}" class="student-avatar" alt="${s.nama}" />`
              : `<div class="student-avatar">NO FOTO</div>`
          }
          <div class="student-meta">
            <h4>${s.nama} ${s.is_dummy ? `<span class="badge-dummy">DUMMY</span>` : ""}</h4>
            <p>NISN: ${s.nisn}</p>
          </div>
        </div>
        <button class="btn btn-secondary btn-sm" onclick="downloadSingleCardPDF('${s.nisn}')">
          PDF 1 Kartu
        </button>
      </div>
    `
    )
    .join("");
}

async function drawStudentCardPage(doc, student, logoDataUrl) {
  const W = 85.6;
  const H = 53.98;

  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, W, H, "F");

  doc.setFillColor(6, 95, 70);
  doc.rect(0, 0, W, 9.5, "F");

  doc.setFillColor(245, 158, 11);
  doc.rect(0, 9.5, W, 0.5, "F");

  if (logoDataUrl) {
    try {
      const logoFormat = logoDataUrl.includes("image/jpeg") ? "JPEG" : "PNG";
      doc.addImage(logoDataUrl, logoFormat, 2.2, 1.0, 7.5, 7.5);
    } catch (_) {}
  } else {
    doc.setFillColor(251, 191, 36);
    doc.circle(6.0, 4.75, 3.5, "F");
    doc.setTextColor(6, 78, 59);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6);
    doc.text("M5", 6.0, 5.4, { align: "center" });
  }

  doc.setTextColor(253, 230, 138);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.5);
  doc.text("KARTU PELAJAR", 11.2, 3.8);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(7.4);
  doc.text("SMK MUHAMMADIYAH 5 KARANGANYAR", 11.2, 7.8);

  // SISI KIRI (50% Canvas Putih): Foto kecil + Biodata Hitam Pekat
  doc.setDrawColor(180, 190, 200);
  doc.setLineWidth(0.25);
  if (student.foto) {
    doc.addImage(student.foto, "JPEG", 2.4, 11.8, 12.0, 16.0);
    doc.rect(2.4, 11.8, 12.0, 16.0);
  } else {
    doc.setFillColor(241, 245, 249);
    doc.rect(2.4, 11.8, 12.0, 16.0, "FD");
    doc.setTextColor(0, 0, 0);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(5);
    doc.text("FOTO", 8.4, 20.2, { align: "center" });
  }

  doc.setTextColor(0, 0, 0);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.0);
  const namaLines = doc.splitTextToSize(student.nama.toUpperCase(), 25.8).slice(0, 3);
  doc.text(namaLines, 15.8, 14.3);

  const yNisnLabel = 14.3 + namaLines.length * 3.0 + 1.0;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.3);
  doc.text("NISN", 15.8, yNisnLabel);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.6);
  doc.text(String(student.nisn), 15.8, yNisnLabel + 2.7);

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.2);
  doc.line(2.4, 29.4, 41.6, 29.4);

  let yDetail = 32.6;
  doc.setTextColor(0, 0, 0);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.3);
  doc.text("TEMPAT, TANGGAL LAHIR", 2.4, yDetail);
  yDetail += 2.7;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.3);
  const ttlLines = doc.splitTextToSize(student.ttl || "-", 39.2).slice(0, 2);
  doc.text(ttlLines, 2.4, yDetail);
  yDetail += ttlLines.length * 2.8 + 1.4;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.3);
  doc.text("ALAMAT", 2.4, yDetail);
  yDetail += 2.7;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.3);
  const alamatLines = doc.splitTextToSize(student.alamat || "-", 39.2).slice(0, 3);
  doc.text(alamatLines, 2.4, yDetail);

  // SISI KANAN (50% Canvas Putih): QR Code Besar 41x41 mm
  const qrDataUrl = await generateQRDataURL(student.nisn, 400);
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.rect(43.2, 11.4, 41.0, 41.0, "FD");

  if (qrDataUrl) {
    doc.addImage(qrDataUrl, "PNG", 44.0, 12.2, 39.4, 39.4);
  }
}

async function generatePDFForStudents(studentList, fileName) {
  if (studentList.length === 0) {
    alert("Tidak ada data siswa untuk dicetak.");
    return;
  }

  const progressBox = document.getElementById("pdf-progress-box");
  const progressText = document.getElementById("pdf-progress-text");
  const progressBar = document.getElementById("pdf-progress-bar");

  progressBox.classList.remove("hidden");
  progressBar.style.width = "0%";

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: [85.6, 53.98],
  });

  const logoDataUrl = localStorage.getItem("scanmuh5_logo") || "";

  for (let i = 0; i < studentList.length; i++) {
    if (i > 0) {
      doc.addPage([85.6, 53.98], "landscape");
    }
    await drawStudentCardPage(doc, studentList[i], logoDataUrl);

    const pct = Math.round(((i + 1) / studentList.length) * 100);
    progressBar.style.width = `${pct}%`;
    progressText.textContent = `Membuat kartu ${i + 1} dari ${studentList.length} siswa...`;
  }

  doc.save(fileName);
  progressBox.classList.add("hidden");
}

window.downloadSingleCardPDF = async function (nisn) {
  const student = await dbGet("students", nisn);
  if (!student) return;
  await generatePDFForStudents([student], `Kartu_${student.nisn}_${student.nama}.pdf`);
};

// ==================== 8. LAPORAN MINGGUAN (WA JUMAT) & PDF BULANAN ====================
function updateWAButtonVisibility() {
  const isFriday = new Date().getDay() === 5;
  const testModeChecked = document.getElementById("toggle-wa-test-mode").checked;
  const noticeEl = document.getElementById("wa-friday-notice");
  const btnWA = document.getElementById("btn-share-wa");

  if (isFriday) {
    noticeEl.classList.add("hidden");
    btnWA.classList.remove("hidden");
  } else {
    noticeEl.classList.remove("hidden");
    if (testModeChecked) {
      btnWA.classList.remove("hidden");
    } else {
      btnWA.classList.add("hidden");
    }
  }
}

async function initLaporanTab() {
  const students = await dbGetAll("students");
  students.sort((a, b) => a.nama.localeCompare(b.nama));

  const select = document.getElementById("laporan-siswa-select");
  const prevVal = select.value;
  select.innerHTML =
    `<option value="">-- Pilih Nama Siswa --</option>` +
    students
      .map((s) => `<option value="${s.nisn}">${s.nama} (${s.nisn})</option>`)
      .join("");

  if (prevVal && students.some((s) => s.nisn === prevVal)) {
    select.value = prevVal;
  }

  const weekRefInput = document.getElementById("laporan-minggu-ref");
  if (!weekRefInput.value) {
    weekRefInput.value = getTodayISO();
  }

  const monthInput = document.getElementById("laporan-bulan-input");
  if (!monthInput.value) {
    monthInput.value = getTodayISO().slice(0, 7); // YYYY-MM
  }

  updateWAButtonVisibility();
  await renderLaporanSiswa();
}

async function buildWeeklyStudentData(nisn, refDate) {
  const weekDays = getWeekMondayToFriday(refDate);
  const activities = await dbGetAll("activities");
  const allLogs = await dbGetAll("logs");
  const today = getTodayISO();

  // Tentukan tanggal mana saja di minggu tersebut yang sudah berjalan atau memiliki aktivitas sekolah
  const activeDatesSet = new Set(allLogs.map((l) => l.tanggal));

  const dailyRecords = weekDays.map((isoDate) => {
    const isFuture = isoDate > today;
    const hasAnySchoolLog = activeDatesSet.has(isoDate);

    // Hari belum berjalan
    if (isFuture) {
      return { isoDate, statusDay: "future", items: [] };
    }

    // Hari kerja yang sudah lewat tapi 0 scan di seluruh sekolah (libur / belum dipakai)
    if (!hasAnySchoolLog && isoDate !== today) {
      return { isoDate, statusDay: "no_activity", items: [] };
    }

    const items = activities.map((act) => {
      const log = allLogs.find(
        (l) => l.nisn === nisn && l.activity_id === act.id && l.tanggal === isoDate
      );
      const evalRes = evaluateActivityStatus(act, log);
      return {
        activity: act,
        timeOrStatus: evalRes.text,
        isAlert: evalRes.isAlert,
      };
    });

    return { isoDate, statusDay: "active", items };
  });

  return { weekDays, activities, dailyRecords };
}

async function renderLaporanSiswa() {
  const nisn = document.getElementById("laporan-siswa-select").value;
  const refDate = document.getElementById("laporan-minggu-ref").value || getTodayISO();
  const weekDays = getWeekMondayToFriday(refDate);

  document.getElementById("laporan-minggu-label").textContent =
    `Periode Minggu: ${formatDayDateID(weekDays[0])} s.d. ${formatDayDateID(weekDays[4])}`;

  const summaryBox = document.getElementById("laporan-summary-box");
  const historyList = document.getElementById("laporan-history-list");
  const btnWA = document.getElementById("btn-share-wa");

  updateWAButtonVisibility();

  if (!nisn) {
    summaryBox.classList.add("hidden");
    btnWA.disabled = true;
    historyList.innerHTML = `<p class="empty-state">Pilih siswa di atas untuk melihat rincian kegiatan mingguan.</p>`;
    return;
  }

  const student = await dbGet("students", nisn);
  const { dailyRecords } = await buildWeeklyStudentData(nisn, refDate);

  const activeDays = dailyRecords.filter((d) => d.statusDay === "active");
  let totalOk = 0;
  let totalAlert = 0;
  activeDays.forEach((d) => {
    d.items.forEach((it) => {
      if (it.isAlert) totalAlert++;
      else totalOk++;
    });
  });

  summaryBox.classList.remove("hidden");
  summaryBox.innerHTML = `
    <div><strong>${student.nama}</strong> (NISN: ${student.nisn})</div>
    <div>WA Orang Tua: <strong>${student.no_wa_ortu || "Belum diisi"}</strong></div>
    <hr style="margin:8px 0; border:none; border-top:1px solid #cbd5e1;" />
    <div>Hari Aktif Minggu Ini: <strong>${activeDays.length} hari</strong></div>
    <div>Terlaksana: <span class="status-ok">${totalOk}</span> &nbsp;|&nbsp; Catatan Khusus: <span class="status-red-bold">${totalAlert}</span></div>
  `;

  btnWA.disabled = false;

  if (activeDays.length === 0) {
    historyList.innerHTML = `<p class="empty-state">Belum ada catatan aktivitas sekolah pada minggu ini.</p>`;
    return;
  }

  historyList.innerHTML = activeDays
    .map(
      (day) => `
      <div class="day-report-card">
        <div class="day-report-title">${formatDayDateID(day.isoDate)}</div>
        ${day.items
          .map(
            (it) => `
            <div class="day-report-row">
              <span>${it.activity.nama}</span>
              <span class="${it.isAlert ? "status-red-bold" : "status-ok"}">${it.timeOrStatus}</span>
            </div>
          `
          )
          .join("")}
      </div>
    `
    )
    .join("");
}

async function shareLaporanToWhatsApp() {
  const nisn = document.getElementById("laporan-siswa-select").value;
  if (!nisn) return;

  const refDate = document.getElementById("laporan-minggu-ref").value || getTodayISO();
  const student = await dbGet("students", nisn);
  const { weekDays, dailyRecords } = await buildWeeklyStudentData(nisn, refDate);

  const activeDays = dailyRecords.filter((d) => d.statusDay === "active");

  let rincianHarian = "";
  if (activeDays.length === 0) {
    rincianHarian = "_Belum ada catatan kegiatan sekolah pada minggu ini._\n";
  } else {
    rincianHarian = activeDays
      .map((day) => {
        const barisKegiatan = day.items
          .map((it) => {
            const nilai = it.isAlert ? `*${it.timeOrStatus}*` : `Pukul ${it.timeOrStatus}`;
            return `  • ${it.activity.nama}: ${nilai}`;
          })
          .join("\n");
        return `📅 *${formatDayDateID(day.isoDate)}*\n${barisKegiatan}`;
      })
      .join("\n\n");
  }

  const pesan =
    `*LAPORAN MINGGUAN KEGIATAN SISWA*\n` +
    `*SMK MUHAMMADIYAH 5 KARANGANYAR*\n\n` +
    `Nama : *${student.nama}*\n` +
    `NISN : ${student.nisn}\n` +
    `Periode : ${formatDateID(weekDays[0])} s.d. ${formatDateID(weekDays[4])}\n\n` +
    `*Rekap Kegiatan Harian:*\n${rincianHarian}\n\n` +
    `_Laporan otomatis mingguan melalui aplikasi ScanMuh5_`;

  let phone = (student.no_wa_ortu || "").replace(/[^0-9]/g, "");
  if (phone.startsWith("0")) {
    phone = "62" + phone.slice(1);
  }

  const encodedText = encodeURIComponent(pesan);
  const waUrl = phone
    ? `https://wa.me/${phone}?text=${encodedText}`
    : `https://wa.me/?text=${encodedText}`;

  window.open(waUrl, "_blank");
}

// ==================== 8B. CETAK REKAP PDF BULANAN (SELURUH SISWA) ====================
async function generateMonthlyPDFReport() {
  const monthVal = document.getElementById("laporan-bulan-input").value;
  if (!monthVal) {
    alert("Pilih bulan laporan terlebih dahulu.");
    return;
  }

  const students = await dbGetAll("students");
  const activities = await dbGetAll("activities");
  const allLogs = await dbGetAll("logs");

  if (students.length === 0) {
    alert("Belum ada data siswa untuk dicetak.");
    return;
  }

  students.sort((a, b) => a.nama.localeCompare(b.nama));

  // Ambil semua tanggal aktif pada bulan terpilih (yang memiliki minimal 1 log scan)
  const monthLogs = allLogs.filter((l) => (l.tanggal || "").startsWith(monthVal));
  const activeDates = [...new Set(monthLogs.map((l) => l.tanggal))].sort();

  if (activeDates.length === 0) {
    alert("Belum ada catatan scan pada bulan yang dipilih.");
    return;
  }

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  });

  if (typeof doc.autoTable !== "function") {
    alert("Library tabel PDF belum termuat. Tekan tombol ↻ Update di pojok kanan atas saat online.");
    return;
  }

  const [yearStr, monthStr] = monthVal.split("-");
  const bulanNama = BULAN_ID[parseInt(monthStr, 10) - 1] || monthStr;

  // Judul & Kop Laporan Bulanan
  doc.setTextColor(6, 95, 70);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("REKAP LAPORAN KEGIATAN SISWA BULANAN", 148.5, 14, { align: "center" });

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.text("SMK MUHAMMADIYAH 5 KARANGANYAR", 148.5, 20, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(
    `Periode: ${bulanNama} ${yearStr}   |   Total Siswa: ${students.length}   |   Hari Aktif: ${activeDates.length} hari`,
    148.5,
    26,
    { align: "center" }
  );

  // Indeks cepat log: key = `${tanggal}|${nisn}|${activity_id}`
  const logMap = new Map();
  monthLogs.forEach((l) => {
    logMap.set(`${l.tanggal}|${l.nisn}|${l.activity_id}`, l);
  });

  // Susun Header & Baris Tabel
  const tableHead = [
    ["No", "Tanggal", "NISN", "Nama Siswa", ...activities.map((a) => a.nama)],
  ];

  const tableBody = [];
  let rowNum = 1;

  for (const isoDate of activeDates) {
    const labelTanggal = formatDayDateID(isoDate);
    for (const student of students) {
      const row = [rowNum++, labelTanggal, student.nisn, student.nama];
      for (const act of activities) {
        const log = logMap.get(`${isoDate}|${student.nisn}|${act.id}`);
        const evalRes = evaluateActivityStatus(act, log);
        row.push({
          content: evalRes.text,
          isAlert: evalRes.isAlert,
        });
      }
      tableBody.push(row);
    }
  }

  doc.autoTable({
    startY: 31,
    head: tableHead,
    body: tableBody,
    theme: "grid",
    styles: {
      fontSize: 8,
      cellPadding: 2.2,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      valign: "middle",
    },
    headStyles: {
      fillColor: [6, 95, 70],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      halign: "center",
    },
    columnStyles: {
      0: { halign: "center", cellWidth: 10 },
      1: { cellWidth: 34 },
      2: { halign: "center", cellWidth: 26 },
      3: { cellWidth: 48 },
    },
    didParseCell: (data) => {
      if (data.section === "body" && data.column.index >= 4) {
        data.cell.styles.halign = "center";
        const rawCell = data.cell.raw;
        if (rawCell && rawCell.isAlert) {
          // Tulisan merah tebal untuk: Tidak datang / Tidak melaksanakan / Pulang lebih awal
          data.cell.styles.textColor = [220, 38, 38];
          data.cell.styles.fontStyle = "bold";
        }
      }
    },
    didDrawPage: (data) => {
      const pageCount = doc.internal.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Dicetak via ScanMuh5 pada ${new Date().toLocaleString("id-ID")}  —  Halaman ${data.pageNumber} / ${pageCount}`,
        148.5,
        204,
        { align: "center" }
      );
    },
  });

  doc.save(`Rekap_Kegiatan_ScanMuh5_${bulanNama}_${yearStr}.pdf`);
}

// ==================== 9. PENGATURAN, LOGO & BACKUP GOOGLE SHEETS ====================
function initSettings() {
  document.getElementById("app-version-tag").textContent = APP_VERSION;
  document.getElementById("settings-version-text").textContent = APP_VERSION;

  const savedLogo = localStorage.getItem("scanmuh5_logo");
  const previewLogo = document.getElementById("preview-logo-smk");
  if (savedLogo) {
    previewLogo.src = savedLogo;
    previewLogo.classList.remove("hidden");
  }

  document.getElementById("input-logo-smk").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      localStorage.setItem("scanmuh5_logo", reader.result);
      previewLogo.src = reader.result;
      previewLogo.classList.remove("hidden");
      alert("Logo SMK berhasil disimpan!");
    };
    reader.readAsDataURL(file);
  });

  document.getElementById("btn-hapus-logo").addEventListener("click", () => {
    localStorage.removeItem("scanmuh5_logo");
    previewLogo.classList.add("hidden");
    alert("Logo dikembalikan ke bawaan.");
  });

  const gasInput = document.getElementById("input-gas-url");
  gasInput.value = localStorage.getItem("scanmuh5_gas_url") || "";

  document.getElementById("btn-save-gas-url").addEventListener("click", () => {
    localStorage.setItem("scanmuh5_gas_url", gasInput.value.trim());
    alert("URL Google Apps Script tersimpan.");
  });

  document.getElementById("btn-sync-gsheet").addEventListener("click", async () => {
    const url = localStorage.getItem("scanmuh5_gas_url") || gasInput.value.trim();
    const statusEl = document.getElementById("sync-status-text");

    if (!url) {
      alert("Masukkan dan simpan URL Web App Google Apps Script terlebih dahulu.");
      return;
    }
    if (!navigator.onLine) {
      alert("HP sedang offline. Hubungkan ke internet untuk backup ke Google Sheet.");
      return;
    }

    statusEl.textContent = "Sedang mengirim data ke Google Sheet...";

    try {
      const students = await dbGetAll("students");
      const activities = await dbGetAll("activities");
      const logs = await dbGetAll("logs");

      const cleanStudents = students.map(({ foto, ...rest }) => ({
        ...rest,
        punya_foto: foto ? "Ya" : "Tidak",
      }));

      const payload = {
        school: "SMK Muhammadiyah 5 Karanganyar",
        exported_at: new Date().toISOString(),
        students: cleanStudents,
        activities,
        logs,
      };

      await fetch(url, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
      });

      const nowStr = new Date().toLocaleString("id-ID");
      statusEl.textContent = `✅ Backup terkirim pada ${nowStr} (${cleanStudents.length} siswa, ${logs.length} riwayat scan).`;
    } catch (err) {
      statusEl.textContent = `❌ Gagal backup: ${err.message}`;
    }
  });

  document.getElementById("btn-export-json").addEventListener("click", async () => {
    const data = {
      app: "ScanMuh5",
      version: APP_VERSION,
      date: new Date().toISOString(),
      students: await dbGetAll("students"),
      activities: await dbGetAll("activities"),
      logs: await dbGetAll("logs"),
    };
    const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Backup_Full_ScanMuh5_${getTodayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById("input-import-json").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed.students)) {
        for (const s of parsed.students) await dbPut("students", s);
      }
      if (Array.isArray(parsed.activities)) {
        for (const a of parsed.activities) await dbPut("activities", a);
      }
      if (Array.isArray(parsed.logs)) {
        for (const l of parsed.logs) await dbPut("logs", l);
      }
      alert("Pemulihan backup lengkap berhasil!");
      await renderSiswaList();
    } catch (err) {
      alert("File backup tidak valid: " + err.message);
    }
  });
}

// ==================== 10. EVENT LISTENERS UTAMA ====================
document.addEventListener("DOMContentLoaded", async () => {
  if (window.location.search.includes("update=")) {
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  await openDatabase();
  await seedDefaultActivities();
  await seedDummyDataIfNeeded();

  initNavigation();
  initSettings();
  await refreshScanTab();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("SW registration failed:", err);
    });
  }

  // Force Refresh & Update Versi
  document.getElementById("btn-force-refresh").addEventListener("click", forceRefreshAndUpdate);
  document.getElementById("btn-settings-refresh").addEventListener("click", forceRefreshAndUpdate);

  // Tab Scan
  document.getElementById("scan-activity-select").addEventListener("change", updateActivityInfo);
  document.getElementById("btn-toggle-camera").addEventListener("click", async () => {
    if (isCameraRunning) {
      await stopScanner();
    } else {
      await startScanner();
    }
  });

  document.getElementById("btn-manual-scan").addEventListener("click", async () => {
    const input = document.getElementById("manual-nisn-input");
    const val = input.value.trim();
    if (!val) return;
    await processScanNISN(val);
    input.value = "";
  });

  // Tab Siswa
  document.getElementById("btn-add-siswa").addEventListener("click", () => {
    document.getElementById("modal-siswa-title").textContent = "Tambah Data Siswa";
    document.getElementById("siswa-edit-mode").value = "add";
    document.getElementById("form-siswa").reset();
    document.getElementById("input-nisn").readOnly = false;
    document.getElementById("preview-foto-single").classList.add("hidden");
    document.getElementById("modal-siswa").classList.remove("hidden");
  });

  document.getElementById("btn-close-modal-siswa").addEventListener("click", () => {
    document.getElementById("modal-siswa").classList.add("hidden");
  });

  document.getElementById("input-foto-single").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const compressed = await compressImageBlob(file, 300, 400, 0.8);
    const prev = document.getElementById("preview-foto-single");
    prev.src = compressed;
    prev.classList.remove("hidden");
  });

  document.getElementById("form-siswa").addEventListener("submit", async (e) => {
    e.preventDefault();
    const nisn = document.getElementById("input-nisn").value.trim();
    const existing = await dbGet("students", nisn);
    const prevImg = document.getElementById("preview-foto-single");
    const fotoData = !prevImg.classList.contains("hidden") ? prevImg.src : existing?.foto || "";

    await dbPut("students", {
      nisn,
      nama: document.getElementById("input-nama").value.trim(),
      ttl: document.getElementById("input-ttl").value.trim(),
      alamat: document.getElementById("input-alamat").value.trim(),
      no_wa_ortu: document.getElementById("input-wa").value.trim(),
      foto: fotoData,
      is_dummy: existing?.is_dummy || false,
    });

    document.getElementById("modal-siswa").classList.add("hidden");
    await renderSiswaList();
  });

  document.getElementById("btn-download-template").addEventListener("click", downloadExcelTemplate);
  document.getElementById("input-import-excel").addEventListener("change", (e) => {
    handleImportExcel(e.target.files[0]);
    e.target.value = "";
  });
  document.getElementById("input-import-zip").addEventListener("change", (e) => {
    handleImportZipPhotos(e.target.files[0]);
    e.target.value = "";
  });
  document.getElementById("search-siswa").addEventListener("input", renderSiswaList);

  // Tab Kegiatan
  document.getElementById("form-kegiatan").addEventListener("submit", async (e) => {
    e.preventDefault();
    const idVal = document.getElementById("kegiatan-id").value || `act_${Date.now()}`;
    await dbPut("activities", {
      id: idVal,
      nama: document.getElementById("kegiatan-nama").value.trim(),
      mulai: document.getElementById("kegiatan-mulai").value,
      selesai: document.getElementById("kegiatan-selesai").value,
    });

    document.getElementById("form-kegiatan").reset();
    document.getElementById("kegiatan-id").value = "";
    document.getElementById("form-kegiatan-title").textContent = "Kelola Kegiatan Barcode";
    document.getElementById("btn-reset-kegiatan").classList.add("hidden");
    await renderKegiatanList();
  });

  document.getElementById("btn-reset-kegiatan").addEventListener("click", () => {
    document.getElementById("form-kegiatan").reset();
    document.getElementById("kegiatan-id").value = "";
    document.getElementById("form-kegiatan-title").textContent = "Kelola Kegiatan Barcode";
    document.getElementById("btn-reset-kegiatan").classList.add("hidden");
  });

  // Tab Kartu Pelajar PDF
  document.getElementById("print-search-siswa").addEventListener("input", renderKartuTab);
  document.getElementById("btn-generate-pdf-bulk").addEventListener("click", async () => {
    const students = await dbGetAll("students");
    students.sort((a, b) => a.nama.localeCompare(b.nama));
    const q = document.getElementById("print-search-siswa").value.toLowerCase().trim();

    const filtered = students.filter(
      (s) =>
        s.nama.toLowerCase().includes(q) || String(s.nisn).toLowerCase().includes(q)
    );

    await generatePDFForStudents(filtered, "Kartu_Pelajar_ScanMuh5.pdf");
  });

  // Tab Laporan
  document.getElementById("laporan-siswa-select").addEventListener("change", renderLaporanSiswa);
  document.getElementById("laporan-minggu-ref").addEventListener("change", renderLaporanSiswa);
  document.getElementById("toggle-wa-test-mode").addEventListener("change", updateWAButtonVisibility);
  document.getElementById("btn-share-wa").addEventListener("click", shareLaporanToWhatsApp);
  document.getElementById("btn-export-pdf-bulanan").addEventListener("click", generateMonthlyPDFReport);
});
