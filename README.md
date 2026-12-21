# SiDAM Haji: prototipe digitalisasi DAM haji

Prototipe aplikasi untuk mendigitalkan proses DAM haji 1448 H / 2027 M yang dilaksanakan di Indonesia melalui LAZ resmi. Mulai dari formulir pemilihan dan pembayaran, lalu penyembelihan, sampai penyaluran daging.

> **Status:** prototipe. Semua data adalah simulasi. Integrasi Siskohat, core banking, dan WhatsApp belum tersambung; panggilannya dijawab oleh layanan tiruan di dalam aplikasi.

## Mencoba prototipe

| Cara | Langkah |
|---|---|
| Langsung di peramban | Buka situs GitHub Pages repositori ini (Settings → Pages), atau unduh `index.html` lalu buka di peramban. |
| Server lokal | `npm start` (Node.js 18+, tanpa instal paket), lalu buka http://localhost:3000 |
| VPS (dev & produksi) | Lihat [docs/DEPLOY.md](docs/DEPLOY.md) |
| Uji otomatis | `npm install && npx playwright install chromium && npm test` |

Jemaah contoh yang DAM-nya sudah selesai: nomor porsi `1100123456`, NIK `3372015503650002`. Nomor porsi 10 digit dan NIK 16 digit lain akan dibuatkan data Siskohat simulasi.

Data tersimpan di peramban (localStorage). Tombol **Atur ulang data simulasi** di kaki halaman mengembalikan data awal.

## Deploy ke VPS (PM2 + Nginx)

Dua lingkungan di satu VPS, tanpa Docker atau Kubernetes, dengan deploy otomatis dari GitHub Actions:

| Lingkungan | Alamat | Branch | PM2 | Port |
|---|---|---|---|---|
| Dev (dengan kata sandi) | https://dev.dam-haji.amalkan.com | `dev` | `sidam-dev` | 3001 |
| Produksi | https://dam-haji.amalkan.com | `main` | `sidam-prod` | 3000 |

Push ke `dev` men-deploy dev; push ke `main` men-deploy produksi. Panduan lengkap, termasuk DNS, setup VPS pertama kali, SSL, dan secrets GitHub, ada di [docs/DEPLOY.md](docs/DEPLOY.md).

## Peran dan alur

```
Jemaah ──daftar & tanda tangan──▶ SiDAM ──VA / autodebet──▶ Bank penerima
                                                              │ teruskan dana
                                                              ▼
Kementerian ◀──rekap & jejak audit── SiDAM ◀──alokasi, sembelih, salurkan── LAZ
```

| Tab | Pengguna | Yang bisa dicoba |
|---|---|---|
| Jemaah | Jemaah haji (ponsel) | Masuk dengan porsi + NIK, data dari Siskohat, rekening dan HP, pilih 1 dari 11 LAZ, pernyataan + tanda tangan elektronik + OTP, bayar, pantau status, sertifikat ber-QR, notifikasi WhatsApp |
| Bank penerima | Bank penampung dana | Dana masuk, simulasi bayar VA, penerusan dana per LAZ, rekonsiliasi |
| LAZ pelaksana | 11 LAZ resmi | Alokasi hewan dan eartag, pencatatan penyembelihan (unggah foto, GPS, juru sembelih, waktu server), penyaluran daging |
| Kementerian | Regulator | Rekap nasional, progres per LAZ, temuan otomatis, jendela penyembelihan, jejak audit berantai dengan simulasi manipulasi |
| API & integrasi | Tim teknis | Katalog endpoint dan log panggilan langsung |

### Status DAM

`MENUNGGU_PEMBAYARAN → LUNAS → DANA_DITERUSKAN → HEWAN_DIALOKASIKAN → DISEMBELIH → DAGING_DISALURKAN`

Setiap perpindahan status mencatat waktu, pelaku, dan hash yang dirangkai ke catatan sebelumnya. Jika satu catatan lama diubah, rantainya putus dan langsung terdeteksi.

### Skenario yang layak dicoba

1. **Alur penuh:** daftar di tab Jemaah, lalu teruskan dana di tab Bank, proses di tab LAZ, dan kembali ke ponsel untuk melihat bukti dan sertifikat.
2. **Jendela penyembelihan:** di tab Kementerian, ubah tanggal simulasi ke sebelum jendela dibuka. Tombol penyembelihan di tab LAZ akan terkunci.
3. **Bukti tanpa GPS:** catat penyembelihan tanpa menekan "Ambil lokasi GPS". Temuannya akan muncul di dasbor Kementerian.
4. **Manipulasi data:** tekan "Simulasikan manipulasi data", lalu "Verifikasi rantai".
5. **Log API:** setelah langkah di atas, buka tab API untuk melihat setiap request dan response.

## Kontrak API

[`api/openapi.yaml`](api/openapi.yaml) (OpenAPI 3.0) mendefinisikan endpoint yang dipakai prototipe. Saat integrasi, hanya adaptornya yang diganti:

| Endpoint | Sistem tujuan |
|---|---|
| `GET /siskohat/jemaah` | Siskohat Kementerian Haji & Umrah |
| `POST /payments/callback`, `POST /disbursements` | Core banking bank penerima |
| `POST /otp`, `POST /notifications/whatsapp` | WhatsApp Business API |
| `POST /laz/{id}/allocations`, `/slaughters`, `/distributions` | Aplikasi LAZ |
| `GET /reports/summary`, `GET /audit/verify` | Dasbor Kementerian dan publik |

Prinsip integrasi:
- Data induk jemaah diambil dari Siskohat dan tidak diketik ulang.
- Uang hanya bergerak di core banking. SiDAM menerima callback bertanda tangan (HMAC) dan referensi transfer.
- Waktu penyembelihan diambil dari server, foto disimpan beserta hash-nya, dan GPS wajib.
- Jejak audit berantai bisa diverifikasi oleh Kementerian atau auditor.

## Struktur repositori

```
index.html                  Prototipe (satu file, tanpa build)
api/openapi.yaml            Kontrak API
server.js                   Server Node.js tanpa dependensi untuk VPS
ecosystem.config.js         Konfigurasi PM2 (nama & port dari .env)
.env.*.example              Templat .env dev dan produksi
deploy/nginx/               Nginx untuk dam-haji.amalkan.com dan dev.dam-haji.amalkan.com
deploy/update.sh            Skrip deploy per lingkungan
docs/DEPLOY.md              Panduan deploy VPS
tests/e2e.mjs               Uji alur ujung-ke-ujung (Playwright)
tests/server.mjs            Uji asap server.js
.github/workflows/pages.yml Deploy ke GitHub Pages
.github/workflows/test.yml  Uji otomatis di setiap push
.github/workflows/deploy.yml Deploy otomatis ke VPS (dev & main)
```

## Catatan

- Daftar 11 LAZ dan nominal Rp3.500.000 mengikuti formulir pemilihan DAM 1448 H / 2027 M.
- Tanggal jendela penyembelihan (16 Mei 2027, sekitar 10 Zulhijah 1448 H) masih perkiraan. Tanggal final mengikuti penetapan Kementerian Haji & Umrah dan ketentuan syariat.
- Prototipe ini tidak memakai logo atau identitas visual bank maupun Kementerian.

## Rencana berikutnya

1. Desain alur dan mockup per peran.
2. Dokumen konsep atau proposal.
3. Backend nyata dengan adaptor Siskohat, core banking, dan WhatsApp sesuai `api/openapi.yaml`.
