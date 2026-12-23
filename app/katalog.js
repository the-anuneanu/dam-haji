'use strict';
// Katalog komponen: contoh hidup dari token.css, komponen.css, komponen.js, rangka.js, dan grafik.js. Semua data di sini karangan.
const bagian = (judul, h, pakai) => `<section class="panel"><h2>${judul}</h2>${h}${pakai ? `<p class="kecil redup pakai"><code>${esc(pakai)}</code></p>` : ''}</section>`;
const jeda = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const TON = [['ok', 'Selesai'], ['in', 'Berjalan'], ['wa', 'Menunggu tindakan'], ['er', 'Bermasalah'], ['nt', 'Belum']];

const LEMBAR = {
  token: ['Token', 'dasbor', 'Token global', 'Warna, huruf, jarak, dan sudut. Nilainya hanya ditulis di app/token.css.', () => {
    const warna = (nama, daftar) => bagian(nama, `<div class="contohWarna">${daftar.map((v) => `<div><i data-gaya="background:var(${v})"></i><code>${v}</code></div>`).join('')}</div>`);
    return warna('Merek dan permukaan', ['--hijau2', '--hijau', '--p7', '--p1', '--lembut', '--emas', '--emas-lembut', '--latar', '--putih', '--garis', '--tepi', '--tinta', '--redup'])
      + warna('Makna dan nada status', ['--baik', '--buruk', '--catatan', ...TON.flatMap(([k]) => [`--${k}`, `--${k}2`])]) + warna('Deret grafik', [1, 2, 3, 4, 5, 6, 7, 8].map((i) => `--g${i}`)) + warna('Deret bertingkat', [1, 2, 3, 4].map((i) => `--d${i}`))
      + bagian('Huruf', `<div class="susunKatalog">${[['--t-nomor', 'DAM48-000001'], ['--t-judul', 'Judul halaman'], ['--t7', 'Rp168.749.000'], ['--t6', 'Angka panjang'], ['--t5', 'Judul dialog'], ['--t4', 'Judul panel'], ['--t3', 'Teks utama'], ['--t2', 'Keterangan dan label kolom isian'], ['--t1', 'Kepala tabel dan label status']].map(([v, x]) => `<div class="barisHuruf"><code>${v}</code><span data-gaya="font-size:var(${v});font-weight:${/nomor|judul|t[567]/.test(v) ? 700 : 400};line-height:1.2">${x}</span></div>`).join('')}</div>`)
      + bagian('Jarak', `<div class="susunKatalog">${[1, 2, 3, 4, 5, 6, 7, 8].map((i) => `<div class="barisHuruf"><code>--j${i}</code><i data-gaya="display:block;height:12px;width:var(--j${i});background:var(--hijau)"></i></div>`).join('')}</div>`);
  }],
  tombol: ['Tombol', 'peran', 'Tombol', 'Satu tombol utama per kelompok. Merah hanya untuk menolak, membatalkan, atau mencabut.', () => bagian('Jenis', `<div class="alat2"><button type="button">Utama</button><button type="button" class="kedua">Kedua</button><button type="button" class="bahaya">Bahaya</button><button type="button" class="tautan">Tautan</button><a class="tombol" href="#tombol">Tautan berbentuk tombol</a><button type="button" disabled>Terkunci</button></div>`, '<button type="button" class="kedua">')
    + bagian('Saat bekerja', '<p class="kecil redup">Tombol terkunci sampai kerjanya selesai. Kegagalan tampil di dekatnya.</p><div class="alat2"><button type="button" id="berhasil">Kerjakan</button><button type="button" class="kedua" id="gagal">Kerjakan, lalu gagal</button></div><p class="salah" id="galat" role="alert"></p>', 'kerjakan(tombol, wadahGalat, async () => { … })'), () => {
    $('#berhasil').onclick = () => kerjakan($('#berhasil'), $('#galat'), async () => { await jeda(900); kabari('Selesai dikerjakan'); });
    $('#gagal').onclick = () => kerjakan($('#gagal'), $('#galat'), async () => { await jeda(500); throw new Error('Server menolak: stok hewan tidak cukup.'); });
  }],
  formulir: ['Formulir', 'daftar', 'Formulir', 'Kesalahan tampil di kolomnya, lalu fokus pindah ke kolom salah yang pertama.', () => bagian('Isian', `<form id="contohForm" class="susunKatalog" novalidate><div class="dua">${isian('namaK', 'Nama petugas', 'maxlength="80"')}${isianPilih('peranK', 'Peran', [['', 'Pilih peran'], ['a', 'Petugas gudang'], ['b', 'Petugas pengiriman']])}${isian('bobotK', 'Bobot (kg)', 'inputmode="decimal"', { ket: 'Paling sedikit 25 kg.' })}${isian('tglK', 'Jadwal', 'type="date" min="2027-05-01"')}</div>
      ${isianArea('catK', 'Catatan', 'rows="3"', { wajib: false, ket: 'Boleh dikosongkan.' })}<label class="setuju"><input type="checkbox" id="setujuK" required><span>Data sudah diperiksa</span></label><p class="salah" role="alert"></p><div><button>Simpan</button></div></form>`, "isian('bobot', 'Bobot (kg)', 'inputmode=\"decimal\"', { ket: '…' })")
    + bagian('Pilihan berdampingan', '<fieldset class="peran" aria-label="Sumber data"><label><input type="radio" name="sumberK" checked>Data nyata</label><label><input type="radio" name="sumberK">Data contoh</label></fieldset>', '<fieldset class="peran">'), () => {
    const f = $('#contohForm');
    f.onsubmit = (e) => { e.preventDefault(); if (periksaForm(f)) kerjakan($('button', f), $('.salah', f), async () => { await jeda(300); if (Number($('#bobotK').value.replace(',', '.')) < 25) throw galatKolom('bobotK', 'Bobot di bawah 25 kg.'); kabari('Tersimpan'); }); };
  }],
  tabel: ['Tabel', 'audit', 'Tabel dan saringan', 'Di ponsel setiap baris menjadi kartu, dan lebih dari lima tab menjadi menu pilihan.', () => {
    const baris = [['ET-900101', 'Domba, 14 bulan', '26,5 kg', status('DITERIMA', 'Diterima RPH')], ['ET-900102', 'Domba, 13 bulan', '25,8 kg', status('LAYAK', 'Layak sembelih')], ['ET-900103', 'Kambing, 15 bulan', '27,1 kg', status('DITOLAK_RPH', 'Ditolak di RPH')]];
    return ringkas([[n(1240), 'Hewan terdata', '1.180 ber-SKSH'], [n(86), 'Menuju RPH'], [n(3), 'Bukti ditahan', 'Perlu dilengkapi', '', true]])
      + `<div id="tabK">${tab([['Semua', 1240], ['Menunggu SKSH', 60], ['Siap dialokasikan', 94], ['Menuju RPH', 86], ['Diterima RPH', 40], ['Disembelih', 960]], 0)}</div>`
      + bagian('Tabel kerja', `${bilahMassal('<button type="button" id="terbitK">Terbitkan SKSH</button>')}${tabel([null, 'Eartag', 'Ternak', '#Bobot', 'Status', ''], baris.map((b, i) => [kotakPilih('ekorK', b[0]), `<b class="angka">${b[0]}</b>`, ...b.slice(1), i ? '' : '<button type="button">Terima dan timbang</button>']), '')}<div class="hal">${navHal(2, 5, 1240, 250)}</div>`, "tabel([null, 'Eartag', '#Bobot', 'Status', ''], baris, 'Belum ada hewan.')")
      + bagian('Urutan kolom', '<div id="urutK"></div>', "tabel(kolom, baris, teksKosong, { kunci: { 'Kab/kota': 'kab' }, urut: '-kab' }), lalu pasangUrut(el, fn)")
      + bagian('Kosong', tabel(['Eartag'], [], 'Belum ada hewan. Hewan muncul di sini setelah dicatat koordinator wilayah.'));
  }, () => {
    const dipilih = pasangMassal($('#isi'), 'ekorK', { satuan: 'hewan', ajakan: 'Pilih hewan yang sudah diperiksa' });
    $('#terbitK').onclick = () => kabari(`${dipilih().length} hewan dipilih`);
    pasangTab($('#tabK'), (i) => { $('#tabK').querySelectorAll('[data-tab]').forEach((b, k) => b.setAttribute('aria-pressed', k === i)); kabari(`Tab ${i + 1}`); });
    pasangHal($('#isi'), (v) => kabari(`Halaman ${v}`));
    const daerah = [['Kab. Kediri', 31], ['Kab. Malang', 42], ['Kota Surabaya', 12]], gambarUrut = (urut) => {
      const k = /jumlah/.test(urut) ? 1 : 0, arah = urut[0] === '-' ? -1 : 1;
      $('#urutK').innerHTML = tabel(['Kab/kota', '#Jemaah'], [...daerah].sort((a, b) => arah * (k ? a[1] - b[1] : a[0].localeCompare(b[0]))), '', { kunci: { 'Kab/kota': 'kab', Jemaah: 'jumlah' }, urut });
      pasangUrut($('#urutK'), gambarUrut);
    };
    gambarUrut('kab');
  }],
  status: ['Status', 'sembelih', 'Status dan perjalanan', 'Lima nada dengan arti yang sama di semua modul. Kode status baru didaftarkan di NADA.', () => bagian('Nada', `<div class="alat2">${TON.map(([k, x]) => label(k, x)).join('')}</div>`, "status('LUNAS', 'Lunas')   label('wa', 'Data contoh')")
    + bagian('Perjalanan', tahapan([['Terdaftar', '2026-12-01T02:00:00Z'], ['Pembayaran lunas', '2026-12-02T04:30:00Z', 'Rp3.500.000'], ['Hewan dialokasikan', null]]), 'tahapan([[nama, waktu, keterangan]])')
    + bagian('Langkah', `<ol class="urutan"><li class="sudah">1. Cari jemaah</li><li aria-current="step">2. Verifikasi</li><li>3. Pilih LAZ</li></ol>`) + bagian('Catatan', '<p class="catatan">Nomor VA ini contoh. Jangan mentransfer uang ke sana.</p>') + bagian('Memuat dan gagal', `<div id="muatK">${memuat}</div><button type="button" class="kedua" id="gagalK">Tampilkan kegagalan</button>`, 'tampilGagal(wadah, galat, ulang)'), () => {
    $('#gagalK').onclick = () => tampilGagal($('#muatK'), new Error('Tidak bisa menghubungi server. Periksa koneksi internet, lalu coba lagi.'), () => {});
  }],
  interaksi: ['Interaksi', 'lainnya', 'Dialog dan kabar', 'Semua dialog punya judul, tombol tutup, dan tindakan di bawah.', () => bagian('Dialog formulir', '<p class="kecil redup">Coba isi, lalu tekan Escape: isian tidak hilang tanpa ditanya.</p><button type="button" id="bukaTanya">Tolak hewan</button>', "tanya({ judul, isi: isian('alasan', 'Alasan'), tombol, bahaya: true, kirim })")
    + bagian('Konfirmasi', '<p class="kecil redup">Untuk tindakan yang sulit dibatalkan. Sebut objek, jumlah, dan akibatnya.</p><button type="button" id="bukaYakin">Setujui alokasi</button>', 'await konfirmasi({ judul, isi, tombol, kirim })')
    + bagian('Rincian', '<p class="kecil redup">Panel samping untuk melihat satu baris tabel. Dialog di tengah untuk mengisi atau memutuskan.</p><div class="alat2"><button type="button" class="kedua" id="bukaRinci">Buka rincian</button><button type="button" class="kedua" id="bukaSamping">Buka panel samping</button></div>', 'rincianSamping(html, { kembali })   bukaDialog(html, { kembali, lebar })')
    + bagian('Istilah', `<p>Hewan berangkat setelah punya ${istilah('SKSH')}.</p>`, "istilah('SKSH')") + bagian('Kabar', '<div class="alat2"><button type="button" class="kedua" id="kabarOk">Berhasil</button><button type="button" class="kedua" id="kabarEr">Gagal</button></div>', "kabari('Tersimpan')   kabari(pesan, 'er')"), () => {
    $('#bukaTanya').onclick = () => tanya({ judul: 'Tolak ET-900101', isi: `<p>Nomor DAM-nya kembali menunggu hewan pengganti.</p>${isian('alasanK', 'Alasan penolakan')}`, tombol: 'Tolak hewan', bahaya: true, kirim: async (D) => { await jeda(300); if ($('#alasanK').value.trim().length < 5) throw Object.assign(new Error('Tulis alasan penolakan, minimal 5 huruf.'), { status: 422 }); D.close(); kabari('ET-900101 ditolak'); } });
    $('#bukaYakin').onclick = async () => { const ya = await konfirmasi({ judul: 'Setujui BATCH-01?', isi: '<p>24 hewan ditautkan ke 24 nomor DAM milik BAZNAS. Setelah disetujui, hewannya berangkat ke RPH.</p>', tombol: 'Setujui alokasi', kirim: () => jeda(300) }); kabari(ya ? 'Alokasi disetujui' : 'Dibatalkan'); };
    const rinci = () => { const D = bukaDialog(`<div class="susun">${judulDialog('BATCH-01', label('ok', 'Disetujui'))}<p>Berisi 24 hewan.</p><button type="button" class="tautan" data-ekor="ET-900101">ET-900101</button><div class="tindakan"><button type="button" class="kedua" id="tutup">Tutup</button></div></div>`);
      tiap(D, 'ekor', (v) => bukaDialog(`<div class="susun">${judulDialog(v, status('LAYAK', 'Layak sembelih'))}<dl><dt>Asal</dt><dd>Peternakan Contoh</dd><dt>Bobot</dt><dd>26,5 kg</dd></dl><div class="tindakan"><button type="button" class="kedua" id="tutup">Tutup</button></div></div>`, { kembali: rinci })); };
    $('#bukaSamping').onclick = () => rincianSamping(`<div class="susun">${judulDialog('ET-900102', status('LAYAK', 'Layak sembelih'))}<dl><dt>Asal</dt><dd>Peternakan Contoh</dd><dt>Bobot</dt><dd>25,8 kg</dd></dl><div class="tindakan"><button type="button" class="kedua" id="tutup">Tutup</button></div></div>`);
    $('#bukaRinci').onclick = rinci; $('#kabarOk').onclick = () => kabari('Transfer disetujui'); $('#kabarEr').onclick = () => kabari('Tidak bisa menghubungi server.', 'er');
  }],
  grafik: ['Grafik', 'rekon', 'Panel dasbor', 'Panel siap pakai untuk dasbor. Isinya data karangan.', () => {
    const p = (judul, jenis, x) => `<section class="w s3"><h2>${judul}</h2><div class="wi">${W[jenis](x)}</div></section>`;
    return `<div class="dsb"><div class="gr">${p('bars', 'bars', { rows: [['Kab. Malang', 42, 50], ['Kab. Kediri', 31, 50], ['Kota Surabaya', 12, 50]] })}${p('cols', 'cols', { v: [4, 9, 12, 7, 3], x: ['05', '06', '07', '08', '09'] })}${p('flow', 'flow', { cur: 2, steps: [['Terdaftar', 120, 100], ['Lunas', 96, 80], ['Dana ke LAZ', 60, 50], ['Disembelih', 0, 0]] })}${p('donut', 'donut', { center: '120', cl: 'ekor', off: 3, parts: [['Layak', 96], ['Ditolak', 8], ['Menunggu', 16]] })}
      ${p('alerts', 'alerts', { items: [['er', 'Bukti ditahan', '2 tanpa GPS'], ['wa', 'Mendekati batas SLA', '3 pekerjaan'], ['ok', 'Rantai audit utuh', 'Baru diperiksa']] })}${p('table', 'table', { cols: ['Batch', 'Hewan', 'Status'], rows: [['BATCH-01', 24, 'ok:Disetujui'], ['BATCH-02', 12, 'wa:Menunggu']] })}
      <section class="w s6"><h2>phases</h2><div class="wi">${W.phases({ day: 24, txt: 'contoh periode' })}</div></section></div></div>`;
  }],
};
function buka() {
  const k = LEMBAR[location.hash.slice(1)] ? location.hash.slice(1) : 'token', [nama, , judul, ket, gambar, pasang] = LEMBAR[k], ke = (x) => ({ k: x, nama: LEMBAR[x][0], href: '#' + x });
  tampilRangka({ aktif: k, pintas: ['token', 'formulir', 'tabel', 'status'], menu: [['Fondasi', ['token', 'tombol'].map(ke)], ['Komponen', ['formulir', 'tabel', 'status', 'interaksi', 'grafik'].map(ke)]] });
  document.title = `${nama} · Katalog komponen SiDAM`;
  isi(kepala({ judul, ket }) + gambar());
  pakaiGaya($('#isi')); pasang?.(); scrollTo(0, 0);
}
for (const k of Object.keys(LEMBAR)) GAMBAR[k] = GAMBAR[LEMBAR[k][1]];
kartuSiapa({ nama: 'Katalog komponen', ket: ['Hanya di luar produksi'], aksi: '<a href="/app">Buka aplikasi</a>' });
addEventListener('hashchange', buka);
buka();
