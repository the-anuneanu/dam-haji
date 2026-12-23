'use strict';
const STATUS = { MENUNGGU_PEMBAYARAN: 'Menunggu pembayaran', LUNAS: 'Lunas', DANA_DITERUSKAN: 'Dana diteruskan', HEWAN_DIALOKASIKAN: 'Hewan dialokasikan', DISEMBELIH: 'Disembelih', DAGING_DISALURKAN: 'Daging disalurkan', DIBATALKAN: 'Dibatalkan' };
const TRF = { DISIAPKAN: 'Menunggu persetujuan', DITOLAK: 'Ditolak', DITRANSFER: 'Ditransfer', DITERIMA: 'Diterima LAZ', DISAHKAN: 'Disahkan LAZ' };
const AKUN = { DIUSULKAN: 'Menunggu persetujuan', AKTIF: 'Aktif', DITOLAK: 'Ditolak', DICABUT: 'Dicabut' };
const AKSI = { DAM_TERDAFTAR: 'Nomor DAM terbit', DAM_DIBATALKAN: 'Pendaftaran dibatalkan', IMPOR_DAFTAR: 'Daftar jemaah diimpor', MASUK: 'Pengguna masuk', PENGGUNA_DIBUAT: 'Akun dibuat', SANDI_DIGANTI: 'Kata sandi diganti', SANDI_DIATUR_ULANG: 'Kata sandi diatur ulang',
  PEMBAYARAN_LUNAS: 'Pembayaran lunas', TRANSFER_DISIAPKAN: 'Transfer disiapkan', TRANSFER_DISETUJUI: 'Transfer disetujui', TRANSFER_DITOLAK: 'Transfer ditolak', DANA_DITERUSKAN: 'Dana diteruskan ke LAZ',
  DANA_DITERIMA: 'Dana diterima LAZ', PENERIMAAN_DISAHKAN: 'Penerimaan disahkan', REKONSILIASI: 'Rekonsiliasi dijalankan', SELISIH_DIJELASKAN: 'Selisih dijelaskan', SELISIH_DISETUJUI: 'Penjelasan selisih disetujui',
  AKUN_DIUSULKAN: 'Akun diusulkan', AKUN_DISETUJUI: 'Akun disetujui', AKUN_DITOLAK: 'Usulan akun ditolak', AKUN_DICABUT: 'Akun dicabut', AKUN_DEMO_DISIAPKAN: 'Akun demo disiapkan', SLA_DIUBAH: 'Target SLA diubah',
  HEWAN_DICATAT: 'Hewan dicatat', SKSH_TERBIT: 'SKSH terbit', SKSH_DITOLAK: 'SKSH ditolak', ALOKASI_DIAJUKAN: 'Alokasi diajukan', ALOKASI_DISETUJUI: 'Alokasi disetujui', ALOKASI_DITOLAK: 'Alokasi ditolak', HEWAN_DIALOKASIKAN: 'Eartag ditautkan ke nomor DAM',
  HEWAN_DITERIMA: 'Hewan diterima di RPH', HEWAN_LAYAK: 'Hewan layak sembelih', HEWAN_DITOLAK_RPH: 'Hewan ditolak di RPH', DATA_DIEKSPOR: 'Daftar jemaah diunduh', PENYEMBELIHAN_DICATAT: 'Penyembelihan dicatat', BUKTI_DILENGKAPI: 'Bukti dilengkapi', BUKTI_DISAHKAN: 'Bukti disahkan', BUKTI_DIKEMBALIKAN: 'Bukti dikembalikan', KARKAS_DICATAT: 'Karkas ditimbang', AKSES: 'Akses', ...AKSI_TAMBAHAN };
const boleh = (h) => S.hak.includes(h);

let S = null; // hasil /saya
let lembaga = null; // penyaring LAZ di dasbor dan jejak audit

