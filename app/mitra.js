'use strict';
// Mitra peternak: pendaftaran oleh peternak sendiri, database peternak, dan penugasan pesanan hewan menurut domisili jemaah dan kapasitas.
const MITRA = { DRAF: 'Belum dikirim', DIAJUKAN: 'Menunggu periksa dokumen', DOKUMEN_SAH: 'Menunggu survei kandang', LAYAK: 'Menunggu penetapan', AKTIF: 'Mitra aktif', DIKEMBALIKAN: 'Perlu diperbaiki', DITOLAK: 'Ditolak', DIBEKUKAN: 'Dibekukan' };
const TGS = { DIUSULKAN: 'Menunggu penetapan', DITETAPKAN: 'Menunggu jawaban peternak', DISANGGUPI: 'Disanggupi', DITOLAK: 'Ditolak Kementerian', DITOLAK_MITRA: 'Ditolak peternak' };
const JENIS_MITRA = { PERORANGAN: 'Perorangan', KELOMPOK: 'Kelompok ternak', KOPERASI: 'Koperasi', BADAN_USAHA: 'Badan usaha (CV atau PT)' };
const COCOK = { KAB: 'Kab/kota yang sama', PROVINSI: 'Provinsi yang sama', LINTAS: 'Provinsi lain' };
const JALUR = { LAZ: 'Lewat kanal LAZ', PELUNASAN: 'Bersama pelunasan biaya haji' };
Object.assign(AKSI_TAMBAHAN, { MITRA_DIDAFTARKAN: 'Calon mitra peternak mendaftar', MITRA_DOKUMEN: 'Dokumen calon mitra diunggah', MITRA_DIAJUKAN: 'Pendaftaran mitra dikirim', MITRA_DIKEMBALIKAN: 'Pendaftaran mitra dikembalikan', MITRA_DOKUMEN_SAH: 'Dokumen mitra sah', MITRA_LAYAK: 'Kandang mitra layak', MITRA_DITETAPKAN: 'Mitra peternak ditetapkan', MITRA_DITOLAK: 'Pendaftaran mitra ditolak', MITRA_DIBEKUKAN: 'Mitra dibekukan', MITRA_DIAKTIFKAN: 'Mitra diaktifkan lagi',
  PENUGASAN_DISUSUN: 'Penugasan peternak disusun', PENUGASAN_DITETAPKAN: 'Penugasan peternak ditetapkan', PENUGASAN_DITOLAK: 'Penugasan peternak ditolak', PENUGASAN_DISANGGUPI: 'Peternak menyanggupi pesanan', PENUGASAN_DITOLAK_MITRA: 'Peternak menolak pesanan', PETERNAK_DITUGASKAN: 'Peternak ditetapkan untuk nomor DAM' });
const namaProv = (v) => daerah(v).replace(/^Dki /, 'DKI ').replace(/^Di /, 'DI ');
const ekorN = (v) => `${n(v)} ekor`;
const yaTidakM = (v, ya, tidak) => (v ? ya : tidak);

/* ---------- pendaftaran oleh peternak ---------- */
let masukMitra = null; // { tiket, pilihan, mitra }: hanya di memori, jadi hilang saat halaman ditutup
const LANGKAH_MITRA = ['Nomor HP', 'Data usaha dan ternak', 'Dokumen', 'Verifikasi'];
const urutanMitra = (ke) => `<ol class="urutan" aria-label="Langkah pendaftaran mitra">${LANGKAH_MITRA.map((x, i) => `<li ${i + 1 < ke ? 'class="sudah"' : i + 1 === ke ? 'aria-current="step"' : ''}>${i + 1}. ${x}</li>`).join('')}</ol>`;
const BISA_UBAH_MITRA = ['DRAF', 'DIKEMBALIKAN'];

function halMitra() {
  if (!masukMitra) return masukHpMitra();
  const m = masukMitra.mitra;
  return !m || BISA_UBAH_MITRA.includes(m.status) ? formMitra() : statusMitra();
}
const kerangkaMitra = (ke, badan) => isi(`<div class="daftarkan">${kepala({ judul: 'Pendaftaran Mitra Peternak', ket: 'Untuk peternak domba dan kambing yang ingin memasok hewan DAM. Tidak perlu membuat akun.' })}${urutanMitra(ke)}<div>${badan}</div>
  <aside class="info"><h2>Yang perlu disiapkan</h2><ul><li>Nomor HP yang memakai WhatsApp</li><li>KTP penanggung jawab dan nomor rekening</li><li>Jumlah ternak dan yang siap potong saat musim haji</li><li>Foto kandang. Badan usaha juga NIB</li></ul>
    <h2>Setelah dikirim</h2><ul><li>Koordinator wilayah memeriksa dokumen</li><li>Dokter hewan menyurvei kandang dan menetapkan kapasitas</li><li>Kementerian Haji menetapkan mitra</li></ul>
    <p class="kecil redup">Pesanan dibagi menurut domisili jemaah dan sisa kapasitas kandang Anda. Lihat dan jawab pesanan di halaman ini, dengan nomor HP yang sama.</p></aside></div>`);

function masukHpMitra() {
  kerangkaMitra(1, `<form class="langkah" id="masukM" novalidate><h2>Masuk dengan nomor HP</h2><p class="kecil redup">Dipakai untuk mendaftar, melanjutkan isian, dan menjawab pesanan.</p>
    <div class="dua">${isian('hpM', 'Nomor HP (WhatsApp)', 'class="angka" inputmode="tel" maxlength="18" autocomplete="tel" placeholder="10 sampai 13 digit"')}</div>
    ${S.demo ? '<p class="kecil redup">Demo menerima angka sembarang. <button type="button" class="tautan" id="acakM">Isi angka contoh</button></p>' : ''}
    <p class="salah" id="galatM" role="alert"></p><button id="kirimM">Kirim kode OTP</button><div id="kotakOtp"></div></form>`);
  if ($('#acakM')) $('#acakM').onclick = () => { $('#hpM').value = '0800' + angkaAcak(8); };
  $('#masukM').onsubmit = (e) => {
    e.preventDefault();
    if (!periksaForm($('#masukM'))) return;
    kerjakan($('#kirimM'), $('#galatM'), async () => {
      const o = await api('/mitra/otp', { hp: $('#hpM').value });
      $('#kotakOtp').innerHTML = `${o.kode_simulasi ? `<p class="catatan">Simulasi: pesan WhatsApp ke ${esc(o.hp)} berisi kode <b class="angka" id="kodeSimulasi">${esc(o.kode_simulasi)}</b>. Belum ada pesan yang benar-benar dikirim.</p>` : `<p class="kecil redup">Kode dikirim ke ${esc(o.hp)}.</p>`}
        <label for="kode">Kode OTP, berlaku ${o.menit} menit</label><div class="sebaris"><input id="kode" class="angka" inputmode="numeric" maxlength="4" autocomplete="one-time-code" placeholder="4 digit"><button type="button" id="cekKode">Lanjut</button></div><p class="salah" id="galatKode" role="alert"></p>`;
      $('#kirimM').textContent = 'Kirim ulang kode'; $('#kirimM').className = 'kedua';
      const cek = () => kerjakan($('#cekKode'), $('#galatKode'), async () => { masukMitra = await api('/mitra/cek', { otp: o.otp, kode: $('#kode').value }); halMitra(); scrollTo(0, 0); });
      $('#cekKode').onclick = cek;
      $('#kode').onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); cek(); } };
      $('#kode').focus();
    });
  };
}
const angkaAcak = (k) => Array.from(crypto.getRandomValues(new Uint8Array(k)), (x) => x % 10).join('');
// Tiket yang habis: kembali ke langkah nomor HP. Isian yang sudah disimpan tidak hilang.
async function apiMitra(jalur, body = {}) {
  try { return await api('/mitra/' + jalur, { tiket: masukMitra.tiket, ...body }); } catch (e) { if (e.status === 410) { masukMitra = null; masukHpMitra(); kabari(e.message, 'er'); } throw e; }
}
const segarkanMitra = async () => { masukMitra.mitra = (await apiMitra('status')).mitra; };
const keluarMitra = () => { masukMitra = null; halMitra(); };

