// getTranskripLulus.js
import { NeoFeederAPI } from './api.js';
import { DEBUG_API } from './config.js';
import { showToast } from './utils.js';

// ============================================================
// KONFIGURASI
// ============================================================
const MIN_SKS_LULUS = 144;   // syarat minimal kelulusan S1

// ------------------------------------------------------------
// Validasi NIM: hanya huruf+angka atau hanya angka
//   Valid  : "MP01170013", "2021001", "12345678"
//   Invalid: "MP 0117", "MP-0117", "MP.0117", "0117/001"
// ------------------------------------------------------------
const NIM_MIN = 10;
const NIM_MAX = 15;
const NIM_RE = new RegExp(`^[A-Z0-9]{${NIM_MIN},${NIM_MAX}}$`);

function validateNims(nims) {
  const valid = [];
  const invalid = [];

  for (const raw of nims) {
    const nim = raw.toUpperCase();
    if (NIM_RE.test(nim)) valid.push(nim);
    else invalid.push(raw); // laporkan bentuk asli agar user tahu
  }
  return { valid, invalid };
}

// ============================================================
// HELPER FORMAT TANGGAL & TAHUN
// ============================================================
const BULAN_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

/**
 * Ubah format tanggal ke "26 Oktober 1999"
 * Support: "26-10-1999", "26/10/1999", "1999-10-26", "1999/10/26"
 */
function formatTanggalPanjang(tanggal) {
  const s = String(tanggal || '').trim();
  if (!s) return '';

  // DD-MM-YYYY atau DD/MM/YYYY
  let m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) {
    const d = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10);
    const y = parseInt(m[3], 10);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${d} ${BULAN_ID[mo - 1]} ${y}`;
    }
  }

  // YYYY-MM-DD atau YYYY/MM/DD
  m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) {
    const y = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10);
    const d = parseInt(m[3], 10);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${d} ${BULAN_ID[mo - 1]} ${y}`;
    }
  }

  // Format tidak dikenali → kembalikan apa adanya
  return s;
}

/**
 * Ringkas tahun masuk dari berbagai format ke 4 digit tahun.
 * "2021/2022 Ganjil" → "2021"
 * "20211" / "20212" / "20213" → "2021"
 * "2021" → "2021"
 */
function formatTahunMasuk(value) {
  const s = String(value || '').trim();
  if (!s) return '';

  // "2021/2022 Ganjil" atau "2021/2022"
  let m = s.match(/^(\d{4})\/\d{4}/);
  if (m) return m[1];

  // "20211", "20212", "20213" (5 digit kode semester)
  m = s.match(/^(\d{4})\d$/);
  if (m) return m[1];

  // "2021" (4 digit)
  m = s.match(/^(\d{4})$/);
  if (m) return m[1];

  // Fallback: ambil 4 digit pertama yang ditemukan
  m = s.match(/(\d{4})/);
  if (m) return m[1];

  return s;
}

const PREDIKAT_RULES = [
  { min: 3.51, label: 'Cumlaude',         color: 'text-green-600' },
  { min: 3.01, label: 'Sangat Memuaskan', color: 'text-green-500' },
  { min: 2.76, label: 'Memuaskan',        color: 'text-blue-500' },
  { min: 2.51, label: 'Baik',             color: 'text-yellow-600' },
  { min: 2.00, label: 'Cukup',            color: 'text-orange-500' },
  { min: 0,    label: 'Kurang',           color: 'text-red-500' },
];

const PREDIKAT_OPTIONS = ['', ...PREDIKAT_RULES.map(r => r.label)];

function hitungPredikat(ipk) {
  const v = Number(ipk) || 0;
  for (const rule of PREDIKAT_RULES) if (v >= rule.min) return rule.label;
  return PREDIKAT_RULES[PREDIKAT_RULES.length - 1]?.label || '';
}

function warnaPredikat(label) {
  if (!label) return 'text-gray-400';
  const r = PREDIKAT_RULES.find(x => x.label === label);
  return r?.color || 'text-gray-600';
}

const GRADE_POINTS = {
  'A': 4.00, 'A-': 3.75,
  'B+': 3.50, 'B': 3.00, 'B-': 2.75,
  'C+': 2.50, 'C': 2.00, 'C-': 1.75,
  'D': 1.50, 'E': 0.00,
};
const GRADE_RANK = {
  'A': 12, 'A-': 11, 'B+': 10, 'B': 9, 'B-': 8,
  'C+': 7, 'C': 6, 'C-': 5, 'D': 2, 'E': 1,
};
const CONCURRENCY = 5;

const normHuruf = (h) => String(h ?? '').trim().toUpperCase();
const gradePts  = (h) => GRADE_POINTS[normHuruf(h)] ?? 0;
const gradeRank = (h) => GRADE_RANK[normHuruf(h)]   ?? 0;
const esc       = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');



/** Ubah ke Title Case Low: huruf pertama (bukan tiap kata) kata kapital, sisanya lowercase.
 * function titleCaseLow(str) {
 * const s = String(str || '').trim().replace(/\s+/g, ' ').toLowerCase();  
 *  return s.charAt(0).toUpperCase() + s.slice(1); // Banjarnegara jawa tengah
 * }
 */

/**
 * Ubah ke Title Case: huruf pertama tiap kata kapital, sisanya lowercase.
 */

const SINGKATAN = new Set(['DKI', 'DIY', 'DKI JAKARTA', 'NAD', 'NTB', 'NTT', 'DI YOGYAKARTA']);