// batas: menyerah setelah sekian milidetik, untuk kiriman yang sudah aman tersimpan di ponsel.
async function api(jalur, body, batas) {
  let r;
  try {
    r = await fetch('/api/app' + jalur, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), ...(batas && { signal: AbortSignal.timeout(batas) }) });
  } catch { throw new Error('Tidak bisa menghubungi server. Periksa koneksi internet, lalu coba lagi.'); }
  const d = await r.json().catch(() => ({ galat: 'Jawaban server tidak terbaca. Coba lagi.' }));
  if (!r.ok) { const e = new Error(d.galat); e.status = r.status; if (r.status === 401 && S && jalur !== '/masuk') sesiHabis(); else if (r.status === 403 && S && S.pengguna.id !== null) await periksaSesi(e); throw e; }
  return d;
}
// Sesi yang berakhir: halaman yang sedang dibuka diingat, supaya setelah masuk lagi pengguna kembali ke sana.
const ingatTujuan = () => { if (!/^#(masuk|daftar)?(=|$)/.test(location.hash)) tujuan = location.hash; };
function sesiHabis() {
  ingatTujuan(); S = null; clearInterval(pewaktu); giliran++;
  if ($('#dialog').open) $('#dialog').close();
  tampilMasuk(); kabari('Sesi Anda sudah berakhir. Masuk lagi untuk melanjutkan.', 'er');
}
// Di situs demo, sesi yang berakhir tidak dijawab 401 tetapi menjadi pengunjung tanpa akun, jadi penolakan 403 diperiksa dulu sebabnya.
async function periksaSesi(e) {
  const baru = await fetch('/api/app/saya').then((x) => (x.ok ? x.json() : null)).catch(() => null);
  if (!baru || !S || baru.pengguna.id !== null) return;
  ingatTujuan(); S = baru; e.message = 'Sesi Anda sudah berakhir. Masuk lagi untuk melanjutkan.';
  e.sesi = true; history.replaceState(null, '', location.pathname + '#masuk'); rute(); kabari(e.message, 'er');
}

/* ---------- masuk ---------- */
// Halaman depan: pengunjung memilih dulu siapa dirinya. Jemaah dan amil langsung lanjut, petugas mengisi kata sandi.
const TUGAS = { pelaksana_program: 'Memantau pelaksanaan dan mencatat mustahik', keuangan_laz: 'Mengonfirmasi dana yang diterima', pimpinan_laz: 'Mengesahkan dana dan menyetujui akun', admin_lembaga: 'Mengusulkan akun petugas',
  petugas_bank: 'Menyiapkan transfer ke LAZ', pejabat_otorisasi_bank: 'Menyetujui transfer dan akun', petugas_rekonsiliasi: 'Mencocokkan dana dan menjelaskan selisih', pengawas_kementerian: 'Memantau dana, hewan, dan distribusi', pejabat_penetapan: 'Menetapkan mitra dan penugasan peternak',
  koordinator_wilayah: 'Memeriksa calon mitra dan mencatat hewan', perencana_operator: 'Menugaskan peternak dan mengajukan alokasi', pimpinan_operator: 'Menyetujui alokasi hewan dan akun', dokter_hewan: 'Menyurvei kandang, memeriksa ternak, dan menerbitkan surat sehat (SKSH)', pimpinan_dokter_hewan: 'Menyetujui akun dokter hewan dan menangani kendala', petugas_rph: 'Menerima hewan, menimbang, dan mengemas', pimpinan_rph: 'Menyetujui akun dan koreksi data RPH', pimpinan_logistik: 'Menyetujui akun logistik dan menangani kendala', juleha: 'Menyembelih dan merekam bukti',
  pengawas_mutu_rph: 'Mengesahkan bukti penyembelihan', petugas_gudang: 'Menerima paket dan menyusun surat jalan', petugas_pengiriman: 'Mengantar paket ke mustahik', auditor: 'Memeriksa data dan jejak audit', admin_platform: 'Mengatur SLA dan melihat akun' };
const LEMBAGA = [['LAZ', ['LAZ']], ['Bank', ['BANK']], ['Kementerian dan auditor', ['KEMENTERIAN', 'AUDITOR']], ['Operator, peternak, dan dokter hewan', ['OPERATOR', 'PETERNAK', 'DOKTER_HEWAN']], ['RPH', ['RPH']], ['Logistik', ['LOGISTIK']]];
const TANPA_AKUN = { jemaah: ['Jemaah', 'Mendaftar, membayar, dan memantau DAM sendiri'], amil: ['Amil', 'Mendaftarkan jemaah dan melihat pendaftar'], peternak: ['Peternak', 'Mendaftar sebagai mitra dan menjawab pesanan hewan'] };
const awalTanpaAkun = (x) => (x === 'peternak' ? 'mitra' : `daftar=${x}`);
let tujuan = ''; // halaman yang diminta sebelum masuk, misalnya dari QR di label paket
const depan = (h) => { document.body.classList.add('depan'); isi(`<div class="merek"><span class="logo" aria-hidden="true">${ikon('centang')}</span><span>SiDAM Haji</span>${$('#kaki .ling').outerHTML}</div>${h}`); };
function tampilMasuk(pilihan) {
  clearInterval(pewaktu); masukMitra = null; // peternak yang ditinggalkan harus membuktikan nomor HP-nya lagi
  if (!S) { ingatTujuan(); for (const x of ['#menu', '#siapa', '#identitas']) $(x).innerHTML = ''; }
  const a = S?.pengguna.id === null ? S.akun_demo.find((x) => x.username === pilihan) : null;
  if (S && !a && pilihan !== 'akun') return pilihPengguna();
  depan(`<form class="masuk langkah" novalidate><h1>Masuk ${a ? `sebagai ${esc(a.peran)}` : 'petugas'}</h1>${a ? `<p class="kecil redup">${esc(a.lembaga)} · akun demo</p>` : ''}
    <div><label for="un">Nama pengguna</label><input id="un" autocomplete="username" autocapitalize="none" required ${a ? `readonly value="${esc(a.username)}"` : ''}></div>
    <div class="sandi"><label for="ks">Kata sandi</label><input id="ks" type="password" autocomplete="current-password" required><button type="button" class="tautan" id="lihatSandi" aria-pressed="false">Tampilkan</button></div>
    <p class="salah" role="alert"></p><button>Masuk</button>${S ? '<p class="kecil"><a href="#masuk">Kembali ke pilihan pengguna</a></p>' : ''}</form>`);
  $('#lihatSandi').onclick = (e) => { const lihat = $('#ks').type === 'password'; $('#ks').type = lihat ? 'text' : 'password'; e.target.textContent = lihat ? 'Sembunyikan' : 'Tampilkan'; e.target.setAttribute('aria-pressed', lihat); };
  $(a ? '#ks' : '#un').focus();
  $('form.masuk').onsubmit = (e) => { e.preventDefault(); if (periksaForm($('form.masuk'))) kerjakan($('.masuk button:not([type])'), $('.masuk .salah'), async () => { await api('/masuk', { username: $('#un').value, sandi: $('#ks').value }); history.replaceState(null, '', location.pathname + tujuan); tujuan = ''; await mulai(); }); };
}
function pilihPengguna() {
  const u = S.pengguna, ganti = u.id !== null, sisa = S.akun_demo.filter((a) => !LEMBAGA.some(([, j]) => j.includes(a.jenis)));
  const kartu = (nilai, nama, ket, kini) => `<button type="button" class="kartuPilih" data-pilih="${esc(nilai)}" ${kini ? 'aria-current="true"' : ''}><b>${esc(nama)}</b><span>${kini ? 'Sedang dipakai' : esc(ket)}</span></button>`;
  const kelompok = (nama, isiK) => `<section><h2>${nama}</h2><div class="pilihan">${isiK}</div></section>`;
  depan(`${kepala({ judul: 'Masuk sebagai siapa?', ket: ganti ? 'Pilih pengguna lain. Selama sesi demo ini masih berjalan, kata sandi tidak diminta lagi.' : 'Jemaah, amil, dan peternak langsung lanjut tanpa akun. Petugas memilih perannya, lalu mengisi kata sandi.', aksi: ganti ? `<a class="tombol" href="#">Kembali sebagai ${esc(u.peran_nama)}</a>` : '' })}<p class="salah" id="galat" role="alert"></p>
    <div class="pengguna">${kelompok('Tanpa akun', Object.entries(TANPA_AKUN).map(([k, [nama, ket]]) => kartu(k, nama, ket)).join(''))}
    ${[...LEMBAGA.map(([nama, j]) => [nama, S.akun_demo.filter((a) => j.includes(a.jenis))]), ['Pengelola sistem', sisa]].filter(([, b]) => b.length).map(([nama, b]) => kelompok(nama, b.map((a) => kartu(a.username, a.peran, TUGAS[a.kode] ?? a.lembaga, a.username === u.username)).join(''))).join('')}</div>
    ${S.akun_demo.length ? '' : '<p class="catatan">Akun demo petugas belum tersedia di situs ini. Hubungi pengelola SiDAM untuk mengaktifkannya.</p>'}<p class="kecil">Punya akun petugas sendiri? <a href="#masuk=akun">Masuk dengan nama pengguna</a></p>`);
  document.querySelectorAll('[data-pilih]').forEach((b) => { b.onclick = () => {
    const x = b.dataset.pilih;
    if (!ganti) { location.hash = TANPA_AKUN[x] ? awalTanpaAkun(x) : `masuk=${x}`; return; }
    if (x === u.username) { location.hash = ''; return; }
    kerjakan(b, $('#galat'), async () => {
      if (TANPA_AKUN[x]) await api('/keluar', {}); else await api('/demo/ganti', { username: x });
      history.replaceState(null, '', location.pathname + (TANPA_AKUN[x] ? `#${awalTanpaAkun(x)}` : '')); await mulai();
    });
  }; });
}

/* ---------- rangka ---------- */
// Menu mengikuti hak peran. Ini hanya kenyamanan: pembatas yang sebenarnya ada di server.
const HALAMAN = {
  daftar: ['Pendaftaran DAM', () => halDaftar(), 'dam.daftar'], dasbor: ['Dasbor', () => halDasbor(), 'dam.lihat', 'hewan.lihat', 'distribusi.lihat'], jemaah: ['Data Jemaah', () => halJemaah(), 'dam.lihat'], mitra: ['Pendaftaran Mitra', () => halMitra(), 'mitra.daftar'], peternak: ['Data Peternak', () => halPeternak(), 'mitra.lihat'], dana: ['Dana ke LAZ', () => halDana(), 'dana.lihat'],
  rekon: ['Rekonsiliasi', () => halRekon(), 'rekon.lihat'], penugasan: ['Penugasan Peternak', () => halPenugasan(), 'mitra.lihat'], hewan: ['Hewan', () => halHewan(), 'hewan.lihat'], alokasi: ['Alokasi Hewan', () => halAlokasi(), 'hewan.lihat'], sembelih: ['Penyembelihan', () => halSembelih(), 'hewan.lihat'],
  paket: ['Paket Daging', (x) => halPaket(x), 'distribusi.lihat'], kirim: ['Penyaluran Mustahik', () => halKirim(), 'gudang.masuk', 'paket.serah', 'mustahik.catat'], mustahik: ['Data Mustahik', () => halMustahik(), 'mustahik.catat'],
  unggah: ['Unggah Dokumentasi', () => halUnggah(), 'lampiran.unggah', 'kendala.lapor'], lapangan: ['Kerja Lapangan', () => halLapangan(), 'kendala.lapor'], kendala: ['Laporan Kendala', () => halKendala(), 'kendala.lihat'], koreksi: ['Koreksi Data', () => halKoreksi(), 'koreksi.lihat'], rekap: ['Rekap Harian', () => halRekap(), 'rekap.lihat'],
  sla: ['SLA', () => halSla(), 'sla.lihat'], akun: ['Akun Petugas', () => halAkun(), 'akun.lihat'],
  peran: ['Peran dan Hak Akses', () => halPeran(), 'peran.lihat'], audit: ['Jejak Audit', () => halAudit(), 'audit.lihat'], 'contoh-jemaah': ['Contoh Layar Jemaah', () => halContohJemaah()], masuk: ['Masuk', (x) => tampilMasuk(x)],
};
// Pengelompokan menu; halaman yang tidak disebut di sini masuk ke Lainnya.
const KELOMPOK = { Ringkasan: ['dasbor', 'unggah'], 'Data Utama': ['daftar', 'jemaah', 'mitra', 'peternak'], Keuangan: ['dana', 'rekon'], Pelaksanaan: ['penugasan', 'hewan', 'alokasi', 'sembelih'], Distribusi: ['paket', 'kirim', 'mustahik'], Lapangan: ['lapangan', 'kendala', 'koreksi', 'rekap'], Pengawasan: ['sla', 'audit'], Pengaturan: ['akun', 'peran'], Lainnya: [] };
const terbuka = (h) => (h === 'masuk' ? S.pengguna.id === null || S.pengguna.demo : h === 'contoh-jemaah' ? S.pengguna.id === null : HALAMAN[h].slice(2).some(boleh));
// Tanpa akun, menu mengikuti pilihan jemaah atau amil di halaman depan.
const MENU_TANPA_AKUN = { jemaah: ['daftar', 'contoh-jemaah'], amil: ['daftar', 'dasbor', 'jemaah', 'audit'], peternak: ['mitra'] };
// Navigasi bawah di ponsel: paling banyak empat halaman, dipilih menurut urutan ini. Semuanya ada di laci menu.
const PINTAS = ['daftar', 'mitra', 'dasbor', 'unggah', 'kirim', 'mustahik', 'lapangan', 'dana', 'jemaah', 'hewan', 'sembelih', 'paket', 'rekon', 'alokasi', 'penugasan', 'peternak', 'akun', 'kendala', 'sla', 'audit', 'koreksi', 'rekap', 'peran', 'contoh-jemaah'];
const NAMA_PENDEK = { daftar: 'Daftar', jemaah: 'Jemaah', mitra: 'Mitra', peternak: 'Peternak', penugasan: 'Tugas', dana: 'Dana', rekon: 'Rekon', alokasi: 'Alokasi', sembelih: 'Sembelih', paket: 'Paket', kirim: 'Salur', mustahik: 'Mustahik', akun: 'Akun', peran: 'Peran', audit: 'Audit', unggah: 'Unggah', lapangan: 'Lapangan', kendala: 'Kendala', koreksi: 'Koreksi', rekap: 'Rekap', 'contoh-jemaah': 'Contoh' };
function rute() {
  if (!S) return;
  clearInterval(pewaktu); giliran++;
  const ada = Object.keys(HALAMAN).filter(terbuka);
  const [tuju, isian] = location.hash.slice(1).split('?')[0].split('='); // #paket=NOMOR dari QR di label paket
  const tanpaAkun = S.pengguna.id === null, h = ada.includes(tuju) ? tuju : tanpaAkun ? 'masuk' : tuju ? '' : S.luring ? 'lapangan' : ada[0];
  if (tanpaAkun && h !== tuju && HALAMAN[tuju]) tujuan = location.hash;
  if (tanpaAkun && h !== 'masuk') { tujuan = ''; kanal = TANPA_AKUN[isian] ? isian : MENU_TANPA_AKUN[kanal].includes(h) ? kanal : Object.keys(MENU_TANPA_AKUN).find((k) => MENU_TANPA_AKUN[k].includes(h)); }
  document.body.classList.remove('depan'); tampilSiapa();
  const kelompok = (k) => Object.keys(KELOMPOK).find((g) => KELOMPOK[g].includes(k)) ?? 'Lainnya';
  const tampak = ada.filter((k) => k !== 'masuk' && (!tanpaAkun || MENU_TANPA_AKUN[kanal].includes(k))), tautan = (k) => `#${k}${tanpaAkun && k === 'daftar' ? `=${kanal}` : ''}`;
  tampilRangka({ aktif: h, pintas: PINTAS, menu: Object.keys(KELOMPOK).map((g) => [g, tampak.filter((k) => kelompok(k) === g).map((k) => ({ k, nama: HALAMAN[k][0], pendek: NAMA_PENDEK[k], href: tautan(k) }))]).filter(([, b]) => b.length) });
  bukaMenu(false); if ($('#dialog').open) $('#dialog').close();
  if ($('#yakin')?.open) $('#yakin').close();
  if (h !== 'masuk') { siapkanCari(tampak); muatTugas(); }
  document.title = (h ? HALAMAN[h][0] : 'Halaman tidak bisa dibuka') + ' · SiDAM Haji';
  if (h) HALAMAN[h][1](h === tuju ? isian : undefined); else halTertolak(HALAMAN[tuju]?.[0], ada[0]);
  scrollTo(0, 0);
}
// Alamat yang salah dan halaman milik peran lain dijelaskan, tidak diam-diam diganti dasbor.
function halTertolak(nama, awal) {
  isi(`<h1 class="sembunyi">Halaman tidak bisa dibuka</h1><section class="panel">${nihil(nama ? `<b>${nama}</b> bukan untuk peran ${esc(S.pengguna.peran_nama)}. Kalau Anda memang perlu membukanya, minta admin lembaga Anda mengusulkan peran yang sesuai.` : 'Alamat halaman ini tidak dikenal. Periksa lagi tautannya, atau pilih halaman dari menu.', { gambar: nama ? 'terkunci' : 'cari', aksi: `<a class="tombol" href="#${awal}">Buka ${HALAMAN[awal][0]}</a>` })}</section>`);
}
// Pencarian di bilah atas. Bentuk nomornya menentukan halaman tujuan; selain itu dicari sebagai nama atau nomor DAM di data jemaah.
function siapkanCari(ada) {
  const bisa = ['jemaah', 'hewan', 'paket'].filter((h) => ada.includes(h)), f = $('#cariGlobal'), q = $('#qg');
  f.hidden = $('#bukaCari').hidden = !bisa.length;
  if (!bisa.length) return;
  const buka = $('#bukaCari'), tukar = (ya) => {
    $('#atas').classList.toggle('cari-buka', ya); buka.setAttribute('aria-expanded', ya);
    buka.innerHTML = ikon(ya ? 'silang' : 'cari'); buka.setAttribute('aria-label', ya ? 'Tutup pencarian' : 'Buka pencarian');
  };
  tukar(false);
  buka.onclick = () => { const ya = !$('#atas').classList.contains('cari-buka'); tukar(ya); if (ya) q.focus(); };
  q.onkeydown = (e) => { if (e.key === 'Escape' && $('#atas').classList.contains('cari-buka')) { tukar(false); buka.focus(); } };
  const yang = { jemaah: 'nomor DAM, nama', hewan: 'eartag', paket: 'paket' };
  q.placeholder = 'Cari ' + bisa.map((h) => yang[h]).join(', '); q.setAttribute('aria-label', q.placeholder); q.value = '';
  f.onsubmit = (e) => {
    e.preventDefault();
    const v = q.value.trim(), suka = /^et-/i.test(v) ? ['hewan', 'paket'] : /^(pkt|sj)\d*-/i.test(v) ? ['paket'] : /^dam\d*-/i.test(v) ? ['jemaah', 'hewan', 'paket'] : ['jemaah'], hal = [...suka, ...bisa].find((h) => bisa.includes(h));
    if (!v) return q.focus();
    cariAwal = v;
    const alamat = `#${hal}${cariAman(v) ? '?q=' + encodeURIComponent(v) : ''}`;
    tukar(false);
    if (location.hash === alamat) rute(); else location.hash = alamat;
  };
}
function tampilSiapa() {
  const u = S.pengguna;
  if (u.id === null) kartuSiapa({ nama: TANPA_AKUN[kanal][0], ket: ['Tanpa akun'], aksi: `<a href="#masuk" id="gantiPengguna">${ikon('akun')}Ganti pengguna</a>` });
  else kartuSiapa({ nama: esc(u.peran_nama), ket: [`${esc(u.lembaga_nama)} · ${u.demo ? 'akun demo' : esc(u.nama)}`], aksi: `${u.demo ? `<a href="#masuk" id="gantiPengguna">${ikon('akun')}Ganti pengguna</a>` : `<button type="button" id="gantiSandi">${ikon('kunci')}Ganti kata sandi</button>`}<button type="button" id="keluar">${ikon('keluar')}Keluar</button>` });
  // Rekaman yang belum terkirim tetap di ponsel, tetapi hanya terkirim saat akun ini masuk lagi, jadi pengguna diberi tahu dulu.
  const pamit = async (lanjut) => {
    if (S.luring || !navigator.onLine) return kabari('Keluar dan ganti pengguna butuh koneksi internet.', 'er');
    if (!await hitungAntre() || await konfirmasi({ judul: 'Masih ada yang belum terkirim', tombol: 'Tetap keluar', isi: `<p>${n(jumlahAntre)} rekaman masih tersimpan di ponsel ini. Rekaman itu baru terkirim setelah Anda masuk lagi dengan akun yang sama.</p>` })) return lanjut();
  };
  const keluar = async () => { await api('/keluar', {}).catch(() => {}); await hapusBekal(); history.replaceState(null, '', location.pathname); S = null; await mulai(); };
  if ($('#keluar')) $('#keluar').onclick = () => pamit(keluar);
  if ($('#gantiSandi')) $('#gantiSandi').onclick = () => tanya({ judul: 'Ganti kata sandi', tombol: 'Simpan kata sandi', isi: isian('lamaS', 'Kata sandi lama', 'type="password" autocomplete="current-password"') + isian('baruS', 'Kata sandi baru', 'type="password" autocomplete="new-password" minlength="10" maxlength="200"', { ket: 'Minimal 10 karakter.' }), kirim: async (D) => { await api('/saya/sandi', { lama: $('#lamaS').value, baru: $('#baruS').value }); D.close(); kabari('Kata sandi sudah diganti'); } });
}
async function mulai() {
  try { S = await api('/saya'); } catch (e) {
    if (e.status === 401) return tampilMasuk();
    if (!e.status && await mulaiLuring()) return;
    if (!e.status && navigator.serviceWorker?.controller) return location.replace('/app/luring');
    isi(`<h1>Aplikasi belum bisa dipakai</h1><p class="redup">${esc(e.message)}</p><p><button type="button" class="kedua" id="ulang">Coba lagi</button></p>`);
    $('#ulang').onclick = mulai; return;
  }
  lembaga = S.pengguna.laz_id ?? (S.pengguna.id === null ? S.laz[0].id : null);
  rute(); siapkanLapangan();
}

/* ---------- pendaftaran ---------- */
let kanal = 'jemaah';
const urutan = (ke) => `<ol class="urutan" aria-label="Langkah pendaftaran">${['Cari jemaah', 'Verifikasi', 'NIK', 'Pilih LAZ', 'Pernyataan'].map((x, i) => `<li ${i + 1 < ke ? 'class="sudah"' : i + 1 === ke ? 'aria-current="step"' : ''}>${i + 1}. ${x}</li>`).join('')}</ol>`;
const keLangkah = (ke) => { if ($('.urutan')) $('.urutan').outerHTML = urutan(ke); };
function halDaftar() {
  let pilih = null, tunda = null, urut = 0;
  const adaTiruan = S.sumber.some((s) => s.tiruan);
  const contoh = S.contoh.length ? ` Nomor porsi contoh: ${S.contoh.map((p) => `<button type="button" class="tautan angka" data-contoh="${esc(p)}">${esc(p)}</button>`).join(', ')}.` : '';
  isi(`<div class="daftarkan">${kepala({ judul: `Daftar DAM ${n(S.musim.tahun_h).replace('.', '')} H / ${S.musim.tahun_m} M`, ket: 'Cukup nomor porsi atau nama, lalu kode OTP. Tidak perlu membuat akun.' })}
    ${S.sumber.length ? '' : '<p class="catatan">Daftar jemaah belum diimpor di server ini, jadi pencarian belum memberi hasil.</p>'}
    ${adaTiruan ? `<p class="catatan">Demo ini memakai data jemaah tiruan.${contoh}</p>` : ''}
    ${urutan(1)}<div><section class="langkah"><h2>1. Cari jemaah</h2>
      <div class="dua"><div><label for="porsi">Nomor porsi</label><input id="porsi" class="angka" inputmode="numeric" maxlength="14" autocomplete="off" placeholder="10 digit"></div>
      <div><label for="nama">Nama jemaah</label><input id="nama" autocomplete="off" maxlength="80" placeholder="Minimal 3 huruf"></div></div>
      <p class="salah" id="galatCari" role="alert"></p><div id="hasil" aria-live="polite"></div></section>
    <form id="lanjut" novalidate hidden></form></div>
    <aside class="info"><h2>Yang perlu disiapkan</h2><ul><li>Nomor porsi haji, atau nama sesuai daftar</li><li>Nomor HP yang memakai WhatsApp</li><li>NIK 16 digit</li></ul>
      <p class="kecil redup">Isi sampai selesai dalam satu kali buka. Kalau halaman dimuat ulang, verifikasi nomor HP diulang dari awal.</p>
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
        <div class="dua"><div><label for="nik">NIK</label><input id="nik" class="angka" inputmode="numeric" minlength="16" maxlength="20" required autocomplete="off" placeholder="16 digit"></div></div>
        ${S.demo ? '<p class="kecil redup">Demo menerima angka sembarang, jadi jangan isi NIK sungguhan. <button type="button" class="tautan" id="acak">Isi angka contoh</button></p>' : ''}</section>
      <section class="langkah"><div><h2>4. Pilih LAZ</h2><p class="kecil redup">${adaJarak ? `Diurutkan dari kantor terdekat ke ${esc(daerah(j.kab_kota))}. Jaraknya perkiraan antar pusat kab/kota.` : `Jarak dari ${esc(daerah(j.kab_kota))} belum tersedia.`}</p></div>
        <div class="laz" role="radiogroup" aria-label="LAZ pelaksana">${d.laz.map((l, i) => `<label><input type="radio" name="laz" required value="${l.id}" ${d.laz.length === 1 ? 'checked' : ''}><span>${esc(l.nama)}</span>
          <span class="jarak angka">${l.kantor ? (l.kantor.jarak_km ? `± ${n(l.kantor.jarak_km)} km` : 'Di daerah asal') : ''}</span>
          <small>${l.kantor ? `${esc(l.kantor.alamat)}, ${esc(daerah(l.kantor.daerah))}${l.kantor.catatan ? ` (${esc(l.kantor.catatan)})` : ''}` : 'Kantor terdekat belum terdata'}</small></label>`).join('')}</div></section>
      <section class="langkah"><h2>5. Pernyataan</h2><label class="setuju"><input type="checkbox" id="setuju" required><span id="pernyataan">${esc(pernyataan())}</span></label>
        <p class="salah" id="galatDaftar" role="alert"></p><button id="kirim">Daftarkan dan terbitkan nomor DAM</button></section>`;
    if ($('#acak')) $('#acak').onclick = () => { $('#nik').value = '35' + acak(14); f.oninput(); };
    f.onsubmit = (e) => {
      e.preventDefault();
      if (!periksaForm(f)) return;
      const laz = d.laz.find((l) => l.id === Number($('[name=laz]:checked').value)); let jadi = null;
      konfirmasi({ judul: 'Periksa sebelum didaftarkan', tombol: 'Daftarkan', batal: 'Ubah isian', isi: `<p>Setelah nomor DAM terbit, LAZ pelaksana tidak bisa diganti. Kalau salah, pendaftarannya harus dibatalkan lalu diulang.</p><dl><dt>Jemaah</dt><dd>${esc(j.nama)}</dd><dt>Nomor porsi</dt><dd class="angka">${esc(j.porsi)}</dd><dt>NIK</dt><dd class="angka">${esc($('#nik').value)}</dd><dt>LAZ pelaksana</dt><dd>${esc(laz.nama)}</dd><dt>Nominal</dt><dd class="angka">${rp(S.musim.nominal)}</dd></dl>`,
        kirim: async () => { jadi = await api('/dam', { tiket: d.tiket, nik: $('#nik').value, laz_id: laz.id, pernyataan: $('#setuju').checked, kanal }); } }).then((ya) => { if (ya) tampilTerbit(d.tiket, jadi); });
    };
    // Tiga langkah terakhir satu layar, jadi penandanya mengikuti isian yang sudah lengkap.
    f.oninput = () => keLangkah($('#nik').value.replace(/\D/g, '').length !== 16 ? 3 : $('[name=laz]:checked') ? 5 : 4);
    keLangkah(3); $('#nik').focus({ preventScroll: true });
  }
}
// Perjalanan DAM dari sisi jemaah. Langkah yang belum terjadi tidak diberi perkiraan waktu.
function langkahDam(d) {
  const t = d.transfer, h = d.hewan, pk = d.paket ?? [], terima = pk.filter((p) => p.diterima_pada), habis = d.status === 'DAGING_DISALURKAN', l = [['Terdaftar', d.didaftarkan_pada], ['Pembayaran lunas', d.pembayaran?.dibayar_pada], ['Dana diteruskan ke LAZ', t?.diteruskan_pada], ['Dana diterima LAZ', t?.diterima_pada], ...(h && !d.peternak ? [] : [['Peternak ditetapkan', d.peternak?.ditetapkan_pada, d.peternak && `Kandang di ${esc(daerah(d.peternak.kab_kota))}`]]), ['Hewan dialokasikan', h?.dialokasikan_pada, h && `Eartag ${esc(h.eartag)}`], ['Hewan layak sembelih', h?.antemortem_pada], ['Disembelih', h?.waktu, h?.waktu && h.bukti !== 'SAH' ? 'Buktinya masih diperiksa' : ''], ['Bukti penyembelihan sah', h?.bukti === 'SAH' && h.diperiksa_pada], ['Dikemas menjadi 4 paket', pk[0]?.dikemas_pada],
    ['Daging tersalur', habis && terima.map((p) => p.diterima_pada).sort().at(-1), habis ? `${terima.length} paket, ${esc([...new Set(terima.map((p) => p.kab_kota))].join(', '))}` : '', terima.length ? `${terima.length} dari ${pk.length} paket diterima` : ''], ['Sertifikat DAM terbit', d.sertifikat?.terbit_pada, d.sertifikat && esc(d.sertifikat.nomor) + (d.sertifikat.status === 'DITAHAN' ? ' · sedang ditahan' : '')]];
  return tahapan(l);
}
const kotakBayar = (b, nomor) => (!b ? '' : `<section class="langkah bayar"><div><h2>Bayar DAM</h2><p class="kecil redup">Masa pembayaran resmi ${tglPanjang(S.musim.bayar_mulai)} sampai ${tglPanjang(S.musim.bayar_sampai)}.</p></div>
    <dl><dt>Bank</dt><dd>${esc(b.bank)}</dd><dt>Nomor VA</dt><dd class="angka va">${esc(b.va.replace(/(.{4})(?=.)/g, '$1 '))}</dd><dt>Nominal</dt><dd class="angka">${rp(b.nominal)}</dd></dl>
    ${S.bayar_simulasi ? '<p class="catatan">Nomor VA ini contoh. Jangan mentransfer uang ke sana.</p>' : ''}
    ${S.bayar_simulasi ? `<div class="laz" role="radiogroup" aria-label="Cara membayar">${[['LAZ', 'Transfer ke nomor VA di atas. Bank yang ditunjuk menampung dananya sampai diverifikasi.'], ['PELUNASAN', 'DAM ditagih bersama pelunasan ibadah haji, lalu diteruskan ke bank yang sama.']].map(([k, ket], i) => `<label><input type="radio" name="jalur" value="${k}" ${i ? '' : 'checked'}><span>${JALUR[k]}</span><small>${ket}</small></label>`).join('')}</div>` : ''}
    <p class="salah" role="alert"></p>${S.bayar_simulasi ? `<button type="button" id="bayar" data-dam="${esc(nomor)}">Simulasikan pembayaran</button>` : ''}</section>`);
function pasangBayar(tiket) {
  const k = $('#bayar');
  if (k) k.onclick = () => kerjakan(k, $('.bayar .salah'), async () => { const { dam } = await api(`/dam/${k.dataset.dam}/bayar-simulasi`, { tiket, jalur: $('[name=jalur]:checked').value }); tampilStatus({ dam, tiket }); kabari('Pembayaran tercatat lunas'); });
}
const kuitansi = (d) => `<section class="kuitansi"><div class="baris"><h2>Kuitansi pembayaran DAM</h2><b class="angka">${esc(d.nomor.replace('DAM', 'KWT'))}</b></div>
    <dl><dt>Diterima dari</dt><dd>${esc(d.nama)}</dd><dt>Nomor porsi</dt><dd class="angka">${esc(d.porsi)}</dd><dt>Nomor DAM</dt><dd class="angka">${esc(d.nomor)}</dd><dt>Untuk</dt><dd>DAM haji ${S.musim.tahun_h} H, dilaksanakan ${esc(d.laz)}</dd>
    <dt>Nominal</dt><dd class="angka">${rp(d.pembayaran.nominal)}</dd><dt>Dibayar</dt><dd>${waktu(d.pembayaran.dibayar_pada)}</dd><dt>Jalur</dt><dd>${JALUR[d.pembayaran.jalur]}</dd><dt>Bank</dt><dd>${esc(d.pembayaran.bank)}</dd><dt>Referensi</dt><dd class="angka">${esc(d.pembayaran.referensi)}</dd></dl>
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
    ${belum ? `<form class="langkah batal" novalidate><h2>Batalkan pendaftaran</h2><p class="redup">Pendaftaran yang dibatalkan tidak bisa dipulihkan. Jemaah harus mendaftar ulang.</p>${isian('alasan', 'Alasan pembatalan')}<p class="salah" role="alert"></p><button class="bahaya">Batalkan pendaftaran ini</button></form>` : ''}</div>`);
  $('#lagi').onclick = segarkan;
  if ($('#cetak')) $('#cetak').onclick = () => cetak('kuitansi');
  pasangSertifikat();
  pasangBayar(tiket);
  const f = $('form.batal');
  if (f) f.onsubmit = (e) => { e.preventDefault(); if (periksaForm(f)) kerjakan($('button', f), $('.salah', f), async () => { await api(`/dam/${d.nomor}/batal`, { alasan: $('#alasan').value, tiket }); kabari(`${d.nomor} dibatalkan`); await segarkan(); }); };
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
const pilihanLaz = () => (S.pengguna.laz_id ? '' : `<div class="saringLembaga"><label for="saring">Lembaga</label><select id="saring"><option value="">Semua LAZ</option>${S.laz.map((l) => `<option value="${l.id}" ${l.id === lembaga ? 'selected' : ''}>${esc(l.nama)}</option>`).join('')}</select></div>`);
const namaLembaga = () => S.laz.find((l) => l.id === lembaga)?.nama ?? 'Semua LAZ';

/* ---------- jejak audit ---------- */
const kata = (v) => STATUS[v] || TRF[v] || AKUN[v] || HEWAN[v] || BUKTI[v] || BATCH[v] || PAKET[v] || SURAT[v] || SRT[v] || MITRA[v] || TGS[v] || v;
const rinciAudit = (a) => [a.dam, a.objek !== a.dam && a.objek, a.data.username, a.data.nominal && rp(a.data.nominal), a.data.baris && `${n(a.data.baris)} jemaah`, a.data.kurang?.length && `belum ada ${a.data.kurang.map((k) => KURANG[k]).join(' dan ')}`, a.sebelum && a.sesudah && `${kata(a.sebelum)} menjadi ${kata(a.sesudah)}`].filter(Boolean).join(' · ');
function halAudit() {
  const ini = giliran, P = bacaParam(); let baris = [], tunda = null, urut = 0;
  const hariIni = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10), aksi = Object.entries(AKSI).sort((a, b) => a[1].localeCompare(b[1], 'id'));
  isi(`${kepala({ judul: 'Jejak Audit', ket: `Setiap catatan menyimpan ${istilah('Sidik', 'sidik')} catatan sebelumnya. Jika satu catatan lama diubah, rantainya putus. Catatan ini hanya bisa dibaca.`, aksi: pilihanLaz() })}
    <section class="panel"><div class="baris"><p id="rantai" aria-live="polite">Keutuhan rantai belum diperiksa.</p><button type="button" id="periksa" class="kedua">Verifikasi rantai</button></div></section>
    <section class="panel"><div class="alat penuh"><h2>Catatan</h2><form class="saring" id="saringA"><label class="cari"><span class="sembunyi">Cari catatan</span>${ikon('cari')}<input type="search" id="qa" maxlength="60" placeholder="Nomor DAM, objek, atau pelaku" value="${esc(P.get('q'))}"></label>
      <select id="aksiA" aria-label="Saring kejadian"><option value="">Semua kejadian</option>${aksi.map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      <input type="date" id="dariA" aria-label="Dari tanggal" max="${hariIni}" value="${esc(P.get('dari'))}"><span class="redup">sampai</span><input type="date" id="sampaiA" aria-label="Sampai tanggal" max="${hariIni}" value="${esc(P.get('sampai'))}"><button type="button" class="kedua" id="bersihA" hidden>Hapus saringan</button></form></div>
      <p class="salah" id="galat" role="alert"></p><div id="tabel">${memuat}</div><div class="hal" id="hal"></div></section>`);
  $('#aksiA').value = AKSI[P.get('aksi')] ? P.get('aksi') : '';
  const syarat = () => ({ q: $('#qa').value.trim(), aksi: $('#aksiA').value, dari: $('#dariA').value, sampai: $('#sampaiA').value });
  async function muat(lanjut) {
    const u = ++urut, x = syarat(), disaring = Object.values(x).some(Boolean);
    if (x.dari && x.sampai && x.dari > x.sampai) { $('#galat').textContent = 'Tanggal awal harus sebelum tanggal akhir.'; return; }
    try {
      const d = await api(`/audit?${new URLSearchParams({ laz: lembaga ?? '', ...x, ...(lanjut && { sebelum: baris.at(-1).no }) })}`);
      if (ini !== giliran || u !== urut) return;
      baris = lanjut ? baris.concat(d.baris) : d.baris;
      simpanParam({ ...x, q: cariAman(x.q) }); $('#bersihA').hidden = !disaring; $('#galat').textContent = '';
      $('#tabel').innerHTML = tabel(['Waktu', 'Kejadian', 'Rincian', 'Pelaku', ''], baris.map((a) => [jam(a.waktu), `${esc(AKSI[a.aksi] || a.aksi)}${a.hasil === 'DITOLAK' ? ` ${label('er', 'Ditolak server')}` : ''}`, rinciAudit(a) ? `<span class="angka">${esc(rinciAudit(a))}</span>` : '', `${esc(a.aktor)}${a.peran ? `<small>${esc(a.peran)}</small>` : ''}`,
        `<button type="button" class="kedua" data-catatan="${a.no}" aria-label="Rincian catatan nomor ${n(a.no)}">Rincian</button>`]), disaring ? 'Tidak ada catatan yang cocok dengan saringan ini.' : 'Belum ada kejadian untuk lembaga ini.');
      $('#hal').innerHTML = baris.length ? `<span class="total">${n(baris.length)} catatan ditampilkan${d.lagi ? ', masih ada yang lebih lama' : ''}</span>${d.lagi ? '<button type="button" class="kedua">Muat yang lebih lama</button>' : ''}` : '';
      if (d.lagi) $('#hal button').onclick = () => kerjakan($('#hal button'), $('#galat'), () => muat(true));
      tiap($('#tabel'), 'catatan', (v) => rincianCatatan(baris.find((a) => a.no === Number(v))));
    } catch (e) { if (ini === giliran && u === urut) tampilGagal($('#tabel'), e, () => muat()); }
  }
  if ($('#saring')) $('#saring').onchange = (e) => { lembaga = Number(e.target.value) || null; muat(); };
  $('#saringA').onsubmit = (e) => { e.preventDefault(); muat(); };
  $('#qa').oninput = () => { clearTimeout(tunda); tunda = setTimeout(() => { if (ini === giliran) muat(); }, 300); };
  for (const x of ['#aksiA', '#dariA', '#sampaiA']) $(x).onchange = () => muat();
  $('#bersihA').onclick = () => { $('#saringA').reset(); for (const x of ['#qa', '#aksiA', '#dariA', '#sampaiA']) $(x).value = ''; muat(); };
  $('#periksa').onclick = () => kerjakan($('#periksa'), $('#galat'), async () => {
    const v = await api('/audit/verifikasi');
    if (ini === giliran) $('#rantai').innerHTML = v.utuh ? `<span class="utuh">Rantai utuh.</span> ${n(v.jumlah)} catatan diperiksa, sidik terakhir <code>${esc(v.hash_akhir.slice(0, 16))}…</code>` : `<span class="putus">Rantai putus di catatan nomor ${n(v.rusak_di)}.</span> Catatan itu diubah atau hilang.`;
  });
  muat();
}
function rincianCatatan(a) {
  rincianSamping(`<div class="susun">${judulDialog(`Catatan nomor ${n(a.no)}`, a.hasil === 'DITOLAK' ? label('er', 'Ditolak server') : '')}
    <dl><dt>Kejadian</dt><dd>${esc(AKSI[a.aksi] || a.aksi)}</dd><dt>Waktu server</dt><dd>${waktu(a.waktu)}</dd><dt>Pelaku</dt><dd>${esc(a.aktor)}</dd>${a.peran ? `<dt>Peran</dt><dd>${esc(a.peran)}</dd>` : ''}${a.dam ? `<dt>Nomor DAM</dt><dd class="angka">${esc(a.dam)}</dd>` : ''}${a.objek && a.objek !== a.dam ? `<dt>Objek</dt><dd class="angka">${esc(a.objek)}</dd>` : ''}
    ${a.sebelum || a.sesudah ? `<dt>Perubahan</dt><dd>${a.sebelum ? `${esc(kata(a.sebelum))} menjadi ` : ''}${esc(kata(a.sesudah ?? ''))}</dd>` : ''}${rinciAudit(a) ? `<dt>Rincian</dt><dd class="angka">${esc(rinciAudit(a))}</dd>` : ''}</dl>
    <div><h3>Rantai catatan</h3><p class="redup">Sidik catatan ini</p><p><code>${esc(a.hash)}</code></p><p class="redup">Sidik catatan sebelumnya</p><p><code>${esc(a.hash_sebelum)}</code></p></div>
    <div class="tindakan"><button type="button" class="kedua" id="tutup">Tutup</button></div></div>`);
}

