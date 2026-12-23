# Deploy SiDAM Haji ke VPS: dev dan produksi

Dua lingkungan di satu VPS, dijalankan PM2 di belakang Nginx. Tanpa Docker atau Kubernetes.

| | Dev | Produksi |
|---|---|---|
| Alamat | https://dev.dam-haji.amalkan.com | https://dam-haji.amalkan.com |
| Branch | `dev` | `main` |
| Folder di VPS | `/var/www/sidam-dev` | `/var/www/sidam-prod` |
| Aplikasi PM2 | `sidam-dev` | `sidam-prod` |
| Port lokal | 3001 | 3000 |
| Akses | Basic auth (kata sandi), tidak diindeks Google | Publik |
| Penanda | Pita oranye "LINGKUNGAN DEVELOPMENT" di bawah layar | Tidak ada |

```
                       ┌── dev.dam-haji.amalkan.com ──▶ 127.0.0.1:3001  sidam-dev  (/var/www/sidam-dev,  branch dev)
Internet ─443─▶ Nginx ─┤
                       └── dam-haji.amalkan.com ──────▶ 127.0.0.1:3000  sidam-prod (/var/www/sidam-prod, branch main)

git push dev  ─▶ GitHub Actions ─SSH─▶ /var/www/sidam-dev  : deploy/update.sh dev
git push main ─▶ GitHub Actions ─SSH─▶ /var/www/sidam-prod : deploy/update.sh main
```

Alur kerja harian: kerjakan perubahan di branch fitur, gabungkan ke `dev` lalu cek di dev. Kalau sudah benar, gabungkan `dev` ke `main` dan produksi ikut ter-deploy.

---

## Yang perlu Anda lakukan sendiri

Hanya tiga hal yang tidak bisa disiapkan dari repositori: **DNS**, **setup VPS pertama kali**, dan **secrets GitHub**. Lakukan berurutan.

### Langkah 1. DNS (di pengelola domain amalkan.com)

Tambahkan dua A record yang mengarah ke IP publik VPS:

| Tipe | Nama | Nilai | TTL |
|---|---|---|---|
| A | `dam-haji` | IP VPS | 300 |
| A | `dev.dam-haji` | IP VPS | 300 |

Jika VPS punya IPv6, tambahkan juga AAAA record dengan nama yang sama.

**Jika DNS di Cloudflare:** sertifikat gratis Cloudflare (Universal SSL, `*.amalkan.com`) hanya mencakup satu tingkat subdomain. `dam-haji.amalkan.com` tercakup, tetapi `dev.dam-haji.amalkan.com` tidak. Karena itu:

- Set record `dev.dam-haji` ke **DNS only** (awan abu-abu). Sertifikatnya dibuat Certbot di VPS (Langkah 2g), dan browser terhubung langsung ke VPS.
- Record `dam-haji` boleh **Proxied** (awan oranye). Pasang juga sertifikat Certbot di VPS, lalu set **SSL/TLS → Overview** ke **Full (strict)**. Jika Certbot gagal validasi saat proxied, ubah sementara ke DNS only, jalankan Certbot, lalu nyalakan proxy lagi.
- CNAME ke nama host lain juga bisa, asalkan ujungnya mengarah ke IP VPS.

Cek dari komputer Anda, keduanya harus menampilkan IP VPS:

```bash
dig +short dam-haji.amalkan.com
dig +short dev.dam-haji.amalkan.com
```

### Langkah 2. Setup VPS pertama kali (sekali saja)

Masuk ke VPS lewat SSH sebagai pengguna yang punya `sudo`. Contoh untuk Ubuntu 22.04/24.04.

**2a. Paket dasar**

```bash
sudo apt update && sudo apt install -y git nginx certbot python3-certbot-nginx apache2-utils curl
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable
```

**2b. Pengguna deploy**

Aplikasi berjalan dengan pengguna `deploy`, bukan root. GitHub Actions juga masuk sebagai pengguna ini.

