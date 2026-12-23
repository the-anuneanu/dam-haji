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

## Aplikasi (alamat utama `/`, tahap 1-6)

Berbeda dari prototipe di `/prototipe`, aplikasi ini memakai PostgreSQL sungguhan.

1. Isi nomor porsi untuk menemukan nama, atau isi nama untuk menemukan nomor porsi. Hasilnya disamarkan sampai OTP benar.
2. Isi nomor HP, lalu masukkan 4 digit kode OTP. Di dev, kodenya tampil di layar.
3. Isi NIK dan pilih LAZ, yang diurutkan dari kantor terdekat dengan kab/kota jemaah.
4. Nomor DAM terbit, tercatat di jejak audit berantai, dan muncul di dasbor LAZ.

5. Jemaah menerima nomor VA simulasi dan menekan **Simulasikan pembayaran**. Statusnya menjadi lunas dan kuitansinya terbit.
6. Petugas bank menyiapkan transfer per LAZ, lalu pejabat otorisasi menyetujuinya.
7. Keuangan LAZ mengonfirmasi dana yang masuk, lalu pimpinannya mengesahkan. Perbedaan nominal otomatis menjadi selisih yang harus dijelaskan petugas rekonsiliasi dan disetujui LAZ serta bank.

Jemaah yang sudah terdaftar memakai langkah 1-2 untuk melihat status DAM-nya. Tidak ada uang yang bergerak: di `lib/dana.js`, `lunaskan()` dan `putuskan()` adalah tempat sambungan bank nanti.

### Hewan dan penyembelihan (tahap 5)

| Langkah | Peran | Yang terjadi |
|---|---|---|
| 1 | Koordinator wilayah | Mencatat eartag, bobot, umur, dan asal ternak |
| 2 | Dokter hewan | Menerbitkan SKSH atau menolak |
| 3 | Perencana operator | Menyusun batch: nomor DAM yang dananya sudah disahkan LAZ ditautkan ke hewan ber-SKSH, sesuai urutan pendaftaran |
| 4 | Pimpinan operator | Menyetujui batch. Status DAM menjadi `HEWAN_DIALOKASIKAN` |
| 5 | Petugas RPH, lalu dokter hewan | Menerima dan menimbang, lalu memeriksa kelayakan. Hewan di bawah 25 kg harus ditolak, dan nomor DAM-nya kembali menunggu pengganti |
| 6 | Juleha | Mencatat penyembelihan dengan foto dan GPS. Waktunya dari server, kecuali yang direkam tanpa sinyal |
| 7 | Pengawas mutu RPH | Mengesahkan atau mengembalikan bukti. Setelah sah, status DAM menjadi `DISEMBELIH` dan fotonya terlihat oleh jemaah |
| 8 | Petugas RPH | Mencatat berat karkas |

- Bukti tanpa foto, tanpa GPS, atau dengan GPS yang meleset lebih dari 500 m otomatis **ditahan** sampai dilengkapi. Bukti yang dikembalikan harus diambil ulang lengkap.
- Foto diambil dari kamera di dalam aplikasi, tanpa pilihan galeri. Ini pembatas di tampilan; server tidak bisa membuktikan asal sebuah foto. Yang dijaga server: foto yang sama tidak bisa dipakai dua kali, dan kiriman lama tidak bisa diubah.
- Tombol **Pakai foto contoh** dan **Pakai lokasi contoh** hanya ada di `MODE_DEMO` dan ditandai sebagai contoh di bukti serta jejak audit.
- Operator, dokter hewan, dan RPH bekerja dengan eartag dan nomor DAM. Server tidak mengirim nama, nomor porsi, atau data jemaah lain ke mereka.

### Paket, serah terima, dan sertifikat (tahap 6)

| Langkah | Peran | Yang terjadi |
|---|---|---|
| 1 | Petugas RPH | Mengemas hewan yang buktinya sah dan karkasnya sudah ditimbang menjadi 4 paket, lalu mencetak label ber-QR |
| 2 | Petugas gudang dingin | Menghitung dan menerima paket |
| 3 | Pelaksana program LAZ | Mencatat mustahik di titik serah terima, satu paket untuk satu orang |
| 4 | Petugas gudang dingin | Menyusun surat jalan: satu titik, satu petugas pengiriman |
| 5 | Petugas pengiriman | Menghitung ulang, berangkat, lalu menyerahkan paket dengan foto, tanda tangan penerima, dan GPS. Paket yang rusak, hilang, atau kembali dilaporkan |
| 6 | Pelaksana program LAZ | Memutuskan paket yang dilaporkan bermasalah |