function formMitra() {
  const m = masukMitra.mitra, P = masukMitra.pilihan, v = (k) => esc(m?.[k] ?? ''), t = (j, k) => { const x = m?.ternak.find((y) => y.jenis === j); return x ? n(x[k]) : ''; };
  const bool = (k) => (m ? (m[k] ? 'ya' : 'tidak') : ''), pilihBool = (id, nama, ya, tidak, k) => isianPilih(id, nama, [['', 'Pilih'], ['ya', ya], ['tidak', tidak]], bool(k));
  let lokasi = m?.lat != null ? { lat: m.lat, lng: m.lng } : null;
  const angkaE = 'class="angka" inputmode="numeric" maxlength="7"';
  kerangkaMitra(m ? 3 : 2, `${m?.catatan && m.status === 'DIKEMBALIKAN' ? `<p class="catatan"><b>Perlu diperbaiki:</b> ${esc(m.catatan)}</p>` : ''}
    <form id="formM" novalidate>${S.demo ? `<p class="catatan">Ini situs demo. Jangan isi NIK, rekening, atau KTP sungguhan. <button type="button" class="tautan" id="contohM">Isi data contoh</button></p>` : ''}
    <section class="langkah"><h2>Data usaha</h2><div class="dua">
      ${isianPilih('jenisM', 'Jenis mitra', Object.entries(JENIS_MITRA), m?.jenis)}${isian('usahaM', 'Nama usaha atau kelompok', `minlength="3" maxlength="80" value="${v('nama_usaha')}"`)}
      ${isian('nibM', 'NIB', `class="angka" inputmode="numeric" maxlength="16" value="${v('nib')}"`, { wajib: m?.jenis === 'BADAN_USAHA', ket: '13 digit dari OSS. Wajib untuk badan usaha.' })}${isian('pjM', 'Nama penanggung jawab', `minlength="3" maxlength="80" autocomplete="name" value="${v('nama_pj')}"`, { ket: 'Sesuai KTP.' })}
      ${isian('nikM', 'NIK penanggung jawab', `class="angka" inputmode="numeric" minlength="16" maxlength="20" autocomplete="off" value="${v('nik')}"`, { ket: '16 digit.' })}</div>
      <h3>Rekening penerima pembayaran</h3><div class="dua">${isian('bankM', 'Bank', `minlength="2" maxlength="60" value="${v('bank')}"`)}${isian('rekM', 'Nomor rekening', `class="angka" inputmode="numeric" maxlength="24" autocomplete="off" value="${v('rekening')}"`)}${isian('namaRekM', 'Nama pemilik rekening', `minlength="3" maxlength="80" value="${v('nama_rekening')}"`)}</div></section>
    <section class="langkah"><div><h2>Lokasi kandang</h2><p class="kecil redup">Kab/kota kandang dicocokkan dengan domisili jemaah.</p></div><div class="dua">
      ${isianPilih('provM', 'Provinsi', [['', 'Pilih provinsi'], ...Object.keys(P.wilayah).sort().map((x) => [x, namaProv(x)])], m?.provinsi ?? '')}${isianPilih('kabM', 'Kab/kota', [['', 'Pilih provinsi dulu']], '')}
      ${isian('kecM', 'Kecamatan', `minlength="3" maxlength="60" value="${v('kecamatan')}"`)}${isian('desaM', 'Desa atau kelurahan', `minlength="3" maxlength="60" value="${v('desa')}"`)}</div>
      ${isian('alamatM', 'Alamat kandang', `minlength="3" maxlength="160" value="${v('alamat')}"`)}
      <div class="dua">${pilihBool('trukM', 'Akses jalan', 'Bisa dilalui truk', 'Hanya mobil bak kecil', 'akses_truk')}<div><span class="labelSaja">Titik lokasi (boleh dikosongkan)</span><div class="sebaris lepas"><button type="button" class="kedua" id="gpsM">Ambil lokasi saya</button><span class="kecil redup" id="ketGpsM" role="status"></span></div></div></div></section>
    <section class="langkah"><div><h2>Kapasitas ternak</h2><p class="kecil redup">Siap potong berarti cukup umur dan bobotnya paling sedikit 25 kg saat musim haji ${n(S.musim.tahun_h).replace('.', '')} H.</p></div>
      ${['DOMBA', 'KAMBING'].map((j) => { const nama = j === 'DOMBA' ? 'Domba' : 'Kambing'; return `<div class="dua">${isian(`pop${j}`, `${nama}: seluruh populasi (ekor)`, `${angkaE} value="${t(j, 'populasi')}"`, { wajib: false })}${isian(`siap${j}`, `${nama}: siap potong (ekor)`, `${angkaE} value="${t(j, 'siap')}"`, { wajib: false })}</div>`; }).join('')}
      <div class="dua">${isian('kandangM', 'Kapasitas kandang (ekor)', `${angkaE} value="${m ? n(m.kapasitas_kandang) : ''}"`)}${isian('mingguM', 'Mampu kirim per minggu (ekor)', `${angkaE} value="${m ? n(m.kirim_per_minggu) : ''}"`)}${isian('mulaiM', 'Siap kirim mulai', `type="date" value="${v('siap_mulai')}"`)}</div></section>
    <section class="langkah"><h2>Kesehatan ternak</h2><div class="dua">${pilihBool('pmkM', 'Vaksin PMK', 'Sudah divaksin', 'Belum divaksin', 'vaksin_pmk')}${pilihBool('sakitM', 'Penyakit menular 6 bulan terakhir', 'Pernah ada', 'Tidak ada', 'penyakit_menular')}${isian('drhM', 'Dokter hewan atau mantri langganan', `maxlength="80" value="${v('dokter_hewan')}"`, { wajib: false, ket: 'Boleh dikosongkan.' })}</div>
      <p class="salah" id="galatForm" role="alert"></p><div class="sebaris lepas"><button id="simpanM" ${m ? 'class="kedua"' : ''}>${m ? 'Simpan perubahan' : 'Simpan dan lanjut ke dokumen'}</button><button type="button" class="tautan" id="keluarM">Ganti nomor HP</button></div></section></form>
    <div id="dokM"></div>`);
  const isiKab = (kab) => { const d = P.wilayah[$('#provM').value]; $('#kabM').innerHTML = `<option value="">${d ? 'Pilih kab/kota' : 'Pilih provinsi dulu'}</option>${(d ?? []).map((k) => `<option value="${esc(k)}">${esc(daerah(k))}</option>`).join('')}`; $('#kabM').value = kab ?? ''; };
  const ketGps = () => { $('#ketGpsM').textContent = lokasi ? `${lokasi.lat.toFixed(5)}, ${lokasi.lng.toFixed(5)}` : 'Tekan saat berada di kandang.'; };
  isiKab(m?.kab_kota); ketGps();
  $('#provM').onchange = () => isiKab();
  $('#jenisM').onchange = () => { $('#nibM').required = $('#jenisM').value === 'BADAN_USAHA'; };
  $('#keluarM').onclick = keluarMitra;
  $('#gpsM').onclick = () => { $('#ketGpsM').textContent = 'Mencari lokasi…'; if (!navigator.geolocation) { $('#ketGpsM').textContent = 'Perangkat ini tidak punya GPS.'; return; } navigator.geolocation.getCurrentPosition((p) => { lokasi = { lat: p.coords.latitude, lng: p.coords.longitude }; if ($('#ketGpsM')) ketGps(); }, () => { if ($('#ketGpsM')) $('#ketGpsM').textContent = 'Lokasi tidak didapat. Izinkan lokasi untuk situs ini.'; }, { enableHighAccuracy: true, timeout: 20000 }); };
  if ($('#contohM')) $('#contohM').onclick = () => {
    const x = { jenisM: 'KELOMPOK', usahaM: 'Kelompok Ternak Contoh', nibM: '', pjM: 'Peternak Contoh', nikM: '35' + angkaAcak(14), bankM: 'Bank Contoh', rekM: '00' + angkaAcak(10), namaRekM: 'Peternak Contoh', provM: 'JAWA TIMUR', kecM: 'Kecamatan Contoh', desaM: 'Desa Contoh', alamatM: 'Dusun Contoh RT 01', trukM: 'ya', popDOMBA: '120', siapDOMBA: '80', popKAMBING: '30', siapKAMBING: '10', kandangM: '150', mingguM: '40', mulaiM: '2027-04-15', pmkM: 'ya', sakitM: 'tidak', drhM: '' };
    for (const [k, nilai] of Object.entries(x)) { $('#' + k).value = nilai; lepasTanda($('#' + k)); }
    isiKab('KAB. TUBAN'); lepasTanda($('#kabM')); $('#nibM').required = false;
  };
  const simpan = () => apiMitra('simpan', { jenis: $('#jenisM').value, nama_usaha: $('#usahaM').value, nib: $('#nibM').value, nama_pj: $('#pjM').value, nik: $('#nikM').value, bank: $('#bankM').value, rekening: $('#rekM').value, nama_rekening: $('#namaRekM').value, provinsi: $('#provM').value, kab_kota: $('#kabM').value, kecamatan: $('#kecM').value, desa: $('#desaM').value, alamat: $('#alamatM').value, lokasi,
    akses_truk: $('#trukM').value === 'ya', kapasitas_kandang: $('#kandangM').value, kirim_per_minggu: $('#mingguM').value, siap_mulai: $('#mulaiM').value, vaksin_pmk: $('#pmkM').value === 'ya', penyakit_menular: $('#sakitM').value === 'ya', dokter_hewan: $('#drhM').value,
    ternak: Object.fromEntries(['DOMBA', 'KAMBING'].map((j) => [j, { populasi: $(`#pop${j}`).value, siap: $(`#siap${j}`).value }])) });
  $('#formM').onsubmit = (e) => { e.preventDefault(); if (periksaForm($('#formM'))) kerjakan($('#simpanM'), $('#galatForm'), async () => { const baru = !masukMitra.mitra; await simpan(); await segarkanMitra(); kabari('Data usaha tersimpan'); halMitra(); if (baru) $('#dokM').scrollIntoView(); }); };
  if (m) dokumenMitra(simpan);
}
// Gambar contoh untuk demo. Angka acak membuat setiap berkas berbeda.
function gambarContoh(teks) {
  const k = document.createElement('canvas'), x = k.getContext('2d'); k.width = 1000; k.height = 640;
  x.fillStyle = 'white'; x.fillRect(0, 0, 1000, 640); x.fillStyle = 'black'; x.textAlign = 'center'; x.font = '700 64px Inter,sans-serif'; x.fillText('CONTOH', 500, 280); x.font = '400 32px Inter,sans-serif'; x.fillText(teks, 500, 350); x.fillText(angkaAcak(10), 500, 410);
  return k.toDataURL('image/jpeg', 0.85).split(',')[1];
}
function dokumenMitra(simpan) {
  const { mitra: m, pilihan: P } = masukMitra, ada = (k) => m.dokumen.find((d) => d.jenis === k), harus = (d) => d.wajib || (d.kode === 'NIB' && m.jenis === 'BADAN_USAHA'), kurang = P.dokumen.filter((d) => harus(d) && !ada(d.kode));
  $('#dokM').innerHTML = `<section class="langkah"><div><h2>Dokumen</h2><p class="kecil redup">Foto atau PDF, paling besar 1 MB. Foto dikecilkan otomatis.</p></div><ul class="berkasM">${P.dokumen.map((d) => `<li><div><label for="dok${d.kode}">${esc(d.nama)}</label><small>${ada(d.kode) ? `Terunggah ${waktu(ada(d.kode).pada)}` : harus(d) ? 'Wajib' : 'Boleh dikosongkan'}</small></div>${ada(d.kode) ? label('ok', 'Ada') : harus(d) ? label('wa', 'Belum') : ''}
      <input type="file" id="dok${d.kode}" data-dok="${d.kode}" accept="image/*,application/pdf">${S.demo ? `<button type="button" class="kedua" data-contoh="${d.kode}">Pakai contoh</button>` : ''}</li>`).join('')}</ul><p class="salah" id="galatDok" role="alert"></p></section>
    <form class="langkah" id="kirimF" novalidate><h2>Pernyataan</h2><label class="setuju"><input type="checkbox" id="setujuM" required><span>Data ini benar. Saya bersedia kandang disurvei, hanya mengirim hewan sehat yang memenuhi syarat umur dan bobot, dan menerima pesanan sesuai kapasitas yang ditetapkan.</span></label>
      ${kurang.length ? `<p class="kecil redup">Belum bisa dikirim. Unggah dulu: ${kurang.map((d) => esc(d.nama)).join(', ')}.</p>` : ''}<p class="salah" role="alert"></p><button ${kurang.length ? 'disabled' : ''}>Kirim pendaftaran</button></form>`;
  const unggah = async (jenis, berkas) => { await apiMitra('dokumen', { jenis, berkas }); await segarkanMitra(); kabari('Dokumen tersimpan'); dokumenMitra(simpan); };
  $('#dokM').querySelectorAll('[data-dok]').forEach((el) => { el.onchange = () => { if (el.files[0]) kerjakan(el, $('#galatDok'), async () => unggah(el.dataset.dok, await bacaIsian(el.id))); }; });
  tiap($('#dokM'), 'contoh', (k, b) => kerjakan(b, $('#galatDok'), () => unggah(k, gambarContoh(P.dokumen.find((d) => d.kode === k).nama))));
  const f = $('#kirimF');
  // Isian yang diubah setelah disimpan ikut tersimpan dulu, supaya yang terkirim sama dengan yang terlihat.
  f.onsubmit = (e) => { e.preventDefault(); if (periksaForm($('#formM')) && periksaForm(f)) kerjakan($('button', f), $('.salah', f), async () => { await simpan(); await apiMitra('kirim', { pernyataan: $('#setujuM').checked }); await segarkanMitra(); halMitra(); scrollTo(0, 0); kabari('Pendaftaran terkirim'); }); };
}
const tahapMitra = (m) => tahapan([['Pendaftaran dikirim', m.dikirim_pada], ['Dokumen diperiksa koordinator wilayah', m.diperiksa_pada], ['Kandang disurvei dokter hewan', m.disurvei_pada, m.kapasitas_disetujui && `Kapasitas ${ekorN(m.kapasitas_disetujui)}`], [m.status === 'DITOLAK' ? 'Ditolak Kementerian Haji' : 'Ditetapkan Kementerian Haji', m.ditetapkan_pada]]);
function statusMitra() {
  const m = masukMitra.mitra, baru = m.tugas.filter((g) => g.status === 'DITETAPKAN'), lain = m.tugas.filter((g) => g.status !== 'DITETAPKAN'), jemaah = (g) => g.daerah.map((x) => `${esc(daerah(x.kab))} (${n(x.n)})`).join(', ');
  isi(`<div class="daftar"><section class="terbit"><h1>${esc(m.nama_usaha)}</h1><div><p>Nomor mitra</p><p class="nomor angka">${esc(m.nomor)}</p></div>
      <dl><dt>Status</dt><dd>${MITRA[m.status]}</dd><dt>Kandang</dt><dd>${esc(daerah(m.kab_kota))}, ${esc(namaProv(m.provinsi))}</dd>${m.kapasitas_disetujui ? `<dt>Kapasitas disetujui</dt><dd>${ekorN(m.kapasitas_disetujui)}</dd>` : ''}</dl>
      <div class="aksi"><button type="button" class="kedua" id="segarM">Muat ulang</button><button type="button" class="kedua" id="keluarM">Keluar</button></div></section>
    ${m.catatan && m.status !== 'AKTIF' ? `<p class="catatan"><b>${m.status === 'DIBEKUKAN' ? 'Alasan pembekuan' : 'Alasan'}:</b> ${esc(m.catatan)}</p>` : ''}
    ${baru.map((g) => `<section class="langkah"><div class="baris"><h2>Pesanan baru ${esc(g.nomor)}</h2>${status(g.status, 'Perlu dijawab')}</div><dl><dt>Hewan</dt><dd>${ekorN(g.jumlah)}</dd><dt>Dari</dt><dd>${esc(g.laz)}</dd><dt>Domisili jemaah</dt><dd>${jemaah(g)}</dd></dl>
      <div class="sebaris lepas"><button type="button" data-sanggup="${esc(g.nomor)}">Sanggupi</button><button type="button" class="bahaya" data-tolak="${esc(g.nomor)}">Tidak sanggup</button></div></section>`).join('')}
    ${m.status === 'DITOLAK' ? '<section class="langkah"><h2>Daftar ulang</h2><p>Pendaftaran baru bisa dibuat dengan nomor HP yang sama.</p><button type="button" id="ulangM">Isi pendaftaran baru</button></section>' : ''}
    ${['AKTIF', 'DIBEKUKAN'].includes(m.status) ? `<section class="langkah"><h2>Pesanan</h2>${tabel(['Nomor', '#Hewan', 'Domisili jemaah', 'Status', 'Kemajuan'], lain.map((g) => [`<span class="angka">${esc(g.nomor)}</span><small>${esc(pendek(g.laz))}</small>`, g.jumlah ? n(g.jumlah) : 'Dilepas', jemaah(g), status(g.status, TGS[g.status]), g.status === 'DISANGGUPI' ? `${n(g.dicatat)} dialokasikan, ${n(g.diterima)} diterima RPH` : '']), baru.length ? 'Belum ada pesanan lain.' : 'Belum ada pesanan. Pesanan muncul di sini setelah ditetapkan Kementerian Haji.')}</section>` : ''}
    <section class="langkah"><h2>Verifikasi</h2>${tahapMitra(m)}</section></div>`);
  $('#keluarM').onclick = keluarMitra;
  $('#segarM').onclick = () => kerjakan($('#segarM'), $('#kabar'), async () => { await segarkanMitra(); halMitra(); });
  if ($('#ulangM')) $('#ulangM').onclick = () => { masukMitra.mitra = null; halMitra(); scrollTo(0, 0); };
  const usai = async (D, pesan) => { D?.close(); await segarkanMitra(); halMitra(); kabari(pesan); };
  tiap($('#isi'), 'sanggup', (v) => { const g = baru.find((x) => x.nomor === v); konfirmasi({ judul: `Sanggupi ${esc(v)}?`, tombol: 'Sanggupi pesanan', isi: `<p>Anda menyatakan siap mengirim <b>${ekorN(g.jumlah)}</b> yang sehat dan memenuhi syarat. Jawaban ini tidak bisa ditarik.</p>`, kirim: async () => { await apiMitra('jawab', { nomor: v, sanggup: true }); await usai(null, 'Pesanan disanggupi'); } }); });
  tiap($('#isi'), 'tolak', (v) => tanya({ judul: `Tidak sanggup ${esc(v)}`, isi: `<p>Pesanannya dialihkan ke peternak lain.</p>${isian('alasan', 'Alasan')}`, tombol: 'Kirim jawaban', bahaya: true, kirim: async (D) => { await apiMitra('jawab', { nomor: v, sanggup: false, alasan: $('#alasan').value }); await usai(D, 'Pesanan ditolak'); } }));
  $('#isi').focus({ preventScroll: true });
}

