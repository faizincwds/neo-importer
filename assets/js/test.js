// test.js
import { NeoFeederAPI } from './api.js';
import { Logger } from './logger.js';
import { DEBUG_API } from './config.js';

/* ============================================================
 *  HELPERS
 * ============================================================ */
const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (n, d = 2) => Number.isFinite(Number(n)) ? Number(n).toFixed(d) : '-';
const normHuruf = (h) => String(h ?? '').trim().toUpperCase();

const GRADE_RANK = {
  'A': 12, 'A-': 11, 'B+': 10, 'B': 9, 'B-': 8,
  'C+': 7, 'C': 6, 'C-': 5, 'D': 2, 'E': 1,
};
const gradeRank = (h) => GRADE_RANK[normHuruf(h)] ?? 0;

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
    out.id_semester        = r.id_semester || '';
    out.id_nilai_transfer  = r.id_transfer || r.id_nilai_transfer || null;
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

/** Kunci unik per raw record (untuk tracking user toggle). */
function recKey(r) {
  return [
    r.id_matkul,
    r._source,
    r.smt_diambil || '',
    r.id_kelas_kuliah || r.id_nilai_transfer || r.id_konversi_aktivitas || '',
  ].join('|');
}

/** Grup key berdasarkan kode+nama (fallback id_matkul). */
function dupKey(r) {
  const k = (r.kode_mata_kuliah || '').trim().toUpperCase();
  const n = (r.nama_mata_kuliah || '').trim().toUpperCase();
  if (k || n) return `${k}|${n}`;
  return `__id__${r.id_matkul}`;
}

/* ============================================================
 *  MAIN
 * ============================================================ */
