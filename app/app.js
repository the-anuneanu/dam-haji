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
  clearInterval(pewaktu);
  if (!S) { $('#menu').innerHTML = ''; $('#siapa').innerHTML = ''; }
  const demo = S?.akun_demo ?? [];
  isi(`<form class="masuk langkah"><h1>Masuk petugas</h1>
    ${S?.demo ? `<p class="kecil redup">${demo.length ? 'Jemaah dan amil tidak perlu masuk. Untuk peran lain, pilih akun demo lalu isi kata sandinya.' : 'Akun demo belum disiapkan di server ini. Jalankan npm run akun-demo di server.'}</p>` : ''}
    ${demo.length ? `<div><label for="akunDemo">Akun demo</label><select id="akunDemo"><option value="">Pilih peran</option>${demo.map((a) => `<option value="${esc(a.username)}">${esc(a.peran)}</option>`).join('')}</select></div>` : ''}
    <div><label for="un">Nama pengguna</label><input id="un" autocomplete="username" autocapitalize="none" required></div>
    <div><label for="ks">Kata sandi</label><input id="ks" type="password" autocomplete="current-password" required></div>
    <p class="salah" role="alert"></p><button>Masuk</button></form>`);
  if ($('#akunDemo')) $('#akunDemo').onchange = (e) => { $('#un').value = e.target.value; $('#ks').focus(); };
  $('form').onsubmit = (e) => { e.preventDefault(); kerjakan($('form button'), $('.salah'), async () => { await api('/masuk', { username: $('#un').value, sandi: $('#ks').value }); history.replaceState(null, '', location.pathname); await mulai(); }); };
}

/* ---------- rangka ---------- */
// Menu mengikuti hak peran. Ini hanya kenyamanan: pembatas yang sebenarnya ada di server.
const HALAMAN = {
  daftar: ['Daftar DAM', () => halDaftar(), 'dam.daftar'], dasbor: ['Dasbor', () => halDasbor(), 'dam.lihat', 'hewan.lihat', 'distribusi.lihat'], jemaah: ['Data jemaah', () => halJemaah(), 'dam.lihat'], dana: ['Dana ke LAZ', () => halDana(), 'dana.lihat'],
  rekon: ['Rekonsiliasi', () => halRekon(), 'rekon.lihat'], hewan: ['Hewan', () => halHewan(), 'hewan.lihat'], alokasi: ['Alokasi hewan', () => halAlokasi(), 'hewan.lihat'], sembelih: ['Penyembelihan', () => halSembelih(), 'hewan.lihat'],
  paket: ['Paket daging', (x) => halPaket(x), 'distribusi.lihat'], kirim: ['Pengiriman', () => halKirim(), 'gudang.masuk', 'paket.serah', 'mustahik.catat'], mustahik: ['Mustahik', () => halMustahik(), 'mustahik.catat'], sla: ['SLA', () => halSla(), 'sla.lihat'], akun: ['Akun', () => halAkun(), 'akun.lihat'],
  peran: ['Peran', () => halPeran(), 'peran.lihat'], audit: ['Jejak audit', () => halAudit(), 'audit.lihat'], 'contoh-jemaah': ['Contoh layar jemaah', () => halContohJemaah()], masuk: ['Masuk petugas', tampilMasuk],
};
const terbuka = (h) => (['masuk', 'contoh-jemaah'].includes(h) ? S.pengguna.id === null : HALAMAN[h].slice(2).some(boleh));
function rute() {
  if (!S) return;
  clearInterval(pewaktu); giliran++;
  const ada = Object.keys(HALAMAN).filter(terbuka);
  const [tuju, isian] = location.hash.slice(1).split('='); // #paket=NOMOR dari QR di label paket
  const h = ada.includes(tuju) ? tuju : ada[0];
  $('#menu').innerHTML = ada.map((k) => `<a href="#${k}" ${k === h ? 'aria-current="page"' : ''}>${HALAMAN[k][0]}</a>`).join('');
  document.title = HALAMAN[h][0] + ' · SiDAM Haji';
  HALAMAN[h][1](h === tuju ? isian : undefined);
  scrollTo(0, 0);
}
async function mulai() {
  try { S = await api('/saya'); } catch (e) {
    if (e.status === 401) return tampilMasuk();
    return isi(`<h1>Aplikasi belum bisa dipakai</h1><p class="redup">${esc(e.message)}</p>`);
  }
  lembaga = S.pengguna.laz_id ?? (S.pengguna.id === null ? S.laz[0].id : null);
  const u = S.pengguna;
  $('#siapa').innerHTML = u.id === null ? '' : `<b>${esc(u.peran_nama)}</b><span class="lbg">${esc(u.lembaga_nama)}</span>
    ${u.demo && S.akun_demo.length ? `<label for="gantiPeran">Ganti peran demo</label><select id="gantiPeran">${S.akun_demo.map((a) => `<option value="${esc(a.username)}" ${a.username === u.username ? 'selected' : ''}>${esc(a.peran)}</option>`).join('')}<option value="">Jemaah atau amil (tanpa akun)</option></select>` : `<span class="lbg">${esc(u.nama)}</span>`}
    <button class="tautan" type="button">Keluar</button>`;
  const keluar = async () => { await api('/keluar', {}).catch(() => {}); S = null; await mulai(); };
  if ($('#siapa button')) $('#siapa button').onclick = keluar;
  if ($('#gantiPeran')) $('#gantiPeran').onchange = async (e) => {
    if (!e.target.value) return keluar();
    try { await api('/demo/ganti', { username: e.target.value }); } catch (x) { kabari(x.message); }
    await mulai();
  };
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
        tampilTerbit(d.tiket, await api('/dam', { tiket: d.tiket, nik: $('#nik').value, laz_id: Number($('[name=laz]:checked')?.value), pernyataan: $('#setuju').checked, kanal }));
      });
    };
    $('#nik').focus({ preventScroll: true });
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
  $('#lihat').hidden = !boleh('dam.lihat');
  $('#lagi').onclick = segarkan;
  $('#lihat').onclick = () => { lembaga = r.laz_id; location.hash = 'dasbor'; };
  $('#isi').focus({ preventScroll: true }); scrollTo(0, 0);
}

