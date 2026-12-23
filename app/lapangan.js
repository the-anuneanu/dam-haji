'use strict';
// Halaman petugas lapangan: kerja tanpa sinyal, laporan kendala, koreksi data, rekap harian, dan lampiran foto atau dokumen.
const KENDALA = { HEWAN_SAKIT: 'Hewan sakit', HEWAN_MATI: 'Hewan mati', HEWAN_HILANG: 'Hewan hilang', ALAT_RUSAK: 'Alat rusak', SUHU_GUDANG: 'Suhu gudang tidak sesuai', KENDARAAN: 'Kendaraan bermasalah', LOKASI: 'Lokasi tidak bisa dipakai', LAINNYA: 'Lainnya' };
const STATUS_KENDALA = { BARU: 'Belum ditangani', DITANGANI: 'Sedang ditangani', SELESAI: 'Selesai' };
const STATUS_KOREKSI = { DIAJUKAN: 'Menunggu persetujuan', DISETUJUI: 'Disetujui', DITOLAK: 'Ditolak' };
const BIDANG_KOREKSI = { EARTAG: 'Eartag', BOBOT_AWAL: 'Bobot pendataan (kg)', UMUR: 'Umur (bulan)', MITRA: 'Mitra peternak', ASAL_NAMA: 'Peternakan asal', ASAL_DAERAH: 'Kab/kota asal', BOBOT_TERIMA: 'Bobot di RPH (kg)', KARKAS: 'Berat karkas (kg)', BERAT_PAKET: 'Berat paket (kg)', NAMA_MUSTAHIK: 'Nama mustahik', ALAMAT_MUSTAHIK: 'Alamat mustahik' };
Object.assign(AKSI_TAMBAHAN, { LAMPIRAN_DIUNGGAH: 'Foto atau dokumen diunggah', KENDALA_DILAPORKAN: 'Kendala dilaporkan', KENDALA_DITANGANI: 'Kendala ditangani', KENDALA_SELESAI: 'Kendala selesai', KOREKSI_DIAJUKAN: 'Koreksi diajukan', KOREKSI_DISETUJUI: 'Koreksi disetujui', KOREKSI_DITOLAK: 'Koreksi ditolak' });
const PETUGAS_LAPANGAN = ['sembelih.catat', 'paket.serah']; // yang mendapat bekal kerja tanpa sinyal

/* ---------- foto dan dokumen ---------- */
// Pilihan foto di ponsel langsung membuka kamera. Dokumen boleh berupa foto atau PDF.
const isianBerkas = (id, nama, { dokumen = false, ...opsi } = {}) => isian(id, nama, `type="file" accept="${dokumen ? 'image/*,application/pdf' : 'image/*'}" ${dokumen ? '' : 'capture="environment"'}`, { ket: dokumen ? 'Foto atau PDF, paling besar 1 MB. Foto dikecilkan otomatis.' : 'Foto dikecilkan otomatis sebelum dikirim.', ...opsi });
// Isi kolom berkas dalam base64, atau null jika kosong.
async function bacaIsian(id) {
  const b = $('#' + id).files[0];
  if (!b) return null;
  if (b.type === 'application/pdf') {
    if (b.size > 1024 * 1024) throw galatKolom(id, 'PDF ini lebih dari 1 MB. Kecilkan dulu, atau foto dokumennya.');
    return new Promise((ok, gagal) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = () => gagal(galatKolom(id, 'Berkas tidak terbaca. Pilih ulang.')); r.readAsDataURL(b); });
  }
  const g = await createImageBitmap(b, { imageOrientation: 'from-image' }).catch(() => { throw galatKolom(id, 'Gambar tidak terbaca. Pakai foto JPEG atau PNG.'); });
  const kanvas = document.createElement('canvas'), skala = Math.min(1, 1600 / Math.max(g.width, g.height)), x = kanvas.getContext('2d');
  kanvas.width = Math.round(g.width * skala); kanvas.height = Math.round(g.height * skala);
  x.fillStyle = 'white'; x.fillRect(0, 0, kanvas.width, kanvas.height); x.drawImage(g, 0, 0, kanvas.width, kanvas.height); g.close();
  let mutu = 0.85, url;
  do { url = kanvas.toDataURL('image/jpeg', mutu); mutu -= 0.12; } while (url.length > 1.2e6 && mutu > 0.2);
  return url.split(',')[1];
}
// Daftar lampiran di panel rincian. unggah: [kode jenis, tulisan tombol, boleh dokumen] yang boleh ditambahkan pengguna ini.
const lampiranHtml = (daftar, unggah = []) => (!daftar.length && !unggah.length ? '' : `<div><h3>Foto dan dokumen</h3>${daftar.map((l) => `<figure class="bukti">${l.tipe === 'image/jpeg' ? `<a href="${esc(l.tautan)}" target="_blank" rel="noopener"><img src="${esc(l.tautan)}" alt="${esc(l.nama)}"></a>` : `<p><a class="tombol" href="${esc(l.tautan)}">Unduh PDF</a></p>`}<figcaption><b>${esc(l.nama)}</b><br>${waktu(l.pada)} · ${esc(l.oleh)}<br>${istilah('Sidik')} <code>${esc(l.sidik.slice(0, 16))}…</code></figcaption></figure>`).join('') || '<p class="redup">Belum ada.</p>'}
  ${unggah.length ? `<div class="sebaris lepas">${unggah.map(([k, nama]) => `<button type="button" class="kedua" data-unggah="${k}">${nama}</button>`).join('')}</div>` : ''}</div>`);
