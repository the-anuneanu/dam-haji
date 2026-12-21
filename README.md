# SiDAM Haji: prototipe digitalisasi DAM haji

Prototipe aplikasi untuk mendigitalkan proses DAM haji 1448 H / 2027 M yang dilaksanakan di Indonesia melalui LAZ resmi. Mulai dari formulir pemilihan dan pembayaran, lalu penyembelihan, sampai penyaluran daging.

> **Status:** prototipe. Semua data adalah simulasi. Integrasi Siskohat, core banking, dan WhatsApp belum tersambung; panggilannya dijawab oleh layanan tiruan di dalam aplikasi.

## Mencoba prototipe

| Cara | Langkah |
|---|---|
| Langsung di peramban | Buka situs GitHub Pages repositori ini (Settings → Pages), atau unduh `index.html` lalu buka di peramban. |
| Server lokal | `npm start` (Node.js 18+, tanpa instal paket), lalu buka http://localhost:3000 |
| VPS dengan PM2 | Lihat [Deploy ke VPS (PM2 + Nginx)](#deploy-ke-vps-pm2--nginx) |
| Uji otomatis | `npm install && npx playwright install chromium && npm test` |

Jemaah contoh yang DAM-nya sudah selesai: nomor porsi `1100123456`, NIK `3372015503650002`. Nomor porsi 10 digit dan NIK 16 digit lain akan dibuatkan data Siskohat simulasi.

Data tersimpan di peramban (localStorage). Tombol **Atur ulang data simulasi** di kaki halaman mengembalikan data awal.

## Deploy ke VPS (PM2 + Nginx)

Tanpa Docker atau Kubernetes. `server.js` adalah server Node.js tanpa dependensi yang hanya melayani `index.html`, `api/openapi.yaml`, dan `/healthz`. PM2 menjaganya tetap hidup, dan Nginx menjadi pintu masuk HTTPS.

```
Internet ──443──▶ Nginx (SSL Let's Encrypt) ──▶ 127.0.0.1:3000 server.js ◀── PM2
```

Contoh di bawah untuk Ubuntu 22.04/24.04 dan domain `dam.contoh.id`. Ganti dengan domain Anda, dan arahkan DNS A record domain itu ke IP VPS lebih dulu.

### 1. Siapkan server (sekali saja)

```bash
sudo apt update && sudo apt install -y git nginx certbot python3-certbot-nginx
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2

# Firewall: hanya SSH dan web
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable
```

Disarankan menjalankan aplikasi dengan pengguna biasa, bukan root:

```bash
sudo adduser --disabled-password --gecos "" sidam
sudo su - sidam
```

### 2. Ambil kode dan jalankan dengan PM2

```bash
git clone https://github.com/the-anuneanu/dam-haji.git
cd dam-haji
mkdir -p logs
pm2 start ecosystem.config.js --env production
pm2 save
curl http://127.0.0.1:3000/healthz      # {"status":"ok",...}
```

Agar PM2 hidup lagi setelah VPS restart, jalankan `pm2 startup`, lalu salin dan jalankan perintah `sudo env PATH=...` yang dicetaknya.

Repositori ini privat? Pakai [deploy key](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/managing-deploy-keys) read-only dan clone lewat `git@github.com:the-anuneanu/dam-haji.git`.

### 3. Pasang Nginx

```bash
# sebagai pengguna dengan sudo
sudo cp /home/sidam/dam-haji/deploy/nginx/sidam-haji.conf /etc/nginx/sites-available/sidam-haji
sudo sed -i 's/dam.contoh.id/DOMAIN-ANDA/' /etc/nginx/sites-available/sidam-haji
sudo ln -s /etc/nginx/sites-available/sidam-haji /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

### 4. Pasang SSL Let's Encrypt

```bash
sudo certbot --nginx -d DOMAIN-ANDA --redirect -m email-anda@contoh.id --agree-tos
sudo certbot renew --dry-run            # pastikan perpanjangan otomatis jalan
```

Certbot menambahkan blok HTTPS dan redirect dari HTTP ke konfigurasi Nginx. Sertifikat diperpanjang otomatis oleh timer systemd.

### 5. Memperbarui ke versi terbaru

```bash
cd ~/dam-haji && bash deploy/update.sh
```

Skrip ini menarik `main` (`git pull --ff-only`), me-reload PM2, menyimpan daftar proses, lalu mengecek `/healthz`.

### Perintah PM2 sehari-hari

| Perlu | Perintah |
|---|---|
| Status | `pm2 status` |
| Log langsung | `pm2 logs sidam-haji` |
| Restart | `pm2 reload sidam-haji` |
| Pemakaian CPU/memori | `pm2 monit` |
| Rotasi log | `pm2 install pm2-logrotate` |

Port dan alamat bisa diubah lewat `env_production` di `ecosystem.config.js` (`PORT`, `HOST`). Biarkan `HOST` di `127.0.0.1` agar aplikasi hanya bisa diakses lewat Nginx.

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
ecosystem.config.js         Konfigurasi PM2
deploy/nginx/               Contoh konfigurasi Nginx reverse proxy
deploy/update.sh            Skrip pembaruan di VPS
tests/e2e.mjs               Uji alur ujung-ke-ujung (Playwright)
tests/server.mjs            Uji asap server.js
.github/workflows/pages.yml Deploy ke GitHub Pages
.github/workflows/test.yml  Uji otomatis di setiap push
```

## Catatan

- Daftar 11 LAZ dan nominal Rp3.500.000 mengikuti formulir pemilihan DAM 1448 H / 2027 M.
- Tanggal jendela penyembelihan (16 Mei 2027, sekitar 10 Zulhijah 1448 H) masih perkiraan. Tanggal final mengikuti penetapan Kementerian Haji & Umrah dan ketentuan syariat.
- Prototipe ini tidak memakai logo atau identitas visual bank maupun Kementerian.

## Rencana berikutnya

1. Desain alur dan mockup per peran.
2. Dokumen konsep atau proposal.
3. Backend nyata dengan adaptor Siskohat, core banking, dan WhatsApp sesuai `api/openapi.yaml`.