```bash
sudo adduser --disabled-password --gecos "" deploy
sudo mkdir -p /var/www/sidam-prod /var/www/sidam-dev
sudo chown deploy:deploy /var/www/sidam-prod /var/www/sidam-dev
```

**2c. Kunci SSH untuk GitHub Actions**

```bash
sudo -u deploy bash -c 'mkdir -p ~/.ssh && chmod 700 ~/.ssh && ssh-keygen -t ed25519 -N "" -C "github-actions-dam-haji" -f ~/.ssh/gha_deploy && cat ~/.ssh/gha_deploy.pub >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys'
sudo cat /home/deploy/.ssh/gha_deploy     # isi ini nanti untuk secret VPS_SSH_KEY
```

Simpan isi kunci privat dengan aman, lalu hapus berkasnya dari VPS setelah dimasukkan ke GitHub: `sudo rm /home/deploy/.ssh/gha_deploy`.

**2d. Ambil kode untuk kedua lingkungan**

```bash
sudo -iu deploy
git clone -b main https://github.com/the-anuneanu/dam-haji.git /var/www/sidam-prod
git clone -b dev  https://github.com/the-anuneanu/dam-haji.git /var/www/sidam-dev
cp /var/www/sidam-prod/.env.production.example  /var/www/sidam-prod/.env
cp /var/www/sidam-dev/.env.development.example  /var/www/sidam-dev/.env
```

Jika repositori privat, buat [deploy key](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/managing-deploy-keys) read-only untuk pengguna `deploy`, lalu clone lewat `git@github.com:the-anuneanu/dam-haji.git`.

**2e. Jalankan dengan PM2**

```bash
cd /var/www/sidam-prod && bash deploy/update.sh main
cd /var/www/sidam-dev  && bash deploy/update.sh dev
pm2 status                 # sidam-prod dan sidam-dev harus "online"
pm2 startup                # salin dan jalankan perintah "sudo env PATH=..." yang dicetak
pm2 save
pm2 install pm2-logrotate  # rotasi log otomatis
exit                       # kembali ke pengguna sudo
```

**2f. Nginx dan kata sandi dev**

```bash
sudo cp /var/www/sidam-prod/deploy/nginx/dam-haji.amalkan.com.conf     /etc/nginx/sites-available/
sudo cp /var/www/sidam-prod/deploy/nginx/dev.dam-haji.amalkan.com.conf /etc/nginx/sites-available/
sudo ln -s /etc/nginx/sites-available/dam-haji.amalkan.com.conf     /etc/nginx/sites-enabled/
sudo ln -s /etc/nginx/sites-available/dev.dam-haji.amalkan.com.conf /etc/nginx/sites-enabled/
sudo htpasswd -c /etc/nginx/.htpasswd-sidam-dev tim     # ganti "tim" dengan nama pengguna; tambah orang lain tanpa -c
sudo nginx -t && sudo systemctl reload nginx
```

**2g. SSL Let's Encrypt untuk kedua subdomain**

Setelah DNS dari Langkah 1 aktif:

```bash
sudo certbot --nginx -d dam-haji.amalkan.com -d dev.dam-haji.amalkan.com --redirect -m EMAIL-ANDA --agree-tos
# atau satu per satu:
# sudo certbot --nginx -d dev.dam-haji.amalkan.com --redirect
sudo certbot renew --dry-run
```

Tulis nama domain lengkap dengan `.com`; tanpa itu Let's Encrypt menolak dengan pesan *Domain name does not end with a valid public suffix*. Certbot juga butuh server block Nginx dengan `server_name` yang sama (Langkah 2f) dan port 80 terbuka.

Certbot menambahkan blok HTTPS dan redirect HTTP ke HTTPS di kedua berkas Nginx. Perpanjangan berjalan otomatis.

Cek: buka https://dam-haji.amalkan.com dan https://dev.dam-haji.amalkan.com (yang dev akan meminta kata sandi).

### Langkah 3. Secrets GitHub

Buka **GitHub → repositori dam-haji → Settings → Secrets and variables → Actions → New repository secret**, lalu isi:

