// hitungTranskrip.js — Clean version
import { NeoFeederAPI } from './api.js';
import { DEBUG_API, STORAGE_KEYS } from './config.js';
import { Logger } from './logger.js';

/* ============================================================
 *  KONSTANTA
 * ============================================================ */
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
const STATUS_KELUAR = new Set(['L', 'D', 'M', 'K', 'W', '0', '1', '2', '3', '4', '5', '6']);

/* ============================================================
 *  HELPER
 * ============================================================ */
const normHuruf = (h) => String(h ?? '').trim().toUpperCase();
const gradeRank = (h) => GRADE_RANK[normHuruf(h)] ?? 0;
const gradePts  = (h) => GRADE_POINTS[normHuruf(h)] ?? 0;
const fmt       = (n, d = 2) => Number.isFinite(Number(n)) ? Number(n).toFixed(d) : '-';
const esc       = (v) => String(v ?? '')
  .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

function labelPeriode(idPeriode) {
  const s = String(idPeriode ?? '');
  if (s.length !== 5) return s || '—';
  const year = s.slice(0, 4);
  const sem = s.slice(4);
  const name = sem === '1' ? 'Ganjil' : sem === '2' ? 'Genap' : sem === '3' ? 'Pendek' : sem;
  return `${year} ${name}`;
}

function hitungSmtDiambil(idSemester, idPeriodeMasuk) {
  const s = String(idSemester || '');
  const e = String(idPeriodeMasuk || '');
  if (s.length < 5 || e.length < 5) return null;
  let semS = parseInt(s.slice(4), 10);
  const semE = parseInt(e.slice(4), 10);
  const yearS = parseInt(s.slice(0, 4), 10);
  const yearE = parseInt(e.slice(0, 4), 10);
  if ([semS, semE, yearS, yearE].some(isNaN)) return null;
  if (semS === 3) semS = 2;
  return Math.max(1, (yearS - yearE) * 2 + (semS - semE) + 1);
}

function hitungIPK(records) {
  let totalSKS = 0, totalMutu = 0, n = 0;
  for (const r of records || []) {
    const sks = parseFloat(r.sks_mata_kuliah) || 0;
    totalSKS  += sks;
    totalMutu += sks * gradePts(r.nilai_huruf);
    n++;
  }
  return { totalSKS, totalMutu, jumlahMK: n, ipk: totalSKS > 0 ? totalMutu / totalSKS : 0 };
}

function normalizeRaw(r, source, fallbackRegId, idPeriodeMasuk) {
  const out = {
    id_registrasi_mahasiswa: r.id_registrasi_mahasiswa || fallbackRegId,
    id_matkul: r.id_matkul || '',
    kode_mata_kuliah: '',
    nama_mata_kuliah: '',
    sks_mata_kuliah: 0,
    nilai_huruf: '',
    nilai_indeks: null,
    nilai_angka: null,
    smt_diambil: null,
    id_semester: '',
    id_kelas_kuliah: null,
    id_nilai_transfer: null,
    id_konversi_aktivitas: null,
    _source: source,
    _raw: r,
  };

  if (source === 'kelas') {
    out.kode_mata_kuliah = r.kode_mata_kuliah || '';
    out.nama_mata_kuliah = r.nama_mata_kuliah || '';
    out.sks_mata_kuliah  = parseFloat(r.sks_mata_kuliah) || 0;
    out.nilai_huruf      = r.nilai_huruf || '';
    out.nilai_indeks     = r.nilai_indeks ?? null;
    out.nilai_angka      = r.nilai_angka ?? null;
    out.id_semester      = r.id_semester || '';
    out.id_kelas_kuliah  = r.id_kelas_kuliah || null;

  } else if (source === 'transfer') {
    out.kode_mata_kuliah   = r.kode_matkul_diakui || r.kode_mata_kuliah || '';
    out.nama_mata_kuliah   = r.nama_mata_kuliah_diakui || r.nama_mata_kuliah || '';
    out.sks_mata_kuliah    = parseFloat(r.sks_mata_kuliah_diakui || r.sks_mata_kuliah) || 0;
    out.nilai_huruf        = r.nilai_huruf_diakui || r.nilai_huruf || '';
    out.nilai_angka        = r.nilai_angka_diakui ?? r.nilai_angka ?? null;
    out.nilai_indeks       = r.nilai_indeks ?? r.nilai_indeks_diakui ?? null;
    out.id_semester        = r.id_semester || '';
    out.id_nilai_transfer  = r.id_transfer || r.id_nilai_transfer || null;

    // ⚠️ WORKAROUND: server kadang taruh INDEKS di field nilai_angka,
    //    bukan nilai_angka asli 0-100. Deteksi: kalau angka 0..4 → itu indeks.
    const angkaNum = parseFloat(out.nilai_angka);
    if (Number.isFinite(angkaNum) && angkaNum >= 0 && angkaNum <= 4) {
      if (out.nilai_indeks == null) out.nilai_indeks = angkaNum;
      out.nilai_angka = null;   // kolom Angka → "—" (sesuai permintaan)
    }

    // ✅ Fallback: kalau masih null, derive indeks dari huruf
    if (out.nilai_indeks == null && out.nilai_huruf) {
      const pts = GRADE_POINTS[String(out.nilai_huruf).trim().toUpperCase()];
      if (pts !== undefined) out.nilai_indeks = pts;
    }
  } else if (source === 'konversi') {
    out.kode_mata_kuliah       = r.kode_mata_kuliah || r.kode_matkul || '';
    out.nama_mata_kuliah       = r.nama_mata_kuliah || '';
    out.sks_mata_kuliah        = parseFloat(r.sks_mata_kuliah) || 0;
    out.nilai_huruf            = r.nilai_huruf || '';
    out.nilai_indeks           = r.nilai_indeks ?? null;
    out.nilai_angka            = r.nilai_angka ?? null;
    out.id_semester            = r.id_semester || '';
    out.id_konversi_aktivitas  = r.id_konversi_aktivitas || null;
  }

  if (r.smt_diambil) {
    out.smt_diambil = String(r.smt_diambil);
  } else if (out.id_semester && idPeriodeMasuk) {
    out.smt_diambil = String(hitungSmtDiambil(out.id_semester, idPeriodeMasuk) || '');
  }
  return out;
}

function recKey(r) {
  return [
    r.id_matkul, r._source, r.smt_diambil || '',
    r.id_kelas_kuliah || r.id_nilai_transfer || r.id_konversi_aktivitas || '',
  ].join('|');
}

function dupKey(r) {
  const k = (r.kode_mata_kuliah || '').trim().toUpperCase();
  const n = (r.nama_mata_kuliah || '').trim().toUpperCase();
  if (k || n) return `${k}|${n}`;
  return `__id__${r.id_matkul}`;
}

/* ============================================================
 *  MAIN RENDER
 * ============================================================ */
