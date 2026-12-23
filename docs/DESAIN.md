# Design system SiDAM

Fondasi tampilan yang dipakai semua modul aplikasi. Tanpa framework dan tanpa proses build: komponennya adalah fungsi JavaScript yang mengembalikan HTML.

Contoh hidup setiap komponen ada di **`/app/komponen`** (dev dan lokal saja, di produksi alamat itu menjawab 404).

## Berkas

| Berkas | Isi | Boleh bergantung pada |
|---|---|---|
| `app/token.css` | Warna, huruf, jarak, sudut, lapisan. Satu-satunya tempat nilai mentah | - |
| `app/komponen.css` | Tombol, formulir, rangka, panel, tabel, status, dialog | token |
| `app/komponen.js` | Fungsi komponen, tidak mengenal halaman, peran, atau API | - |
| `app/rangka.js` | Menu samping, bilah atas, navigasi bawah, kepala halaman | komponen |
| `app/tugas.js`, `app/jemaah.js`, `app/dasbor.js`, `app/hewan.js`, `app/mitra.js`, `app/distribusi.js`, `app/lapangan.js`, `app/unggah.js` | Halaman per modul dan daftar "Perlu Anda kerjakan" | semua di atas |
| `app/antrean.js` | Kiriman yang disimpan dulu di ponsel, dan daftar pekerjaan tanpa sinyal | komponen, `api()` |
| `app/grafik.js` | Panel dasbor (`W.bars`, `W.table`, `W.donut`, ...) | komponen |
| `app/app.css` | Gaya khusus satu halaman | token, komponen |

Urutan muatnya seperti di `app/index.html`. Berkas baru harus didaftarkan di `FILES` pada `server.js` dan di `BERKAS` pada `app/sw.js`, supaya aplikasinya tetap terbuka tanpa sinyal. Versi cache-nya dihitung sendiri dari isi berkas.

## Membuat halaman baru

1. Daftarkan di `HALAMAN` (nama, fungsi, hak) dan `KELOMPOK` di `app/app.js`, lalu tambahkan ikonnya di `GAMBAR`.
2. Tulis halamannya dengan `halaman()`. Keadaan memuat, gagal, dan tombol Coba lagi sudah termasuk.

```js
function halGudang() {
  halaman({ judul: 'Gudang', ket: 'Stok paket di gudang dingin.', aksi: boleh('gudang.masuk') ? '<button type="button" id="catat">Catat stok</button>' : '' }, async () => {
    const d = await api('/gudang');
    return (el, muat) => {
      el.innerHTML = ringkas([[n(d.stok), 'Paket di gudang']])
        + `<section class="panel"><h2>Stok</h2>${tabel(['Paket', '#Berat', 'Status', ''], d.baris.map((b) => [esc(b.nomor), kg(b.berat), status(b.status, PAKET[b.status]), `<button type="button" data-lapor="${esc(b.nomor)}">Laporkan</button>`]), 'Belum ada paket. Paket muncul di sini setelah dikemas RPH.')}</section>`;
      tiap(el, 'lapor', (nomor) => tanya({ judul: `Laporkan ${esc(nomor)}`, isi: isian('alasan', 'Penjelasan'), tombol: 'Simpan', kirim: async (D) => { await api(`/paket/${nomor}/lapor`, { alasan: $('#alasan').value }); D.close(); kabari(`${nomor} dilaporkan`); await muat(); } }));
    };
  });
}
```

## Komponen

