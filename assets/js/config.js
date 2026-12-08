export const DEBUG_API = true; // true untuk menampilkan log API di console
export const API_BASE = localStorage.getItem('nf_api_url') || 'http://localhost:8100';
export const API_TYPE = localStorage.getItem('nf_api_type') || 'live2.php';

export const IMPORT_DEFAULTS = {
  batchSize: 50, // (jumlah baris per batch)
  delay: 30, // (jeda antar baris dalam milidetik)
  concurrency: 7, //default (7). Naikkan ke 10–15: Jika Neo Feeder berjalan di dedicated server dengan spesifikasi tinggi (8+ vCPU, RAM 16 GB ke atas)
  retry: 0, // (jumlah percobaan ulang jika gagal)
  continueOnError: true,
  skipInvalid: true,
  timeout: 60000,
  autoSaveLog: true,
  autoBackup: true,
};

export const STORAGE_KEYS = {
  TOKEN: 'nf_token',
  USER: 'nf_user',
  API_URL: 'nf_api_url',
  API_TYPE: 'nf_api_type',
  SETTINGS: 'nf_settings',
  LOGS: 'nf_logs',
  DICTIONARY: 'nf_dictionary',
  PROFIL_PT: 'nf_profil_pt',
};

export const CACHE_PREFIX = 'nf_cache_';

// TTL dalam milidetik
export const CACHE_TTL = {
  prodi:      30 * 60 * 1000,   // 30 menit
  dosen:      30 * 60 * 1000,   // 30 menit
  mahasiswa:  15 * 60 * 1000,   // 15 menit (paling sering berubah)
  matakuliah: 60 * 60 * 1000,   // 1 jam
  kelas:      10 * 60 * 1000,   // 10 menit
  semester:   60 * 60 * 1000,   // 1 jam
  agama:      24 * 60 * 60 * 1000,  // 24 jam (jarang berubah)
  jenis_tinggal: 24 * 60 * 60 * 1000,
  alat_transportasi: 24 * 60 * 60 * 1000,
  jenjang_pendidikan: 24 * 60 * 60 * 1000,
  pekerjaan:  24 * 60 * 60 * 1000,
  penghasilan: 24 * 60 * 60 * 1000,
  kebutuhan_khusus: 24 * 60 * 60 * 1000,
  pembiayaan: 24 * 60 * 60 * 1000,
  wilayah:    7 * 24 * 60 * 60 * 1000,  // 7 hari
  kategori_kegiatan: 24 * 60 * 60 * 1000,
  jenis_aktivitas: 24 * 60 * 60 * 1000,
  // tambahan untuk cache baru
  aktivitas_kuliah: 5 * 60 * 1000,
  mhs_aktivitas_detail: 5 * 60 * 1000,
  status_mhs_dist: 5 * 60 * 1000,
  semester_sebelumnya: 30 * 60 * 1000,
  semester_list_before: 30 * 60 * 1000,
  count_mhs_status: 5 * 60 * 1000,
  count_mhs_lulusdo: 5 * 60 * 1000,
  mahasiswalulusdo: 5 * 60 * 1000,   // 5 menit
};