/* ---------- dana ---------- */
const selisihRp = (v) => (v ? `<span class="putus angka">${v > 0 ? '+' : '−'}${rp(Math.abs(v))}</span>` : '<span class="angka">Rp0</span>');

function halDana() {
  const laz = S.pengguna.jenis === 'LAZ';
  halaman({ judul: 'Dana ke LAZ', ket: `${laz ? esc(S.pengguna.lembaga_nama) + ' · petugas' : 'Petugas'} yang menyiapkan atau mengonfirmasi dana selalu berbeda dari yang menyetujuinya.` }, async () => {
    const d = await api('/transfer');
    const jumlah = (k) => d.siap.reduce((a, x) => a + Number(x[k]), 0);
    const kartu = (st, nama, ket) => { const p = d.per_status[st]; return [n(p?.n ?? 0), nama, p ? rp(p.nominal) : ket]; };
    return (el, muat) => {
      el.innerHTML = `${ringkas([[rp(jumlah('nominal')), 'Belum diteruskan', `${n(jumlah('jumlah'))} jemaah lunas`], kartu('DISIAPKAN', 'Menunggu persetujuan bank', 'Tidak ada'), kartu('DITRANSFER', 'Menunggu konfirmasi LAZ', 'Tidak ada'), kartu('DITERIMA', 'Menunggu pengesahan LAZ', 'Tidak ada'), kartu('DISAHKAN', 'Transfer disahkan', 'Belum ada')])}${d.sebelum_jadwal ? `<p class="catatan">Jadwal transfer resmi ${tglPanjang(d.jadwal)}. Transfer yang dijalankan sebelum itu ditandai sebagai simulasi di jejak audit.</p>` : ''}
        ${d.jalur.length ? `<section class="panel"><h2>Pembayaran menurut jalur</h2>${tabel(['Jalur', '#Jemaah lunas', '#Nominal'], d.jalur.map((x) => [JALUR[x.jalur], n(x.n), rp(x.nominal)]), '')}</section>` : ''}
        <section class="panel"><h2>Dana lunas yang belum diteruskan</h2>${tabel(['LAZ', '#Jemaah', '#Nominal', 'Lunas sejak', ''], d.siap.map((x) => [esc(pendek(x.laz)), n(x.jumlah), rp(x.nominal), jam(x.sejak), boleh('transfer.siapkan') ? `<button type="button" data-siap="${x.laz_id}">Siapkan transfer</button>` : '']), 'Tidak ada dana yang menunggu. Dana muncul di sini setelah jemaah membayar.')}</section>
        <section class="panel"><h2>Transfer</h2>${tabel(['Nomor', 'LAZ', '#Jemaah', '#Nominal', '#Diterima', 'Status'], d.transfer.map((t) => [`<button type="button" class="tautan angka" data-trf="${esc(t.nomor)}">${esc(t.nomor)}</button>`, esc(pendek(t.laz)), n(t.jumlah), rp(t.nominal), t.nominal_diterima === null ? 'Belum' : `${rp(t.nominal_diterima)}${t.selisih ? `<small>Selisih ${selisihRp(t.selisih)}</small>` : ''}`, status(t.status, TRF[t.status])]), 'Belum ada transfer.')}${d.transfer.length >= 100 ? '<p class="kecil redup">Menampilkan 100 transfer. Yang belum selesai selalu tampil lebih dulu.</p>' : ''}</section>`;
      tiap(el, 'siap', (v) => { const x = d.siap.find((y) => y.laz_id === Number(v)); konfirmasi({ judul: 'Siapkan transfer ini?', tombol: 'Siapkan transfer', isi: `<p>Dana seluruh jemaah lunas di LAZ ini digabung menjadi satu transfer, lalu menunggu persetujuan pejabat otorisasi. Uangnya belum berpindah.</p><dl><dt>Untuk</dt><dd>${esc(x.laz)}</dd><dt>Jemaah</dt><dd>${n(x.jumlah)}</dd><dt>Nominal</dt><dd class="angka">${rp(x.nominal)}</dd></dl>`,
        kirim: async () => { const r = await api('/transfer', { laz_id: x.laz_id }); kabari(`${r.nomor} menunggu persetujuan pejabat otorisasi`); await muat(); } }); });
      tiap(el, 'trf', (v) => rincianTransfer(v, muat));
    };
  });
}
async function rincianTransfer(nomor, sesudah, hal = 1) {
  const D = $('#dialog');
  try {
    const { transfer: t, dam, jejak, per_halaman, lampiran } = await api(`/transfer/${nomor}?hal=${hal}`);
    const unggah = [t.referensi && boleh('transfer.siapkan') && ['BUKTI_TRANSFER', 'Unggah bukti transfer', true], t.diterima_pada && boleh('dana.terima') && ['MUTASI', 'Unggah mutasi rekening', true]].filter(Boolean);
    const akhir = Math.ceil(t.jumlah / per_halaman), selesaiSelisih = !t.selisih || (t.setuju_laz_pada && t.setuju_bank_pada);
    const aksi = t.status === 'DISIAPKAN' && boleh('transfer.putus') ? '<button type="button" class="bahaya" id="tolakT">Tolak</button><button type="button" id="setujuT">Setujui transfer</button>'
      : t.status === 'DITRANSFER' && boleh('dana.terima') ? '<button type="button" id="terimaT">Konfirmasi dana diterima</button>'
        : t.status === 'DITERIMA' && boleh('dana.sahkan') && selesaiSelisih ? '<button type="button" id="sahkanT">Sahkan penerimaan</button>' : '';
    rincianSamping(`<div class="susun">${judulDialog(esc(t.nomor), status(t.status, TRF[t.status]))}
      <dl><dt>Dari</dt><dd>${esc(t.bank)}</dd><dt>Untuk</dt><dd>${esc(t.laz)}</dd><dt>Nominal</dt><dd class="angka">${rp(t.nominal)} dari ${n(t.jumlah)} jemaah</dd>
      <dt>Disiapkan</dt><dd>${esc(t.penyiap)}, ${waktu(t.disiapkan_pada)}</dd>
      ${t.pemutus ? `<dt>${t.status === 'DITOLAK' ? 'Ditolak' : 'Disetujui'}</dt><dd>${esc(t.pemutus)}, ${waktu(t.diputus_pada)}</dd>` : ''}${t.alasan_tolak ? `<dt>Alasan</dt><dd>${esc(t.alasan_tolak)}</dd>` : ''}
      ${t.referensi ? `<dt>Referensi</dt><dd class="angka">${esc(t.referensi)}</dd>` : ''}
      ${t.penerima ? `<dt>Diterima</dt><dd><span class="angka">${rp(t.nominal_diterima)}</span> oleh ${esc(t.penerima)}, ${waktu(t.diterima_pada)}</dd><dt>Selisih</dt><dd>${selisihRp(t.selisih)}</dd>` : ''}
      ${t.penjelasan ? `<dt>Penjelasan</dt><dd>${esc(t.penjelasan)}</dd>` : ''}${t.pengesah ? `<dt>Disahkan</dt><dd>${esc(t.pengesah)}, ${waktu(t.disahkan_pada)}</dd>` : ''}</dl>
      ${lampiranHtml(lampiran, unggah)}
      ${t.status === 'DITERIMA' && !selesaiSelisih ? '<p class="catatan">Penerimaan baru bisa disahkan setelah selisihnya dijelaskan petugas rekonsiliasi dan disetujui LAZ serta bank, di halaman Rekonsiliasi.</p>' : ''}
      <div><h3>Jemaah dalam transfer ini</h3>${tabel(['Nomor DAM', 'Jemaah', '#Nominal', 'Status'], dam.map((x) => [`<span class="angka">${esc(x.nomor)}</span>`, `${esc(x.nama)}<small class="angka">${esc(x.porsi)}</small>`, rp(x.nominal), status(x.status, STATUS[x.status])]), '')}
      <div class="hal">${navHal(hal, akhir, t.jumlah, per_halaman)}</div></div>
      <div><h3>Riwayat aktivitas</h3>${jejakHtml(jejak, (a) => `${esc(a.aktor)}, catatan nomor ${n(a.no)}`)}</div>
      <p class="salah" role="alert"></p><div class="tindakan"><button type="button" class="kedua" id="tutup">Tutup</button><span class="sebaris">${aksi}</span></div></div>`);
    pasangLampiran(D, t.nomor, unggah, () => rincianTransfer(nomor, sesudah, hal));
    const usai = (p) => { D.close(); kabari(p); sesudah(); }, pasang = (id, fn) => { const k = $(id, D); if (k) k.onclick = () => fn(k); };
    pasangHal(D, (v) => rincianTransfer(nomor, sesudah, v));
    pasang('#setujuT', () => konfirmasi({ judul: `Setujui ${nomor}?`, tombol: 'Setujui transfer', isi: `<p>Setelah disetujui, dana tercatat ditransfer ke LAZ dan persetujuan ini tidak bisa ditarik.</p><dl><dt>Untuk</dt><dd>${esc(t.laz)}</dd><dt>Jemaah</dt><dd>${n(t.jumlah)}</dd><dt>Nominal</dt><dd class="angka">${rp(t.nominal)}</dd></dl>`, kirim: async () => { await api(`/transfer/${nomor}/putus`, { setuju: true }); usai(`${nomor} disetujui`); } }));
    pasang('#sahkanT', () => konfirmasi({ judul: `Sahkan penerimaan ${nomor}?`, tombol: 'Sahkan penerimaan', isi: `<p>Setelah disahkan, jemaah di transfer ini masuk antrean penugasan peternak. Pengesahan tidak bisa ditarik.</p><dl><dt>Untuk</dt><dd>${esc(t.laz)}</dd><dt>Jemaah</dt><dd>${n(t.jumlah)}</dd><dt>Dana diterima</dt><dd class="angka">${rp(t.nominal_diterima)}</dd></dl>`, kirim: async () => { await api(`/transfer/${nomor}/sahkan`, {}); usai(`Penerimaan ${nomor} disahkan`); } }));
    pasang('#tolakT', () => tanya({ judul: `Tolak ${nomor}`, isi: isian('alasan', 'Alasan penolakan'), tombol: 'Tolak transfer', bahaya: true, kirim: async () => { await api(`/transfer/${nomor}/putus`, { setuju: false, alasan: $('#alasan').value }); usai(`${nomor} ditolak`); } }));
    pasang('#terimaT', () => tanya({ judul: `Konfirmasi ${nomor}`, isi: `<p>Bank mencatat transfer <b class="angka">${rp(t.nominal)}</b>. Isi sesuai mutasi rekening LAZ; perbedaannya otomatis menjadi selisih.</p>${isian('nominalT', 'Nominal yang masuk (rupiah)', `inputmode="numeric" value="${n(t.nominal)}"`)}`, tombol: 'Konfirmasi', kirim: async () => {
      const v = $('#nominalT').value.replace(/[\s.]/g, '');
      const r = await api(`/transfer/${nomor}/terima`, { nominal: /^\d+$/.test(v) ? Number(v) : null }); usai(r.selisih ? 'Dana dicatat dengan selisih' : 'Dana diterima sesuai');
    } }));
  } catch (e) { kabari(e.message, 'er'); }
}