- Setelah paket terakhir tuntas, status DAM menjadi `DAGING_DISALURKAN` dan sertifikat `SRT48-...` terbit otomatis. Pelaksana program LAZ dapat menahan sertifikat, dan pimpinan LAZ yang melepasnya kembali.
- QR sertifikat membuka `/v/<kode acak>` tanpa akun: foto dan lokasi penyembelihan, catatan setiap paket, serta kecocokan isi sertifikat dengan jejak audit. Nama jemaah dan nomor porsinya disamarkan. Identitas mustahik, foto serah terima, tanda tangan, dan titik GPS rumahnya tidak pernah dikirim ke halaman ini.
- Nama dan alamat mustahik dienkripsi di database.
- Sertifikat dan halaman verifikasinya selalu bertanda **CONTOH** dan "Belum ditandatangani", karena pelaksanaannya masih simulasi. Logo dan nama ketua BAZNAS di sana belum berarti persetujuan BAZNAS. Tanda itu baru boleh dilepas setelah ada persetujuan tertulis.

Belum ada: jendela waktu penyembelihan, pencocokan GPS dengan lokasi RPH, video, pencatatan pembayaran ke peternak, armada, sensor suhu, pengesahan karkas dan paket oleh pengawas mutu, tanda tangan elektronik sertifikat, dan pengiriman sertifikat lewat WhatsApp.

### Modul mitra peternak

| Urutan | Pihak | Yang dikerjakan |
|---|---|---|
| 1 | Peternak | Mendaftar tanpa akun, dengan nomor HP dan OTP: data usaha, lokasi kandang, populasi dan ternak siap potong, kesehatan, rekening, dan dokumen |
| 2 | Koordinator wilayah | Memeriksa dokumen |
| 3 | Dokter hewan | Menyurvei kandang dan mengisi kapasitas yang disetujui, paling banyak sejumlah ternak siap potong |
| 4 | Pejabat penetapan Kementerian | Menetapkan mitra, atau membekukannya di kemudian hari |
| 5 | Perencana operator | Menyusun penugasan untuk DAM yang dananya sudah disahkan LAZ |
| 6 | Pejabat penetapan Kementerian | Menetapkan penugasan setelah melihat verifikasi bank, LAZ, dan dokter hewan |
| 7 | Peternak | Menyanggupi atau menolak pesanan di halaman pendaftarannya |

- Pencocokan mendahulukan peternak di kab/kota jemaah, lalu yang terdekat di provinsi yang sama. Provinsi lain hanya dipakai kalau perencana mencentangnya. Kapasitas yang disetujui tidak pernah terlampaui, dan yang belum mendapat peternak tetap menunggu.
- Yang diteruskan ke peternak adalah pesanan hewan, bukan uang. Pembayaran ke peternak belum dicatat sistem.
- Hewan baru hanya bisa dicatat dari mitra aktif, dan hanya dialokasikan ke nomor DAM yang ditugaskan ke peternak itu. Hewan yang tercatat sebelum modul ini harus ditautkan lewat Koreksi Data sebelum dialokasikan.
- Pesanan yang ditolak, atau milik mitra yang dibekukan dan belum ada hewannya, kembali ke antrean.
- NIK, nomor HP, dan rekening peternak dienkripsi. Akun demo tidak pernah menerima KTP, NIB, atau buku rekeningnya. Jejak audit tidak memuat identitasnya.
- Jemaah memilih jalur pembayaran: bersama pelunasan biaya haji, atau lewat kanal LAZ. Keduanya ditampung bank yang ditunjuk. Penagihan bersama pelunasan masih simulasi; sambungan ke sistem pelunasan haji belum ada.

### Modul petugas lapangan

| Halaman | Isi |
|---|---|
| Unggah Dokumentasi | Semua foto dan dokumen yang menjadi tugas peran yang masuk: yang masih kurang, tombol unggahnya, atau penjelasan kenapa belum ada yang bisa diunggah. Tombolnya juga ada di dasbor |
| Kerja Lapangan | Daftar hewan yang siap disembelih atau paket yang diantar, dan rekaman yang belum terkirim. Tetap bisa dibuka tanpa sinyal |
| Laporan Kendala | Hewan sakit, mati, atau hilang, alat rusak, suhu gudang, kendaraan, dan lokasi. Ditangani pimpinan lembaga pelapornya, dengan jam SLA. Laporan tidak mengubah status hewan atau paket |
| Koreksi Data | Perbaikan salah tulis: petugas mengajukan dengan alasan, pimpinan lembaganya menyetujui. Setiap data hanya bisa dikoreksi sebelum langkah berikutnya memakainya. Bukti, dana, dan serah terima tidak bisa dikoreksi |
| Rekap Harian | Pekerjaan satu hari dari jejak audit, bisa diunduh. Petugas melihat miliknya sendiri, pimpinan melihat seluruh lembaganya |

