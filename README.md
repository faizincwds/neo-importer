# Neo Feeder Importer System

Build me a modern web app called Neo Feeder Importer for importing data into the Neo Feeder system.

I want users to be able to log in with a Neo Feeder token, see a simple dashboard with API status and data stats, and upload Excel or CSV files to import data with automatic column mapping. It should also be able to load reference data from Neo Feeder endpoints, show activity logs for imports and API actions, and keep temporary data in the browser with LocalStorage.

Make it responsive so it works well on desktop and mobile, and include a dark mode and light mode toggle. Keep the UI clean and easy to use, with a modern feel. Use vanilla JavaScript, Tailwind CSS, and SheetJS for file handling. If you need to check current docs or best practices, look them up online first.

[![Architecture diagram of faizincwds/neo-importer](https://gitdiagram.com/faizincwds/neo-importer/diagram.png)](https://gitdiagram.com/faizincwds/neo-importer?utm_source=readme&utm_medium=picture)


## 📋 Fitur

- 🔐 **Authentication** - Login dengan token Neo Feeder
- 📊 **Dashboard** - Monitoring status API, statistik data
- 📥 **Import Data** - Upload Excel/CSV dengan auto-mapping
- 🔍 **Referensi Data** - Load data dari berbagai endpoint Neo Feeder
- 📝 **Activity Logging** - Log semua aktivitas import dan API
- 🌓 **Dark/Light Mode** - Tema yang dapat disesuaikan
- 📱 **Responsive** - Mendukung desktop dan mobile
- 💾 **LocalStorage** - Menyimpan data sementara di browser

## 🚀 Cara Menjalankan

### Prerequisites

- Web browser modern (Chrome, Firefox, Safari, Edge)
- Neo Feeder API server running on `http://localhost:3003`

### Instalasi

1. Clone atau download project ini
2. Buka folder `neo-importer`
3. Jalankan dengan web server lokal:

```bash
# Menggunakan Python 3
python -m http.server 8000

# Menggunakan Node.js (npx)
npx serve .

# Menggunakan PHP
php -S localhost:8000
```

### Struktur Folder
```bash
Directory structure:
└── faizincwds-neo-importer/
    ├── README.md
    ├── index.html
    └── assets/
        ├── css/
        │   └── style.css
        ├── js/
        │   ├── app.js
        │   ├── auth.js
        │   ├── cleanup.js
        │   ├── config.js
        │   ├── configView.js
        │   ├── dashboard.js
        │   ├── deleteWizard.js
        │   ├── getTranskripLulus.js
        │   ├── gridEditor.js
        │   ├── importProcess.js
        │   ├── logger.js
        │   ├── loggerView.js
        │   ├── lookupEngine-bk.js
        │   ├── lookupEngine.js
        │   ├── mappingEngine.js
        │   ├── note.text
        │   ├── referensi.js
        │   ├── test.js
        │   ├── updateWizard.js
        │   ├── utils.js
        │   ├── validator.js
        │   └── viewManager.js
        ├── template/
        │   ├── delete/
        │   │   ├── del_dosen_ajar_kelas.xlsx
        │   │   ├── del_kelas_kuliah.xlsx
        │   │   ├── del_komponen_kelas_(update only).xlsx
        │   │   └── del_peserta_kelas.xlsx
        │   ├── insert/
        │   │   ├── 1_insert_kelas.xlsx
        │   │   ├── 2_insert_dosen_ajar_kelas.xlsx
        │   │   ├── 3_insert_peserta_kelas_kuliah.xlsx
        │   │   ├── 4_insert_komponen_evaluasi_kelas.xlsx
        │   │   ├── 5_insert_input_nilai_perkuliahan_kelas.xlsx
        │   │   ├── 6_insert_mahasiswa_baru_bio_dan_riwayat.xlsx
        │   │   ├── 7_insert_nilai_transfer_mahasiswa.xlsx
        │   │   ├── 8_aktivitas_skripsi_mahasiswa - Copy.xlsx
        │   │   ├── 8_insert_aktivitas_skripsi_mahasiswa.xlsx
        │   │   ├── template_import_lulusdo.xlsx
        │   │   └── template_import_prestasi.xlsx
        │   └── update/
        │       ├── all_update_nilai_perkuliahan_dan_komponen_kelas.xlsx
        │       ├── only_update_komponen_kelas.xlsx
        │       └── only_update_nilai_perkuliahan_kelas.xlsx
        └── webfonts/
            ├── fa-regular-400.woff2
            └── fa-v4compatibility.woff2

```