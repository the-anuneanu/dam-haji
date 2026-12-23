'use strict';
// Komponen bersama SiDAM. Berkas ini tidak mengenal halaman, peran, atau API, jadi bisa dipakai modul mana pun, termasuk halaman publik.
// Setiap komponen adalah fungsi yang mengembalikan HTML. Data dari server atau pengguna WAJIB lewat esc() sebelum masuk ke sini.
// Contoh hidup: /app/komponen (hanya di luar produksi). Panduan: docs/DESAIN.md

/* ---------- dasar dan penulisan angka ---------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const n = (v) => Number(v).toLocaleString('id-ID');
const rp = (v) => 'Rp' + n(v);
const kg = (v) => (v === null || v === undefined ? 'Belum' : v.toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' kg');
const persen = (a, b) => (b ? (a / b * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%' : '0%');
const tgl = (v) => v.split('-').reverse().join('/');
const tglPanjang = (v) => new Date(v + 'T00:00:00Z').toLocaleDateString('id-ID', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
const waktu = (v) => new Date(v).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' WIB';
const jam = (v) => { const [a, b] = waktu(v).split(', '); return `<span class="jam">${a}</span><small class="jam">${b}</small>`; };
const daerah = (v) => v.toLowerCase().replace(/(^|[\s-])\S/g, (c) => c.toUpperCase());

const GAMBAR = {
  daftar: 'M9 4H6a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-3M9 3h6v4H9zM12 11v6M9 14h6', dasbor: 'M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z',
  jemaah: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.5 2.9-6 6.5-6s6.5 2.5 6.5 6M16 4.5a3.5 3.5 0 0 1 0 6.2M18 14.5c2.2.8 3.5 2.9 3.5 5.5', dana: 'M4 7h15a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM4 7l12-3v3M16 13.5h.01',
  rekon: 'M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4', hewan: 'M4 4h8l8 8-8 8-8-8zM8.5 8.5h.01', alokasi: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7L12 7M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7L12 17',
  sembelih: 'M12 3l8 3v6c0 4.5-3.3 7.7-8 9-4.7-1.3-8-4.5-8-9V6zM8.5 12l2.5 2.5 4.5-5', paket: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8', kirim: 'M2 6h12v11H2zM14 10h4l4 4v3h-8M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  mustahik: 'M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', sla: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2', akun: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.5-7 8-7s8 3 8 7',
  peran: 'M8 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h9v4M17 12v3', audit: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01', 'contoh-jemaah': 'M7 3h10v18H7zM11 18h2', lainnya: 'M4 7h16M4 12h16M4 17h16',
};
const ikon = (nama) => `<svg class="ikon" viewBox="0 0 24 24" aria-hidden="true"><path d="${GAMBAR[nama] ?? GAMBAR.lainnya}"/></svg>`;

/* ---------- status ---------- */
// Nada status, sama di semua halaman: ok selesai, in berjalan, wa menunggu tindakan, er bermasalah, nt belum. Status baru cukup didaftarkan di sini.
const NADA = { MENUNGGU_PEMBAYARAN: 'wa', LUNAS: 'in', DANA_DITERUSKAN: 'in', HEWAN_DIALOKASIKAN: 'in', DISEMBELIH: 'ok', DAGING_DISALURKAN: 'ok', DIBATALKAN: 'er', DISIAPKAN: 'wa', DITOLAK: 'er', DITRANSFER: 'in', DITERIMA: 'in', DISAHKAN: 'ok',
  DIUSULKAN: 'wa', AKTIF: 'ok', DICABUT: 'er', TERDAFTAR: 'wa', TIDAK_SEHAT: 'er', SEHAT: 'in', DIAJUKAN: 'wa', DIALOKASIKAN: 'in', LAYAK: 'in', DITOLAK_RPH: 'er', DISETUJUI: 'ok', DITAHAN: 'er', DIKEMBALIKAN: 'er', MENUNGGU: 'wa', SAH: 'ok',
  DIKEMAS: 'in', DI_GUDANG: 'in', DIMUAT: 'wa', DIKIRIM: 'in', KEMBALI: 'wa', SELISIH: 'er', SELISIH_DISETUJUI: 'nt', SELESAI: 'ok', TERBIT: 'ok' };