Perekaman tanpa sinyal:

- Berlaku untuk catat hewan, penyembelihan, lengkapi bukti, serah terima, laporan paket, dan laporan kendala. Menimbang, SKSH, pemeriksaan kelayakan, penerimaan gudang, dan surat jalan tetap butuh sinyal.
- Rekaman disimpan dulu di ponsel, lalu terkirim sendiri saat tersambung selama aplikasinya terbuka. Yang ditolak server tidak dihapus: sebabnya tampil dan petugas yang memutuskan.
- Setiap kiriman bernomor (`kiriman_id`), jadi yang terkirim dua kali hanya tercatat sekali.
- Waktu penyembelihan, serah terima, dan kendala diambil dari jam ponsel, paling lama 72 jam lalu dan tidak mendahului langkah sebelumnya, dan ditandai "direkam tanpa sinyal" di rincian, jejak audit, dan sertifikat. Jam ponsel yang tidak masuk akal diganti waktu server.
- Isinya terenkripsi di ponsel dan hanya terkirim dari akun yang merekamnya. Daftar pekerjaan dihapus setelah 24 jam atau saat keluar.
- Di situs berkata sandi Nginx (dev), membuka aplikasi dari awal tanpa sinyal hanya berhasil kalau ponsel tahu dirinya sedang tidak tersambung.

Foto dan dokumen pendukung: SKSH, foto pendataan, penerimaan RPH, pengemasan, dan gudang, bukti transfer bank, serta mutasi rekening LAZ. Foto dikecilkan otomatis; SKSH, bukti transfer, dan mutasi boleh PDF. Paling besar 1 MB per berkas, lima berkas per jenis, dan tidak bisa diganti atau dihapus. Laporan paket rusak wajib berfoto.

### Tombol Lanjutkan simulasi (khusus dev)

Rincian DAM di halaman **Data jemaah** punya tombol **Lanjutkan simulasi**. Satu tekanan mengerjakan satu langkah berikutnya untuk nomor DAM itu, dari pembayaran sampai sertifikat, tanpa berganti peran.

- Tombolnya hanya ada di `MODE_DEMO=1`, untuk pengunjung tanpa akun dan akun demo. Di produksi (`APP_ENV=production`) server selalu menolaknya. Akun demo harus sudah disiapkan dengan `npm run akun-demo`.
- `lib/simulasi.js` memanggil fungsi yang sama dengan layar petugas, atas nama akun demo setiap peran. Syarat dan pemisahan pelakunya tetap berlaku.
- Peternak, hewan, mustahik, foto, tanda tangan, dan lokasinya dibuat sebagai contoh. Stok hewan dan mustahik yang dicatat lewat layar petugas tidak terpakai.
- Kalau petugas sudah menggabungkan beberapa nomor DAM dalam satu transfer, batch, atau surat jalan, nomor lain di dalamnya ikut maju.
- Jejak audit menulis pelakunya `simulasi` dengan `lanjut_simulasi: true` di datanya. Pengecualiannya pembayaran (`sistem-bank-simulasi`) dan penerbitan sertifikat (`sistem`), yang pelakunya sama seperti biasa.

### Dasbor

Setiap pihak punya dasbor dengan susunan seperti di presentasi (`app/dasbor.js`). Pilihan **Data nyata** memakai database dan tidak pernah memuat angka contoh. Pilihan **Data contoh** menampilkan mockup untuk presentasi di dalam bingkai berlabel. Isi contohnya ada di `app/contoh.js` dan tidak memuat data jemaah.

### Peran dan akun

Hak setiap peran tertulis di `lib/peran.js` dan diperiksa server di setiap permintaan. Mitra peternak tidak memakai akun; ia masuk dengan nomor HP dan OTP.

- Halaman depan meminta pengunjung memilih dirinya. Jemaah, amil, dan peternak di dev langsung lanjut tanpa akun; peran lain mengisi kata sandi. Berganti pengguna dilakukan di halaman yang sama.
- `npm run akun-demo` menyiapkan satu akun demo per peran dan mencetak satu kata sandi untuk semuanya. Akun demo hanya hidup di `MODE_DEMO=1` dan selalu menerima nama serta nomor porsi yang tersamar.
- Yang mengajukan dan yang menyetujui harus orang yang berbeda. Aturan ini dijaga di hak peran, di kode, dan di batasan database.
- RPH, logistik, dan dokter hewan punya pimpinan sendiri yang menyetujui akun petugasnya. Auditor dan pengelola sistem belum punya, jadi akunnya dibuat dari server.
- LAZ hanya melihat datanya, dan bank hanya melihat transaksinya. Kementerian dan auditor melihat semuanya dalam bentuk tersamar.

