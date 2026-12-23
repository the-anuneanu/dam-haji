# Design system SiDAM

Fondasi tampilan yang dipakai semua modul di `/app`. Tanpa framework dan tanpa proses build: komponennya adalah fungsi JavaScript yang mengembalikan HTML.

Contoh hidup setiap komponen ada di **`/app/komponen`** (dev dan lokal saja, di produksi alamat itu menjawab 404).

## Berkas

| Berkas | Isi | Boleh bergantung pada |
|---|---|---|
| `app/token.css` | Warna, huruf, jarak, sudut, lapisan. Satu-satunya tempat nilai mentah | - |
| `app/komponen.css` | Tombol, formulir, rangka, panel, tabel, status, dialog | token |
| `app/komponen.js` | Fungsi komponen, tidak mengenal halaman, peran, atau API | - |
| `app/rangka.js` | Menu samping, bilah atas, navigasi bawah, kepala halaman | komponen |
| `app/grafik.js` | Panel dasbor (`W.bars`, `W.table`, `W.donut`, ...) | komponen |
| `app/app.css` | Gaya khusus satu halaman | token, komponen |

Urutan muatnya seperti di `app/index.html`. Berkas baru harus didaftarkan di `FILES` pada `server.js`. Jika `token.css` atau `komponen.css` berubah, naikkan versi `CACHE` di `app/sw.js` supaya layar luring ikut diperbarui.

## Membuat halaman baru

1. Daftarkan di `HALAMAN` (nama, fungsi, hak) dan `KELOMPOK` di `app/app.js`, lalu tambahkan ikonnya di `GAMBAR`.
2. Tulis halamannya dengan `halaman()`. Keadaan memuat, gagal, dan tombol Coba lagi sudah termasuk.

```js
function halGudang() {
  halaman({ judul: 'Gudang', ket: 'Stok paket di gudang dingin.', aksi: boleh('gudang.masuk') ? '<button type="button" id="catat">Catat stok</button>' : '' }, async () => {
    const d = await api('/gudang');
    return (el, muat) => {
      el.innerHTML = ringkas([[n(d.stok), 'Paket di gudang', '', 'h']])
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
| Tabel, menjadi kartu di ponsel | `tabel(kolom, baris, teksKosong)`. `#Nama` angka, `''` tombol, `null` kotak centang |
| Saringan status | `tab(daftar, aktif)` dan `pasangTab(el, fn)`. Lebih dari lima menjadi menu pilihan di ponsel |
| Pilih banyak baris | `bilahMassal(tombol)`, `kotakPilih(nama, nilai)`, `pasangMassal(el, nama, ...)` |
| Halaman berikutnya | `navHal(hal, akhir)` dan `pasangHal(el, fn)` |
| Angka ringkas | `ringkas([[nilai, nama, keterangan, kelas, perluPerhatian]])` |
| Status | `status(kode, nama)`; label bebas `label(nada, nama)` |
| Perjalanan | `tahapan([[nama, waktu, keterangan]])` |
| Kolom formulir | `isian`, `isianArea`, `isianPilih`. Wajib diisi kecuali `{ wajib: false }` |
| Memeriksa formulir | `<form novalidate>`, lalu `periksaForm(form)` sebelum `kerjakan` |
| Menjalankan kerja | `kerjakan(tombol, wadahGalat, fn)`: tombol terkunci, galat tampil di tempatnya |
| Menunjuk kolom yang salah | `throw galatKolom('idKolom', 'Pesannya')` |
| Formulir di dialog | `tanya({ judul, isi, tombol, bahaya, kirim })` |
| Konfirmasi | `konfirmasi({ judul, isi, tombol, bahaya, kirim })`, sebut objek, jumlah, dan akibatnya |
| Dialog rincian | `bukaDialog(html, { kembali, kotor })` |
| Kabar singkat | `kabari(teks)`, kegagalan `kabari(teks, 'er')` |

## Aturan

- **Nada status:** `ok` selesai, `in` berjalan, `wa` menunggu tindakan, `er` bermasalah, `nt` belum. Kode baru didaftarkan di `NADA` (`app/komponen.js`).
- **Huruf:** tujuh ukuran, `--t1` (12) sampai `--t7` (25), ditambah `--t-judul` dan `--t-nomor`.
- **Satu tombol utama** per kelompok. `bahaya` hanya untuk menolak, membatalkan, atau mencabut.
- **Keadaan kosong** menjelaskan kapan data akan muncul, bukan hanya "tidak ada data".
- **Keamanan:** teks dari server atau pengguna selalu lewat `esc()`. `status()` dan `isianPilih()` sudah melakukannya; `label()`, `tabel()`, `isian()`, dan judul dialog menerima HTML.
- **CSP** melarang atribut `style`. Pakai kelas, atau `data-gaya` yang dipasang `pakaiGaya(el)`.
- Titik ubah susunan: 820 px (ponsel) dan 1180 px (tablet).

`npm run test:gaya` menolak warna, ukuran huruf, dan sudut mentah di luar `token.css`, serta variabel yang tidak ada. `npm run test:komponen` menguji perilaku komponen di katalog. Keduanya tidak memerlukan database.