const status = (kode, nama, nada = NADA[kode] ?? 'nt') => `<span class="status ${esc(kode)} ${nada}">${esc(nama)}</span>`;
// Label tanpa kode status, misalnya "Data contoh" atau "Menyusul".
const label = (nada, nama) => `<span class="status ${nada}">${nama}</span>`;
// Langkah yang sudah dan belum terjadi. baris: [nama, waktu atau kosong, keterangan, teks saat belum].
const tahapan = (baris) => `<ol class="tahapan">${baris.map(([nama, w, ket, belum]) => `<li class="${w ? 'sudah' : ''}"><b>${nama}</b><span>${w ? `${ket ? ket + ' · ' : ''}${waktu(w)}` : belum || 'Belum'}</span></li>`).join('')}</ol>`;

/* ---------- tabel dan angka ringkas ---------- */
const memuat = '<div class="muat" aria-busy="true"><span>Memuat…</span><i></i><i></i></div>';
const kosong = (teks) => `<p class="kosong">${teks}</p>`;
// Kolom berawalan # berisi angka (rata kanan), kolom '' berisi tombol, kolom null berisi kotak centang. Di ponsel setiap baris menjadi kartu.
// Kolom yang kosong di semua baris tidak digambar.
function tabel(kolom, baris, teksKosong) {
  if (!baris.length) return kosong(teksKosong);
  const pakai = kolom.map((k, i) => baris.some((b) => b[i] !== '' && b[i] !== undefined)), utama = kolom.findIndex((k) => k);
  const kelas = kolom.map((k, i) => (k === null ? 'cek' : k === '' ? 'ak' : `${k[0] === '#' ? 'no' : ''}${i === utama ? ' utama' : ''}`)), nama = kolom.map((k) => (k ?? '').replace(/^#/, ''));
  const sel = (b, buat) => b.map((x, i) => (pakai[i] ? buat(x, i) : '')).join('');
  return `<div class="gulir kartu"><table><thead><tr>${sel(kolom, (k, i) => `<th scope="col" class="${kelas[i]}" ${nama[i] ? '' : `aria-label="${k === null ? 'Pilih' : 'Tindakan'}"`}>${nama[i]}</th>`)}</tr></thead><tbody>${baris.map((b) => `<tr>${sel(b, (x, i) => `<td class="${kelas[i]}${x === '' ? ' kosongkan' : ''}" data-l="${esc(nama[i])}"><div>${x}</div></td>`)}</tr>`).join('')}</tbody></table></div>`;
}
// Baris angka ringkas di atas halaman. isi: [nilai, nama, keterangan, kelas, perlu perhatian].
const ringkas = (b) => `<div class="kp">${b.map(([nilai, nama, ket = '', kelas = '', awas]) => `<div class="k ${kelas}"><b class="${awas ? 'merah' : ''}">${nilai}</b><span>${nama}</span><small class="${awas ? 'wr' : ''}">${ket}</small></div>`).join('')}</div>`;
const navHal = (hal, akhir) => (akhir > 1 ? `<button type="button" class="kedua" data-ke="${hal - 1}" ${hal === 1 ? 'disabled' : ''}>Sebelumnya</button><span>Halaman ${n(hal)} dari ${n(akhir)}</span><button type="button" class="kedua" data-ke="${hal + 1}" ${hal === akhir ? 'disabled' : ''}>Berikutnya</button>` : '');
const pasangHal = (el, fn) => tiap(el, 'ke', (v) => fn(Number(v)));
// Tab status dengan jumlahnya: [nama, jumlah]. Lebih dari lima tab menjadi menu pilihan di ponsel. Pasang keduanya dengan pasangTab.
const tab = (daftar, aktif) => `<div class="tab ${daftar.length > 5 ? 'banyak' : ''}" role="group" aria-label="Saring status">${daftar.map(([nama, jumlah], i) => `<button type="button" data-tab="${i}" aria-pressed="${i === aktif}">${nama} <b class="angka">${n(jumlah)}</b></button>`).join('')}</div>${daftar.length > 5 ? `<select class="tabPilih" aria-label="Saring status">${daftar.map(([nama, jumlah], i) => `<option value="${i}" ${i === aktif ? 'selected' : ''}>${nama} (${n(jumlah)})</option>`).join('')}</select>` : ''}`;
function pasangTab(el, fn) {
  tiap(el, 'tab', (v) => fn(Number(v)));
  const s = $('.tabPilih', el); if (s) s.onchange = () => fn(Number(s.value));
}
// Bilah pilih banyak di atas tabel berkotak centang. pasangMassal mengembalikan fungsi yang memberi nilai terpilih.
const bilahMassal = (tombol) => `<div class="sebaris massal"><label><input type="checkbox" id="semua">Pilih semua di halaman ini</label><span class="kecil redup" id="terpilih" role="status"></span>${tombol}</div>`;
const kotakPilih = (nama, nilai) => `<input type="checkbox" name="${nama}" value="${esc(nilai)}" aria-label="Pilih ${esc(nilai)}">`;
function pasangMassal(el, nama, { satuan, ajakan }) {
  const kotak = [...el.querySelectorAll(`[name=${nama}]`)], semua = $('#semua', el), dipilih = () => kotak.filter((k) => k.checked).map((k) => k.value);
  const segar = () => {
    const j = dipilih().length;
    $('#terpilih', el).textContent = j ? `${n(j)} ${satuan} dipilih` : ajakan;
    el.querySelectorAll('.massal button').forEach((b) => { b.disabled = !j; });
    semua.checked = j === kotak.length; semua.indeterminate = j > 0 && j < kotak.length;
  };
  kotak.forEach((k) => { k.onchange = segar; });
  semua.onchange = () => { kotak.forEach((k) => { k.checked = semua.checked; }); segar(); };
  segar();
  return dipilih;
}

/* ---------- formulir ---------- */
// x: atribut tambahan. Semua isian wajib diisi kecuali wajib: false. ket: petunjuk di bawah kolom.
const atribut = (id, { ket, wajib = true } = {}) => `id="${id}" ${wajib ? 'required' : ''} ${ket ? `aria-describedby="${id}-ket"` : ''}`;
const petunjuk = (id, { ket } = {}) => (ket ? `<p class="ket" id="${id}-ket">${ket}</p>` : '');
const isian = (id, nama, x = '', opsi) => `<div><label for="${id}">${nama}</label><input ${atribut(id, opsi)} ${/maxlength/.test(x) ? '' : 'maxlength="300"'} ${x}>${petunjuk(id, opsi)}</div>`;
const isianArea = (id, nama, x = '', opsi) => `<div><label for="${id}">${nama}</label><textarea ${atribut(id, opsi)} ${x}></textarea>${petunjuk(id, opsi)}</div>`;
// daftar: [nilai, nama]. terpilih kosong berarti pilihan pertama.
const isianPilih = (id, nama, daftar, terpilih, opsi) => `<div><label for="${id}">${nama}</label><select ${atribut(id, opsi)}>${daftar.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(terpilih) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>${petunjuk(id, opsi)}</div>`;

const namaKolom = (el) => el.labels?.[0]?.textContent.trim() || el.getAttribute('aria-label') || 'Kolom ini';
function pesanKolom(el) {
  const v = el.validity, nama = namaKolom(el);
  if (v.valueMissing) return el.type === 'checkbox' ? 'Centang dulu untuk melanjutkan.' : el.type === 'radio' ? 'Pilih salah satu.' : el.tagName === 'SELECT' ? `Pilih ${nama.toLowerCase()}.` : `${nama} wajib diisi.`;
  if (v.tooShort) return `${nama} minimal ${el.minLength} karakter.`;
  if (v.rangeUnderflow) return `${nama} paling awal atau paling kecil ${el.type === 'date' ? tglPanjang(el.min) : el.min}.`;
  if (v.rangeOverflow) return `${nama} paling akhir atau paling besar ${el.type === 'date' ? tglPanjang(el.max) : el.max}.`;
  return `${nama} belum sesuai. Periksa lagi isinya.`;
}
// Menandai satu kolom yang salah: garis merah, pesan di bawahnya, dan terhubung bagi pembaca layar. Tandanya hilang saat kolom diubah.
function tandai(el, pesan) {
  lepasTanda(el);
  const p = document.createElement('p'), id = `${el.id || el.name}-salah`;
  p.className = 'salahKolom'; p.id = id; p.textContent = pesan;
  (el.closest('[role=radiogroup], .sebaris, .setuju') ?? el).after(p);
  el.setAttribute('aria-invalid', 'true');
  el.dataset.uraian = el.getAttribute('aria-describedby') ?? '';
  el.setAttribute('aria-describedby', `${id} ${el.dataset.uraian}`.trim());
}
function lepasTanda(el) {
  if (el.getAttribute('aria-invalid') !== 'true') return;
  document.getElementById(`${el.id || el.name}-salah`)?.remove();
  el.removeAttribute('aria-invalid');
  if (el.dataset.uraian) el.setAttribute('aria-describedby', el.dataset.uraian); else el.removeAttribute('aria-describedby');
}
addEventListener('input', (e) => { if (e.target.matches?.('[aria-invalid=true]')) lepasTanda(e.target); else if (e.target.type === 'radio') document.getElementsByName(e.target.name).forEach(lepasTanda); });
// Memeriksa seluruh formulir. Semua yang salah ditandai, lalu fokus pindah ke kolom salah yang pertama. Pakai novalidate di <form>.
function periksaForm(form) {
  const salah = [...form.elements].filter((el, i, semua) => el.willValidate && el.offsetParent && !el.checkValidity() && (el.type !== 'radio' || semua.findIndex((x) => x.name === el.name) === i));
  salah.forEach((el) => tandai(el, pesanKolom(el)));
  salah[0]?.focus();
  return !salah.length;
}
// Galat yang menunjuk satu kolom: throw galatKolom('ekorH', 'Baris 2: ...').
const galatKolom = (id, pesan) => Object.assign(new Error(pesan), { kolom: id });
function kolomDariGalat(e, form) {
  if (e.kolom) return document.getElementById(e.kolom);
  // Isian yang ditolak server (422) di formulir berkolom tunggal pasti menyangkut kolom itu.
  const ada = e.status === 422 && form ? [...form.elements].filter((el) => el.willValidate && el.offsetParent && el.type !== 'submit' && el.tagName !== 'BUTTON') : [];
  return ada.length === 1 ? ada[0] : null;
}
// Menjalankan kerja sambil mengunci tombol. Galat tampil di kolomnya bila diketahui, selain itu di wadah.
async function kerjakan(tombol, wadah, fn) {
  let salah = null;
  tombol.disabled = true; tombol.setAttribute('aria-busy', 'true'); wadah.textContent = '';
  try { await fn(); } catch (e) {
    salah = kolomDariGalat(e, tombol.form) ?? tombol;
    if (salah === tombol) wadah.textContent = e.message; else tandai(salah, e.message);
  } finally { tombol.disabled = false; tombol.removeAttribute('aria-busy'); }
  // Tombol yang terkunci kehilangan fokus, jadi fokus dikembalikan supaya pengguna papan ketik tidak mulai dari atas.
  if (salah?.isConnected && (salah !== tombol || document.activeElement === document.body || document.activeElement.tagName === 'DIALOG')) salah.focus();
}
// Pencarian sambil mengetik. Kolomnya ikut digambar ulang, jadi isian terakhir dan posisi ketiknya dikembalikan.
function cariLangsung(form, kolom, { cari, ketik, sisaKetik, terapkan }) {
  const q = $(kolom); let tunda = null;
  const jalan = () => { clearTimeout(tunda); if (q.isConnected && q.value.trim() !== cari) terapkan(q.value.trim()); };
  $(form).onsubmit = (e) => { e.preventDefault(); jalan(); };
  q.oninput = () => { clearTimeout(tunda); tunda = setTimeout(jalan, 300); };
  if (ketik) { q.value = sisaKetik; q.focus(); q.setSelectionRange(q.value.length, q.value.length); if (q.value.trim() !== cari) tunda = setTimeout(jalan, 300); }
  return false;
}

/* ---------- interaksi ---------- */
// Memasang klik pada setiap [data-kunci] di dalam el. fn menerima nilai data dan tombolnya.
const tiap = (el, kunci, fn) => el.querySelectorAll(`[data-${kunci}]`).forEach((b) => { b.onclick = () => fn(b.getAttribute(`data-${kunci}`), b); });
// Kabar singkat di bawah layar. nada 'er' untuk kegagalan, tampil lebih lama. popover menaruhnya di atas dialog yang terbuka.
function kabari(t, nada = '') {
  const K = $('#kabar');
  K.textContent = t; K.className = nada;
  if (K.showPopover) { if (K.matches(':popover-open')) K.hidePopover(); K.showPopover(); }
  clearTimeout(kabari.t); kabari.t = setTimeout(() => { if (K.hidePopover) K.hidePopover(); K.textContent = ''; }, nada === 'er' ? 7000 : 4000);
}
// Muatan pertama yang gagal diganti pesan dan tombol coba lagi, supaya halaman tidak berhenti di kerangka kosong.
function tampilGagal(wadah, e, ulang) {
  if (!wadah.querySelector('.muat, .gagal')) { $('#galat').textContent = e.message; return; }
  $('#galat').textContent = '';
  wadah.innerHTML = `<section class="panel gagal" role="alert"><h2>Data belum bisa dimuat</h2><p>${esc(e.message)}</p><button type="button" class="kedua">Coba lagi</button></section>`;
  $('button', wadah).onclick = () => { wadah.innerHTML = memuat; ulang(); };
}
const judulDialog = (judul, kanan = '') => `<div class="judul"><h2 class="angka">${judul}</h2>${kanan}</div>`;
const potret = (el) => [...el.querySelectorAll('input, select, textarea')].map((x) => (['checkbox', 'radio'].includes(x.type) ? x.checked : x.value)).join('\n');
// Semua dialog lewat sini: judul di atas, tombol tutup di pojok, tindakan di bawah. Isian yang sudah diubah tidak hilang tanpa ditanya dulu.
// kembali: membuka lagi dialog sebelumnya. kotor: penanda sendiri untuk isi yang bukan kolom, misalnya foto.
function bukaDialog(h, { kembali, kotor } = {}) {
  const D = $('#dialog');
  D.innerHTML = h + '<button type="button" class="silang" aria-label="Tutup dialog">×</button>';
  const judul = $('.judul h2', D);
  if (judul) { judul.id = 'judulDialog'; D.setAttribute('aria-labelledby', 'judulDialog'); }
  if (kembali) { $('.judul', D).insertAdjacentHTML('afterbegin', '<button type="button" class="tautan kembali">Kembali</button>'); $('.kembali', D).onclick = kembali; }
  const awal = potret(D), berubah = kotor ?? (() => potret(D) !== awal);
  const tutup = () => (berubah() ? konfirmasi({ judul: 'Tutup tanpa menyimpan?', isi: '<p>Isian yang sudah dibuat akan hilang.</p>', tombol: 'Tutup tanpa menyimpan', batal: 'Lanjut mengisi', bahaya: true, kirim: () => D.close() }) : D.close());
  D.querySelectorAll('.silang, #tutup').forEach((b) => { b.onclick = tutup; });
  D.oncancel = (e) => { if (e.target === D && berubah()) { e.preventDefault(); tutup(); } };
  if (!D.open) D.showModal();
  D.scrollTop = 0;
  return D;
}
// Formulir kecil di dalam dialog: judul, isi, dan satu tindakan.
function tanya({ judul, isi: h, tombol, bahaya, kirim }) {
  const D = bukaDialog(`<form novalidate>${judulDialog(judul)}${h}<p class="salah" role="alert"></p><div class="tindakan"><button type="button" class="kedua" id="tutup">Batal</button><button ${bahaya ? 'class="bahaya"' : ''}>${tombol}</button></div></form>`), f = $('form', D);
  f.onsubmit = (e) => { e.preventDefault(); if (periksaForm(f)) kerjakan($('button:not([type])', f), $('.salah', f), async () => { await kirim(D); }); };
  $('input, select, textarea', D)?.focus();
  return D;
}
// Konfirmasi sebelum tindakan yang sulit dibatalkan. Sebut objek, jumlah, dan akibatnya di isi. Bisa terbuka di atas dialog lain.
// kirim boleh gagal: pesannya tampil dan dialog tetap terbuka. Mengembalikan true bila tindakan selesai, false bila batal.
function konfirmasi({ judul, isi: h = '', tombol = 'Lanjutkan', batal = 'Batal', bahaya = false, kirim }) {
  let Y = $('#yakin');
  if (!Y) { Y = document.createElement('dialog'); Y.id = 'yakin'; Y.className = 'yakin'; Y.setAttribute('role', 'alertdialog'); Y.setAttribute('aria-labelledby', 'judulYakin'); Y.setAttribute('aria-describedby', 'isiYakin'); document.body.append(Y); }
  Y.innerHTML = `<form><div class="judul"><h2 id="judulYakin">${judul}</h2></div><div id="isiYakin">${h}</div><p class="salah" role="alert"></p><div class="tindakan"><button type="button" class="kedua">${batal}</button><button ${bahaya ? 'class="bahaya"' : ''}>${tombol}</button></div></form>`;
  const [bBatal, bYa] = Y.querySelectorAll('.tindakan button');
  return new Promise((selesai) => {
    let jadi = false;
    bBatal.onclick = () => Y.close();
    Y.onclose = () => { Y.innerHTML = ''; selesai(jadi); };
    $('form', Y).onsubmit = (e) => { e.preventDefault(); kerjakan(bYa, $('.salah', Y), async () => { await kirim?.(); jadi = true; Y.close(); }); };
    if (!Y.open) Y.showModal();
    (bahaya ? bBatal : bYa).focus();
  });
}
