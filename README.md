# Asset Barcode Inventory

Website prototipe inventarisasi aset pemerintah berbasis barcode.

Versi ini sudah diperbaiki agar aman dijalankan di Windows tanpa dependency native seperti `better-sqlite3`. Database lokal disimpan sebagai file JSON di folder `data/inventory.json`.

## Fitur

- Dashboard total aset, nilai perolehan, aset baik, aset bermasalah.
- Tambah, edit, hapus, dan cari aset.
- Barcode otomatis untuk setiap aset.
- Cetak label barcode.
- Scan barcode dengan kamera jika browser mendukung BarcodeDetector API.
- Input barcode manual jika kamera tidak mendukung.
- Database lokal otomatis dibuat saat server pertama kali dijalankan.

## Cara Menjalankan

Masuk ke folder project yang berisi `package.json`:

```bash
cd /d E:\asset-barcode-inventory
```

Install dependency. Pada versi ini tidak ada dependency eksternal, jadi prosesnya cepat dan tidak butuh Python:

```bash
npm install
```

Jalankan server:

```bash
npm run dev
```

Buka di browser:

```text
http://localhost:3000
```

## Struktur Folder

```text
asset-barcode-inventory/
├── netlify.toml
├── netlify/
│   └── functions/
│       └── api.js
├── public/
│   ├── _redirects
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── data/
│   └── inventory.json       # otomatis dibuat setelah server dijalankan (lokal)
├── server.js
├── package.json
├── supabase-schema.sql
└── README.md
```

## Deploy ke Netlify + Supabase

1. Buat project Supabase.
2. Atur `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` pada Settings > API.
3. Jalankan SQL schema di `supabase-schema.sql` untuk membuat tabel `assets` dan `scan_logs`.
4. Buat project di Netlify dengan folder `public` sebagai publish directory.
5. Pastikan file `netlify.toml` dan `public/_redirects` ada untuk meneruskan `/api/*` ke fungsi serverless.
6. Deploy di Netlify, lalu atur environment variables:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`

### Pengujian lokal

- `npm install`
- `npm run netlify:dev`

> Catatan: `server.js` masih digunakan untuk versi lokal non-Netlify. Untuk deployment Netlify, frontend statis di `public` akan memanggil `/api/*` yang diteruskan ke `netlify/functions/api.js`.

## Catatan Penting

- Jangan hapus folder `data` jika ingin mempertahankan data aset.
- Untuk reset database, hapus file `data/inventory.json`, lalu jalankan ulang server.
- Ini masih prototipe. Untuk versi produksi pemerintah, perlu ditambah login, role pengguna, audit trail, backup, ekspor Excel, dan validasi berjenjang.