/* ---------- rekonsiliasi ---------- */
function halRekon() {
  halaman({ judul: 'Rekonsiliasi', ket: 'Membandingkan dana yang masuk ke bank, yang diteruskan, dan yang diterima LAZ.', aksi: boleh('rekon.jalankan') ? '<button type="button" id="cocokkan">Cocokkan sekarang</button>' : '' }, async () => {
    const d = await api('/rekonsiliasi');
    return (el, muat) => {
      const pihak = S.pengguna.jenis === 'LAZ' ? 'setuju_laz_pada' : 'setuju_bank_pada';
      const total = (k) => d.baris.reduce((a, b) => a + Number(b[k]), 0), beda = total('selisih'), terbukaS = d.selisih.filter((s) => !s.setuju_laz_pada || !s.setuju_bank_pada).length;
      el.innerHTML = `${ringkas([[rp(total('masuk')), 'Masuk ke bank', `${n(total('jumlah'))} jemaah lunas`], [rp(total('diteruskan')), 'Diteruskan ke LAZ', persen(total('diteruskan'), total('masuk'))], [rp(total('masuk') - total('diteruskan')), 'Belum diteruskan'], [rp(total('diterima')), 'Diterima LAZ', persen(total('diterima'), total('diteruskan'))], [(beda < 0 ? '−' : '') + rp(Math.abs(beda)), 'Selisih penerimaan', terbukaS ? `${n(terbukaS)} belum disepakati` : beda ? 'Sudah disepakati' : 'Tidak ada selisih', '', terbukaS]])}
        <section class="panel"><h2>Per LAZ</h2>${tabel(['LAZ', '#Jemaah lunas', '#Masuk ke bank', '#Belum diteruskan', '#Diteruskan', '#Diterima LAZ', '#Selisih'], d.baris.map((b) => [esc(pendek(b.laz)), n(b.jumlah), ...[b.masuk, b.masuk - b.diteruskan, b.diteruskan, b.diterima].map(rp), selisihRp(b.selisih)]), 'Belum ada pembayaran.')}</section>
        <section class="panel"><h2>Selisih penerimaan</h2>${tabel(['Transfer', 'LAZ', '#Selisih', 'Penjelasan', 'LAZ setuju', 'Bank setuju', ''], d.selisih.map((s) => [`<span class="angka">${esc(s.nomor)}</span>`, esc(pendek(s.laz)), selisihRp(s.nominal), s.penjelasan ? esc(s.penjelasan) : 'Belum dijelaskan', s.setuju_laz_pada ? jam(s.setuju_laz_pada) : 'Belum', s.setuju_bank_pada ? jam(s.setuju_bank_pada) : 'Belum',
          boleh('selisih.jelaskan') && !s.setuju_laz_pada && !s.setuju_bank_pada ? `<button type="button" class="kedua" data-jelas="${s.id}">${s.penjelasan ? 'Ubah penjelasan' : 'Jelaskan'}</button>` : boleh('selisih.setuju') && s.penjelasan && !s[pihak] ? `<button type="button" data-setuju="${s.id}">Setujui penjelasan</button>` : '']), 'Tidak ada selisih.')}</section>
        ${S.pengguna.jenis === 'LAZ' ? '' : `<section class="panel"><h2>Riwayat pencocokan</h2>${tabel(['Waktu', 'Petugas', '#Pembayaran diperiksa', 'Temuan'], d.riwayat.map((r) => [jam(r.pada), esc(r.oleh), n(r.diperiksa), r.janggal.length ? `<ul class="temuan">${r.janggal.slice(0, 20).map((j) => `<li><span class="angka">${esc(j.nomor)}</span>: ${esc(j.sebab)}</li>`).join('')}${r.janggal.length > 20 ? `<li>dan ${n(r.janggal.length - 20)} lainnya</li>` : ''}</ul>` : '<span class="utuh">Semua cocok</span>']), 'Belum pernah dicocokkan.')}</section>`}`;
      if ($('#cocokkan')) $('#cocokkan').onclick = () => kerjakan($('#cocokkan'), $('#galat'), async () => { const r = await api('/rekonsiliasi', {}); kabari(r.janggal ? `${n(r.janggal)} temuan perlu diperiksa` : 'Semua cocok'); await muat(); });
      el.querySelectorAll('[data-jelas]').forEach((b) => { b.onclick = () => tanya({ judul: 'Jelaskan selisih', isi: isian('jelas', 'Penyebab selisih', '', { ket: 'Dibaca LAZ dan bank sebelum menyetujui.' }), tombol: 'Simpan', kirim: async (D) => { await api(`/selisih/${b.dataset.jelas}/jelaskan`, { penjelasan: $('#jelas').value }); D.close(); await muat(); } }); });
      tiap(el, 'setuju', (v) => { const x = d.selisih.find((y) => y.id === Number(v)); konfirmasi({ judul: 'Setujui penjelasan selisih?', tombol: 'Setujui penjelasan', isi: `<p>Setelah LAZ dan bank setuju, selisih ini dianggap selesai dan penerimaannya bisa disahkan.</p><dl><dt>Transfer</dt><dd class="angka">${esc(x.nomor)}</dd><dt>Selisih</dt><dd>${selisihRp(x.nominal)}</dd><dt>Penjelasan</dt><dd>${esc(x.penjelasan)}</dd></dl>`,
        kirim: async () => { await api(`/selisih/${v}/setuju`, {}); kabari('Penjelasan disetujui'); await muat(); } }); });
    };
  });
}

