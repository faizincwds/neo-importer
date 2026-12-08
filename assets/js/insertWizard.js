import { autoMapHeaders } from './mappingEngine.js';
import { LookupEngine } from './lookupEngine.js';
import { Validator } from './validator.js';
import { NeoFeederAPI } from './api.js';
import { GridEditor } from './gridEditor.js';
import { ImportProcess } from './importProcess.js';
import { sanitizeText, showToast } from './utils.js';
import { DEBUG_API } from './config.js';

// ============================================================
// KONFIGURASI CONCURRENCY UNTUK AUTO LOOKUP
// ============================================================
// Jumlah request lookup paralel per batch.
// - 5  : aman untuk sebagian besar server Neo Feeder
// - 8  : lebih cepat, gunakan jika server sanggup
// - 3  : pakai jika server sering [429]/[500]
const LOOKUP_CONCURRENCY = 5;

const METHOD_GROUPS = {
  'Kelas Kuliah (KRS)': [
    { value: 'InsertKelasKuliah', label: '[Add] Kelas Perkuliahan' },
    { value: 'InsertDosenPengajarKelasKuliah', label: '[Add] Dosen Pengajar Kelas' },
    { value: 'InsertPesertaKelasKuliah', label: '[Add] Peserta Kelas' },
  ],
  'Rencana Pembelajaran Kelas (Makul)': [
    { value: 'InsertKomponenEvaluasiKelas', label: '[Add] Komponen Evaluasi Kelas' },
  ],
  'Nilai Perkuliahan Kelas (KHS)': [
    { value: 'UpdateNilaiLengkap', label: '[Add] Nilai & Komponen Perkuliahan Kelas' },
  ],
  'Data Mahasiswa': [
    { value: 'InsertMahasiswaLengkap', label: '[Add] Biodata & Riwayat Pendidikan' },
    { value: 'InsertBiodataMahasiswa', label: '[Add] Biodata Mahasiswa' },
    { value: 'InsertRiwayatPendidikanMahasiswa', label: '[Add] Riwayat Pendidikan Mahasiswa' },
  ],

  // BELUM dalam perkembangan
  // 'Nilai Transfer': [
  //   { value: 'InsertNilaiTransferPendidikanMahasiswa', label: '[Add] Nilai Transfer Mahasiswa' },
  //   { value: 'UpdateNilaiTransferPendidikanMahasiswa', label: '[Update] Nilai Transfer Mahasiswa' },
  // ],
  // 'Akademik Mahasiswa': [
  //   { value: 'InsertTranskripMahasiswa', label: '[Add] Transkrip Mahasiswa' },
  //   { value: 'InsertMahasiswaLulusDO', label: '[Add] Mahasiswa Lulus/DO' },
  //   { value: 'UpdateMahasiswaLulusDO', label: '[Update] Mahasiswa Lulus/DO' },
  // ],
  // 'Dosen': [
  //   { value: 'InsertDosenPembimbing', label: '[Add] Dosen Pembimbing' },
  //   { value: 'DeleteDosenPembimbing', label: '[Delete] Dosen Pembimbing' },
  // ],
  // 'Mata Kuliah': [
  //   { value: 'InsertMataKuliah', label: '[Add] Mata Kuliah' },
  //   { value: 'UpdateMataKuliah', label: '[Update] Mata Kuliah' },
  //   { value: 'DeleteMataKuliah', label: '[Delete] Mata Kuliah' },
  // ],
  // 'Rencana Pembelajaran': [
  //   { value: 'InsertRencanaPembelajaran', label: '[Add] Rencana Pembelajaran' },
  //   { value: 'UpdateRencanaPembelajaran', label: '[Update] Rencana Pembelajaran' },
  //   { value: 'InsertRencanaEvaluasi', label: '[Add] Rencana Pembelajaran' },
  //   { value: 'UpdateRencanaEvaluasi', label: '[Update] Rencana Evaluasi' },
  // ],
  // 'Kurikulum': [
  //   { value: 'InsertKurikulum', label: '[Add] Kurikulum' },
  //   { value: 'UpdateKurikulum', label: '[Update] Kurikulum' },
  //   { value: 'DeleteKurikulum', label: '[Delete] Kurikulum' },
  //   { value: 'InsertMatkulKurikulum', label: '[Add] Mata Kuliah Kurikulum' },
  //   { value: 'DeleteMatkulKurikulum', label: '[Delete] Mata Kuliah Kurikulum' },
  // ],
  'Aktivitas Mahasiswa (Penelitian/Skripsi)': [
    { value: 'InsertAktivitasMahasiswaLengkap', label: '[Add] Aktivitas Mahasiswa' },
    { value: 'InsertBimbingMahasiswa', label: '[Add] Pembimbing Mahasiswa' },
    { value: 'InsertUjiMahasiswa', label: '[Add] Penguji Mahasiswa' },
  ],
  'Akademik Mahasiswa (Lulus/DO)': [
    { value: 'InsertMahasiswaLulusDO', label: '[Add] Mahasiswa Lulus / DO' },
  ],
  // 'Prestasi Mahasiswa': [
  //   { value: 'InsertPrestasiMahasiswa', label: '[Add] Prestasi Mahasiswa' },
  //   { value: 'UpdatePrestasiMahasiswa', label: '[Update] Prestasi Mahasiswa' },
  //   { value: 'DeletePrestasiMahasiswa', label: '[Delete] Prestasi Mahasiswa' },
  // ],

  // 'Opsi Lainnya': [
  //   { value: 'UpdateKomponenEvaluasiKelas', label: '[Add] Kelas' },
  //   { value: 'UpdateKomponenEvaluasiKelas', label: '[Update] Kelas' },
  //   { value: 'UpdateKomponenEvaluasiKelas', label: '[Delete] Kelas' },
  // ],
};

const TEMPLATE_FILES = {
  InsertKelasKuliah               : '1_insert_kelas.xlsx',
  InsertDosenPengajarKelasKuliah  : '2_insert_dosen_ajar_kelas.xlsx',
  InsertPesertaKelasKuliah        : '3_insert_peserta_kelas_kuliah.xlsx',
  InsertKomponenEvaluasiKelas     : '4_insert_komponen_evaluasi_kelas.xlsx',
  UpdateNilaiLengkap              : '5_insert_input_nilai_perkuliahan_kelas.xlsx',
  InsertMahasiswaLengkap          : '6_insert_mahasiswa_baru_bio_dan_riwayat.xlsx',
  InsertAktivitasMahasiswaLengkap : '8_insert_aktivitas_skripsi_mahasiswa.xlsx',
  InsertMahasiswaLulusDO          : '9_insert_mahasiswa_lulus_do.xlsx',
  
};