/* ---------- database peternak ---------- */
const nomorBtn = (v, kunci) => `<button type="button" class="tautan angka" data-${kunci}="${esc(v)}">${esc(v)}</button>`;
function halPeternak() {
  const P = bacaParam(), verif = ['mitra.periksa', 'mitra.survei', 'mitra.tetapkan'].some(boleh), laz = S.pengguna.jenis === 'LAZ';
  const tabs = ['SEMUA', ...(laz ? [] : ['DIAJUKAN', 'DOKUMEN_SAH', 'LAYAK']), 'AKTIF', ...(laz ? [] : ['DIKEMBALIKAN', 'DITOLAK']), 'DIBEKUKAN'];
  let t = Math.max(0, tabs.indexOf(P.get('tab') ?? '')), hal = Number(P.get('hal')) || 1, cari = P.get('q') || '', ketik = false;
  halaman({ judul: 'Data Peternak', ket: `Mitra pemasok hewan DAM, dengan lokasi dan kapasitasnya.${S.pengguna.demo ? ' Data pribadi disamarkan.' : ''}` }, async () => {
    const d = await api(`/mitra?status=${t ? tabs[t] : ''}&hal=${hal}&q=${encodeURIComponent(cari)}`);
    return (el, muat) => {
      const akhir = Math.max(1, Math.ceil(d.total / d.per_halaman)), r = d.ringkas, semua = Object.values(d.jumlah).reduce((a, b) => a + b, 0), antre = ['DIAJUKAN', 'DOKUMEN_SAH', 'LAYAK'].reduce((a, k) => a + (d.jumlah[k] ?? 0), 0);
      if (hal > akhir) { hal = akhir; muat(); return; }
      simpanParam({ tab: t ? tabs[t] : '', q: cariAman(cari), hal });
      const sisaKetik = $('#qm')?.value ?? cari;
      el.innerHTML = `${ringkas([[n(r.aktif), 'Mitra aktif', `di ${n(r.daerah)} kab/kota`], [n(r.kapasitas), 'Kapasitas disetujui (ekor)', 'Hasil survei dokter hewan'], [n(r.terpakai), 'Sudah ditugaskan (ekor)', persen(r.terpakai, r.kapasitas)], [n(r.kapasitas - r.terpakai), 'Sisa kapasitas (ekor)'], ...(laz ? [] : [[n(antre), 'Dalam verifikasi', antre ? 'Calon mitra' : 'Tidak ada']])])}
        ${tab(tabs.map((k) => [k === 'SEMUA' ? 'Semua' : MITRA[k], k === 'SEMUA' ? semua : d.jumlah[k] ?? 0]), t)}
        <section class="panel"><div class="alat"><h2>${t ? MITRA[tabs[t]] : 'Semua peternak'}</h2><div class="saring"><form id="cariM" class="cari" role="search">${ikon('cari')}<input type="search" id="qm" maxlength="60" placeholder="Nomor, nama usaha, atau daerah" aria-label="Cari peternak" value="${esc(cari)}"></form><button type="button" class="kedua" id="unduhM" ${d.total ? '' : 'disabled'}>${ikon('unduh')}Unduh CSV</button></div></div>
        ${tabel(['Nomor', 'Usaha', 'Kandang', '#Siap potong', '#Kapasitas disetujui', '#Sisa', 'Status', ''], d.baris.map((m) => [nomorBtn(m.nomor, 'mitra'), `${esc(m.nama_usaha)}<small>${JENIS_MITRA[m.jenis]} · ${esc(m.nama_pj)}</small>${m.contoh ? label('nt', 'Data contoh') : ''}`, `${esc(daerah(m.kab_kota))}<small>${esc(namaProv(m.provinsi))}</small>`, `${n(m.siap)}<small>dari ${n(m.populasi)} ekor</small>`, m.kapasitas_disetujui === null ? 'Belum' : n(m.kapasitas_disetujui), m.kapasitas_disetujui === null ? '' : n(m.kapasitas_disetujui - m.terpakai), status(m.status, MITRA[m.status]),
          verif ? `<button type="button" class="kedua" data-mitra="${esc(m.nomor)}">${aksiMitra(m) ? 'Periksa' : 'Rincian'}</button>` : '']), cari ? 'Tidak ada peternak yang cocok dengan pencarian.' : t ? 'Tidak ada peternak dengan status ini.' : 'Belum ada peternak yang mendaftar. Peternak mendaftar sendiri dari halaman depan, pilihan Peternak.')}
        <div class="hal">${navHal(hal, akhir, d.total, d.per_halaman)}</div></section>`;
      pasangTab(el, (v) => { t = v; hal = 1; muat(); }); pasangHal(el, (v) => { hal = v; muat(); });
      tiap(el, 'mitra', (v) => rincianMitra(v, muat));
      ketik = cariLangsung('#cariM', '#qm', { cari, ketik, sisaKetik, terapkan: (v) => { cari = v; hal = 1; ketik = true; muat(); } });
      $('#unduhM').onclick = () => konfirmasi({ judul: 'Unduh data peternak?', tombol: 'Unduh CSV', isi: '<p>Unduhan ini tercatat di jejak audit atas nama Anda.</p>', kirim: async () => {
        const x = await api('/mitra/ekspor', { status: t ? tabs[t] : '', q: cari });
        unduhCsv(`peternak-${new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10)}.csv`, ['Nomor', 'Nama usaha', 'Jenis', 'Penanggung jawab', 'Kab/kota', 'Provinsi', 'Populasi', 'Siap potong', 'Kapasitas disetujui', 'Sudah ditugaskan', 'Kirim per minggu', 'Siap mulai', 'Status'], x.baris.map((m) => [m.nomor, m.nama_usaha, JENIS_MITRA[m.jenis], m.nama_pj, daerah(m.kab_kota), namaProv(m.provinsi), m.populasi, m.siap, m.kapasitas_disetujui, m.terpakai, m.kirim_per_minggu, tgl(m.siap_mulai), MITRA[m.status]]));
        kabari(`${n(x.baris.length)} peternak diunduh`);
      } });
    };
  });
}
const aksiMitra = (m) => (m.status === 'DIAJUKAN' && boleh('mitra.periksa') ? 'periksa' : m.status === 'DOKUMEN_SAH' && boleh('mitra.survei') ? 'survei' : m.status === 'LAYAK' && boleh('mitra.tetapkan') ? 'tetapkan' : null);
async function rincianMitra(nomor, sesudah) {
  try {
    const { mitra: m, ternak, dokumen } = await api('/mitra/' + nomor), a = aksiMitra(m), siap = ternak.reduce((x, t) => x + t.siap, 0), dt = (nama, isiD, kelas = '') => (isiD === undefined || isiD === null || isiD === '' ? '' : `<dt>${nama}</dt><dd ${kelas && `class="${kelas}"`}>${isiD}</dd>`);
    const D = rincianSamping(`<div class="susun">${judulDialog(esc(m.nomor), status(m.status, MITRA[m.status]))}${m.contoh ? '<p class="catatan">Peternak contoh dari tombol Lanjutkan simulasi.</p>' : ''}${m.catatan ? `<p class="catatan">${esc(m.catatan)}</p>` : ''}
      <div><h3>Usaha</h3><dl>${dt('Nama usaha', esc(m.nama_usaha))}${dt('Jenis', JENIS_MITRA[m.jenis])}${dt('NIB', esc(m.nib ?? ''), 'angka')}${dt('Penanggung jawab', esc(m.nama_pj))}${dt('NIK', esc(m.nik_samar ?? ''), 'angka')}${dt('Nomor HP', esc(m.hp_samar ?? ''), 'angka')}${m.bank ? dt('Rekening', `${esc(m.bank)} <span class="angka">${esc(m.rekening_samar)}</span>, ${esc(m.nama_rekening)}`) : ''}</dl></div>
      <div><h3>Kandang</h3><dl>${dt('Lokasi', `${m.alamat ? `${esc(m.alamat)}, ` : ''}${esc(m.desa)}, ${esc(m.kecamatan)}, ${esc(daerah(m.kab_kota))}, ${esc(namaProv(m.provinsi))}`)}${m.lat != null ? dt('Titik', `${m.lat.toFixed(5)}, ${m.lng.toFixed(5)}`, 'angka') : ''}${dt('Akses jalan', yaTidakM(m.akses_truk, 'Bisa dilalui truk', 'Hanya mobil bak kecil'))}${dt('Kapasitas kandang', ekorN(m.kapasitas_kandang))}</dl></div>
      <div><h3>Kapasitas ternak</h3>${tabel(['Ternak', '#Populasi', '#Siap potong'], ternak.map((t) => [t.jenis === 'DOMBA' ? 'Domba' : 'Kambing', n(t.populasi), n(t.siap)]), '')}<dl>${dt('Kirim per minggu', ekorN(m.kirim_per_minggu))}${dt('Siap mulai', tglPanjang(m.siap_mulai))}${m.kapasitas_disetujui ? dt('Kapasitas disetujui', `${ekorN(m.kapasitas_disetujui)}, ${n(m.terpakai)} sudah ditugaskan`) : ''}</dl></div>
      <div><h3>Kesehatan</h3><dl>${dt('Vaksin PMK', yaTidakM(m.vaksin_pmk, 'Sudah', 'Belum'))}${dt('Penyakit menular', yaTidakM(m.penyakit_menular, '<span class="putus">Pernah ada dalam 6 bulan terakhir</span>', 'Tidak ada'))}${dt('Dokter hewan', esc(m.dokter_hewan ?? ''))}</dl></div>
      ${dokumen.length ? `<div><h3>Dokumen</h3>${dokumen.map((d) => `<figure class="bukti">${!d.tautan ? '<p class="kosong">Tidak ditampilkan untuk akun ini karena memuat data pribadi.</p>' : d.tipe === 'image/jpeg' ? `<a href="${esc(d.tautan)}" target="_blank" rel="noopener"><img src="${esc(d.tautan)}" alt="${esc(d.nama)}"></a>` : `<p><a class="tombol" href="${esc(d.tautan)}">Unduh PDF</a></p>`}<figcaption><b>${esc(d.nama)}</b><br>${waktu(d.pada)}</figcaption></figure>`).join('')}</div>` : ''}
      <div><h3>Verifikasi</h3>${tahapan([['Pendaftaran dikirim', m.dikirim_pada], ['Dokumen sah', m.diperiksa_pada, esc(m.pemeriksa ?? '')], ['Kandang layak', m.disurvei_pada, esc(m.penyurvei ?? '')], [m.status === 'DITOLAK' ? 'Ditolak Kementerian' : 'Ditetapkan Kementerian', m.ditetapkan_pada, esc(m.penetap ?? '')]])}</div>
      <div class="tindakan"><button type="button" class="kedua" id="tutup">Tutup</button><span class="sebaris">${a ? `<button type="button" class="bahaya" id="kembaliM">Kembalikan</button>${a === 'tetapkan' ? '<button type="button" class="bahaya" id="tolakM">Tolak</button>' : ''}<button type="button" id="yaM">${{ periksa: 'Dokumen sah', survei: 'Kandang layak', tetapkan: 'Tetapkan mitra' }[a]}</button>` : boleh('mitra.tetapkan') && m.status === 'AKTIF' ? '<button type="button" class="bahaya" id="bekuM">Bekukan</button>' : boleh('mitra.tetapkan') && m.status === 'DIBEKUKAN' ? '<button type="button" id="aktifM">Aktifkan lagi</button>' : ''}</span></div></div>`);
    const kirim = async (jalur, body, pesan) => { await api(`/mitra/${nomor}/${jalur}`, body); $('#dialog').close(); kabari(pesan); await sesudah(); }, pasang = (id, fn) => { const k = $(id, D); if (k) k.onclick = fn; };
    pasang('#kembaliM', () => tanya({ judul: `Kembalikan ${esc(nomor)}`, isi: isian('alasan', 'Yang harus diperbaiki', '', { ket: 'Dibaca peternaknya.' }), tombol: 'Kembalikan', bahaya: true, kirim: () => kirim(a, { sah: false, layak: false, putusan: 'KEMBALIKAN', alasan: $('#alasan').value }, `${nomor} dikembalikan ke peternak`) }));
    pasang('#tolakM', () => tanya({ judul: `Tolak ${esc(nomor)}`, isi: `<p>Peternak harus mendaftar ulang dari awal.</p>${isian('alasan', 'Alasan penolakan', '', { ket: 'Dibaca peternaknya.' })}`, tombol: 'Tolak pendaftaran', bahaya: true, kirim: () => kirim('tetapkan', { putusan: 'TOLAK', alasan: $('#alasan').value }, `${nomor} ditolak`) }));
    pasang('#bekuM', () => tanya({ judul: `Bekukan ${esc(nomor)}`, isi: `<p>Peternak ini tidak menerima pesanan baru. Pesanan yang belum ada hewannya kembali ke antrean.</p>${isian('alasan', 'Alasan pembekuan', '', { ket: 'Dibaca peternaknya.' })}`, tombol: 'Bekukan mitra', bahaya: true, kirim: () => kirim('bekukan', { aktif: false, alasan: $('#alasan').value }, `${nomor} dibekukan`) }));
    pasang('#aktifM', () => konfirmasi({ judul: `Aktifkan ${esc(nomor)}?`, tombol: 'Aktifkan lagi', isi: '<p>Peternak ini bisa menerima pesanan lagi.</p>', kirim: () => kirim('bekukan', { aktif: true }, `${nomor} aktif lagi`) }));
    pasang('#yaM', () => (a === 'survei' ? tanya({ judul: `Hasil survei ${esc(nomor)}`, isi: `<p>Peternak menyatakan ${ekorN(siap)} siap potong. Isi jumlah yang benar-benar layak dipasok.</p>${isian('kapM', 'Kapasitas disetujui (ekor)', `class="angka" inputmode="numeric" maxlength="7" value="${n(Math.min(siap, m.kapasitas_kandang))}"`)}`, tombol: 'Simpan hasil survei', kirim: () => kirim('survei', { layak: true, kapasitas: $('#kapM').value }, `${nomor} menunggu penetapan Kementerian`) })
      : a === 'periksa' ? konfirmasi({ judul: `Dokumen ${esc(nomor)} sah?`, tombol: 'Dokumen sah', isi: '<p>Data usaha, KTP, dan foto kandangnya sudah cocok. Berikutnya dokter hewan menyurvei kandang.</p>', kirim: () => kirim('periksa', { sah: true }, `${nomor} menunggu survei kandang`) })
        : konfirmasi({ judul: `Tetapkan ${esc(nomor)}?`, tombol: 'Tetapkan mitra', isi: `<p>Peternak ini menjadi mitra SiDAM Haji dan bisa menerima pesanan.</p><dl><dt>Usaha</dt><dd>${esc(m.nama_usaha)}</dd><dt>Kandang</dt><dd>${esc(daerah(m.kab_kota))}</dd><dt>Kapasitas</dt><dd>${ekorN(m.kapasitas_disetujui)}</dd></dl>`, kirim: () => kirim('tetapkan', { putusan: 'SETUJU' }, `${nomor} menjadi mitra aktif`) })));
  } catch (e) { kabari(e.message, 'er'); }
}