const formLampiran = ({ jenis, nama, dokumen, objek, sesudah }) => tanya({ judul: `${nama}: ${esc(objek)}`, tombol: 'Unggah', isi: `${isianBerkas('berkasL', 'Berkas', { dokumen })}<p class="kecil redup">Setelah diunggah, berkas tidak bisa diganti atau dihapus.</p>`, kirim: async (D) => {
  await api('/lampiran', { jenis, objek, berkas: await bacaIsian('berkasL') }); kabari('Berkas tersimpan'); await sesudah(D);
} });
const pasangLampiran = (D, objek, unggah, buka) => tiap(D, 'unggah', (jenis) => { const [, nama, dokumen] = unggah.find((x) => x[0] === jenis); formLampiran({ jenis, nama, dokumen, objek, sesudah: buka }); });

/* ---------- kerja lapangan ---------- */
const segarkanLapangan = () => { if (!$('#dialog').open && !$('#yakin')?.open) { if (halKini === 'lapangan') halLapangan(); else if (halKini === 'unggah') halUnggah(); } };
async function semuaHewan(saring) {
  const hasil = [];
  for (let hal = 1; hal <= 8; hal++) { const d = await api(`/hewan?${saring}&hal=${hal}`); hasil.push(...d.baris); if (hal * d.per_halaman >= d.total) break; }
  return hasil.map(({ eartag, dam, laz, batch, bukti, kurang, catatan }) => ({ eartag, dam, laz, batch, bukti, kurang, catatan }));
}
// Mengambil daftar pekerjaan terbaru dan menyimpannya di ponsel. Tanpa sinyal, yang terakhir tersimpan dipakai.
async function siapkanBekal() {
  if (S.luring || !navigator.onLine) return bacaBekal();
  const { pengguna, hak, demo, musim, laz } = S, b = { saya: { pengguna, hak, demo, musim, laz, sumber: [], contoh: [], akun_demo: [] }, hewan: [], surat: [] };
  try {
    if (boleh('sembelih.catat')) b.hewan = (await Promise.all(['status=LAYAK', 'bukti=DITAHAN', 'bukti=DIKEMBALIKAN'].map(semuaHewan))).flat();
    if (boleh('paket.serah')) b.surat = await Promise.all((await api('/surat')).surat.filter((s) => s.milik_saya && s.status === 'DIKIRIM').map(async (s) => { const d = await api('/surat/' + s.nomor); return { nomor: s.nomor, titik: s.titik, desa: s.desa, kab_kota: s.kab_kota, paket: d.paket.filter((k) => k.status === 'DIKIRIM') }; }));
  } catch (e) { if (e.status) throw e; return bacaBekal(); }
  if (S?.pengguna.id !== pengguna.id) return null;
  await simpanBekal(b).catch(() => {});
  return { ...b, pada: Date.now() };
}
async function mulaiLuring() {
  const b = await bacaBekal();
  if (!b) return false;
  S = { ...b.saya, luring: true }; lembaga = S.pengguna.laz_id;
  if (!HALAMAN[location.hash.slice(1).split(/[?=]/)[0]] || location.hash === '#masuk') history.replaceState(null, '', location.pathname + '#lapangan');
  rute(); hitungAntre();
  return true;
}
// Dipanggil setiap kali data pengguna selesai dimuat dari server.
async function siapkanLapangan() {
  if (S.pengguna.id === null) return;
  const b = await bacaBekal(); // sekaligus menghapus bekal milik akun lain
  await hitungAntre(); await kirimTertunda();
  if (S && boleh('kendala.lapor') && !['lapangan', 'unggah'].includes(halKini) && (!b || Date.now() - b.pada > 300e3)) siapkanBekal().catch(() => {});
}
async function tersambungLagi() {
  if (!S) return;
  if (S.luring) { try { const baru = await api('/saya'); if (baru.pengguna.id === null) { sesiHabis(); return mulai(); } S = baru; rute(); await siapkanLapangan(); } catch { /* sinyalnya belum cukup, dicoba lagi nanti */ } return; }
  await kirimTertunda(); segarkanLapangan();
}
addEventListener('online', tersambungLagi);
addEventListener('offline', () => segarkanLapangan());
setInterval(() => { if (S?.luring && navigator.onLine) tersambungLagi(); else if (jumlahAntre) kirimTertunda(); }, 30000);