function titleCase(str) {
  return String(str || '')
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map(word => {
      if (!word) return '';
      if (SINGKATAN.has(word.toUpperCase())) return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

function fmtTTL(tempat, tanggal) {
  const t = titleCase(tempat);
  const d = formatTanggalPanjang(tanggal);
  if (!t && !d) return '';
  if (!d) return t;
  if (!t) return d;
  return `${t}, ${d}`;
}

// Cek apakah mahasiswa berhak dapat predikat (sks >= 144)
function bisaPredikat(r) {
  return (r.totalSks || 0) >= MIN_SKS_LULUS;
}

// ============================================================
// MAIN RENDER
// ============================================================
export async function renderGetTranskripLulus(container) {
  const api = new NeoFeederAPI();

  const state = {
    processing: false,
    results: [],
    allKodeMk: [],
  };

  container.innerHTML = `
    <h2 class="text-2xl font-bold mb-4">📊 Get Transkrip Mahasiswa (Bulk via NIM)</h2>

    <div class="glass p-4 rounded-xl mb-4">
      <label class="block text-sm font-medium mb-2">
        Daftar NIM (1 per baris atau pisah dengan koma/titik koma)
      </label>
      <textarea id="tl-nims" rows="6"
        placeholder="MP01170013&#10;MP01170015&#10;PG01170009"
        class="w-full px-3 py-2 text-sm border rounded-lg dark:bg-gray-700 dark:border-gray-600 font-mono"></textarea>
        <p class="mt-1 text-xs text-gray-500">
          💡 Format NIM: <strong>${NIM_MIN}-${NIM_MAX} karakter</strong>, hanya <strong>huruf dan/atau angka</strong>
          (contoh: <code>MP01170013</code> atau <code>2021001</code>).
          Karakter lain (spasi, <code>-</code>, <code>.</code>, <code>/</code>) akan ditolak.
        </p>

      <div class="flex gap-2 mt-3 flex-wrap">
        <button id="tl-btn-proses"
          class="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
          🚀 Proses
        </button>
        <button id="tl-btn-export-excel"
          class="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 hidden">
          📊 Export Excel
        </button>
        <button id="tl-btn-export-csv"
          class="px-4 py-2 bg-green-700 text-white rounded-lg hover:bg-green-800 hidden">
          📥 Export CSV
        </button>
        <button id="tl-btn-clear"
          class="px-4 py-2 bg-gray-500 text-white rounded-lg hover:bg-gray-600">
          🗑️ Bersihkan
        </button>

        <!-- Filter checkbox — baru -->
        <div class="flex gap-3 mt-2 text-xs flex-wrap" id="tl-filters">
          <label class="flex items-center gap-1 cursor-pointer select-none">
            <input type="checkbox" id="tl-filter-mismatch" class="rounded" />
            <span>Hanya Total Indeks ⚠</span>
          </label>
          <label class="flex items-center gap-1 cursor-pointer select-none">
            <input type="checkbox" id="tl-filter-ipkbda" class="rounded" />
            <span>Hanya IPK ⚠</span>
          </label>
          <span id="tl-filter-info" class="text-gray-500 ml-auto"></span>
        </div>
      </div>

      <div class="mt-2 p-2 rounded bg-amber-50 dark:bg-amber-900/20 text-xs text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
        ⚠️ <strong>Predikat hanya bisa diubah jika Total SKS ≥ ${MIN_SKS_LULUS}</strong> (syarat kelulusan).
        Untuk SKS kurang, dropdown otomatis dinonaktifkan.
      </div>

      <div id="tl-status" class="mt-3 text-sm text-gray-500"></div>

      <div id="tl-progress" class="mt-2 hidden">
        <div class="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
          <div id="tl-progress-fill"
               class="bg-blue-600 h-2 rounded-full transition-all" style="width:0%"></div>
        </div>
        <div id="tl-progress-text" class="text-xs text-gray-500 mt-1"></div>
      </div>
    </div>

    <div class="glass p-4 rounded-xl overflow-hidden">
      <h3 class="font-semibold mb-2">Hasil</h3>
      <p class="text-xs text-gray-500 mb-2">
        <b>IPK (Real)</b> = pakai <code>nilai_indeks</code> (formula Feeder) ·
        <b>IPK API</b> = dari <code>GetListMahasiswa</code> (bisa beda jika Feeder pakai <code>nilai_huruf</code>) ·
        <b>~</b> = fallback manual karena field IPK kosong ·
        <b>⚠</b> = ada MK dengan huruf ≠ indeks
      </p>
      <p class="text-xs text-gray-500 mb-2">
        💡 Predikat default otomatis dari IPK; ubah dropdown jika perlu.
        Pilihan manual tetap tersimpan saat proses ulang.
      </p>
      <div id="tl-table-wrapper" class="overflow-auto max-h-[70vh]">
        <p class="text-sm text-gray-500">Belum ada data. Masukkan NIM dan klik Proses.</p>
      </div>
    </div>
  `;

  const $ = (sel) => container.querySelector(sel);
  const elNims         = $('#tl-nims');
  const elBtnProses    = $('#tl-btn-proses');
  const elBtnExportXlsx = $('#tl-btn-export-excel');
  const elBtnExportCsv = $('#tl-btn-export-csv');
  const elBtnClear     = $('#tl-btn-clear');
  const elStatus       = $('#tl-status');
  const elProgress     = $('#tl-progress');
  const elProgressFill = $('#tl-progress-fill');
  const elProgressText = $('#tl-progress-text');
  const elTableWrapper = $('#tl-table-wrapper');
  const elFilterMismatch = $('#tl-filter-mismatch');
  const elFilterIpkBeda  = $('#tl-filter-ipkbda');
  const elFilterInfo     = $('#tl-filter-info');

  function parseNims(raw) {
    return String(raw || '')
      .split(/[\n,;\t]+/)
      .map(s => s.trim())
      .filter(Boolean);
  }

  // ------------------------------------------------------------
  // Event delegation dropdown predikat
  // ------------------------------------------------------------
  elTableWrapper.addEventListener('change', (e) => {
    if (!e.target.matches('select[data-predikat-index]')) return;
    const idx = parseInt(e.target.dataset.predikatIndex, 10);
    if (isNaN(idx) || !state.results[idx]) return;

    const r = state.results[idx];
    if (!bisaPredikat(r)) {
      // Safety: kalau somehow diubah meski disabled, kembalikan
      e.target.value = r.predikat || '';
      return;
    }
    r.predikat = e.target.value;
    r.predikatOverridden = e.target.value !== r.predikatDefault;

    const colorClass = warnaPredikat(e.target.value);
    e.target.className = `text-xs font-semibold px-1 py-0.5 border rounded dark:bg-gray-700 dark:border-gray-600 ${colorClass}`;
  });

  // ------------------------------------------------------------
  // Proses NIM (worker pool)
  // ------------------------------------------------------------
  async function processNims(nims) {
    if (state.processing) return;
    if (!nims.length) {
      showToast('Masukkan minimal 1 NIM', 'warning');
      return;
    }

    state.processing = true;
    elBtnProses.disabled = true;
    elBtnProses.textContent = '⏳ Memproses...';
    elBtnExportXlsx.classList.add('hidden');
    elBtnExportCsv.classList.add('hidden');
    elProgress.classList.remove('hidden');
    elStatus.innerHTML = '<span class="text-blue-500">⏳ Memuat data mahasiswa...</span>';

    // Simpan override predikat lama
    const oldOverrides = new Map();
    for (const r of state.results) {
      if (r.nim && r.predikatOverridden) oldOverrides.set(r.nim, r.predikat);
    }

    const results = new Array(nims.length).fill(null);
    const errors  = [];
    let done = 0;

    const updateProgress = () => {
      elProgressFill.style.width = `${(done / nims.length) * 100}%`;
      elProgressText.textContent = `${done} / ${nims.length}`;
    };

    try {
      const listMhs = await api.getListMahasiswa(); // ambil semua mahasiswa terbaru dari API (cache)
      const arrMhs = Array.isArray(listMhs) ? listMhs : (listMhs?.data || []);
      const byNim = new Map();
      for (const m of arrMhs) {
        const nim = String(m.nim || m.nipd || '').trim();
        if (nim) byNim.set(nim, m);
      }
      if (DEBUG_API) console.log(`[Bulk] ${byNim.size} mahasiswa di cache`);

      let pointer = 0;
      const worker = async () => {
        while (pointer < nims.length) {
          const myIdx = pointer++;
          const nim = nims[myIdx];
          try {
            results[myIdx] = await processOne(api, nim, byNim.get(nim));
          } catch (e) {
            errors.push({ nim, error: e.message || '?' });
            if (DEBUG_API) console.warn(`[Bulk] NIM ${nim} gagal:`, e.message);
          } finally {
            done++;
            updateProgress();
          }
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, nims.length) }, () => worker())
      );

      const finalResults = results.filter(Boolean);

      // Restore override (hanya kalau masih berhak)
      for (const r of finalResults) {
        if (oldOverrides.has(r.nim) && bisaPredikat(r)) {
          r.predikat = oldOverrides.get(r.nim);
          r.predikatOverridden = true;
        } else if (!bisaPredikat(r)) {
          // SKS < 144 → predikat di-null-kan
          r.predikat = '';
          r.predikatOverridden = false;
        }
      }

      state.results = finalResults;

      const kodeSet = new Set();
      for (const r of finalResults) {
        for (const mk of r.nilaiList) {
          if (mk.kode_mk) kodeSet.add(mk.kode_mk);
        }
      }
      state.allKodeMk = [...kodeSet].sort((a, b) => a.localeCompare(b));

      renderTable();

      const tidakLulus      = finalResults.filter(r => !bisaPredikat(r)).length;
      const ipkFallback     = finalResults.filter(r => r.ipkApiIsFallback).length;
      const ipkDariApi      = finalResults.filter(r => r.ipkApi !== null && !r.ipkApiIsFallback).length;
      const ipkKosongTotal  = finalResults.filter(r => r.ipkApi === null).length;
      const ipkBeda         = finalResults.filter(r =>
        r.ipkApi !== null &&
        !r.ipkApiIsFallback &&                    // ← hanya bandingkan data real dari API
        Math.abs(Number(r.ipk || 0) - r.ipkApi) > 0.01
      ).length;

      elStatus.innerHTML = `
        <span class="text-green-500">✅ ${finalResults.length} berhasil</span>
        ${errors.length ? `<span class="text-red-500 ml-2">❌ ${errors.length} gagal</span>` : ''}
        ${tidakLulus ? `<span class="text-amber-600 ml-2">⚠️ ${tidakLulus} belum memenuhi SKS (${MIN_SKS_LULUS})</span>` : ''}
        ${ipkDariApi ? `<span class="text-gray-500 ml-2" title="IPK API berasal dari GetListMahasiswa">
          🌐 ${ipkDariApi} IPK API real
        </span>` : ''}
        ${ipkFallback ? `<span class="text-gray-500 ml-2" title="Field IPK kosong dari Feeder; ditampilkan estimasi manual gradePts">
          ~ ${ipkFallback} IPK API fallback
        </span>` : ''}
        ${ipkKosongTotal ? `<span class="text-gray-500 ml-2">ℹ️ ${ipkKosongTotal} tanpa IPK API</span>` : ''}
        ${ipkBeda ? `<span class="text-amber-600 ml-2" title="IPK Real ≠ IPK API — data Feeder tidak sync">
          ⚠️ ${ipkBeda} IPK beda
        </span>` : ''}
      `;

      if (errors.length) console.warn('[Bulk] Gagal untuk NIM:', errors);
      if (finalResults.length > 0) {
        elBtnExportXlsx.classList.remove('hidden');
        elBtnExportCsv.classList.remove('hidden');
      }
    } catch (e) {
      console.error(e);
      elStatus.innerHTML = `<span class="text-red-500">❌ ${esc(e.message)}</span>`;
      showToast('Gagal: ' + e.message, 'error');
    } finally {
      state.processing = false;
      elBtnProses.disabled = false;
      elBtnProses.textContent = '🚀 Proses';
      elProgress.classList.add('hidden');
    }
  }

  // ------------------------------------------------------------
  // Proses 1 mahasiswa
  // ------------------------------------------------------------
  async function processOne(api, nim, mhs) {
    if (!mhs) throw new Error('NIM tidak ditemukan di GetListMahasiswa');

    const idMhs = mhs.id_mahasiswa || '';
    const idReg = mhs.id_registrasi_mahasiswa || '';

    // === 1) Biodata ===
    let biodata = {};
    if (idMhs) {
      try {
        let res = await api.call('GetBiodataMahasiswa', {
          filter: `id_mahasiswa='${api._escSql(idMhs)}'`,
          limit: 1,
        });
        if (res?.error_code !== 0 || !api.extractData(res)?.length) {
          res = await api.call('GetBiodataMahasiswa', {
            filter: `nim='${api._escSql(nim)}'`,
            limit: 1,
          });
        }
        const arr = api.extractData(res) || [];
        biodata = Array.isArray(arr) ? (arr[0] || {}) : (arr || {});
      } catch (e) {
        if (DEBUG_API) console.warn(`[Bulk] Biodata ${nim}:`, e.message);
      }
    }

    // === 2) Transkrip ===
    let transkrip = [];
    if (idReg) {
      try {
        const res = await api.getTranskripMahasiswa({ id_registrasi_mahasiswa: idReg });
        transkrip = Array.isArray(res) ? res : (res?.data || []);
      } catch (e) {
        if (DEBUG_API) console.warn(`[Bulk] Transkrip ${nim}:`, e.message);
      }
    }

    // === 3) Dedup per MK (nilai tertinggi) ===
    const byMk = new Map();
    for (const t of transkrip) {
      const kode = String(t.kode_mata_kuliah || '').trim();
      const idMatkul = String(t.id_matkul || '').trim();
      const key = kode || idMatkul;
      if (!key) continue;

      const rec = {
        kode_mk:      kode,
        nama_mk:      t.nama_mata_kuliah || '',
        sks:          parseFloat(t.sks_mata_kuliah) || 0,
        nilai_huruf:  t.nilai_huruf || '',
        nilai_indeks: t.nilai_indeks || '',
        nilai_angka:  t.nilai_angka || '',
      };
      const prev = byMk.get(key);
      if (!prev || gradeRank(rec.nilai_huruf) > gradeRank(prev.nilai_huruf)) {
        byMk.set(key, rec);
      }
    }

    // === 4) getIndeks — WAJIB didefinisikan sebelum dipakai ===
    const getIndeks = (rec) => {
      const idx = parseFloat(rec.nilai_indeks);
      if (Number.isFinite(idx) && idx >= 0) return idx;
      return gradePts(rec.nilai_huruf);
    };

    // === 5) nilaiList — pakai getIndeks per record ===
    const nilaiList = [...byMk.values()].map(r => {
      const idxVal  = getIndeks(r);
      const derived = gradePts(r.nilai_huruf);
      const derailed = r.nilai_huruf && Math.abs(idxVal - derived) > 0.01;
      return {
        kode_mk:      r.kode_mk,
        nilai:        r.nilai_huruf || r.nilai_indeks || r.nilai_angka || '',
        sks:          r.sks,
        nama:         r.nama_mk,
        nilai_indeks: idxVal,
        mismatch:     derailed,
      };
    });

    // === 6) mismatches — setelah byMk & getIndeks ada ===
    const mismatches = [];
    for (const r of byMk.values()) {
      const idxVal  = getIndeks(r);
      const derived = gradePts(r.nilai_huruf);
      if (r.nilai_huruf && Math.abs(idxVal - derived) > 0.01) {
        mismatches.push({
          kode_mk:            r.kode_mk,
          nama_mk:            r.nama_mk,
          nilai_huruf:        r.nilai_huruf,
          indeks_dari_huruf:  derived,
          indeks_dipakai:     idxVal,
        });
      }
    }

    // === 7) Total ===
    const totalSks    = [...byMk.values()].reduce((s, r) => s + r.sks, 0);
    const totalMk     = byMk.size;
    const totalIndeks = [...byMk.values()].reduce(
      (s, r) => s + (r.sks * getIndeks(r)), 0
    );

    // ✅ IPK SELALU dihitung dari data real transkrip (totalIndeks / totalSks)
    //    Tidak menggunakan mhs.ipk dari GetListMahasiswa (yang bisa tidak sync)
    const ipk = totalSks > 0 ? totalIndeks / totalSks : 0;

    // === IPK API ===
    // Prioritas 1: field IPK dari GetListMahasiswa (nilai yang tampil di Neo Feeder).
    // Prioritas 2 (fallback): hitung manual pakai gradePts(nilai_huruf) — metode "kode awal".
    // Fallback dipakai saat Feeder tidak mengirim field IPK untuk mahasiswa ini,
    // sehingga user tetap punya pembanding untuk mendeteksi selisih metode.
    let ipkApi = null;
    let ipkApiSource = null;
    let ipkApiIsFallback = false;

    const ipkApiCandidates = [
      mhs.ipk,
      mhs.ipk_akhir,
      mhs.ipk_kumulatif,
      mhs.indeks_prestasi_kumulatif,
      mhs.ips,
      biodata.ipk,
    ];
    const IPK_FIELD_NAMES = ['ipk', 'ipk_akhir', 'ipk_kumulatif', 'indeks_prestasi_kumulatif', 'ips', 'biodata.ipk'];

    for (let i = 0; i < ipkApiCandidates.length; i++) {
      const v = ipkApiCandidates[i];
      if (v !== null && v !== undefined && v !== '') {
        const n = parseFloat(v);
        if (Number.isFinite(n) && n >= 0) {   // ✅ izinkan IPK 0.00
          ipkApi = n;
          ipkApiSource = IPK_FIELD_NAMES[i];
          break;
        }
      }
    }

    // ✅ Fallback manual — "kode awal" pakai gradePts(huruf)
    if (ipkApi === null && totalSks > 0) {
      let totalMutu = 0;
      for (const r of byMk.values()) totalMutu += r.sks * gradePts(r.nilai_huruf);
      ipkApi = totalMutu / totalSks;
      ipkApiSource = 'manual gradePts (fallback)';
      ipkApiIsFallback = true;
    }

    // Diagnosa: hanya kalau benar-benar kosong (totalSks = 0)
    if (ipkApi === null && DEBUG_API) {
      console.warn(`[Bulk] ${nim}: IPK API & fallback tidak tersedia (totalSks = 0).`, {
        status_mhs: mhs.id_status_mahasiswa,
        ipk_raw: mhs.ipk,
      });
    }

    // === 8) Predikat ===
    const lulus = totalSks >= MIN_SKS_LULUS;
    const predikatDefault = lulus ? hitungPredikat(ipk) : '';

    // === 9) Judul Skripsi ===
    let judulSkripsi = '';
    try {
      const res = await api.call('GetListAnggotaAktivitasMahasiswa', {
        filter: `nim='${api._escSql(nim)}'`,
        limit: 100,
      });
      const arr = api.extractData(res) || [];
      const list = Array.isArray(arr) ? arr : [];

      let candidate = '';
      for (const a of list) {
        const judulAkt = String(a.judul || '').trim();
        const jenis = String(
          a.nama_jenis_aktivitas_mahasiswa ||
          a.jenis_aktivitas_nama ||
          a.nama_jenis_aktivitas || ''
        ).toLowerCase();
        const isSkripsi =
          jenis.includes('skripsi') ||
          jenis.includes('tugas akhir') ||
          jenis.includes('thesis');
        if (judulAkt && isSkripsi) { judulSkripsi = judulAkt; break; }
        if (!candidate && judulAkt) candidate = judulAkt;
      }
      if (!judulSkripsi && candidate) judulSkripsi = candidate;
    } catch (e) {
      if (DEBUG_API) console.warn(`[Bulk] Aktivitas ${nim}:`, e.message);
    }

    // === 10) Tahun masuk ===
    const rawTahun = mhs.nama_periode_masuk || mhs.id_periode || biodata.id_periode_masuk || '';
    const tahunRingkas = formatTahunMasuk(rawTahun);

    return {
      nim,
      nama:            mhs.nama_mahasiswa || biodata.nama_mahasiswa || '',
      tahunMasuk:      mhs.id_periode || biodata.id_periode_masuk || '',
      tahunMasukLabel: tahunRingkas || '',
      nik:             biodata.nik || '',
      jenisKelamin:    mhs.jenis_kelamin || biodata.jenis_kelamin || '',
      ttl:             fmtTTL(biodata.tempat_lahir || '', mhs.tanggal_lahir || biodata.tanggal_lahir || ''),
      prodi:           mhs.nama_program_studi || biodata.nama_program_studi || '',
      statusMhs:       mhs.id_status_mahasiswa || '', 
      totalSks,
      totalMk,
      totalIndeks,
      ipk,
      ipkApi,
      ipkApiSource,
      ipkApiIsFallback,
      predikatDefault,
      predikat: predikatDefault,
      predikatOverridden: false,
      judulSkripsi,
      mismatches,
      nilaiList,
      mapNilai: new Map(nilaiList.map(n => [n.kode_mk, n.nilai])),
    };
  }
  

  // ------------------------------------------------------------
  // Render tabel
  // ------------------------------------------------------------
  function renderTable() {
    const results = state.results;
    const allKode = state.allKodeMk;
    if (!results.length) {
      elTableWrapper.innerHTML = '<p class="text-sm text-gray-500">Tidak ada data.</p>';
      return;
    }

    // ✅ Filter di sini
      const filterMismatch = elFilterMismatch?.checked || false;
      const filterIpkBeda  = elFilterIpkBeda?.checked  || false;

      const filtered = results.filter(r => {
        if (filterMismatch && !(r.mismatches || []).length) return false;
        if (filterIpkBeda) {
          const ipkR = Number(r.ipk || 0);
          const ipkA = r.ipkApi !== null ? Number(r.ipkApi) : null;
          if (ipkA === null || r.ipkApiIsFallback) return false;
          if (Math.abs(ipkR - ipkA) <= 0.01) return false;
        }
        return true;
      });

      // ✅ Info di toolbar
      if (elFilterInfo) {
        elFilterInfo.textContent = (filterMismatch || filterIpkBeda)
          ? `${filtered.length} dari ${results.length} mahasiswa`
          : '';
      }

      // Kalau hasil filter kosong
      if (!filtered.length) {
        elTableWrapper.innerHTML = '<p class="text-sm text-gray-500 italic py-4">Tidak ada mahasiswa yang cocok dengan filter.</p>';
        return;
      }

    // ✅ baseCols & header konsisten, urutan = urutan render body
    const baseCols = [
      { key: 'no',       label: 'No',                title: '' },
      { key: 'nama',     label: 'Nama',              title: '' },
      { key: 'nim',      label: 'NIM',               title: '' },
      { key: 'tahun',    label: 'Tahun Masuk',       title: '' },
      { key: 'nik',      label: 'NIK',               title: '' },
      { key: 'lp',       label: 'L/P',               title: '' },
      { key: 'ttl',      label: 'Tempat, Tgl Lahir', title: '' },
      { key: 'prodi',    label: 'Program Studi',     title: '' },
      { key: 'sks',      label: 'Total SKS',         title: 'Total SKS dari MK unik (dedup)' },
      { key: 'mk',       label: 'Total MK',          title: 'Jumlah MK unik' },
      { key: 'indeks',   label: 'Total Indeks',      title: 'Σ (SKS × nilai_indeks) — pembilang IPK' },
      { key: 'ipk',      label: 'IPK (Real)',        title: 'IPK = Total Indeks ÷ Total SKS — dari data transkrip' },
      { key: 'ipkApi',   label: 'IPK API',           title: 'IPK dari GetListMahasiswa (pembanding)' },
      { key: 'predikat', label: 'Predikat',          title: '' },
      { key: 'judul',    label: 'Judul Skripsi',     title: '' },
    ];

    let html = `<table class="text-xs border-collapse" style="white-space: nowrap;">`;
    html += `<thead><tr class="bg-gray-100 dark:bg-gray-900">`;

    for (const c of baseCols) {
      const titleAttr = c.title ? ` title="${esc(c.title)}"` : '';
      html += `<th class="px-2 py-1 border dark:border-gray-600 text-left sticky left-0
                      bg-gray-100 dark:bg-gray-900 z-20 font-semibold"${titleAttr}>
        ${esc(c.label)}
      </th>`;
    }

    for (const kode of allKode) {
      html += `<th class="px-2 py-1 border dark:border-gray-600 text-center
              bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 font-semibold">
        ${esc(kode || '—')}
      </th>`;
    }
    html += `</tr></thead><tbody>`;

    filtered.forEach((r) => {
      const idx = results.indexOf(r);
      const lulus = bisaPredikat(r);
      const sksClass = lulus ? 'text-green-600 font-semibold' : 'text-red-600 font-semibold';

      // IPK Real & API
      const ipkReal         = Number(r.ipk || 0);
      const ipkApiVal       = (r.ipkApi !== null && r.ipkApi !== undefined) ? Number(r.ipkApi) : null;
      const ipkApiIsFallback = r.ipkApiIsFallback === true;

      // Jangan tanda ⚠ saat fallback — selisih wajar karena beda metode
      const ipkDiff = (ipkApiVal !== null && !ipkApiIsFallback)
        ? Math.abs(ipkReal - ipkApiVal)
        : 0;

      // Mismatch (huruf ≠ indeks)
      const hasMismatch = (r.mismatches || []).length > 0;
      const mismatchTooltip = hasMismatch
        ? `\n\n⚠ ${r.mismatches.length} MK dengan huruf ≠ indeks:\n` +
          r.mismatches.slice(0, 5).map(m =>
            `• ${m.kode_mk}: ${m.nilai_huruf} → indeks ${m.indeks_dipakai} (seharusnya ${m.indeks_dari_huruf})`
          ).join('\n') +
          (r.mismatches.length > 5 ? `\n… dan ${r.mismatches.length - 5} lagi` : '')
        : '';

      // IPK tooltip
      const ipkTitle =
        `IPK = Total Indeks ÷ Total SKS\n` +
        `= ${Number(r.totalIndeks || 0).toFixed(2)} ÷ ${r.totalSks}\n` +
        `= ${ipkReal.toFixed(4)}\n` +
        (ipkApiVal !== null
          ? `\nIPK API (GetListMahasiswa) = ${ipkApiVal.toFixed(2)}` +
            (ipkDiff > 0.01 ? `\n⚠ Beda ${ipkDiff.toFixed(2)} — data API tidak sync` : `\n✓ Sama`)
          : '');

      // IPK API tooltip
      let ipkApiTitle;
        if (ipkApiVal === null) {
          ipkApiTitle =
            `IPK API tidak tersedia.\n` +
            `Total SKS = 0 → tidak bisa hitung fallback.`;
        } else if (ipkApiIsFallback) {
          const diffFallback = Math.abs(ipkReal - ipkApiVal);
          ipkApiTitle =
            `IPK API (estimasi manual — fallback)\n\n` +
            `Field IPK tidak dikirim GetListMahasiswa untuk mahasiswa ini ` +
            `(status: ${r.statusMhs || 'aktif'}).\n` +
            `Nilai di bawah dihitung ulang memakai gradePts(nilai_huruf) — ` +
            `metode "kode awal".\n\n` +
            `IPK fallback   = ${ipkApiVal.toFixed(4)}\n` +
            `IPK Real       = ${ipkReal.toFixed(4)}\n` +
            (diffFallback > 0.01
              ? `\n⚠ Beda ${diffFallback.toFixed(4)} — nilai_indeks di Feeder ≠ gradePts(nilai_huruf).\n` +
                `Kemungkinan nilai_indeks tidak sync dengan huruf (mis. PG322 A- = 3.00).`
              : `\n✓ Sama dengan IPK Real`);
        } else {
          ipkApiTitle =
            `IPK dari API = ${ipkApiVal.toFixed(2)}` +
            ` (field: ${r.ipkApiSource || 'ipk'})` +
            (ipkDiff > 0.01
              ? `\n⚠ Beda ${ipkDiff.toFixed(2)} dari IPK Real — data Feeder tidak sync`
              : `\n✓ Sama dengan IPK Real`);
        }

      html += `<tr class="hover:bg-gray-50 dark:hover:bg-gray-900">`;
      html += `<td class="px-2 py-1 border dark:border-gray-600 sticky left-0 bg-white dark:bg-gray-800 z-10">${idx + 1}</td>`;
      html += `<td class="px-2 py-1 border dark:border-gray-600 sticky left-0 bg-white dark:bg-gray-800 z-10">${esc(r.nama)}</td>`;
      html += `<td class="px-2 py-1 border dark:border-gray-600 font-mono">${esc(r.nim)}</td>`;
      html += `<td class="px-2 py-1 border dark:border-gray-600">${esc(r.tahunMasukLabel || r.tahunMasuk)}</td>`;
      html += `<td class="px-2 py-1 border dark:border-gray-600 font-mono">${esc(r.nik)}</td>`;
      html += `<td class="px-2 py-1 border dark:border-gray-600 text-center">${esc(r.jenisKelamin)}</td>`;
      html += `<td class="px-2 py-1 border dark:border-gray-600">${esc(r.ttl)}</td>`;
      html += `<td class="px-2 py-1 border dark:border-gray-600">${esc(r.prodi)}</td>`;

      html += `<td class="px-2 py-1 border dark:border-gray-600 text-right ${sksClass}"
        title="${lulus ? 'Memenuhi syarat' : `Kurang ${MIN_SKS_LULUS - r.totalSks} SKS dari ${MIN_SKS_LULUS}`}">
        ${r.totalSks}
      </td>`;
      html += `<td class="px-2 py-1 border dark:border-gray-600 text-right">${r.totalMk}</td>`;

      html += `<td class="px-2 py-1 border dark:border-gray-600 text-right font-mono
        ${hasMismatch ? 'text-amber-600' : ''}"
        title="Σ (SKS × Indeks) — pembilang IPK${esc(mismatchTooltip)}">
        ${Number(r.totalIndeks || 0).toFixed(2)}
        ${hasMismatch ? `<span class="ml-1" title="Ada MK inkonsisten">⚠</span>` : ''}
      </td>`;

      // ✅ IPK Real
      html += `<td class="px-2 py-1 border dark:border-gray-600 text-right font-semibold
        ${ipkDiff > 0.01 ? 'text-amber-600' : ''}"
        title="${esc(ipkTitle)}">
        ${ipkReal.toFixed(2)}
        ${ipkDiff > 0.01 ? `<span class="ml-0.5" title="IPK API berbeda">⚠</span>` : ''}
      </td>`;

      // ✅ IPK API
      html += `<td class="px-2 py-1 border dark:border-gray-600 text-right
        ${ipkApiIsFallback ? 'text-gray-400 italic' : 'text-gray-500'}"
        title="${esc(ipkApiTitle)}">
        ${ipkApiVal !== null
          ? (ipkApiIsFallback ? `~${ipkApiVal.toFixed(2)}` : ipkApiVal.toFixed(2))
          : '—'}
      </td>`;

      // Predikat
      const colorClass = warnaPredikat(r.predikat);
      if (lulus) {
        const selectOptions = PREDIKAT_OPTIONS.map(opt => {
          const isSel = opt === r.predikat ? 'selected' : '';
          return `<option value="${esc(opt)}" ${isSel}>${esc(opt || '—')}</option>`;
        }).join('');
        html += `<td class="px-1 py-1 border dark:border-gray-600 text-center">
          <select data-predikat-index="${idx}"
            class="text-xs font-semibold px-1 py-0.5 border rounded dark:bg-gray-700 dark:border-gray-600 ${colorClass}">
            ${selectOptions}
          </select>
        </td>`;
      } else {
        html += `<td class="px-1 py-1 border dark:border-gray-600 text-center">
          <select disabled
            title="Tidak bisa diberi predikat: Total SKS ${r.totalSks} < ${MIN_SKS_LULUS}"
            class="text-xs font-semibold px-1 py-0.5 border rounded opacity-50 cursor-not-allowed dark:bg-gray-700 dark:border-gray-600 text-gray-400">
            <option>— (SKS kurang)</option>
          </select>
        </td>`;
      }

      html += `<td class="px-2 py-1 border dark:border-gray-600 max-w-xs truncate"
        title="${esc(r.judulSkripsi)}">${esc(r.judulSkripsi || '—')}</td>`;

      for (const kode of allKode) {
        const nilai = r.mapNilai.get(kode) || '';
        const cellClass = nilai
          ? 'text-center font-semibold'
          : 'text-center text-gray-300 dark:text-gray-600';
        html += `<td class="px-2 py-1 border dark:border-gray-600 ${cellClass}">${esc(nilai || '—')}</td>`;
      }
      html += `</tr>`;
    });

    html += `</tbody></table>`;
    elTableWrapper.innerHTML = html;
  }

  // ------------------------------------------------------------
  // Siapkan data AOA untuk export (dipakai CSV & Excel)
  // ------------------------------------------------------------
  function buildExportData() {
    const results = state.results;
    const allKode = state.allKodeMk;

    // ✅ Header & body konsisten: 16 kolom dasar + MK
    const baseHeaders = [
      'No', 'Nama', 'NIM', 'Tahun Masuk', 'NIK', 'L/P',
      'TTL', 'Prodi',
      'Total SKS', 'Total MK', 'Total Indeks',
      'IPK (Real)', 'IPK API', 'IPK API Source', 'Selisih IPK',
      'Predikat', 'Judul Skripsi', 'MK Mismatch',
    ];

    const headers = [...baseHeaders, ...allKode];

    const body = results.map((r, idx) => {
      // ✅ Definisikan di sini — JANGAN rely pada variabel dari renderTable
      const ipkReal   = Number(r.ipk || 0);
      const ipkApiVal = (r.ipkApi !== null && r.ipkApi !== undefined) ? Number(r.ipkApi) : null;
      const isFallback = r.ipkApiIsFallback === true;
      const selisih   = (ipkApiVal !== null && !isFallback)
        ? Math.abs(ipkReal - ipkApiVal)
        : null;

      const base = [
        idx + 1,
        r.nama,
        r.nim,
        r.tahunMasukLabel || r.tahunMasuk,
        r.nik,
        r.jenisKelamin,
        r.ttl,
        r.prodi,
        r.totalSks,
        r.totalMk,
        Number(r.totalIndeks || 0).toFixed(2),
        ipkReal.toFixed(2),                                 // IPK (Real)
        ipkApiVal !== null ? ipkApiVal.toFixed(2) : '—',    // IPK API
        r.ipkApiIsFallback ? 'manual (fallback)' : (r.ipkApiSource || '—'),
        selisih !== null ? selisih.toFixed(2) : '—',        // Selisih IPK
        bisaPredikat(r) ? (r.predikat || '') : '— (SKS kurang)',
        r.judulSkripsi,
        (r.mismatches || []).map(m =>
          `${m.kode_mk}:${m.nilai_huruf}→${m.indeks_dipakai}(hrs ${m.indeks_dari_huruf})`
        ).join('; '),
      ];
      const nilai = allKode.map(kode => r.mapNilai.get(kode) || '');
      return [...base, ...nilai];
    });

    return { headers, body, baseCount: baseHeaders.length, allKode };
  }

  // ------------------------------------------------------------
  // Export CSV
  // ------------------------------------------------------------
  function exportCsv() {
    if (!state.results.length) {
      showToast('Tidak ada data untuk di-export', 'warning');
      return;
    }
    const { headers, body } = buildExportData();
    const csvEsc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

    const csv = [
      headers.map(csvEsc).join(','),
      ...body.map(r => r.map(csvEsc).join(',')),
    ].join('\n');

    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `transkrip-lulus-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // ------------------------------------------------------------
  // Export Excel (.xlsx via SheetJS)
  // ------------------------------------------------------------
  function exportExcel() {
    if (!state.results.length) {
      showToast('Tidak ada data untuk di-export', 'warning');
      return;
    }

    if (typeof XLSX === 'undefined') {
      showToast('Library XLSX belum dimuat. Pastikan SheetJS dimuat di index.html.', 'error');
      return;
    }

    try {
      const { headers, body, allKode, baseCount  } = buildExportData();

      // AOA: 1 baris header + body
      const aoa = [headers, ...body];
      const ws = XLSX.utils.aoa_to_sheet(aoa);

      // Lebar kolom
      const colWidths = [];
      for (let c = 0; c < baseCount; c++) colWidths.push({ wch: 18 });
      for (let c = 0; c < allKode.length; c++) colWidths.push({ wch: 10 });
      ws['!cols'] = colWidths;

      // Freeze: 1 baris header + 3 kolom (No, Nama, NIM)
      ws['!freeze'] = 'D2';   // kolom D, baris 2

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Transkrip Lulus');

      XLSX.writeFile(wb, `transkrip-lulus-${new Date().toISOString().slice(0, 10)}.xlsx`);

      showToast('Export Excel berhasil', 'success');
    } catch (e) {
      console.error(e);
      showToast('Gagal export Excel: ' + e.message, 'error');
    }
  }

  
  // ------------------------------------------------------------
  // Event handlers
  // ------------------------------------------------------------
  elBtnProses.addEventListener('click', () => {
    const nims = parseNims(elNims.value);

    if (!nims.length) {
      showToast('Masukkan minimal 1 NIM', 'warning');
      elStatus.innerHTML = '<span class="text-amber-600">⚠️ Daftar NIM masih kosong.</span>';
      return;
    }

    const { valid, invalid } = validateNims(nims);

    if (invalid.length) {
      const contoh = invalid.slice(0, 5).map(s => `"${s}"`).join(', ');
      const sisa   = invalid.length > 5 ? ` dan ${invalid.length - 5} lainnya` : '';

      elStatus.innerHTML =
      `<div class="mt-2 p-2 rounded bg-red-50 dark:bg-red-900/20 text-xs text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800">` +
      `  ⛔ ${invalid.length} NIM tidak valid: ` +
      ` <strong> ${esc(contoh)}${esc(sisa)} </strong>. ` +
      `NIM harus <strong>10–15 karakter</strong>, hanya berisi <strong>huruf A–Z dan/atau angka 0–9</strong> ` +
      `(tanpa spasi atau karakter khusus).</span>`;
      `</div>`;

      showToast(
        ` Terdapat ${invalid.length} NIM tidak valid.`,
        'error'
      );
      return; //  jangan lanjut proses
    }

    processNims(valid);
  });

  elBtnExportXlsx.addEventListener('click', exportExcel);
  elBtnExportCsv.addEventListener('click', exportCsv);

  elBtnClear.addEventListener('click', () => {
    elNims.value = '';
    state.results = [];
    state.allKodeMk = [];
    elTableWrapper.innerHTML = '<p class="text-sm text-gray-500">Belum ada data. Masukkan NIM dan klik Proses.</p>';
    elStatus.innerHTML = '';
    elBtnExportXlsx.classList.add('hidden');
    elBtnExportCsv.classList.add('hidden');
  });

  elFilterMismatch.addEventListener('change', renderTable);
  elFilterIpkBeda.addEventListener('change', renderTable);

  // (opsional) bersihkan pesan error saat user mulai mengetik ulang
  elNims.addEventListener('input', () => {
    if (elStatus.querySelector('.text-red-500')) elStatus.innerHTML = '';
  });
}