| Secret | Isi | Wajib |
|---|---|---|
| `VPS_HOST` | IP publik VPS atau hostname-nya | Ya |
| `VPS_USER` | `deploy` | Ya |
| `VPS_SSH_KEY` | Seluruh isi `/home/deploy/.ssh/gha_deploy` dari Langkah 2c, termasuk baris `-----BEGIN ...` dan `-----END ...` | Ya |
| `VPS_PORT` | Port SSH jika bukan 22 | Tidak |
| `VPS_KNOWN_HOSTS` | Hasil `ssh-keyscan -H IP-VPS` yang dijalankan dari komputer Anda | Disarankan |

Tanpa `VPS_KNOWN_HOSTS`, workflow tetap jalan tetapi mempercayai sidik jari server apa adanya dan memberi peringatan.

Selama tiga secret wajib belum diisi, workflow **Deploy ke VPS** tetap hijau dan hanya memberi catatan bahwa deploy dilewati.

**Opsional, persetujuan sebelum produksi:** di **Settings → Environments → production**, centang *Required reviewers* dan pilih diri Anda. Setiap deploy ke produksi akan menunggu persetujuan Anda, sedangkan dev tetap otomatis.

### Langkah 4. Uji deploy otomatis

```bash
git checkout dev
git commit --allow-empty -m "uji deploy dev"   # atau perubahan kecil apa pun
git push origin dev
```

Buka tab **Actions** di GitHub. Workflow *Deploy ke VPS* harus hijau, dan https://dev.dam-haji.amalkan.com/healthz menampilkan commit terbaru. Lakukan hal yang sama di `main` untuk produksi.

### Langkah 5. Aplikasi SiDAM di dev

Tahap 1-6 (database, impor daftar jemaah, pendaftaran, simulasi pembayaran, hewan dan penyembelihan, serta distribusi dan sertifikat) berjalan di alamat utama `/`. Alamat lama `/app` dialihkan ke sana, dan prototipe lama ada di `/prototipe`. Lakukan sekali di VPS, setelah perubahannya masuk ke branch `dev`:

```bash
cd /var/www/sidam-dev
git pull origin dev
sudo bash deploy/siapkan-db.sh     # pasang PostgreSQL, buat database, isi .env
bash deploy/update.sh dev          # pasang dependensi, jalankan ulang PM2, buat tabel
```

Isi data jemaah dengan salah satu cara:

```bash
npm run data-tiruan -- 2000                        # nama dan nomor porsi tiruan (berawalan 99)
npm run impor -- /tmp/daftar.pdf --periksa         # hanya memeriksa PDF surat, tanpa menyimpan
npm run impor -- /tmp/daftar.pdf --data-asli       # memuat daftar asli dari PDF surat
rm /tmp/daftar.pdf
```

**Akun demo petugas** (bank, LAZ, Kementerian, auditor, admin):

```bash
cd /var/www/sidam-dev
npm run akun-demo
```

Perintah ini mencetak satu kata sandi untuk semua akun demo. Catat, lalu buka alamat utama, pilih perannya, dan isi kata sandi itu. Setelah masuk, **Ganti pengguna** di menu samping membuka lagi halaman pilihan, dan peran demo lain bisa dipilih tanpa mengetik sandi lagi sampai Anda keluar. Jalankan ulang untuk mengganti kata sandinya. Jemaah dan amil tidak membutuhkan akun.

Perubahan skema berjalan otomatis saat aplikasi dimulai ulang, dan data yang sudah ada dipertahankan. Cadangkan dulu database sebelum pembaruan besar (lihat **Cadangan** di bawah).

Salin PDF dari komputer Anda dengan `scp daftar.pdf PENGGUNA@IP-VPS:/tmp/daftar.pdf`. Jangan memasukkannya ke repositori.

