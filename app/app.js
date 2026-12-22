'use strict';
const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const n = (v) => Number(v).toLocaleString('id-ID');
const rp = (v) => 'Rp' + n(v);
const tgl = (v) => v.split('-').reverse().join('/');
const waktu = (v) => new Date(v).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' WIB';
const daerah = (v) => v.toLowerCase().replace(/(^|[\s-])\S/g, (c) => c.toUpperCase());
const STATUS = { MENUNGGU_PEMBAYARAN: 'Menunggu pembayaran', LUNAS: 'Lunas', DANA_DITERUSKAN: 'Dana diteruskan', HEWAN_DIALOKASIKAN: 'Hewan dialokasikan', DISEMBELIH: 'Disembelih', DAGING_DISALURKAN: 'Daging disalurkan', DIBATALKAN: 'Dibatalkan' };
const AKSI = { DAM_TERDAFTAR: 'Nomor DAM terbit', DAM_DIBATALKAN: 'Pendaftaran dibatalkan', IMPOR_DAFTAR: 'Daftar jemaah diimpor', MASUK: 'Pengguna masuk', PENGGUNA_DIBUAT: 'Akun dibuat', SANDI_DIGANTI: 'Kata sandi diganti', SANDI_DIATUR_ULANG: 'Kata sandi diatur ulang' };

let S = null; // hasil /saya
let lembaga = null; // penyaring LAZ di dasbor dan jejak audit
let pewaktu = null, giliran = 0;