/* ---------- SLA ---------- */
function halSla() {
  halaman({ judul: 'SLA', ket: 'Batas waktu setiap pekerjaan. Jamnya mulai dan berhenti sendiri dari kejadian yang tercatat, jadi tidak ada waktu yang diketik petugas.' }, async () => {
    const d = await api('/sla');
    const target = (t) => (t.satuan === 'JADWAL' ? tglPanjang(t.jadwal) : t.satuan === 'JAM' ? `${n(t.nilai)} jam` : t.satuan === 'JAM_ESOK' ? `Pukul ${String(t.nilai).padStart(2, '0')}.00 esok harinya` : `${n(t.nilai)} hari kerja`);
    return (el, muat) => {
      const total = (k) => d.target.reduce((a, t) => a + Number(t[k]), 0), usai = total('tepat') + total('lewat');
      const meter = (j) => (j.persen > 100 ? '<span class="status er">Terlambat</span>' : `<div class="meter ${j.persen >= 75 ? 'wa' : ''}"><i data-p="${j.persen}"></i><span class="angka">${n(j.persen)}%</span></div>`);
      el.innerHTML = `${ringkas([[n(total('berjalan')), 'Pekerjaan berjalan'], [n(total('mendekati')), 'Mendekati batas', 'Sudah memakai 75% waktunya', '', total('mendekati')], [n(total('terlambat')), 'Terlambat', total('terlambat') ? 'Perlu ditindaklanjuti' : 'Tidak ada', '', total('terlambat')], [usai ? persen(total('tepat'), usai) : 'Belum ada', 'Selesai tepat waktu', `${n(total('tepat'))} dari ${n(usai)} pekerjaan`]])}
        <section class="panel"><h2>Target dan capaian</h2>${tabel(['Pekerjaan', 'Target', '#Berjalan', '#Terlambat', '#Selesai tepat waktu', '#Selesai terlambat', ...(boleh('sla.atur') ? [''] : [])], d.target.map((t) => [`${esc(t.nama)}<small>${esc(t.dasar)}</small>`, target(t), `${n(t.berjalan)}${t.mendekati ? `<small>${n(t.mendekati)} mendekati batas</small>` : ''}`, t.terlambat ? `<span class="putus">${n(t.terlambat)}</span>` : '0', n(t.tepat), n(t.lewat), ...(boleh('sla.atur') ? [t.satuan === 'JADWAL' ? '' : `<button type="button" class="kedua" data-ubah="${esc(t.kode)}">Ubah target</button>`] : [])]), '')}</section>
        <section class="panel"><h2>Pekerjaan berjalan</h2>${tabel(['Pekerjaan', 'Objek', 'Penanggung jawab', 'Batas', 'Waktu terpakai'], d.jam.map((j) => [esc(j.nama), `<span class="angka">${esc(j.objek.replace(/^\d+:/, ''))}</span>`, esc(j.lembaga), jam(j.batas), meter(j)]), 'Tidak ada pekerjaan yang sedang dihitung.')}${d.jam.length === 50 ? '<p class="kecil redup">Menampilkan 50 pekerjaan dengan batas paling dekat.</p>' : ''}</section>`;
      el.querySelectorAll('.meter i').forEach((i) => { i.style.setProperty('--p', i.dataset.p + '%'); });
      el.querySelectorAll('[data-ubah]').forEach((b) => { const t = d.target.find((x) => x.kode === b.dataset.ubah); b.onclick = () => tanya({ judul: `Ubah target: ${esc(t.nama)}`, isi: `<p>Target baru hanya berlaku untuk pekerjaan yang mulai setelah ini.</p>${isian('nilai', { JAM: 'Jumlah jam', JAM_ESOK: 'Pukul berapa esok harinya' }[t.satuan] ?? 'Jumlah hari kerja', `inputmode="numeric" value="${t.nilai}"`)}`, tombol: 'Simpan target', kirim: async (D) => { await api('/sla/' + t.kode, { nilai: Number($('#nilai').value) }); D.close(); await muat(); } }); });
    };
  });
}