// Hewan dan paket yang menunggu foto wajib, dipakai Kerja Lapangan dan Unggah Dokumentasi. Yang rekamannya masih di antrean tidak ditawarkan lagi.
const belumDirekam = (antre) => { const sudah = new Set(antre.milik.filter((x) => !x.pesan).map((x) => x.objek)); return (k) => !sudah.has(k); };
const buktiKurang = (bekal) => (bekal?.hewan ?? []).filter((h) => h.bukti);
function daftarRekam(bekal, belum) {
  const siap = (bekal?.hewan ?? []).filter((h) => !h.bukti && belum(h.eartag)), tahan = buktiKurang(bekal).filter((h) => belum(h.eartag));
  return `${boleh('sembelih.catat') ? `<section class="panel"><h2>Siap disembelih <small>Foto wajib</small></h2>${tabel(['Eartag', 'Nomor DAM', 'LAZ', ''], siap.map((h) => [`<b class="angka">${esc(h.eartag)}</b>`, `<span class="angka">${esc(h.dam)}</span>`, esc(pendek(h.laz)), `<button type="button" data-rekam="${esc(h.eartag)}">Ambil foto penyembelihan</button>`]), 'Belum ada hewan yang siap disembelih. Hewan muncul di sini setelah petugas RPH menerimanya dan dokter hewan menyatakannya layak.')}</section>
        ${tahan.length ? `<section class="panel"><h2>Bukti perlu dilengkapi</h2>${tabel(['Eartag', 'Nomor DAM', 'Yang kurang', ''], tahan.map((h) => [`<b class="angka">${esc(h.eartag)}</b>`, `<span class="angka">${esc(h.dam)}</span>`, alasanTahan(h), `<button type="button" data-lengkapi="${esc(h.eartag)}">Lengkapi bukti</button>`]), '')}</section>` : ''}` : ''}
        ${boleh('paket.serah') ? (bekal?.surat ?? []).map((s) => `<section class="panel"><h2>${esc(s.nomor)} <small>${esc(s.titik)}, ${esc(s.desa)}, ${esc(s.kab_kota)}</small></h2><ul class="antar">${s.paket.filter((k) => belum(k.nomor)).map((k) => `<li><div><b class="angka">${esc(k.nomor)}</b><p>${mustahikHtml(k.mustahik)}</p></div><span class="sebaris"><button type="button" class="bahaya" data-lapor="${esc(k.nomor)}">Laporkan</button><button type="button" data-serah="${esc(k.nomor)}">Foto dan serahkan</button></span></li>`).join('') || '<li class="redup">Semua paket di surat jalan ini sudah direkam.</li>'}</ul></section>`).join('') || `<section class="panel"><h2>Paket yang diantar <small>Foto wajib</small></h2>${nihil('Belum ada paket yang sedang Anda antar. Paket muncul di sini setelah petugas gudang menyusun surat jalan atas nama Anda dan Anda memberangkatkannya di halaman <a href="#kirim">Penyaluran Mustahik</a> selagi ada sinyal.')}</section>` : ''}`;
}
function pasangRekam(el, bekal, muat) {
  const paket = (v) => bekal.surat.flatMap((s) => s.paket).find((k) => k.nomor === v);
  tiap(el, 'rekam', (v) => rekam({ eartag: v, sesudah: muat })); tiap(el, 'lengkapi', (v) => rekam({ eartag: v, lama: buktiKurang(bekal).find((h) => h.eartag === v), sesudah: muat }));
  tiap(el, 'serah', (v) => rekam({ serah: paket(v), sesudah: muat })); tiap(el, 'lapor', (v) => laporkan(v, muat));
}
function halLapangan() {
  const catat = [boleh('kendala.lapor') && '<button type="button" id="laporK">Laporkan kendala</button>', boleh('hewan.catat') && '<button type="button" class="kedua" id="catatL">Catat hewan</button>'].filter(Boolean).join('');
  halaman({ judul: 'Kerja Lapangan', ket: 'Rekaman di halaman ini tersimpan dulu di ponsel, jadi tetap aman saat tidak ada sinyal atau aplikasi ditutup.', aksi: `<div class="sebaris lepas">${catat}</div>` }, async () => {
    const bekal = await siapkanBekal(), antre = await daftarAntre();
    return (el, muat) => {
      const luring = S.luring || !navigator.onLine, belum = belumDirekam(antre);
      const kerja = PETUGAS_LAPANGAN.some(boleh);
      el.innerHTML = `<section class="panel"><div class="alat"><h2>${luring ? label('wa', 'Tanpa sinyal') : label('ok', 'Tersambung')}</h2>${luring ? '' : '<button type="button" class="kedua" id="segarL">Perbarui daftar</button>'}</div>
          <p>${luring ? 'Anda tetap bisa merekam. Semuanya terkirim sendiri setelah ada sinyal.' : 'Buka halaman ini sebelum berangkat ke lokasi tanpa sinyal, supaya daftar terbaru tersimpan di ponsel.'}</p>
          ${kerja ? `<p class="kecil redup">${bekal ? `Daftar pekerjaan per ${waktu(bekal.pada)}. Tersimpan paling lama 24 jam.` : 'Daftar pekerjaan belum tersimpan di ponsel ini.'}</p>` : ''}</section>
        <section class="panel"><div class="alat"><h2>Belum terkirim</h2>${antre.milik.some((x) => !x.pesan) && !luring ? '<button type="button" id="kirimT">Kirim sekarang</button>' : ''}</div>
          ${!antre.milik.length ? '<p class="redup">Semua rekaman sudah terkirim.</p>' : tabel(['Rekaman', 'Direkam', 'Keadaan', ''], antre.milik.map((x) => [esc(x.nama), jam(x.dibuat), x.pesan ? `${label('er', 'Ditolak server')}<small>${esc(x.pesan)}</small>` : label('wa', 'Menunggu sinyal'), x.pesan ? `<span class="sebaris"><button type="button" class="kedua" data-ulang="${x.id}">Kirim lagi</button><button type="button" class="bahaya" data-hapus="${x.id}">Hapus</button></span>` : '']), '')}
          ${antre.lain ? `<p class="catatan">${n(antre.lain)} rekaman milik akun lain masih tersimpan di ponsel ini. Rekaman itu terkirim setelah pemilik akunnya masuk lagi.</p>` : ''}</section>
        ${daftarRekam(bekal, belum)}`;
      const pasang = (id, fn) => { const b = $(id, el); if (b) b.onclick = () => fn(b); };
      pasang('#segarL', (b) => kerjakan(b, $('#galat'), muat));
      pasang('#kirimT', (b) => kerjakan(b, $('#galat'), async () => { if (!await kirimTertunda()) kabari('Belum ada yang terkirim. Dicoba lagi otomatis.'); await muat(); }));
      tiap(el, 'ulang', async (id) => { await ulangiAntre(id); await kirimTertunda(); await muat(); });
      tiap(el, 'hapus', (id) => { const x = antre.milik.find((y) => y.id === id); konfirmasi({ judul: 'Hapus rekaman ini?', tombol: 'Hapus rekaman', bahaya: true, isi: `<p>Foto dan isinya hilang dari ponsel dan tidak pernah sampai ke server.</p><dl><dt>Rekaman</dt><dd>${esc(x.nama)}</dd><dt>Ditolak karena</dt><dd>${esc(x.pesan)}</dd></dl>`, kirim: async () => { await hapusAntre(id); await muat(); } }); });
      pasangRekam(el, bekal, muat);
      if ($('#laporK')) $('#laporK').onclick = () => formKendala(muat);
      if ($('#catatL')) $('#catatL').onclick = () => formHewan(muat);
    };
  });
}