export async function renderHitungTranskrip(container) {
  const api = new NeoFeederAPI();
  const logger = new Logger();

  const state = {
    allMhs: [],
    alumniMhsIds: new Set(),
    matched: [],
    selected: null,
    rawRecords: [],
    sortedRecords: [],
    transkripFinal: [],
    transkripMap: new Map(),
    userChecked: new Map(),
  };

  /* ---------------- Queue infra ---------------- */
  const _opQueue = [];
  let _opRunning = false;
  let _reloadTimer = null;

  function enqueueOp(fn) {
    return new Promise((resolve, reject) => {
      _opQueue.push({ fn, resolve, reject });
      if (!_opRunning) runQueue();
    });
  }

  async function runQueue() {
    if (_opRunning) return;
    _opRunning = true;
    while (_opQueue.length) {
      const { fn, resolve, reject } = _opQueue.shift();
      try { resolve(await fn()); }
      catch (e) { reject(e); }
    }
    _opRunning = false;
    scheduleReload(300);
  }

  function scheduleReload(delay = 300) {
    if (_reloadTimer) clearTimeout(_reloadTimer);
    _reloadTimer = setTimeout(async () => {
      _reloadTimer = null;
      await reloadTranskripOnly();
    }, delay);
  }

  /* ---------------- Payload builder ---------------- */
  function buildPayload(record) {
    const regId = state.selected?.regId || '';
    const payload = {
      id_registrasi_mahasiswa: regId,
      id_matkul:               record.id_matkul,
      smt_diambil:             Number(record.smt_diambil) || 1,
    };
    if (record.id_kelas_kuliah)            payload.id_kelas_kuliah        = record.id_kelas_kuliah;
    else if (record.id_nilai_transfer)     payload.id_nilai_transfer      = record.id_nilai_transfer;
    else if (record.id_konversi_aktivitas) payload.id_konversi_aktivitas = record.id_konversi_aktivitas;
    return payload;
  }

  /* ---------------- Auto insert ---------------- */
  async function autoInsert(record) {
    const regId = state.selected?.regId || '';
    const payload = buildPayload(record);

    if (record._matchStatus === 'winner' || record._finalRecord) {
      try {
        await api.deleteTranskripMahasiswa({
          id_registrasi_mahasiswa: regId,
          id_matkul:               record.id_matkul,
        });

        await new Promise(r => setTimeout(r, 800));
        const verify = await api.getTranskripMahasiswa({ id_registrasi_mahasiswa: regId }, true);
        const arr = Array.isArray(verify) ? verify : (verify?.data || []);
        const stillThere = arr.some(t => String(t.id_matkul) === String(record.id_matkul));

        if (stillThere) {
          await api.deleteTranskripMahasiswa({
            id_registrasi_mahasiswa: regId,
            id_matkul:               record.id_matkul,
          });
          await new Promise(r => setTimeout(r, 2000));
        }
      } catch (e) {
        if (!/112/.test(e.message)) {
          throw new Error(`Gagal hapus lama: ${e.message}`);
        }
      }
    }

    const res = await api.insertTranskripMahasiswa(payload);
    logger.log('success', `Insert ${record.kode_mata_kuliah} (${record.nilai_huruf}): OK`, res);
    return res;
  }

  /* ---------------- Auto delete ---------------- */
  async function autoDelete(record) {
    const regId = state.selected?.regId || '';

    if (record._matchStatus !== 'winner' && !record._finalRecord) {
      logger.log('info', `Skip delete ${record.kode_mata_kuliah}: belum ada di transkrip`);
      return { skipped: true };
    }

    try {
      const res = await api.deleteTranskripMahasiswa({
        id_registrasi_mahasiswa: regId,
        id_matkul:               record.id_matkul,
      });
      logger.log('success', `Delete ${record.kode_mata_kuliah}: OK`, res);
      return res;
    } catch (e) {
      if (/112/.test(e.message)) {
        logger.log('info', `Delete ${record.kode_mata_kuliah}: 112 → OK`);
        return { skipped: true };
      }
      throw e;
    }
  }

  /* ---------------- Reload transkrip only ---------------- */
  async function reloadTranskripOnly() {
    if (!state.selected) return;
    try {
      const resFinal = await api.getTranskripMahasiswa(
        { id_registrasi_mahasiswa: state.selected.regId }, true
      );
      state.transkripFinal = Array.isArray(resFinal) ? resFinal : (resFinal?.data || []);

      state.transkripMap.clear();
      for (const t of state.transkripFinal) {
        if (!state.transkripMap.has(t.id_matkul)) state.transkripMap.set(t.id_matkul, []);
        state.transkripMap.get(t.id_matkul).push(t);
      }

      analyzeRecords();
      renderTable();
    } catch (e) {
      logger.log('error', `Reload transkrip: ${e.message}`);
    }
  }

  /* ---------------- HTML ---------------- */
  container.innerHTML = `
    <h2 class="text-2xl font-bold mb-2">🧪 Hitung Transkrip Mahasiswa</h2>
    <p class="text-sm text-gray-500 mb-4">
      Data transkrip diambil real-time dari API.
      Untuk MK dobel (kode+nama sama), <b>hanya 1 yang tercentang</b> (nilai tertinggi)
      — kamu bisa uncheck manual. Centang = insert otomatis; uncheck = delete otomatis.
    </p>

    <div class="glass p-4 rounded-xl mb-4">
      <h3 class="font-semibold mb-2">🔍 Cari Mahasiswa</h3>
      <div class="flex gap-2 flex-wrap">
        <input id="ht-search" type="text" placeholder="Ketik NIM atau nama…"
               class="flex-1 min-w-[240px] px-3 py-1.5 text-sm border rounded-lg dark:bg-gray-700 dark:border-gray-600" />
        <button id="ht-btn-cari"
                class="px-4 py-1.5 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">
          Cari
        </button>
      </div>
      <div id="ht-search-result" class="mt-3 text-sm text-gray-500 italic">Belum ada pencarian.</div>
    </div>

    <div class="glass p-4 rounded-xl mb-4 hidden" id="ht-card">
      <div class="flex items-start justify-between flex-wrap gap-2 mb-3">
        <div>
          <h3 class="text-lg font-semibold" id="ht-name">—</h3>
          <p class="text-sm text-gray-500" id="ht-meta">—</p>
        </div>
        <div class="flex gap-2 items-center flex-wrap">
          <span id="ht-status" class="text-sm text-gray-500"></span>
          <button id="ht-btn-refresh"
                  class="px-3 py-1.5 text-sm bg-gray-200 dark:bg-gray-700 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600">
            🔄 Muat Ulang
          </button>
          <button id="ht-btn-excel"
                  class="px-3 py-1.5 text-sm bg-emerald-600 text-white rounded-lg hover:bg-emerald-700">
            📊 Export Excel
          </button>
          <button id="ht-btn-test-selected"
                  class="px-3 py-1.5 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50">
            🧪 Test Selected (<span id="ht-sel-count">0</span>)
          </button>
        </div>
      </div>

      <div id="ht-summary" class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-3"></div>

      <div id="ht-dup-card" class="hidden border-l-4 border-orange-500 bg-orange-50 dark:bg-orange-900/20 rounded-lg p-3 mb-3">
        <div class="flex items-center justify-between mb-2">
          <h4 class="font-semibold text-orange-700">⚠ Matakuliah Dobel (kode+nama sama)</h4>
          <button id="ht-dup-toggle" class="text-xs text-orange-700 hover:underline">Lihat daftar ▾</button>
        </div>
        <div class="grid grid-cols-3 gap-3">
          <div class="stat-card p-3">
            <div class="text-xs text-gray-500">MK Dobel</div>
            <div class="text-xl font-bold text-orange-600" id="ht-dup-mk">0</div>
          </div>
          <div class="stat-card p-3">
            <div class="text-xs text-gray-500">Total attempt</div>
            <div class="text-xl font-bold" id="ht-dup-attempts">0</div>
          </div>
          <div class="stat-card p-3">
            <div class="text-xs text-gray-500">Attempt berlebih</div>
            <div class="text-xl font-bold text-orange-600" id="ht-dup-extra">0</div>
          </div>
        </div>
        <div id="ht-dup-list" class="hidden mt-3 text-xs space-y-1 max-h-40 overflow-auto"></div>
      </div>

      <div class="overflow-auto max-h-[65vh] border rounded-lg">
        <table class="w-full text-sm">
          <thead class="bg-gray-100 dark:bg-gray-900 sticky top-0 z-10">
            <tr>
              <th class="px-2 py-2 text-left">No</th>
              <th class="px-2 py-2 text-left">Kode MK</th>
              <th class="px-2 py-2 text-left">Mata Kuliah</th>
              <th class="px-2 py-2 text-right">SKS</th>
              <th class="px-2 py-2 text-center">Angka</th>
              <th class="px-2 py-2 text-center">Huruf</th>
              <th class="px-2 py-2 text-center">Indeks</th>
              <th class="px-2 py-2 text-right">sks*Indeks</th>
              <th class="px-2 py-2 text-center">Sumber</th>
              <th class="px-2 py-2 text-center">Sem ke</th>
              <th class="px-2 py-2 text-center" style="width:36px;">
                <input type="checkbox" id="ht-select-all" class="rounded" title="Pilih semua" />
              </th>
              <th class="px-2 py-2 text-left">Catatan</th>
            </tr>
          </thead>
          <tbody id="ht-tbody">
            <tr><td colspan="12" class="text-center py-6 text-gray-400">Pilih mahasiswa dulu.</td></tr>
          </tbody>
        </table>
      </div>
      <p class="text-xs text-gray-500 mt-2">
        ⬤ <b>Centang</b> = insert otomatis · <b>Hapus centang</b> = delete otomatis.
      </p>
    </div>
  `;

  const $ = (sel) => container.querySelector(sel);
  const el = {
    search:      $('#ht-search'),
    btnCari:     $('#ht-btn-cari'),
    searchRes:   $('#ht-search-result'),
    card:        $('#ht-card'),
    name:        $('#ht-name'),
    meta:        $('#ht-meta'),
    status:      $('#ht-status'),
    btnRefresh:  $('#ht-btn-refresh'),
    btnExcel:    $('#ht-btn-excel'),
    btnTestSel:  $('#ht-btn-test-selected'),
    selCount:    $('#ht-sel-count'),
    summary:     $('#ht-summary'),
    dupCard:     $('#ht-dup-card'),
    dupToggle:   $('#ht-dup-toggle'),
    dupMk:       $('#ht-dup-mk'),
    dupAttempts: $('#ht-dup-attempts'),
    dupExtra:    $('#ht-dup-extra'),
    dupList:     $('#ht-dup-list'),
    selectAll:   $('#ht-select-all'),
    tbody:       $('#ht-tbody'),
  };

  const setStatus = (msg, isError = false) => {
    el.status.textContent = msg;
    el.status.className = 'text-sm ' + (isError ? 'text-red-500' : 'text-gray-500');
  };

  /* ---------------- Load mahasiswa + alumni ---------------- */
  async function loadAllMahasiswa() {
    try {
      const res = await api.getListMahasiswa();
      state.allMhs = Array.isArray(res) ? res : (res?.data || []);

      try {
        const alumni = await api.getDetailMahasiswaLulusDO();
        const arr = Array.isArray(alumni) ? alumni : (alumni?.data || []);
        state.alumniMhsIds.clear();
        for (const a of arr) {
          if (a.id_mahasiswa) state.alumniMhsIds.add(String(a.id_mahasiswa));
          if (!a.id_mahasiswa && a.nim) {
            const m = state.allMhs.find(x => String(x.nim) === String(a.nim));
            if (m?.id_mahasiswa) state.alumniMhsIds.add(String(m.id_mahasiswa));
          }
        }
      } catch (e) {
        console.warn('Gagal memuat daftar alumni:', e.message);
      }

      logger.log('info', `Mahasiswa siap: ${state.allMhs.length} (alumni: ${state.alumniMhsIds.size})`);
    } catch (e) {
      logger.log('error', `Gagal memuat mahasiswa: ${e.message}`);
    }
  }

  const getNim   = (m) => String(m.nim || m.nipd || '');
  const getNama  = (m) => m.nama_mahasiswa || '';
  const getProdi = (m) => m.nama_program_studi || '';

  function isMahasiswaAktif(m) {
    const mhsId = String(m.id_mahasiswa || '');
    if (mhsId && state.alumniMhsIds.has(mhsId)) return false;
    const status = String(m.id_status_mahasiswa ?? '').trim().toUpperCase();
    if (status && STATUS_KELUAR.has(status)) return false;
    return true;
  }

  /* ---------------- Search ---------------- */
  async function handleSearch() {
    const q = el.search.value.trim().toLowerCase();
    if (!q) { el.searchRes.innerHTML = 'Masukkan NIM/nama.'; return; }

    const cocok = state.allMhs.filter(m =>
      getNim(m).toLowerCase().includes(q) ||
      getNama(m).toLowerCase().includes(q)
    );
    state.matched = cocok.filter(isMahasiswaAktif);
    const alumni = cocok.filter(m => !isMahasiswaAktif(m));

    if (!state.matched.length && !alumni.length) {
      el.searchRes.innerHTML = `<span class="text-red-500">Tidak ada mahasiswa cocok.</span>`;
      return;
    }

    const renderList = (arr, disabled) => arr.slice(0, 30).map((m, i) => `
      <button ${disabled ? 'disabled' : ''}
              class="block w-full text-left px-3 py-1.5 rounded
                     ${disabled ? 'opacity-50 cursor-not-allowed' : 'hover:bg-gray-100 dark:hover:bg-gray-700'}"
              data-idx="${disabled ? '' : i}">
        <span class="font-mono text-xs">${esc(getNim(m) || '-')}</span>
        · ${esc(getNama(m) || '-')}
        <span class="text-xs text-gray-500">(${esc(getProdi(m) || '')})</span>
      </button>
    `).join('');

    let html = '';
    if (state.matched.length) {
      html += `
        <div class="text-sm mb-1"><b>${state.matched.length}</b> mahasiswa aktif:</div>
        <div class="space-y-1 max-h-48 overflow-auto mb-3" id="ht-list-aktif">
          ${renderList(state.matched, false)}
        </div>`;
    }
    if (alumni.length) {
      html += `
        <div class="text-sm mb-1 text-gray-500"><b>${alumni.length}</b> sudah keluar (tidak dihitung):</div>
        <div class="space-y-1 max-h-32 overflow-auto">${renderList(alumni, true)}</div>`;
    }
    el.searchRes.innerHTML = html;

    const listAktif = el.searchRes.querySelector('#ht-list-aktif');
    if (listAktif) {
      listAktif.querySelectorAll('button[data-idx]').forEach(btn => {
        const idx = parseInt(btn.getAttribute('data-idx'), 10);
        if (!isNaN(idx)) btn.addEventListener('click', () => selectMahasiswa(state.matched[idx]));
      });
    }

    if (state.matched.length === 1) selectMahasiswa(state.matched[0]);
  }

  /* ---------------- Select mahasiswa ---------------- */
  async function selectMahasiswa(m) {
    if (!m) return;
    if (!isMahasiswaAktif(m)) {
      setStatus('Mahasiswa sudah keluar — tidak bisa dihitung.', true);
      return;
    }

    el.card.classList.remove('hidden');
    el.name.textContent = getNama(m) || '-';
    el.meta.textContent = `NIM: ${getNim(m) || '-'} · ${getProdi(m) || '-'}`;
    el.summary.innerHTML = '';
    el.dupCard.classList.add('hidden');
    el.tbody.innerHTML = `<tr><td colspan="12" class="text-center py-6 text-gray-400">Memuat…</td></tr>`;
    setStatus('Mencari riwayat pendidikan…');

    const riwayat = await resolveRiwayat(m);
    if (!riwayat) {
      setStatus('Riwayat tidak ditemukan', true);
      return;
    }

    state.selected = {
      m,
      regId: riwayat.id_registrasi_mahasiswa,
      riwayat,
      idPeriodeMasuk: riwayat.id_periode_masuk || '',
    };
    state.userChecked.clear();

    el.meta.textContent =
      `NIM: ${getNim(m) || '-'} · ${getProdi(m) || '-'} · ` +
      `Periode masuk: ${labelPeriode(riwayat.id_periode_masuk)}`;

    await loadData();
  }

  async function resolveRiwayat(m) {
    try {
      const res = await api.call('GetListRiwayatPendidikanMahasiswa', {
        filter: `id_mahasiswa='${m.id_mahasiswa}'`, limit: 10,
      });
      const arr = api.extractData(res) || [];
      const sorted = arr.filter(r => r.id_registrasi_mahasiswa)
        .sort((a, b) => String(b.id_periode_masuk || '').localeCompare(String(a.id_periode_masuk || '')));
      return sorted[0] || null;
    } catch (e) {
      logger.log('error', `resolveRiwayat: ${e.message}`);
      return null;
    }
  }

  /* ---------------- Load raw + final ---------------- */
  async function loadData() {

    if (!state.selected) return;
    setStatus('Memuat raw + transkrip final…');
    el.btnRefresh.disabled = true;

    try {
      const { regId, m, idPeriodeMasuk } = state.selected;

      const [kelasR, transferR, konversiR] = await Promise.allSettled([
        api.getDetailNilaiPerkuliahanKelas({ id_registrasi_mahasiswa: regId }, true),
        api.getNilaiTransferPendidikanMahasiswa({ id_registrasi_mahasiswa: regId }, true),
        api.getListKonversiKampusMerdeka({ nim: m.nim }, true).catch(() => []),
      ]);

      const raw = [];
      if (kelasR.status === 'fulfilled' && Array.isArray(kelasR.value)) {
        kelasR.value.forEach(r => raw.push(normalizeRaw(r, 'kelas', regId, idPeriodeMasuk)));
      }
      if (transferR.status === 'fulfilled' && Array.isArray(transferR.value)) {
        transferR.value.forEach(r => raw.push(normalizeRaw(r, 'transfer', regId, idPeriodeMasuk)));
      }
      if (konversiR.status === 'fulfilled' && Array.isArray(konversiR.value)) {
        konversiR.value.forEach(r => raw.push(normalizeRaw(r, 'konversi', regId, idPeriodeMasuk)));
      }
      state.rawRecords = raw.filter(r => r.id_matkul);

      logger.log('info', `Raw: ${state.rawRecords.length} ` +
        `(kelas=${kelasR.value?.length || 0}, transfer=${transferR.value?.length || 0}, konversi=${konversiR.value?.length || 0})`);

      const resFinal = await api.getTranskripMahasiswa({ id_registrasi_mahasiswa: regId }, true);
      state.transkripFinal = Array.isArray(resFinal) ? resFinal : (resFinal?.data || []);

      state.transkripMap.clear();
      for (const t of state.transkripFinal) {
        if (!state.transkripMap.has(t.id_matkul)) state.transkripMap.set(t.id_matkul, []);
        state.transkripMap.get(t.id_matkul).push(t);
      }

      logger.log('info', `Transkrip final: ${state.transkripFinal.length}`);

      analyzeRecords();
      renderTable();
      setStatus(`✅ ${state.rawRecords.length} raw · ${state.transkripFinal.length} final`);
    } catch (e) {
      logger.log('error', `Gagal memuat: ${e.message}`);
      setStatus('Gagal: ' + e.message, true);
    } finally {
      el.btnRefresh.disabled = false;
    }
  }

  /* ---------------- Analyze ---------------- */
  function analyzeRecords() {
    const groups = new Map();
    for (const r of state.rawRecords) {
      const k = dupKey(r);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    }

    for (const [, arr] of groups) {
      const sorted = [...arr].sort((a, b) => gradeRank(b.nilai_huruf) - gradeRank(a.nilai_huruf));
      const winner = sorted[0];
      const isDup = arr.length > 1;
      for (const r of arr) {
        r._isDup = isDup;
        r._isWinner = r === winner;
        r._groupSize = arr.length;
      }
    }

    for (const r of state.rawRecords) {
      const finals = state.transkripMap.get(r.id_matkul) || [];
      if (!finals.length) {
        r._matchStatus = 'absent';
        r._finalRecord = null;
      } else {
        const exact = finals.find(f => {
          if (r.id_kelas_kuliah && f.id_kelas_kuliah) return r.id_kelas_kuliah === f.id_kelas_kuliah;
          if (r.id_nilai_transfer && f.id_nilai_transfer) return r.id_nilai_transfer === f.id_nilai_transfer;
          if (r.id_konversi_aktivitas && f.id_konversi_aktivitas) return r.id_konversi_aktivitas === f.id_konversi_aktivitas;
          return false;
        });
        if (exact) { r._matchStatus = 'winner'; r._finalRecord = exact; }
        else       { r._matchStatus = 'loser';  r._finalRecord = finals[0]; }
      }
    }

    state.sortedRecords = [...state.rawRecords].sort((a, b) => {
      const sa = parseInt(a.smt_diambil) || 0;
      const sb = parseInt(b.smt_diambil) || 0;
      if (sa !== sb) return sa - sb;
      return String(a.kode_mata_kuliah).localeCompare(String(b.kode_mata_kuliah));
    });
  }

  /* ---------------- IPK (dari transkrip final = state sebenarnya) ---------------- */
  function computeIPK() {
    // Hitung dari transkripFinal, BUKAN rawRecords —
    // supaya IPK update saat delete/insert ke transkrip.
    const byMk = new Map();
    for (const t of state.transkripFinal) {
      const key = String(t.id_matkul || '').trim();
      if (!key) continue;
      // Kalau ada duplikat (harusnya tidak), ambil huruf tertinggi
      const existing = byMk.get(key);
      if (!existing || gradeRank(t.nilai_huruf) > gradeRank(existing.nilai_huruf)) {
        byMk.set(key, t);
      }
    }
    return hitungIPK([...byMk.values()]);
  }

  /* ---------------- Default checked ---------------- */
  function defaultChecked(r) {
    if (r._isDup) return r._isWinner;
    return r._matchStatus === 'winner';
  }
  function isChecked(r) {
    const k = recKey(r);
    if (state.userChecked.has(k)) return state.userChecked.get(k);
    return defaultChecked(r);
  }

  /* ---------------- Render table ---------------- */
  function renderTable() {
    const ipk = computeIPK();

    if (!state.sortedRecords.length) {
      el.tbody.innerHTML = `<tr><td colspan="12" class="text-center py-6 text-gray-400">Tidak ada data raw.</td></tr>`;
      el.summary.innerHTML = '';
      el.dupCard.classList.add('hidden');
      el.selectAll.disabled = true;
      return;
    }

    let winners = 0, losers = 0, absents = 0;
    const dupGroups = new Map();

    el.tbody.innerHTML = state.sortedRecords.map((r, i) => {
      const checked = isChecked(r);
      const key = recKey(r);

      let rowBg = '', catatan = '';
      if (r._isDup) {
        if (r._isWinner) {
          catatan = `<span class="text-orange-600 font-semibold">★ Menang (${r._groupSize}×)</span>`;
          rowBg = 'bg-orange-50 dark:bg-orange-900/10';
          const gk = dupKey(r);
          if (!dupGroups.has(gk)) dupGroups.set(gk, { winner: r, all: [] });
          dupGroups.get(gk).all.push(r);
        } else {
          catatan = `<span class="text-gray-500">↓ Attempt kalah</span>`;
          rowBg = 'bg-gray-50 dark:bg-gray-800/30';
        }
        if (r._matchStatus === 'winner') catatan += ` · <span class="text-green-600">✓ Final</span>`;
        else if (r._matchStatus === 'loser') catatan += ` · <span class="text-yellow-600">Final: ${esc(r._finalRecord?.nilai_huruf)}</span>`;
        else catatan += ` · <span class="text-red-400">— Belum di transkrip</span>`;
      } else {
        if (r._matchStatus === 'winner') {
          catatan = `<span class="text-green-600">✓ Final</span>`;
          rowBg = 'bg-green-50 dark:bg-green-900/10';
          winners++;
        } else if (r._matchStatus === 'loser') {
          catatan = `<span class="text-orange-600">⚠ Kalah (final: ${esc(r._finalRecord?.nilai_huruf)})</span>`;
          rowBg = 'bg-orange-50 dark:bg-orange-900/10';
          losers++;
        } else {
          catatan = `<span class="text-red-500">— Tidak ada di transkrip</span>`;
          rowBg = 'bg-red-50 dark:bg-red-900/10';
          absents++;
        }
      }

      const srcLabel = r._source === 'kelas' ? '<span class="text-blue-600">Kelas</span>'
                     : r._source === 'transfer' ? '<span class="text-purple-600">Transfer</span>'
                     : r._source === 'konversi' ? '<span class="text-teal-600">Konversi</span>'
                     : '—';

      // Hitung nilai turunan sekali per baris
      const angkaVal   = parseFloat(r.nilai_angka);
      const indeksVal  = parseFloat(r.nilai_indeks);
      const sksVal     = parseFloat(r.sks_mata_kuliah) || 0;
      const angkaText  = Number.isFinite(angkaVal)  ? angkaVal.toFixed(2)  : '—';
      const indeksText = Number.isFinite(indeksVal) ? indeksVal.toFixed(2) : '—';
      const sksIndText = Number.isFinite(indeksVal) ? (sksVal * indeksVal).toFixed(2) : '—';

      return `
        <tr class="border-b border-gray-100 dark:border-gray-700 ${rowBg}">
          <td class="px-2 py-2 text-gray-500">${i + 1}</td>
          <td class="px-2 py-2 font-mono text-xs">${esc(r.kode_mata_kuliah || '-')}</td>
          <td class="px-2 py-2">${esc(r.nama_mata_kuliah || '-')}</td>
          <td class="px-2 py-2 text-right">${r.sks_mata_kuliah}</td>
          <td class="px-2 py-2 text-center text-xs">${angkaText}</td>
          <td class="px-2 py-2 text-center font-bold">${esc(r.nilai_huruf || '-')}</td>
          <td class="px-2 py-2 text-center text-xs">${indeksText}</td>
          <td class="px-2 py-2 text-right text-xs font-mono">${sksIndText}</td>
          <td class="px-2 py-2 text-center text-xs">${srcLabel}</td>
          <td class="px-2 py-2 text-center">${r.smt_diambil || '?'}</td>
          <td class="px-2 py-2 text-center">
            <input type="checkbox" class="ht-row-check rounded" ${checked ? 'checked' : ''}
                  data-key="${esc(key)}" data-idx="${i}" />
          </td>
          <td class="px-2 py-2 text-xs">${catatan}</td>
        </tr>`;
    }).join('');

    el.tbody.querySelectorAll('.ht-row-check').forEach(cb => {
      cb.addEventListener('change', () => handleToggle(cb));
    });

    const totalDupMk = dupGroups.size;
    el.summary.innerHTML = `
      <div class="stat-card p-3">
        <div class="text-xs text-gray-500">Total raw</div>
        <div class="text-xl font-bold">${state.sortedRecords.length}</div>
      </div>
      <div class="stat-card p-3">
        <div class="text-xs text-gray-500">MK unik</div>
        <div class="text-xl font-bold">${new Set(state.sortedRecords.map(r => dupKey(r))).size}</div>
      </div>
      <div class="stat-card p-3">
        <div class="text-xs text-gray-500">IPK</div>
        <div class="text-xl font-bold text-indigo-600">${fmt(ipk.ipk)}</div>
      </div>
      <div class="stat-card p-3">
        <div class="text-xs text-gray-500">Total SKS</div>
        <div class="text-xl font-bold">${ipk.totalSKS}</div>
      </div>
      <div class="stat-card p-3">
        <div class="text-xs text-gray-500">✓ Final</div>
        <div class="text-xl font-bold text-green-600">${winners}</div>
      </div>
      <div class="stat-card p-3">
        <div class="text-xs text-gray-500">— Belum ada</div>
        <div class="text-xl font-bold text-red-500">${absents}</div>
      </div>`;

    if (totalDupMk > 0) {
      el.dupCard.classList.remove('hidden');
      let totalAttempts = 0, extraAttempts = 0;
      for (const [, g] of dupGroups) {
        totalAttempts += g.all.length;
        extraAttempts += g.all.length - 1;
      }
      el.dupMk.textContent = totalDupMk;
      el.dupAttempts.textContent = totalAttempts;
      el.dupExtra.textContent = extraAttempts;

      const listHtml = [...dupGroups.entries()]
        .sort((a, b) => String(a[1].winner.kode_mata_kuliah).localeCompare(String(b[1].winner.kode_mata_kuliah)))
        .map(([, g]) => {
          const attempts = g.all.map(r => {
            const label = `${esc(r.nilai_huruf || '?')} | smt-${r.smt_diambil || '?'} (${r._source})`;
            return r._isWinner ? `<b class="text-green-600">${label}</b>` : `<span class="text-gray-500">${label}</span>`;
          }).join(' → ');
          return `
            <div class="flex items-start gap-2 border-b border-orange-200 dark:border-orange-800 py-1">
              <span class="font-mono text-xs w-16 flex-shrink-0">${esc(g.winner.kode_mata_kuliah)}</span>
              <span class="flex-1">${esc(g.winner.nama_mata_kuliah)}</span>
              <span class="text-xs">${attempts}</span>
            </div>`;
        }).join('');
      el.dupList.innerHTML = listHtml;
    } else {
      el.dupCard.classList.add('hidden');
    }

    updateSelectAllState();
    updateSelectedCount();
    el.selectAll.disabled = false;
  }

  /* ---------------- Select-all ---------------- */
  function updateSelectAllState() {
    const boxes = el.tbody.querySelectorAll('.ht-row-check');
    const total = boxes.length;
    const checked = [...boxes].filter(cb => cb.checked).length;
    el.selectAll.checked = total > 0 && checked === total;
    el.selectAll.indeterminate = checked > 0 && checked < total;
  }

  function updateSelectedCount() {
    const checked = el.tbody.querySelectorAll('.ht-row-check:checked').length;
    el.selCount.textContent = String(checked);
    el.btnTestSel.disabled = checked === 0;
  }

  el.selectAll.addEventListener('change', () => {
    const checked = el.selectAll.checked;
    el.tbody.querySelectorAll('.ht-row-check').forEach(cb => {
      cb.checked = checked;
      const key = cb.getAttribute('data-key');
      state.userChecked.set(key, checked);
    });
    updateSelectedCount();
  });

  /* ---------------- Toggle handler ---------------- */
  async function handleToggle(cb) {
    if (!state.selected) return;

    const key = cb.getAttribute('data-key');
    const idx = parseInt(cb.getAttribute('data-idx'), 10);
    const record = state.sortedRecords[idx];
    if (!record) return;

    const newChecked = cb.checked;
    const prevChecked = state.userChecked.has(key)
      ? state.userChecked.get(key)
      : defaultChecked(record);

    state.userChecked.set(key, newChecked);
    cb.disabled = true;
    const tr = cb.closest('tr');
    if (tr) tr.classList.add('opacity-50', 'pointer-events-none');

    try {
      await enqueueOp(async () => {
        if (newChecked) await autoInsert(record);
        else            await autoDelete(record);
      });
    } catch (e) {
      state.userChecked.set(key, prevChecked);
      if (cb.isConnected) cb.checked = prevChecked;
      logger.log('error', `${newChecked ? 'Insert' : 'Delete'} ${record.kode_mata_kuliah}: ${e.message}`);
    } finally {
      if (cb.isConnected) {
        cb.disabled = false;
        if (tr) tr.classList.remove('opacity-50', 'pointer-events-none');
      }
      updateSelectedCount();
      updateSelectAllState();
    }
  }

  /* ---------------- Test selected (batch) ---------------- */
  async function testSelected() {
    const checked = [];
    el.tbody.querySelectorAll('.ht-row-check:checked').forEach(cb => {
      const idx = parseInt(cb.getAttribute('data-idx'), 10);
      checked.push(state.sortedRecords[idx]);
    });
    if (!checked.length) { alert('Tidak ada yang dicentang.'); return; }

    if (!confirm(
      `Proses ${checked.length} record?\n\n` +
      checked.slice(0, 15).map(r =>
        `• ${r.kode_mata_kuliah} ${r.nama_mata_kuliah} (${r.nilai_huruf}@${r.smt_diambil}, ${r._source})`
      ).join('\n') + (checked.length > 15 ? `\n… dan ${checked.length - 15} lagi` : '')
    )) return;

    el.btnTestSel.disabled = true;
    let ok = 0, fail = 0;

    for (const r of checked) {
      const payload = buildPayload(r);
      try {
        await api.insertTranskripMahasiswa(payload);
        logger.log('success', `Batch ${r.kode_mata_kuliah}: OK`);
        ok++;
      } catch (e) {
        logger.log('error', `Batch ${r.kode_mata_kuliah}: ${e.message}`, { payload });
        fail++;
      }
    }

    setStatus(`✅ Batch: ${ok} OK, ${fail} gagal`);
    el.btnTestSel.disabled = false;
    await loadData();
  }

  /* ---------------- Export Excel ---------------- */
  // function exportExcel() {
  //   if (!state.selected || !state.sortedRecords.length) {
  //     alert('Pilih mahasiswa & tunggu data selesai dimuat');
  //     return;
  //   }
  //   if (typeof XLSX === 'undefined') {
  //     alert('Library XLSX belum dimuat. Pastikan SheetJS dimuat di index.html.');
  //     return;
  //   }

  //   try {
  //     const m = state.selected.m;
  //     const ipk = computeIPK();
  //     const wb = XLSX.utils.book_new();

  //     /* ---- Sheet 1: Detail per record ---- */
  //     const aoa = [];
  //     aoa.push(['NIM', m.nim || '', 'Nama', m.nama_mahasiswa || '']);
  //     aoa.push(['Program Studi', m.nama_program_studi || '']);
  //     aoa.push(['Periode Masuk', labelPeriode(state.selected.riwayat?.id_periode_masuk)]);
  //     aoa.push(['IPK', ipk.ipk.toFixed(2)]);
  //     aoa.push(['Total SKS', ipk.totalSKS]);
  //     aoa.push(['Total MK', ipk.jumlahMK]);
  //     aoa.push(['Digenerate', new Date().toLocaleString('id-ID')]);
  //     aoa.push([]);

  //     aoa.push([
  //       'No', 'Kode MK', 'Nama MK', 'SKS', 'Angka', 'Huruf', 'Indeks',
  //       'sks*Indeks', 'Sumber', 'Smt', 'Status', 'Final Huruf', 'Catatan'
  //     ]);

  //     const statusMap = {
  //       'winner': '✓ Final',
  //       'loser': '⚠ Kalah',
  //       'absent': '— Belum ada',
  //     };

  //     state.sortedRecords.forEach((r, i) => {
  //       const status = r._matchStatus || 'absent';
  //       const finalHuruf = r._finalRecord?.nilai_huruf || '-';
  //       let catatan = '';
  //       if (r._isDup) catatan = r._isWinner ? `★ Winner (${r._groupSize}×)` : `↓ Attempt kalah`;

  //       const angkaVal  = parseFloat(r.nilai_angka);
  //       const indeksVal = parseFloat(r.nilai_indeks);
  //       const sksVal    = parseFloat(r.sks_mata_kuliah) || 0;
  //       const angkaText = Number.isFinite(angkaVal)  ? angkaVal.toFixed(2)  : '-';
  //       const indeksText= Number.isFinite(indeksVal) ? indeksVal.toFixed(2) : '-';
  //       const sksIndText= Number.isFinite(indeksVal) ? (sksVal * indeksVal).toFixed(2) : '-';

  //       aoa.push([
  //         i + 1,
  //         r.kode_mata_kuliah || '-',
  //         r.nama_mata_kuliah || '-',
  //         r.sks_mata_kuliah,
  //         angkaText,
  //         r.nilai_huruf || '-',
  //         indeksText,
  //         sksIndText,
  //         r._source || '-',
  //         r.smt_diambil || '?',
  //         statusMap[status] || status,
  //         finalHuruf,
  //         catatan,
  //       ]);
  //     });

  //     const ws1 = XLSX.utils.aoa_to_sheet(aoa);
  //     ws1['!cols'] = [
  //       { wch: 5 }, { wch: 12 }, { wch: 35 }, { wch: 5 }, { wch: 8 }, { wch: 8 },
  //       { wch: 8 }, { wch: 10 }, { wch: 10 }, { wch: 5 }, { wch: 12 }, { wch: 10 }, { wch: 20 },
  //     ];

  //     XLSX.utils.book_append_sheet(wb, ws1, 'Detail');

  //     /* ---- Sheet 2: Per MK (winner only) ---- */
  //     const summaryAoa = [];
  //     summaryAoa.push(['NIM', m.nim || '', 'Nama', m.nama_mahasiswa || '']);
  //     summaryAoa.push(['IPK', ipk.ipk.toFixed(2), 'Total SKS', ipk.totalSKS]);
  //     summaryAoa.push([]);
  //     summaryAoa.push(['No', 'Kode MK', 'Nama MK', 'SKS', 'Smt', 'Nilai', 'Attempts', 'Sumber']);

  //     const groups = new Map();
  //     for (const r of state.rawRecords) {
  //       const k = dupKey(r);
  //       if (!groups.has(k)) groups.set(k, []);
  //       groups.get(k).push(r);
  //     }

  //     let no = 1;
  //     for (const [, arr] of groups) {
  //       const sorted = [...arr].sort((a, b) => gradeRank(b.nilai_huruf) - gradeRank(a.nilai_huruf));
  //       const winner = sorted[0];
  //       if (!winner) continue;

  //       summaryAoa.push([
  //         no++,
  //         winner.kode_mata_kuliah || '-',
  //         winner.nama_mata_kuliah || '-',
  //         winner.sks_mata_kuliah,
  //         winner.smt_diambil || '?',
  //         winner.nilai_huruf || '-',
  //         sorted.map(r => r.nilai_huruf || '?').join(' → '),
  //         winner._source || '-',
  //       ]);
  //     }

  //     const ws2 = XLSX.utils.aoa_to_sheet(summaryAoa);
  //     ws2['!cols'] = [
  //       { wch: 5 }, { wch: 12 }, { wch: 35 }, { wch: 5 }, { wch: 5 },
  //       { wch: 8 }, { wch: 25 }, { wch: 10 },
  //     ];
  //     XLSX.utils.book_append_sheet(wb, ws2, 'Per MK');

  //     const fname = `transkrip-${m.nim || m.id_mahasiswa}-${new Date().toISOString().slice(0, 10)}.xlsx`;
  //     XLSX.writeFile(wb, fname);
  //     logger.log('success', `Export Excel: ${fname}`);
  //   } catch (e) {
  //     logger.log('error', `Export Excel gagal: ${e.message}`);
  //     alert('Export gagal: ' + e.message);
  //   }
  // }

  /* ---------------- Export Excel (rapi dengan merge cell) ---------------- */
function exportExcel() {
  if (!state.selected || !state.sortedRecords.length) {
    alert('Pilih mahasiswa & tunggu data selesai dimuat');
    return;
  }
  if (typeof XLSX === 'undefined') {
    alert('Library XLSX belum dimuat. Pastikan SheetJS dimuat di index.html.');
    return;
  }

  try {
    const m = state.selected.m;
    const ipk = computeIPK();
    const wb = XLSX.utils.book_new();
    const genDate = new Date().toLocaleString('id-ID');

    // Nama PT untuk subtitle
    let namaPT = '';
    try {
      const profilPT = JSON.parse(localStorage.getItem(STORAGE_KEYS.PROFIL_PT) || '{}');
      namaPT = profilPT.nama_perguruan_tinggi || '';
    } catch {}
    const subtitle = namaPT || 'Transkrip Akademik';

    /* =====================================================
     * SHEET 1 — Detail Transkrip (13 kolom A..M)
     * ===================================================== */
    const C = 13;
    const FILLER = (n) => Array(n).fill('');
    const aoa = [];

    // r0: TITLE (merge A:M)
    aoa.push(['TRANSKRIP NILAI MAHASISWA', ...FILLER(C - 1)]);
    // r1: SUBTITLE (merge A:M)
    aoa.push([subtitle, ...FILLER(C - 1)]);
    // r2: spacer
    aoa.push([]);

    // r3: NIM(0) | value(1-2) | Nama(3) | value(4-6) | Prodi(7) | value(8-12)
    aoa.push([
      'NIM', m.nim || '-', '',
      'Nama', m.nama_mahasiswa || '-', '', '',
      'Prodi', m.nama_program_studi || '-', '', '', '', '',
    ]);

    // r4: Periode(0) | value(1-2) | IPK(3) | value(4) | SKS(5) | value(6) | MK(7) | value(8) | Gen(9) | value(10-12)
    aoa.push([
      'Periode Masuk', labelPeriode(state.selected.riwayat?.id_periode_masuk), '',
      'IPK', ipk.ipk.toFixed(2),
      'Total SKS', ipk.totalSKS,
      'Total MK', ipk.jumlahMK,
      'Digenerate', genDate, '', '',
    ]);

    // r5: spacer
    aoa.push([]);

    // r6: SECTION HEADER (merge A:M)
    aoa.push(['DETAIL MATA KULIAH', ...FILLER(C - 1)]);

    // r7: grouped header TOP
    aoa.push([
      'No', 'Mata Kuliah', '', 'SKS', 'Nilai', '', '',
      'SKS*Indeks', 'Sumber', 'Sem', 'Status', '', 'Catatan',
    ]);
    // r8: grouped header BOTTOM
    aoa.push([
      '', 'Kode MK', 'Nama MK', '',
      'Angka', 'Huruf', 'Indeks', '',
      '', '', 'Match', 'Final', '',
    ]);

    // r9+: data
    const statusMap = {
      'winner': '✓ Final',
      'loser': '⚠ Kalah',
      'absent': '— Belum ada',
    };

    state.sortedRecords.forEach((r, i) => {
      const status = r._matchStatus || 'absent';
      const finalHuruf = r._finalRecord?.nilai_huruf || '-';
      let catatan = '';
      if (r._isDup) catatan = r._isWinner ? `★ Winner (${r._groupSize}×)` : `↓ Attempt kalah`;

      const angkaVal  = parseFloat(r.nilai_angka);
      const indeksVal = parseFloat(r.nilai_indeks);
      const sksVal    = parseFloat(r.sks_mata_kuliah) || 0;
      const angkaText = Number.isFinite(angkaVal)  ? angkaVal.toFixed(2)  : '-';
      const indeksText= Number.isFinite(indeksVal) ? indeksVal.toFixed(2) : '-';
      const sksIndText= Number.isFinite(indeksVal) ? (sksVal * indeksVal).toFixed(2) : '-';

      aoa.push([
        i + 1,
        r.kode_mata_kuliah || '-',
        r.nama_mata_kuliah || '-',
        r.sks_mata_kuliah,
        angkaText,
        r.nilai_huruf || '-',
        indeksText,
        sksIndText,
        r._source || '-',
        r.smt_diambil || '?',
        statusMap[status] || status,
        finalHuruf,
        catatan,
      ]);
    });

    // r(total): TOTAL (merge A:M)
    const totalRow1 = aoa.length;
    aoa.push([
      `TOTAL: ${ipk.totalSKS} SKS · ${ipk.jumlahMK} Mata Kuliah · IPK ${ipk.ipk.toFixed(2)}`,
      ...FILLER(C - 1),
    ]);

    const ws1 = XLSX.utils.aoa_to_sheet(aoa);
    ws1['!cols'] = [
      { wch: 5 },   { wch: 12 }, { wch: 40 }, { wch: 5 },
      { wch: 8 },   { wch: 8 },  { wch: 8 },  { wch: 11 },
      { wch: 10 },  { wch: 5 },  { wch: 12 }, { wch: 10 }, { wch: 24 },
    ];
    ws1['!rows'] = [
      { hpt: 28 },  // title
      { hpt: 16 },  // subtitle
      { hpt: 6 },   // spacer
      { hpt: 20 },  // identitas 1
      { hpt: 20 },  // identitas 2
      { hpt: 6 },   // spacer
      { hpt: 22 },  // section header
    ];
    ws1['!merges'] = [
      // Title & subtitle
      { s: { r: 0, c: 0 }, e: { r: 0, c: 12 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 12 } },
      // Identitas r3
      { s: { r: 3, c: 1 }, e: { r: 3, c: 2 } },   // NIM value
      { s: { r: 3, c: 4 }, e: { r: 3, c: 6 } },   // Nama value
      { s: { r: 3, c: 8 }, e: { r: 3, c: 12 } },  // Prodi value
      // Identitas r4
      { s: { r: 4, c: 1 }, e: { r: 4, c: 2 } },   // Periode value
      { s: { r: 4, c: 10 }, e: { r: 4, c: 12 } }, // Digenerate value
      // Section header
      { s: { r: 6, c: 0 }, e: { r: 6, c: 12 } },
      // Grouped header
      { s: { r: 7, c: 0 }, e: { r: 8, c: 0 } },   // No (2 rows)
      { s: { r: 7, c: 1 }, e: { r: 7, c: 2 } },   // Mata Kuliah (2 cols)
      { s: { r: 7, c: 3 }, e: { r: 8, c: 3 } },   // SKS
      { s: { r: 7, c: 4 }, e: { r: 7, c: 6 } },   // Nilai (3 cols)
      { s: { r: 7, c: 7 }, e: { r: 8, c: 7 } },   // sks*Indeks
      { s: { r: 7, c: 8 }, e: { r: 8, c: 8 } },   // Sumber
      { s: { r: 7, c: 9 }, e: { r: 8, c: 9 } },   // Sem
      { s: { r: 7, c: 10 }, e: { r: 7, c: 11 } }, // Status (2 cols)
      { s: { r: 7, c: 12 }, e: { r: 8, c: 12 } }, // Catatan
      // Total row
      { s: { r: totalRow1, c: 0 }, e: { r: totalRow1, c: 12 } },
    ];
    XLSX.utils.book_append_sheet(wb, ws1, 'Detail Transkrip');

    /* =====================================================
     * SHEET 2 — Ringkasan per MK (8 kolom A..H)
     * ===================================================== */
    const groups = new Map();
    for (const r of state.rawRecords) {
      const k = dupKey(r);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    }
    const winners = [];
    for (const [, arr] of groups) {
      const sorted = [...arr].sort((a, b) => gradeRank(b.nilai_huruf) - gradeRank(a.nilai_huruf));
      if (sorted[0]) winners.push({ winner: sorted[0], attempts: sorted });
    }
    winners.sort((a, b) =>
      String(a.winner.kode_mata_kuliah).localeCompare(String(b.winner.kode_mata_kuliah))
    );

    const C2 = 8;
    const aoa2 = [];

    // r0 title
    aoa2.push(['RINGKASAN PER MATA KULIAH (NILAI TERBAIK)', ...FILLER(C2 - 1)]);
    // r1 subtitle
    aoa2.push([subtitle, ...FILLER(C2 - 1)]);
    // r2 spacer
    aoa2.push([]);
    // r3: NIM(0) | value(1-2) | Nama(3) | value(4-7)
    aoa2.push(['NIM', m.nim || '-', '', 'Nama', m.nama_mahasiswa || '-', '', '', '']);
    // r4: IPK | value | SKS | value | MK | value | Gen | value
    aoa2.push([
      'IPK', ipk.ipk.toFixed(2),
      'Total SKS', ipk.totalSKS,
      'Total MK', ipk.jumlahMK,
      'Digenerate', genDate,
    ]);
    // r5 spacer
    aoa2.push([]);
    // r6 header (single row)
    aoa2.push(['No', 'Kode MK', 'Nama MK', 'SKS', 'Smt', 'Nilai', 'Attempts', 'Sumber']);
    // r7+ data
    winners.forEach((w, i) => {
      const win = w.winner;
      aoa2.push([
        i + 1,
        win.kode_mata_kuliah || '-',
        win.nama_mata_kuliah || '-',
        win.sks_mata_kuliah,
        win.smt_diambil || '?',
        win.nilai_huruf || '-',
        w.attempts.map(x => x.nilai_huruf || '?').join(' → '),
        win._source || '-',
      ]);
    });
    // Total row
    const totalRow2 = aoa2.length;
    aoa2.push([
      `TOTAL: ${winners.length} Mata Kuliah · ${ipk.totalSKS} SKS · IPK ${ipk.ipk.toFixed(2)}`,
      ...FILLER(C2 - 1),
    ]);

    const ws2 = XLSX.utils.aoa_to_sheet(aoa2);
    ws2['!cols'] = [
      { wch: 5 }, { wch: 12 }, { wch: 40 }, { wch: 5 },
      { wch: 5 }, { wch: 8 },  { wch: 28 }, { wch: 10 },
    ];
    ws2['!rows'] = [
      { hpt: 28 }, { hpt: 16 }, { hpt: 6 }, { hpt: 20 }, { hpt: 20 }, { hpt: 6 }, { hpt: 22 },
    ];
    ws2['!merges'] = [
      // Title & subtitle
      { s: { r: 0, c: 0 }, e: { r: 0, c: 7 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 7 } },
      // Identitas r3
      { s: { r: 3, c: 1 }, e: { r: 3, c: 2 } },   // NIM value
      { s: { r: 3, c: 4 }, e: { r: 3, c: 7 } },   // Nama value
      // Total
      { s: { r: totalRow2, c: 0 }, e: { r: totalRow2, c: 7 } },
    ];
    XLSX.utils.book_append_sheet(wb, ws2, 'Ringkasan per MK');

    /* Save */
    const fname = `transkrip-${m.nim || m.id_mahasiswa}-${new Date().toISOString().slice(0, 10)}.xlsx`;
    XLSX.writeFile(wb, fname);
    logger.log('success', `Export Excel: ${fname}`);
  } catch (e) {
    logger.log('error', `Export Excel gagal: ${e.message}`);
    console.error('[Export Excel] Error:', e);
    alert('Export gagal: ' + e.message);
  }
}

  /* ---------------- Bindings ---------------- */
  el.btnCari.addEventListener('click', handleSearch);
  el.search.addEventListener('keydown', (e) => { if (e.key === 'Enter') handleSearch(); });
  el.btnRefresh.addEventListener('click', () => {
    if (state.selected) { state.userChecked.clear(); loadData(); }
  });
  el.btnExcel.addEventListener('click', exportExcel);
  el.btnTestSel.addEventListener('click', testSelected);
  el.dupToggle.addEventListener('click', () => {
    el.dupList.classList.toggle('hidden');
    el.dupToggle.textContent = el.dupList.classList.contains('hidden') ? 'Lihat daftar ▾' : 'Sembunyikan ▴';
  });

  /* ---------------- Start ---------------- */
  await loadAllMahasiswa();
}