**Cara kerja mode demo (`MODE_DEMO=1`, `OTP_SIMULASI=1`):** jemaah dan amil tidak memakai akun. Nomor porsi (atau nama) dan OTP 4 digit menggantikan kata sandi, tetapi kodenya tampil di layar karena WhatsApp belum tersambung. Artinya siapa pun yang membuka situs bisa membuka data satu per satu. Yang memperlambat penyalinan hanya samaran sebelum OTP dan batas laju per alamat IP (40 pencarian per menit dan 1.000 per hari; 10 OTP per menit dan 200 per hari). Kalau situs harus tertutup, pasang kata sandi Nginx dari Langkah 2f. Kedua pengaturan ini diabaikan jika `APP_ENV=production`.

Batas laju membutuhkan header `X-Real-IP` dari Nginx (sudah ada di `deploy/nginx/`). Tanpa itu, semua pengunjung berbagi satu batas.

**Cadangan:** simpan `DATA_KEY` dari `.env` di tempat aman. NIK dan nomor HP dienkripsi dengan kunci itu dan tidak bisa dibuka tanpanya. Cadangkan database dengan `sudo -u postgres pg_dump sidam_dev > cadangan.sql`.

**Foto bukti penyembelihan, foto serah terima, dan tanda tangan penerima** disimpan di disk, bukan di database, yaitu di `/var/www/sidam-dev/data/bukti`. Foldernya dibuat otomatis, tidak masuk Git, dan tidak tersentuh deploy. Cadangkan bersama database: `tar czf cadangan-bukti.tgz -C /var/www/sidam-dev data/bukti`. Jangan menjalankan `git clean -x` di folder itu, karena fotonya ikut terhapus.

- **Ukuran:** aplikasi mengecilkan foto sebelum dikirim, dan server menolak foto di atas 1 MB. Jadi 10.000 foto memakai paling banyak sekitar 10 GB. Periksa dengan `du -sh data/bukti` dan `df -h`.
- **Disk hampir penuh:** foto baru ditolak saat sisa disk di bawah 1 GB, supaya database tetap berjalan.
- **Pindah lokasi:** isi `BUKTI_DIR` di `.env` dengan folder yang bisa ditulis pengguna `deploy`, pindahkan isinya, lalu muat ulang aplikasi.

**Alamat di QR** label dan sertifikat mengikuti alamat yang sedang dibuka. Isi `URL_PUBLIK` di `.env` (contoh: `https://dev.dam-haji.amalkan.com`) jika alamatnya harus selalu sama. Label dan sertifikat yang sudah tercetak tetap memuat alamat lama, jadi tetapkan sebelum mencetak banyak.

**Halaman verifikasi `/v/...`** ditujukan untuk siapa saja yang memindai sertifikat. Jika situs dipasangi kata sandi Nginx, pemindai juga diminta kata sandi itu.

### Langkah 6. Pemasangan PWA di dev

Berkas PWA (`manifest.webmanifest`, `sw.js`, ikon, halaman luring) dilayani `server.js` dengan tipe MIME dan header `Service-Worker-Allowed: /` yang benar, jadi ikut terpasang lewat deploy biasa. Kalau situs dibuka tanpa kata sandi Nginx, tidak ada yang perlu diubah di VPS.

**Hanya jika kata sandi Nginx dari Langkah 2f dipasang:** Android dapat mengambil manifest dan ikon tanpa kata sandi itu, jadi berkasnya perlu dikecualikan. Buka `/etc/nginx/sites-available/dev.dam-haji.amalkan.com.conf`, lalu salin blok ini ke dalam `server { ... }` yang memuat `listen 443 ssl`, di atas `location /`. Jangan menimpa seluruh berkas, karena Certbot sudah menambahkan baris SSL di sana.