/* ---------- kendala ---------- */
function formKendala(sesudah, objek = '') {
  tanya({ judul: 'Laporkan kendala', tombol: 'Kirim laporan', isi: `${isianPilih('jenisK', 'Yang terjadi', Object.entries(KENDALA))}${isian('objekK', 'Nomor terkait', `maxlength="40" autocapitalize="characters" autocomplete="off" value="${esc(objek)}"`, { wajib: false, ket: 'Eartag, nomor paket, atau surat jalan. Boleh dikosongkan.' })}
    ${isianArea('uraianK', 'Penjelasan', 'rows="3" maxlength="300"', { ket: 'Jangan menulis nama jemaah atau mustahik.' })}${isianBerkas('fotoK', 'Foto', { wajib: false, ket: 'Boleh dikosongkan.' })}<label class="setuju"><input type="checkbox" id="mendesakK"><span>Mendesak, perlu ditangani hari ini</span></label>`, kirim: async (D) => {
    const jenis = $('#jenisK').value;
    const r = await kirimLapangan({ jalur: '/kendala', nama: `Kendala: ${KENDALA[jenis]}`, body: { jenis, objek: $('#objekK').value, uraian: $('#uraianK').value, mendesak: $('#mendesakK').checked, foto: await bacaIsian('fotoK') } });
    D.close(); kabari(r.tertunda ? PESAN_TERTUNDA : r.d.nomor ? `${r.d.nomor} terkirim ke pimpinan lembaga Anda` : 'Laporan terkirim'); await sesudah();
  } });
}
// Halaman berdaftar status, dipakai laporan kendala dan koreksi.
function daftarStatus({ judul, ket, aksi, alamat, nama, gambar }) {
  const kunci = ['', ...Object.keys(nama)], P = bacaParam(); let t = Math.max(0, kunci.indexOf(P.get('tab') ?? '')), hal = Number(P.get('hal')) || 1;
  halaman({ judul, ket, aksi }, async () => {
    const d = await api(`${alamat}?hal=${hal}${t ? '&status=' + kunci[t] : ''}`);
    return (el, muat) => {
      const akhir = Math.max(1, Math.ceil(d.total / d.per_halaman));
      if (hal > akhir) { hal = akhir; muat(); return; }
      simpanParam({ tab: kunci[t], hal });
      el.innerHTML = `${tab(kunci.map((k) => (k ? [nama[k], d.jumlah[k] ?? 0] : ['Semua', Object.values(d.jumlah).reduce((a, b) => a + b, 0)])), t)}<section class="panel"><h2>${t ? nama[kunci[t]] : 'Semua'}</h2>${gambar(d)}<div class="hal">${navHal(hal, akhir, d.total, d.per_halaman)}</div></section>`;
      pasangTab(el, (v) => { t = v; hal = 1; muat(); }); pasangHal(el, (v) => { hal = v; muat(); });
      gambar.pasang(el, muat, d);
    };
  });
}
const lintasLembaga = () => ['KEMENTERIAN', 'AUDITOR'].includes(S.pengguna.jenis);
function halKendala() {
  const gambar = (d) => tabel(['Nomor', 'Yang terjadi', ...(lintasLembaga() ? ['Lembaga'] : []), 'Dilaporkan', 'Status'], d.baris.map((k) => [`<button type="button" class="tautan angka" data-kendala="${k.id}">${esc(k.nomor)}</button>`, `${KENDALA[k.jenis]}${k.mendesak && k.status !== 'SELESAI' ? ` ${label('er', 'Mendesak')}` : ''}<small>${esc(k.uraian)}</small>`, ...(lintasLembaga() ? [esc(k.lembaga)] : []), `${jam(k.waktu)}<small>${esc(k.pelapor)}</small>`, status(k.status, STATUS_KENDALA[k.status])]), 'Tidak ada laporan kendala di sini.');
  gambar.pasang = (el, muat) => { tiap(el, 'kendala', (v) => rincianKendala(v, muat)); if ($('#laporK')) $('#laporK').onclick = () => formKendala(muat); };
  daftarStatus({ judul: 'Laporan Kendala', ket: `Kendala di lapangan yang perlu diketahui pimpinan lembaga. Laporan ini tidak mengubah status hewan atau paket.`, alamat: '/kendala', nama: STATUS_KENDALA, gambar, aksi: boleh('kendala.lapor') ? '<button type="button" id="laporK">Laporkan kendala</button>' : '' });
}
async function rincianKendala(id, sesudah) {
  try {
    const { kendala: k, lampiran } = await api('/kendala/' + id), tangani = boleh('kendala.tangani') && k.status !== 'SELESAI';
    rincianSamping(`<div class="susun">${judulDialog(esc(k.nomor), status(k.status, STATUS_KENDALA[k.status]))}
      <dl><dt>Yang terjadi</dt><dd>${KENDALA[k.jenis]}${k.mendesak ? ` ${label('er', 'Mendesak')}` : ''}</dd><dt>Penjelasan</dt><dd>${esc(k.uraian)}</dd>${k.objek ? `<dt>Nomor terkait</dt><dd class="angka">${esc(k.objek)}</dd>` : ''}<dt>Lembaga</dt><dd>${esc(k.lembaga)}</dd><dt>Pelapor</dt><dd>${esc(k.pelapor)}</dd><dt>Waktu kejadian</dt><dd>${waktu(k.waktu)}${k.luring ? '<br><small>Direkam tanpa sinyal</small>' : ''}</dd>${k.penangan ? `<dt>Ditangani</dt><dd>${esc(k.penangan)}, ${waktu(k.ditangani_pada)}</dd><dt>Tindak lanjut</dt><dd>${esc(k.tindak_lanjut)}</dd>` : ''}</dl>
      ${lampiranHtml(lampiran)}<div class="tindakan"><button type="button" class="kedua" id="tutup">Tutup</button><span class="sebaris">${tangani ? `${k.status === 'BARU' ? '<button type="button" class="kedua" id="tanganiK">Tangani</button>' : ''}<button type="button" id="selesaiK">Tandai selesai</button>` : ''}</span></div></div>`);
    if (!tangani) return;
    const kirim = (selesai) => tanya({ judul: `${selesai ? 'Selesaikan' : 'Tangani'} ${esc(k.nomor)}`, tombol: selesai ? 'Tandai selesai' : 'Simpan', isi: isianArea('tlK', 'Tindak lanjut', 'rows="3" maxlength="300"', { ket: 'Pelapor bisa membaca ini.' }), kirim: async () => { await api(`/kendala/${id}/tangani`, { selesai, tindak_lanjut: $('#tlK').value }); await usaiH(`${k.nomor} ${selesai ? 'selesai' : 'sedang ditangani'}`, sesudah)(); } });
    if ($('#tanganiK')) $('#tanganiK').onclick = () => kirim(false);
    $('#selesaiK').onclick = () => kirim(true);
  } catch (e) { kabari(e.message, 'er'); }
}