/* ---------- akun dan peran ---------- */
function halAkun() {
  const KUNCI = ['', 'DIUSULKAN', 'AKTIF', 'DITOLAK']; let t = Math.max(0, KUNCI.indexOf(bacaParam().get('tab') ?? ''));
  halaman({ judul: 'Akun Petugas', ket: 'Admin lembaga mengusulkan akun, lalu pimpinan lembaganya menyetujui sebelum akun bisa dipakai.', aksi: boleh('akun.usul') ? '<button type="button" id="usul">Usulkan akun</button>' : '' }, async () => {
    const d = await api('/akun'), saring = [['Semua', () => true], ['Menunggu persetujuan', (a) => a.status === 'DIUSULKAN'], ['Aktif', (a) => a.status === 'AKTIF'], ['Ditolak atau dicabut', (a) => ['DITOLAK', 'DICABUT'].includes(a.status)]];
    return (el, muat) => {
      el.innerHTML = `${tab(saring.map(([nama, f]) => [nama, d.baris.filter(f).length]), t)}<section class="panel"><h2>${saring[t][0]}</h2>${tabel(['Nama', 'Peran', 'Lembaga', 'Status', ''], d.baris.filter(saring[t][1]).map((a) => [`${esc(a.nama)}<small>${esc(a.username)}</small>`, esc(a.peran), esc(a.lembaga), status(a.status, AKUN[a.status]),
        a.status === 'DIUSULKAN' && boleh('akun.putus') ? `<span class="sebaris"><button type="button" data-ya="${a.id}">Setujui</button><button type="button" class="bahaya" data-tidak="${a.id}">Tolak</button></span>` : a.status === 'AKTIF' && boleh('akun.usul') && !a.bawaan && a.id !== S.pengguna.id ? `<button type="button" class="bahaya" data-cabut="${a.id}">Cabut</button>` : '']), 'Tidak ada akun di sini.')}</section>`;
      simpanParam({ tab: KUNCI[t] });
      pasangTab(el, (v) => { t = v; muat(); });
      tiap(el, 'ya', (v) => { const a = d.baris.find((x) => x.id === Number(v)); konfirmasi({ judul: 'Aktifkan akun ini?', tombol: 'Setujui akun', isi: `<p>Pemilik akun langsung bisa masuk dan memakai hak perannya.</p><dl><dt>Nama</dt><dd>${esc(a.nama)}</dd><dt>Nama pengguna</dt><dd>${esc(a.username)}</dd><dt>Peran</dt><dd>${esc(a.peran)}</dd><dt>Lembaga</dt><dd>${esc(a.lembaga)}</dd></dl>`, kirim: async () => { await api(`/akun/${v}/putus`, { setuju: true }); kabari('Akun aktif'); await muat(); } }); });
      const beralasan = (k, judul, tombol, akibat, kirim) => el.querySelectorAll(`[data-${k}]`).forEach((b) => { b.onclick = () => tanya({ judul, isi: `<p>${akibat}</p>${isian('alasan', 'Alasan')}`, tombol, bahaya: true, kirim: async (D) => { await kirim(b.dataset[k], $('#alasan').value); D.close(); await muat(); } }); });
      beralasan('tidak', 'Tolak usulan akun', 'Tolak usulan', 'Akun ini tidak akan bisa dipakai. Admin lembaga bisa mengusulkan akun baru.', (id, alasan) => api(`/akun/${id}/putus`, { setuju: false, alasan }));
      beralasan('cabut', 'Cabut akun', 'Cabut akun', 'Pemilik akun langsung keluar dan tidak bisa masuk lagi. Catatan pekerjaannya tetap ada.', (id, alasan) => api(`/akun/${id}/cabut`, { alasan }));
      if ($('#usul')) $('#usul').onclick = () => tanya({ judul: 'Usulkan akun', tombol: 'Kirim usulan', isi: `${isian('namaA', 'Nama petugas')}${isian('userA', 'Nama pengguna', 'autocapitalize="none" autocomplete="off"', { ket: 'Dipakai untuk masuk. Contoh: siti.gudang' })}${isianPilih('peranA', 'Peran', d.pilihan.map((p) => [p.kode, p.nama]))}`, kirim: async () => {
        const r = await api('/akun', { nama: $('#namaA').value, username: $('#userA').value, peran: $('#peranA').value });
        bukaDialog(`<div class="susun">${judulDialog('Usulan terkirim')}<p>Berikan kata sandi ini kepada pemilik akun. Kata sandi hanya ditampilkan sekali dan baru berlaku setelah pimpinan menyetujui.</p><dl><dt>Nama pengguna</dt><dd>${esc(r.username)}</dd><dt>Kata sandi</dt><dd><code>${esc(r.sandi)}</code></dd></dl><div class="tindakan"><button type="button" class="kedua" id="tutup">Tutup</button></div></div>`); await muat();
      } });
    };
  });
}
function halPeran() {
  halaman({ judul: 'Peran dan Hak Akses', ket: 'Server menolak setiap tindakan yang tidak tertulis di sini, dan penolakannya masuk jejak audit.' }, async () => {
    const d = await api('/peran');
    const ket = (p) => (p.hak.length ? `<div class="hak">${p.hak.map((h) => `<span class="status lipat">${esc(h)}</span>`).join('')}</div>` : p.jenis === null ? 'Mendaftar, membayar, dan memantau DAM miliknya lewat nomor porsi dan OTP' : `<span class="redup">${p.tahap > d.tahap ? `Aktif mulai tahap ${p.tahap}` : 'Menunggu pendaftaran mitra'}</span>`);
    const daftar = [['Jemaah', [null]], ...LEMBAGA], sisa = d.peran.filter((p) => !daftar.some(([, j]) => j.includes(p.jenis)));
    return (el) => { el.innerHTML = [...daftar.map(([nama, j]) => [nama, d.peran.filter((p) => j.includes(p.jenis))]), ['Pengelola sistem', sisa]].filter(([, b]) => b.length).map(([nama, b]) => `<section class="panel peranHak"><h2>${nama}</h2>${tabel(['Peran', 'Hak', 'Identitas jemaah'], b.map((p) => [`<b>${esc(p.nama)}</b>`, ket(p), p.jenis === null ? 'Miliknya sendiri' : !p.hak.length ? '' : !p.hak.includes('Melihat pendaftar') ? 'Tidak terlihat' : p.pribadi ? 'Lengkap, kecuali akun demo' : 'Disamarkan']), '')}</section>`).join(''); };
  });
}

addEventListener('hashchange', () => { if (!S) return; rute(); $('#isi').focus({ preventScroll: true }); });
// Service worker dari alamat lama (/app) baru dilepas setelah yang baru aktif, supaya ponsel tidak pernah kehilangan mode tanpa sinyal.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/app/sw.js', { scope: '/', updateViaCache: 'none' }).then(() => navigator.serviceWorker.getRegistrations()).then(async (semua) => {
  const lama = semua.filter((r) => new URL(r.scope).pathname === '/app'), baru = semua.find((r) => new URL(r.scope).pathname === '/');
  if (!lama.length || !baru) return;
  const w = baru.installing ?? baru.waiting;
  if (!baru.active && w) await new Promise((ok) => w.addEventListener('statechange', () => w.state === 'activated' && ok()));
  if (baru.active) await Promise.all(lama.map((r) => r.unregister()));
}).catch((e) => console.warn('Service worker tidak terpasang:', e.message));
mulai();