| Kebutuhan | Pakai |
|---|---|
| Kepala halaman | `kepala({ judul, ket, aksi })`, atau lewat `halaman()` |
| Tabel, menjadi kartu di ponsel | `tabel(kolom, baris, teksKosong, { kunci, urut })`. `#Nama` angka, `''` tombol, `null` kotak centang. Kolom yang ada di `kunci` bisa diurutkan, dipasang dengan `pasangUrut(el, fn)` |
| Saringan status | `tab(daftar, aktif)` dan `pasangTab(el, fn)`. Lebih dari lima menjadi menu pilihan di ponsel |
| Pilih banyak baris | `bilahMassal(tombol)`, `kotakPilih(nama, nilai)`, `pasangMassal(el, nama, ...)` |
| Halaman berikutnya | `navHal(hal, akhir, total, per)` dan `pasangHal(el, fn)` |
| Angka ringkas | `ringkas([[nilai, nama, keterangan, kelas, perluPerhatian]])` |
| Status | `status(kode, nama)`; label bebas `label(nada, nama)` |
| Perjalanan | `tahapan([[nama, waktu, keterangan]])` |
| Kolom formulir | `isian`, `isianArea`, `isianPilih`. Wajib diisi kecuali `{ wajib: false }` |
| Foto atau dokumen | `isianBerkas(id, nama, { dokumen })`, lalu `await bacaIsian(id)` untuk isinya yang sudah dikecilkan (`app/lapangan.js`) |
| Kiriman petugas lapangan | `kirimLapangan({ jalur, body, nama, objek })` sebagai ganti `api()`: disimpan dulu di ponsel, `{ tertunda: true }` bila belum ada sinyal |
| Memeriksa formulir | `<form novalidate>`, lalu `periksaForm(form)` sebelum `kerjakan` |
| Menjalankan kerja | `kerjakan(tombol, wadahGalat, fn)`: tombol terkunci, galat tampil di tempatnya |
| Menunjuk kolom yang salah | `throw galatKolom('idKolom', 'Pesannya')` |
| Formulir di dialog | `tanya({ judul, isi, tombol, bahaya, kirim })` |
| Konfirmasi | `konfirmasi({ judul, isi, tombol, bahaya, kirim })`, sebut objek, jumlah, dan akibatnya |
| Rincian satu baris | `rincianSamping(html, { kembali })`, panel dari kanan |
| Dialog lain | `bukaDialog(html, { kembali, kotor, lebar })` |
| Halaman tanpa isi | `nihil(teks, { gambar, aksi })` |
| Singkatan | `istilah('SKSH')`, penjelasannya muncul saat ditunjuk atau difokuskan |
| Unduhan | `unduhCsv(nama, kolom, baris)`. Data jemaah selalu lewat `POST /dam/ekspor` supaya tercatat di jejak audit |
| Tab, saringan, dan halaman di alamat | `bacaParam()` dan `simpanParam({ … })`. Nama orang tidak pernah ditulis ke alamat |
| Kabar singkat | `kabari(teks)`, kegagalan `kabari(teks, 'er')` |

## Aturan

- **Nada status:** `ok` selesai, `in` berjalan, `wa` menunggu tindakan, `er` bermasalah, `nt` belum. Kode baru didaftarkan di `NADA` (`app/komponen.js`).
- **Huruf:** Inter, tujuh ukuran: `--t1` 12, `--t2` 13, `--t3` 14, `--t4` 16, `--t5` 18, `--t6` 20, `--t7` 28, ditambah `--t-judul` dan `--t-nomor`.
- **Jarak:** `--j1` sampai `--j8`, kelipatan 4 (4, 8, 12, 16, 24, 32, 40, 48).
- **Warna:** teal 900 (`--hijau2`) untuk menu samping, teal 800 (`--hijau`) untuk tombol utama, teal 700 (`--p7`) untuk grafik. Amber (`--emas`) hanya penekanan. Deret bertingkat memakai `--d1` sampai `--d4`.
- **Data contoh** hanya tampil di dalam bingkai berlabel "Data contoh", tidak pernah bercampur dengan data nyata.
- **Satu tombol utama** per kelompok. Tindakan yang mengesahkan, menyetujui, atau membatalkan memakai `konfirmasi`. `bahaya` hanya untuk menolak, membatalkan, atau mencabut.
- **Keadaan kosong** menjelaskan kapan data akan muncul, bukan hanya "tidak ada data".
- **Keamanan:** teks dari server atau pengguna selalu lewat `esc()`. `status()` dan `isianPilih()` sudah melakukannya; `label()`, `tabel()`, `isian()`, dan judul dialog menerima HTML.
- **CSP** melarang atribut `style`. Pakai kelas, atau `data-gaya` yang dipasang `pakaiGaya(el)`.
- Titik ubah susunan: 820 px (ponsel) dan 1180 px (tablet).

`npm run test:gaya` menolak warna, ukuran huruf, dan sudut mentah di luar `token.css`, serta variabel yang tidak ada. `npm run test:komponen` menguji perilaku komponen di katalog. Keduanya tidak memerlukan database.