const METHOD_CONFIG = {

  InsertMahasiswaLulusDO: {
    targetFields: [
      'nim', 'nama_mahasiswa',
      'id_jenis_keluar', 'jenis_keluar_nama',
      'tanggal_keluar',
      'id_periode_keluar',
      'keterangan',
      'nomor_sk_yudisium', 'tanggal_sk_yudisium',
      'ipk',
      'nomor_ijazah',
      'jalur_skripsi',
      'judul_skripsi',
      'bulan_awal_bimbingan', 'bulan_akhir_bimbingan',
      'kode_prodi', 'nama_prodi',
    ],
    requiredFields: [
      'id_jenis_keluar', 'tanggal_keluar', 'id_periode_keluar',
      'nomor_sk_yudisium', 'tanggal_sk_yudisium', 'ipk',
      'nomor_ijazah', 'judul_skripsi',
    ],

    transformFn: function(row) {
      const idRegMhs = row.__id_registrasi_mahasiswa || '';
      const idJenis  = String(parseInt(row.id_jenis_keluar, 10) ?? '');

      const toDate = (val) => {
        if (!val) return null;
        const s = String(val).trim();
        if (!s) return null;
        if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
        const m1 = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
        if (m1) {
          const d  = m1[1].padStart(2, '0');
          const mo = m1[2].padStart(2, '0');
          return `${m1[3]}-${mo}-${d}`;
        }
        return s;
      };

      const record = {
        id_registrasi_mahasiswa: idRegMhs,
        id_jenis_keluar:         idJenis,
        tanggal_keluar:          toDate(row.tanggal_keluar),
        id_periode_keluar:       String(row.id_periode_keluar || '').trim(),
        keterangan:              sanitizeText(row.keterangan || ''),
        nomor_sk_yudisium:       String(row.nomor_sk_yudisium || '').trim(),
        tanggal_sk_yudisium:     toDate(row.tanggal_sk_yudisium),
        ipk:                     parseFloat(row.ipk) || 0,
        nomor_ijazah:            String(row.nomor_ijazah || '').trim(),
        jalur_skripsi:           parseInt(row.jalur_skripsi, 10) || 1,
        judul_skripsi:           sanitizeText(row.judul_skripsi || ''),
      };

      const awal  = toDate(row.bulan_awal_bimbingan);
      const akhir = toDate(row.bulan_akhir_bimbingan);
      if (awal)  record.bulan_awal_bimbingan  = awal;
      if (akhir) record.bulan_akhir_bimbingan = akhir;

      return {
        ...record,
        _display: {
          nim:           row.nim,
          nama:          row.nama_mahasiswa || row.nim,
          jenis_keluar:  row.jenis_keluar_nama || idJenis,
          prodi:         row.nama_prodi || row.kode_prodi || '',
        },
      };
    },

    performLookup: async function(row, lookupEngine) {
      row.__errors = {};

      // === 1) MAHASISWA: NIM ↔ Nama saling melengkapi ===
      let mhs = null;
      const nimInput  = String(row.nim || '').trim();
      const namaInput = String(row.nama_mahasiswa || '').trim();

      if (nimInput) {
        mhs = await lookupEngine.lookupRegistrasiMahasiswa(nimInput);
      }

      // Reverse: kalau NIM kosong atau tidak ketemu, cari via nama
      if (!mhs && namaInput) {
        const byNama = await lookupEngine.lookupMahasiswaByNama(namaInput);
        if (byNama && byNama.nim) {
          mhs = await lookupEngine.lookupRegistrasiMahasiswa(byNama.nim);
          if (mhs) {
            // isi balik NIM & nama
            row.nim = byNama.nim;
            row.nama_mahasiswa = byNama.nama_mahasiswa || namaInput;
          }
        }
      }

      if (mhs && mhs.id_registrasi_mahasiswa) {
        row.__id_registrasi_mahasiswa = mhs.id_registrasi_mahasiswa;
        if (!row.nim)                 row.nim = mhs.nim || '';
        if (!row.nama_mahasiswa)      row.nama_mahasiswa = mhs.nama_mahasiswa || '';
        // kalau nama ada tapi dari baris, coba sinkronkan tampilan
        if (!namaInput && mhs.nama_mahasiswa) row.nama_mahasiswa = mhs.nama_mahasiswa;
      } else {
        row.__errors.nim =
          'Mahasiswa tidak ditemukan (NIM & Nama tidak cocok / belum punya riwayat pendidikan)';
      }

      // === 2) PRODI: kode ↔ nama saling melengkapi ===
      const kodeInput = String(row.kode_prodi || '').trim();
      const namaInput2 = String(row.nama_prodi || '').trim();
      let prodiObj = null;

      if (kodeInput) {
        prodiObj = await lookupEngine.lookupProdi(kodeInput);
      }
      if (!prodiObj && namaInput2) {
        prodiObj = await lookupEngine.lookupProdiByName(namaInput2);
      }
      if (prodiObj) {
        if (!row.kode_prodi) row.kode_prodi = prodiObj.kode_prodi || '';
        if (!row.nama_prodi) row.nama_prodi = prodiObj.nama_prodi || '';
      }
      // Prodi opsional (tidak masuk payload server) — tidak error kalau kosong

      // === 3) JENIS KELUAR: nama → id_jenis_keluar ===
      const STATIC_JENIS_KELUAR = {
        0: 'Selesai Pendidikan Non Gelar',
        1: 'Lulus',
        2: 'Mutasi',
        3: 'Dikeluarkan (DO)',
        4: 'Mengundurkan Diri',
        5: 'Putus Studi',
        6: 'Meninggal Dunia',
      };

      const jkNamaInput = String(row.jenis_keluar_nama || '').trim();
      const jkIdInput   = parseInt(row.id_jenis_keluar, 10);

      // 3a) Kalau id sudah valid → isi label
      if (!isNaN(jkIdInput) && jkIdInput >= 0 && jkIdInput <= 6) {
        if (!row.jenis_keluar_nama) {
          row.jenis_keluar_nama = STATIC_JENIS_KELUAR[jkIdInput];
        }
      }
      // 3b) Kalau id kosong tapi ada nama → lookup
      else if (jkNamaInput) {
        let matchedId = null;

        // Coba via GetJenisKeluar
        try {
          const jenisList = await lookupEngine.api.getJenisKeluar();
          const arr = Array.isArray(jenisList) ? jenisList : (jenisList?.data || []);
          const found = arr.find(j => {
            const namaJ = String(j.nama_jenis_keluar || j.nama || '').trim().toLowerCase();
            return namaJ === jkNamaInput.toLowerCase();
          });
          if (found) {
            matchedId = String(found.id_jenis_keluar ?? found.id ?? '');
          }
        } catch (e) {
          if (DEBUG_API) console.warn('[Lulus/DO] GetJenisKeluar gagal, pakai fallback static', e.message);
        }

        // Fallback static map
        if (!matchedId) {
          const entry = Object.entries(STATIC_JENIS_KELUAR)
            .find(([, nama]) => nama.toLowerCase() === jkNamaInput.toLowerCase());
          if (entry) matchedId = entry[0];
        }

        if (matchedId !== null && matchedId !== '') {
          row.id_jenis_keluar = String(matchedId);
        } else {
          row.__errors.jenis_keluar_nama =
            `Jenis keluar "${jkNamaInput}" tidak dikenali. ` +
            `Gunakan salah satu: Lulus, Mutasi, DO, Mengundurkan Diri, Putus Studi, Meninggal Dunia, Selesai Non Gelar`;
        }
      } else {
        row.__errors.id_jenis_keluar = 'Jenis keluar harus diisi (nama atau ID)';
      }

      // === 4) PERIODE KELUAR: validasi 5 digit numerik ===
      if (row.id_periode_keluar) {
        const sem = await lookupEngine.lookupSemester(String(row.id_periode_keluar).trim());
        if (sem && sem.id_semester) {
          row.id_periode_keluar = sem.id_semester;
        }
        const v = String(row.id_periode_keluar || '').trim();
        if (!/^\d{5}$/.test(v)) {
          row.__errors.id_periode_keluar =
            'Periode keluar harus 5 digit angka (mis. 20241, 20252)';
        }
      } else {
        row.__errors.id_periode_keluar = 'Periode keluar harus diisi (mis. 20241)';
      }

      // === 5) IPK 0.00 – 4.00 ===
      const ipk = parseFloat(row.ipk);
      if (isNaN(ipk) || ipk < 0 || ipk > 4) {
        row.__errors.ipk = 'IPK harus di antara 0.00 – 4.00';
      }

      // === 6) Format tanggal ===
      const dateFields = [
        'tanggal_keluar', 'tanggal_sk_yudisium',
        'bulan_awal_bimbingan', 'bulan_akhir_bimbingan',
      ];
      for (const f of dateFields) {
        const v = row[f];
        if (v !== undefined && v !== null && String(v).trim() !== '') {
          const s = String(v).trim();
          const okISO = /^\d{4}-\d{2}-\d{2}$/.test(s);
          const okDMY = /^\d{1,2}[-/]\d{1,2}[-/]\d{4}$/.test(s);
          if (!okISO && !okDMY) {
            row.__errors[f] = 'Format tanggal harus YYYY-MM-DD atau DD/MM/YYYY';
          }
        }
      }

      // === 7) Jalur skripsi ===
      const jalur = parseInt(row.jalur_skripsi, 10);
      if (!isNaN(jalur) && jalur !== 1 && jalur !== 2) {
        row.__errors.jalur_skripsi = 'Jalur skripsi harus 1 atau 2';
      }

      const errs = Object.values(row.__errors).filter(m => m);
      row.status = errs.length > 0 ? errs.join('; ') : 'OK';
    },
  },

  InsertMahasiswaLengkap: {
    targetFields: [
      'nim', 'nama', 'tempat_lahir', 'tanggal_lahir', 'jenis_kelamin',
      'nik', 'id_agama', 'agama_nama',
      'nisn', 'npwp', 'kewarganegaraan',
      'jalan', 'rt', 'rw', 'dusun', 'kelurahan_nama',
      'kecamatan_nama', 'id_kecamatan', 'kode_pos',
      'id_jenis_tinggal', 'jenis_tinggal_nama',
      'id_alat_transportasi', 'alat_transportasi_nama',
      'telepon', 'handphone', 'email',
      'penerima_kps', 'nomor_kps',
      'nik_ayah', 'nama_ayah', 'tanggal_lahir_ayah',
      'id_pendidikan_ayah', 'pendidikan_ayah_nama',
      'id_pekerjaan_ayah', 'pekerjaan_ayah_nama',
      'id_penghasilan_ayah', 'penghasilan_ayah_nama',
      'nik_ibu', 'nama_ibu', 'tanggal_lahir_ibu',
      'id_pendidikan_ibu', 'pendidikan_ibu_nama',
      'id_pekerjaan_ibu', 'pekerjaan_ibu_nama',
      'id_penghasilan_ibu', 'penghasilan_ibu_nama',
      'nama_wali', 'tanggal_lahir_wali',
      'id_pendidikan_wali', 'pendidikan_wali_nama',
      'id_pekerjaan_wali', 'pekerjaan_wali_nama',
      'id_penghasilan_wali', 'penghasilan_wali_nama',
      'jalur_pendaftaran_nama', 'id_jalur_daftar',
      'jenis_pendaftaran_nama', 'id_jenis_daftar',
      'tanggal_masuk_kuliah',
      'id_periode_masuk',
      'kode_prodi', 'nama_prodi',
      'pembiayaan_nama', 'id_pembiayaan',
      'biaya_masuk',
    ],
    requiredFields: [
      'nama', 'tempat_lahir', 'tanggal_lahir', 'jenis_kelamin',
      'nik', 'nisn', 'handphone', 'email',
      'id_agama', 'id_kecamatan','id_jenis_tinggal', 'id_alat_transportasi',
      'id_pendidikan_ayah', 'id_pekerjaan_ayah', 'id_penghasilan_ayah',
      'id_pendidikan_ibu', 'id_pekerjaan_ibu', 'id_penghasilan_ibu',
      'kewarganegaraan', 'kelurahan_nama',
      'penerima_kps', 'nama_ibu',
      'nim', 'id_jalur_daftar','id_pembiayaan', 'id_jenis_daftar',
      'id_periode_masuk', 'tanggal_masuk_kuliah', 'kode_prodi', 'biaya_masuk'
    ],
    transformFn: function(row) {
      const biodata = {
        nama_mahasiswa: sanitizeText(row.nama || ''),
        jenis_kelamin: String(row.jenis_kelamin || '').charAt(0).toUpperCase(),
        tempat_lahir: sanitizeText(row.tempat_lahir || ''),
        tanggal_lahir: row.tanggal_lahir ? String(row.tanggal_lahir).trim() : '',
        id_agama: parseInt(row.id_agama) || 1,
        nik: String(row.nik || '').trim(),
        nisn: String(row.nisn || '').trim(),
        npwp: String(row.npwp || '').trim(),
        kewarganegaraan: String(row.kewarganegaraan || 'ID').trim(),
        jalan: sanitizeText(row.jalan || ''),
        dusun: sanitizeText(row.dusun || ''),
        rt: parseInt(row.rt) || 0,
        rw: parseInt(row.rw) || 0,
        kelurahan: sanitizeText(row.kelurahan_nama || ''),
        kode_pos: String(row.kode_pos || '').trim(),
        id_wilayah: String(row.id_kecamatan || '').trim(),
        id_jenis_tinggal: parseInt(row.id_jenis_tinggal) || 1,
        id_alat_transportasi: parseInt(row.id_alat_transportasi) || 1,
        telepon: String(row.telepon || '').trim(),
        handphone: String(row.handphone || '').trim(),
        email: String(row.email || '').trim(),
        penerima_kps: row.penerima_kps === '1' ? 1 : 0,
        nomor_kps: String(row.nomor_kps || '').trim(),
        nik_ayah: String(row.nik_ayah || '').trim(),
        nama_ayah: sanitizeText(row.nama_ayah || ''),
        tanggal_lahir_ayah: row.tanggal_lahir_ayah ? String(row.tanggal_lahir_ayah).trim() : '',
        id_pendidikan_ayah: parseInt(row.id_pendidikan_ayah) || '',
        id_pekerjaan_ayah: parseInt(row.id_pekerjaan_ayah) || '',
        id_penghasilan_ayah: parseInt(row.id_penghasilan_ayah) || '',
        nik_ibu: String(row.nik_ibu || '').trim(),
        nama_ibu_kandung: sanitizeText(row.nama_ibu || ''),
        tanggal_lahir_ibu: row.tanggal_lahir_ibu ? String(row.tanggal_lahir_ibu).trim() : '',
        id_pendidikan_ibu: parseInt(row.id_pendidikan_ibu) || '',
        id_pekerjaan_ibu: parseInt(row.id_pekerjaan_ibu) || '',
        id_penghasilan_ibu: parseInt(row.id_penghasilan_ibu) || '',
        nama_wali: sanitizeText(row.nama_wali || ''),
        tanggal_lahir_wali: row.tanggal_lahir_wali ? String(row.tanggal_lahir_wali).trim() : '',
        id_pendidikan_wali: parseInt(row.id_pendidikan_wali) || '',
        id_pekerjaan_wali: parseInt(row.id_pekerjaan_wali) || '',
        id_penghasilan_wali: parseInt(row.id_penghasilan_wali) || '',
      };

      const riwayat = {
        nim: String(row.nim || '').trim(),
        id_jenis_daftar: parseInt(row.id_jenis_daftar) || 1,
        id_jalur_daftar: parseInt(row.id_jalur_daftar) || 1,
        id_periode_masuk: row.__id_semester || '',
        tanggal_daftar: row.tanggal_masuk_kuliah ? String(row.tanggal_masuk_kuliah).trim() : '',
        id_perguruan_tinggi: row.__id_perguruan_tinggi || '',
        id_prodi: row.__id_prodi || '',
        // id_bidang_minat: null,
        // sks_diakui: null,
        // id_perguruan_tinggi_asal: null,
        // id_prodi_asal: null,
        id_pembiayaan: parseInt(row.id_pembiayaan) || '',
        biaya_masuk: parseFloat(row.biaya_masuk) || 0,
      };

      return {
        biodata,
        riwayat,
        _display: { 
          nama: row.nama, 
          nim: row.nim 
        }
      };
    },
    performLookup: async function(row, lookupEngine) {
      row.__errors = {};

      // === Lookup Biodata ===
      const biodataLookups = [
        ['agama_nama', 'id_agama', 'GetAgama', 'nama_agama', 'id_agama'],
        ['jenis_tinggal_nama', 'id_jenis_tinggal', 'GetJenisTinggal', 'nama_jenis_tinggal', 'id_jenis_tinggal'],
        ['alat_transportasi_nama', 'id_alat_transportasi', 'GetAlatTransportasi', 'nama_alat_transportasi', 'id_alat_transportasi'],
        ['kecamatan_nama', 'id_kecamatan', 'GetWilayah', 'nama_wilayah', 'id_wilayah'],
        ['pendidikan_ayah_nama', 'id_pendidikan_ayah', 'GetJenjangPendidikan', 'nama_jenjang_didik', 'id_jenjang_didik'],
        ['pendidikan_ibu_nama', 'id_pendidikan_ibu', 'GetJenjangPendidikan', 'nama_jenjang_didik', 'id_jenjang_didik'],
        ['pendidikan_wali_nama', 'id_pendidikan_wali', 'GetJenjangPendidikan', 'nama_jenjang_didik', 'id_jenjang_didik'],
        ['pekerjaan_ayah_nama', 'id_pekerjaan_ayah', 'GetPekerjaan', 'nama_pekerjaan', 'id_pekerjaan'],
        ['pekerjaan_ibu_nama', 'id_pekerjaan_ibu', 'GetPekerjaan', 'nama_pekerjaan', 'id_pekerjaan'],
        ['pekerjaan_wali_nama', 'id_pekerjaan_wali', 'GetPekerjaan', 'nama_pekerjaan', 'id_pekerjaan'],
        ['penghasilan_ayah_nama', 'id_penghasilan_ayah', 'GetPenghasilan', 'nama_penghasilan', 'id_penghasilan'],
        ['penghasilan_ibu_nama', 'id_penghasilan_ibu', 'GetPenghasilan', 'nama_penghasilan', 'id_penghasilan'],
        ['penghasilan_wali_nama', 'id_penghasilan_wali', 'GetPenghasilan', 'nama_penghasilan', 'id_penghasilan'],
      ];

      for (const args of biodataLookups) {
        await lookupEngine.lookupReferensi(...args, row);
      }

      // === Lookup Riwayat ===
      if (row.kode_prodi) {
        const prodi = await lookupEngine.lookupProdi(String(row.kode_prodi).trim());
        if (prodi) {
          row.__id_prodi = prodi.id_prodi;
          row.nama_prodi = prodi.nama_prodi || row.nama_prodi;
        } else {
          row.__errors.kode_prodi = 'Prodi tidak ditemukan';
        }
      } else if (row.nama_prodi) {
        const prodi = await lookupEngine.lookupProdiByName(String(row.nama_prodi).trim());
        if (prodi) {
          row.__id_prodi = prodi.id_prodi;
          row.kode_prodi = prodi.kode_prodi;
        } else {
          row.__errors.nama_prodi = 'Nama prodi tidak ditemukan';
        }
      }

      if (row.id_periode_masuk) {
        const sem = await lookupEngine.lookupSemester(String(row.id_periode_masuk).trim());
        row.__id_semester = sem?.id_semester || row.id_periode_masuk;
      }

      try {
        const profil = await lookupEngine.api.getProfilPT();
        if (profil && profil.id_perguruan_tinggi) {
          row.__id_perguruan_tinggi = profil.id_perguruan_tinggi;
        }
      } catch (e) {}

      const riwayatLookups = [
        ['jalur_pendaftaran_nama', 'id_jalur_daftar', 'GetJalurMasuk', 'nama_jalur_masuk', 'id_jalur_masuk'],
        ['jenis_pendaftaran_nama', 'id_jenis_daftar', 'GetJenisPendaftaran', 'nama_jenis_daftar', 'id_jenis_daftar'],
        ['pembiayaan_nama', 'id_pembiayaan', 'GetPembiayaan', 'nama_pembiayaan', 'id_pembiayaan'],
      ];

      for (const args of riwayatLookups) {
        await lookupEngine.lookupReferensi(...args, row);
      }

      const errs = Object.values(row.__errors).filter(m => m);
      row.status = errs.length > 0 ? errs.join('; ') : 'OK';
    }
  },

  InsertBiodataMahasiswa: {
    targetFields: [
      'nama', 'tempat_lahir', 'tanggal_lahir', 'jenis_kelamin',
      'nik', 'id_agama', 'agama_nama',
      'nisn', 'npwp', 'kewarganegaraan',
      'jalan', 'rt', 'rw', 'dusun', 'kelurahan_nama',
      'kecamatan_nama', 'id_kecamatan','kode_pos',
      'id_jenis_tinggal', 'jenis_tinggal_nama',
      'id_alat_transportasi', 'alat_transportasi_nama',
      'telepon', 'handphone', 'email',
      'penerima_kps', 'nomor_kps',
      'nik_ayah', 'nama_ayah', 'tanggal_lahir_ayah',
      'id_pendidikan_ayah', 'pendidikan_ayah_nama',
      'id_pekerjaan_ayah', 'pekerjaan_ayah_nama',
      'id_penghasilan_ayah', 'penghasilan_ayah_nama',
      'nik_ibu', 'nama_ibu', 'tanggal_lahir_ibu',
      'id_pendidikan_ibu', 'pendidikan_ibu_nama',
      'id_pekerjaan_ibu', 'pekerjaan_ibu_nama',
      'id_penghasilan_ibu', 'penghasilan_ibu_nama',
      'nama_wali', 'tanggal_lahir_wali',
      'id_pendidikan_wali', 'pendidikan_wali_nama',
      'id_pekerjaan_wali', 'pekerjaan_wali_nama',
      'id_penghasilan_wali', 'penghasilan_wali_nama',
    ],
    requiredFields: [
      'nama', 'tempat_lahir', 'tanggal_lahir', 'jenis_kelamin','nik', 'nisn', 'handphone', 'email',
      'id_agama', 'id_kecamatan','id_jenis_tinggal', 'id_alat_transportasi',
      'id_pendidikan_ayah', 'id_pekerjaan_ayah', 'id_penghasilan_ayah',
      'id_pendidikan_ibu', 'id_pekerjaan_ibu', 'id_penghasilan_ibu',
      'kewarganegaraan', 'kelurahan_nama',
      'penerima_kps',
      'nama_ibu',
    ],
    transformFn: function(row) {
      const r = {};
      // Daftar field nama yang harus dipertahankan
      const keepNamaFields = ['kelurahan_nama'];
      for (const key of Object.keys(row)) {
        if (keepNamaFields.includes(key)) {
          r[key] = row[key];
          continue;
        }
        if (key.endsWith('_nama') || key === '_display') continue;
        r[key] = row[key];
      }

      return {
        nama_mahasiswa: sanitizeText(r.nama || ''),
        jenis_kelamin: String(r.jenis_kelamin || '').charAt(0).toUpperCase(),
        tempat_lahir: sanitizeText(r.tempat_lahir || ''),
        tanggal_lahir: r.tanggal_lahir ? String(r.tanggal_lahir).trim() : '',
        id_agama: parseInt(r.id_agama) || 1,
        nik: String(r.nik || '').trim(),
        nisn: String(r.nisn || '').trim(),
        npwp: String(r.npwp || '').trim(),
        kewarganegaraan: String(r.kewarganegaraan || 'ID').trim(),
        jalan: sanitizeText(r.jalan || ''),
        dusun: sanitizeText(r.dusun || ''),
        rt: parseInt(r.rt) || 0,
        rw: parseInt(r.rw) || 0,
        kelurahan: sanitizeText(r.kelurahan_nama || ''),   // ← ambil dari kelurahan_nama
        kode_pos: String(r.kode_pos || '').trim(),
        id_wilayah: String(r.id_kecamatan || '').trim(),    // ← bersihkan spasi
        id_jenis_tinggal: parseInt(r.id_jenis_tinggal) || 1,
        id_alat_transportasi: parseInt(r.id_alat_transportasi) || 1,
        telepon: String(r.telepon || '').trim(),
        handphone: String(r.handphone || '').trim(),
        email: String(r.email || '').trim(),
        penerima_kps: r.penerima_kps === '1' ? 1 : 0,
        nomor_kps: String(r.nomor_kps || '').trim(),
        nik_ayah: String(r.nik_ayah || '').trim(),
        nama_ayah: sanitizeText(r.nama_ayah || ''),
        tanggal_lahir_ayah: r.tanggal_lahir_ayah ? String(r.tanggal_lahir_ayah).trim() : '',
        id_pendidikan_ayah: parseInt(r.id_pendidikan_ayah) || 0,
        id_pekerjaan_ayah: parseInt(r.id_pekerjaan_ayah) || 0,
        id_penghasilan_ayah: parseInt(r.id_penghasilan_ayah) || 0,
        nik_ibu: String(r.nik_ibu || '').trim(),
        nama_ibu_kandung: sanitizeText(r.nama_ibu || ''),
        tanggal_lahir_ibu: r.tanggal_lahir_ibu ? String(r.tanggal_lahir_ibu).trim() : '',
        id_pendidikan_ibu: parseInt(r.id_pendidikan_ibu) || 0,
        id_pekerjaan_ibu: parseInt(r.id_pekerjaan_ibu) || 0,
        id_penghasilan_ibu: parseInt(r.id_penghasilan_ibu) || 0,
        nama_wali: sanitizeText(r.nama_wali || ''),
        tanggal_lahir_wali: r.tanggal_lahir_wali ? String(r.tanggal_lahir_wali).trim() : '',
        id_pendidikan_wali: parseInt(r.id_pendidikan_wali) || 0,
        id_pekerjaan_wali: parseInt(r.id_pekerjaan_wali) || 0,
        id_penghasilan_wali: parseInt(r.id_penghasilan_wali) || 0,
        _display: {
          nama: r.nama,
          nim: r.nim || '(belum ada)',
          prodi: r.kode_prodi || '(belum ada)'
        }
      };
    },
    performLookup: async function(row, lookupEngine) {
      row.__errors = {};

      const refLookups = [
        ['agama_nama', 'id_agama', 'GetAgama', 'nama_agama', 'id_agama'],
        ['jenis_tinggal_nama', 'id_jenis_tinggal', 'GetJenisTinggal', 'nama_jenis_tinggal', 'id_jenis_tinggal'],
        ['alat_transportasi_nama', 'id_alat_transportasi', 'GetAlatTransportasi', 'nama_alat_transportasi', 'id_alat_transportasi'],
        ['kecamatan_nama', 'id_kecamatan', 'GetWilayah', 'nama_wilayah', 'id_wilayah'],
        ['pendidikan_ayah_nama', 'id_pendidikan_ayah', 'GetJenjangPendidikan', 'nama_jenjang_didik', 'id_jenjang_didik'],
        ['pendidikan_ibu_nama', 'id_pendidikan_ibu', 'GetJenjangPendidikan', 'nama_jenjang_didik', 'id_jenjang_didik'],
        ['pendidikan_wali_nama', 'id_pendidikan_wali', 'GetJenjangPendidikan', 'nama_jenjang_didik', 'id_jenjang_didik'],
        ['pekerjaan_ayah_nama', 'id_pekerjaan_ayah', 'GetPekerjaan', 'nama_pekerjaan', 'id_pekerjaan'],
        ['pekerjaan_ibu_nama', 'id_pekerjaan_ibu', 'GetPekerjaan', 'nama_pekerjaan', 'id_pekerjaan'],
        ['pekerjaan_wali_nama', 'id_pekerjaan_wali', 'GetPekerjaan', 'nama_pekerjaan', 'id_pekerjaan'],
        ['penghasilan_ayah_nama', 'id_penghasilan_ayah', 'GetPenghasilan', 'nama_penghasilan', 'id_penghasilan'],
        ['penghasilan_ibu_nama', 'id_penghasilan_ibu', 'GetPenghasilan', 'nama_penghasilan', 'id_penghasilan'],
        ['penghasilan_wali_nama', 'id_penghasilan_wali', 'GetPenghasilan', 'nama_penghasilan', 'id_penghasilan'],
      ];

      for (const args of refLookups) {
        await lookupEngine.lookupReferensi(...args, row);
      }

      const errs = Object.values(row.__errors).filter(m => m);
      row.status = errs.length > 0 ? errs.join('; ') : 'OK';
    }
  },

  InsertRiwayatPendidikanMahasiswa: {
    targetFields: [
      'nim', 'nama', 'nik', 'email',
      'id_jalur_daftar', 'jalur_pendaftaran_nama',
      'id_jenis_daftar', 'jenis_pendaftaran_nama',
      'tanggal_masuk_kuliah',
      'id_periode_masuk',
      'kode_prodi', 'nama_prodi',
      'id_pembiayaan', 'pembiayaan_nama',
      'biaya_masuk',
    ],
    requiredFields: ['nama', 'nim', 'id_jalur_daftar','id_pembiayaan', 'id_jenis_daftar', 'id_periode_masuk', 'tanggal_masuk_kuliah', 'kode_prodi', 'biaya_masuk'],
    transformFn: function(row) {
      return {
        id_mahasiswa: row.__id_mahasiswa || '',
        nim: String(row.nim || '').trim(),
        id_jenis_daftar: parseInt(row.id_jenis_daftar) || 1,
        id_jalur_daftar: parseInt(row.id_jalur_daftar) || 1,
        id_periode_masuk: row.__id_semester || '',
        tanggal_daftar: row.tanggal_masuk_kuliah ? String(row.tanggal_masuk_kuliah).trim() : '',
        id_perguruan_tinggi: row.__id_perguruan_tinggi || '',
        id_prodi: row.__id_prodi || '',
        // id_bidang_minat: null,
        // sks_diakui: 0,
        // id_perguruan_tinggi_asal: null,
        // id_prodi_asal: null,
        id_pembiayaan: parseInt(row.id_pembiayaan) || 1,
        biaya_masuk: parseFloat(row.biaya_masuk) || 0,
        _display: {
          nim: row.nim,
          nik: row.nik || '', 
          email: row.email || '',
          nama: row.nama || '(tanpa nama)'
        }
      };
    },
    performLookup: async function(row, lookupEngine) {
      row.__errors = {};

      // 1. Cari mahasiswa berdasarkan kriteria (NIK, NISN, email, nama)
      const mhs = await lookupEngine.lookupMahasiswaByCriteria(row);
      if (mhs && mhs.id_mahasiswa) {
        row.__id_mahasiswa = mhs.id_mahasiswa;
        row.nama = mhs.nama_mahasiswa || row.nama;
        try {
          const biodataRes = await lookupEngine.api.call('GetBiodataMahasiswa', {
            filter: `id_mahasiswa = '${mhs.id_mahasiswa}'`
          });
          const biodataArr = lookupEngine.api.extractData(biodataRes);
          const detail = Array.isArray(biodataArr) ? biodataArr[0] : biodataArr;
          if (detail) {
            if (!row.nik || String(row.nik).trim() === '') {
              row.nik = detail.nik || '';
            }
            if (!row.email || String(row.email).trim() === '') {
              row.email = detail.email || '';
            }
          }
        } catch (e) {
          console.warn('Gagal mengambil biodata detail', e);
        }
      } else {
        row.__errors.nama = 'Mahasiswa tidak ditemukan. Pastikan biodata sudah diinput.';
      }

      // 2. Lookup prodi: kode_prodi dulu, jika kosong gunakan nama_prodi
      if (row.kode_prodi) {
        const prodi = await lookupEngine.lookupProdi(String(row.kode_prodi).trim());
        if (prodi) {
          row.__id_prodi = prodi.id_prodi;
          row.nama_prodi = prodi.nama_prodi || row.nama_prodi;
        } else {
          row.__errors.kode_prodi = 'Prodi tidak ditemukan';
        }
      } else if (row.nama_prodi) {
        const prodi = await lookupEngine.lookupProdiByName(String(row.nama_prodi).trim());
        if (prodi) {
          row.__id_prodi = prodi.id_prodi;
          row.kode_prodi = prodi.kode_prodi; // isi kode_prodi otomatis
        } else {
          row.__errors.nama_prodi = 'Nama prodi tidak ditemukan';
        }
      } else {
        row.__errors.kode_prodi = 'Kode atau nama prodi harus diisi';
      }

      // 3. Lookup semester
      if (row.id_periode_masuk) {  // field "Mulai Semester" dari Excel
        const sem = await lookupEngine.lookupSemester(String(row.id_periode_masuk).trim());
        row.__id_semester = sem?.id_semester || row.id_periode_masuk;
      } else {
        row.__errors.id_periode_masuk = 'Mulai semester harus diisi';
      }

      // 4. ID PT dari profil
      try {
        const profil = await lookupEngine.api.getProfilPT();
        if (profil && profil.id_perguruan_tinggi) {
          row.__id_perguruan_tinggi = profil.id_perguruan_tinggi;
        }
      } catch (e) {}

      // 5. Auto lookup referensi
      const refLookups = [
        ['jalur_pendaftaran_nama', 'id_jalur_daftar', 'GetJalurMasuk', 'nama_jalur_masuk', 'id_jalur_masuk'],
        ['jenis_pendaftaran_nama', 'id_jenis_daftar', 'GetJenisPendaftaran', 'nama_jenis_daftar', 'id_jenis_daftar'],
        ['pembiayaan_nama', 'id_pembiayaan', 'GetPembiayaan', 'nama_pembiayaan', 'id_pembiayaan'],
      ];

      for (const args of refLookups) {
        await lookupEngine.lookupReferensi(...args, row);
      }

      const errs = Object.values(row.__errors).filter(m => m);
      row.status = errs.length > 0 ? errs.join('; ') : 'OK';
    }
  },

  InsertKelasKuliah: {
    targetFields: [
      'periode',
      'kode_mata_kuliah', 'nama_mata_kuliah',
      'kode_prodi', 'nama_prodi',
      'nama_kelas', 'bahasan',
      'tanggal_mulai_efektif', 'tanggal_akhir_efektif',
      'lingkup', 'mode_kuliah',
    ],
    requiredFields: ['kode_mata_kuliah', 'kode_prodi', 'periode', 'nama_kelas', 'tanggal_mulai_efektif','tanggal_akhir_efektif','lingkup','mode_kuliah'],
    transformFn: function(row) {
      const id_prodi = row.__id_prodi || '';
      const id_semester = String(row.__id_semester || row.periode).trim();
      const id_matkul = row.__id_matkul || '';

      const bahasan = sanitizeText(row.bahasan || '');
      let tgl_mulai = row.tanggal_mulai_efektif ? String(row.tanggal_mulai_efektif).trim() : '';
      let tgl_akhir = row.tanggal_akhir_efektif ? String(row.tanggal_akhir_efektif).trim() : '';
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      if (!dateRegex.test(tgl_mulai)) tgl_mulai = '';
      if (tgl_akhir && !dateRegex.test(tgl_akhir)) tgl_akhir = '';

      const lingkup = parseInt(row.lingkup) || 1;
      const mode = ['O','F','M'].includes(String(row.mode_kuliah).toUpperCase())
        ? String(row.mode_kuliah).toUpperCase() : 'M';

      return {
        id_prodi, id_semester, id_matkul,
        nama_kelas_kuliah: row.nama_kelas, 
        bahasan,
        tanggal_mulai_efektif: tgl_mulai || null,
        tanggal_akhir_efektif: tgl_akhir || null,
        lingkup, 
        mode,
        _display: {
          kode_mata_kuliah: row.kode_mata_kuliah,
          nama_mata_kuliah: row.nama_mata_kuliah,
          kelas: row.nama_kelas,
          bahasan: bahasan
        }
      };
    },
    performLookup: async function(row, lookupEngine) {
      row.__errors = {};

      // 1. Semester
      if (row.periode) {
        const kodePeriode = String(row.periode).trim();
        if (kodePeriode) {
          const sem = await lookupEngine.lookupSemester(kodePeriode);
          row.__id_semester = sem ? sem.id_semester : kodePeriode;
        }
      }

      // 2. Mata Kuliah
      if (row.kode_mata_kuliah) {
        const kodeMk = String(row.kode_mata_kuliah).trim();
        if (kodeMk) {
          try {
            const mk = await lookupEngine.lookupMataKuliah(kodeMk);
            if (mk) {
              row.nama_mata_kuliah = mk.nama_mata_kuliah || row.nama_mata_kuliah;
              row.__id_matkul = mk._raw?.id_matkul || mk._raw?.id_mata_kuliah || mk._raw?.id || '';
              if (!row.__id_matkul) row.__id_matkul = kodeMk;
              if (mk.nama_prodi) row.nama_prodi = mk.nama_prodi;

              const idProdiFromMK = mk.id_prodi || mk._raw?.id_prodi;
              if (idProdiFromMK) {
                row.__id_prodi = idProdiFromMK;
                const prodiById = await lookupEngine.lookupProdiById(idProdiFromMK);
                if (prodiById) {
                  row.kode_prodi = prodiById.kode_prodi;
                  row.nama_prodi = prodiById.nama_prodi || row.nama_prodi;
                }
              }
            } else {
              row.__errors.kode_mata_kuliah = 'Mata kuliah tidak ditemukan';
            }
          } catch (err) { console.warn(`Lookup MK ${kodeMk} gagal:`, err); }
        }
      }

      // 3. Prodi
      if (row.kode_prodi || row.nama_prodi) {
        try {
          let prodi = null;
          if (row.kode_prodi && row.kode_prodi.length < 36) {
            prodi = await lookupEngine.lookupProdi(row.kode_prodi);
          } else if (row.nama_prodi) {
            prodi = await lookupEngine.lookupProdiByName(row.nama_prodi);
          }
          if (prodi) {
            row.nama_prodi = prodi.nama_prodi || row.nama_prodi;
            row.kode_prodi = prodi.kode_prodi || row.kode_prodi;
            row.__id_prodi = prodi.id_prodi || prodi._raw?.id_prodi || '';
          } else {
            row.__errors.kode_prodi = 'Prodi tidak ditemukan';
          }
        } catch (err) { console.warn('Lookup prodi gagal:', err); }
      }

      if (!row.__id_matkul || row.__id_matkul.length < 10) row.__errors.kode_mata_kuliah = 'UUID mata kuliah tidak valid';
      if (!row.__id_prodi || row.__id_prodi.length < 10) row.__errors.kode_prodi = 'UUID prodi tidak valid';
      if (!row.__id_semester) row.__errors.periode = 'ID periode tidak valid';

      const errs = Object.values(row.__errors).filter(m => m);
      row.status = errs.length > 0 ? errs.join('; ') : 'OK';
    }
  },

  InsertDosenPengajarKelasKuliah: {
    targetFields: [
      'periode',
      'kode_mata_kuliah', 'nama_mata_kuliah', 'nama_prodi',
      'nuptk','nama_dosen',
      'nama_kelas',
      'tatap_muka',
      'tatap_muka_realisasi',
      'sks_ajar',
      'jenis_evaluasi',
    ],
    requiredFields: ['periode', 'nuptk', 'kode_mata_kuliah', 'nama_kelas', 'tatap_muka'],
    transformFn: function(row) {
      const id_semester = String(row.__id_semester || row.periode).trim();
      const id_registrasi_dosen = row.__id_registrasi_dosen || '';
      const id_kelas_kuliah = row.__id_kelas_kuliah || '';
      const sks = parseFloat(row.sks_ajar) || 0;
      const rencana = parseInt(row.tatap_muka) || 0;
      const realisasi = parseInt(row.tatap_muka_realisasi) || rencana;
      const jenis = parseInt(row.jenis_evaluasi) || 1;

      return {
        id_registrasi_dosen,
        id_kelas_kuliah,
        id_substansi: null,
        sks_substansi_total: sks,
        rencana_minggu_pertemuan: rencana,
        realisasi_minggu_pertemuan: realisasi,
        id_jenis_evaluasi: jenis,
        _display: {
          kode_mata_kuliah: row.kode_mata_kuliah,
          nama_dosen: row.nama_dosen,
          kelas: row.nama_kelas
        }
      };
    },
    performLookup: async function(row, lookupEngine) {
      row.__errors = {};

      // 1. Dosen & penugasan
      if (row.nuptk) {
        const nuptk = String(row.nuptk).trim();
        const dosen = await lookupEngine.lookupDosenByNuptk(nuptk);
        if (dosen) {
          row.nama_dosen = dosen.nama_dosen || row.nama_dosen;
          const penugasan = await lookupEngine.lookupPenugasanDosen(nuptk);
          if (penugasan) {
            row.__id_registrasi_dosen = penugasan.id_registrasi_dosen;
          } else {
            row.__errors.nuptk = 'Penugasan dosen tidak ditemukan';
          }
        } else {
          row.__errors.nuptk = 'Dosen tidak ditemukan';
        }
      } else {
        row.__errors.nuptk = 'NUPTK harus diisi';
      }

      // 2. Semester
      if (row.periode) {
        const sem = await lookupEngine.lookupSemester(String(row.periode).trim());
        row.__id_semester = sem?.id_semester || String(row.periode).trim();
      } else {
        row.__errors.periode = 'Periode harus diisi';
      }

      // 3. Mata Kuliah
      const kodeMk = String(row.kode_mata_kuliah).trim();
      if (row.kode_mata_kuliah) {
        if (kodeMk) {
          try {
            const mk = await lookupEngine.lookupMataKuliah(kodeMk);
            if (mk) {
              row.nama_mata_kuliah = mk.nama_mata_kuliah || row.nama_mata_kuliah;
              row.__id_matkul = mk._raw?.id_matkul || mk._raw?.id_mata_kuliah || mk._raw?.id || '';
              if (!row.__id_matkul) row.__id_matkul = kodeMk;
              if (mk.nama_prodi) row.nama_prodi = mk.nama_prodi;

              const idProdiFromMK = mk.id_prodi || mk._raw?.id_prodi;
              if (idProdiFromMK) {
                row.__id_prodi = idProdiFromMK;
                const prodiById = await lookupEngine.lookupProdiById(idProdiFromMK);
                if (prodiById) {
                  row.kode_prodi = prodiById.kode_prodi;
                  row.nama_prodi = prodiById.nama_prodi || row.nama_prodi;
                }
              }
            } else {
              row.__errors.kode_mata_kuliah = 'Mata kuliah tidak ditemukan';
            }
          } catch (err) { console.warn(`Lookup MK ${kodeMk} gagal:`, err); }
        }
      }

      // 4. Prodi
      if (row.kode_prodi || row.nama_prodi) {
        try {
          let prodi = null;
          if (row.kode_prodi && row.kode_prodi.length < 36) {
            prodi = await lookupEngine.lookupProdi(row.kode_prodi);
          } else if (row.nama_prodi) {
            prodi = await lookupEngine.lookupProdiByName(row.nama_prodi);
          }
          if (prodi) {
            row.nama_prodi = prodi.nama_prodi || row.nama_prodi;
            row.kode_prodi = prodi.kode_prodi || row.kode_prodi;
            row.__id_prodi = prodi.id_prodi || prodi._raw?.id_prodi || '';
          } else {
            row.__errors.kode_prodi = 'Prodi tidak ditemukan';
          }
        } catch (err) { console.warn('Lookup prodi gagal:', err); }
      }

      // 5. Kelas kuliah
      const namaKelas = String(row.nama_kelas || '').trim();
      const idSem = row.__id_semester;
      if (kodeMk && namaKelas && idSem) {
        const kelas = await lookupEngine.lookupDetailKelasKuliah(kodeMk, namaKelas, idSem);
        if (kelas) {
          row.__id_kelas_kuliah = kelas.id_kelas_kuliah;
        } else {
          row.__errors.nama_kelas = 'Kelas tidak ditemukan';
        }
      } else {
        if (!kodeMk) row.__errors.kode_mata_kuliah = 'Kode MK kosong';
        if (!namaKelas) row.__errors.nama_kelas = 'Nama kelas kosong';
        if (!idSem) row.__errors.periode = 'Semester tidak valid';
      }

      // 6. SKS dari MK
      if (!row.sks_ajar || parseFloat(row.sks_ajar) === 0) {
        if (kodeMk) {
          const mk = await lookupEngine.lookupMataKuliah(kodeMk);
          if (mk && mk.sks) row.sks_ajar = mk.sks;
        }
      }

      // 7. Tatap muka realisasi default
      if (!row.tatap_muka_realisasi) {
        row.tatap_muka_realisasi = row.tatap_muka;
      }

      const errs = Object.values(row.__errors).filter(m => m);
      row.status = errs.length > 0 ? errs.join('; ') : 'OK';
    }
  },

  InsertPesertaKelasKuliah: {
    targetFields: [
      'periode',
      'nim',
      'nama_mahasiswa',
      'nama_kelas',
      'kode_mata_kuliah',
      'nama_mata_kuliah',
    ],
    requiredFields: ['periode', 'kode_mata_kuliah', 'nama_kelas', 'nim'],
    transformFn: function(row) {
      const payload = {
        id_kelas_kuliah: row.__id_kelas_kuliah || '',
        id_registrasi_mahasiswa: row.__id_registrasi_mahasiswa || '',
        // Coba tambahkan id_mahasiswa dan id_semester
        id_mahasiswa: row.__id_mahasiswa || '',
        id_semester: row.__id_semester || ''
      };
      return {
        ...payload,
        _display: {
          kode_mata_kuliah: row.kode_mata_kuliah,
          nama_mata_kuliah: row.nama_mata_kuliah,
          kelas: row.nama_kelas,
          nim: row.nim,
          nama_mahasiswa: row.nama_mahasiswa
        }
      };
    },
    performLookup: async function(row, lookupEngine) {
      row.__errors = {};

      // 1. Semester
      if (row.periode) {
        const sem = await lookupEngine.lookupSemester(String(row.periode).trim());
        row.__id_semester = sem?.id_semester || String(row.periode).trim();
      } else {
        row.__errors.periode = 'Periode harus diisi';
      }

      // 2. Lookup Mata Kuliah (baru)
        if (row.kode_mata_kuliah) {
          const mk = await lookupEngine.lookupMataKuliah(String(row.kode_mata_kuliah).trim());
          if (mk) {
            row.nama_mata_kuliah = mk.nama_mata_kuliah || row.nama_mata_kuliah;
            // tidak perlu simpan id_matkul karena tidak dibutuhkan di payload
          } else {
            row.__errors.kode_mata_kuliah = 'Mata kuliah tidak ditemukan';
          }
        }

        // 3. Kelas kuliah
        const kodeMk = String(row.kode_mata_kuliah || '').trim();
        const namaKelas = String(row.nama_kelas || '').trim();
        const idSem = row.__id_semester;
        
        if (kodeMk && namaKelas && idSem) {
          const kelas = await lookupEngine.lookupDetailKelasKuliah(kodeMk, namaKelas, idSem);
          if (kelas) {
            row.__id_kelas_kuliah = kelas.id_kelas_kuliah;
          } else {
            row.__errors.nama_kelas = 'Kelas tidak ditemukan';
          }
        } else {
          if (!kodeMk) row.__errors.kode_mata_kuliah = row.__errors.kode_mata_kuliah || 'Kode MK kosong';
          if (!namaKelas) row.__errors.nama_kelas = 'Nama kelas kosong';
          if (!idSem) row.__errors.periode = 'Semester tidak valid';
        }

      // 3. Mahasiswa by NIM
      if (row.nim) {
        const regMhs = await lookupEngine.lookupRegistrasiMahasiswa(String(row.nim).trim());
        if (regMhs) {
          row.__id_registrasi_mahasiswa = regMhs.id_registrasi_mahasiswa;
          row.__id_mahasiswa = regMhs.id_mahasiswa;
          row.nama_mahasiswa = regMhs.nama_mahasiswa || row.nama_mahasiswa;
        } else {
          row.__errors.nim = 'Mahasiswa tidak ditemukan';
        }
      } else {
        row.__errors.nim = 'NIM harus diisi';
      }

      const errs = Object.values(row.__errors).filter(m => m);
      row.status = errs.length > 0 ? errs.join('; ') : 'OK';
    }
  },

  InsertKomponenEvaluasiKelas: {
    targetFields: [
      'periode',
      'kode_mata_kuliah', 'nama_mata_kuliah',
      'nama_prodi',
      'nama_kelas',
      'aktivitas_partisipatif',
      'hasil_proyek',
      'tugas',
      'quiz',
      'uts',
      'uas',
    ],
    requiredFields: ['periode', 'kode_mata_kuliah', 'nama_kelas', 'aktivitas_partisipatif', 'tugas', 'quiz', 'uts', 'uas'],
    // Mengembalikan array dari record (multiple komponen)
    transformFn: function(row) {
      const records = [];

      const komponenDefs = [
        { field: 'aktivitas_partisipatif', jenis: 2, nama_inggris: 'Presence' ,nama: 'Aktivitas Partisipatif', urut: 1 },
        { field: 'hasil_proyek', jenis: 3, nama_inggris: 'Project' ,nama: 'Hasil Proyek', urut: 2 },
        { field: 'tugas', jenis: 4, nama_inggris: 'TGS' ,nama: 'TGS', urut: 3 },
        { field: 'quiz', jenis: 4, nama_inggris: 'QUIZ' ,nama: 'QIZ', urut: 4 },
        { field: 'uts', jenis: 4, nama_inggris: 'UTS' ,nama: 'UTS', urut: 5 },
        { field: 'uas', jenis: 4, nama_inggris: 'UAS' ,nama: 'UAS', urut: 6 },
      ];

      for (const def of komponenDefs) {
        const bobot = parseFloat(row[def.field]) || 0;
        if (bobot > 0) {
          const existingInfo = row.__existing_komponen_info && row.__existing_komponen_info[def.field];
          if (existingInfo) {
            // Komponen sudah ada
            if (Math.abs(existingInfo.bobot - bobot) < 0.01) {
              // Bobot sama → tidak perlu diubah
              records.push({
                type: 'unchanged',
                _display: {
                  kode_mata_kuliah: row.kode_mata_kuliah,
                  komponen: def.nama,
                  bobot: bobot,
                  kelas: row.nama_kelas,
                  aksi: 'sudah sesuai'
                }
              });
            } else {
              // Bobot berbeda → update
              records.push({
                type: 'existing',
                key: { id_komponen_evaluasi: existingInfo.id },
                record: {
                  id_kelas_kuliah: row.__id_kelas_kuliah || '',
                  id_jenis_evaluasi: def.jenis,
                  nama: def.nama,
                  nama_inggris: def.nama_inggris,
                  nomor_urut: def.urut,
                  bobot_evaluasi: bobot
                },
                _display: {
                  kode_mata_kuliah: row.kode_mata_kuliah,
                  komponen: def.nama,
                  bobot: bobot,
                  kelas: row.nama_kelas,
                  aksi: 'update otomatis'
                }
              });
            }
          } else {
            // Belum ada → insert
            records.push({
              id_kelas_kuliah: row.__id_kelas_kuliah || '',
              id_jenis_evaluasi: def.jenis,
              nama: def.nama,
              nama_inggris: def.nama_inggris,
              nomor_urut: def.urut,
              bobot_evaluasi: bobot,
              _display: {
                kode_mata_kuliah: row.kode_mata_kuliah,
                komponen: def.nama,
                bobot: bobot,
                kelas: row.nama_kelas,
                aksi: 'insert'
              }
            });
          }
        }
      }
      return records;
    },
    performLookup: async function(row, lookupEngine) {
      row.__errors = {};
      // 1. Semester
      if (row.periode) {
        const sem = await lookupEngine.lookupSemester(String(row.periode).trim());
        row.__id_semester = sem?.id_semester || String(row.periode).trim();
      } else {
        row.__errors.periode = 'Periode harus diisi';
      }

      // 2. Mata kuliah & Prodi
      if (row.kode_mata_kuliah) {
        const mk = await lookupEngine.lookupMataKuliah(String(row.kode_mata_kuliah).trim());
        if (mk) {
          row.nama_mata_kuliah = mk.nama_mata_kuliah || row.nama_mata_kuliah;
          row.__id_matkul = mk._raw?.id_matkul || mk._raw?.id_mata_kuliah || '';
          if (mk.nama_prodi) row.nama_prodi = mk.nama_prodi;
        } else {
          row.__errors.kode_mata_kuliah = 'Mata kuliah tidak ditemukan';
        }
      }

      // 3. Kelas
      const kodeMk = String(row.kode_mata_kuliah || '').trim();
      const namaKelas = String(row.nama_kelas || '').trim();
      const idSem = row.__id_semester;
      if (kodeMk && namaKelas && idSem) {
        const kelas = await lookupEngine.lookupDetailKelasKuliah(kodeMk, namaKelas, idSem);
        if (kelas) row.__id_kelas_kuliah = kelas.id_kelas_kuliah;
        else row.__errors.nama_kelas = 'Kelas tidak ditemukan';
      } else {
        if (!kodeMk) row.__errors.kode_mata_kuliah = 'Kode MK kosong';
        if (!namaKelas) row.__errors.nama_kelas = 'Nama kelas kosong';
        if (!idSem) row.__errors.periode = 'Semester tidak valid';
      }

      // 4. Cek komponen yang sudah ada
      if (row.__id_kelas_kuliah) {
        const komponenDefs = [
          { field: 'aktivitas_partisipatif', jenis: 2, nama_inggris: 'Presence' ,nama: 'Aktivitas Partisipatif', urut: 1 },
          { field: 'hasil_proyek', jenis: 3, nama_inggris: 'Project' ,nama: 'Hasil Proyek', urut: 2 },
          { field: 'tugas', jenis: 4, nama_inggris: 'TGS' ,nama: 'TGS', urut: 3 },
          { field: 'quiz', jenis: 4, nama_inggris: 'QUIZ' ,nama: 'QIZ', urut: 4 },
          { field: 'uts', jenis: 4, nama_inggris: 'UTS' ,nama: 'UTS', urut: 5 },
          { field: 'uas', jenis: 4, nama_inggris: 'UAS' ,nama: 'UAS', urut: 6 },
        ];

        row.__existing_komponen_info = {};
        for (const def of komponenDefs) {
          const komponen = await lookupEngine.lookupKomponenEvaluasiByIdUrut(
            row.__id_kelas_kuliah,
            def.jenis,
            def.urut
          );
          if (komponen && komponen.id_komponen_evaluasi) {
            row.__existing_komponen_info[def.field] = {
              id: komponen.id_komponen_evaluasi,
              bobot: komponen.bobot_evaluasi ? parseFloat(komponen.bobot_evaluasi) : 0
            };
          }
        }
      }

      const errs = Object.values(row.__errors).filter(m => m);
      row.status = errs.length > 0 ? errs.join('; ') : 'OK';
    }
  },

  InsertRencanaEvaluasi: {
    targetFields: [
      'periode',
      'kode_mata_kuliah', 'nama_mata_kuliah',
      'nama_kelas',
      'id_jenis_evaluasi',
      'nama_evaluasi',
      'nomor_urut', 'bobot_evaluasi', 
    ],
    requiredFields: ['periode', 'kode_mata_kuliah', 'nama_kelas', 'id_jenis_evaluasi', 'nama_evaluasi', 'nomor_urut', 'bobot_evaluasi'],
    transformFn: function(row) {

      // Pastikan deskripsi selalu string valid, bukan null/undefined
      const deskIndo = row.deskripsi_indonesia ? sanitizeText(row.deskripsi_indonesia) : '';
      const deskInggris = row.deskripsi_inggris ? sanitizeText(row.deskripsi_inggris) : '';

      return {
        id_jenis_evaluasi: parseInt(row.id_jenis_evaluasi) || 1,
        id_matkul: row.__id_matkul || '',
        nama_evaluasi: sanitizeText(row.nama_evaluasi || ''),
        deskripsi_indonesia: deskIndo || '',
        deskripsi_inggris: deskInggris || '',
        nomor_urut: parseInt(row.nomor_urut) || '',
        bobot_evaluasi: parseFloat(row.bobot_evaluasi) || '',
        _display: {
          kode_mata_kuliah: row.kode_mata_kuliah,
          nama_mata_kuliah: row.nama_mata_kuliah,
          nama_evaluasi: row.nama_evaluasi,
          kelas: row.nama_kelas
        }
      };
    },
    performLookup: async function(row, lookupEngine) {
      row.__errors = {};

      // Fallback: jika nama_evaluasi atau nomor_urut kosong, ambil dari __original (data mentah Excel)
      if ((!row.nama_evaluasi || row.nama_evaluasi.trim() === '') && row.__original) {
        const candidates = ['Nama Komponen Evaluasi', 'nama_evaluasi', 'Nama Evaluasi'];
        for (const c of candidates) {
          if (row.__original[c] && String(row.__original[c]).trim() !== '') {
            row.nama_evaluasi = String(row.__original[c]).trim();
            break;
          }
        }
      }
      if ((!row.nomor_urut || row.nomor_urut === '') && row.__original) {
        const candidates = ['Nomor Urut', 'nomor_urut', 'No Urut'];
        for (const c of candidates) {
          if (row.__original[c] && String(row.__original[c]).trim() !== '') {
            row.nomor_urut = String(row.__original[c]).trim();
            break;
          }
        }
      }
      if ((!row.bobot_evaluasi || row.bobot_evaluasi === '') && row.__original) {
        const candidates = ['Bobot Evaluasi', 'bobot_evaluasi', 'Bobot'];
        for (const c of candidates) {
          if (row.__original[c] && String(row.__original[c]).trim() !== '') {
            row.bobot_evaluasi = String(row.__original[c]).trim();
            break;
          }
        }
      }

      // === PASTIKAN DATA DARI EXCEL TERBACA ===
      if (row.__original) {
        const candidates = {
          nama_evaluasi: ['Nama Komponen Evaluasi', 'nama_evaluasi', 'Nama Evaluasi'],
          nomor_urut: ['Nomor Urut', 'nomor_urut', 'No Urut'],
          bobot_evaluasi: ['Bobot Evaluasi', 'bobot_evaluasi', 'Bobot']
        };
        for (const field of Object.keys(candidates)) {
          if (!row[field] || String(row[field]).trim() === '') {
            for (const key of candidates[field]) {
              if (row.__original[key] && String(row.__original[key]).trim() !== '') {
                row[field] = String(row.__original[key]).trim();
                break;
              }
            }
          }
        }
      }

      // 1. Semester dari Periode
      if (row.periode) {
        const sem = await lookupEngine.lookupSemester(String(row.periode).trim());
        row.__id_semester = sem?.id_semester || String(row.periode).trim();
      } else {
        row.__errors.periode = 'Periode harus diisi';
      }

      // 2. Mata Kuliah
      if (row.kode_mata_kuliah) {
        const mk = await lookupEngine.lookupMataKuliah(String(row.kode_mata_kuliah).trim());
        if (mk) {
          row.nama_mata_kuliah = mk.nama_mata_kuliah || row.nama_mata_kuliah;
          row.__id_matkul = mk._raw?.id_matkul || mk._raw?.id_mata_kuliah || '';
        } else {
          row.__errors.kode_mata_kuliah = 'Mata kuliah tidak ditemukan';
        }
      }

      // 3. Kelas kuliah
      const kodeMk = String(row.kode_mata_kuliah || '').trim();
      const namaKelas = String(row.nama_kelas || '').trim();
      const idSem = row.__id_semester;
      if (kodeMk && namaKelas && idSem) {
        const kelas = await lookupEngine.lookupDetailKelasKuliah(kodeMk, namaKelas, idSem);
        if (kelas) {
          row.__id_kelas_kuliah = kelas.id_kelas_kuliah;
        } else {
          row.__errors.nama_kelas = 'Kelas tidak ditemukan. Pastikan kelas sudah di-InsertKelasKuliah.';
        }
      } else {
        if (!kodeMk) row.__errors.kode_mata_kuliah = row.__errors.kode_mata_kuliah || 'Kode MK kosong';
        if (!namaKelas) row.__errors.nama_kelas = 'Nama kelas kosong';
        if (!idSem) row.__errors.periode = 'Semester tidak valid';
      }

      // 4. Ambil komponen evaluasi HANYA jika kelas ditemukan
      if (row.__id_kelas_kuliah && row.id_jenis_evaluasi && !row.__errors.nama_kelas) {
        const komponen = await lookupEngine.lookupKomponenEvaluasi(
          row.__id_kelas_kuliah,
          parseInt(row.id_jenis_evaluasi),
          row.nama_evaluasi || undefined
        );
        if (komponen) {
          if (!row.nama_evaluasi || row.nama_evaluasi.trim() === '') {
            row.nama_evaluasi = komponen.nama_evaluasi || '';
          }
          if (!row.nomor_urut || row.nomor_urut === '') {
            row.nomor_urut = komponen.nomor_urut;
          }
          if (!row.bobot_evaluasi || row.bobot_evaluasi === '') {
            row.bobot_evaluasi = komponen.bobot_evaluasi;
          }
        }
      }

      // 5. Validasi
      if (!row.nama_evaluasi || String(row.nama_evaluasi).trim() === '') {
        row.__errors.nama_evaluasi = 'Nama evaluasi harus diisi';
      }
      if (!row.nomor_urut) {
        row.__errors.nomor_urut = 'Nomor urut harus diisi';
      }
      const bobot = parseFloat(row.bobot_evaluasi);
      if (isNaN(bobot) || bobot < 0 || bobot > 100) {
        row.__errors.bobot_evaluasi = 'Bobot harus 0-100';
      }
      const jenis = parseInt(row.id_jenis_evaluasi);
      if (isNaN(jenis) || jenis < 1 || jenis > 4) {
        row.__errors.id_jenis_evaluasi = 'ID jenis evaluasi harus 1-4';
      }

      const errs = Object.values(row.__errors).filter(m => m);
      row.status = errs.length > 0 ? errs.join('; ') : 'OK';
    }
  },

  UpdateNilaiLengkap: {
    targetFields: [
      'periode',
      'nama_prodi',
      'nim', 'nama_mahasiswa',
      'kode_mata_kuliah', 'nama_mata_kuliah', 'nama_kelas',
      'nilai_angka', 'nilai_indeks', 'nilai_huruf',
      'aktivitas_partisipatif', 'hasil_proyek', 'quiz', 'tugas', 'uts', 'uas',
    ],
    requiredFields: ['periode', 'kode_mata_kuliah', 'nama_kelas', 'nim','nilai_angka', 'nilai_indeks', 'nilai_huruf',],
    transformFn: function(row) {
      const records = [];

      // --- 1. Record untuk nilai akhir ---
      records.push({
        _action: 'nilai_akhir',
        key: {
          id_registrasi_mahasiswa: row.__id_registrasi_mahasiswa || '',
          id_kelas_kuliah: row.__id_kelas_kuliah || ''
        },
        record: {
          nilai_angka: String(row.nilai_angka || '').trim(),
          nilai_indeks: String(row.nilai_indeks || '').trim(),
          nilai_huruf: String(row.nilai_huruf || '').trim()
        },
        _display: {
          kode_mata_kuliah: row.kode_mata_kuliah,
          nama_mahasiswa: row.nama_mahasiswa || row.nim,
          kelas: row.nama_kelas,
          tipe: 'Nilai Akhir'
        }
      });

      // --- 2. Record untuk setiap komponen ---
      const komponenDefs = [
        { field: 'aktivitas_partisipatif', jenis: 2, nama: 'Aktivitas Partisipatif', urut: 1 },
        { field: 'hasil_proyek', jenis: 3, nama: 'Hasil Proyek', urut: 2 },
        { field: 'tugas', jenis: 4, nama: 'TGS', urut: 3 },
        { field: 'quiz', jenis: 4, nama: 'QIZ', urut: 4 },
        { field: 'uts', jenis: 4, nama: 'UTS', urut: 5 },
        { field: 'uas', jenis: 4, nama: 'UAS', urut: 6 },
      ];

      for (const def of komponenDefs) {
        const raw = parseFloat(row[def.field]) || 0;
        const nilai = Math.round(raw);
        if (nilai > 0) {
          const info = row.__existing_komponen_info && row.__existing_komponen_info[def.field];
          const idKomponen = info ? info.id : null;
          if (idKomponen) {
            records.push({
              _action: 'nilai_komponen',
              key: {
                id_komponen_evaluasi: idKomponen,
                id_registrasi_mahasiswa: row.__id_registrasi_mahasiswa || ''
              },
              record: {
                nilai_komponen_evaluasi: nilai
              },
              _display: {
                kode_mata_kuliah: row.kode_mata_kuliah,
                nama_mahasiswa: row.nama_mahasiswa || row.nim,
                kelas: row.nama_kelas,
                komponen: def.nama,
                nilai: nilai,
                tipe: 'Nilai Komponen'
              }
            });
          } else {
            if (!row.__errors) row.__errors = {};
            row.__errors[def.field] = `Komponen ${def.nama} tidak ditemukan`;
          }
        }
      }

      return records;
    },
    performLookup: async function(row, lookupEngine) {
      row.__errors = {};

      // 1. Semester
      if (row.periode) {
        const sem = await lookupEngine.lookupSemester(String(row.periode).trim());
        row.__id_semester = sem?.id_semester || String(row.periode).trim();
      } else {
        row.__errors.periode = 'Periode harus diisi';
      }

      // 2. Mahasiswa by NIM
      if (row.nim) {
        const mhs = await lookupEngine.lookupRegistrasiMahasiswa(String(row.nim).trim());
        if (mhs) {
          row.__id_registrasi_mahasiswa = mhs.id_registrasi_mahasiswa;
          row.nama_mahasiswa = mhs.nama_mahasiswa || row.nama_mahasiswa;
        } else {
          row.__errors.nim = 'Mahasiswa tidak ditemukan';
        }
      } else {
        row.__errors.nim = 'NIM harus diisi';
      }

      // 3. Mata kuliah (untuk referensi)
      if (row.kode_mata_kuliah) {
        const mk = await lookupEngine.lookupMataKuliah(String(row.kode_mata_kuliah).trim());
        if (mk) {
          row.nama_mata_kuliah = mk.nama_mata_kuliah || row.nama_mata_kuliah;
          if (mk.nama_prodi) row.nama_prodi = mk.nama_prodi;
        }
      }

      // 4. Kelas
      const kodeMk = String(row.kode_mata_kuliah || '').trim();
      const namaKelas = String(row.nama_kelas || '').trim();
      const idSem = row.__id_semester;
      if (kodeMk && namaKelas && idSem) {
        const kelas = await lookupEngine.lookupDetailKelasKuliah(kodeMk, namaKelas, idSem);
        if (kelas) {
          row.__id_kelas_kuliah = kelas.id_kelas_kuliah;
        } else {
          row.__errors.nama_kelas = 'Kelas tidak ditemukan';
        }
      } else {
        if (!kodeMk) row.__errors.kode_mata_kuliah = 'Kode MK kosong';
        if (!namaKelas) row.__errors.nama_kelas = 'Nama kelas kosong';
        if (!idSem) row.__errors.periode = 'Semester tidak valid';
      }

      // 5. Dapatkan ID komponen
      if (row.__id_kelas_kuliah) {
        const komponenDefs = [
          { field: 'aktivitas_partisipatif', jenis: 2, urut: 1 },
          { field: 'hasil_proyek', jenis: 3, urut: 2 },
          { field: 'tugas', jenis: 4, urut: 3 },
          { field: 'quiz', jenis: 4, urut: 4 },
          { field: 'uts', jenis: 4, urut: 5 },
          { field: 'uas', jenis: 4, urut: 6 },
        ];

        row.__existing_komponen_info = {};
        for (const def of komponenDefs) {
          const komponen = await lookupEngine.lookupKomponenEvaluasiByIdUrut(
            row.__id_kelas_kuliah,
            def.jenis,
            def.urut
          );
          if (komponen && komponen.id_komponen_evaluasi) {
            row.__existing_komponen_info[def.field] = {
              id: komponen.id_komponen_evaluasi,
              bobot: parseFloat(komponen.bobot) || 0
            };
          }
        }
      }

      const errs = Object.values(row.__errors).filter(m => m);
      row.status = errs.length > 0 ? errs.join('; ') : 'OK';
    }
  },

  InsertAktivitasMahasiswaLengkap: {
    targetFields: [
      'periode', 'jenis_aktivitas_nama', 'judul', 'jenis_anggota_nama',
      'nim', 'nama_mahasiswa', 'jenis_peran_nama',
      'kode_prodi', 'nama_prodi',
      'lokasi', 'sk_tugas', 'tanggal_sk_tugas',
      'tanggal_mulai', 'tanggal_selesai',
      'keterangan',
      'status'
    ],
    requiredFields: [
      'periode', 'jenis_aktivitas_nama', 'judul', 'jenis_anggota_nama',
      'kode_prodi',
      'nim', 'jenis_peran_nama'
    ],
    transformFn: function(row) {
      // Bangun payload aktivitas
      const aktivitas = {
        program_mbkm: '0',
        jenis_anggota: (row.jenis_anggota_nama || '').trim().toLowerCase() === 'kelompok' ? '1' : '0',
        id_jenis_aktivitas: parseInt(row.id_jenis_aktivitas) || '',
        id_prodi: row.__id_prodi || '',
        id_semester: row.__id_semester || '',
        judul: sanitizeText(row.judul || ''),
        lokasi: sanitizeText(row.lokasi || ''),
        sk_tugas: row.sk_tugas ? String(row.sk_tugas).trim() : '',
        tanggal_sk_tugas: row.tanggal_sk_tugas ? String(row.tanggal_sk_tugas).trim() : '',
        tanggal_mulai: row.tanggal_mulai ? String(row.tanggal_mulai).trim() : '',
        tanggal_selesai: row.tanggal_selesai ? String(row.tanggal_selesai).trim() : '',
        keterangan: sanitizeText(row.keterangan || ''),
      };

      // Bangun payload anggota (tanpa id_aktivitas dulu, akan diisi oleh api.js)
      const peranInput = (row.jenis_peran_nama || '').trim().toLowerCase();
      let jenisPeran = '';
      if (peranInput === 'ketua') jenisPeran = '1';
      else if (peranInput === 'anggota') jenisPeran = '2';
      else if (peranInput === 'personal' || peranInput === 'individu') jenisPeran = '3';
      else jenisPeran = '3';

      const anggota = {
        id_registrasi_mahasiswa: row.__id_registrasi_mahasiswa || '',
        jenis_peran: jenisPeran,
      };

      return {
        aktivitas,
        anggota,
        _display: {
          judul: row.judul,
          nim: row.nim,
          nama_mahasiswa: row.nama_mahasiswa || row.nim,
          kode_prodi: row.kode_prodi
        }
      };
    },
    performLookup: async function(row, lookupEngine) {
      row.__errors = {};

      // 1. Semester
      if (row.periode) {
        const sem = await lookupEngine.lookupSemester(String(row.periode).trim());
        row.__id_semester = sem?.id_semester || row.periode;
      } else {
        row.__errors.periode = 'Periode harus diisi';
      }

      // 2. Prodi
      if (row.kode_prodi) {
        const prodi = await lookupEngine.lookupProdi(String(row.kode_prodi).trim());
        if (prodi) {
          row.__id_prodi = prodi.id_prodi;
          row.nama_prodi = prodi.nama_prodi || row.nama_prodi;
        } else {
          row.__errors.kode_prodi = 'Prodi tidak ditemukan';
        }
      } else if (row.nama_prodi) {
        const prodi = await lookupEngine.lookupProdiByName(String(row.nama_prodi).trim());
        if (prodi) {
          row.__id_prodi = prodi.id_prodi;
          row.kode_prodi = prodi.kode_prodi;
        } else {
          row.__errors.nama_prodi = 'Nama prodi tidak ditemukan';
        }
      }

      // 3. Jenis Aktivitas (lookup)
      const refLookups = [
        ['jenis_aktivitas_nama', 'id_jenis_aktivitas', 'GetJenisAktivitasMahasiswa', 'nama_jenis_aktivitas_mahasiswa', 'id_jenis_aktivitas_mahasiswa'],
      ];
      for (const args of refLookups) {
        await lookupEngine.lookupReferensi(...args, row);
      }

      // 4. Mahasiswa by NIM
      if (row.nim || row.nama_mahasiswa) {
        const mhs = await lookupEngine.lookupRegistrasiMahasiswa(String(row.nim).trim());
        const namaMhs = await lookupEngine.lookupMahasiswaByNama(String(row.nama_mahasiswa).trim());

        if (mhs) {
          row.__id_registrasi_mahasiswa = mhs.id_registrasi_mahasiswa;
          row.nim = mhs.nim || row.nim;
          row.nama_mahasiswa = mhs.nama_mahasiswa || row.nama_mahasiswa;
          
        } else if (namaMhs) {
          // 4. Jika NIM tidak ditemukan cari berdasarkan nama lengkap          
            if (namaMhs) {
              row.__id_registrasi_mahasiswa = namaMhs.id_registrasi_mahasiswa;
              row.nim = namaMhs.nim || row.nim;
            } else {
              row.__errors.nama = 'Mahasiswa tidak ditemukan berdasarkan Nama';
            }
          
        }
      } else {
        row.__errors.nim = 'NIM harus diisi';
        row.__errors.nama = 'Nama Mahasiswa harus diisi';
      } 
      

      const errs = Object.values(row.__errors).filter(m => m);
      row.status = errs.length > 0 ? errs.join('; ') : 'OK';
    }
  },

  InsertBimbingMahasiswa: {
    targetFields: [
      'nim', 'nama_mahasiswa',
      'id_aktivitas', 'judul',
      'nama_dosen', 'nidn', 'nuptk',
      'pembimbing_ke',
      'id_kategori_kegiatan', 'kategori_kegiatan_nama',
      'status'
    ],
    requiredFields: ['nim', 'nama_dosen', 'pembimbing_ke', 'kategori_kegiatan_nama'],
    transformFn: function(row) {
      return {
        id_aktivitas: row.__id_aktivitas || row.id_aktivitas || '',
        id_kategori_kegiatan: parseInt(row.id_kategori_kegiatan) || '',
        id_dosen: row.__id_dosen || '',
        pembimbing_ke: parseInt(row.pembimbing_ke) || 1,
        _display: {
          judul: row.judul || '',
          nim: row.nim,
          nama_mahasiswa: row.nama_mahasiswa || row.nim,
          nama_dosen: row.nama_dosen || ''
        }
      };
    },
    performLookup: async function(row, lookupEngine) {
      row.__errors = {};

      // 1. Ambil data aktivitas & mahasiswa dari GetListAnggotaAktivitasMahasiswa
      if (row.nim) {
        const anggota = await lookupEngine.lookupAktivitasByNim(String(row.nim).trim());
        if (anggota && anggota.id_aktivitas) {
          row.__id_aktivitas = anggota.id_aktivitas;
          row.id_aktivitas = anggota.id_aktivitas;
          row.judul = anggota.judul || row.judul;
          row.nama_mahasiswa = anggota.nama_mahasiswa || row.nama_mahasiswa;
        } else {
          row.__errors.nim = 'Data anggota aktivitas untuk NIM ini tidak ditemukan';
        }
      } else {
        row.__errors.nim = 'NIM harus diisi';
      }

      // 2. Cari dosen berdasarkan nama
      if (row.nama_dosen) {
        const dosen = await lookupEngine.lookupDosenByNama(String(row.nama_dosen).trim());
        if (dosen) {
          row.__id_dosen = dosen.id_dosen;
          row.nidn = dosen.nidn || row.nidn;
          row.nuptk = dosen.nuptk || row.nuptk;
          row.nama_dosen = dosen.nama_dosen || row.nama_dosen;
        } else {
          row.__errors.nama_dosen = 'Dosen tidak ditemukan';
        }
      } else {
        row.__errors.nama_dosen = 'Nama dosen harus diisi';
      }

      // 3. Kategori kegiatan
      const refLookups = [
        ['kategori_kegiatan_nama', 'id_kategori_kegiatan', 'GetKategoriKegiatan', 'nama_kategori_kegiatan', 'id_kategori_kegiatan'],
      ];
      for (const args of refLookups) {
        await lookupEngine.lookupReferensi(...args, row);
      }
      if (!row.id_kategori_kegiatan) {
        row.__errors.kategori_kegiatan_nama = 'Kategori kegiatan tidak ditemukan';
      }

      // 4. Validasi pembimbing_ke
      if (!row.pembimbing_ke || isNaN(parseInt(row.pembimbing_ke))) {
        row.__errors.pembimbing_ke = 'Pembimbing ke harus diisi (1/2)';
      }

      const errs = Object.values(row.__errors).filter(m => m);
      row.status = errs.length > 0 ? errs.join('; ') : 'OK';
    }
  },

  InsertUjiMahasiswa: {
    targetFields: [
      'nim', 'nama_mahasiswa',
      'id_aktivitas', 'judul',
      'nama_dosen', 'nidn', 'nuptk',
      'penguji_ke',
      'id_kategori_kegiatan', 'kategori_kegiatan_nama',
      'status'
    ],
    requiredFields: ['nim', 'nama_dosen', 'penguji_ke', 'kategori_kegiatan_nama'],
    transformFn: function(row) {
      return {
        id_aktivitas: row.__id_aktivitas || row.id_aktivitas || '',
        id_kategori_kegiatan: parseInt(row.id_kategori_kegiatan) || '',
        id_dosen: row.__id_dosen || '',
        penguji_ke: parseInt(row.penguji_ke) || 1,
        _display: {
          judul: row.judul || '',
          nim: row.nim,
          nama_mahasiswa: row.nama_mahasiswa || row.nim,
          nama_dosen: row.nama_dosen || ''
        }
      };
    },
    performLookup: async function(row, lookupEngine) {
      row.__errors = {};

      // 1. Ambil data aktivitas & mahasiswa dari GetListAnggotaAktivitasMahasiswa
      if (row.nim) {
        const anggota = await lookupEngine.lookupAktivitasByNim(String(row.nim).trim());
        if (anggota && anggota.id_aktivitas) {
          row.__id_aktivitas = anggota.id_aktivitas;
          row.id_aktivitas = anggota.id_aktivitas;
          row.judul = anggota.judul || row.judul;
          row.nama_mahasiswa = anggota.nama_mahasiswa || row.nama_mahasiswa;
        } else {
          row.__errors.nim = 'Data anggota aktivitas untuk NIM ini tidak ditemukan';
        }
      } else {
        row.__errors.nim = 'NIM harus diisi';
      }

      // 2. Cari dosen berdasarkan nama
      if (row.nama_dosen) {
        const dosen = await lookupEngine.lookupDosenByNama(String(row.nama_dosen).trim());
        if (dosen) {
          row.__id_dosen = dosen.id_dosen;
          row.nidn = dosen.nidn || row.nidn;
          row.nuptk = dosen.nuptk || row.nuptk;
          row.nama_dosen = dosen.nama_dosen || row.nama_dosen;
        } else {
          row.__errors.nama_dosen = 'Dosen tidak ditemukan';
        }
      } else {
        row.__errors.nama_dosen = 'Nama dosen harus diisi';
      }

      // 3. Kategori kegiatan
      const refLookups = [
        ['kategori_kegiatan_nama', 'id_kategori_kegiatan', 'GetKategoriKegiatan', 'nama_kategori_kegiatan', 'id_kategori_kegiatan'],
      ];
      for (const args of refLookups) {
        await lookupEngine.lookupReferensi(...args, row);
      }
      
      if (!row.id_kategori_kegiatan) {
        row.__errors.kategori_kegiatan_nama = 'Kategori kegiatan tidak ditemukan';
      }

      // 4. Validasi penguji_ke
      if (!row.penguji_ke || isNaN(parseInt(row.penguji_ke))) {
        row.__errors.penguji_ke = 'Penguji ke harus diisi (1/2/3)';
      }

      const errs = Object.values(row.__errors).filter(m => m);
      row.status = errs.length > 0 ? errs.join('; ') : 'OK';
    }
  },

  


};

