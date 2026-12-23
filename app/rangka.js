'use strict';
// Rangka bersama: menu samping, bilah atas, navigasi bawah di ponsel, kepala halaman, dan keadaan halaman di alamat.
// Rangka hanya menggambar menu yang diberikan kepadanya. Siapa boleh membuka apa diputuskan app.js, dan dijaga server.
const isi = (h) => { $('#isi').innerHTML = h; };
const PONSEL = matchMedia('(max-width:820px)'), TABLET = matchMedia('(max-width:1180px)');
let pewaktu = null, giliran = 0; // penyegar halaman yang terbuka, dan nomor urut perpindahan halaman
let halKini = ''; // kunci halaman yang sedang terbuka

/* ---------- keadaan halaman di alamat ---------- */
// Tab, saringan, dan nomor halaman ditulis di alamat, misalnya #hewan?tab=SEHAT&hal=2, supaya tidak hilang saat dimuat ulang atau dibagikan.
const bacaParam = () => new URLSearchParams(location.hash.split('?')[1] ?? '');
function simpanParam(x) {
  // Pengguna sudah memilih halaman lain, tetapi perpindahannya belum diproses: jangan timpa alamat barunya.
  const kini = location.hash.slice(1).split(/[?=]/)[0];
  if (kini && kini !== halKini) return;
  const q = new URLSearchParams(Object.entries(x).filter(([, v]) => v !== '' && v !== null && v !== undefined && v !== 1));
  history.replaceState(null, '', `#${halKini}${q.size ? '?' + q : ''}`);
}
// Kata cari ditulis ke alamat hanya kalau berupa nomor. Nama orang tidak, supaya tidak tertinggal di riwayat peramban.
const cariAman = (v) => (/^[a-z]{2,5}\d{0,2}-[\d-]*$/i.test(v) ? v : '');

/* ---------- halaman ---------- */
// Kepala setiap halaman: satu judul, satu keterangan, lalu tindakan di kanan.
const kepala = ({ judul, ket = '', aksi = '' }) => `<div class="kepala"><div><h1 id="judul">${judul}</h1><p class="redup" id="ket">${ket}</p></div>${aksi}</div>`;
// Halaman yang isinya dimuat ulang setelah setiap tindakan. muatIsi mengambil data, lalu mengembalikan fungsi yang menggambar ke el.
function halaman(k, muatIsi) {
  const ini = giliran;
  isi(`${kepala(k)}<p class="salah" id="galat" role="alert"></p><div id="badan">${memuat}</div>`);
  const muat = async () => { try { const h = await muatIsi(); if (ini === giliran) { $('#galat').textContent = ''; h($('#badan'), muat); } } catch (e) { if (ini === giliran) tampilGagal($('#badan'), e, muat); } };
  return muat();
}

/* ---------- menu dan bilah atas ---------- */
// menu: [nama kelompok, [{ k, nama, pendek, href }]]. pintas: urutan kunci untuk navigasi bawah, paling banyak empat yang tampil.
function tampilRangka({ menu, aktif, pintas }) {
  const semua = menu.flatMap(([, b]) => b), utama = pintas.filter((k) => semua.some((x) => x.k === k)).slice(0, 4), kini = (k) => (k === aktif ? 'aria-current="page"' : '');
  halKini = aktif;
  $('#menu').innerHTML = menu.map(([g, b]) => `<section>${g && `<h2>${g}</h2>`}${b.map((x) => `<a href="${x.href}" data-hal="${x.k}" data-tip="${x.nama}" ${kini(x.k)}>${ikon(x.k)}<span>${x.nama}</span></a>`).join('')}</section>`).join('');
  $('#pintas').innerHTML = semua.filter((x) => utama.includes(x.k)).map((x) => `<a href="${x.href}" ${kini(x.k)}>${ikon(x.k)}<span>${x.pendek ?? x.nama}</span></a>`).join('');
  $('#bukaMenu').classList.toggle('kini', !utama.includes(aktif));
  $('#bawah').hidden = false;
  const di = menu.find(([, b]) => b.some((x) => x.k === aktif)), hal = di?.[1].find((x) => x.k === aktif);
  $('#remah').innerHTML = hal ? `${di[0] ? `<span>${di[0]}</span><span aria-hidden="true">/</span>` : ''}<b>${hal.nama}</b>` : '';
  $('#menu [aria-current]')?.scrollIntoView({ block: 'nearest' });
}
// Jumlah pekerjaan yang menunggu di tiap menu: { kunci halaman: jumlah }.
const tandaiMenu = (jumlah) => $('#menu').querySelectorAll('a').forEach((a) => { const j = jumlah[a.dataset.hal]; if (j) a.dataset.jumlah = j > 99 ? '99+' : j; else delete a.dataset.jumlah; });