/* ---------- penugasan ---------- */
const cocokHtml = (g) => [['KAB', g.kab], ['PROVINSI', g.provinsi_n], ['LINTAS', g.lintas]].filter(([, x]) => x).map(([k, x]) => `${COCOK[k]}: ${n(x)}`).join('<br>') + (g.terjauh ? `<small>Terjauh ± ${n(g.terjauh)} km</small>` : '');
function halPenugasan() {
  const P = bacaParam(), tabs = ['SEMUA', ...Object.keys(TGS)], MAKS_DAERAH = 20;
  let t = Math.max(0, tabs.indexOf(P.get('tab') ?? '')), hal = Number(P.get('hal')) || 1;
  if (!P.get('tab') && boleh('penugasan.tetapkan')) t = tabs.indexOf('DIUSULKAN');
  halaman({ judul: 'Penugasan Peternak', ket: 'Pesanan hewan dibagi menurut domisili jemaah dan sisa kapasitas peternak. Disusun operator, ditetapkan Kementerian, lalu disanggupi peternak.', aksi: boleh('penugasan.susun') ? '<button type="button" id="susunG">Susun penugasan</button>' : '' }, async () => {
    const d = await api(`/penugasan?status=${t ? tabs[t] : ''}&hal=${hal}`);
    return (el, muat) => {
      const akhir = Math.max(1, Math.ceil(d.total / d.per_halaman)), semua = Object.values(d.jumlah).reduce((a, b) => a + b, 0), putus = boleh('penugasan.tetapkan') && tabs[t] === 'DIUSULKAN' && d.baris.length, e = (k) => d.ekor[k] ?? 0, kurang = d.daerah.filter((x) => x.sisa < x.menunggu).length;
      if (hal > akhir) { hal = akhir; muat(); return; }
      simpanParam({ tab: tabs[t], hal });
      el.innerHTML = `${ringkas([[n(d.menunggu), 'Jemaah menunggu peternak', d.menunggu ? `dari ${n(d.daerah.length)} kab/kota` : 'Tidak ada'], [n(e('DIUSULKAN')), 'Menunggu penetapan (ekor)', `${n(d.jumlah.DIUSULKAN ?? 0)} penugasan`], [n(e('DITETAPKAN')), 'Menunggu jawaban peternak (ekor)', `${n(d.jumlah.DITETAPKAN ?? 0)} penugasan`], [n(e('DISANGGUPI')), 'Disanggupi peternak (ekor)', `${n(d.jumlah.DISANGGUPI ?? 0)} penugasan`]])}
        ${d.daerah.length ? `<section class="panel"><h2>Kebutuhan dan kapasitas per daerah</h2><p class="kecil redup">${kurang ? `${n(kurang)} kab/kota kekurangan peternak setempat. Kebutuhannya diisi peternak terdekat di provinsi yang sama.` : 'Kapasitas setempat cukup untuk semua kab/kota ini.'}</p>${tabel(['Domisili jemaah', '#Jemaah menunggu', '#Mitra setempat', '#Sisa kapasitas', '#Kekurangan'], d.daerah.slice(0, MAKS_DAERAH).map((x) => { const k = Math.max(0, x.menunggu - x.sisa); return [esc(daerah(x.kab_kota)), n(x.menunggu), n(x.mitra), n(x.sisa), k ? `<span class="putus">${n(k)}</span>` : 'Cukup']; }), '')}${d.daerah.length > MAKS_DAERAH ? `<p class="kecil redup">Menampilkan ${MAKS_DAERAH} dari ${n(d.daerah.length)} kab/kota, dari kekurangan terbesar.</p>` : ''}</section>` : ''}
        ${tab(tabs.map((k) => [k === 'SEMUA' ? 'Semua' : TGS[k], k === 'SEMUA' ? semua : d.jumlah[k] ?? 0]), t)}
        <section class="panel"><h2>${t ? TGS[tabs[t]] : 'Semua penugasan'}</h2>${putus ? bilahMassal('<button type="button" class="bahaya" id="tolakG">Tolak</button><button type="button" id="setujuG">Tetapkan</button>') : ''}
        ${tabel([...(putus ? [null] : []), 'Nomor', 'Peternak', 'LAZ', '#Hewan', 'Kesesuaian domisili', 'Status', ''], d.baris.map((g) => [...(putus ? [kotakPilih('tgs', g.nomor)] : []), nomorBtn(g.nomor, 'tgs'), `${esc(g.nama_usaha)}<small>${esc(daerah(g.kab_kota))}</small>`, esc(pendek(g.laz)), n(g.jumlah), cocokHtml(g), `${status(g.status, TGS[g.status])}${g.alasan_tolak ? `<small>${esc(g.alasan_tolak)}</small>` : ''}`, `<button type="button" class="kedua" data-tgs="${esc(g.nomor)}">Rincian</button>`]), t ? 'Tidak ada penugasan dengan status ini.' : 'Belum ada penugasan. Nomor DAM bisa ditugaskan setelah pimpinan LAZ mengesahkan dananya.')}
        <div class="hal">${navHal(hal, akhir, d.total, d.per_halaman)}</div></section>`;
      pasangTab(el, (v) => { t = v; hal = 1; muat(); }); pasangHal(el, (v) => { hal = v; muat(); });
      tiap(el, 'tgs', (v) => rincianTugas(v, muat));
      if ($('#susunG')) { $('#susunG').disabled = !d.menunggu; $('#susunG').onclick = () => tanya({ judul: 'Susun penugasan', tombol: 'Cocokkan dan ajukan', isi: `<p>${n(d.menunggu)} jemaah yang dananya sudah sah dicocokkan dengan peternak di kab/kota yang sama, lalu yang terdekat di provinsi yang sama. Tidak ada yang melebihi sisa kapasitasnya.</p>${isianPilih('lazG', 'LAZ', [['', 'Semua LAZ'], ...d.per_laz.map((x) => [x.id, `${pendek(x.nama)} (${n(x.menunggu)})`])], '', { wajib: false })}
        <label class="setuju"><input type="checkbox" id="lintasG"><span>Sertakan peternak dari provinsi lain untuk jemaah yang belum mendapat peternak</span></label>`, kirim: async (D) => { const r = await api('/penugasan', { laz_id: $('#lazG').value, lintas: $('#lintasG').checked }); D.close(); t = 0; hal = 1; await muat(); kabari(`${n(r.jumlah)} jemaah mendapat peternak di ${n(r.penugasan.length)} penugasan${r.tersisa ? `, ${n(r.tersisa)} masih menunggu` : ''}`); } }); }
      if (!putus) return;
      const dipilih = pasangMassal(el, 'tgs', { satuan: 'penugasan', ajakan: 'Pilih penugasan yang sudah diperiksa' });
      $('#setujuG').onclick = () => putuskanTugas(dipilih(), true, muat); $('#tolakG').onclick = () => putuskanTugas(dipilih(), false, muat);
    };
  });
}
function putuskanTugas(nomor, setuju, muat) {
  const sebut = nomor.length === 1 ? esc(nomor[0]) : `${n(nomor.length)} penugasan`, usai = async (body, pesan) => { await api('/penugasan/putus', { nomor, ...body }); if ($('#dialog').open) $('#dialog').close(); kabari(pesan); await muat(); };
  if (setuju) return konfirmasi({ judul: `Tetapkan ${sebut}?`, tombol: 'Tetapkan', isi: '<p>Pesanannya diteruskan ke peternak. Hewan baru bisa dialokasikan setelah peternak menyanggupi.</p>', kirim: () => usai({ setuju: true }, 'Pesanan diteruskan ke peternak') });
  return tanya({ judul: `Tolak ${sebut}`, isi: `<p>Nomor DAM-nya kembali menunggu peternak.</p>${isian('alasan', 'Alasan penolakan')}`, tombol: 'Tolak penugasan', bahaya: true, kirim: () => usai({ setuju: false, alasan: $('#alasan').value }, 'Penugasan ditolak') });
}
async function rincianTugas(nomor, sesudah) {
  try {
    const { penugasan: g, daerah: asal, dana } = await api('/penugasan/' + nomor), putus = g.status === 'DIUSULKAN' && boleh('penugasan.tetapkan');
    const D = rincianSamping(`<div class="susun">${judulDialog(esc(g.nomor), status(g.status, TGS[g.status]))}${g.alasan_tolak ? `<p class="catatan">${esc(g.alasan_tolak)}</p>` : ''}
      <dl><dt>Peternak</dt><dd>${nomorBtn(g.mitra, 'mitra')} ${esc(g.nama_usaha)}</dd><dt>Kandang</dt><dd>${esc(daerah(g.kab_kota))}, ${esc(namaProv(g.provinsi))}</dd><dt>LAZ</dt><dd>${esc(g.laz)}</dd><dt>Hewan</dt><dd>${ekorN(g.jumlah)}${g.berlaku !== g.jumlah && !['DITOLAK', 'DITOLAK_MITRA'].includes(g.status) ? `, ${n(g.berlaku)} masih berlaku` : ''}</dd><dt>Kapasitas</dt><dd>${n(g.terpakai)} dari ${ekorN(g.kapasitas_disetujui)} terpakai, termasuk pesanan ini</dd></dl>
      <div><h3>Verifikasi para pihak</h3>${tahapan([['Bank meneruskan dana', dana.bank], ['LAZ mengesahkan dana', dana.laz], ['Dokumen peternak sah', g.diperiksa_pada], ['Dokter hewan menyatakan kandang layak', g.disurvei_pada], ['Operator mencocokkan', g.disusun_pada, esc(g.penyusun)], [g.status === 'DITOLAK' ? 'Ditolak Kementerian Haji' : 'Ditetapkan Kementerian Haji', g.diputus_pada, esc(g.penetap ?? '')], [g.status === 'DITOLAK_MITRA' ? 'Ditolak peternak' : 'Disanggupi peternak', g.dijawab_pada]])}</div>
      <div><h3>Domisili jemaah</h3>${tabel(['Kab/kota', 'Kesesuaian', '#Jarak', '#Jemaah'], asal.map((x) => [esc(daerah(x.kab_kota)), COCOK[x.kecocokan], x.kecocokan === 'KAB' ? 'Setempat' : x.jarak_km === null ? 'Belum terdata' : `± ${n(x.jarak_km)} km`, n(x.n)]), '')}</div>
      <div class="tindakan"><button type="button" class="kedua" id="tutup">Tutup</button>${putus ? '<span class="sebaris"><button type="button" class="bahaya" id="tolakT">Tolak</button><button type="button" id="setujuT">Tetapkan</button></span>' : ''}</div></div>`);
    tiap(D, 'mitra', (v) => rincianMitra(v, sesudah));
    if (putus) { $('#setujuT').onclick = () => putuskanTugas([nomor], true, sesudah); $('#tolakT').onclick = () => putuskanTugas([nomor], false, sesudah); }
  } catch (e) { kabari(e.message, 'er'); }
}