/* ---------- dasbor ---------- */
const pilihanLaz = () => (S.pengguna.laz_id ? '' : `<div class="pilih"><label for="saring">Lembaga</label><select id="saring"><option value="">Semua LAZ</option>${S.laz.map((l) => `<option value="${l.id}" ${l.id === lembaga ? 'selected' : ''}>${esc(l.nama)}</option>`).join('')}</select></div>`);
const namaLembaga = () => S.laz.find((l) => l.id === lembaga)?.nama ?? 'Semua LAZ';
const batang = (b) => { const m = Math.max(...b.map((x) => x.n), 1); return b.map((x) => `<div><span>${esc(x.nama)}</span><i data-w="${(x.n / m) * 100}"></i><b class="angka">${n(x.n)}</b></div>`).join(''); };

function halJemaah() {
  const ini = giliran, bank = S.pengguna.jenis === 'BANK'; let hal = 1, tunda = null;
  isi(`<div class="kepala"><div><h1 id="judul"></h1><p class="redup">Pendaftar DAM ${S.musim.tahun_h} H, diperbarui otomatis setiap 10 detik.${S.pengguna.demo ? ' Nama dan nomor porsi disamarkan.' : ''}</p></div>${pilihanLaz()}</div>
    <p class="salah" id="galat" role="alert"></p><div class="kpi" id="kpi"></div>
    <section class="panel"><div class="alat"><h2>Jemaah terdaftar</h2><input id="q" type="search" placeholder="Nomor DAM, nama, atau porsi" aria-label="Cari nomor DAM, nama, atau porsi" maxlength="80" value="${esc(cariAwal)}"></div>
      <div class="gulir" id="tabel"></div><div class="hal" id="hal"></div></section>
    <section class="panel" id="asal" hidden><h2>Asal jemaah</h2><div class="batang"></div></section>
    <section class="panel" id="perlaz" hidden><h2>Pendaftar per LAZ</h2><div class="batang"></div></section>`);
  cariAwal = '';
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
        <div><b class="angka">${n(r.menunggu)}</b><span>menunggu pembayaran</span></div><div><b class="angka">${n(r.lunas)}</b><span>sudah lunas</span></div>
        <div><b class="angka">${rp(r.nilai_lunas)}</b><span>dana lunas</span></div><div><b class="angka">${rp(r.nilai_diteruskan)}</b><span>dana diteruskan ke LAZ</span></div>`;
      blok('#asal', r.per_kab.map((x) => ({ ...x, nama: daerah(x.nama) }))); blok('#perlaz', lembaga ? [] : r.per_laz);
      $('#tabel').innerHTML = d.baris.length ? `<table><thead><tr><th>Nomor DAM</th><th>Jemaah</th><th>Nomor porsi</th>${bank ? '' : '<th>Kab/kota</th>'}${lembaga ? '' : '<th>LAZ</th>'}<th>Terdaftar</th><th>Status</th></tr></thead><tbody>${d.baris.map((b) => `<tr><td><button type="button" class="tautan angka" data-dam="${esc(b.nomor)}">${esc(b.nomor)}</button></td><td>${esc(b.nama)}</td><td class="angka">${esc(b.porsi)}</td>${bank ? '' : `<td>${esc(daerah(b.kab_kota))}</td>`}${lembaga ? '' : `<td>${esc(b.laz)}</td>`}<td>${waktu(b.didaftarkan_pada)}</td><td><span class="status ${esc(b.status)}">${STATUS[b.status]}</span></td></tr>`).join('')}</tbody></table>`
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
    const bisaBatal = d.status === 'MENUNGGU_PEMBAYARAN' && S.pengguna.id !== null && boleh('dam.batal');
    D.innerHTML = `<div class="susun"><div class="baris"><h2 class="angka">${esc(d.nomor)}</h2><span class="status ${esc(d.status)}">${STATUS[d.status]}</span></div>
      <dl><dt>Jemaah</dt><dd>${esc(d.nama)}</dd><dt>Nomor porsi</dt><dd class="angka">${esc(d.porsi)}</dd>${d.kab_kota ? `<dt>Tahun lahir</dt><dd>${d.tahun_lahir}</dd><dt>Kab/kota</dt><dd>${esc(daerah(d.kab_kota))}</dd>` : ''}
      <dt>NIK</dt><dd class="angka">${esc(d.nik_samar)}</dd><dt>Nomor HP</dt><dd class="angka">${esc(d.hp_samar)}</dd><dt>LAZ pelaksana</dt><dd>${esc(d.laz)}</dd>
      <dt>Kantor terdekat</dt><dd>${d.kantor_alamat ? `${esc(d.kantor_alamat)}, ${esc(daerah(d.kantor_daerah))}` : 'Belum terdata'}</dd><dt>Nominal</dt><dd class="angka">${rp(d.nominal)}</dd>
      <dt>Didaftarkan oleh</dt><dd>${esc(d.petugas || (d.kanal === 'amil' ? 'Amil' : 'Jemaah sendiri'))}</dd>${d.alasan_batal ? `<dt>Alasan batal</dt><dd>${esc(d.alasan_batal)}</dd>` : ''}</dl>
      ${d.status === 'DIBATALKAN' ? '' : langkahDam(d)}<div><h2>Jejak audit</h2></div><ul class="jejak">${jejak.map((a) => `<li><b>${esc(AKSI[a.aksi] || a.aksi)}</b> · ${waktu(a.waktu)}<br>Catatan nomor ${n(a.no)}, sidik <code>${esc(a.hash.slice(0, 16))}…</code></li>`).join('')}</ul>
      <form id="batal" hidden><div><label for="alasan">Alasan pembatalan</label><input id="alasan" maxlength="300"></div><p class="salah" role="alert"></p><button class="bahaya">Batalkan pendaftaran ini</button></form>
      <div class="baris">${bisaBatal ? '<button type="button" class="bahaya" id="mulaiBatal">Batalkan pendaftaran</button>' : d.sertifikat && boleh('sertifikat.lihat') ? '<button type="button" id="bukaSrt">Lihat sertifikat</button>' : '<span></span>'}<button type="button" class="kedua" id="tutup">Tutup</button></div></div>`;
    $('#tutup').onclick = () => D.close();
    if ($('#bukaSrt')) $('#bukaSrt').onclick = () => lihatSertifikat(nomor, sesudah);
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
  const rinci = (a) => [a.dam, a.objek !== a.dam && a.objek, a.data.username, a.data.nominal && rp(a.data.nominal), a.data.baris && `${n(a.data.baris)} jemaah`, a.data.kurang?.length && `belum ada ${a.data.kurang.map((k) => KURANG[k]).join(' dan ')}`, a.sebelum && a.sesudah && `${kata(a.sebelum)} menjadi ${kata(a.sesudah)}`].filter(Boolean).join(' · ');
  const kata = (v) => STATUS[v] || TRF[v] || AKUN[v] || HEWAN[v] || BUKTI[v] || BATCH[v] || PAKET[v] || SURAT[v] || SRT[v] || v;
  async function muat(lanjut) {
    try {
      const d = await api(`/audit?laz=${lembaga ?? ''}${lanjut ? '&sebelum=' + baris.at(-1).no : ''}`);
      if (ini !== giliran) return;
      baris = lanjut ? baris.concat(d.baris) : d.baris;
      $('#tabel').innerHTML = baris.length ? `<table><thead><tr><th>No.</th><th>Waktu</th><th>Kejadian</th><th>Rincian</th><th>Pelaku</th><th>Sidik sebelumnya</th><th>Sidik ini</th></tr></thead><tbody>${baris.map((a) => `<tr><td class="angka">${n(a.no)}</td><td>${waktu(a.waktu)}</td><td>${esc(AKSI[a.aksi] || a.aksi)}${a.hasil === 'DITOLAK' ? ' <span class="status DITOLAK">Ditolak server</span>' : ''}</td><td class="angka">${esc(rinci(a))}</td><td>${esc(a.aktor)}${a.peran ? `<br><small class="redup">${esc(a.peran)}</small>` : ''}</td><td><code>${esc(a.hash_sebelum.slice(0, 8))}…</code></td><td><code>${esc(a.hash.slice(0, 8))}…</code></td></tr>`).join('')}</tbody></table>` : '<p class="kosong">Belum ada kejadian untuk lembaga ini.</p>';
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

/* ---------- dana ---------- */
// Formulir kecil di dalam dialog: judul, isi, dan satu tindakan.
function tanya({ judul, isi: h, tombol, bahaya, kirim }) {
  const D = $('#dialog');
  D.innerHTML = `<form><h2>${judul}</h2>${h}<p class="salah" role="alert"></p><div class="baris"><button type="button" class="kedua" id="tutup">Tutup</button><button ${bahaya ? 'class="bahaya"' : ''}>${tombol}</button></div></form>`;
  $('#tutup').onclick = () => D.close();
  $('form', D).onsubmit = (e) => { e.preventDefault(); kerjakan($('button:not([type])', D), $('.salah', D), async () => { await kirim(D); }); };
  if (!D.open) D.showModal();
}
const isian = (id, label, x = '') => `<div><label for="${id}">${label}</label><input id="${id}" maxlength="300" ${x}></div>`;
// Halaman yang isinya dimuat ulang setelah setiap tindakan.
function halaman(kepala, muatIsi) {
  const ini = giliran;
  isi(`<div class="kepala">${kepala}</div><p class="salah" id="galat" role="alert"></p><div id="badan"><p class="redup">Memuat…</p></div>`);
  const muat = async () => { try { const h = await muatIsi(); if (ini === giliran) { h($('#badan'), muat); $('#galat').textContent = ''; } } catch (e) { if (ini === giliran) $('#galat').textContent = e.message; } };
  return muat();
}
const status = (kode, nama) => `<span class="status ${esc(kode)}">${esc(nama)}</span>`;
const tabel = (kolom, baris, kosong) => (baris.length ? `<div class="gulir"><table><thead><tr>${kolom.map((k) => `<th>${k}</th>`).join('')}</tr></thead><tbody>${baris.map((b) => `<tr>${b.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<p class="kosong">${kosong}</p>`);
const selisihRp = (v) => (v ? `<span class="putus angka">${v > 0 ? '+' : '−'}${rp(Math.abs(v))}</span>` : '<span class="angka">Rp0</span>');

function halDana() {
  const laz = S.pengguna.jenis === 'LAZ';
  halaman(`<div><h1>Dana ${laz ? 'untuk ' + esc(S.pengguna.lembaga_nama) : 'ke LAZ'}</h1><p class="redup">Petugas yang menyiapkan atau mengonfirmasi dana selalu berbeda dari yang menyetujuinya.</p></div>`, async () => {
    const d = await api('/transfer');
    return (el, muat) => {
      el.innerHTML = `${d.sebelum_jadwal ? `<p class="catatan">Jadwal transfer resmi ${tglPanjang(d.jadwal)}. Transfer yang dijalankan sebelum itu ditandai sebagai simulasi di jejak audit.</p>` : ''}
        <section class="panel"><h2>Dana lunas yang belum diteruskan</h2>${tabel(['LAZ', 'Jemaah', 'Nominal', 'Lunas sejak', ''], d.siap.map((x) => [esc(x.laz), `<span class="angka">${n(x.jumlah)}</span>`, `<span class="angka">${rp(x.nominal)}</span>`, waktu(x.sejak), boleh('transfer.siapkan') ? `<button type="button" data-siap="${x.laz_id}">Siapkan transfer</button>` : '']), 'Tidak ada dana yang menunggu. Dana muncul di sini setelah jemaah membayar.')}</section>
        <section class="panel"><h2>Transfer</h2>${tabel(['Nomor', 'LAZ', 'Jemaah', 'Nominal', 'Diterima', 'Status'], d.transfer.map((t) => [`<button type="button" class="tautan angka" data-trf="${esc(t.nomor)}">${esc(t.nomor)}</button>`, esc(t.laz), n(t.jumlah), `<span class="angka">${rp(t.nominal)}</span>`, t.nominal_diterima === null ? 'Belum' : `<span class="angka">${rp(t.nominal_diterima)}</span>${t.selisih ? `<br>Selisih ${selisihRp(t.selisih)}` : ''}`, status(t.status, TRF[t.status])]), 'Belum ada transfer.')}</section>`;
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
    D.innerHTML = `<div class="susun"><div class="baris"><h2 class="angka">${esc(t.nomor)}</h2>${status(t.status, TRF[t.status])}</div>
      <dl><dt>Dari</dt><dd>${esc(t.bank)}</dd><dt>Untuk</dt><dd>${esc(t.laz)}</dd><dt>Nominal</dt><dd class="angka">${rp(t.nominal)} dari ${n(t.jumlah)} jemaah</dd>
      <dt>Disiapkan</dt><dd>${esc(t.penyiap)}, ${waktu(t.disiapkan_pada)}</dd>
      ${t.pemutus ? `<dt>${t.status === 'DITOLAK' ? 'Ditolak' : 'Disetujui'}</dt><dd>${esc(t.pemutus)}, ${waktu(t.diputus_pada)}</dd>` : ''}${t.alasan_tolak ? `<dt>Alasan</dt><dd>${esc(t.alasan_tolak)}</dd>` : ''}
      ${t.referensi ? `<dt>Referensi</dt><dd class="angka">${esc(t.referensi)}</dd>` : ''}
      ${t.penerima ? `<dt>Diterima</dt><dd><span class="angka">${rp(t.nominal_diterima)}</span> oleh ${esc(t.penerima)}, ${waktu(t.diterima_pada)}</dd><dt>Selisih</dt><dd>${selisihRp(t.selisih)}</dd>` : ''}
      ${t.penjelasan ? `<dt>Penjelasan</dt><dd>${esc(t.penjelasan)}</dd>` : ''}${t.pengesah ? `<dt>Disahkan</dt><dd>${esc(t.pengesah)}, ${waktu(t.disahkan_pada)}</dd>` : ''}</dl>
      ${t.status === 'DITERIMA' && !selesaiSelisih ? '<p class="catatan">Penerimaan baru bisa disahkan setelah selisihnya dijelaskan petugas rekonsiliasi dan disetujui LAZ serta bank, di halaman Rekonsiliasi.</p>' : ''}
      <div><h2>Jemaah dalam transfer ini</h2>${tabel(['Nomor DAM', 'Jemaah', 'Nominal', 'Status'], dam.map((x) => [`<span class="angka">${esc(x.nomor)}</span>`, `${esc(x.nama)}<br><small class="redup angka">${esc(x.porsi)}</small>`, `<span class="angka">${rp(x.nominal)}</span>`, status(x.status, STATUS[x.status])]), '')}
      ${akhir > 1 ? `<div class="hal"><button type="button" class="kedua" data-ke="${hal - 1}" ${hal === 1 ? 'disabled' : ''}>Sebelumnya</button><span>Halaman ${n(hal)} dari ${n(akhir)}</span><button type="button" class="kedua" data-ke="${hal + 1}" ${hal === akhir ? 'disabled' : ''}>Berikutnya</button></div>` : ''}</div>
      <div><h2>Jejak audit</h2></div><ul class="jejak">${jejak.map((a) => `<li><b>${esc(AKSI[a.aksi] || a.aksi)}</b> · ${waktu(a.waktu)}<br>${esc(a.aktor)}, catatan nomor ${n(a.no)}</li>`).join('')}</ul>
      <p class="salah" role="alert"></p><div class="baris"><button type="button" class="kedua" id="tutup">Tutup</button><span class="sebaris">${aksi}</span></div></div>`;
    const usai = (p) => { D.close(); kabari(p); sesudah(); }, salah = $('.salah', D), pasang = (id, fn) => { const k = $(id, D); if (k) k.onclick = () => fn(k); };
    pasang('#tutup', () => D.close());
    D.querySelectorAll('[data-ke]').forEach((b) => { b.onclick = () => rincianTransfer(nomor, sesudah, Number(b.dataset.ke)); });
    pasang('#setujuT', (k) => kerjakan(k, salah, async () => { await api(`/transfer/${nomor}/putus`, { setuju: true }); usai(`${nomor} disetujui`); }));
    pasang('#sahkanT', (k) => kerjakan(k, salah, async () => { await api(`/transfer/${nomor}/sahkan`, {}); usai(`Penerimaan ${nomor} disahkan`); }));
    pasang('#tolakT', () => tanya({ judul: `Tolak ${nomor}`, isi: isian('alasan', 'Alasan penolakan'), tombol: 'Tolak transfer', bahaya: true, kirim: async () => { await api(`/transfer/${nomor}/putus`, { setuju: false, alasan: $('#alasan').value }); usai(`${nomor} ditolak`); } }));
    pasang('#terimaT', () => tanya({ judul: `Konfirmasi ${nomor}`, isi: `<p>Bank mencatat transfer <b class="angka">${rp(t.nominal)}</b>. Isi sesuai mutasi rekening LAZ; perbedaannya otomatis menjadi selisih.</p>${isian('nominalT', 'Nominal yang masuk (rupiah)', `inputmode="numeric" value="${t.nominal}"`)}`, tombol: 'Konfirmasi', kirim: async () => {
      const v = $('#nominalT').value.replace(/[\s.]/g, '');
      const r = await api(`/transfer/${nomor}/terima`, { nominal: /^\d+$/.test(v) ? Number(v) : null }); usai(r.selisih ? 'Dana dicatat dengan selisih' : 'Dana diterima sesuai');
    } }));
    if (!D.open) D.showModal();
    D.scrollTop = 0;
  } catch (e) { kabari(e.message); }
}

/* ---------- rekonsiliasi ---------- */
function halRekon() {
  halaman(`<div><h1>Rekonsiliasi</h1><p class="redup">Membandingkan dana yang masuk ke bank, yang diteruskan, dan yang diterima LAZ.</p></div>${boleh('rekon.jalankan') ? '<button type="button" id="cocokkan">Cocokkan sekarang</button>' : ''}`, async () => {
    const d = await api('/rekonsiliasi');
    return (el, muat) => {
      const pihak = S.pengguna.jenis === 'LAZ' ? 'setuju_laz_pada' : 'setuju_bank_pada';
      el.innerHTML = `<section class="panel"><h2>Per LAZ</h2>${tabel(['LAZ', 'Jemaah lunas', 'Masuk ke bank', 'Belum diteruskan', 'Diteruskan', 'Diterima LAZ', 'Selisih'], d.baris.map((b) => [esc(b.laz), n(b.jumlah), ...[b.masuk, b.masuk - b.diteruskan, b.diteruskan, b.diterima].map((v) => `<span class="angka">${rp(v)}</span>`), selisihRp(b.selisih)]), 'Belum ada pembayaran.')}</section>
        <section class="panel"><h2>Selisih penerimaan</h2>${tabel(['Transfer', 'LAZ', 'Selisih', 'Penjelasan', 'LAZ setuju', 'Bank setuju', ''], d.selisih.map((s) => [`<span class="angka">${esc(s.nomor)}</span>`, esc(s.laz), selisihRp(s.nominal), s.penjelasan ? esc(s.penjelasan) : 'Belum dijelaskan', s.setuju_laz_pada ? waktu(s.setuju_laz_pada) : 'Belum', s.setuju_bank_pada ? waktu(s.setuju_bank_pada) : 'Belum',
          boleh('selisih.jelaskan') && !s.setuju_laz_pada && !s.setuju_bank_pada ? `<button type="button" class="kedua" data-jelas="${s.id}">${s.penjelasan ? 'Ubah penjelasan' : 'Jelaskan'}</button>` : boleh('selisih.setuju') && s.penjelasan && !s[pihak] ? `<button type="button" data-setuju="${s.id}">Setujui penjelasan</button>` : '']), 'Tidak ada selisih.')}</section>
        ${S.pengguna.jenis === 'LAZ' ? '' : `<section class="panel"><h2>Riwayat pencocokan</h2>${tabel(['Waktu', 'Petugas', 'Pembayaran diperiksa', 'Temuan'], d.riwayat.map((r) => [waktu(r.pada), esc(r.oleh), n(r.diperiksa), r.janggal.length ? `<ul class="temuan">${r.janggal.slice(0, 20).map((j) => `<li><span class="angka">${esc(j.nomor)}</span>: ${esc(j.sebab)}</li>`).join('')}${r.janggal.length > 20 ? `<li>dan ${n(r.janggal.length - 20)} lainnya</li>` : ''}</ul>` : '<span class="utuh">Semua cocok</span>']), 'Belum pernah dicocokkan.')}</section>`}`;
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
      el.innerHTML = `<section class="panel"><h2>Target dan capaian</h2>${tabel(['Pekerjaan', 'Target', 'Berjalan', 'Terlambat', 'Selesai tepat waktu', 'Selesai terlambat', ...(boleh('sla.atur') ? [''] : [])], d.target.map((t) => [`${esc(t.nama)}<br><small class="redup">${esc(t.dasar)}</small>`, target(t), `${n(t.berjalan)}${t.mendekati ? `<br><small>${n(t.mendekati)} mendekati batas</small>` : ''}`, t.terlambat ? `<span class="putus">${n(t.terlambat)}</span>` : '0', n(t.tepat), n(t.lewat), ...(boleh('sla.atur') ? [t.satuan === 'JADWAL' ? '' : `<button type="button" class="kedua" data-ubah="${esc(t.kode)}">Ubah target</button>`] : [])]), '')}</section>
        <section class="panel"><h2>Pekerjaan berjalan</h2>${tabel(['Pekerjaan', 'Objek', 'Penanggung jawab', 'Batas', 'Waktu terpakai'], d.jam.map((j) => [esc(j.nama), `<span class="angka">${esc(j.objek.replace(/^\d+:/, ''))}</span>`, esc(j.lembaga), waktu(j.batas), j.persen > 100 ? status('DITOLAK', 'Terlambat') : j.persen >= 75 ? status('', `${n(j.persen)}%`) : `${n(j.persen)}%`]), 'Tidak ada pekerjaan yang sedang dihitung.')}</section>`;
      el.querySelectorAll('[data-ubah]').forEach((b) => { const t = d.target.find((x) => x.kode === b.dataset.ubah); b.onclick = () => tanya({ judul: `Ubah target: ${esc(t.nama)}`, isi: `<p>Target baru hanya berlaku untuk pekerjaan yang mulai setelah ini.</p>${isian('nilai', { JAM: 'Jumlah jam', JAM_ESOK: 'Pukul berapa esok harinya' }[t.satuan] ?? 'Jumlah hari kerja', `inputmode="numeric" value="${t.nilai}"`)}`, tombol: 'Simpan target', kirim: async (D) => { await api('/sla/' + t.kode, { nilai: Number($('#nilai').value) }); D.close(); await muat(); } }); });
    };
  });
}

/* ---------- akun dan peran ---------- */
function halAkun() {
  halaman(`<div><h1>Akun petugas</h1><p class="redup">Admin lembaga mengusulkan akun, lalu pimpinan lembaganya menyetujui sebelum akun bisa dipakai.</p></div>${boleh('akun.usul') ? '<button type="button" id="usul">Usulkan akun</button>' : ''}`, async () => {
    const d = await api('/akun');
    return (el, muat) => {
      el.innerHTML = `<section class="panel">${tabel(['Nama', 'Peran', 'Lembaga', 'Status', ''], d.baris.map((a) => [`${esc(a.nama)}<br><small class="redup">${esc(a.username)}</small>`, esc(a.peran), esc(a.lembaga), status(a.status, AKUN[a.status]),
        a.status === 'DIUSULKAN' && boleh('akun.putus') ? `<span class="sebaris"><button type="button" data-ya="${a.id}">Setujui</button><button type="button" class="bahaya" data-tidak="${a.id}">Tolak</button></span>` : a.status === 'AKTIF' && boleh('akun.usul') && !a.bawaan && a.id !== S.pengguna.id ? `<button type="button" class="bahaya" data-cabut="${a.id}">Cabut</button>` : '']), 'Belum ada akun.')}</section>`;
      el.querySelectorAll('[data-ya]').forEach((b) => { b.onclick = () => kerjakan(b, $('#galat'), async () => { await api(`/akun/${b.dataset.ya}/putus`, { setuju: true }); kabari('Akun aktif'); await muat(); }); });
      const beralasan = (k, judul, tombol, kirim) => el.querySelectorAll(`[data-${k}]`).forEach((b) => { b.onclick = () => tanya({ judul, isi: isian('alasan', 'Alasan'), tombol, bahaya: true, kirim: async (D) => { await kirim(b.dataset[k], $('#alasan').value); D.close(); await muat(); } }); });
      beralasan('tidak', 'Tolak usulan akun', 'Tolak usulan', (id, alasan) => api(`/akun/${id}/putus`, { setuju: false, alasan }));
      beralasan('cabut', 'Cabut akun', 'Cabut akun', (id, alasan) => api(`/akun/${id}/cabut`, { alasan }));
      if ($('#usul')) $('#usul').onclick = () => tanya({ judul: 'Usulkan akun', tombol: 'Kirim usulan', isi: `${isian('namaA', 'Nama petugas')}${isian('userA', 'Nama pengguna', 'autocapitalize="none" autocomplete="off"')}<div><label for="peranA">Peran</label><select id="peranA">${d.pilihan.map((p) => `<option value="${esc(p.kode)}">${esc(p.nama)}</option>`).join('')}</select></div>`, kirim: async (D) => {
        const r = await api('/akun', { nama: $('#namaA').value, username: $('#userA').value, peran: $('#peranA').value });
        D.innerHTML = `<div class="susun"><h2>Usulan terkirim</h2><p>Berikan kata sandi ini kepada pemilik akun. Kata sandi hanya ditampilkan sekali dan baru berlaku setelah pimpinan menyetujui.</p><dl><dt>Nama pengguna</dt><dd>${esc(r.username)}</dd><dt>Kata sandi</dt><dd><code>${esc(r.sandi)}</code></dd></dl><button type="button" class="kedua" id="tutup">Tutup</button></div>`;
        $('#tutup').onclick = () => D.close(); await muat();
      } });
    };
  });
}
function halPeran() {
  halaman('<div><h1>Peran dan hak</h1><p class="redup">Server menolak setiap tindakan yang tidak tertulis di sini, dan penolakannya masuk jejak audit.</p></div>', async () => {
    const d = await api('/peran');
    const ket = (p) => (p.hak.length ? esc(p.hak.join(', ')) : p.jenis === null ? 'Mendaftar, membayar, dan memantau DAM miliknya lewat nomor porsi dan OTP' : `<span class="redup">${p.tahap > d.tahap ? `Aktif mulai tahap ${p.tahap}` : 'Menunggu pendaftaran mitra'}</span>`);
    return (el) => { el.innerHTML = `<section class="panel">${tabel(['Peran', 'Hak', 'Identitas jemaah'], d.peran.map((p) => [`<b>${esc(p.nama)}</b>`, ket(p), p.jenis === null ? 'Miliknya sendiri' : !p.hak.length ? '' : !p.hak.includes('Melihat pendaftar') ? 'Tidak terlihat' : p.pribadi ? 'Lengkap, kecuali akun demo' : 'Disamarkan']), '')}</section>`; };
  });
}

addEventListener('hashchange', rute);
mulai();