Belum ada: verifikasi dua langkah, akses darurat, jeda SLA, notifikasi eskalasi SLA, libur nasional dalam hitungan hari kerja, dan pengembalian dana (menunggu aturan).

```bash
npm install
cp .env.development.example .env     # lalu isi DATABASE_URL dan DATA_KEY
npm run data-tiruan -- 2000
npm start                            # http://localhost:3001
```

| Berkas | Isi |
|---|---|
| `app/manifest.webmanifest`, `app/sw.js`, `app/luring.html` | PWA: pemasangan dan pembukaan tanpa koneksi. Yang masuk cache hanya kode aplikasi, tidak pernah data |
| `app/antrean.js`, `app/lapangan.js`, `app/unggah.js` | Antrean kiriman tanpa sinyal di ponsel, halaman petugas lapangan, dan halaman Unggah Dokumentasi |
| `app/token.css`, `app/komponen.*`, `app/rangka.js` | Design system bersama. Panduan: [docs/DESAIN.md](docs/DESAIN.md), contoh hidup di `/app/komponen` (bukan di produksi) |
| `app/tugas.js`, `app/jemaah.js`, `app/dasbor.js`, `app/hewan.js`, `app/mitra.js`, `app/distribusi.js` | Halaman per modul |
| `lib/api.js` | API internal `/api/app/*` dan aturan hak akses |
| `lib/daftar.js`, `bin/impor-daftar.js` | Pembaca dan impor PDF daftar kuota jemaah |
| `lib/kantor.js`, `lib/data/kantor-laz.json` | Kantor LAZ di Jawa Timur beserta sumbernya, dan perhitungan jarak |
| `lib/peran.js` | Daftar peran, haknya, dan larangan rangkap |
| `lib/dana.js` | Pembayaran, transfer, penerimaan, dan rekonsiliasi |
| `lib/mitra.js`, `lib/penugasan.js` | Pendaftaran dan verifikasi mitra peternak, dan pembagian pesanan menurut domisili dan kapasitas |
| `lib/data/wilayah.json` | Provinsi dan kab/kota beserta sumbernya |
| `lib/hewan.js` | Hewan, SKSH, alokasi, penyembelihan, bukti, dan angka dasbornya |
| `lib/distribusi.js` | Paket, gudang, mustahik, surat jalan, serah terima, dan selisih |
| `lib/sertifikat.js`, `lib/qr.js` | Penerbitan, penahanan, dan verifikasi sertifikat, serta gambar QR |
| `app/verifikasi.html`, `app/verifikasi.js` | Halaman publik yang dibuka dari QR sertifikat |
| `lib/kendala.js`, `lib/koreksi.js`, `lib/rekap.js` | Laporan kendala, koreksi data, dan rekap harian |
| `lib/lampiran.js` | Foto dan dokumen pendukung |
| `lib/berkas.js` | Penyimpanan foto dan dokumen di disk |
| `lib/sla.js` | Jam SLA dan targetnya |
| `lib/akun.js` | Usulan, persetujuan, dan pencabutan akun |
| `lib/audit.js` | Jejak audit berantai dan verifikasinya |
| `bin/buat-pengguna.js` | Akun sungguhan pertama untuk setiap lembaga |
| `bin/akun-demo.js` | Akun demo untuk presentasi |

Kantor yang sudah terdata: BAZNAS, LAZISMU, Nurul Hayat, BMH, dan Dewan Dakwah. Enam LAZ lain tampil dengan keterangan "belum terdata". Jarak dihitung garis lurus antar pusat kab/kota.

Batasan jejak audit: perubahan pada catatan lama terdeteksi, tetapi orang yang menguasai database bisa menyusun ulang seluruh rantai. Untuk produksi, sidik terakhir perlu dititipkan ke pihak lain secara berkala.

Daftar jemaah asli adalah data pribadi. Jangan memasukkan PDF, hasil ekstraksi, atau cuplikannya ke repositori ini. Uji memakai data tiruan: `TEST_DATABASE_URL=postgres://.../sidam_uji npm run test:api`, `test:rbac`, `test:mitra`, `test:hewan`, `test:distribusi`, `test:lapangan`, `test:luring` (merekam tanpa sinyal di peramban), `test:unggah` (halaman Unggah Dokumentasi di peramban), `test:app`, dan `test:pwa` (PWA dan navigasi ponsel).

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
- Prototipe ini tidak memakai logo atau identitas visual bank maupun Kementerian. Logo BAZNAS hanya dipakai di sertifikat contoh.

## Rencana berikutnya

1. Desain alur dan mockup per peran.
2. Dokumen konsep atau proposal.
3. Backend nyata dengan adaptor Siskohat, core banking, dan WhatsApp sesuai `api/openapi.yaml`.