async function api(jalur, body) {
  let r;
  try {
    r = await fetch('/api/app' + jalur, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch { throw new Error('Tidak bisa menghubungi server. Periksa koneksi internet, lalu coba lagi.'); }
  const d = await r.json().catch(() => ({ galat: 'Jawaban server tidak terbaca. Coba lagi.' }));
  if (!r.ok) { const e = new Error(d.galat); e.status = r.status; if (r.status === 401 && S) { S = null; tampilMasuk(); } throw e; }
  return d;
}
function kabari(t) { $('#kabar').textContent = t; clearTimeout(kabari.t); kabari.t = setTimeout(() => { $('#kabar').textContent = ''; }, 4000); }
const isi = (h) => { $('#isi').innerHTML = h; };
// Menjalankan kerja sambil mengunci tombol; galat tampil di elemen .salah terdekat.
async function kerjakan(tombol, wadah, fn) {
  tombol.disabled = true; wadah.textContent = '';
  try { await fn(); } catch (e) { wadah.textContent = e.message; } finally { tombol.disabled = false; }
}

/* ---------- masuk ---------- */
function tampilMasuk() {
  clearInterval(pewaktu); $('#menu').innerHTML = ''; $('#siapa').textContent = '';
  isi(`<form class="masuk langkah"><h1>Masuk</h1>
    <div><label for="un">Nama pengguna</label><input id="un" autocomplete="username" autocapitalize="none" required></div>
    <div><label for="ks">Kata sandi</label><input id="ks" type="password" autocomplete="current-password" required></div>
    <p class="salah" role="alert"></p><button>Masuk</button></form>`);
  $('form').onsubmit = (e) => { e.preventDefault(); kerjakan($('form button'), $('.salah'), async () => { await api('/masuk', { username: $('#un').value, sandi: $('#ks').value }); await mulai(); }); };
}

/* ---------- rangka ---------- */
const HALAMAN = { daftar: ['Daftar DAM', halDaftar], dasbor: ['Dasbor LAZ', halDasbor], audit: ['Jejak audit', halAudit] };
function rute() {
  if (!S) return;
  clearInterval(pewaktu); giliran++;
  const boleh = Object.keys(HALAMAN).filter((h) => h !== 'daftar' || S.pengguna.peran !== 'pengawas');
  const h = boleh.includes(location.hash.slice(1)) ? location.hash.slice(1) : boleh[0];
  $('#menu').innerHTML = boleh.map((k) => `<a href="#${k}" ${k === h ? 'aria-current="page"' : ''}>${HALAMAN[k][0]}</a>`).join('');
  document.title = HALAMAN[h][0] + ' · SiDAM Haji';
  HALAMAN[h][1]();
  scrollTo(0, 0);
}
async function mulai() {
  try { S = await api('/saya'); } catch (e) {
    if (e.status === 401) return tampilMasuk();
    return isi(`<h1>Aplikasi belum bisa dipakai</h1><p class="redup">${esc(e.message)}</p>`);
  }
  lembaga = S.pengguna.laz_id ?? S.laz[0].id;
  $('#siapa').innerHTML = S.pengguna.id === null ? '' : `${esc(S.pengguna.nama)}<br><button class="tautan" type="button">Keluar</button>`;
  const k = $('#siapa button');
  if (k) k.onclick = async () => { await api('/keluar', {}).catch(() => {}); S = null; await mulai(); };
  rute();
}

/* ---------- pendaftaran ---------- */
let kanal = 'jemaah';
function halDaftar() {
  let pilih = null, tunda = null, urut = 0;
  const adaTiruan = S.sumber.some((s) => s.tiruan);
  const contoh = S.contoh.length ? ` Nomor porsi contoh: ${S.contoh.map((p) => `<button type="button" class="tautan angka" data-contoh="${esc(p)}">${esc(p)}</button>`).join(', ')}.` : '';
  isi(`<div class="daftar"><div class="kepala"><div><h1>Daftar DAM ${n(S.musim.tahun_h).replace('.', '')} H / ${S.musim.tahun_m} M</h1>
      <p class="redup">Cukup nomor porsi atau nama, lalu kode OTP. Tidak perlu membuat akun.</p></div>
      ${S.demo && S.pengguna.id === null ? `<fieldset class="peran" aria-label="Diisi oleh"><label><input type="radio" name="kanal" value="jemaah" ${kanal === 'jemaah' ? 'checked' : ''}>Jemaah</label><label><input type="radio" name="kanal" value="amil" ${kanal === 'amil' ? 'checked' : ''}>Amil</label></fieldset>` : ''}</div>
    ${S.sumber.length ? '' : '<p class="catatan">Daftar jemaah belum diimpor di server ini, jadi pencarian belum memberi hasil.</p>'}
    ${adaTiruan ? `<p class="catatan">Demo ini memakai data jemaah tiruan.${contoh}</p>` : ''}
    <section class="langkah"><h2>1. Cari jemaah</h2>
      <div class="dua"><div><label for="porsi">Nomor porsi</label><input id="porsi" class="angka" inputmode="numeric" maxlength="14" autocomplete="off" placeholder="10 digit"></div>
      <div><label for="nama">Nama jemaah</label><input id="nama" autocomplete="off" maxlength="80" placeholder="Minimal 3 huruf"></div></div>
      <p class="salah" id="galatCari" role="alert"></p><div id="hasil" aria-live="polite"></div></section>
    <form id="lanjut" hidden></form></div>`);
  document.querySelectorAll('[name=kanal]').forEach((r) => { r.onchange = () => { kanal = r.value; const p = $('#pernyataan'); if (p) p.textContent = pernyataan(); }; });
  document.querySelectorAll('[data-contoh]').forEach((b) => { b.onclick = () => { $('#porsi').value = b.dataset.contoh; $('#porsi').dispatchEvent(new Event('input')); }; });

  function kosongkan() { pilih = null; $('#lanjut').hidden = true; $('#lanjut').innerHTML = ''; $('#hasil').innerHTML = ''; $('#galatCari').textContent = ''; }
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
    $('#nama').value = j.nama; kartu(j);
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
    f.innerHTML = `<section class="langkah"><h2>3. Isi NIK</h2>
        <div class="dua"><div><label for="nik">NIK</label><input id="nik" class="angka" inputmode="numeric" maxlength="20" autocomplete="off" placeholder="16 digit"></div></div>
        ${S.demo ? '<p class="kecil redup">Demo menerima angka sembarang, jadi jangan isi NIK sungguhan. <button type="button" class="tautan" id="acak">Isi angka contoh</button></p>' : ''}</section>
      <section class="langkah"><div><h2>4. Pilih LAZ</h2><p class="kecil redup">${adaJarak ? `Diurutkan dari kantor terdekat ke ${esc(daerah(j.kab_kota))}. Jaraknya perkiraan antar pusat kab/kota.` : `Jarak dari ${esc(daerah(j.kab_kota))} belum tersedia.`}</p></div>
        <div class="laz" role="radiogroup" aria-label="LAZ pelaksana">${d.laz.map((l, i) => `<label><input type="radio" name="laz" value="${l.id}" ${(i === 0 && l.kantor) || d.laz.length === 1 ? 'checked' : ''}><span>${esc(l.nama)}</span>
          <span class="jarak angka">${l.kantor ? (l.kantor.jarak_km ? `± ${n(l.kantor.jarak_km)} km` : 'Di daerah asal') : ''}</span>
          <small>${l.kantor ? `${esc(l.kantor.alamat)}, ${esc(daerah(l.kantor.daerah))}${l.kantor.catatan ? ` (${esc(l.kantor.catatan)})` : ''}` : 'Kantor terdekat belum terdata'}</small></label>`).join('')}</div></section>
      <section class="langkah"><h2>5. Pernyataan</h2><label class="setuju"><input type="checkbox" id="setuju"><span id="pernyataan">${esc(pernyataan())}</span></label>
        <p class="salah" id="galatDaftar" role="alert"></p><button id="kirim">Daftarkan dan terbitkan nomor DAM</button></section>`;
    if ($('#acak')) $('#acak').onclick = () => { $('#nik').value = '35' + acak(14); };
    f.onsubmit = (e) => {
      e.preventDefault();
      kerjakan($('#kirim'), $('#galatDaftar'), async () => {
        tampilTerbit(await api('/dam', { tiket: d.tiket, nik: $('#nik').value, laz_id: Number($('[name=laz]:checked')?.value), pernyataan: $('#setuju').checked, kanal }));
      });
    };
    $('#nik').focus({ preventScroll: true });
  }
}
function tampilStatus({ dam: d, tiket }) {
  isi(`<section class="terbit"><h1>Status DAM Anda</h1><div><p>Nomor DAM</p><p class="nomor angka">${esc(d.nomor)}</p></div>
    <dl><dt>Jemaah</dt><dd>${esc(d.nama)}</dd><dt>Nomor porsi</dt><dd class="angka">${esc(d.porsi)}</dd><dt>LAZ pelaksana</dt><dd>${esc(d.laz)}</dd>
    ${d.kantor_alamat ? `<dt>Kantor terdekat</dt><dd>${esc(d.kantor_alamat)}, ${esc(daerah(d.kantor_daerah))}</dd>` : ''}
    <dt>Nominal</dt><dd class="angka">${rp(d.nominal)}</dd><dt>Status</dt><dd>${STATUS[d.status]}</dd><dt>Terdaftar</dt><dd>${waktu(d.didaftarkan_pada)}</dd></dl>
    <div class="aksi"><button class="kedua" id="lagi" type="button">Cari jemaah lain</button></div></section>
    ${d.status === 'MENUNGGU_PEMBAYARAN' ? `<form class="langkah batal"><h2>Batalkan pendaftaran</h2><div><label for="alasan">Alasan pembatalan</label><input id="alasan" maxlength="300"></div><p class="salah" role="alert"></p><button class="bahaya">Batalkan pendaftaran ini</button></form>` : ''}`);
  $('#lagi').onclick = segarkan;
  const f = $('form.batal');
  if (f) f.onsubmit = (e) => { e.preventDefault(); kerjakan($('button', f), $('.salah', f), async () => { await api(`/dam/${d.nomor}/batal`, { alasan: $('#alasan').value, tiket }); kabari(`${d.nomor} dibatalkan`); await segarkan(); }); };
  $('#isi').focus({ preventScroll: true }); scrollTo(0, 0);
}
// Memuat ulang contoh nomor porsi, karena yang tadi mungkin sudah terpakai.
async function segarkan() { S = await api('/saya').catch(() => S); if (S) halDaftar(); }
function tampilTerbit(r) {
  isi(`<section class="terbit"><h1>Pendaftaran berhasil</h1><div><p>Nomor DAM</p><p class="nomor angka">${esc(r.nomor)}</p></div>
    <dl><dt>Jemaah</dt><dd>${esc(r.nama)}</dd><dt>Nomor porsi</dt><dd class="angka">${esc(r.porsi)}</dd><dt>LAZ pelaksana</dt><dd>${esc(r.laz)}</dd>
    ${r.kantor ? `<dt>Kantor terdekat</dt><dd>${esc(r.kantor.alamat)}, ${esc(daerah(r.kantor.daerah))}</dd>` : ''}
    <dt>Nominal</dt><dd class="angka">${rp(r.nominal)}</dd><dt>Status</dt><dd>${STATUS.MENUNGGU_PEMBAYARAN}</dd></dl>
    <div class="aksi"><button class="kedua" id="lagi" type="button">Daftarkan jemaah lain</button><button class="kedua" id="lihat" type="button">Lihat di dasbor LAZ</button></div></section>`);
  $('#lagi').onclick = segarkan;
  $('#lihat').onclick = () => { lembaga = r.laz_id; location.hash = 'dasbor'; };
  $('#isi').focus({ preventScroll: true }); scrollTo(0, 0);
}

/* ---------- dasbor ---------- */
const pilihanLaz = () => (S.pengguna.laz_id ? '' : `<div class="pilih"><label for="saring">Lembaga</label><select id="saring"><option value="">Semua LAZ</option>${S.laz.map((l) => `<option value="${l.id}" ${l.id === lembaga ? 'selected' : ''}>${esc(l.nama)}</option>`).join('')}</select></div>`);
const namaLembaga = () => S.laz.find((l) => l.id === lembaga)?.nama ?? 'Semua LAZ';
const batang = (b) => { const m = Math.max(...b.map((x) => x.n), 1); return b.map((x) => `<div><span>${esc(x.nama)}</span><i data-w="${(x.n / m) * 100}"></i><b class="angka">${n(x.n)}</b></div>`).join(''); };

function halDasbor() {
  const ini = giliran; let hal = 1, tunda = null;
  isi(`<div class="kepala"><div><h1 id="judul"></h1><p class="redup">Pendaftar DAM ${S.musim.tahun_h} H, diperbarui otomatis setiap 10 detik.${S.pengguna.id === null ? ' Nama dan nomor porsi disamarkan.' : ''}</p></div>${pilihanLaz()}</div>
    <p class="salah" id="galat" role="alert"></p><div class="kpi" id="kpi"></div>
    <section class="panel"><div class="alat"><h2>Jemaah terdaftar</h2><input id="q" type="search" placeholder="Nomor DAM, nama, atau porsi" aria-label="Cari nomor DAM, nama, atau porsi" maxlength="80"></div>
      <div class="gulir" id="tabel"></div><div class="hal" id="hal"></div></section>
    <section class="panel" id="asal" hidden><h2>Asal jemaah</h2><div class="batang"></div></section>
    <section class="panel" id="perlaz" hidden><h2>Pendaftar per LAZ</h2><div class="batang"></div></section>`);
  const blok = (id, b) => { $(id).hidden = !b.some((x) => x.n); $(id + ' .batang').innerHTML = batang(b); $(id).querySelectorAll('i').forEach((i) => { i.style.width = i.dataset.w + '%'; }); };
  let urut = 0;
  async function muat() {
    const u = ++urut, laz = lembaga ?? '';
    try {
      const [r, d] = await Promise.all([api(`/ringkasan?laz=${laz}`), api(`/dam?laz=${laz}&hal=${hal}&q=${encodeURIComponent($('#q').value.trim())}`)]);
      if (ini !== giliran || u !== urut) return;
      $('#galat').textContent = '';
      $('#judul').textContent = namaLembaga();
      $('#kpi').innerHTML = `<div class="utama"><b class="angka">${n(r.terdaftar)}</b><span>jemaah terdaftar</span></div><div><b class="angka">${n(r.hari_ini)}</b><span>mendaftar hari ini</span></div>
        <div><b class="angka">${n(r.menunggu)}</b><span>menunggu pembayaran</span></div><div><b class="angka">${rp(r.nilai)}</b><span>nilai DAM terdaftar</span></div>`;
      blok('#asal', r.per_kab.map((x) => ({ ...x, nama: daerah(x.nama) }))); blok('#perlaz', lembaga ? [] : r.per_laz);
      $('#tabel').innerHTML = d.baris.length ? `<table><thead><tr><th>Nomor DAM</th><th>Jemaah</th><th>Nomor porsi</th><th>Kab/kota</th>${lembaga ? '' : '<th>LAZ</th>'}<th>Terdaftar</th><th>Status</th></tr></thead><tbody>${d.baris.map((b) => `<tr><td><button type="button" class="tautan angka" data-dam="${esc(b.nomor)}">${esc(b.nomor)}</button></td><td>${esc(b.nama)}</td><td class="angka">${esc(b.porsi)}</td><td>${esc(daerah(b.kab_kota))}</td>${lembaga ? '' : `<td>${esc(b.laz)}</td>`}<td>${waktu(b.didaftarkan_pada)}</td><td><span class="status ${esc(b.status)}">${STATUS[b.status]}</span></td></tr>`).join('')}</tbody></table>`
        : `<p class="kosong">${$('#q').value.trim() ? 'Tidak ada pendaftar yang cocok dengan pencarian.' : 'Belum ada jemaah yang memilih lembaga ini. Pendaftar baru akan muncul di sini.'}</p>`;
      $('#tabel').querySelectorAll('[data-dam]').forEach((b) => { b.onclick = () => rincian(b.dataset.dam, muat); });
      const akhir = Math.max(1, Math.ceil(d.total / d.per_halaman));
      if (hal > akhir) { hal = akhir; return muat(); }
      $('#hal').innerHTML = akhir > 1 ? `<button type="button" class="kedua" data-ke="-1" ${hal === 1 ? 'disabled' : ''}>Sebelumnya</button><span>Halaman ${n(hal)} dari ${n(akhir)}</span><button type="button" class="kedua" data-ke="1" ${hal === akhir ? 'disabled' : ''}>Berikutnya</button>` : '';
      $('#hal').querySelectorAll('button').forEach((b) => { b.onclick = () => { hal += Number(b.dataset.ke); muat(); }; });
    } catch (e) { if (ini === giliran && $('#galat')) $('#galat').textContent = e.message; }
  }
  $('#judul').textContent = namaLembaga();
  if ($('#saring')) $('#saring').onchange = (e) => { lembaga = Number(e.target.value) || null; hal = 1; muat(); };
  $('#q').oninput = () => { clearTimeout(tunda); tunda = setTimeout(() => { hal = 1; if (ini === giliran) muat(); }, 300); };
  muat();
  // Tidak menyegarkan saat fokus ada di tabel, supaya pengguna papan ketik tidak kehilangan posisinya.
  pewaktu = setInterval(() => { if (!document.hidden && !$('#dialog').open && !$('#tabel').contains(document.activeElement)) muat(); }, 10000);
}

async function rincian(nomor, sesudah) {
  const D = $('#dialog');
  try {
    const { dam: d, jejak } = await api('/dam/' + nomor);
    const bisaBatal = d.status === 'MENUNGGU_PEMBAYARAN' && ['admin', 'amil'].includes(S.pengguna.peran);
    D.innerHTML = `<div class="susun"><div class="baris"><h2 class="angka">${esc(d.nomor)}</h2><span class="status ${esc(d.status)}">${STATUS[d.status]}</span></div>
      <dl><dt>Jemaah</dt><dd>${esc(d.nama)}</dd><dt>Nomor porsi</dt><dd class="angka">${esc(d.porsi)}</dd><dt>Tahun lahir</dt><dd>${d.tahun_lahir}</dd><dt>Kab/kota</dt><dd>${esc(daerah(d.kab_kota))}</dd>
      <dt>NIK</dt><dd class="angka">${esc(d.nik_samar)}</dd><dt>Nomor HP</dt><dd class="angka">${esc(d.hp_samar)}</dd><dt>LAZ pelaksana</dt><dd>${esc(d.laz)}</dd>
      <dt>Kantor terdekat</dt><dd>${d.kantor_alamat ? `${esc(d.kantor_alamat)}, ${esc(daerah(d.kantor_daerah))}` : 'Belum terdata'}</dd><dt>Nominal</dt><dd class="angka">${rp(d.nominal)}</dd>
      <dt>Didaftarkan oleh</dt><dd>${esc(d.petugas || (d.kanal === 'amil' ? 'Amil' : 'Jemaah sendiri'))}</dd>${d.alasan_batal ? `<dt>Alasan batal</dt><dd>${esc(d.alasan_batal)}</dd>` : ''}</dl>
      <div><h2>Jejak audit</h2></div><ul class="jejak">${jejak.map((a) => `<li><b>${esc(AKSI[a.aksi] || a.aksi)}</b> · ${waktu(a.waktu)}<br>Catatan nomor ${n(a.no)}, sidik <code>${esc(a.hash.slice(0, 16))}…</code></li>`).join('')}</ul>
      <form id="batal" hidden><div><label for="alasan">Alasan pembatalan</label><input id="alasan" maxlength="300"></div><p class="salah" role="alert"></p><button class="bahaya">Batalkan pendaftaran ini</button></form>
      <div class="baris">${bisaBatal ? '<button type="button" class="bahaya" id="mulaiBatal">Batalkan pendaftaran</button>' : '<span></span>'}<button type="button" class="kedua" id="tutup">Tutup</button></div></div>`;
    $('#tutup').onclick = () => D.close();
    if (bisaBatal) $('#mulaiBatal').onclick = () => { $('#batal').hidden = false; $('#mulaiBatal').hidden = true; $('#alasan').focus(); };
    $('#batal').onsubmit = (e) => { e.preventDefault(); kerjakan($('#batal button'), $('#batal .salah'), async () => { await api(`/dam/${nomor}/batal`, { alasan: $('#alasan').value }); D.close(); kabari(`${nomor} dibatalkan`); sesudah(); }); };
    D.showModal();
  } catch (e) { kabari(e.message); }
}

/* ---------- jejak audit ---------- */
function halAudit() {
  const ini = giliran; let baris = [];
  isi(`<div class="kepala"><div><h1>Jejak audit</h1><p class="redup">Setiap catatan menyimpan sidik (hash) catatan sebelumnya. Jika satu catatan lama diubah, rantainya putus.</p></div>${pilihanLaz()}</div>
    <section class="panel"><div class="baris"><p id="rantai" aria-live="polite">Rantai belum diperiksa.</p><button type="button" id="periksa">Verifikasi rantai</button></div></section>
    <section class="panel"><p class="salah" id="galat" role="alert"></p><div class="gulir" id="tabel"></div><div class="hal" id="hal"></div></section>`);
  const rinci = (a) => a.dam || a.data.username || (a.data.baris ? `${n(a.data.baris)} jemaah` : '');
  async function muat(lanjut) {
    try {
      const d = await api(`/audit?laz=${lembaga ?? ''}${lanjut ? '&sebelum=' + baris.at(-1).no : ''}`);
      if (ini !== giliran) return;
      baris = lanjut ? baris.concat(d.baris) : d.baris;
      $('#tabel').innerHTML = baris.length ? `<table><thead><tr><th>No.</th><th>Waktu</th><th>Kejadian</th><th>Rincian</th><th>Pelaku</th><th>Sidik sebelumnya</th><th>Sidik ini</th></tr></thead><tbody>${baris.map((a) => `<tr><td class="angka">${n(a.no)}</td><td>${waktu(a.waktu)}</td><td>${esc(AKSI[a.aksi] || a.aksi)}</td><td class="angka">${esc(rinci(a))}</td><td>${esc(a.aktor)}</td><td><code>${esc(a.hash_sebelum.slice(0, 8))}…</code></td><td><code>${esc(a.hash.slice(0, 8))}…</code></td></tr>`).join('')}</tbody></table>` : '<p class="kosong">Belum ada kejadian untuk lembaga ini.</p>';
      $('#hal').innerHTML = d.lagi ? '<button type="button" class="kedua">Muat yang lebih lama</button>' : '';
      if (d.lagi) $('#hal button').onclick = () => muat(true);
    } catch (e) { if (ini === giliran) $('#galat').textContent = e.message; }
  }
  if ($('#saring')) $('#saring').onchange = (e) => { lembaga = Number(e.target.value) || null; muat(); };
  $('#periksa').onclick = () => kerjakan($('#periksa'), $('#galat'), async () => {
    const v = await api('/audit/verifikasi');
    if (ini === giliran) $('#rantai').innerHTML = v.utuh ? `<span class="utuh">Rantai utuh.</span> ${n(v.jumlah)} catatan diperiksa, sidik terakhir <code>${esc(v.hash_akhir.slice(0, 16))}…</code>` : `<span class="putus">Rantai putus di catatan nomor ${n(v.rusak_di)}.</span> Catatan itu diubah atau hilang.`;
  });
  muat();
}

addEventListener('hashchange', rute);
mulai();