// Siapa yang sedang masuk. Di desktop menjadi menu di bilah atas, di ponsel langsung tampil di dalam laci menu.
const inisial = (nama) => nama.replace(/&[^;]+;/g, '').split(/\s+/).filter((x) => /^[A-Za-z]/.test(x)).slice(0, 2).map((x) => x[0].toUpperCase()).join('');
const kartuSiapa = ({ nama, ket, aksi }) => {
  const orang = `<span class="inisial" aria-hidden="true">${inisial(nama)}</span><span class="orang"><b>${nama}</b>${ket.map((x) => `<span>${x}</span>`).join('')}</span>`;
  $('#siapa').innerHTML = `<button type="button" id="profil" aria-expanded="false" aria-controls="aksiProfil">${orang}${ikon('bawah', 'mini')}</button><div class="aksi" id="aksiProfil">${aksi}</div>`;
  $('#identitas').innerHTML = orang;
  $('#profil').onclick = () => bukaProfil($('#profil').getAttribute('aria-expanded') !== 'true');
  $('#profil').disabled = PONSEL.matches;
};
function bukaProfil(v) { if (!$('#profil')) return; $('#siapa').classList.toggle('buka', v); $('#profil').setAttribute('aria-expanded', v); }
function tempatkanSiapa() {
  if (PONSEL.matches) $('#identitas').after($('#siapa')); else $('#atas').append($('#siapa'));
  if ($('#profil')) $('#profil').disabled = PONSEL.matches;
}
document.addEventListener('click', (e) => { if (!e.target.closest('#profil')) bukaProfil(false); });
$('#siapa').addEventListener('focusout', (e) => { if (e.relatedTarget && !$('#siapa').contains(e.relatedTarget)) bukaProfil(false); });

// Menu samping bisa dilipat menjadi ikon saja. Pilihannya diingat di perangkat; di tablet awalnya terlipat.
function lipatMenu(v) {
  document.body.classList.toggle('lipat', v);
  const nama = v ? 'Lebarkan menu' : 'Lipat menu';
  $('#lipat').setAttribute('aria-label', nama); $('#lipat').setAttribute('aria-expanded', !v); $('#lipat').dataset.tip = nama;
}
const ingatLipat = (v) => { try { if (v === undefined) return localStorage.getItem('sidam-menu'); localStorage.setItem('sidam-menu', v); } catch { /* penyimpanan peramban dimatikan */ } return null; };
$('#lipat').innerHTML = ikon('lipat');
$('#lipat').onclick = () => { const v = !document.body.classList.contains('lipat'); lipatMenu(v); ingatLipat(v ? 'lipat' : 'lebar'); };
const lipatAwal = () => { const x = ingatLipat(); lipatMenu(x ? x === 'lipat' : TABLET.matches); };
TABLET.addEventListener('change', lipatAwal); lipatAwal();

function bukaMenu(v) {
  const tadi = $('#sisi').classList.contains('buka');
  $('#sisi').classList.toggle('buka', v); $('#bukaMenu').setAttribute('aria-expanded', v);
  for (const x of ['#isi', '#atas', '#bawah']) $(x).inert = v;
  if (v) { $('#laci').scrollTop = 0; $('#laci').focus(); } else if (tadi && $('#laci').contains(document.activeElement)) $('#bukaMenu').focus();
}
$('#bukaMenu').innerHTML = `${ikon('lainnya')}<span>Menu</span>`;
$('#bukaMenu').onclick = () => bukaMenu(true);
for (const x of ['#menu', '#siapa', '#pintas']) $(x).addEventListener('click', (e) => { if (e.target.closest('a')) bukaMenu(false); });
// Laci menu tertutup lewat latar gelapnya, tombol Escape, atau saat layar melebar menjadi tampilan desktop.
$('#sisi').addEventListener('click', (e) => { if (e.target === e.currentTarget) bukaMenu(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { bukaMenu(false); if ($('#siapa').classList.contains('buka')) { bukaProfil(false); $('#profil').focus(); } } });
PONSEL.addEventListener('change', () => { bukaMenu(false); tempatkanSiapa(); });
$('#keIsi').onclick = () => $('#isi').focus();
tempatkanSiapa();