```nginx
location ~ ^/app/(manifest\.webmanifest|sw\.js|luring|ikon-[a-z0-9-]+\.png)$ {
    auth_basic off;
    proxy_pass http://sidam_dev;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

```bash
sudo nginx -t && sudo systemctl reload nginx
curl -I https://dev.dam-haji.amalkan.com/app/manifest.webmanifest   # 200, application/manifest+json
curl -I https://dev.dam-haji.amalkan.com/app/sw.js                  # 200, Service-Worker-Allowed: /
curl -I https://dev.dam-haji.amalkan.com/                           # 401 kalau kata sandi Nginx dipasang, 200 kalau tidak
```

**Periksa di Chrome desktop:** buka alamat utama, lalu DevTools (F12) → **Application**.

- **Manifest:** nama *SiDAM Haji*, Start URL `/`, empat ikon tampil, dan tidak ada pesan di bagian *Installability*.
- **Service workers:** `sw.js` berstatus *activated and is running* dengan scope `/`.
- **Cache storage:** hanya ada `dam_haji_amalkan_app-luring-v1` berisi empat berkas, tanpa data jemaah.
- **Network → Offline**, lalu muat ulang: halaman "Tidak ada koneksi internet" tampil.

**Periksa di HP Android:** buka alamat utama di Chrome, masuk, lalu menu ⋮ → **Instal aplikasi** (atau *Tambahkan ke layar utama*). Buka dari ikonnya: aplikasi tampil tanpa bilah alamat. Di iPhone pakai Safari → Bagikan → **Tambahkan ke Layar Utama**.

Aplikasi yang dipasang saat alamatnya masih `/app` tetap terbuka, tetapi bisa menampilkan bilah alamat. Kirim dulu semua rekaman yang belum terkirim, lalu pasang ulang dari alamat utama. Berkas pendukung sengaja tetap di `/app/...`, jadi blok Nginx di atas tidak berubah.

Kalau versi lama pernah dibuka dan pesannya masih muncul, hapus data situs ini saja di Chrome (ikon gembok → Setelan situs → Hapus data), lalu buka ulang.

Saat mengubah `app.css`, `luring.html`, font, atau ikon, naikkan angka versi di `CACHE` pada `app/sw.js`.

---

## Referensi

### Berkas terkait

| Berkas | Fungsi |
|---|---|
| `server.js` | Server Node.js tanpa dependensi. Membaca `.env`, melayani aplikasi, `api/openapi.yaml`, dan `/healthz` |
| `ecosystem.config.js` | Satu konfigurasi PM2 untuk kedua lingkungan; nama dan port diambil dari `.env` di folder masing-masing |
| `.env.production.example`, `.env.development.example` | Templat `.env` per lingkungan. `.env` asli tidak masuk Git |
| `deploy/nginx/*.conf` | Server block Nginx per subdomain |
| `deploy/update.sh` | Tarik branch, reload PM2, cek `/healthz`. Dipakai manual maupun oleh workflow |
| `.github/workflows/deploy.yml` | Deploy otomatis saat push ke `dev` atau `main` |

### Perintah sehari-hari (sebagai pengguna `deploy`)

| Perlu | Perintah |
|---|---|
| Status kedua lingkungan | `pm2 status` |
| Log | `pm2 logs sidam-prod` atau `pm2 logs sidam-dev` |
| Deploy manual | `cd /var/www/sidam-dev && bash deploy/update.sh dev` |
| Restart | `pm2 reload sidam-prod` |
| Versi yang sedang jalan | `curl -s localhost:3000/healthz` |

### Kembali ke versi sebelumnya (rollback)

Cara paling aman adalah membatalkan commit di GitHub lalu push, sehingga workflow men-deploy ulang:

```bash
git revert <commit> && git push origin main
```

Darurat langsung di VPS: `cd /var/www/sidam-prod && git checkout <commit-lama> && pm2 reload sidam-prod`. Setelah itu perbaiki `main`, karena deploy berikutnya akan kembali ke ujung `main`.

### Catatan

- Prototipe di `/prototipe` menyimpan data di peramban pengguna (localStorage). Aplikasi di `/` memakai PostgreSQL dan membutuhkan `.env` per lingkungan (Langkah 5). Tanpa `DATABASE_URL`, `/` menampilkan prototipe.
- GitHub Pages tetap men-deploy `main` sebagai cadangan pratinjau statis.
