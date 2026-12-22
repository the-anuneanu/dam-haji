'use strict';
const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const n = (v) => Number(v).toLocaleString('id-ID');
const rp = (v) => 'Rp' + n(v);
const tgl = (v) => v.split('-').reverse().join('/');
const tglPanjang = (v) => new Date(v + 'T00:00:00Z').toLocaleDateString('id-ID', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
const waktu = (v) => new Date(v).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' WIB';
const daerah = (v) => v.toLowerCase().replace(/(^|[\s-])\S/g, (c) => c.toUpperCase());
const STATUS = { MENUNGGU_PEMBAYARAN: 'Menunggu pembayaran', LUNAS: 'Lunas', DANA_DITERUSKAN: 'Dana diteruskan', HEWAN_DIALOKASIKAN: 'Hewan dialokasikan', DISEMBELIH: 'Disembelih', DAGING_DISALURKAN: 'Daging disalurkan', DIBATALKAN: 'Dibatalkan' };
const TRF = { DISIAPKAN: 'Menunggu persetujuan', DITOLAK: 'Ditolak', DITRANSFER: 'Ditransfer', DITERIMA: 'Diterima LAZ', DISAHKAN: 'Disahkan LAZ' };
const AKUN = { DIUSULKAN: 'Menunggu persetujuan', AKTIF: 'Aktif', DITOLAK: 'Ditolak', DICABUT: 'Dicabut' };
const AKSI = { DAM_TERDAFTAR: 'Nomor DAM terbit', DAM_DIBATALKAN: 'Pendaftaran dibatalkan', IMPOR_DAFTAR: 'Daftar jemaah diimpor', MASUK: 'Pengguna masuk', PENGGUNA_DIBUAT: 'Akun dibuat', SANDI_DIGANTI: 'Kata sandi diganti', SANDI_DIATUR_ULANG: 'Kata sandi diatur ulang',
  PEMBAYARAN_LUNAS: 'Pembayaran lunas', TRANSFER_DISIAPKAN: 'Transfer disiapkan', TRANSFER_DISETUJUI: 'Transfer disetujui', TRANSFER_DITOLAK: 'Transfer ditolak', DANA_DITERUSKAN: 'Dana diteruskan ke LAZ',
  DANA_DITERIMA: 'Dana diterima LAZ', PENERIMAAN_DISAHKAN: 'Penerimaan disahkan', REKONSILIASI: 'Rekonsiliasi dijalankan', SELISIH_DIJELASKAN: 'Selisih dijelaskan', SELISIH_DISETUJUI: 'Penjelasan selisih disetujui',
  AKUN_DIUSULKAN: 'Akun diusulkan', AKUN_DISETUJUI: 'Akun disetujui', AKUN_DITOLAK: 'Usulan akun ditolak', AKUN_DICABUT: 'Akun dicabut', AKUN_DEMO_DISIAPKAN: 'Akun demo disiapkan', SLA_DIUBAH: 'Target SLA diubah',
  HEWAN_DICATAT: 'Hewan dicatat', SKSH_TERBIT: 'SKSH terbit', SKSH_DITOLAK: 'SKSH ditolak', ALOKASI_DIAJUKAN: 'Alokasi diajukan', ALOKASI_DISETUJUI: 'Alokasi disetujui', ALOKASI_DITOLAK: 'Alokasi ditolak', HEWAN_DIALOKASIKAN: 'Eartag ditautkan ke nomor DAM',
  HEWAN_DITERIMA: 'Hewan diterima di RPH', HEWAN_LAYAK: 'Hewan layak sembelih', HEWAN_DITOLAK_RPH: 'Hewan ditolak di RPH', PENYEMBELIHAN_DICATAT: 'Penyembelihan dicatat', BUKTI_DILENGKAPI: 'Bukti dilengkapi', BUKTI_DISAHKAN: 'Bukti disahkan', BUKTI_DIKEMBALIKAN: 'Bukti dikembalikan', KARKAS_DICATAT: 'Karkas ditimbang', AKSES: 'Akses', ...AKSI_TAMBAHAN };
// Nada warna status, sama di semua halaman: ok selesai, in berjalan, wa menunggu tindakan, er bermasalah, nt belum.
const NADA = { MENUNGGU_PEMBAYARAN: 'wa', LUNAS: 'in', DANA_DITERUSKAN: 'in', HEWAN_DIALOKASIKAN: 'in', DISEMBELIH: 'ok', DAGING_DISALURKAN: 'ok', DIBATALKAN: 'er', DISIAPKAN: 'wa', DITOLAK: 'er', DITRANSFER: 'in', DITERIMA: 'in', DISAHKAN: 'ok',
  DIUSULKAN: 'wa', AKTIF: 'ok', DICABUT: 'er', TERDAFTAR: 'wa', TIDAK_SEHAT: 'er', SEHAT: 'in', DIAJUKAN: 'wa', DIALOKASIKAN: 'in', LAYAK: 'in', DITOLAK_RPH: 'er', DISETUJUI: 'ok', DITAHAN: 'er', DIKEMBALIKAN: 'er', MENUNGGU: 'wa', SAH: 'ok',
  DIKEMAS: 'in', DI_GUDANG: 'in', DIMUAT: 'wa', DIKIRIM: 'in', KEMBALI: 'wa', SELISIH: 'er', SELISIH_DISETUJUI: 'nt', SELESAI: 'ok', TERBIT: 'ok' };
const boleh = (h) => S.hak.includes(h);

let S = null; // hasil /saya
let lembaga = null; // penyaring LAZ di dasbor dan jejak audit
let pewaktu = null, giliran = 0;

async function api(jalur, body) {
  let r;
  try {
    r = await fetch('/api/app' + jalur, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch { throw new Error('Tidak bisa menghubungi server. Periksa koneksi internet, lalu coba lagi.'); }
  const d = await r.json().catch(() => ({ galat: 'Jawaban server tidak terbaca. Coba lagi.' }));
  if (!r.ok) { const e = new Error(d.galat); e.status = r.status; if (r.status === 401 && S && jalur !== '/masuk') { S = null; tampilMasuk(); } throw e; }
  return d;
}
function kabari(t) { $('#kabar').textContent = t; clearTimeout(kabari.t); kabari.t = setTimeout(() => { $('#kabar').textContent = ''; }, 4000); }
const isi = (h) => { $('#isi').innerHTML = h; };
// Menjalankan kerja sambil mengunci tombol; galat tampil di elemen .salah terdekat.
async function kerjakan(tombol, wadah, fn) {
  tombol.disabled = true; wadah.textContent = '';
  try { await fn(); } catch (e) { wadah.textContent = e.message; } finally { tombol.disabled = false; }
}

const memuat = '<div class="muat" aria-busy="true"><span>Memuat…</span><i></i><i></i></div>';
// Muatan pertama yang gagal diganti pesan dan tombol coba lagi, supaya halaman tidak berhenti di kerangka kosong.
function tampilGagal(wadah, e, ulang) {
  if (!wadah.querySelector('.muat, .gagal')) { $('#galat').textContent = e.message; return; }
  $('#galat').textContent = '';
  wadah.innerHTML = `<section class="panel gagal" role="alert"><h2>Data belum bisa dimuat</h2><p>${esc(e.message)}</p><button type="button" class="kedua">Coba lagi</button></section>`;
  $('button', wadah).onclick = () => { wadah.innerHTML = memuat; ulang(); };
}
const status = (kode, nama, nada = NADA[kode] ?? '') => `<span class="status ${esc(kode)} ${nada}">${esc(nama)}</span>`;
const jam = (v) => { const [a, b] = waktu(v).split(', '); return `<span class="jam">${a}</span><small class="jam">${b}</small>`; };
// Kolom berawalan # berisi angka (rata kanan), kolom '' berisi tombol, kolom null berisi kotak centang. Di ponsel setiap baris menjadi kartu.
function tabel(kolom, baris, kosong) {
  if (!baris.length) return `<p class="kosong">${kosong}</p>`;
  const pakai = kolom.map((k, i) => baris.some((b) => b[i] !== '' && b[i] !== undefined)), utama = kolom.findIndex((k) => k);
  const kelas = kolom.map((k, i) => (k === null ? 'cek' : k === '' ? 'ak' : `${k[0] === '#' ? 'no' : ''}${i === utama ? ' utama' : ''}`)), nama = kolom.map((k) => (k ?? '').replace(/^#/, ''));
  const sel = (b, buat) => b.map((x, i) => (pakai[i] ? buat(x, i) : '')).join('');
  return `<div class="gulir kartu"><table><thead><tr>${sel(kolom, (k, i) => `<th class="${kelas[i]}">${nama[i] || `<span hidden>${k === null ? 'Pilih' : 'Tindakan'}</span>`}</th>`)}</tr></thead><tbody>${baris.map((b) => `<tr>${sel(b, (x, i) => `<td class="${kelas[i]}${x === '' ? ' kosongkan' : ''}" data-l="${esc(nama[i])}"><div>${x}</div></td>`)}</tr>`).join('')}</tbody></table></div>`;
}
// Baris angka ringkas di atas halaman. isi: [nilai, nama, keterangan, kelas, perlu perhatian].
const ringkas = (b) => `<div class="kp">${b.map(([nilai, nama, ket = '', kelas = '', awas]) => `<div class="k ${kelas}"><b class="${awas ? 'merah' : ''}">${nilai}</b><span>${nama}</span><small class="${awas ? 'wr' : ''}">${ket}</small></div>`).join('')}</div>`;
const navHal = (hal, akhir) => (akhir > 1 ? `<button type="button" class="kedua" data-ke="${hal - 1}" ${hal === 1 ? 'disabled' : ''}>Sebelumnya</button><span>Halaman ${n(hal)} dari ${n(akhir)}</span><button type="button" class="kedua" data-ke="${hal + 1}" ${hal === akhir ? 'disabled' : ''}>Berikutnya</button>` : '');
const tab = (daftar, aktif) => `<div class="tab" role="group" aria-label="Saring status">${daftar.map(([nama, jumlah], i) => `<button type="button" data-tab="${i}" aria-pressed="${i === aktif}">${nama} <b class="angka">${n(jumlah)}</b></button>`).join('')}</div>`;
// Semua dialog lewat sini: judul di atas, tombol tutup di pojok, tindakan di bawah.
function bukaDialog(h) {
  const D = $('#dialog');
  D.innerHTML = h + '<button type="button" class="silang" aria-label="Tutup dialog">×</button>';
  D.querySelectorAll('.silang, #tutup').forEach((b) => { b.onclick = () => D.close(); });
  if (!D.open) D.showModal();
  D.scrollTop = 0;
  return D;
}
const judulDialog = (judul, kanan = '') => `<div class="judul"><h2 class="angka">${judul}</h2>${kanan}</div>`;

/* ---------- masuk ---------- */
// Halaman depan: pengunjung memilih dulu siapa dirinya. Jemaah dan amil langsung lanjut, petugas mengisi kata sandi.
const TUGAS = { pelaksana_program: 'Memantau pelaksanaan dan mencatat mustahik', keuangan_laz: 'Mengonfirmasi dana yang diterima', pimpinan_laz: 'Mengesahkan dana dan menyetujui akun', admin_lembaga: 'Mengusulkan akun petugas',
  petugas_bank: 'Menyiapkan transfer ke LAZ', pejabat_otorisasi_bank: 'Menyetujui transfer dan akun', petugas_rekonsiliasi: 'Mencocokkan dana dan menjelaskan selisih', pengawas_kementerian: 'Memantau dana, hewan, dan distribusi', pejabat_penetapan: 'Memantau pelaksanaan dan menyetujui akun',
  koordinator_wilayah: 'Mencatat hewan dan eartag', perencana_operator: 'Mengajukan alokasi hewan', pimpinan_operator: 'Menyetujui alokasi hewan dan akun', dokter_hewan: 'Memeriksa ternak dan menerbitkan SKSH', petugas_rph: 'Menerima hewan, menimbang, dan mengemas', juleha: 'Menyembelih dan merekam bukti',
  pengawas_mutu_rph: 'Mengesahkan bukti penyembelihan', petugas_gudang: 'Menerima paket dan menyusun surat jalan', petugas_pengiriman: 'Mengantar paket ke mustahik', auditor: 'Memeriksa data dan jejak audit', admin_platform: 'Mengatur SLA dan melihat akun' };
const LEMBAGA = [['LAZ', ['LAZ']], ['Bank', ['BANK']], ['Kementerian dan auditor', ['KEMENTERIAN', 'AUDITOR']], ['Operator, peternak, dan dokter hewan', ['OPERATOR', 'PETERNAK', 'DOKTER_HEWAN']], ['RPH', ['RPH']], ['Logistik', ['LOGISTIK']]];
const TANPA_AKUN = { jemaah: ['Jemaah', 'Mendaftar, membayar, dan memantau DAM sendiri'], amil: ['Amil', 'Mendaftarkan jemaah dan melihat pendaftar'] };
let tujuan = ''; // halaman yang diminta sebelum masuk, misalnya dari QR di label paket
const depan = (h) => { document.body.classList.add('depan'); isi(`<div class="merek"><span class="logo" aria-hidden="true">✓</span>SiDAM Haji ${$('#kaki').innerHTML}</div>${h}`); };
function tampilMasuk(pilihan) {
  clearInterval(pewaktu);
  if (!S) { $('#menu').innerHTML = ''; $('#siapa').innerHTML = ''; }
  const a = S?.pengguna.id === null ? S.akun_demo.find((x) => x.username === pilihan) : null;
  if (S && !a && pilihan !== 'akun') return pilihPengguna();
  depan(`<form class="masuk langkah"><h1>Masuk ${a ? `sebagai ${esc(a.peran)}` : 'petugas'}</h1>${a ? `<p class="kecil redup">${esc(a.lembaga)} · akun demo</p>` : ''}
    <div><label for="un">Nama pengguna</label><input id="un" autocomplete="username" autocapitalize="none" required ${a ? `readonly value="${esc(a.username)}"` : ''}></div>
    <div class="sandi"><label for="ks">Kata sandi</label><input id="ks" type="password" autocomplete="current-password" required><button type="button" class="tautan" id="lihatSandi" aria-pressed="false">Tampilkan</button></div>
    <p class="salah" role="alert"></p><button>Masuk</button>${S ? '<p class="kecil"><a href="#masuk">Kembali ke pilihan pengguna</a></p>' : ''}</form>`);
  $('#lihatSandi').onclick = (e) => { const lihat = $('#ks').type === 'password'; $('#ks').type = lihat ? 'text' : 'password'; e.target.textContent = lihat ? 'Sembunyikan' : 'Tampilkan'; e.target.setAttribute('aria-pressed', lihat); };
  $(a ? '#ks' : '#un').focus();
  $('form').onsubmit = (e) => { e.preventDefault(); kerjakan($('form button:not([type])'), $('.salah'), async () => { await api('/masuk', { username: $('#un').value, sandi: $('#ks').value }); history.replaceState(null, '', location.pathname + tujuan); tujuan = ''; await mulai(); }); };
}
function pilihPengguna() {
  const u = S.pengguna, ganti = u.id !== null, sisa = S.akun_demo.filter((a) => !LEMBAGA.some(([, j]) => j.includes(a.jenis)));
  const kartu = (nilai, nama, ket, kini) => `<button type="button" class="pilih" data-pilih="${esc(nilai)}" ${kini ? 'aria-current="true"' : ''}><b>${esc(nama)}</b><span>${kini ? 'Sedang dipakai' : esc(ket)}</span></button>`;
  const kelompok = (nama, isiK) => `<section><h2>${nama}</h2><div class="pilihan">${isiK}</div></section>`;
  depan(`<div class="kepala"><div><h1>Masuk sebagai siapa?</h1><p class="redup">${ganti ? 'Pilih pengguna lain. Selama sesi demo ini masih berjalan, kata sandi tidak diminta lagi.' : 'Jemaah dan amil langsung lanjut tanpa akun. Petugas memilih perannya, lalu mengisi kata sandi.'}</p></div>${ganti ? `<a class="tombol" href="#">Kembali sebagai ${esc(u.peran_nama)}</a>` : ''}</div><p class="salah" id="galat" role="alert"></p>
    <div class="pengguna">${kelompok('Tanpa akun', Object.entries(TANPA_AKUN).map(([k, [nama, ket]]) => kartu(k, nama, ket)).join(''))}
    ${[...LEMBAGA.map(([nama, j]) => [nama, S.akun_demo.filter((a) => j.includes(a.jenis))]), ['Pengelola sistem', sisa]].filter(([, b]) => b.length).map(([nama, b]) => kelompok(nama, b.map((a) => kartu(a.username, a.peran, TUGAS[a.kode] ?? a.lembaga, a.username === u.username)).join(''))).join('')}</div>
    ${S.akun_demo.length ? '' : '<p class="catatan">Akun demo petugas belum disiapkan di server ini. Jalankan npm run akun-demo di server.</p>'}<p class="kecil">Punya akun petugas sendiri? <a href="#masuk=akun">Masuk dengan nama pengguna</a></p>`);
  document.querySelectorAll('[data-pilih]').forEach((b) => { b.onclick = () => {
    const x = b.dataset.pilih;
    if (!ganti) { location.hash = TANPA_AKUN[x] ? `daftar=${x}` : `masuk=${x}`; return; }
    if (x === u.username) { location.hash = ''; return; }
    kerjakan(b, $('#galat'), async () => {
      if (TANPA_AKUN[x]) await api('/keluar', {}); else await api('/demo/ganti', { username: x });
      history.replaceState(null, '', location.pathname + (TANPA_AKUN[x] ? `#daftar=${x}` : '')); await mulai();
    });
  }; });
}

/* ---------- rangka ---------- */
// Menu mengikuti hak peran. Ini hanya kenyamanan: pembatas yang sebenarnya ada di server.
const HALAMAN = {
  daftar: ['Daftar DAM', () => halDaftar(), 'dam.daftar'], dasbor: ['Dasbor', () => halDasbor(), 'dam.lihat', 'hewan.lihat', 'distribusi.lihat'], jemaah: ['Data jemaah', () => halJemaah(), 'dam.lihat'], dana: ['Dana ke LAZ', () => halDana(), 'dana.lihat'],
  rekon: ['Rekonsiliasi', () => halRekon(), 'rekon.lihat'], hewan: ['Hewan', () => halHewan(), 'hewan.lihat'], alokasi: ['Alokasi hewan', () => halAlokasi(), 'hewan.lihat'], sembelih: ['Penyembelihan', () => halSembelih(), 'hewan.lihat'],
  paket: ['Paket daging', (x) => halPaket(x), 'distribusi.lihat'], kirim: ['Pengiriman', () => halKirim(), 'gudang.masuk', 'paket.serah', 'mustahik.catat'], mustahik: ['Mustahik', () => halMustahik(), 'mustahik.catat'], sla: ['SLA', () => halSla(), 'sla.lihat'], akun: ['Akun petugas', () => halAkun(), 'akun.lihat'],
  peran: ['Peran dan hak', () => halPeran(), 'peran.lihat'], audit: ['Jejak audit', () => halAudit(), 'audit.lihat'], 'contoh-jemaah': ['Contoh layar jemaah', () => halContohJemaah()], masuk: ['Masuk', (x) => tampilMasuk(x)],
};
// Pengelompokan menu; halaman yang tidak disebut di sini masuk ke Lainnya.
const KELOMPOK = { '': ['daftar', 'dasbor', 'jemaah'], Dana: ['dana', 'rekon'], Pelaksanaan: ['hewan', 'alokasi', 'sembelih'], Distribusi: ['paket', 'kirim', 'mustahik'], Pengawasan: ['sla', 'audit'], Pengaturan: ['akun', 'peran'], Lainnya: [] };
const terbuka = (h) => (h === 'masuk' ? S.pengguna.id === null || S.pengguna.demo : h === 'contoh-jemaah' ? S.pengguna.id === null : HALAMAN[h].slice(2).some(boleh));
// Tanpa akun, menu mengikuti pilihan jemaah atau amil di halaman depan.
const MENU_TANPA_AKUN = { jemaah: ['daftar', 'contoh-jemaah'], amil: ['daftar', 'dasbor', 'jemaah', 'audit'] };
// Navigasi bawah di ponsel: paling banyak empat halaman, dipilih menurut urutan ini. Sisanya ada di lembar Lainnya.
const PINTAS = ['daftar', 'dasbor', 'kirim', 'mustahik', 'dana', 'jemaah', 'hewan', 'sembelih', 'paket', 'rekon', 'alokasi', 'akun', 'sla', 'audit', 'peran', 'contoh-jemaah'];
const NAMA_PENDEK = { daftar: 'Daftar', jemaah: 'Jemaah', dana: 'Dana', rekon: 'Rekon', alokasi: 'Alokasi', sembelih: 'Sembelih', paket: 'Paket', kirim: 'Kirim', akun: 'Akun', peran: 'Peran', audit: 'Audit', 'contoh-jemaah': 'Contoh' };
const GAMBAR = {
  daftar: 'M9 4H6a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-3M9 3h6v4H9zM12 11v6M9 14h6', dasbor: 'M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z',
  jemaah: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.5 2.9-6 6.5-6s6.5 2.5 6.5 6M16 4.5a3.5 3.5 0 0 1 0 6.2M18 14.5c2.2.8 3.5 2.9 3.5 5.5', dana: 'M4 7h15a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM4 7l12-3v3M16 13.5h.01',
  rekon: 'M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4', hewan: 'M4 4h8l8 8-8 8-8-8zM8.5 8.5h.01', alokasi: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7L12 7M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7L12 17',
  sembelih: 'M12 3l8 3v6c0 4.5-3.3 7.7-8 9-4.7-1.3-8-4.5-8-9V6zM8.5 12l2.5 2.5 4.5-5', paket: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8', kirim: 'M2 6h12v11H2zM14 10h4l4 4v3h-8M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  mustahik: 'M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', sla: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2', akun: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.5-7 8-7s8 3 8 7',
  peran: 'M8 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h9v4M17 12v3', audit: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01', 'contoh-jemaah': 'M7 3h10v18H7zM11 18h2', lainnya: 'M4 7h16M4 12h16M4 17h16',
};
const tombolBawah = (k, nama) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${GAMBAR[k]}"/></svg><span>${nama}</span>`;
function bukaMenu(v) {
  const tadi = $('#sisi').classList.contains('buka');
  $('#sisi').classList.toggle('buka', v); $('#bukaMenu').setAttribute('aria-expanded', v); $('#isi').inert = v;
  if (v) { $('#laci').scrollTop = 0; $('#laci').focus(); } else if (tadi && $('#laci').contains(document.activeElement)) $('#bukaMenu').focus();
}
function tampilBawah(halaman, h, tautan) {
  const utama = PINTAS.filter((k) => halaman.includes(k)).slice(0, 4);
  $('#pintas').innerHTML = halaman.filter((k) => utama.includes(k)).map((k) => `<a href="${tautan(k)}" ${k === h ? 'aria-current="page"' : ''}>${tombolBawah(k, NAMA_PENDEK[k] ?? HALAMAN[k][0])}</a>`).join('');
  $('#bukaMenu').classList.toggle('kini', !utama.includes(h));
  document.querySelectorAll('#menu a').forEach((a) => a.classList.toggle('dipintas', utama.includes(a.dataset.hal)));
  $('#bawah').hidden = false;
}
function rute() {
  if (!S) return;
  clearInterval(pewaktu); giliran++;
  const ada = Object.keys(HALAMAN).filter(terbuka);
  const [tuju, isian] = location.hash.slice(1).split('='); // #paket=NOMOR dari QR di label paket
  const tanpaAkun = S.pengguna.id === null, h = ada.includes(tuju) ? tuju : tanpaAkun ? 'masuk' : ada[0];
  if (tanpaAkun && h !== tuju && HALAMAN[tuju]) tujuan = location.hash;
  if (tanpaAkun && h !== 'masuk') { tujuan = ''; kanal = TANPA_AKUN[isian] ? isian : MENU_TANPA_AKUN[kanal].includes(h) ? kanal : Object.keys(MENU_TANPA_AKUN).find((k) => MENU_TANPA_AKUN[k].includes(h)); }
  document.body.classList.remove('depan'); tampilSiapa();
  const kelompok = (k) => Object.keys(KELOMPOK).find((g) => KELOMPOK[g].includes(k)) ?? 'Lainnya';
  const halaman = ada.filter((k) => k !== 'masuk' && (!tanpaAkun || MENU_TANPA_AKUN[kanal].includes(k))), tautan = (k) => `#${k}${tanpaAkun && k === 'daftar' ? `=${kanal}` : ''}`;
  $('#menu').innerHTML = Object.keys(KELOMPOK).map((g) => [g, halaman.filter((k) => kelompok(k) === g)]).filter(([, isiG]) => isiG.length).map(([g, isiG]) => `<section>${g && `<h2>${g}</h2>`}${isiG.map((k) => `<a href="${tautan(k)}" data-hal="${k}" ${k === h ? 'aria-current="page"' : ''}>${HALAMAN[k][0]}</a>`).join('')}</section>`).join('');
  tampilBawah(halaman, h, tautan);
  bukaMenu(false); if ($('#dialog').open) $('#dialog').close();
  document.title = HALAMAN[h][0] + ' · SiDAM Haji';
  HALAMAN[h][1](h === tuju ? isian : undefined);
  scrollTo(0, 0);
}
function tampilSiapa() {
  const u = S.pengguna;
  $('#siapa').innerHTML = u.id === null ? `<b>${TANPA_AKUN[kanal][0]}</b><span class="lbg">Tanpa akun</span><div class="aksi"><a href="#masuk" id="gantiPengguna">Ganti pengguna</a></div>` : `<b>${esc(u.peran_nama)}</b><span class="lbg">${esc(u.lembaga_nama)}</span>
    <span class="lbg">${u.demo ? 'Akun demo' : esc(u.nama)}</span>
    <div class="aksi">${u.demo ? '<a href="#masuk" id="gantiPengguna">Ganti pengguna</a>' : '<button class="tautan" type="button" id="gantiSandi">Ganti kata sandi</button>'}<button class="tautan" type="button" id="keluar">Keluar</button></div>`;
  const keluar = async () => { await api('/keluar', {}).catch(() => {}); history.replaceState(null, '', location.pathname); S = null; await mulai(); };
  if ($('#keluar')) $('#keluar').onclick = keluar;
  if ($('#gantiSandi')) $('#gantiSandi').onclick = () => tanya({ judul: 'Ganti kata sandi', tombol: 'Simpan kata sandi', isi: `<div><label for="lamaS">Kata sandi lama</label><input id="lamaS" type="password" autocomplete="current-password" required></div><div><label for="baruS">Kata sandi baru</label><input id="baruS" type="password" autocomplete="new-password" minlength="10" maxlength="200" required aria-describedby="ketS"><p class="kecil redup" id="ketS">Minimal 10 karakter.</p></div>`, kirim: async (D) => { await api('/saya/sandi', { lama: $('#lamaS').value, baru: $('#baruS').value }); D.close(); kabari('Kata sandi sudah diganti'); } });
}
async function mulai() {
  try { S = await api('/saya'); } catch (e) {
    if (e.status === 401) return tampilMasuk();
    isi(`<h1>Aplikasi belum bisa dipakai</h1><p class="redup">${esc(e.message)}</p><p><button type="button" class="kedua" id="ulang">Coba lagi</button></p>`);
    $('#ulang').onclick = mulai; return;
  }
  lembaga = S.pengguna.laz_id ?? (S.pengguna.id === null ? S.laz[0].id : null);
  rute();
}

/* ---------- pendaftaran ---------- */
let kanal = 'jemaah';
const urutan = (ke) => `<ol class="urutan" aria-label="Langkah pendaftaran">${['Cari jemaah', 'Verifikasi', 'NIK', 'Pilih LAZ', 'Pernyataan'].map((x, i) => `<li ${i + 1 < ke ? 'class="sudah"' : i + 1 === ke ? 'aria-current="step"' : ''}>${i + 1}. ${x}</li>`).join('')}</ol>`;
const keLangkah = (ke) => { if ($('.urutan')) $('.urutan').outerHTML = urutan(ke); };
function halDaftar() {
  let pilih = null, tunda = null, urut = 0;
  const adaTiruan = S.sumber.some((s) => s.tiruan);
  const contoh = S.contoh.length ? ` Nomor porsi contoh: ${S.contoh.map((p) => `<button type="button" class="tautan angka" data-contoh="${esc(p)}">${esc(p)}</button>`).join(', ')}.` : '';
  isi(`<div class="daftarkan"><div class="kepala"><div><h1>Daftar DAM ${n(S.musim.tahun_h).replace('.', '')} H / ${S.musim.tahun_m} M</h1>
      <p class="redup">Cukup nomor porsi atau nama, lalu kode OTP. Tidak perlu membuat akun.</p></div></div>
    ${S.sumber.length ? '' : '<p class="catatan">Daftar jemaah belum diimpor di server ini, jadi pencarian belum memberi hasil.</p>'}
    ${adaTiruan ? `<p class="catatan">Demo ini memakai data jemaah tiruan.${contoh}</p>` : ''}
    ${urutan(1)}<div><section class="langkah"><h2>1. Cari jemaah</h2>
      <div class="dua"><div><label for="porsi">Nomor porsi</label><input id="porsi" class="angka" inputmode="numeric" maxlength="14" autocomplete="off" placeholder="10 digit"></div>
      <div><label for="nama">Nama jemaah</label><input id="nama" autocomplete="off" maxlength="80" placeholder="Minimal 3 huruf"></div></div>
      <p class="salah" id="galatCari" role="alert"></p><div id="hasil" aria-live="polite"></div></section>
    <form id="lanjut" hidden></form></div>
    <aside class="info"><h2>Yang perlu disiapkan</h2><ul><li>Nomor porsi haji, atau nama sesuai daftar</li><li>Nomor HP yang memakai WhatsApp</li><li>NIK 16 digit</li></ul>
      <dl><dt>Biaya per jemaah</dt><dd class="angka">${rp(S.musim.nominal)}</dd><dt>Masa pembayaran</dt><dd>${tglPanjang(S.musim.bayar_mulai)} sampai ${tglPanjang(S.musim.bayar_sampai)}</dd></dl>
      <p class="kecil redup">Sudah pernah mendaftar? Cari dengan cara yang sama untuk melihat status DAM.</p></aside></div>`);
  document.querySelectorAll('[data-contoh]').forEach((b) => { b.onclick = () => { $('#porsi').value = b.dataset.contoh; $('#porsi').dispatchEvent(new Event('input')); }; });

  function kosongkan() { pilih = null; keLangkah(1); $('#lanjut').hidden = true; $('#lanjut').innerHTML = ''; $('#hasil').innerHTML = ''; $('#galatCari').textContent = ''; }
  async function cari(q, dari) {
    const ini = ++urut;
    try {
      const d = await api('/jemaah/cari', { q });
      if (ini !== urut) return;
      if (dari === 'porsi') {
        if (d.baris.length) return tetapkan(d.baris[0]);
        $('#galatCari').textContent = 'Nomor porsi ini tidak ada di daftar. Periksa lagi angkanya.'; return;
      }
      if (!d.baris.length) { $('#galatCari').textContent = 'Tidak ada nama yang cocok. Coba ejaan lain atau sebagian nama saja.'; return; }
      $('#hasil').innerHTML = `<p class="kecil redup">${d.lebih ? `Menampilkan ${d.baris.length} nama pertama. Ketik nama lebih lengkap untuk mempersempit.` : `${d.baris.length} jemaah cocok. Pilih yang sesuai.`}</p>
        <ul class="hasil">${d.baris.map((j, i) => `<li><button type="button" data-i="${i}"><b>${esc(j.nama)}</b><span class="angka">${esc(j.porsi)}</span><small>${esc(daerah(j.kab_kota))} · lahir ${j.tahun_lahir}${j.terdaftar ? ' · sudah terdaftar' : ''}</small></button></li>`).join('')}</ul>`;
      $('#hasil').querySelectorAll('button').forEach((b) => { b.onclick = () => tetapkan(d.baris[b.dataset.i]); });
    } catch (e) { if (ini === urut) $('#galatCari').textContent = e.message; }
  }
  $('#porsi').oninput = () => {
    clearTimeout(tunda); urut++;
    $('#nama').value = ''; kosongkan();
    const p = $('#porsi').value.replace(/\D/g, '');
    if (p.length === 10) cari(p, 'porsi'); else if (p.length > 10) $('#galatCari').textContent = 'Nomor porsi hanya 10 digit.';
  };
  $('#nama').oninput = () => {
    clearTimeout(tunda); urut++;
    $('#porsi').value = ''; kosongkan();
    const q = $('#nama').value.trim();
    if (q.length >= 3 && !/^\d+$/.test(q)) tunda = setTimeout(() => cari(q, 'nama'), 300);
  };
  const pernyataan = () => (kanal === 'amil' || S.pengguna.id !== null ? 'Jemaah sudah menyetujui pernyataan ini: data' : 'Data')
    + ` yang diisi adalah benar, DAM dilaksanakan di Indonesia sesuai ketentuan yang berlaku, dan pembayaran sebesar ${rp(S.musim.nominal)} per jemaah disetujui.`;
  const kartu = (j) => { $('#hasil').innerHTML = `<div class="terpilih"><b>${esc(j.nama)}</b><span class="kecil angka">Porsi ${esc(j.porsi)} · ${esc(daerah(j.kab_kota))} · lahir ${j.tgl_lahir ? `${tgl(j.tgl_lahir)}<br>${esc(j.alamat)}` : j.tahun_lahir}</span></div>`; };
  const acak = (k) => Array.from(crypto.getRandomValues(new Uint8Array(k)), (x) => x % 10).join('');

  // Langkah 2: OTP menggantikan kata sandi.
  function tetapkan(j) {
    urut++; kosongkan(); pilih = j;
    // Kolom yang tadi tidak diketik ikut terisi; samarannya terbuka setelah OTP benar.
    if (!$('#porsi').value) $('#porsi').value = j.porsi;
    $('#nama').value = j.nama; kartu(j); keLangkah(2);
    const f = $('#lanjut');
    f.innerHTML = `<section class="langkah"><h2>2. ${j.terdaftar ? 'Masuk dengan OTP' : 'Verifikasi nomor HP'}</h2>
      ${j.terdaftar ? '<p class="kecil redup">Jemaah ini sudah punya nomor DAM. Kode dikirim ke nomor HP yang dulu didaftarkan.</p>' : `<div class="dua"><div><label for="hp">Nomor HP (WhatsApp)</label><input id="hp" class="angka" inputmode="tel" maxlength="18" autocomplete="off" placeholder="10 sampai 13 digit"></div></div>
      ${S.demo ? '<p class="kecil redup">Demo menerima angka sembarang. <button type="button" class="tautan" id="acakHp">Isi angka contoh</button></p>' : ''}`}
      <p class="salah" id="galatOtp" role="alert"></p><button id="kirimOtp">Kirim kode OTP</button><div id="kotakOtp"></div></section>`;
    f.hidden = false;
    if ($('#acakHp')) $('#acakHp').onclick = () => { $('#hp').value = '0800' + acak(8); };
    f.onsubmit = (e) => {
      e.preventDefault();
      kerjakan($('#kirimOtp'), $('#galatOtp'), async () => {
        const o = await api('/otp/kirim', { kunci: j.kunci, hp: $('#hp')?.value });
        if (pilih !== j) return;
        $('#kotakOtp').innerHTML = `${o.kode_simulasi ? `<p class="catatan">Simulasi: pesan WhatsApp ke ${esc(o.hp)} berisi kode <b class="angka" id="kodeSimulasi">${esc(o.kode_simulasi)}</b>. Belum ada pesan yang benar-benar dikirim.</p>` : `<p class="kecil redup">Kode dikirim ke ${esc(o.hp)}.</p>`}
          <label for="kode">Kode OTP, berlaku ${o.menit} menit</label><div class="sebaris"><input id="kode" class="angka" inputmode="numeric" maxlength="4" autocomplete="one-time-code" placeholder="4 digit"><button type="button" id="cekKode">Lanjut</button></div><p class="salah" id="galatKode" role="alert"></p>`;
        $('#kirimOtp').textContent = 'Kirim ulang kode'; $('#kirimOtp').className = 'kedua';
        const cek = () => kerjakan($('#cekKode'), $('#galatKode'), async () => {
          const d = await api('/otp/cek', { otp: o.otp, kode: $('#kode').value });
          if (pilih === j) terbuka(d);
        });
        $('#cekKode').onclick = cek;
        $('#kode').onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); cek(); } };
        $('#kode').focus();
      });
    };
    ($('#hp') || $('#kirimOtp')).focus({ preventScroll: true });
  }

  // Langkah 3 sampai 5: setelah OTP benar, data tampil lengkap.
  function terbuka(d) {
    const j = d.jemaah;
    if (d.dam) return tampilStatus(d);
    $('#porsi').value = j.porsi; $('#nama').value = j.nama; kartu(j);
    const adaJarak = d.laz.some((l) => l.kantor);
    const f = $('#lanjut');
    f.innerHTML = `<section class="langkah"><div class="baris"><h2>2. Verifikasi nomor HP</h2><span class="status ok">Selesai</span></div></section>
      <section class="langkah"><h2>3. Isi NIK</h2>
        <div class="dua"><div><label for="nik">NIK</label><input id="nik" class="angka" inputmode="numeric" maxlength="20" autocomplete="off" placeholder="16 digit"></div></div>
        ${S.demo ? '<p class="kecil redup">Demo menerima angka sembarang, jadi jangan isi NIK sungguhan. <button type="button" class="tautan" id="acak">Isi angka contoh</button></p>' : ''}</section>
      <section class="langkah"><div><h2>4. Pilih LAZ</h2><p class="kecil redup">${adaJarak ? `Diurutkan dari kantor terdekat ke ${esc(daerah(j.kab_kota))}. Jaraknya perkiraan antar pusat kab/kota.` : `Jarak dari ${esc(daerah(j.kab_kota))} belum tersedia.`}</p></div>
        <div class="laz" role="radiogroup" aria-label="LAZ pelaksana">${d.laz.map((l, i) => `<label><input type="radio" name="laz" value="${l.id}" ${(i === 0 && l.kantor) || d.laz.length === 1 ? 'checked' : ''}><span>${esc(l.nama)}</span>
          <span class="jarak angka">${l.kantor ? (l.kantor.jarak_km ? `± ${n(l.kantor.jarak_km)} km` : 'Di daerah asal') : ''}</span>
          <small>${l.kantor ? `${esc(l.kantor.alamat)}, ${esc(daerah(l.kantor.daerah))}${l.kantor.catatan ? ` (${esc(l.kantor.catatan)})` : ''}` : 'Kantor terdekat belum terdata'}</small></label>`).join('')}</div></section>
      <section class="langkah"><h2>5. Pernyataan</h2><label class="setuju"><input type="checkbox" id="setuju"><span id="pernyataan">${esc(pernyataan())}</span></label>
        <p class="salah" id="galatDaftar" role="alert"></p><button id="kirim">Daftarkan dan terbitkan nomor DAM</button></section>`;
    if ($('#acak')) $('#acak').onclick = () => { $('#nik').value = '35' + acak(14); f.oninput(); };
    f.onsubmit = (e) => {
      e.preventDefault();
      kerjakan($('#kirim'), $('#galatDaftar'), async () => {
        tampilTerbit(d.tiket, await api('/dam', { tiket: d.tiket, nik: $('#nik').value, laz_id: Number($('[name=laz]:checked')?.value), pernyataan: $('#setuju').checked, kanal }));
      });
    };
    // Tiga langkah terakhir satu layar, jadi penandanya mengikuti isian yang sudah lengkap.
    f.oninput = () => keLangkah($('#nik').value.replace(/\D/g, '').length !== 16 ? 3 : $('[name=laz]:checked') ? 5 : 4);
    keLangkah(3); $('#nik').focus({ preventScroll: true });
  }
}
// Perjalanan DAM dari sisi jemaah. Langkah yang belum terjadi tidak diberi perkiraan waktu.
function langkahDam(d) {
  const t = d.transfer, h = d.hewan, pk = d.paket ?? [], terima = pk.filter((p) => p.diterima_pada), habis = d.status === 'DAGING_DISALURKAN', l = [['Terdaftar', d.didaftarkan_pada], ['Pembayaran lunas', d.pembayaran?.dibayar_pada], ['Dana diteruskan ke LAZ', t?.diteruskan_pada], ['Dana diterima LAZ', t?.diterima_pada], ['Hewan dialokasikan', h?.dialokasikan_pada, h && `Eartag ${esc(h.eartag)}`], ['Hewan layak sembelih', h?.antemortem_pada], ['Disembelih', h?.waktu, h?.waktu && h.bukti !== 'SAH' ? 'Buktinya masih diperiksa' : ''], ['Bukti penyembelihan sah', h?.bukti === 'SAH' && h.diperiksa_pada], ['Dikemas menjadi 4 paket', pk[0]?.dikemas_pada],
    ['Daging tersalur', habis && terima.map((p) => p.diterima_pada).sort().at(-1), habis ? `${terima.length} paket, ${esc([...new Set(terima.map((p) => p.kab_kota))].join(', '))}` : '', terima.length ? `${terima.length} dari ${pk.length} paket diterima` : ''], ['Sertifikat DAM terbit', d.sertifikat?.terbit_pada, d.sertifikat && esc(d.sertifikat.nomor) + (d.sertifikat.status === 'DITAHAN' ? ' · sedang ditahan' : '')]];
  return `<ol class="tahapan">${l.map(([nama, w, ket, belum]) => `<li class="${w ? 'sudah' : ''}"><b>${nama}</b><span>${w ? `${ket ? ket + ' · ' : ''}${waktu(w)}` : belum || 'Belum'}</span></li>`).join('')}</ol>`;
}
const kotakBayar = (b, nomor) => (!b ? '' : `<section class="langkah bayar"><div><h2>Bayar DAM</h2><p class="kecil redup">Masa pembayaran resmi ${tglPanjang(S.musim.bayar_mulai)} sampai ${tglPanjang(S.musim.bayar_sampai)}.</p></div>
    <dl><dt>Bank</dt><dd>${esc(b.bank)}</dd><dt>Nomor VA</dt><dd class="angka va">${esc(b.va.replace(/(.{4})(?=.)/g, '$1 '))}</dd><dt>Nominal</dt><dd class="angka">${rp(b.nominal)}</dd></dl>
    ${S.bayar_simulasi ? '<p class="catatan">Nomor VA ini contoh. Jangan mentransfer uang ke sana.</p>' : ''}
    <p class="salah" role="alert"></p>${S.bayar_simulasi ? `<button type="button" id="bayar" data-dam="${esc(nomor)}">Simulasikan pembayaran</button>` : ''}</section>`);
function pasangBayar(tiket) {
  const k = $('#bayar');
  if (k) k.onclick = () => kerjakan(k, $('.bayar .salah'), async () => { const { dam } = await api(`/dam/${k.dataset.dam}/bayar-simulasi`, { tiket }); tampilStatus({ dam, tiket }); kabari('Pembayaran tercatat lunas'); });
}
const kuitansi = (d) => `<section class="kuitansi"><div class="baris"><h2>Kuitansi pembayaran DAM</h2><b class="angka">${esc(d.nomor.replace('DAM', 'KWT'))}</b></div>
    <dl><dt>Diterima dari</dt><dd>${esc(d.nama)}</dd><dt>Nomor porsi</dt><dd class="angka">${esc(d.porsi)}</dd><dt>Nomor DAM</dt><dd class="angka">${esc(d.nomor)}</dd><dt>Untuk</dt><dd>DAM haji ${S.musim.tahun_h} H, dilaksanakan ${esc(d.laz)}</dd>
    <dt>Nominal</dt><dd class="angka">${rp(d.pembayaran.nominal)}</dd><dt>Dibayar</dt><dd>${waktu(d.pembayaran.dibayar_pada)}</dd><dt>Bank</dt><dd>${esc(d.pembayaran.bank)}</dd><dt>Referensi</dt><dd class="angka">${esc(d.pembayaran.referensi)}</dd></dl>
    ${d.pembayaran.simulasi ? '<p class="catatan">Kuitansi simulasi. Tidak ada uang yang berpindah, dan ini bukan bukti pembayaran yang sah.</p>' : ''}
    <button type="button" class="kedua" id="cetak">Cetak atau simpan PDF</button></section>`;
function tampilStatus({ dam: d, tiket }) {
  const lunas = d.pembayaran?.dibayar_pada, belum = d.status === 'MENUNGGU_PEMBAYARAN';
  isi(`<div class="daftar"><section class="terbit"><h1>Status DAM Anda</h1><div><p>Nomor DAM</p><p class="nomor angka">${esc(d.nomor)}</p></div>
    <dl><dt>Jemaah</dt><dd>${esc(d.nama)}</dd><dt>Nomor porsi</dt><dd class="angka">${esc(d.porsi)}</dd><dt>LAZ pelaksana</dt><dd>${esc(d.laz)}</dd>
    ${d.kantor_alamat ? `<dt>Kantor terdekat</dt><dd>${esc(d.kantor_alamat)}, ${esc(daerah(d.kantor_daerah))}</dd>` : ''}
    <dt>Nominal</dt><dd class="angka">${rp(d.nominal)}</dd><dt>Status</dt><dd>${STATUS[d.status]}</dd></dl>
    <div class="aksi"><button class="kedua" id="lagi" type="button">Cari jemaah lain</button></div></section>
    ${bagianSertifikat(d.sertifikat)}<section class="langkah"><h2>Perjalanan DAM</h2>${langkahDam(d)}</section>
    ${d.hewan?.foto?.length ? `<section class="langkah"><h2>Bukti penyembelihan</h2><figure class="bukti">${d.hewan.foto.map((f) => `<img src="${esc(f)}" alt="Foto penyembelihan hewan ${esc(d.hewan.eartag)}">`).join('')}<figcaption>Eartag ${esc(d.hewan.eartag)} · ${waktu(d.hewan.waktu)}<br>${esc(d.hewan.rph)}</figcaption></figure></section>` : ''}
    ${lunas ? kuitansi(d) : ''}${belum ? kotakBayar(d.pembayaran, d.nomor) : ''}
    ${belum ? `<form class="langkah batal"><h2>Batalkan pendaftaran</h2><div><label for="alasan">Alasan pembatalan</label><input id="alasan" maxlength="300"></div><p class="salah" role="alert"></p><button class="bahaya">Batalkan pendaftaran ini</button></form>` : ''}</div>`);
  $('#lagi').onclick = segarkan;
  if ($('#cetak')) $('#cetak').onclick = () => cetak('kuitansi');
  pasangSertifikat();
  pasangBayar(tiket);
  const f = $('form.batal');
  if (f) f.onsubmit = (e) => { e.preventDefault(); kerjakan($('button', f), $('.salah', f), async () => { await api(`/dam/${d.nomor}/batal`, { alasan: $('#alasan').value, tiket }); kabari(`${d.nomor} dibatalkan`); await segarkan(); }); };
  $('#isi').focus({ preventScroll: true }); scrollTo(0, 0);
}
// Memuat ulang contoh nomor porsi, karena yang tadi mungkin sudah terpakai.
async function segarkan() { S = await api('/saya').catch(() => S); if (S) halDaftar(); }
function tampilTerbit(tiket, r) {
  isi(`<div class="daftar"><section class="terbit"><h1>Pendaftaran berhasil</h1><div><p>Nomor DAM</p><p class="nomor angka">${esc(r.nomor)}</p></div>
    <dl><dt>Jemaah</dt><dd>${esc(r.nama)}</dd><dt>Nomor porsi</dt><dd class="angka">${esc(r.porsi)}</dd><dt>LAZ pelaksana</dt><dd>${esc(r.laz)}</dd>
    ${r.kantor ? `<dt>Kantor terdekat</dt><dd>${esc(r.kantor.alamat)}, ${esc(daerah(r.kantor.daerah))}</dd>` : ''}
    <dt>Nominal</dt><dd class="angka">${rp(r.nominal)}</dd><dt>Status</dt><dd>${STATUS.MENUNGGU_PEMBAYARAN}</dd></dl>
    <div class="aksi"><button class="kedua" id="lagi" type="button">Daftarkan jemaah lain</button><button class="kedua" id="lihat" type="button">Lihat di dasbor LAZ</button></div></section>${kotakBayar(r.pembayaran, r.nomor)}</div>`);
  pasangBayar(tiket);
  $('#lihat').hidden = !boleh('dam.lihat') || (S.pengguna.id === null && kanal === 'jemaah');
  $('#lagi').onclick = segarkan;
  $('#lihat').onclick = () => { lembaga = r.laz_id; location.hash = 'dasbor'; };
  $('#isi').focus({ preventScroll: true }); scrollTo(0, 0);
}

/* ---------- dasbor ---------- */
const pilihanLaz = () => (S.pengguna.laz_id ? '' : `<div class="pilih"><label for="saring">Lembaga</label><select id="saring"><option value="">Semua LAZ</option>${S.laz.map((l) => `<option value="${l.id}" ${l.id === lembaga ? 'selected' : ''}>${esc(l.nama)}</option>`).join('')}</select></div>`);
const namaLembaga = () => S.laz.find((l) => l.id === lembaga)?.nama ?? 'Semua LAZ';
const batang = (b) => { const m = Math.max(...b.map((x) => x.n), 1); return b.map((x) => `<div><span>${esc(x.nama)}</span><i data-w="${(x.n / m) * 100}"></i><b class="angka">${n(x.n)}</b></div>`).join(''); };

function halJemaah() {
  const ini = giliran, bank = S.pengguna.jenis === 'BANK'; let hal = 1, tunda = null, urut = 0;
  isi(`<div class="kepala"><div><h1>Data jemaah</h1><p class="redup"><span id="lembagaIni"></span> · pendaftar DAM ${S.musim.tahun_h} H, diperbarui otomatis.${S.pengguna.demo ? ' Nama dan nomor porsi disamarkan.' : ''}</p></div>${pilihanLaz()}</div>
    <p class="salah" id="galat" role="alert"></p><div id="kpi"></div>
    <section class="panel"><div class="alat"><h2>Jemaah terdaftar</h2><div class="saring"><select id="st" aria-label="Saring status"><option value="">Semua status</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      <input id="q" type="search" placeholder="${S.pengguna.demo ? 'Nomor DAM atau nama' : 'Nomor DAM, nama, atau porsi'}" aria-label="Cari nomor DAM, nama, atau nomor porsi lengkap" maxlength="80" value="${esc(cariAwal)}"></div></div>
      <div id="tabel">${memuat}</div><div class="hal" id="hal"></div></section>
    <section class="panel" id="asal" hidden><h2>Asal jemaah</h2><div class="batang"></div></section>
    <section class="panel" id="perlaz" hidden><h2>Pendaftar per LAZ</h2><div class="batang"></div></section>`);
  cariAwal = '';
  const blok = (id, b) => { $(id).hidden = !b.some((x) => x.n); $(id + ' .batang').innerHTML = batang(b); $(id).querySelectorAll('i').forEach((i) => { i.style.width = i.dataset.w + '%'; }); };
  async function muat() {
    const u = ++urut, laz = lembaga ?? '';
    try {
      const [r, d] = await Promise.all([api(`/ringkasan?laz=${laz}`), api(`/dam?laz=${laz}&hal=${hal}&status=${$('#st').value}&q=${encodeURIComponent($('#q').value.trim())}`)]);
      if (ini !== giliran || u !== urut) return;
      $('#galat').textContent = ''; $('#lembagaIni').textContent = namaLembaga();
      $('#kpi').innerHTML = ringkas([[n(r.terdaftar), 'Jemaah terdaftar', `${n(r.hari_ini)} mendaftar hari ini`, 'h'], [n(r.menunggu), 'Menunggu pembayaran', `${rp(r.nilai - r.nilai_lunas)} belum dibayar`], [n(r.lunas), 'Sudah lunas', rp(r.nilai_lunas)], [n(r.diteruskan), 'Dananya sudah ke LAZ', rp(r.nilai_diteruskan)], [n(r.batal), 'Dibatalkan']]);
      blok('#asal', r.per_kab.map((x) => ({ ...x, nama: daerah(x.nama) }))); blok('#perlaz', lembaga ? [] : r.per_laz);
      $('#tabel').innerHTML = tabel(['Nomor DAM', 'Jemaah', 'Nomor porsi', ...(bank ? [] : ['Kab/kota']), ...(lembaga ? [] : ['LAZ']), 'Terdaftar', 'Status'], d.baris.map((b) => [`<button type="button" class="tautan angka" data-dam="${esc(b.nomor)}">${esc(b.nomor)}</button>`, esc(b.nama), `<span class="angka">${esc(b.porsi)}</span>`, ...(bank ? [] : [esc(daerah(b.kab_kota))]), ...(lembaga ? [] : [esc(pendek(b.laz))]), jam(b.didaftarkan_pada), status(b.status, STATUS[b.status])]),
        $('#q').value.trim() || $('#st').value ? 'Tidak ada pendaftar yang cocok dengan pencarian atau saringan ini.' : 'Belum ada jemaah yang memilih lembaga ini. Pendaftar baru akan muncul di sini.');
      $('#tabel').querySelectorAll('[data-dam]').forEach((b) => { b.onclick = () => rincian(b.dataset.dam, muat); });
      const akhir = Math.max(1, Math.ceil(d.total / d.per_halaman));
      if (hal > akhir) { hal = akhir; return muat(); }
      $('#hal').innerHTML = navHal(hal, akhir);
      $('#hal').querySelectorAll('button').forEach((b) => { b.onclick = () => { hal = Number(b.dataset.ke); muat(); }; });
    } catch (e) { if (ini === giliran && u === urut) tampilGagal($('#tabel'), e, muat); }
  }
  $('#lembagaIni').textContent = namaLembaga();
  if ($('#saring')) $('#saring').onchange = (e) => { lembaga = Number(e.target.value) || null; hal = 1; muat(); };
  $('#st').onchange = () => { hal = 1; muat(); };
  $('#q').oninput = () => { clearTimeout(tunda); tunda = setTimeout(() => { hal = 1; if (ini === giliran) muat(); }, 300); };
  muat();
  // Tidak menyegarkan saat fokus ada di tabel, supaya pengguna papan ketik tidak kehilangan posisinya.
  pewaktu = setInterval(() => { if (!document.hidden && !$('#dialog').open && !$('#tabel').contains(document.activeElement)) muat(); }, 10000);
}
async function rincian(nomor, sesudah, gulir = 0, hasil = '') {
  const D = $('#dialog');
  try {
    const { dam: d, jejak, simulasi } = await api('/dam/' + nomor);
    const bisaBatal = d.status === 'MENUNGGU_PEMBAYARAN' && S.pengguna.id !== null && boleh('dam.batal');
    bukaDialog(`<div class="susun">${judulDialog(esc(d.nomor), status(d.status, STATUS[d.status]))}
      <dl><dt>Jemaah</dt><dd>${esc(d.nama)}</dd><dt>Nomor porsi</dt><dd class="angka">${esc(d.porsi)}</dd>${d.kab_kota ? `<dt>Tahun lahir</dt><dd>${d.tahun_lahir}</dd><dt>Kab/kota</dt><dd>${esc(daerah(d.kab_kota))}</dd>` : ''}
      <dt>NIK</dt><dd class="angka">${esc(d.nik_samar)}</dd><dt>Nomor HP</dt><dd class="angka">${esc(d.hp_samar)}</dd><dt>LAZ pelaksana</dt><dd>${esc(d.laz)}</dd>
      <dt>Kantor terdekat</dt><dd>${d.kantor_alamat ? `${esc(d.kantor_alamat)}, ${esc(daerah(d.kantor_daerah))}` : 'Belum terdata'}</dd><dt>Nominal</dt><dd class="angka">${rp(d.nominal)}</dd>
      <dt>Didaftarkan oleh</dt><dd>${esc(d.petugas || (d.kanal === 'amil' ? 'Amil' : 'Jemaah sendiri'))}</dd>${d.alasan_batal ? `<dt>Alasan batal</dt><dd>${esc(d.alasan_batal)}</dd>` : ''}</dl>
      ${d.status === 'DIBATALKAN' ? '' : `<div><h3>Perjalanan DAM</h3>${langkahDam(d)}</div>`}${simulasi ? `<p class="catatan">Langkah simulasi berikutnya: <b>${esc(simulasi)}</b>. Tombol Lanjutkan simulasi mengerjakannya atas nama petugas demo, dengan foto dan data contoh.</p>` : ''}<div><h3>Jejak audit</h3><ul class="jejak">${jejak.map((a) => `<li><b>${esc(AKSI[a.aksi] || a.aksi)}</b> · ${waktu(a.waktu)}<br>Catatan nomor ${n(a.no)}, sidik <code>${esc(a.hash.slice(0, 16))}…</code></li>`).join('')}</ul></div>
      <form id="batal" hidden><div><label for="alasan">Alasan pembatalan</label><input id="alasan" maxlength="300"></div><p class="salah" role="alert"></p><button class="bahaya">Batalkan pendaftaran ini</button></form>
      <div class="tindakan">${hasil ? `<p class="kecil" id="hasilSim" role="status">${esc(hasil)}</p>` : ''}${simulasi ? '<p class="salah" id="galatSim" role="alert"></p>' : ''}<button type="button" class="kedua" id="tutup">Tutup</button>${simulasi ? '<button type="button" id="lanjutSim">Lanjutkan simulasi</button>' : ''}${bisaBatal ? '<button type="button" class="bahaya" id="mulaiBatal">Batalkan pendaftaran</button>' : d.sertifikat && boleh('sertifikat.lihat') ? '<button type="button" id="bukaSrt">Lihat sertifikat</button>' : ''}</div></div>`);
    D.scrollTop = gulir;
    if ($('#bukaSrt')) $('#bukaSrt').onclick = () => lihatSertifikat(nomor, sesudah);
    // Setelah satu langkah selesai, dialog dimuat ulang di posisi yang sama supaya tombolnya bisa langsung ditekan lagi.
    if (simulasi) $('#lanjutSim').onclick = () => kerjakan($('#lanjutSim'), $('#galatSim'), async () => {
      const r = await api(`/dam/${nomor}/lanjut-simulasi`, { langkah: simulasi });
      if (!D.open) return sesudah();
      await rincian(nomor, sesudah, D.scrollTop, `Selesai: ${r.langkah}.${r.ikut ? ` ${n(r.ikut)} nomor DAM lain yang sudah digabung petugas ikut maju.` : ''}`); sesudah();
      ($('#lanjutSim') ?? $('#bukaSrt') ?? $('#tutup')).focus({ preventScroll: true });
    });
    if (bisaBatal) $('#mulaiBatal').onclick = () => { $('#batal').hidden = false; $('#mulaiBatal').hidden = true; $('#alasan').focus(); };
    $('#batal').onsubmit = (e) => { e.preventDefault(); kerjakan($('#batal button'), $('#batal .salah'), async () => { await api(`/dam/${nomor}/batal`, { alasan: $('#alasan').value }); D.close(); kabari(`${nomor} dibatalkan`); sesudah(); }); };
  } catch (e) { kabari(e.message); }
}

/* ---------- jejak audit ---------- */
function halAudit() {
  const ini = giliran; let baris = [];
  isi(`<div class="kepala"><div><h1>Jejak audit</h1><p class="redup">Setiap catatan menyimpan sidik (hash) catatan sebelumnya. Jika satu catatan lama diubah, rantainya putus.</p></div>${pilihanLaz()}</div>
    <section class="panel"><div class="baris"><p id="rantai" aria-live="polite">Rantai belum diperiksa.</p><button type="button" id="periksa">Verifikasi rantai</button></div></section>
    <section class="panel"><p class="salah" id="galat" role="alert"></p><div id="tabel">${memuat}</div><div class="hal" id="hal"></div></section>`);
  const rinci = (a) => [a.dam, a.objek !== a.dam && a.objek, a.data.username, a.data.nominal && rp(a.data.nominal), a.data.baris && `${n(a.data.baris)} jemaah`, a.data.kurang?.length && `belum ada ${a.data.kurang.map((k) => KURANG[k]).join(' dan ')}`, a.sebelum && a.sesudah && `${kata(a.sebelum)} menjadi ${kata(a.sesudah)}`].filter(Boolean).join(' · ');
  const kata = (v) => STATUS[v] || TRF[v] || AKUN[v] || HEWAN[v] || BUKTI[v] || BATCH[v] || PAKET[v] || SURAT[v] || SRT[v] || v;
  async function muat(lanjut) {
    try {
      const d = await api(`/audit?laz=${lembaga ?? ''}${lanjut ? '&sebelum=' + baris.at(-1).no : ''}`);
      if (ini !== giliran) return;
      baris = lanjut ? baris.concat(d.baris) : d.baris;
      $('#galat').textContent = '';
      $('#tabel').innerHTML = tabel(['Kejadian', 'Rincian', 'Pelaku', 'Waktu', '#Catatan', 'Sidik'], baris.map((a) => [`${esc(AKSI[a.aksi] || a.aksi)}${a.hasil === 'DITOLAK' ? ' <span class="status er">Ditolak server</span>' : ''}`, `<span class="angka">${esc(rinci(a))}</span>`, `${esc(a.aktor)}${a.peran ? `<small>${esc(a.peran)}</small>` : ''}`, jam(a.waktu), n(a.no),
        `<code class="jam">${esc(a.hash.slice(0, 8))}…</code><small class="jam">dari <code>${esc(a.hash_sebelum.slice(0, 8))}…</code></small>`]), 'Belum ada kejadian untuk lembaga ini.');
      $('#hal').innerHTML = d.lagi ? '<button type="button" class="kedua">Muat yang lebih lama</button>' : '';
      if (d.lagi) $('#hal button').onclick = () => muat(true);
    } catch (e) { if (ini === giliran) tampilGagal($('#tabel'), e, () => muat()); }
  }
  if ($('#saring')) $('#saring').onchange = (e) => { lembaga = Number(e.target.value) || null; muat(); };
  $('#periksa').onclick = () => kerjakan($('#periksa'), $('#galat'), async () => {
    const v = await api('/audit/verifikasi');
    if (ini === giliran) $('#rantai').innerHTML = v.utuh ? `<span class="utuh">Rantai utuh.</span> ${n(v.jumlah)} catatan diperiksa, sidik terakhir <code>${esc(v.hash_akhir.slice(0, 16))}…</code>` : `<span class="putus">Rantai putus di catatan nomor ${n(v.rusak_di)}.</span> Catatan itu diubah atau hilang.`;
  });
  muat();
}

/* ---------- dana ---------- */
// Formulir kecil di dalam dialog: judul, isi, dan satu tindakan.
function tanya({ judul, isi: h, tombol, bahaya, kirim }) {
  const D = bukaDialog(`<form>${judulDialog(judul)}${h}<p class="salah" role="alert"></p><div class="tindakan"><button type="button" class="kedua" id="tutup">Batal</button><button ${bahaya ? 'class="bahaya"' : ''}>${tombol}</button></div></form>`);
  $('form', D).onsubmit = (e) => { e.preventDefault(); kerjakan($('button:not([type])', D), $('.salah', D), async () => { await kirim(D); }); };
  $('input, select, textarea', D)?.focus();
}
const isian = (id, label, x = '') => `<div><label for="${id}">${label}</label><input id="${id}" maxlength="300" ${x}></div>`;
// Halaman yang isinya dimuat ulang setelah setiap tindakan.
function halaman(kepala, muatIsi) {
  const ini = giliran;
  isi(`<div class="kepala">${kepala}</div><p class="salah" id="galat" role="alert"></p><div id="badan">${memuat}</div>`);
  const muat = async () => { try { const h = await muatIsi(); if (ini === giliran) { $('#galat').textContent = ''; h($('#badan'), muat); } } catch (e) { if (ini === giliran) tampilGagal($('#badan'), e, muat); } };
  return muat();
}
const selisihRp = (v) => (v ? `<span class="putus angka">${v > 0 ? '+' : '−'}${rp(Math.abs(v))}</span>` : '<span class="angka">Rp0</span>');

function halDana() {
  const laz = S.pengguna.jenis === 'LAZ';
  halaman(`<div><h1>Dana ke LAZ</h1><p class="redup">${laz ? esc(S.pengguna.lembaga_nama) + ' · petugas' : 'Petugas'} yang menyiapkan atau mengonfirmasi dana selalu berbeda dari yang menyetujuinya.</p></div>`, async () => {
    const d = await api('/transfer');
    const jumlah = (k) => d.siap.reduce((a, x) => a + Number(x[k]), 0);
    const kartu = (st, nama, ket) => { const p = d.per_status[st]; return [n(p?.n ?? 0), nama, p ? rp(p.nominal) : ket]; };
    return (el, muat) => {
      el.innerHTML = `${ringkas([[rp(jumlah('nominal')), 'Belum diteruskan', `${n(jumlah('jumlah'))} jemaah lunas`, 'h'], kartu('DISIAPKAN', 'Menunggu persetujuan bank', 'Tidak ada'), kartu('DITRANSFER', 'Menunggu konfirmasi LAZ', 'Tidak ada'), kartu('DITERIMA', 'Menunggu pengesahan LAZ', 'Tidak ada'), kartu('DISAHKAN', 'Transfer disahkan', 'Belum ada')])}${d.sebelum_jadwal ? `<p class="catatan">Jadwal transfer resmi ${tglPanjang(d.jadwal)}. Transfer yang dijalankan sebelum itu ditandai sebagai simulasi di jejak audit.</p>` : ''}
        <section class="panel"><h2>Dana lunas yang belum diteruskan</h2>${tabel(['LAZ', '#Jemaah', '#Nominal', 'Lunas sejak', ''], d.siap.map((x) => [esc(pendek(x.laz)), n(x.jumlah), rp(x.nominal), jam(x.sejak), boleh('transfer.siapkan') ? `<button type="button" data-siap="${x.laz_id}">Siapkan transfer</button>` : '']), 'Tidak ada dana yang menunggu. Dana muncul di sini setelah jemaah membayar.')}</section>
        <section class="panel"><h2>Transfer</h2>${tabel(['Nomor', 'LAZ', '#Jemaah', '#Nominal', '#Diterima', 'Status'], d.transfer.map((t) => [`<button type="button" class="tautan angka" data-trf="${esc(t.nomor)}">${esc(t.nomor)}</button>`, esc(pendek(t.laz)), n(t.jumlah), rp(t.nominal), t.nominal_diterima === null ? 'Belum' : `${rp(t.nominal_diterima)}${t.selisih ? `<small>Selisih ${selisihRp(t.selisih)}</small>` : ''}`, status(t.status, TRF[t.status])]), 'Belum ada transfer.')}</section>`;
      el.querySelectorAll('[data-siap]').forEach((b) => { b.onclick = () => kerjakan(b, $('#galat'), async () => { const r = await api('/transfer', { laz_id: Number(b.dataset.siap) }); kabari(`${r.nomor} menunggu persetujuan pejabat otorisasi`); await muat(); }); });
      el.querySelectorAll('[data-trf]').forEach((b) => { b.onclick = () => rincianTransfer(b.dataset.trf, muat); });
    };
  });
}
async function rincianTransfer(nomor, sesudah, hal = 1) {
  const D = $('#dialog');
  try {
    const { transfer: t, dam, jejak, per_halaman } = await api(`/transfer/${nomor}?hal=${hal}`);
    const akhir = Math.ceil(t.jumlah / per_halaman), selesaiSelisih = !t.selisih || (t.setuju_laz_pada && t.setuju_bank_pada);
    const aksi = t.status === 'DISIAPKAN' && boleh('transfer.putus') ? '<button type="button" class="bahaya" id="tolakT">Tolak</button><button type="button" id="setujuT">Setujui transfer</button>'
      : t.status === 'DITRANSFER' && boleh('dana.terima') ? '<button type="button" id="terimaT">Konfirmasi dana diterima</button>'
        : t.status === 'DITERIMA' && boleh('dana.sahkan') && selesaiSelisih ? '<button type="button" id="sahkanT">Sahkan penerimaan</button>' : '';
    bukaDialog(`<div class="susun">${judulDialog(esc(t.nomor), status(t.status, TRF[t.status]))}
      <dl><dt>Dari</dt><dd>${esc(t.bank)}</dd><dt>Untuk</dt><dd>${esc(t.laz)}</dd><dt>Nominal</dt><dd class="angka">${rp(t.nominal)} dari ${n(t.jumlah)} jemaah</dd>
      <dt>Disiapkan</dt><dd>${esc(t.penyiap)}, ${waktu(t.disiapkan_pada)}</dd>
      ${t.pemutus ? `<dt>${t.status === 'DITOLAK' ? 'Ditolak' : 'Disetujui'}</dt><dd>${esc(t.pemutus)}, ${waktu(t.diputus_pada)}</dd>` : ''}${t.alasan_tolak ? `<dt>Alasan</dt><dd>${esc(t.alasan_tolak)}</dd>` : ''}
      ${t.referensi ? `<dt>Referensi</dt><dd class="angka">${esc(t.referensi)}</dd>` : ''}
      ${t.penerima ? `<dt>Diterima</dt><dd><span class="angka">${rp(t.nominal_diterima)}</span> oleh ${esc(t.penerima)}, ${waktu(t.diterima_pada)}</dd><dt>Selisih</dt><dd>${selisihRp(t.selisih)}</dd>` : ''}
      ${t.penjelasan ? `<dt>Penjelasan</dt><dd>${esc(t.penjelasan)}</dd>` : ''}${t.pengesah ? `<dt>Disahkan</dt><dd>${esc(t.pengesah)}, ${waktu(t.disahkan_pada)}</dd>` : ''}</dl>
      ${t.status === 'DITERIMA' && !selesaiSelisih ? '<p class="catatan">Penerimaan baru bisa disahkan setelah selisihnya dijelaskan petugas rekonsiliasi dan disetujui LAZ serta bank, di halaman Rekonsiliasi.</p>' : ''}
      <div><h3>Jemaah dalam transfer ini</h3>${tabel(['Nomor DAM', 'Jemaah', '#Nominal', 'Status'], dam.map((x) => [`<span class="angka">${esc(x.nomor)}</span>`, `${esc(x.nama)}<small class="angka">${esc(x.porsi)}</small>`, rp(x.nominal), status(x.status, STATUS[x.status])]), '')}
      <div class="hal">${navHal(hal, akhir)}</div></div>
      <div><h3>Jejak audit</h3><ul class="jejak">${jejak.map((a) => `<li><b>${esc(AKSI[a.aksi] || a.aksi)}</b> · ${waktu(a.waktu)}<br>${esc(a.aktor)}, catatan nomor ${n(a.no)}</li>`).join('')}</ul></div>
      <p class="salah" role="alert"></p><div class="tindakan"><button type="button" class="kedua" id="tutup">Tutup</button><span class="sebaris">${aksi}</span></div></div>`);
    const usai = (p) => { D.close(); kabari(p); sesudah(); }, salah = $('.salah', D), pasang = (id, fn) => { const k = $(id, D); if (k) k.onclick = () => fn(k); };
    D.querySelectorAll('[data-ke]').forEach((b) => { b.onclick = () => rincianTransfer(nomor, sesudah, Number(b.dataset.ke)); });
    pasang('#setujuT', (k) => kerjakan(k, salah, async () => { await api(`/transfer/${nomor}/putus`, { setuju: true }); usai(`${nomor} disetujui`); }));
    pasang('#sahkanT', (k) => kerjakan(k, salah, async () => { await api(`/transfer/${nomor}/sahkan`, {}); usai(`Penerimaan ${nomor} disahkan`); }));
    pasang('#tolakT', () => tanya({ judul: `Tolak ${nomor}`, isi: isian('alasan', 'Alasan penolakan'), tombol: 'Tolak transfer', bahaya: true, kirim: async () => { await api(`/transfer/${nomor}/putus`, { setuju: false, alasan: $('#alasan').value }); usai(`${nomor} ditolak`); } }));
    pasang('#terimaT', () => tanya({ judul: `Konfirmasi ${nomor}`, isi: `<p>Bank mencatat transfer <b class="angka">${rp(t.nominal)}</b>. Isi sesuai mutasi rekening LAZ; perbedaannya otomatis menjadi selisih.</p>${isian('nominalT', 'Nominal yang masuk (rupiah)', `inputmode="numeric" value="${n(t.nominal)}"`)}`, tombol: 'Konfirmasi', kirim: async () => {
      const v = $('#nominalT').value.replace(/[\s.]/g, '');
      const r = await api(`/transfer/${nomor}/terima`, { nominal: /^\d+$/.test(v) ? Number(v) : null }); usai(r.selisih ? 'Dana dicatat dengan selisih' : 'Dana diterima sesuai');
    } }));
  } catch (e) { kabari(e.message); }
}

/* ---------- rekonsiliasi ---------- */
function halRekon() {
  halaman(`<div><h1>Rekonsiliasi</h1><p class="redup">Membandingkan dana yang masuk ke bank, yang diteruskan, dan yang diterima LAZ.</p></div>${boleh('rekon.jalankan') ? '<button type="button" id="cocokkan">Cocokkan sekarang</button>' : ''}`, async () => {
    const d = await api('/rekonsiliasi');
    return (el, muat) => {
      const pihak = S.pengguna.jenis === 'LAZ' ? 'setuju_laz_pada' : 'setuju_bank_pada';
      const total = (k) => d.baris.reduce((a, b) => a + Number(b[k]), 0), beda = total('selisih'), terbukaS = d.selisih.filter((s) => !s.setuju_laz_pada || !s.setuju_bank_pada).length;
      el.innerHTML = `${ringkas([[rp(total('masuk')), 'Masuk ke bank', `${n(total('jumlah'))} jemaah lunas`, 'h'], [rp(total('diteruskan')), 'Diteruskan ke LAZ', persen(total('diteruskan'), total('masuk'))], [rp(total('masuk') - total('diteruskan')), 'Belum diteruskan'], [rp(total('diterima')), 'Diterima LAZ', persen(total('diterima'), total('diteruskan'))], [(beda < 0 ? '−' : '') + rp(Math.abs(beda)), 'Selisih penerimaan', terbukaS ? `${n(terbukaS)} belum disepakati` : beda ? 'Sudah disepakati' : 'Tidak ada selisih', '', terbukaS]])}
        <section class="panel"><h2>Per LAZ</h2>${tabel(['LAZ', '#Jemaah lunas', '#Masuk ke bank', '#Belum diteruskan', '#Diteruskan', '#Diterima LAZ', '#Selisih'], d.baris.map((b) => [esc(pendek(b.laz)), n(b.jumlah), ...[b.masuk, b.masuk - b.diteruskan, b.diteruskan, b.diterima].map(rp), selisihRp(b.selisih)]), 'Belum ada pembayaran.')}</section>
        <section class="panel"><h2>Selisih penerimaan</h2>${tabel(['Transfer', 'LAZ', '#Selisih', 'Penjelasan', 'LAZ setuju', 'Bank setuju', ''], d.selisih.map((s) => [`<span class="angka">${esc(s.nomor)}</span>`, esc(pendek(s.laz)), selisihRp(s.nominal), s.penjelasan ? esc(s.penjelasan) : 'Belum dijelaskan', s.setuju_laz_pada ? jam(s.setuju_laz_pada) : 'Belum', s.setuju_bank_pada ? jam(s.setuju_bank_pada) : 'Belum',
          boleh('selisih.jelaskan') && !s.setuju_laz_pada && !s.setuju_bank_pada ? `<button type="button" class="kedua" data-jelas="${s.id}">${s.penjelasan ? 'Ubah penjelasan' : 'Jelaskan'}</button>` : boleh('selisih.setuju') && s.penjelasan && !s[pihak] ? `<button type="button" data-setuju="${s.id}">Setujui penjelasan</button>` : '']), 'Tidak ada selisih.')}</section>
        ${S.pengguna.jenis === 'LAZ' ? '' : `<section class="panel"><h2>Riwayat pencocokan</h2>${tabel(['Waktu', 'Petugas', '#Pembayaran diperiksa', 'Temuan'], d.riwayat.map((r) => [jam(r.pada), esc(r.oleh), n(r.diperiksa), r.janggal.length ? `<ul class="temuan">${r.janggal.slice(0, 20).map((j) => `<li><span class="angka">${esc(j.nomor)}</span>: ${esc(j.sebab)}</li>`).join('')}${r.janggal.length > 20 ? `<li>dan ${n(r.janggal.length - 20)} lainnya</li>` : ''}</ul>` : '<span class="utuh">Semua cocok</span>']), 'Belum pernah dicocokkan.')}</section>`}`;
      if ($('#cocokkan')) $('#cocokkan').onclick = () => kerjakan($('#cocokkan'), $('#galat'), async () => { const r = await api('/rekonsiliasi', {}); kabari(r.janggal ? `${n(r.janggal)} temuan perlu diperiksa` : 'Semua cocok'); await muat(); });
      el.querySelectorAll('[data-jelas]').forEach((b) => { b.onclick = () => tanya({ judul: 'Jelaskan selisih', isi: isian('jelas', 'Penyebab selisih'), tombol: 'Simpan', kirim: async (D) => { await api(`/selisih/${b.dataset.jelas}/jelaskan`, { penjelasan: $('#jelas').value }); D.close(); await muat(); } }); });
      el.querySelectorAll('[data-setuju]').forEach((b) => { b.onclick = () => kerjakan(b, $('#galat'), async () => { await api(`/selisih/${b.dataset.setuju}/setuju`, {}); kabari('Penjelasan disetujui'); await muat(); }); });
    };
  });
}

/* ---------- SLA ---------- */
function halSla() {
  halaman('<div><h1>SLA</h1><p class="redup">Jamnya mulai dan berhenti sendiri dari kejadian yang tercatat, jadi tidak ada waktu yang diketik petugas.</p></div>', async () => {
    const d = await api('/sla');
    const target = (t) => (t.satuan === 'JADWAL' ? tglPanjang(t.jadwal) : t.satuan === 'JAM' ? `${n(t.nilai)} jam` : t.satuan === 'JAM_ESOK' ? `Pukul ${String(t.nilai).padStart(2, '0')}.00 esok harinya` : `${n(t.nilai)} hari kerja`);
    return (el, muat) => {
      const total = (k) => d.target.reduce((a, t) => a + Number(t[k]), 0), usai = total('tepat') + total('lewat');
      const meter = (j) => (j.persen > 100 ? '<span class="status er">Terlambat</span>' : `<div class="meter ${j.persen >= 75 ? 'wa' : ''}"><i data-p="${j.persen}"></i><span class="angka">${n(j.persen)}%</span></div>`);
      el.innerHTML = `${ringkas([[n(total('berjalan')), 'Pekerjaan berjalan', '', 'h'], [n(total('mendekati')), 'Mendekati batas', 'Sudah memakai 75% waktunya', '', total('mendekati')], [n(total('terlambat')), 'Terlambat', total('terlambat') ? 'Perlu ditindaklanjuti' : 'Tidak ada', '', total('terlambat')], [usai ? persen(total('tepat'), usai) : 'Belum ada', 'Selesai tepat waktu', `${n(total('tepat'))} dari ${n(usai)} pekerjaan`]])}
        <section class="panel"><h2>Target dan capaian</h2>${tabel(['Pekerjaan', 'Target', '#Berjalan', '#Terlambat', '#Selesai tepat waktu', '#Selesai terlambat', ...(boleh('sla.atur') ? [''] : [])], d.target.map((t) => [`${esc(t.nama)}<small>${esc(t.dasar)}</small>`, target(t), `${n(t.berjalan)}${t.mendekati ? `<small>${n(t.mendekati)} mendekati batas</small>` : ''}`, t.terlambat ? `<span class="putus">${n(t.terlambat)}</span>` : '0', n(t.tepat), n(t.lewat), ...(boleh('sla.atur') ? [t.satuan === 'JADWAL' ? '' : `<button type="button" class="kedua" data-ubah="${esc(t.kode)}">Ubah target</button>`] : [])]), '')}</section>
        <section class="panel"><h2>Pekerjaan berjalan</h2>${tabel(['Pekerjaan', 'Objek', 'Penanggung jawab', 'Batas', 'Waktu terpakai'], d.jam.map((j) => [esc(j.nama), `<span class="angka">${esc(j.objek.replace(/^\d+:/, ''))}</span>`, esc(j.lembaga), jam(j.batas), meter(j)]), 'Tidak ada pekerjaan yang sedang dihitung.')}${d.jam.length === 50 ? '<p class="kecil redup">Menampilkan 50 pekerjaan dengan batas paling dekat.</p>' : ''}</section>`;
      el.querySelectorAll('.meter i').forEach((i) => { i.style.setProperty('--p', i.dataset.p + '%'); });
      el.querySelectorAll('[data-ubah]').forEach((b) => { const t = d.target.find((x) => x.kode === b.dataset.ubah); b.onclick = () => tanya({ judul: `Ubah target: ${esc(t.nama)}`, isi: `<p>Target baru hanya berlaku untuk pekerjaan yang mulai setelah ini.</p>${isian('nilai', { JAM: 'Jumlah jam', JAM_ESOK: 'Pukul berapa esok harinya' }[t.satuan] ?? 'Jumlah hari kerja', `inputmode="numeric" value="${t.nilai}"`)}`, tombol: 'Simpan target', kirim: async (D) => { await api('/sla/' + t.kode, { nilai: Number($('#nilai').value) }); D.close(); await muat(); } }); });
    };
  });
}

/* ---------- akun dan peran ---------- */
function halAkun() {
  let t = 0;
  halaman(`<div><h1>Akun petugas</h1><p class="redup">Admin lembaga mengusulkan akun, lalu pimpinan lembaganya menyetujui sebelum akun bisa dipakai.</p></div>${boleh('akun.usul') ? '<button type="button" id="usul">Usulkan akun</button>' : ''}`, async () => {
    const d = await api('/akun'), saring = [['Semua', () => true], ['Menunggu persetujuan', (a) => a.status === 'DIUSULKAN'], ['Aktif', (a) => a.status === 'AKTIF'], ['Ditolak atau dicabut', (a) => ['DITOLAK', 'DICABUT'].includes(a.status)]];
    return (el, muat) => {
      el.innerHTML = `${tab(saring.map(([nama, f]) => [nama, d.baris.filter(f).length]), t)}<section class="panel"><h2>${saring[t][0]}</h2>${tabel(['Nama', 'Peran', 'Lembaga', 'Status', ''], d.baris.filter(saring[t][1]).map((a) => [`${esc(a.nama)}<small>${esc(a.username)}</small>`, esc(a.peran), esc(a.lembaga), status(a.status, AKUN[a.status]),
        a.status === 'DIUSULKAN' && boleh('akun.putus') ? `<span class="sebaris"><button type="button" data-ya="${a.id}">Setujui</button><button type="button" class="bahaya" data-tidak="${a.id}">Tolak</button></span>` : a.status === 'AKTIF' && boleh('akun.usul') && !a.bawaan && a.id !== S.pengguna.id ? `<button type="button" class="bahaya" data-cabut="${a.id}">Cabut</button>` : '']), 'Tidak ada akun di sini.')}</section>`;
      el.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { t = Number(b.dataset.tab); muat(); }; });
      el.querySelectorAll('[data-ya]').forEach((b) => { b.onclick = () => kerjakan(b, $('#galat'), async () => { await api(`/akun/${b.dataset.ya}/putus`, { setuju: true }); kabari('Akun aktif'); await muat(); }); });
      const beralasan = (k, judul, tombol, kirim) => el.querySelectorAll(`[data-${k}]`).forEach((b) => { b.onclick = () => tanya({ judul, isi: isian('alasan', 'Alasan'), tombol, bahaya: true, kirim: async (D) => { await kirim(b.dataset[k], $('#alasan').value); D.close(); await muat(); } }); });
      beralasan('tidak', 'Tolak usulan akun', 'Tolak usulan', (id, alasan) => api(`/akun/${id}/putus`, { setuju: false, alasan }));
      beralasan('cabut', 'Cabut akun', 'Cabut akun', (id, alasan) => api(`/akun/${id}/cabut`, { alasan }));
      if ($('#usul')) $('#usul').onclick = () => tanya({ judul: 'Usulkan akun', tombol: 'Kirim usulan', isi: `${isian('namaA', 'Nama petugas')}${isian('userA', 'Nama pengguna', 'autocapitalize="none" autocomplete="off"')}<div><label for="peranA">Peran</label><select id="peranA">${d.pilihan.map((p) => `<option value="${esc(p.kode)}">${esc(p.nama)}</option>`).join('')}</select></div>`, kirim: async () => {
        const r = await api('/akun', { nama: $('#namaA').value, username: $('#userA').value, peran: $('#peranA').value });
        bukaDialog(`<div class="susun">${judulDialog('Usulan terkirim')}<p>Berikan kata sandi ini kepada pemilik akun. Kata sandi hanya ditampilkan sekali dan baru berlaku setelah pimpinan menyetujui.</p><dl><dt>Nama pengguna</dt><dd>${esc(r.username)}</dd><dt>Kata sandi</dt><dd><code>${esc(r.sandi)}</code></dd></dl><div class="tindakan"><button type="button" class="kedua" id="tutup">Tutup</button></div></div>`); await muat();
      } });
    };
  });
}
function halPeran() {
  halaman('<div><h1>Peran dan hak</h1><p class="redup">Server menolak setiap tindakan yang tidak tertulis di sini, dan penolakannya masuk jejak audit.</p></div>', async () => {
    const d = await api('/peran');
    const ket = (p) => (p.hak.length ? `<div class="hak">${p.hak.map((h) => `<span class="cip">${esc(h)}</span>`).join('')}</div>` : p.jenis === null ? 'Mendaftar, membayar, dan memantau DAM miliknya lewat nomor porsi dan OTP' : `<span class="redup">${p.tahap > d.tahap ? `Aktif mulai tahap ${p.tahap}` : 'Menunggu pendaftaran mitra'}</span>`);
    const daftar = [['Jemaah', [null]], ...LEMBAGA], sisa = d.peran.filter((p) => !daftar.some(([, j]) => j.includes(p.jenis)));
    return (el) => { el.innerHTML = [...daftar.map(([nama, j]) => [nama, d.peran.filter((p) => j.includes(p.jenis))]), ['Pengelola sistem', sisa]].filter(([, b]) => b.length).map(([nama, b]) => `<section class="panel peranHak"><h2>${nama}</h2>${tabel(['Peran', 'Hak', 'Identitas jemaah'], b.map((p) => [`<b>${esc(p.nama)}</b>`, ket(p), p.jenis === null ? 'Miliknya sendiri' : !p.hak.length ? '' : !p.hak.includes('Melihat pendaftar') ? 'Tidak terlihat' : p.pribadi ? 'Lengkap, kecuali akun demo' : 'Disamarkan']), '')}</section>`).join(''); };
  });
}

addEventListener('hashchange', () => { rute(); $('#isi').focus({ preventScroll: true }); });
$('#bukaMenu').onclick = () => bukaMenu(!$('#sisi').classList.contains('buka'));
$('#bukaMenu').innerHTML = tombolBawah('lainnya', 'Lainnya');
for (const x of ['#menu', '#siapa', '#pintas']) $(x).addEventListener('click', (e) => { if (e.target.closest('a')) bukaMenu(false); });
// Lembar Lainnya tertutup lewat latar gelapnya, tombol Escape, atau saat layar melebar menjadi tampilan desktop.
$('#sisi').addEventListener('click', (e) => { if (e.target === e.currentTarget) bukaMenu(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#dialog').open) bukaMenu(false); });
matchMedia('(max-width:820px)').addEventListener('change', () => bukaMenu(false));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/app/sw.js', { scope: '/app', updateViaCache: 'none' }).catch((e) => console.warn('Service worker tidak terpasang:', e.message));
mulai();