/* ---------- koreksi ---------- */
const angkaId = (v) => (typeof v === 'number' ? String(v).replace('.', ',') : v ?? '');
// pilihan: [bidang, nilai sekarang]. Yang tidak boleh diajukan peran ini tidak ditawarkan; keadaan datanya diperiksa server.
const HAK_KOREKSI = { EARTAG: 'hewan.catat', BOBOT_AWAL: 'hewan.catat', UMUR: 'hewan.catat', MITRA: 'hewan.catat', ASAL_NAMA: 'hewan.catat', ASAL_DAERAH: 'hewan.catat', BOBOT_TERIMA: 'hewan.terima', KARKAS: 'karkas.catat', BERAT_PAKET: 'paket.kemas', NAMA_MUSTAHIK: 'mustahik.catat', ALAMAT_MUSTAHIK: 'mustahik.catat' };
const bisaKoreksi = (pilihan) => (boleh('koreksi.ajukan') ? pilihan.filter(([b]) => boleh(HAK_KOREKSI[b])) : []);
const koreksiHewan = (h) => bisaKoreksi([...(h.status === 'TERDAFTAR' ? [['EARTAG', h.eartag]] : []), ...(['TERDAFTAR', 'SEHAT'].includes(h.status) ? [['BOBOT_AWAL', h.bobot_awal]] : []), ...(['TIDAK_SEHAT', 'DITOLAK_RPH', 'DISEMBELIH'].includes(h.status) ? [] : [['UMUR', h.umur_bulan], ...(h.mitra ? [] : [['ASAL_NAMA', h.asal_nama], ['ASAL_DAERAH', h.asal_daerah]])]), ...(['TERDAFTAR', 'SEHAT'].includes(h.status) ? [['MITRA', h.mitra ?? 'Belum ditautkan']] : []), ...(h.status === 'DITERIMA' ? [['BOBOT_TERIMA', h.bobot_terima]] : []), ...(h.karkas_kg === null ? [] : [['KARKAS', h.karkas_kg]])]);
function formKoreksi(objek, nama, pilihan, sesudah) {
  tanya({ judul: `Ajukan koreksi ${esc(nama)}`, tombol: 'Ajukan koreksi', isi: `<p>Datanya baru berubah setelah disetujui pimpinan lembaga Anda. Nilai lama tetap tercatat.</p>${isianPilih('bidangK', 'Yang salah', pilihan.map(([b]) => [b, BIDANG_KOREKSI[b]]))}<p class="kecil redup" id="kiniK"></p>${isian('baruK', 'Yang benar', 'maxlength="160" autocomplete="off"')}${isianArea('alasanK', 'Alasan', 'rows="2" maxlength="300"', { ket: 'Jangan menulis nama jemaah atau mustahik.' })}`, kirim: async () => {
    await api('/koreksi', { bidang: $('#bidangK').value, objek, baru: $('#baruK').value, alasan: $('#alasanK').value }); await usaiH('Koreksi menunggu persetujuan pimpinan', sesudah)();
  } });
  const segar = () => { $('#kiniK').textContent = `Sekarang tercatat: ${angkaId(pilihan.find(([b]) => b === $('#bidangK').value)[1]) || 'tidak ditampilkan'}`; };
  $('#bidangK').onchange = segar; segar();
}
function halKoreksi() {
  const isiN = (v) => (v === null ? '<span class="redup">Tidak ditampilkan</span>' : esc(/^\d+\.\d+$/.test(v) ? v.replace('.', ',') : v)), namaO = (k) => (k.objek.startsWith('mustahik:') ? 'Data mustahik' : `<span class="angka">${esc(k.objek)}</span>`);
  const gambar = (d) => tabel(['Data', 'Tercatat', 'Yang benar', 'Alasan', 'Status', ''], d.baris.map((k) => [`${namaO(k)}<small>${BIDANG_KOREKSI[k.bidang]}</small>`, isiN(k.lama), `<b>${isiN(k.baru)}</b>`, `${esc(k.alasan)}<small>${esc(k.pengaju)}, ${waktu(k.diajukan_pada)}${lintasLembaga() ? `, ${esc(k.lembaga)}` : ''}</small>`, `${status(k.status, STATUS_KOREKSI[k.status])}${k.pemutus ? `<small>${esc(k.pemutus)}${k.alasan_tolak ? `: ${esc(k.alasan_tolak)}` : ''}</small>` : ''}`,
    k.status === 'DIAJUKAN' && boleh('koreksi.putus') ? `<span class="sebaris"><button type="button" data-ya="${k.id}">Setujui</button><button type="button" class="bahaya" data-tidak="${k.id}">Tolak</button></span>` : '']), 'Tidak ada koreksi di sini. Koreksi diajukan dari rincian hewan, paket, atau mustahik.');
  gambar.pasang = (el, muat, d) => {
    tiap(el, 'ya', (v) => { const k = d.baris.find((x) => x.id === Number(v)); konfirmasi({ judul: 'Setujui koreksi ini?', tombol: 'Setujui koreksi', isi: `<p>Datanya langsung berubah. Nilai lama dan barunya tetap tercatat.</p><dl><dt>Data</dt><dd>${namaO(k)}, ${BIDANG_KOREKSI[k.bidang]}</dd><dt>Tercatat</dt><dd>${isiN(k.lama)}</dd><dt>Yang benar</dt><dd>${isiN(k.baru)}</dd></dl>${k.bidang === 'BERAT_PAKET' ? '<p class="catatan">Label paketnya perlu dicetak ulang.</p>' : ''}`, kirim: async () => { await api(`/koreksi/${v}/putus`, { setuju: true }); kabari('Koreksi disetujui'); await muat(); } }); });
    tiap(el, 'tidak', (v) => tanya({ judul: 'Tolak koreksi', tombol: 'Tolak koreksi', bahaya: true, isi: isian('alasan', 'Alasan penolakan'), kirim: async () => { await api(`/koreksi/${v}/putus`, { setuju: false, alasan: $('#alasan').value }); await usaiH('Koreksi ditolak', muat)(); } }));
  };
  daftarStatus({ judul: 'Koreksi Data', ket: 'Perbaikan salah tulis. Petugas mengajukan, pimpinan lembaganya menyetujui. Bukti foto, dana, dan serah terima tidak bisa dikoreksi.', alamat: '/koreksi', nama: STATUS_KOREKSI, gambar, aksi: '' });
}