export const FIELD_SYNONYMS = {
  // ========== FIELD UTAMA (KULIAH, DLL.) ==========
  kode_mata_kuliah: ['kode mk','kodemk','kode mata kuliah','kd_mk','kdmk','kode matakuliah','course code','mk code','kode matakuliah baru'],
  nama_mata_kuliah: ['nama mk','matakuliah','nama mata kuliah','namamatkul','nama course','course name','subject','mata kuliah'],
  kode_prodi: ['kode prodi','prodi code','kode program studi','program studi code','kode prod','prodi'],
  nama_prodi: ['nama prodi','program studi','prodi name','nama program studi','prodi'],
  id_dosen: ['id dosen','dosen id','id dosen pengampu'],
  nuptk: ['nuptk','nuptk dosen'],
  nidn: ['nidn', 'nidn dosen'],
  nama_dosen: ['nama dosen','dosen','lecturer name','nama pengajar'],
  semester: ['semester','sem','smt'],
  tahun_ajaran: ['tahun ajaran','tahun akademik','academic year','thn ajaran','ta'],
  kode_kurikulum: ['kode kurikulum','kurikulum code','kode kur','kurikulum kode'],
  periode: ['periode', 'kode periode', 'id periode', 'periode id', 'periode akademik', 'tahun akademik', 'academic period', 'period'],
  kelas: ['kelas', 'class', 'nama kelas', 'ruang kelas', 'classroom'],
  bahasan: ['bahasan', 'topik', 'materi', 'pokok bahasan', 'subject matter'],
  tanggal_mulai_efektif: ['tanggal mulai efektif', 'tgl mulai efektif', 'tanggal mulai', 'tgl mulai', 'start date', 'effective start date'],
  tanggal_akhir_efektif: ['tanggal akhir efektif', 'tgl akhir efektif', 'tanggal akhir', 'tgl akhir', 'end date', 'effective end date'],
  lingkup: ['lingkup', 'scope', 'area', 'cakupan'],
  mode_kuliah: ['mode kuliah', 'mode', 'tipe kuliah', 'jenis kuliah', 'mode perkuliahan', 'lecture mode', 'teaching mode'],
  nomor_urut: ['no urut', 'nomor urut', 'urutan', 'no', 'nomor', 'number'],
  nama_evaluasi: ['nama evaluasi', 'komponen evaluasi', 'evaluasi'],
  nama_komponen: ['nama komponen', 'nama komponen evaluasi', 'komponen', 'nama'],
  nim: ['nim', 'npm', 'mahasiswa id', 'student id', 'nomor induk mahasiswa'],
  nilai_angka: ['nilai angka', 'nilai', 'angka', 'score', 'grade point'],
  nilai_indeks: ['nilai indeks', 'indeks', 'indeks nilai', 'index'],
  nilai_huruf: ['nilai huruf', 'huruf', 'letter grade', 'grade'],
  nama_kelas: ['nama kelas', 'kelas', 'class name', 'class'],
  aktivitas_partisipatif: ['aktivitas partisipatif', 'partisipatif', 'aktivitas partisipatif (%)'],
  hasil_proyek: ['hasil proyek', 'proyek', 'hasil proyek (%)'],
  tugas: ['tugas', 'tugas (%)'],
  quiz: ['quiz', 'kuis', 'quiz (%)'],
  uts: ['uts', 'ujian tengah semester', 'uts (%)'],
  uas: ['uas', 'ujian akhir semester', 'uas (%)'],

  // ========== BIODATA MAHASISWA ==========

  // Field ID (prioritas untuk header "ID Agama", "ID Pendidikan Ayah", dll.)
  id_agama: ['id agama', 'kode agama'],
  id_jenis_tinggal: ['id jenis tinggal', 'kode jenis tinggal'],
  id_alat_transportasi: ['id alat transportasi', 'kode alat transportasi'],
  id_pendidikan_ayah: ['id pendidikan ayah'],
  id_pekerjaan_ayah: ['id pekerjaan ayah'],
  id_penghasilan_ayah: ['id penghasilan ayah'],
  id_pendidikan_ibu: ['id pendidikan ibu'],
  id_pekerjaan_ibu: ['id pekerjaan ibu'],
  id_penghasilan_ibu: ['id penghasilan ibu'],
  id_pendidikan_wali: ['id pendidikan wali'],
  id_pekerjaan_wali: ['id pekerjaan wali'],
  id_penghasilan_wali: ['id penghasilan wali'],
  id_kebutuhan_khusus_mahasiswa: ['id kebutuhan khusus mahasiswa'],
  id_kebutuhan_khusus_ayah: ['id kebutuhan khusus ayah'],
  id_kebutuhan_khusus_ibu: ['id kebutuhan khusus ibu'],
  id_kecamatan: ['id kecamatan', 'id wilayah', 'kode wilayah'],

  // Field Nama (header: "Agama", "Pendidikan Ayah", dll.)
  agama_nama: ['agama', 'nama agama', 'religion'],
  jenis_tinggal_nama: ['jenis tinggal', 'nama jenis tinggal', 'residence type'],
  alat_transportasi_nama: ['alat transportasi', 'nama alat transportasi', 'transportation'],
  pendidikan_ayah_nama: ['pendidikan ayah', 'nama pendidikan ayah', 'father education', 'pendidikan terakhir ayah'],
  pekerjaan_ayah_nama: ['pekerjaan ayah', 'nama pekerjaan ayah', 'father occupation'],
  penghasilan_ayah_nama: ['penghasilan ayah', 'nama penghasilan ayah', 'father income'],
  pendidikan_ibu_nama: ['pendidikan ibu', 'nama pendidikan ibu', 'mother education', 'pendidikan terakhir ibu'],
  pekerjaan_ibu_nama: ['pekerjaan ibu', 'nama pekerjaan ibu', 'mother occupation'],
  penghasilan_ibu_nama: ['penghasilan ibu', 'nama penghasilan ibu', 'mother income'],
  pendidikan_wali_nama: ['pendidikan wali', 'nama pendidikan wali', 'guardian education', 'pendidikan terakhir wali'],
  pekerjaan_wali_nama: ['pekerjaan wali', 'nama pekerjaan wali', 'guardian occupation'],
  penghasilan_wali_nama: ['penghasilan wali', 'nama penghasilan wali', 'guardian income'],
  id_kebutuhan_khusus_mahasiswa_nama: ['kebutuhan khusus mahasiswa', 'nama kebutuhan khusus mahasiswa'],
  id_kebutuhan_khusus_ayah_nama: ['kebutuhan khusus ayah', 'nama kebutuhan khusus ayah'],
  id_kebutuhan_khusus_ibu_nama: ['kebutuhan khusus ibu', 'nama kebutuhan khusus ibu'],
  kecamatan_nama: ['kecamatan', 'nama kecamatan', 'district'],
  kelurahan_nama: ['kelurahan','nama kelurahan', 'desa', 'village'],

  // --- Field lain yang tidak bentrok ---
  nama: ['nama mahasiswa', 'nama lengkap', 'full name', 'student name', 'nama'],
  nama_mahasiswa: ['nama mahasiswa', 'mahasiswa', 'student name', 'nama siswa', 'nama lengkap'],
  tempat_lahir: ['tempat lahir', 'tempat_lahir', 'birth place'],
  tanggal_lahir: ['tanggal lahir', 'tanggal_lahir', 'birth date', 'tgl lahir'],
  jenis_kelamin: ['jenis kelamin', 'jenis_kelamin', 'gender', 'kelamin'],
  nik: ['nik', 'nomor induk kependudukan', 'no ktp'],
  nisn: ['nisn', 'nomor induk siswa nasional'],
  npwp: ['npwp', 'nomor pokok wajib pajak'],
  kewarganegaraan: ['kewarganegaraan', 'kewarganegaraan', 'nationality', 'wn'],
  jalan: ['jalan', 'street', 'alamat'],
  rt: ['rt', 'rukun tetangga'],
  rw: ['rw', 'rukun warga'],
  dusun: ['dusun', 'nama dusun', 'hamlet'],
  kode_pos: ['kode pos', 'kode_pos', 'postal code', 'zip'],
  telepon: ['telepon', 'telp rumah', 'telephone', 'phone', 'telp'],
  handphone: ['handphone', 'no hp', 'mobile phone', 'cellphone', 'hp', 'no handphone'],
  email: ['email', 'surel', 'electronic mail'],
  penerima_kps: ['penerima kps', 'terima kps', 'kps recipient', 'kps'],
  nomor_kps: ['nomor kps', 'no kps', 'kps number'],
  nik_ayah: ['nik ayah', 'nik ayah', 'father nik'],
  nama_ayah: ['nama ayah', 'nama ayah', 'father name'],
  tanggal_lahir_ayah: ['tanggal lahir ayah', 'tanggal_lahir_ayah', 'father birth date'],
  nik_ibu: ['nik ibu', 'nik ibu', 'mother nik'],
  nama_ibu: ['nama ibu', 'nama ibu', 'mother name'],
  tanggal_lahir_ibu: ['tanggal lahir ibu', 'tanggal_lahir_ibu', 'mother birth date'],
  nama_wali: ['nama wali', 'nama wali', 'guardian name'],
  tanggal_lahir_wali: ['tanggal lahir wali', 'tanggal_lahir_wali', 'guardian birth date'],

  // ========== RIWAYAT PENDIDIKAN MAHASISWA ==========
  tanggal_masuk_kuliah: ['tanggal masuk kuliah', 'tanggal masuk', 'tanggal_daftar', 'tgl masuk'],
  mulai_semester: ['mulai semester', 'periode masuk', 'start semester'],
  jenis_pembiayaan: ['jenis pembiayaan', 'nam pembiayaan', 'financing type'],
  biaya_masuk: ['jumlah biaya masuk', 'biaya masuk', 'admission fee', 'entry cost'],
  id_jenis_daftar: ['id jenis daftar','id jenis pendaftaran','kode jalur pendaftaran', 'kode jenis daftar'],
  jenis_daftar_nama: ['jenis daftar', 'nama jenis daftar', 'jenis pendaftaran'],
  id_jalur_daftar: ['id jalur daftar','id jalur pendaftaran', 'kode jalur pendaftaran', 'kode jalur daftar'],
  jalur_daftar_nama: ['jalur daftar', 'nama jalur daftar', 'jalur masuk'],
  id_pembiayaan: ['id pembiayaan', 'kode pembiayaan'],
  pembiayaan_nama: ['pembiayaan','bayar', 'nama pembiayaan', 'jenis pembiayaan'],
  id_periode_masuk: ['id periode masuk', 'periode masuk', 'mulai semester'],
  biaya_masuk: ['biaya masuk', 'jumlah biaya masuk', 'uang kuliah'],

  // ========== AKTIVITAS MAHASISWA ==========
  id_jenis_aktivitas: ['id jenis aktivitas', 'kode jenis aktivitas', 'id_jenis_aktivitas'],
  jenis_aktivitas_nama: ['jenis aktivitas', 'nama jenis aktivitas', 'jenis_aktivitas'],
  jenis_anggota_nama: ['jenis anggota', 'nama jenis anggota', 'jenis_anggota'],
  judul: ['judul', 'title', 'judul kegiatan', 'judul aktivitas'],
  lokasi: ['lokasi', 'location', 'tempat'],
  sk_tugas: ['sk tugas','nomor sk tugas', 'nomor sk', 'sk', 'no sk'],
  tanggal_sk_tugas: ['tanggal sk tugas', 'tanggal sk', 'tgl sk'],
  tanggal_mulai: ['tanggal mulai', 'tanggal_mulai', 'start date'],
  tanggal_selesai: ['tanggal selesai', 'tanggal_selesai', 'end date'],
  keterangan: ['keterangan','ket', 'description', 'notes'],

  // Anggota Aktivitas
  jenis_peran_nama: ['jenis peran', 'nama peran', 'peran', 'id_jenis_peran'],

  // Pembimbing & Penguji
  pembimbing_ke: ['pembimbing ke', 'pembimbing_ke', 'dosen pembimbing'],
  penguji_ke: ['penguji ke', 'penguji_ke', 'dosen penguji'],
  id_kategori_kegiatan: ['id kategori kegiatan', 'kode kategori'],
  kategori_kegiatan_nama: ['kategori kegiatan', 'nama kategori', 'kategori'],

    // ========== MAHASISWA LULUS / DO ==========
  jenis_keluar_nama: ['jenis keluar', 'status keluar', 'status kelulusan', 'keterangan keluar', 'status'],
  tanggal_keluar: ['tanggal keluar', 'tgl keluar'],
  id_periode_keluar: ['id periode keluar', 'periode keluar', 'semester keluar'],
  nomor_sk_yudisium: ['nomor sk yudisium', 'no sk yudisium', 'sk yudisium', 'nomor sk', 'no sk'],
  tanggal_sk_yudisium: ['tanggal sk yudisium', 'tgl sk yudisium'],
  nomor_ijazah: ['nomor ijazah', 'no ijazah', 'nomor ijasah', 'no ijasah'],
  jalur_skripsi: ['jalur skripsi', 'jalur ta'],
  judul_skripsi: ['judul skripsi', 'judul tugas akhir', 'judul ta', 'judul skripsi/ta'],
  bulan_awal_bimbingan: ['bulan awal bimbingan', 'awal bimbingan', 'mulai bimbingan'],
  bulan_akhir_bimbingan: ['bulan akhir bimbingan', 'akhir bimbingan', 'selesai bimbingan'],
  ipk: ['ipk', 'indeks prestasi kumulatif', 'ipk akhir'],
};

export const DICTIONARY_CACHE_KEY = 'custom_dictionary';