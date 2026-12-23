'use strict';
// Rangka bersama: menu samping, bilah atas, navigasi bawah di ponsel, dan kepala halaman.
// Rangka hanya menggambar menu yang diberikan kepadanya. Siapa boleh membuka apa diputuskan app.js, dan dijaga server.
const isi = (h) => { $('#isi').innerHTML = h; };
const PONSEL = matchMedia('(max-width:820px)');
let pewaktu = null, giliran = 0; // penyegar halaman yang terbuka, dan nomor urut perpindahan halaman

// Kepala setiap halaman: satu judul, satu keterangan, lalu tindakan di kanan.
const kepala = ({ judul, ket = '', aksi = '' }) => `<div class="kepala"><div><h1 id="judul">${judul}</h1><p class="redup" id="ket">${ket}</p></div>${aksi}</div>`;
// Halaman yang isinya dimuat ulang setelah setiap tindakan. muatIsi mengambil data, lalu mengembalikan fungsi yang menggambar ke el.
function halaman(k, muatIsi) {
  const ini = giliran;
  isi(`${kepala(k)}<p class="salah" id="galat" role="alert"></p><div id="badan">${memuat}</div>`);
  const muat = async () => { try { const h = await muatIsi(); if (ini === giliran) { $('#galat').textContent = ''; h($('#badan'), muat); } } catch (e) { if (ini === giliran) tampilGagal($('#badan'), e, muat); } };
  return muat();
}

// menu: [nama kelompok, [{ k, nama, pendek, href }]]. pintas: urutan kunci untuk navigasi bawah, paling banyak empat yang tampil.
function tampilRangka({ menu, aktif, pintas }) {
  const semua = menu.flatMap(([, b]) => b), utama = pintas.filter((k) => semua.some((x) => x.k === k)).slice(0, 4), kini = (k) => (k === aktif ? 'aria-current="page"' : '');
  $('#menu').innerHTML = menu.map(([g, b]) => `<section>${g && `<h2>${g}</h2>`}${b.map((x) => `<a href="${x.href}" data-hal="${x.k}" class="${utama.includes(x.k) ? 'dipintas' : ''}" ${kini(x.k)}>${ikon(x.k)}${x.nama}</a>`).join('')}</section>`).join('');
  $('#pintas').innerHTML = semua.filter((x) => utama.includes(x.k)).map((x) => `<a href="${x.href}" ${kini(x.k)}>${ikon(x.k)}<span>${x.pendek ?? x.nama}</span></a>`).join('');
  $('#bukaMenu').classList.toggle('kini', !utama.includes(aktif));
  $('#bawah').hidden = false;
  const di = menu.find(([, b]) => b.some((x) => x.k === aktif)), hal = di?.[1].find((x) => x.k === aktif);
  $('#remah').innerHTML = hal ? `${di[0] ? `<span>${di[0]}</span><span aria-hidden="true">/</span>` : ''}<b>${hal.nama}</b>` : '';
}
// Siapa yang sedang masuk. Di desktop tampil di bilah atas, di ponsel di dalam lembar Lainnya.
const kartuSiapa = ({ nama, ket, aksi }) => { $('#siapa').innerHTML = `<div class="orang"><b>${nama}</b>${ket.map((x) => `<span>${x}</span>`).join('')}</div><div class="aksi">${aksi}</div>`; };
const tempatkanSiapa = () => (PONSEL.matches ? $('#laci').prepend($('#siapa')) : $('#atas').append($('#siapa')));

function bukaMenu(v) {
  const tadi = $('#sisi').classList.contains('buka');
  $('#sisi').classList.toggle('buka', v); $('#bukaMenu').setAttribute('aria-expanded', v); $('#isi').inert = v;
  if (v) { $('#laci').scrollTop = 0; $('#laci').focus(); } else if (tadi && $('#laci').contains(document.activeElement)) $('#bukaMenu').focus();
}
$('#bukaMenu').innerHTML = `${ikon('lainnya')}<span>Lainnya</span>`;
$('#bukaMenu').onclick = () => bukaMenu(!$('#sisi').classList.contains('buka'));
for (const x of ['#menu', '#siapa', '#pintas']) $(x).addEventListener('click', (e) => { if (e.target.closest('a')) bukaMenu(false); });
// Lembar Lainnya tertutup lewat latar gelapnya, tombol Escape, atau saat layar melebar menjadi tampilan desktop.
$('#sisi').addEventListener('click', (e) => { if (e.target === e.currentTarget) bukaMenu(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) bukaMenu(false); });
PONSEL.addEventListener('change', () => { bukaMenu(false); tempatkanSiapa(); });
tempatkanSiapa();