export async function renderTestInsert(container) {
  const api = new NeoFeederAPI();
  const logger = new Logger();

  const state = {
    allMhs: [],
    matched: [],
    selected: null,
    rawRecords: [],
    sortedRecords: [],
    transkripFinal: [],
    transkripMap: new Map(),
    userChecked: new Map(),   // recKey -> boolean (override user)
  };

    /* ---------------- Queue & debounce infra ---------------- */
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
      try {
        resolve(await fn());
      } catch (e) {
        reject(e);
      }
    }
    _opRunning = false;
    scheduleReload(300);   // 1× reload setelah queue kosong
  }

  function scheduleReload(delay = 300) {
    if (_reloadTimer) clearTimeout(_reloadTimer);
    _reloadTimer = setTimeout(async () => {
      _reloadTimer = null;
      await reloadTranskripOnly();
    }, delay);
  }

  /** Bangun payload insert dari record raw. */
  function buildPayload(record) {
    const regId = state.selected?.regId || '';
    const payload = {
      id_registrasi_mahasiswa: regId,
      id_matkul:               record.id_matkul,
      smt_diambil:             Number(record.smt_diambil) || 1,
    };
    if (record.id_kelas_kuliah)          payload.id_kelas_kuliah        = record.id_kelas_kuliah;
    else if (record.id_nilai_transfer)   payload.id_nilai_transfer      = record.id_nilai_transfer;
    else if (record.id_konversi_aktivitas) payload.id_konversi_aktivitas = record.id_konversi_aktivitas;
    return payload;
  }

  /** Insert otomatis — hapus dulu jika sudah ada, lalu insert. */
  async function autoInsert(record) {
  const regId = state.selected?.regId || '';
  const payload = buildPayload(record);

  if (DEBUG_API) {
    console.log(`[AutoInsert] ${record.kode_mata_kuliah} payload:`, JSON.parse(JSON.stringify(payload)));
    console.log(`[AutoInsert] matchStatus=${record._matchStatus}, hasFinal=${!!record._finalRecord}`);
  }

  // Kalau record saat ini ada di transkrip → hapus dulu
  if (record._matchStatus === 'winner' || record._finalRecord) {
    try {
      await api.deleteTranskripMahasiswa({
        id_registrasi_mahasiswa: regId,
        id_matkul:               record.id_matkul,
      });
      addLog('info', `Hapus lama: ${record.kode_mata_kuliah}`);

      // ⏳ Verifikasi delete benar-benar menghilangkan record
      await new Promise(r => setTimeout(r, 800));
      const verify = await api.getTranskripMahasiswa(
        { id_registrasi_mahasiswa: regId },
        true  // force refresh
      );
      const arr = Array.isArray(verify) ? verify : (verify?.data || []);
      const stillThere = arr.some(t => String(t.id_matkul) === String(record.id_matkul));

      if (stillThere) {
        addLog('warning', `Delete belum efektif — coba delete ulang + tunggu 2s`);
        await api.deleteTranskripMahasiswa({
          id_registrasi_mahasiswa: regId,
          id_matkul:               record.id_matkul,
        });
        await new Promise(r => setTimeout(r, 2000));
      } else {
        addLog('info', `✓ Verifikasi: record sudah hilang dari transkrip`);
      }
    } catch (e) {
      if (!/112/.test(e.message)) {
        throw new Error(`Gagal hapus lama: ${e.message}`);
      }
    }
  }

  // Insert dengan retry (sudah ada di api.js)
  const res = await api.insertTranskripMahasiswa(payload);
  addLog('success', `Insert ${record.kode_mata_kuliah} (${record.nilai_huruf}): OK`, res);
  return res;
}

  /** Delete otomatis — skip kalau memang belum ada di transkrip. */
  async function autoDelete(record) {
    const regId = state.selected?.regId || '';

    if (record._matchStatus !== 'winner' && !record._finalRecord) {
      addLog('info', `Skip delete ${record.kode_mata_kuliah}: belum ada di transkrip`);
      return { skipped: true };
    }

    try {
      const res = await api.deleteTranskripMahasiswa({
        id_registrasi_mahasiswa: regId,
        id_matkul:               record.id_matkul,
      });
      addLog('success', `Delete ${record.kode_mata_kuliah}: OK`, res);
      return res;
    } catch (e) {
      if (/112/.test(e.message)) {
        addLog('info', `Delete ${record.kode_mata_kuliah}: 112 (belum ada) → OK`);
        return { skipped: true };
      }
      throw e;
    }
  }

  /** Reload hanya transkrip final (tanpa fetch ulang raw). Cepat & cukup. */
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
      addLog('info', `Reload: ${state.transkripFinal.length} transkrip final`);
    } catch (e) {
      addLog('error', `Reload transkrip: ${e.message}`);
    }
  }

  /* ---------------- HTML ---------------- */
  container.innerHTML = `
    <h2 class="text-2xl font-bold mb-2">🧪 Test Insert Transkrip</h2>
    <p class="text-sm text-gray-500 mb-4">
      Data mahasiswa &amp; transkrip diambil real-time dari API.
      Untuk MK dobel (kode+nama sama), <b>hanya 1 yang tercentang</b> (nilai tertinggi)
      — kamu bisa uncheck manual.
    </p>

    <div class="glass p-4 rounded-xl mb-4">
      <h3 class="font-semibold mb-2">🔍 Cari Mahasiswa</h3>
      <div class="flex gap-2 flex-wrap">
        <input id="ti-search" type="text" placeholder="Ketik NIM atau nama…"
               class="flex-1 min-w-[240px] px-3 py-1.5 text-sm border rounded-lg dark:bg-gray-700 dark:border-gray-600" />
        <button id="ti-btn-cari"
                class="px-4 py-1.5 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">
          Cari
        </button>
      </div>
      <div id="ti-search-result" class="mt-3 text-sm text-gray-500 italic">Belum ada pencarian.</div>
    </div>

    <div class="glass p-4 rounded-xl mb-4 hidden" id="ti-card">
      <div class="flex items-start justify-between flex-wrap gap-2 mb-3">
        <div>
          <h3 class="text-lg font-semibold" id="ti-name">—</h3>
          <p class="text-sm text-gray-500" id="ti-meta">—</p>
        </div>
        <div class="flex gap-2 items-center flex-wrap">
          <label class="text-xs flex items-center gap-1 cursor-pointer select-none">
            <input type="checkbox" id="ti-dryrun" class="rounded" />
            <span class="text-gray-600">Dry-run</span>
          </label>
          <span id="ti-status" class="text-sm text-gray-500"></span>
          <button id="ti-btn-refresh"
                  class="px-3 py-1.5 text-sm bg-gray-200 dark:bg-gray-700 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600">
            🔄 Refresh
          </button>
          <button id="ti-btn-test-selected"
                  class="px-3 py-1.5 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50">
            🧪 Test Selected (<span id="ti-sel-count">0</span>)
          </button>
        </div>
      </div>

      <!-- Ringkasan utama -->
      <div id="ti-summary" class="grid grid-cols-2 md:grid-cols-5 gap-3 mb-3"></div>

      <!-- Ringkasan MK dobel (muncul hanya kalau ada) -->
      <div id="ti-dup-card" class="hidden border-l-4 border-orange-500 bg-orange-50 dark:bg-orange-900/20 rounded-lg p-3 mb-3">
        <div class="flex items-center justify-between mb-2">
          <h4 class="font-semibold text-orange-700">⚠ Matakuliah Dobel (kode+nama sama)</h4>
          <button id="ti-dup-toggle" class="text-xs text-orange-700 hover:underline">Lihat daftar ▾</button>
        </div>
        <div class="grid grid-cols-3 gap-3">
          <div class="stat-card p-3">
            <div class="text-xs text-gray-500">MK Dobel</div>
            <div class="text-xl font-bold text-orange-600" id="ti-dup-mk">0</div>
          </div>
          <div class="stat-card p-3">
            <div class="text-xs text-gray-500">Total attempt</div>
            <div class="text-xl font-bold" id="ti-dup-attempts">0</div>
          </div>
          <div class="stat-card p-3">
            <div class="text-xs text-gray-500">Attempt berlebih</div>
            <div class="text-xl font-bold text-orange-600" id="ti-dup-extra">0</div>
          </div>
        </div>
        <div id="ti-dup-list" class="hidden mt-3 text-xs space-y-1 max-h-40 overflow-auto"></div>
      </div>

      <div class="overflow-auto max-h-[65vh] border rounded-lg">
        <table class="w-full text-sm">
          <thead class="bg-gray-100 dark:bg-gray-900 sticky top-0 z-10">
            <tr>
              <th class="px-2 py-2 text-left">No</th>
              <th class="px-2 py-2 text-left">Kode MK</th>
              <th class="px-2 py-2 text-left">Mata Kuliah</th>
              <th class="px-2 py-2 text-right">SKS</th>
              <th class="px-2 py-2 text-center">Sem ke</th>
              <th class="px-2 py-2 text-center" style="width:36px;">
                <input type="checkbox" id="ti-select-all" class="rounded" title="Pilih semua" />
              </th>
              <th class="px-2 py-2 text-center">Huruf</th>
              <th class="px-2 py-2 text-center">Indeks</th>
              <th class="px-2 py-2 text-center">Sumber</th>
              <th class="px-2 py-2 text-left">Catatan</th>
              <th class="px-2 py-2 text-center">Aksi</th>
            </tr>
          </thead>
          <tbody id="ti-tbody">
            <tr><td colspan="11" class="text-center py-6 text-gray-400">Pilih mahasiswa dulu.</td></tr>
          </tbody>
        </table>
      </div>
      <p class="text-xs text-gray-500 mt-2">
        ⬤ <b>Centang</b> = insert otomatis ke transkrip ·
        <b>Hapus centang</b> = delete otomatis dari transkrip.
        Klik <b>Test Selected</b> untuk proses massal sekaligus.
        <span class="text-amber-600">⚠ Aktifkan <b>Dry-run</b> jika hanya ingin simulasi.</span>
      </p>
    </div>

    <div class="glass p-4 rounded-xl mt-4">
      <div class="flex items-center justify-between mb-2">
        <h3 class="font-semibold">📋 Test Log</h3>
        <button id="ti-btn-clear-log"
                class="px-3 py-1 text-xs bg-gray-200 dark:bg-gray-700 rounded hover:bg-gray-300 dark:hover:bg-gray-600">
          🗑 Bersihkan
        </button>
      </div>
      <div id="ti-log" class="text-xs font-mono bg-gray-900 text-gray-100 p-3 rounded max-h-64 overflow-auto">
        <div class="text-gray-500 italic">Belum ada test.</div>
      </div>
    </div>
  `;

  const $ = (sel) => container.querySelector(sel);
  const el = {
    search:        $('#ti-search'),
    btnCari:       $('#ti-btn-cari'),
    searchRes:     $('#ti-search-result'),
    card:          $('#ti-card'),
    name:          $('#ti-name'),
    meta:          $('#ti-meta'),
    status:        $('#ti-status'),
    dryrun:        $('#ti-dryrun'),
    btnRefresh:    $('#ti-btn-refresh'),
    btnTestSel:    $('#ti-btn-test-selected'),
    selCount:      $('#ti-sel-count'),
    summary:       $('#ti-summary'),
    dupCard:       $('#ti-dup-card'),
    dupToggle:     $('#ti-dup-toggle'),
    dupMk:         $('#ti-dup-mk'),
    dupAttempts:   $('#ti-dup-attempts'),
    dupExtra:      $('#ti-dup-extra'),
    dupList:       $('#ti-dup-list'),
    selectAll:     $('#ti-select-all'),
    tbody:         $('#ti-tbody'),
    log:           $('#ti-log'),
    btnClearLog:   $('#ti-btn-clear-log'),
  };

  const setStatus = (msg, isError = false) => {
    el.status.textContent = msg;
    el.status.className = 'text-sm ' + (isError ? 'text-red-500' : 'text-gray-500');
  };

  /* ---------------- Log ---------------- */
  const logs = [];
  function addLog(level, msg, data) {
    const t = new Date().toLocaleTimeString('id-ID', { hour12: false });
    logs.push({ time: t, level, msg, data });
    renderLog();
    const ll = level === 'error' ? 'error' : level === 'warning' ? 'warning' : level === 'success' ? 'success' : 'info';
    logger.log(ll, msg, data);
  }
  function renderLog() {
    if (!logs.length) {
      el.log.innerHTML = `<div class="text-gray-500 italic">Belum ada test.</div>`;
      return;
    }
    const cmap = { info: 'text-gray-300', success: 'text-green-400', warning: 'text-yellow-400', error: 'text-red-400' };
    el.log.innerHTML = logs.slice(-100).map(l => `
      <div class="py-0.5">
        <span class="text-gray-500">[${esc(l.time)}]</span>
        <span class="${cmap[l.level] || 'text-gray-300'}">${esc(l.msg)}</span>
        ${l.data ? `<details class="inline ml-1"><summary class="cursor-pointer text-blue-400">detail</summary>
          <pre class="bg-gray-800 p-2 rounded mt-1 whitespace-pre-wrap">${esc(JSON.stringify(l.data, null, 2))}</pre>
        </details>` : ''}
      </div>
    `).join('');
    el.log.scrollTop = el.log.scrollHeight;
  }

  /* ---------------- 1) Load mahasiswa ---------------- */
  async function loadAllMahasiswa() {
    try {
      const res = await api.getListMahasiswa();
      state.allMhs = Array.isArray(res) ? res : (res?.data || []);
      addLog('info', `Mahasiswa siap: ${state.allMhs.length}`);
    } catch (e) {
      addLog('error', `Gagal memuat mahasiswa: ${e.message}`);
    }
  }

  /* ---------------- 2) Search ---------------- */
  async function handleSearch() {
    const q = el.search.value.trim().toLowerCase();
    if (!q) { el.searchRes.innerHTML = 'Masukkan NIM/nama.'; return; }

    state.matched = state.allMhs.filter(m =>
      String(m.nim || '').toLowerCase().includes(q) ||
      String(m.nama_mahasiswa || '').toLowerCase().includes(q)
    );

    if (!state.matched.length) {
      el.searchRes.innerHTML = `<span class="text-red-500">Tidak ada mahasiswa cocok.</span>`;
      return;
    }

    el.searchRes.innerHTML = `
      <div class="text-sm mb-1">Ditemukan ${state.matched.length} mahasiswa:</div>
      <div class="space-y-1 max-h-48 overflow-auto">
        ${state.matched.slice(0, 30).map((m, i) => `
          <button class="ti-pick block w-full text-left px-3 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 rounded" data-idx="${i}">
            <span class="font-mono text-xs">${esc(m.nim || '-')}</span>
            · ${esc(m.nama_mahasiswa || '-')}
            <span class="text-xs text-gray-500">(${esc(m.nama_program_studi || '')})</span>
          </button>
        `).join('')}
      </div>`;

    // ✅ Bind tombol pilih mahasiswa (yang benar)
    el.searchRes.querySelectorAll('.ti-pick').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-idx'), 10);
        if (!isNaN(idx) && state.matched[idx]) {
          selectMahasiswa(state.matched[idx]);
        }
      });
    });

    if (state.matched.length === 1) selectMahasiswa(state.matched[0]);
  }

  /* ---------------- 3) Select mahasiswa ---------------- */
  async function selectMahasiswa(m) {
    if (!m) return;
    el.card.classList.remove('hidden');
    el.name.textContent = m.nama_mahasiswa || '-';
    el.meta.textContent = `NIM: ${m.nim || '-'} · ${m.nama_program_studi || '-'}`;
    el.summary.innerHTML = '';
    el.dupCard.classList.add('hidden');
    el.tbody.innerHTML = `<tr><td colspan="11" class="text-center py-6 text-gray-400">Memuat…</td></tr>`;
    setStatus('Memuat riwayat pendidikan…');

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
      `NIM: ${m.nim || '-'} · ${m.nama_program_studi || '-'} · ` +
      `Periode masuk: ${labelPeriode(riwayat.id_periode_masuk)} · ` +
      `regId: ${riwayat.id_registrasi_mahasiswa.slice(0, 8)}…`;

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
      addLog('error', `resolveRiwayat: ${e.message}`);
      return null;
    }
  }

  /* ---------------- 4) Load raw + final ---------------- */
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

      addLog('info', `Raw: ${state.rawRecords.length} ` +
        `(kelas=${kelasR.value?.length || 0}, transfer=${transferR.value?.length || 0}, konversi=${konversiR.value?.length || 0})`);

      const resFinal = await api.getTranskripMahasiswa({ id_registrasi_mahasiswa: regId }, true);
      state.transkripFinal = Array.isArray(resFinal) ? resFinal : (resFinal?.data || []);

      state.transkripMap.clear();
      for (const t of state.transkripFinal) {
        if (!state.transkripMap.has(t.id_matkul)) state.transkripMap.set(t.id_matkul, []);
        state.transkripMap.get(t.id_matkul).push(t);
      }

      addLog('info', `Transkrip final: ${state.transkripFinal.length}`);

      analyzeRecords();
      renderTable();
      setStatus(`✅ ${state.rawRecords.length} raw · ${state.transkripFinal.length} final`);
    } catch (e) {
      addLog('error', `Gagal memuat: ${e.message}`);
      setStatus('Gagal: ' + e.message, true);
    } finally {
      el.btnRefresh.disabled = false;
    }
  }

  /* ---------------- 5) Analisis grup & match ---------------- */
  function analyzeRecords() {
    // Group by kode+nama
    const groups = new Map();
    for (const r of state.rawRecords) {
      const k = dupKey(r);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    }

    // Per grup: tentukan winner (grade rank tertinggi)
    for (const [, arr] of groups) {
      // Sort by grade descending
      const sorted = [...arr].sort((a, b) => gradeRank(b.nilai_huruf) - gradeRank(a.nilai_huruf));
      const winner = sorted[0];
      const isDup = arr.length > 1;
      for (const r of arr) {
        r._isDup = isDup;
        r._isWinner = r === winner;
        r._groupSize = arr.length;
      }
    }

    // Match ke transkrip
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

    // Sort: smt, lalu kode
    state.sortedRecords = [...state.rawRecords].sort((a, b) => {
      const sa = parseInt(a.smt_diambil) || 0;
      const sb = parseInt(b.smt_diambil) || 0;
      if (sa !== sb) return sa - sb;
      return String(a.kode_mata_kuliah).localeCompare(String(b.kode_mata_kuliah));
    });
  }

  /* ---------------- 6) Default checked ---------------- */
  function defaultChecked(r) {
    if (r._isDup) return r._isWinner;               // duplikat: hanya winner
    return r._matchStatus === 'winner';              // single: hanya jika match transkrip
  }
  function isChecked(r) {
    const k = recKey(r);
    if (state.userChecked.has(k)) return state.userChecked.get(k);
    return defaultChecked(r);
  }

  /* ---------------- 7) Render tabel ---------------- */
  function renderTable() {
    if (!state.sortedRecords.length) {
      el.tbody.innerHTML = `<tr><td colspan="11" class="text-center py-6 text-gray-400">Tidak ada data raw.</td></tr>`;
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

      const hasSource = r.id_kelas_kuliah || r.id_nilai_transfer || r.id_konversi_aktivitas;
      const testBtn = hasSource && r.id_matkul && r.id_registrasi_mahasiswa
        ? `<button class="ti-test-btn px-2 py-1 text-xs bg-indigo-600 text-white rounded hover:bg-indigo-700" data-idx="${i}">🧪</button>`
        : `<button disabled class="px-2 py-1 text-xs bg-gray-300 text-gray-500 rounded">—</button>`;

      return `
        <tr class="border-b border-gray-100 dark:border-gray-700 ${rowBg}">
          <td class="px-2 py-2 text-gray-500">${i + 1}</td>
          <td class="px-2 py-2 font-mono text-xs">${esc(r.kode_mata_kuliah || '-')}</td>
          <td class="px-2 py-2">${esc(r.nama_mata_kuliah || '-')}</td>
          <td class="px-2 py-2 text-right">${r.sks_mata_kuliah}</td>
          <td class="px-2 py-2 text-center">${r.smt_diambil || '?'}</td>
          <td class="px-2 py-2 text-center">
            <input type="checkbox" class="ti-row-check rounded" ${checked ? 'checked' : ''}
                   data-key="${esc(key)}" data-idx="${i}" />
          </td>
          <td class="px-2 py-2 text-center font-bold">${esc(r.nilai_huruf || '-')}</td>
          <td class="px-2 py-2 text-center text-xs">${r.nilai_indeks ?? '-'}</td>
          <td class="px-2 py-2 text-center text-xs">${srcLabel}</td>
          <td class="px-2 py-2 text-xs">${catatan}</td>
          <td class="px-2 py-2 text-center">${testBtn}</td>
        </tr>`;
    }).join('');

    // Bind test per row
    el.tbody.querySelectorAll('.ti-test-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-idx'), 10);
        testInsert(state.sortedRecords[idx]);
      });
    });

    // Bind checkbox change → handleToggle (auto insert/delete)
    el.tbody.querySelectorAll('.ti-row-check').forEach(cb => {
      cb.addEventListener('change', () => handleToggle(cb));
    });

    // Summary utama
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
        <div class="text-xs text-gray-500">✓ Final (tunggal match)</div>
        <div class="text-xl font-bold text-green-600">${winners}</div>
      </div>
      <div class="stat-card p-3">
        <div class="text-xs text-gray-500">⚠ Kalah (tunggal)</div>
        <div class="text-xl font-bold text-orange-600">${losers}</div>
      </div>
      <div class="stat-card p-3">
        <div class="text-xs text-gray-500">— Tidak ada</div>
        <div class="text-xl font-bold text-red-500">${absents}</div>
      </div>`;

    // Ringkasan MK dobel (card terpisah)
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
            const label = `${esc(r.nilai_huruf || '?')}@${r.smt_diambil || '?'} (${r._source})`;
            return r._isWinner
              ? `<b class="text-green-600">${label}</b>`
              : `<span class="text-gray-500">${label}</span>`;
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

  /* ---------------- 8) Select-all ---------------- */
  function updateSelectAllState() {
    const boxes = el.tbody.querySelectorAll('.ti-row-check');
    const total = boxes.length;
    const checked = [...boxes].filter(cb => cb.checked).length;
    el.selectAll.checked = total > 0 && checked === total;
    el.selectAll.indeterminate = checked > 0 && checked < total;
  }

  function updateSelectedCount() {
    const checked = el.tbody.querySelectorAll('.ti-row-check:checked').length;
    el.selCount.textContent = String(checked);
    el.btnTestSel.disabled = checked === 0;
  }

  el.selectAll.addEventListener('change', () => {
  // ⚠️ Select-all hanya menandai visual, TIDAK auto insert/delete massal.
  // Untuk eksekusi massal, user pakai tombol "Test Selected".
  const checked = el.selectAll.checked;
  el.tbody.querySelectorAll('.ti-row-check').forEach(cb => {
    cb.checked = checked;
    const key = cb.getAttribute('data-key');
    state.userChecked.set(key, checked);
  });
  updateSelectedCount();
});


    /* ---------------- 8b) Auto insert/delete saat toggle ---------------- */
  async function handleToggle(cb) {
    if (!state.selected) return;

    const key   = cb.getAttribute('data-key');
    const idx   = parseInt(cb.getAttribute('data-idx'), 10);
    const record = state.sortedRecords[idx];
    if (!record) return;

    const newChecked  = cb.checked;
    const prevChecked = state.userChecked.has(key)
      ? state.userChecked.get(key)
      : defaultChecked(record);

    const dryRun = el.dryrun.checked;

    // DRY RUN: log saja, tidak eksekusi
    if (dryRun) {
      addLog('info',
        `DRY ${newChecked ? 'insert' : 'delete'}: ${record.kode_mata_kuliah} (${record.nilai_huruf})`,
        newChecked ? buildPayload(record) : { id_matkul: record.id_matkul, regId: state.selected.regId }
      );
      state.userChecked.set(key, newChecked);
      updateSelectedCount();
      updateSelectAllState();
      return;
    }

    // Optimistic UI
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
      // Revert state kalau gagal
      state.userChecked.set(key, prevChecked);
      if (cb.isConnected) cb.checked = prevChecked;
      addLog('error', `${newChecked ? 'Insert' : 'Delete'} ${record.kode_mata_kuliah}: ${e.message}`);
    } finally {
      if (cb.isConnected) {
        cb.disabled = false;
        if (tr) tr.classList.remove('opacity-50', 'pointer-events-none');
      }
      updateSelectedCount();
      updateSelectAllState();
    }
  }

  /* ---------------- 9) Test insert satu record ---------------- */
  async function testInsert(record) {
    const regId = state.selected.regId;
    const dryRun = el.dryrun.checked;

    const payload = {
      id_registrasi_mahasiswa: regId,
      id_matkul:               record.id_matkul,
      smt_diambil:             Number(record.smt_diambil) || 1,
    };
    if (record.id_kelas_kuliah)          payload.id_kelas_kuliah        = record.id_kelas_kuliah;
    else if (record.id_nilai_transfer)   payload.id_nilai_transfer      = record.id_nilai_transfer;
    else if (record.id_konversi_aktivitas) payload.id_konversi_aktivitas = record.id_konversi_aktivitas;

    if (!confirm(
      `${dryRun ? '🧪 DRY RUN' : '🔄 DELETE + INSERT'}\n\n` +
      `MK      : ${record.kode_mata_kuliah} — ${record.nama_mata_kuliah}\n` +
      `Nilai   : ${record.nilai_huruf}\n` +
      `Smt     : ${record.smt_diambil}\n` +
      `Sumber  : ${record._source}\n` +
      `Status  : ${record._isDup ? (record._isWinner ? '★ Winner (duplikat)' : '↓ Loser') : (record._matchStatus === 'winner' ? '✓ Final' : '—')}\n\n` +
      `Payload:\n${JSON.stringify(payload, null, 2)}`
    )) return;

    if (dryRun) {
      addLog('info', `DRY: ${record.kode_mata_kuliah}`, { payload });
      return;
    }

    addLog('info', `Test ${record.kode_mata_kuliah} (${record.nilai_huruf})`, payload);

    // try {
    //   await api.deleteTranskripMahasiswa({
    //     id_registrasi_mahasiswa: regId,
    //     id_matkul:               record.id_matkul,
    //   });
    //   addLog('success', `Delete ${record.kode_mata_kuliah}: OK`);
    // } catch (e) {
    //   if (/112/.test(e.message)) {
    //     addLog('info', `Delete ${record.kode_mata_kuliah}: 112 (belum ada) → OK`);
    //   } else {
    //     addLog('error', `Delete ${record.kode_mata_kuliah}: ${e.message}`);
    //     return;
    //   }
    // }

    try {
      const insRes = await api.insertTranskripMahasiswa(payload);
      addLog('success', `Insert ${record.kode_mata_kuliah}: OK`, insRes);
      await new Promise(r => setTimeout(r, 500));
      await loadData();
    } catch (e) {
      addLog('error', `Insert ${record.kode_mata_kuliah}: ${e.message}`, { payload });
    }
  }





  /* ---------------- 10) Test semua yang dicentang ---------------- */
  async function testSelected() {
    const checked = [];
    el.tbody.querySelectorAll('.ti-row-check:checked').forEach(cb => {
      const idx = parseInt(cb.getAttribute('data-idx'), 10);
      checked.push(state.sortedRecords[idx]);
    });
    if (!checked.length) { alert('Tidak ada yang dicentang.'); return; }

    const dryRun = el.dryrun.checked;
    if (!confirm(
      `${dryRun ? 'DRY RUN' : 'REAL'}: Proses ${checked.length} record?\n\n` +
      checked.slice(0, 15).map(r =>
        `• ${r.kode_mata_kuliah} ${r.nama_mata_kuliah} (${r.nilai_huruf}@${r.smt_diambil}, ${r._source})`
      ).join('\n') +
      (checked.length > 15 ? `\n… dan ${checked.length - 15} lagi` : '')
    )) return;

    el.btnTestSel.disabled = true;
    let ok = 0, fail = 0;
    const regId = state.selected.regId;

    for (const r of checked) {
      const payload = {
        id_registrasi_mahasiswa: regId,
        id_matkul:               r.id_matkul,
        smt_diambil:             Number(r.smt_diambil) || 1,
      };
      if (r.id_kelas_kuliah)          payload.id_kelas_kuliah        = r.id_kelas_kuliah;
      else if (r.id_nilai_transfer)   payload.id_nilai_transfer      = r.id_nilai_transfer;
      else if (r.id_konversi_aktivitas) payload.id_konversi_aktivitas = r.id_konversi_aktivitas;

      if (dryRun) {
        addLog('info', `DRY: ${r.kode_mata_kuliah} (${r.nilai_huruf})`, payload);
        ok++;
        continue;
      }

      try {
        // await api.deleteTranskripMahasiswa({
        //   id_registrasi_mahasiswa: regId, id_matkul: r.id_matkul,
        // }).catch(e => { if (!/112/.test(e.message)) throw e; });

        await api.insertTranskripMahasiswa(payload);
        addLog('success', `Batch ${r.kode_mata_kuliah}: OK`);
        ok++;
      } catch (e) {
        addLog('error', `Batch ${r.kode_mata_kuliah}: ${e.message}`, { payload });
        fail++;
      }
    }

    setStatus(`✅ Batch: ${ok} OK, ${fail} gagal`);
    el.btnTestSel.disabled = false;
    if (!dryRun) await loadData();
  }

  /* ---------------- Bindings ---------------- */
  el.btnCari.addEventListener('click', handleSearch);
  el.search.addEventListener('keydown', (e) => { if (e.key === 'Enter') handleSearch(); });
  el.btnRefresh.addEventListener('click', () => {
    if (state.selected) { state.userChecked.clear(); loadData(); }
  });
  el.btnTestSel.addEventListener('click', testSelected);
  el.btnClearLog.addEventListener('click', () => { logs.length = 0; renderLog(); });
  el.dupToggle.addEventListener('click', () => {
    el.dupList.classList.toggle('hidden');
    el.dupToggle.textContent = el.dupList.classList.contains('hidden') ? 'Lihat daftar ▾' : 'Sembunyikan ▴';
  });

  /* ---------------- Start ---------------- */
  await loadAllMahasiswa();
}