/* ---------- rekap harian ---------- */
function halRekap() {
  const hariIni = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10), P = bacaParam().get('tgl');
  let tanggal = /^\d{4}-\d\d-\d\d$/.test(P ?? '') ? P : hariIni;
  halaman({ judul: 'Rekap Harian', ket: boleh('kendala.tangani') ? 'Semua pekerjaan petugas di lembaga Anda dalam satu hari.' : 'Semua yang Anda catat dalam satu hari.', aksi: '<button type="button" id="unduhR" disabled>Unduh rekap</button>' }, async () => {
    const d = await api('/rekap?tanggal=' + tanggal);
    return (el, muat) => {
      const per = {}; for (const b of d.baris) per[b.aksi] = (per[b.aksi] ?? 0) + 1;
      const urut = Object.entries(per).sort((a, b) => b[1] - a[1]), pukul = (v) => waktu(v).split(', ')[1] ?? waktu(v);
      simpanParam({ tgl: tanggal === hariIni ? '' : tanggal });
      el.innerHTML = `<section class="panel"><div class="saring"><label for="tglR">Tanggal</label><input type="date" id="tglR" max="${hariIni}" value="${tanggal}"></div></section>
        ${urut.length ? ringkas(urut.slice(0, 5).map(([a, j]) => [n(j), esc(AKSI[a] ?? a)])) : ''}
        <section class="panel"><h2>Pekerjaan ${tglPanjang(d.tanggal)}</h2>${tabel(['Pukul', 'Pekerjaan', 'Nomor', ...(d.semua ? ['Petugas'] : [])], d.baris.slice(0, 200).map((b) => [`<span class="jam">${pukul(b.waktu)}</span>`, `${esc(AKSI[b.aksi] ?? b.aksi)}${b.luring ? '<small>Direkam tanpa sinyal</small>' : ''}`, b.objek && !b.objek.startsWith('mustahik:') ? `<span class="angka">${esc(b.objek)}</span>${b.dam && b.dam !== b.objek ? `<small>${esc(b.dam)}</small>` : ''}` : '', ...(d.semua ? [`${esc(b.aktor)}<small>${esc(b.peran ?? '')}</small>`] : [])]), 'Belum ada pekerjaan yang tercatat pada tanggal ini.')}
          ${d.baris.length > 200 ? `<p class="kecil redup">Menampilkan 200 dari ${n(d.baris.length)} catatan. Semuanya ada di berkas unduhan.</p>` : ''}${d.terpotong ? '<p class="catatan">Hanya 2.000 catatan pertama yang bisa direkap sekaligus.</p>' : ''}</section>`;
      $('#tglR').onchange = (e) => { if (e.target.value) { tanggal = e.target.value; muat(); } };
      const u = $('#unduhR'); u.disabled = !d.baris.length;
      u.onclick = () => unduhCsv(`rekap-harian-${d.tanggal}.csv`, ['Tanggal', 'Waktu server (WIB)', 'Pekerjaan', 'Nomor', 'Nomor DAM', 'Petugas', 'Peran', 'Tanpa sinyal'], d.baris.map((b) => [d.tanggal, pukul(b.waktu), AKSI[b.aksi] ?? b.aksi, b.objek?.startsWith('mustahik:') ? 'Data mustahik' : b.objek, b.dam, b.aktor, b.peran, b.luring ? 'Ya' : '']));
    };
  });
}