export function renderInsertView(container) {
  let currentMethod = 'InsertKelasKuliah';
  let rawExcelData = null;
  let headers = [];
  let mapping = {};
  let gridData = [];
  let gridEditor = null;
  let originalBackup = [];
  const api = new NeoFeederAPI();
  const lookupEngine = new LookupEngine(api);
  let importProcess = null;

  function getConfig() {
    return METHOD_CONFIG[currentMethod] || METHOD_CONFIG['InsertKelasKuliah'];
  }

  container.innerHTML = `
  
    <div id="wizard-container" class="space-y-6">
      <div id="step1" class="glass p-6 rounded-2xl">
        <h3 class="text-xl font-bold mb-4">Step 1: Pilih Method Import</h3>
          <select id="method-select" class="w-full p-3 rounded-xl cursor-pointer bg-white dark:bg-gray-800">
            <option value="">--Pilih Method--</option>
            ${Object.entries(METHOD_GROUPS).map(([groupName, methods]) => `
              <optgroup label="${groupName}">
                ${methods.map(m => `<option value="${m.value}">${m.label}</option>`).join('')}
              </optgroup>
            `).join('')}
          </select>
        <button id="template-btn" class="mt-2 px-6 py-2 bg-teal-600 text-white rounded-xl cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed" disabled>📝 Unduh Template Xlxs</button>
        <button id="next-to-step2" class="mt-4 px-6 py-2 bg-blue-600 text-white rounded-xl cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed" disabled>Selanjutnya</button>

      </div>
      <div id="step2" class="glass p-6 rounded-2xl hidden">
        <h3 class="text-xl font-bold mb-4">Step 2: Upload Excel & Auto Mapping</h3>
        <div id="drop-zone" class="border-2 border-dashed border-gray-400 dark:border-gray-600 rounded-xl p-8 text-center cursor-pointer">
          <p>Drag & drop file Excel di sini atau klik untuk memilih</p>
          <input type="file" id="file-input" accept=".xlsx,.xls,.csv" class="hidden">
        </div>
        <div id="sheet-selector" class="mt-4 hidden">
          <label>Pilih Sheet:</label>
          <select id="sheet-list" class="p-2 rounded-xl ml-2 bg-white dark:bg-gray-800"></select>
        </div>
        <div id="mapping-status" class="mt-4 text-sm"></div>
        <button id="run-lookup" class="mt-4 px-6 py-2 bg-green-600 text-white rounded-xl hidden">Jalankan Ulang Lookup</button>

        <!-- Overlay loading saat proses upload/lookup -->
        <div id="wizard-loading-overlay"
            class="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm
                    flex flex-col items-center justify-center hidden">
          <div class="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl p-8
                      flex flex-col items-center gap-4 max-w-sm w-full mx-4">
            <!-- Spinner animasi (tailwind animate-spin) -->
            <div class="relative w-16 h-16">
              <div class="absolute inset-0 rounded-full border-4 border-blue-100 dark:border-gray-700"></div>
              <div class="absolute inset-0 rounded-full border-4 border-transparent
                          border-t-blue-600 animate-spin"></div>
              <div class="absolute inset-0 flex items-center justify-center text-2xl">📊</div>
            </div>

            <div class="text-center">
              <div id="wizard-loading-title" class="font-semibold text-gray-800 dark:text-gray-100">
                Membaca file Excel...
              </div>
              <div id="wizard-loading-detail" class="text-sm text-gray-500 dark:text-gray-400 mt-1">
                Mohon tunggu sebentar
              </div>
            </div>

            <!-- Progress bar (opsional untuk lookup) -->
            <div id="wizard-loading-progress-wrapper" class="w-full hidden">
              <div class="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2 overflow-hidden">
                <div id="wizard-loading-progress-fill"
                    class="bg-blue-600 h-2 rounded-full transition-all duration-300"
                    style="width:0%"></div>
              </div>
              <div id="wizard-loading-count" class="text-xs text-gray-500 dark:text-gray-400 text-right mt-1"></div>
            </div>
          </div>
        </div>

        <div id="grid-container" class="mt-6 overflow-auto"></div>
        <div class="mt-4 flex space-x-2 flex-wrap gap-y-2">
          <button id="delete-selected-btn" class="px-4 py-2 bg-red-500 text-white rounded-xl cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed" disabled>Hapus Terpilih (<span id="selected-count">0</span>)</button>
          <button id="delete-empty-btn" class="px-4 py-2 bg-yellow-500 text-white rounded-xl cursor-pointer">Hapus Baris Kosong</button>
          <button id="delete-dup-btn" class="px-4 py-2 bg-yellow-500 text-white rounded-xl cursor-pointer">Hapus Duplikat</button>
          <button id="restore-btn" class="px-4 py-2 bg-gray-500 text-white rounded-xl cursor-pointer" title="Kembalikan data ke kondisi awal setelah upload Excel (lookup & edit manual akan hilang)">Restore</button>
          
          <button id="next-to-step3" class="px-6 py-2 bg-blue-600 text-white rounded-xl cursor-pointer ml-auto">Import Data</button>
        </div>
      </div>
      <div id="step3" class="glass p-6 rounded-2xl hidden">
        <h3 class="text-xl font-bold mb-4">Step 3: Import Progress</h3>
        <div id="progress-wrapper" class="mb-4">
          <div class="flex justify-between items-center mb-1.5 text-sm">
            <span class="font-medium text-gray-700 dark:text-gray-300">Progress Import</span>
            <span id="stat-pct" class="font-mono text-gray-600 dark:text-gray-400 tabular-nums">0/0 (0.0%)</span>
          </div>
          <div class="w-full h-4 bg-gray-300 dark:bg-gray-700 rounded-full overflow-hidden">
            <div id="progress-fill" class="h-4 bg-gradient-to-r from-blue-500 via-blue-600 to-indigo-600 rounded-full transition-all duration-300" style="width:0%"></div>
          </div>
        </div>
        <div id="import-stats" class="grid grid-cols-2 md:grid-cols-5 gap-4 mb-4">
          <div>Success: <span id="stat-success">0</span></div>
          <div>Failed: <span id="stat-failed">0</span></div>
          <div>Skipped: <span id="stat-skipped">0</span></div>
          <div>Durasi:  <span id="stat-elapsed">00:00</span></div>
          <div>ETA: <span id="stat-eta">-</span></div>
        </div>
        <div id="import-log" class="mt-4 h-48 overflow-y-auto bg-gray-100 dark:bg-gray-800 p-3 rounded-xl text-sm font-mono"></div>
        <div class="flex space-x-2 mt-4">
          <button id="pause-btn" class="px-4 py-2 bg-yellow-500 text-white rounded-xl cursor-pointer">Pause</button>
          <button id="resume-btn" class="px-4 py-2 bg-green-500 text-white rounded-xl cursor-pointer hidden">Resume</button>
          <button id="cancel-btn" class="px-4 py-2 bg-red-500 text-white rounded-xl cursor-pointer">Cancel</button>
        </div>
      </div>
    </div>    
  `;

  const methodSelect = document.getElementById('method-select');
  const templateBtn = document.getElementById('template-btn');
  const nextBtn = document.getElementById('next-to-step2');

  // Aktifkan tombol unduh hanya setelah metode dipilih
  methodSelect.addEventListener('change', () => {
    const selected = methodSelect.value;
    templateBtn.disabled = !selected || !TEMPLATE_FILES[selected];
    nextBtn.disabled = !selected;      // ← tambahkan
  });

  // Inisialisasi awal: disable semua jika tidak ada pilihan (fallback)
  nextBtn.disabled = !methodSelect.value;
  templateBtn.disabled = !methodSelect.value;

  templateBtn.addEventListener('click', () => {
    const selectedMethod = methodSelect.value;
    if (!selectedMethod) return showToast('Pilih metode terlebih dahulu', 'warning');

    // Nama file sesuai method
    const templateFileName = TEMPLATE_FILES[selectedMethod] || '';
    const filePath = `./assets/template/insert/${templateFileName}`;

    // Buat link unduh sementara
    const link = document.createElement('a');
    link.href = filePath;
    link.download = templateFileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  });


  nextBtn.addEventListener('click', () => {
    currentMethod = document.getElementById('method-select').value;
    document.getElementById('step1').classList.add('hidden');
    document.getElementById('step2').classList.remove('hidden');
    gridData = [];
    if (gridEditor) gridEditor.setData([]);
  });

  const dropZone = document.getElementById('drop-zone');
  const fileInput = document.getElementById('file-input');
  dropZone.addEventListener('click', () => fileInput.click());
  dropZone.addEventListener('dragover', e => e.preventDefault());
  dropZone.addEventListener('drop', e => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  });
  fileInput.addEventListener('change', e => {
    const file = e.target.files[0];
    if (file) handleFile(file);
  });

    // ============================================================
  // LOADING OVERLAY
  // ============================================================
  function showLoading(title = 'Memproses...', detail = 'Mohon tunggu sebentar') {
    const overlay = document.getElementById('wizard-loading-overlay');
    const titleEl = document.getElementById('wizard-loading-title');
    const detailEl = document.getElementById('wizard-loading-detail');
    const progressWrapper = document.getElementById('wizard-loading-progress-wrapper');
    const progressFill = document.getElementById('wizard-loading-progress-fill');
    const countEl = document.getElementById('wizard-loading-count');

    if (!overlay) return;
    titleEl.textContent = title;
    detailEl.textContent = detail;
    progressWrapper.classList.add('hidden');
    progressFill.style.width = '0%';
    countEl.textContent = '';
    overlay.classList.remove('hidden');
  }

  function updateLoading(title, detail, progress = null) {
    const titleEl = document.getElementById('wizard-loading-title');
    const detailEl = document.getElementById('wizard-loading-detail');
    const progressWrapper = document.getElementById('wizard-loading-progress-wrapper');
    const progressFill = document.getElementById('wizard-loading-progress-fill');
    const countEl = document.getElementById('wizard-loading-count');

    if (!titleEl) return;
    if (title) titleEl.textContent = title;
    if (detail !== undefined) detailEl.textContent = detail;

    if (progress && typeof progress.current !== 'undefined' && progress.total) {
      const pct = Math.round((progress.current / progress.total) * 100);
      progressWrapper.classList.remove('hidden');
      progressFill.style.width = `${pct}%`;
      countEl.textContent = `${progress.current} / ${progress.total}`;
    }
  }

  function hideLoading() {
    const overlay = document.getElementById('wizard-loading-overlay');
    if (overlay) overlay.classList.add('hidden');
  }

  function handleFile(file) {
    showLoading('Membaca file Excel...', 'Menganalisis sheet dan header');

    const reader = new FileReader();

    reader.onerror = () => {
      hideLoading();
      showToast('Gagal membaca file. Coba lagi.', 'error');
    };

    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetNames = workbook.SheetNames;
        const sheetSelector = document.getElementById('sheet-selector');
        const sheetList = document.getElementById('sheet-list');
        sheetList.innerHTML = sheetNames.map(name => `<option value="${name}">${name}</option>`).join('');
        sheetSelector.classList.remove('hidden');

        const loadSheet = async (sheetName) => {
          updateLoading('Memproses data Excel...', `Sheet: ${sheetName}`);
          const worksheet = workbook.Sheets[sheetName];
          const json = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
          if (json.length > 0) {
            headers = json[0].map(h => String(h).trim());
            rawExcelData = json.slice(1).map(row => {
              const obj = {};
              headers.forEach((h, i) => {
                const value = row[i];
                obj[h] = value != null ? String(value).trim() : '';
              });
              return obj;
            });

            if (rawExcelData.length === 0) {
              hideLoading();
              showToast('Sheet tidak memiliki data (hanya header).', 'warning');
              return;
            }

            await runAutoMapping();   // loading tetap ditampilkan sampai lookup selesai
          } else {
            hideLoading();
            showToast('Sheet kosong.', 'warning');
          }
        };

        // Hapus listener lama agar tidak dobel saat ganti sheet
        sheetList.replaceWith(sheetList.cloneNode(true));
        document.getElementById('sheet-list').addEventListener('change', (ev) => loadSheet(ev.target.value));

        loadSheet(sheetNames[0]);
      } catch (err) {
        console.error('Gagal parse Excel:', err);
        hideLoading();
        showToast('File Excel tidak valid atau rusak.', 'error');
      }
    };

    reader.readAsArrayBuffer(file);
  }

  async function runAutoMapping() {
    try {
      const config = getConfig();
      const fields = config.targetFields.filter(f => f !== 'status');

      updateLoading('Auto Mapping...', 'Menganalisis kolom Excel');
      mapping = autoMapHeaders(headers, fields);

      // ... tampilkan status mapping ...
      const mappingStatus = document.getElementById('mapping-status');
      let html = '<div class="text-sm font-semibold mb-2">Auto Mapping:</div><ul class="list-disc pl-6">';
      for (const [src, map] of Object.entries(mapping)) {
        if (map.automatic) {
          html += `<li class="text-green-600">${src} → ${map.target} (${Math.round(map.confidence*100)}%)</li>`;
        } else {
          html += `<li class="text-red-600">${src} → Manual mapping needed</li>`;
        }
      }
      html += '</ul>';
      mappingStatus.innerHTML = html;

      gridData = rawExcelData.map(row => {
        const newRow = {};
        config.targetFields.forEach(f => newRow[f] = '');
        for (const [src, map] of Object.entries(mapping)) {
          if (map.automatic && map.target) {
            let value = row[src];
            if (value === undefined || value === null) {
              const normalizedSrc = src.toLowerCase().replace(/\s+/g, '');
              const foundKey = Object.keys(row).find(k =>
                k.toLowerCase().replace(/\s+/g, '') === normalizedSrc
              );
              if (foundKey) value = row[foundKey];
            }
            newRow[map.target] = String(value ?? '').trim();
          }
        }
        newRow.__original = { ...row };
        newRow.status = 'Processing...';
        return newRow;
      });
      originalBackup = JSON.parse(JSON.stringify(gridData));

      await performAutoLookup();   // ← hide loading di sini
      renderGrid();
      document.getElementById('run-lookup').classList.remove('hidden');

    } catch (err) {
      console.error('Auto mapping gagal:', err);
      hideLoading();
      showToast('Gagal memproses data: ' + err.message, 'error');
    }
  }

  async function performAutoLookup() {
    const config = getConfig();
    const lookupStatus = document.getElementById('mapping-status');
    lookupStatus.innerHTML += '<p class="text-blue-500 mt-2">🔍 Menjalankan auto lookup...</p>';

    const total = gridData.length;
    if (total === 0) {
      lookupStatus.innerHTML += '<p class="text-gray-500">Tidak ada data untuk di-lookup.</p>';
      return;
    }

    // Tampilkan overlay loading dengan progress
    showLoading('Auto Lookup...', `Memproses 0 dari ${total} baris`);
    updateLoading('Auto Lookup...', `Memproses 0 dari ${total} baris`, { current: 0, total });

    let pointer = 0;
    let processed = 0;
    const startTime = Date.now();

    // Worker pool — setiap worker mengambil baris dari `pointer` bersama
    const worker = async () => {
      while (pointer < total) {
        const myIdx = pointer++;
        const row = gridData[myIdx];
        row.__errors = {};

        try {
          await config.performLookup(row, lookupEngine);
        } catch (e) {
          console.warn(`Lookup row ${myIdx + 1} gagal:`, e);
          if (!row.__errors) row.__errors = {};
          row.__errors.__lookup = e.message || 'Lookup gagal';
        }

        processed++;

        // Update progress setiap 5 baris (atau saat selesai)
        if (processed % 5 === 0 || processed === total) {
          const elapsed = Math.round((Date.now() - startTime) / 1000);
          const speed = processed > 0 ? (processed / elapsed).toFixed(1) : '0';
          updateLoading(
            'Auto Lookup...',
            `Memproses ${processed} dari ${total} baris · ${speed} baris/detik`,
            { current: processed, total }
          );
        }
      }
    };

    // Jalankan N worker paralel
    const concurrency = Math.max(1, Math.min(LOOKUP_CONCURRENCY, total));
    const workers = Array.from({ length: concurrency }, () => worker());
    await Promise.all(workers);

    const durasi = ((Date.now() - startTime) / 1000).toFixed(1);
    lookupStatus.innerHTML +=
      `<p class="text-green-500">✅ Auto lookup selesai (${total} baris dalam ${durasi}s)</p>`;

    hideLoading();
  }

  function renderGrid() {
    const config = getConfig();
    const gridContainer = document.getElementById('grid-container');
    gridEditor = new GridEditor(gridContainer, config.targetFields, gridData, mapping, {
      onCellEdit: (idx, field, value) => {
        if (field !== 'status') gridData[idx][field] = value;
      },
      onDelete: (idx) => {
        showToast('1 baris dihapus', 'info');
        // (opsional) update jumlah baris jika ada indikator
      },
      onSelectionChange: (selected) => {
        const btn = document.getElementById('delete-selected-btn');
        const counter = document.getElementById('selected-count');
        if (btn) {
          btn.disabled = selected.size === 0;
        }
        if (counter) {
          counter.textContent = selected.size;
        }
      }
    });
    setTimeout(() => {
      const cells = gridContainer.querySelectorAll('td[data-field="status"]');
      cells.forEach(cell => cell.setAttribute('contenteditable', 'false'));
    }, 0);
  }

  document.getElementById('run-lookup').addEventListener('click', async () => {
    await performAutoLookup();
    gridEditor.setData(gridData);
    showToast('Lookup selesai diperbarui', 'success');
  });

  document.getElementById('delete-empty-btn').addEventListener('click', () => {
    const config = getConfig();
    const fields = config.targetFields.filter(f => f !== 'status');
    gridData = gridData.filter(row => fields.some(f => row[f] && row[f].toString().trim() !== ''));
    gridEditor.setData(gridData);
  });

  document.getElementById('delete-dup-btn').addEventListener('click', () => {
    const config = getConfig();
    const fields = config.targetFields.filter(f => f !== 'status');
    const seen = new Set();
    gridData = gridData.filter(row => {
      const key = fields.map(f => row[f]).join('|');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    gridEditor.setData(gridData);
  });

  document.getElementById('restore-btn').addEventListener('click', async () => {
    if (!confirm('Yakin reset? Semua hasil lookup dan perubahan manual akan hilang.')) return;
    gridData = JSON.parse(JSON.stringify(originalBackup));
    await performAutoLookup();
    gridEditor.setData(gridData);
    showToast('Data dikembalikan ke kondisi awal.', 'info');
  });

  // Hapus baris yang dicentang
  document.getElementById('delete-selected-btn').addEventListener('click', () => {
    if (!gridEditor) return;

    const selected = Array.from(gridEditor.selectedRows).sort((a, b) => b - a);
    // Urutkan menurun agar index yang dihapus tidak menggeser index berikutnya
    if (selected.length === 0) return;

    const count = selected.length;
    if (!confirm(`Hapus ${count} baris yang terpilih?`)) return;

    selected.forEach(idx => {
      if (idx >= 0 && idx < gridData.length) gridData.splice(idx, 1);
    });
    gridEditor.selectedRows.clear();
    gridEditor.setData(gridData);
    showToast(`${count} baris dihapus`, 'success');

    const btn = selected.length > 0 ? document.getElementById('delete-selected-btn') : null;
    const counter = document.getElementById('selected-count');
    if (btn) btn.disabled = true;
    if (counter) counter.textContent = '0';
  });

  document.getElementById('next-to-step3').addEventListener('click', async () => {
    const config = getConfig();
    const fields = config.targetFields.filter(f => f !== 'status');

    const validator = new Validator(fields, config.requiredFields);
    const errors = validator.validateAll(gridData, mapping);
    gridData.forEach((row, i) => {
      const lookupErrs = row.__errors || {};               // error dari performLookup
      const validErrs  = errors[i]?.errors || {};          // error dari validator
      row.__errors = { ...lookupErrs, ...validErrs };       // GABUNG, bukan timpa
    });
    gridData.forEach(row => {
      const msgs = Object.values(row.__errors || {}).filter(m => m);
      row.status = msgs.length > 0 ? msgs.join('; ') : 'OK';
    });
    gridEditor.setData(gridData);

    const hasError = gridData.some(row => Object.keys(row.__errors || {}).length > 0);
    if (hasError) {
      // ← Aktifkan filter error otomatis
      gridEditor.setErrorOnly(true);
      const totalError = errors.filter(e => Object.keys(e.errors).length > 0).length;
      showToast(`Terdapat ${totalError} baris dengan error validasi. Periksa sel merah.`, 'error');
      return;
    }

    
    document.getElementById('step2').classList.add('hidden');
    document.getElementById('step3').classList.remove('hidden');

    const validRows = gridData.filter(row => Object.keys(row.__errors || {}).length === 0);

    let apiData = validRows.map(row => config.transformFn(row)); //data siap ke proses import
    if (apiData.some(item => Array.isArray(item))) {
      apiData = apiData.flat();
    }

    if (apiData.length === 0) {
      showToast('Tidak ada data yang perlu diproses. Periksa kembali komponen yang dipilih.', 'warning');
      return;
    }
    
    if (DEBUG_API) console.log('Data siap import:', apiData);

    api.persistCache = false;      // ← matikan localStorage selama import
    window.__isImporting = true;   // ← tambah

    importProcess = new ImportProcess(api, apiData, currentMethod);

    importProcess.start(progress => {

      if (DEBUG_API) console.log('persistCache:', api.persistCache);

      // ===== Stats + Progress bar (berbasis baris, bukan batch) =====
      if (progress.stats) {
        const s = progress.stats;
        const total = s.totalRows || 0;
        const done  = s.processedRows || 0;
        const pct   = total > 0 ? Math.min(100, (done / total) * 100) : 0;

        document.getElementById('progress-fill').style.width = `${pct}%`;
        document.getElementById('stat-pct').textContent = `${done}/${total} (${pct.toFixed(1)}%)`;

        document.getElementById('stat-success').textContent = s.success;
        document.getElementById('stat-failed').textContent  = s.failed;
        document.getElementById('stat-skipped').textContent = s.skipped;
        document.getElementById('stat-eta').textContent     = s.eta;

        const elapsedEl = document.getElementById('stat-elapsed');
          if (elapsedEl) elapsedEl.textContent = s.elapsedText || '00:00';   // ← baru
      }

      // ===== Log realtime — append incremental, batasi DOM =====
      const logEl = document.getElementById('import-log');
      if (logEl && progress.logs && progress.logs.length > 0) {
        const html = progress.logs.map(log => {
          const icon = log.type === 'success' ? '✅'
                        : log.type === 'failed'  ? '❌'
                        : log.type === 'skipped' ? '⏭️'
                        : '⚠️';

          const row  = log.row || {};
          const disp = row._display || {};

          const mk    = disp.kode_mata_kuliah || disp.nim || row.nik || row.kode_mata_kuliah || row.id_matkul || '';
          const nama  = disp.nama || disp.nama_mata_kuliah || row.nama_mata_kuliah || row.nama_mahasiswa
                        || row.nama_dosen || disp.nama_dosen || disp.nama_mahasiswa
                        || disp.nama_evaluasi || disp.nama_komponen || '';
          const kelas = disp.kelas || disp.nama_kelas || row.kelas || row.nama_kelas_kuliah || '';
          const aksi  = disp.aksi || row.tipe || currentMethod;

          let info = `[${mk}] ${nama} | ${kelas} ${aksi} | Ket: ${log.message}`;
          if (info.length > 300) info = info.substring(0, 310) + '...';

          const detail = log.type === 'failed'
            ? `<br><small class="text-gray-400">Payload: ${JSON.stringify(disp)}</small>`
            : '';

          return `<div class="py-1">${icon} ${info} ${detail}</div>`;
        }).join('');

        if (progress.append) {
          logEl.insertAdjacentHTML('beforeend', html);
          // Batasi DOM — simpan 300 log terakhir saja
          while (logEl.children.length > 300) logEl.removeChild(logEl.firstChild);
        } else {
          logEl.innerHTML = html;
        }
        logEl.scrollTop = logEl.scrollHeight;
      }

    }).then(async (result) => {
        
         window.__isImporting = false;  // ← tambah
        // Hanya invalidate jika ada perubahan nyata di server
        if (result.success > 0) {
          // 1. Hapus cache lama — data sudah berubah selama import
          api.invalidateAllCache();
        }
        // Pulihkan persistensi untuk pemakaian normal berikutnya
        api.persistCache = true;

        const logEl = document.getElementById('import-log');
        // Untuk metode yang menghasilkan banyak record (UpdateNilaiLengkap), tampilkan ringkasan
        if (currentMethod === 'UpdateNilaiLengkap' && importProcess.realtimeLogs) {
            const logs = importProcess.realtimeLogs;
            const successLogs = logs.filter(l => l.type === 'success');
            const failedLogs = logs.filter(l => l.type === 'failed');
            const skippedLogs = logs.filter(l => l.type === 'skipped');

            let summaryHTML = '';

            if (successLogs.length > 0) {
                // Kelompokkan berdasarkan tipe aksi
                const nilaiAkhirLogs = successLogs.filter(l => l.row._display?.tipe === 'Nilai Akhir');
                const nilaiKomponenLogs = successLogs.filter(l => l.row._display?.tipe === 'Nilai Komponen');
                const otherLogs = successLogs.filter(l => !nilaiAkhirLogs.includes(l) && !nilaiKomponenLogs.includes(l));

                // Ambil sample log untuk mendapatkan kode MK dan kelas
                let sampleLog = nilaiAkhirLogs[0] || nilaiKomponenLogs[0] || successLogs[0];
                const disp = sampleLog?.row?._display || {};
                const mk = disp.kode_mata_kuliah || disp.id_matkul || '';
                const nama = disp.nama_mata_kuliah || disp.nama_dosen || disp.nama_mahasiswa || disp.nama_evaluasi || disp.nama_komponen || '';
                const kelas = disp.kelas || disp.nama_kelas_kuliah || '';
                const aksi = disp.aksi || disp.tipe || currentMethod;

                // Bentuk string aksi
                let aksiStr = '';
                if (nilaiAkhirLogs.length > 0 && nilaiKomponenLogs.length > 0) {
                    aksiStr = 'NA & NK';
                } else if (nilaiAkhirLogs.length > 0) {
                    aksiStr = 'NA';
                } else if (nilaiKomponenLogs.length > 0) {
                    aksiStr = 'NK';
                } else {
                    aksiStr = disp.tipe || currentMethod;
                }

                // Bentuk detail jumlah
                const parts = [];
                if (nilaiAkhirLogs.length > 0) parts.push(`${nilaiAkhirLogs.length} NA`);
                if (nilaiKomponenLogs.length > 0) parts.push(`${nilaiKomponenLogs.length} NK`);
                if (otherLogs.length > 0) parts.push(`${otherLogs.length} Lainnya`);
                const detailStr = `(${successLogs.length}) Berhasil${parts.length > 0 ? ' | ' + parts.join(' + ') : ''}`;

                // summaryHTML += `<div class="py-1">✅ [${mk}] ${nama} | [${kelas}] ${aksiStr} | Ket: ${detailStr} </div>`;
                if(sampleLog) {
                  summaryHTML += `<div class="py-1">✅ [${mk}] ${nama} | [${kelas}] ${aksiStr} | Ket: ${detailStr} </div>`;
                }else{
                  summaryHTML += `<div class="py-1">✅ ${aksiStr} | Ket: ${detailStr} </div>`;
                }
            }

            // Detail gagal
            failedLogs.forEach(log => {
                const disp = log.row._display || {};

                const mk = disp.kode_mata_kuliah || '';
                const nama = disp.nama_mata_kuliah || disp.nama_dosen || disp.nama_mahasiswa || disp.nama_evaluasi || disp.nama_komponen || '';
                const kelas = disp.kelas || disp.nama_kelas_kuliah || '';
                const aksi = disp.tipe || currentMethod;
                summaryHTML += `<div class="py-1">❌ [${mk}] ${nama} | [${kelas}] ${aksi} Ket: ${log.message}</div>`;
            });

            // Skipped
            if (skippedLogs.length > 0) {
                summaryHTML += `<div class="py-1">⚠️ ${skippedLogs.length} data dilewati.</div>`;
            }

            logEl.innerHTML = summaryHTML;
        }
        // Untuk metode lain, biarkan log realtime yang sudah terbentuk (tidak diubah)
        
        const parts = [`${result.success} sukses`, `${result.failed} gagal`];
        if (result.skipped > 0) parts.push(`${result.skipped} dilewati`);
        showToast(
          `Import selesai: ${parts.join(', ')}`,
          result.failed ? 'error' : (result.success > 0 ? 'success' : 'warning')
        );

      });
  });

  document.getElementById('pause-btn').addEventListener('click', () => {
    if (importProcess) importProcess.pause();
    document.getElementById('pause-btn').classList.add('hidden');
    document.getElementById('resume-btn').classList.remove('hidden');
  });
  document.getElementById('resume-btn').addEventListener('click', () => {
    if (importProcess) importProcess.resume();
    document.getElementById('resume-btn').classList.add('hidden');
    document.getElementById('pause-btn').classList.remove('hidden');
  });
  document.getElementById('cancel-btn').addEventListener('click', () => {
    if (importProcess) importProcess.cancel();
    showToast('Import di Stop!', 'info');
  });
}
