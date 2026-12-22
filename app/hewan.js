'use strict';
// Halaman hewan, alokasi, dan penyembelihan. Tombol mengikuti hak peran; pembatas yang sebenarnya ada di server.
const HEWAN = { TERDAFTAR: 'Menunggu SKSH', TIDAK_SEHAT: 'SKSH ditolak', SEHAT: 'Siap dialokasikan', DIAJUKAN: 'Alokasi diajukan', DIALOKASIKAN: 'Menuju RPH', DITERIMA: 'Diterima RPH', LAYAK: 'Layak sembelih', DITOLAK_RPH: 'Ditolak di RPH', DISEMBELIH: 'Disembelih' };
const BUKTI = { DITAHAN: 'Ditahan', MENUNGGU: 'Menunggu pengesahan', DIKEMBALIKAN: 'Dikembalikan', SAH: 'Sah' };
const BATCH = { DIAJUKAN: 'Menunggu persetujuan', DISETUJUI: 'Disetujui', DITOLAK: 'Ditolak' };
const KURANG = { FOTO: 'foto', GPS: 'lokasi GPS', TTD: 'tanda tangan penerima' };
const AKSI_TAMBAHAN = {}; // diisi app/distribusi.js
const kg = (v) => (v === null || v === undefined ? 'Belum' : v.toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' kg');
const cipBukti = (b, kurang) => (!b ? 'nt:Belum' : b === 'SAH' ? 'ok:Sah' : b === 'MENUNGGU' ? 'in:Diperiksa' : b === 'DIKEMBALIKAN' ? 'er:Dikembalikan' : `er:Tanpa ${kurang.map((k) => KURANG[k].replace('lokasi ', '')).join(' & ')}`);
const alasanTahan = (h) => (h.bukti === 'DIKEMBALIKAN' ? `Dikembalikan: ${esc(h.catatan)}` : h.bukti === 'DITAHAN' ? `Belum ada ${h.kurang.map((k) => KURANG[k]).join(' dan ')}` : '');
const eartagBtn = (e) => `<button type="button" class="tautan angka" data-ekor="${esc(e)}">${esc(e)}</button>`;

// Daftar hewan dengan tab. tab: [nama, saringan, hitungan dari jawaban server].
function daftarHewan({ judul, ket, tab, awal, alat = '', kolom, aksi, massal, pasang, kosong }) {
  let t = awal, hal = 1, cari = '';
  return halaman(`<div><h1>${judul}</h1><p class="redup">${ket}</p></div>${alat}`, async () => {
    const d = await api(`/hewan?${tab[t][1]}&hal=${hal}&q=${encodeURIComponent(cari)}`);
    return (el, muat) => {
      const akhir = Math.max(1, Math.ceil(d.total / d.per_halaman)), pilih = massal && tab[t][0] === massal;
      if (hal > akhir) { hal = akhir; muat(); return; }
      el.innerHTML = `<div class="tab" role="group" aria-label="Saring status">${tab.map(([nama, , f], i) => `<button type="button" data-tab="${i}" aria-pressed="${i === t}">${nama} <b class="angka">${n(f(d.jumlah) ?? 0)}</b></button>`).join('')}</div>
        <section class="panel"><div class="alat"><h2>${tab[t][0]}</h2><form id="cariH" role="search"><input type="search" id="qh" maxlength="40" placeholder="Eartag atau nomor DAM" aria-label="Cari eartag atau nomor DAM" value="${esc(cari)}"></form></div>
        ${pilih && d.baris.length ? '<div class="sebaris massal"><button type="button" id="terbit">Terbitkan SKSH</button><button type="button" class="bahaya" id="tolakS">Tolak</button><span class="kecil redup" id="terpilih"></span></div>' : ''}
        ${tabel([...(pilih ? ['<input type="checkbox" id="semua" aria-label="Pilih semua di halaman ini">'] : []), ...kolom.map((k) => k[0]), ''], d.baris.map((h) => [...(pilih ? [`<input type="checkbox" name="ekor" value="${esc(h.eartag)}" aria-label="Pilih ${esc(h.eartag)}">`] : []), ...kolom.map((k) => k[1](h)), aksi(h)]), cari ? 'Tidak ada hewan yang cocok dengan pencarian.' : kosong[tab[t][0]] ?? 'Belum ada hewan di sini.')}
        ${akhir > 1 ? `<div class="hal"><button type="button" class="kedua" data-ke="-1" ${hal === 1 ? 'disabled' : ''}>Sebelumnya</button><span>Halaman ${n(hal)} dari ${n(akhir)}</span><button type="button" class="kedua" data-ke="1" ${hal === akhir ? 'disabled' : ''}>Berikutnya</button></div>` : ''}</section>`;
      el.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { t = Number(b.dataset.tab); hal = 1; muat(); }; });
      el.querySelectorAll('[data-ke]').forEach((b) => { b.onclick = () => { hal += Number(b.dataset.ke); muat(); }; });
      el.querySelectorAll('[data-ekor]').forEach((b) => { b.onclick = () => rincianHewan(b.dataset.ekor, muat); });
      $('#cariH').onsubmit = (e) => { e.preventDefault(); cari = $('#qh').value.trim(); hal = 1; muat(); };
      pasang(el, muat, d);
    };
  });
}
const usaiH = (pesan, muat) => async () => { $('#dialog').close(); kabari(pesan); await muat(); };
const J = (peta) => (d) => peta.reduce((a, k) => a + (d.status[k] ?? 0), 0), JB = (k) => (d) => d.bukti[k];

/* ---------- hewan ---------- */
function halHewan() {
  const tab = [['Semua', '', (d) => Object.values(d.status).reduce((a, b) => a + b, 0)], ...(S.pengguna.jenis === 'RPH' || S.pengguna.jenis === 'LAZ' ? [] : ['TERDAFTAR', 'SEHAT']).concat('DIALOKASIKAN', 'DITERIMA', 'LAYAK', 'DISEMBELIH', 'DITOLAK_RPH').map((k) => [HEWAN[k], 'status=' + k, J([k])])];
  daftarHewan({
    judul: 'Hewan', ket: 'Setiap ekor dilacak lewat eartag, dari pendataan sampai karkas. Nama jemaah tidak ditampilkan di sini.', tab,
    awal: boleh('hewan.periksa') ? 1 : boleh('hewan.terima') ? 1 : 0, alat: boleh('hewan.catat') ? '<button type="button" id="catatH">Catat hewan</button>' : '',
    massal: boleh('hewan.periksa') ? HEWAN.TERDAFTAR : null,
    kosong: { [HEWAN.TERDAFTAR]: 'Tidak ada hewan yang menunggu SKSH.', [HEWAN.DIALOKASIKAN]: 'Tidak ada hewan yang sedang menuju RPH. Hewan muncul di sini setelah alokasinya disetujui pimpinan operator.' },
    kolom: [['Eartag', (h) => eartagBtn(h.eartag)], ['Ternak', (h) => `${h.jenis === 'DOMBA' ? 'Domba' : 'Kambing'}, ${n(h.umur_bulan)} bulan`], ['Asal', (h) => `${esc(h.asal_nama)}<br><small class="redup">${esc(h.asal_daerah)}</small>`],
      ['Bobot', (h) => (h.bobot_terima ? `${kg(h.bobot_terima)}<br><small class="redup">di RPH</small>` : kg(h.bobot_awal))], ['Nomor DAM', (h) => (h.dam ? `<span class="angka">${esc(h.dam)}</span><br><small class="redup">${esc(h.batch)}</small>` : 'Belum')], ['Status', (h) => status(h.status, HEWAN[h.status])]],
    aksi: (h) => {
      const b = (jenis, nama, kelas = '') => `<button type="button" ${kelas && `class="${kelas}"`} data-aksi="${jenis}" data-e="${esc(h.eartag)}">${nama}</button>`;
      if (h.status === 'DIALOKASIKAN' && boleh('hewan.terima')) return b('terima', 'Terima dan timbang');
      if (h.status === 'DITERIMA' && boleh('hewan.periksa')) return `<span class="sebaris">${b('layak', 'Layak')}${b('tolak', 'Tolak', 'bahaya')}</span>`;
      if (h.status === 'DISEMBELIH' && h.karkas_kg === null && boleh('karkas.catat')) return b('karkas', 'Catat karkas');
      return h.karkas_kg === null ? '' : `Karkas ${kg(h.karkas_kg)}`;
    },
    pasang: (el, muat, d) => {
      const tombol = { terima: (e) => tanya({ judul: `Terima ${e}`, isi: `<p>Timbang bobot hidupnya. Standarnya paling sedikit ${d.bobot_min} kg.</p>${isian('bobot', 'Bobot hidup (kg)', 'inputmode="decimal" autocomplete="off"')}`, tombol: 'Simpan', kirim: async () => { const r = await api(`/hewan/${e}/terima`, { bobot: $('#bobot').value }); await usaiH(r.kurang_bobot ? `${e} diterima, tetapi bobotnya di bawah standar` : `${e} diterima`, muat)(); } }),
        layak: (e) => tanya({ judul: `Nyatakan ${e} layak`, isi: '<p>Hewan sudah diperiksa sebelum disembelih (ante-mortem) dan dalam keadaan sehat.</p>', tombol: 'Layak sembelih', kirim: async () => { await api(`/hewan/${e}/antemortem`, { layak: true }); await usaiH(`${e} layak sembelih`, muat)(); } }),
        tolak: (e) => tanya({ judul: `Tolak ${e}`, isi: `<p>Nomor DAM-nya kembali menunggu hewan pengganti.</p>${isian('alasan', 'Alasan penolakan')}`, tombol: 'Tolak hewan', bahaya: true, kirim: async () => { await api(`/hewan/${e}/antemortem`, { layak: false, alasan: $('#alasan').value }); await usaiH(`${e} ditolak`, muat)(); } }),
        karkas: (e) => tanya({ judul: `Karkas ${e}`, isi: `<p>Perkiraan dokumen teknis sekitar 8 kg per ekor.</p>${isian('karkas', 'Berat karkas (kg)', 'inputmode="decimal" autocomplete="off"')}`, tombol: 'Simpan', kirim: async () => { await api(`/hewan/${e}/karkas`, { kg: $('#karkas').value }); await usaiH(`Karkas ${e} tercatat`, muat)(); } }) };
      el.querySelectorAll('[data-aksi]').forEach((b) => { b.onclick = () => tombol[b.dataset.aksi](b.dataset.e); });
      if ($('#catatH')) $('#catatH').onclick = () => formHewan(muat);
      if (!$('#terbit')) return;
      const kotak = [...el.querySelectorAll('[name=ekor]')], dipilih = () => kotak.filter((k) => k.checked).map((k) => k.value);
      const segar = () => { const j = dipilih().length; $('#terpilih').textContent = j ? `${n(j)} hewan dipilih` : 'Pilih hewan yang sudah diperiksa'; $('#terbit').disabled = $('#tolakS').disabled = !j; };
      kotak.forEach((k) => { k.onchange = segar; }); $('#semua').onchange = (e) => { kotak.forEach((k) => { k.checked = e.target.checked; }); segar(); }; segar();
      $('#terbit').onclick = () => { const eartag = dipilih(); tanya({ judul: `SKSH untuk ${n(eartag.length)} hewan`, isi: `<p>Satu surat boleh mencakup beberapa hewan yang diperiksa bersama.</p>${isian('sksh', 'Nomor SKSH', 'maxlength="60"')}`, tombol: 'Terbitkan SKSH', kirim: async () => { await api('/sksh', { eartag, sehat: true, nomor: $('#sksh').value }); await usaiH(`SKSH terbit untuk ${n(eartag.length)} hewan`, muat)(); } }); };
      $('#tolakS').onclick = () => { const eartag = dipilih(); tanya({ judul: `Tolak ${n(eartag.length)} hewan`, isi: isian('alasan', 'Alasan penolakan'), tombol: 'Tolak hewan', bahaya: true, kirim: async () => { await api('/sksh', { eartag, sehat: false, alasan: $('#alasan').value }); await usaiH(`${n(eartag.length)} hewan ditolak`, muat)(); } }); };
    },
  });
}
function formHewan(muat) {
  tanya({ judul: 'Catat hewan', tombol: 'Simpan', isi: `<div class="dua">${isian('asalN', 'Peternakan asal', 'maxlength="80"')}${isian('asalD', 'Kab/kota asal', 'maxlength="60"')}
      <div><label for="jenisH">Jenis</label><select id="jenisH"><option value="DOMBA">Domba</option><option value="KAMBING">Kambing</option></select></div>${isian('umurH', 'Umur (bulan)', 'inputmode="numeric" maxlength="3"')}</div>
    <div><label for="ekorH">Eartag dan bobot (kg), satu hewan per baris</label><textarea id="ekorH" rows="6" placeholder="ET-402118 26,5&#10;ET-402119 25,8"></textarea></div>
    ${S.demo ? '<p class="kecil redup"><button type="button" class="tautan" id="contohH">Isi 5 hewan contoh</button></p>' : ''}`, kirim: async () => {
    const baris = $('#ekorH').value.split('\n').map((x) => x.trim()).filter(Boolean).map((x, i) => { const m = x.match(/^(\S+)[\s;]+([\d.,]+)(?:\s*kg)?$/i); if (!m) throw new Error(`Baris ${i + 1}: tulis eartag, spasi, lalu bobotnya. Contoh: ET-402118 26,5`); return { eartag: m[1], bobot: m[2] }; });
    const r = await api('/hewan', { asal_nama: $('#asalN').value, asal_daerah: $('#asalD').value, jenis: $('#jenisH').value, umur_bulan: Number($('#umurH').value), ekor: baris });
    await usaiH(`${n(r.jumlah)} hewan tercatat`, muat)();
  } });
  if ($('#contohH')) $('#contohH').onclick = () => {
    const awal = 900000 + crypto.getRandomValues(new Uint32Array(1))[0] % 99990;
    $('#asalN').value = 'Peternakan Contoh'; $('#asalD').value = 'Kab. Magelang'; $('#umurH').value = '14';
    $('#ekorH').value = [26.5, 25.8, 27, 26.1, 25.4].map((b, i) => `ET-${awal + i} ${String(b).replace('.', ',')}`).join('\n');
  };
}

/* ---------- alokasi ---------- */
function halAlokasi() {
  halaman(`<div><h1>Alokasi hewan</h1><p class="redup">Setiap nomor DAM mendapat satu eartag. Alokasi disusun perencana, lalu disetujui pimpinan operator.</p></div>`, async () => {
    const d = await api('/batch');
    return (el, muat) => {
      el.innerHTML = `${S.pengguna.jenis === 'RPH' ? '' : `<section class="panel"><h2>Nomor DAM yang menunggu hewan</h2>${d.stok_sehat === null ? '' : `<p class="kecil redup">${n(d.stok_sehat)} hewan ber-SKSH siap dialokasikan.</p>`}${tabel(['LAZ', 'Menunggu hewan', ''], d.siap.map((x) => [esc(x.laz), `<span class="angka">${n(x.jumlah)}</span>`, boleh('alokasi.ajukan') ? `<button type="button" data-susun="${x.laz_id}" ${d.stok_sehat ? '' : 'disabled'}>Susun alokasi</button>` : '']), 'Tidak ada yang menunggu. Nomor DAM muncul di sini setelah pimpinan LAZ mengesahkan dananya.')}</section>`}
        <section class="panel"><h2>Batch</h2>${tabel(['Batch', 'LAZ', 'RPH', 'Jadwal', 'Hewan', 'Pelaksanaan', 'Status', ''], d.batch.map((b) => [`<b class="angka">${esc(b.nomor)}</b>`, esc(b.laz), esc(b.rph), tglPanjang(b.jadwal), n(b.jumlah),
        b.status !== 'DISETUJUI' ? '' : `${n(b.diterima)} diterima${b.ditolak ? `, ${n(b.ditolak)} ditolak` : ''}<br>${n(b.disembelih)} disembelih, ${n(b.sah)} bukti sah${b.ditahan ? `<br><span class="putus">${n(b.ditahan)} bukti ditahan</span>` : ''}`, `${status(b.status, BATCH[b.status])}${b.alasan_tolak ? `<br><small>${esc(b.alasan_tolak)}</small>` : ''}`,
        b.status === 'DIAJUKAN' && boleh('alokasi.putus') ? `<span class="sebaris"><button type="button" data-ya="${esc(b.nomor)}">Setujui</button><button type="button" class="bahaya" data-tidak="${esc(b.nomor)}">Tolak</button></span>` : b.status === 'DITOLAK' ? '' : `<button type="button" class="kedua" data-isi="${esc(b.nomor)}">Lihat hewan</button>`]), 'Belum ada batch.')}</section>`;
      el.querySelectorAll('[data-susun]').forEach((b) => { const x = d.siap.find((y) => y.laz_id === Number(b.dataset.susun)), maks = Math.min(x.jumlah, d.stok_sehat, 500), hariIni = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
        b.onclick = () => tanya({ judul: 'Susun alokasi', tombol: 'Ajukan', isi: `<p>${esc(x.laz)}: ${n(x.jumlah)} nomor DAM menunggu, ${n(d.stok_sehat)} hewan siap. Yang mendaftar lebih dulu dialokasikan lebih dulu.</p><div><label for="rphB">RPH</label><select id="rphB">${d.rph.map((r) => `<option value="${r.id}">${esc(r.nama)}</option>`).join('')}</select></div><div class="dua">${isian('jumlahB', 'Jumlah hewan', `inputmode="numeric" value="${maks}"`)}<div><label for="jadwalB">Jadwal penyembelihan</label><input type="date" id="jadwalB" min="${hariIni}" value="${hariIni}"></div></div>`, kirim: async () => {
          const r = await api('/batch', { laz_id: x.laz_id, rph_id: Number($('#rphB').value), jumlah: Number($('#jumlahB').value), jadwal: $('#jadwalB').value }); await usaiH(`${r.nomor} menunggu persetujuan pimpinan operator`, muat)(); } }); });
      el.querySelectorAll('[data-ya]').forEach((b) => { b.onclick = () => kerjakan(b, $('#galat'), async () => { await api(`/batch/${b.dataset.ya}/putus`, { setuju: true }); kabari(`${b.dataset.ya} disetujui`); await muat(); }); });
      el.querySelectorAll('[data-tidak]').forEach((b) => { b.onclick = () => tanya({ judul: `Tolak ${b.dataset.tidak}`, isi: `<p>Hewan dan nomor DAM-nya kembali menunggu alokasi.</p>${isian('alasan', 'Alasan penolakan')}`, tombol: 'Tolak alokasi', bahaya: true, kirim: async () => { await api(`/batch/${b.dataset.tidak}/putus`, { setuju: false, alasan: $('#alasan').value }); await usaiH(`${b.dataset.tidak} ditolak`, muat)(); } }); });
      el.querySelectorAll('[data-isi]').forEach((b) => { b.onclick = () => isiBatch(b.dataset.isi, muat); });
    };
  });
}
async function isiBatch(nomor, sesudah, hal = 1) {
  const D = $('#dialog');
  try {
    const d = await api(`/hewan?batch=${nomor}&hal=${hal}`), akhir = Math.max(1, Math.ceil(d.total / d.per_halaman));
    D.innerHTML = `<div class="susun"><h2 class="angka">${esc(nomor)}</h2>${tabel(['Eartag', 'Nomor DAM', 'Status', 'Bukti'], d.baris.map((h) => [eartagBtn(h.eartag), `<span class="angka">${esc(h.dam)}</span>`, status(h.status, HEWAN[h.status]), h.bukti ? status(h.bukti, BUKTI[h.bukti]) : 'Belum']), 'Belum ada hewan.')}
      ${akhir > 1 ? `<div class="hal"><button type="button" class="kedua" data-ke="${hal - 1}" ${hal === 1 ? 'disabled' : ''}>Sebelumnya</button><span>Halaman ${n(hal)} dari ${n(akhir)}</span><button type="button" class="kedua" data-ke="${hal + 1}" ${hal === akhir ? 'disabled' : ''}>Berikutnya</button></div>` : ''}<div class="baris"><span></span><button type="button" class="kedua" id="tutup">Tutup</button></div></div>`;
    $('#tutup').onclick = () => D.close();
    D.querySelectorAll('[data-ke]').forEach((b) => { b.onclick = () => isiBatch(nomor, sesudah, Number(b.dataset.ke)); });
    D.querySelectorAll('[data-ekor]').forEach((b) => { b.onclick = () => rincianHewan(b.dataset.ekor, sesudah); });
    if (!D.open) D.showModal();
  } catch (e) { kabari(e.message); }
}

/* ---------- penyembelihan dan bukti ---------- */
function halSembelih() {
  const tab = [['Siap disembelih', 'status=LAYAK', J(['LAYAK'])], ['Ditahan', 'bukti=DITAHAN', JB('DITAHAN')], ['Dikembalikan', 'bukti=DIKEMBALIKAN', JB('DIKEMBALIKAN')], ['Menunggu pengesahan', 'bukti=MENUNGGU', JB('MENUNGGU')], ['Bukti sah', 'bukti=SAH', JB('SAH')]];
  daftarHewan({
    judul: 'Penyembelihan', ket: 'Bukti tanpa foto atau GPS otomatis ditahan. Yang merekam bukti selalu berbeda dari yang mengesahkannya.', tab, awal: boleh('sembelih.catat') ? 0 : boleh('bukti.sahkan') ? 3 : 4,
    kosong: { 'Siap disembelih': 'Belum ada hewan yang dinyatakan layak oleh dokter hewan.', Ditahan: 'Tidak ada bukti yang ditahan.', Dikembalikan: 'Tidak ada bukti yang dikembalikan.', 'Menunggu pengesahan': 'Tidak ada bukti yang menunggu diperiksa.', 'Bukti sah': 'Belum ada bukti yang disahkan.' },
    kolom: [['Eartag', (h) => eartagBtn(h.eartag)], ['Nomor DAM', (h) => `<span class="angka">${esc(h.dam)}</span>`], ['LAZ', (h) => esc(pendek(h.laz))], ['Batch', (h) => esc(h.batch)], ['Disembelih', (h) => (h.waktu ? `${waktu(h.waktu)}<br><small class="redup">${esc(h.juleha)}</small>` : 'Belum')],
      ['Bukti', (h) => (h.bukti ? `${status(h.bukti, BUKTI[h.bukti])}${alasanTahan(h) ? `<br><small>${alasanTahan(h)}</small>` : ''}` : 'Belum')]],
    aksi: (h) => (h.status === 'LAYAK' && boleh('sembelih.catat') ? `<button type="button" data-rekam="${esc(h.eartag)}">Catat penyembelihan</button>` : ['DITAHAN', 'DIKEMBALIKAN'].includes(h.bukti) && boleh('sembelih.catat') ? `<button type="button" data-lengkapi="${esc(h.eartag)}">Lengkapi bukti</button>` : h.bukti === 'MENUNGGU' && boleh('bukti.sahkan') ? `<button type="button" data-ekor="${esc(h.eartag)}">Periksa bukti</button>` : ''),
    pasang: (el, muat, d) => {
      el.querySelectorAll('[data-rekam]').forEach((b) => { b.onclick = () => rekam({ eartag: b.dataset.rekam, sesudah: muat }); });
      el.querySelectorAll('[data-lengkapi]').forEach((b) => { b.onclick = () => rekam({ eartag: b.dataset.lengkapi, lama: d.baris.find((h) => h.eartag === b.dataset.lengkapi), sesudah: muat }); });
    },
  });
}

// Kamera di dalam aplikasi: gambar diambil langsung dari kamera, jadi tidak ada pilihan mengambil dari galeri.
// serah: paket yang diserahkan ke mustahik. Buktinya wajib lengkap dan memuat tanda tangan penerima.
function rekam({ eartag, lama, serah, sesudah }) {
  const D = $('#dialog'), nama = serah?.nomor ?? eartag;
  let foto = null, lokasi = null, contoh = false, aliran = null, pantau = null, tutup = false, ttd = null;
  D.innerHTML = `<form class="rekam"><h2>${serah ? 'Serah terima' : lama ? 'Lengkapi bukti' : 'Catat penyembelihan'} <span class="angka">${esc(nama)}</span></h2>
    ${serah ? `<p>${mustahikHtml(serah.mustahik)}</p><p class="kecil redup">Foto paket dengan labelnya. Wajah penerima tidak perlu terlihat.</p>` : lama ? `<p class="catatan">${alasanTahan(lama)}${lama.bukti === 'DIKEMBALIKAN' ? '. Ambil ulang foto dan lokasinya.' : '.'}</p>` : '<p class="kecil redup">Pastikan eartag terlihat di foto.</p>'}
    <div class="bidik"><video id="video" playsinline muted hidden></video><img id="pratinjau" alt="Foto yang akan dikirim" hidden><p id="ketKamera">Membuka kamera…</p></div>
    <div class="sebaris"><button type="button" id="jepret" disabled>Ambil foto</button>${S.demo ? '<button type="button" class="kedua" id="fotoContoh">Pakai foto contoh</button>' : ''}</div>
    <div class="baris gps"><span id="ketGps">Mencari lokasi GPS…</span>${S.demo ? '<button type="button" class="kedua" id="gpsContoh">Pakai lokasi contoh</button>' : ''}</div>
    ${serah ? `<div><label>Tanda tangan penerima</label><canvas id="ttd" width="600" height="240" aria-label="Kotak tanda tangan"></canvas><div class="sebaris"><button type="button" class="kedua" id="ttdUlang">Hapus</button>${S.demo ? '<button type="button" class="kedua" id="ttdContoh">Pakai tanda tangan contoh</button>' : ''}</div></div>` : ''}
    <p class="kecil redup" id="akibat"></p><p class="salah" role="alert"></p><div class="baris"><button type="button" class="kedua" id="tutup">Batal</button><button id="kirimB">${serah ? 'Simpan serah terima' : lama ? 'Kirim bukti' : 'Simpan penyembelihan'}</button></div></form>`;
  const matikan = () => { aliran?.getTracks().forEach((t) => t.stop()); aliran = null; };
  const segar = () => {
    const butuh = serah ? ['FOTO', 'GPS', 'TTD'] : lama?.bukti === 'DITAHAN' ? lama.kurang : ['FOTO', 'GPS'], kurang = butuh.filter((k) => (k === 'TTD' ? !ttd?.ada() : k === 'FOTO' ? !foto : !lokasi || lokasi.akurasi > 500));
    if (serah) { $('#akibat').textContent = kurang.length ? `Belum ada ${kurang.map((k) => KURANG[k]).join(', ')}.` : 'Bukti lengkap.'; $('#kirimB').disabled = kurang.length > 0; return; }
    $('#akibat').textContent = kurang.length ? `Belum ada ${kurang.map((k) => KURANG[k]).join(' dan ')}. ${lama ? 'Bukti tetap ditahan' : 'Penyembelihan tetap bisa disimpan, tetapi buktinya ditahan'} sampai lengkap.` : 'Bukti lengkap dan siap dikirim ke pengawas mutu.';
    $('#kirimB').disabled = Boolean(lama) && !foto && !lokasi;
  };
  function pasangFoto(sumber, w, h) {
    const kanvas = document.createElement('canvas'), skala = Math.min(1, 1600 / Math.max(w, h)), x = kanvas.getContext('2d');
    kanvas.width = Math.round(w * skala); kanvas.height = Math.round(h * skala);
    if (sumber) x.drawImage(sumber, 0, 0, kanvas.width, kanvas.height);
    else { x.fillStyle = '#4aa3a8'; x.fillRect(0, 0, kanvas.width, kanvas.height); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = `800 ${kanvas.height / 8}px "Plus Jakarta Sans",sans-serif`; x.fillText('FOTO CONTOH', kanvas.width / 2, kanvas.height / 2); x.textAlign = 'left'; }
    const u = Math.max(14, kanvas.width / 40), cap = `${nama} · ${new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'medium' })} WIB`;
    x.fillStyle = '#083d44cc'; x.fillRect(0, kanvas.height - u * 2.2, kanvas.width, u * 2.2); x.fillStyle = '#fff'; x.font = `700 ${u}px "Plus Jakarta Sans",sans-serif`; x.fillText(cap, u * 0.8, kanvas.height - u * 0.8);
    let mutu = 0.85, url;
    do { url = kanvas.toDataURL('image/jpeg', mutu); mutu -= 0.12; } while (url.length > 1.2e6 && mutu > 0.2);
    foto = url.split(',')[1]; matikan();
    $('#video').hidden = true; $('#ketKamera').hidden = true; $('#pratinjau').src = url; $('#pratinjau').hidden = false; $('#jepret').textContent = 'Ulangi foto'; $('#jepret').disabled = !navigator.mediaDevices?.getUserMedia; segar();
  }
  async function bukaKamera() {
    foto = null; $('#pratinjau').hidden = true; $('#ketKamera').hidden = false; $('#ketKamera').textContent = 'Membuka kamera…'; $('#jepret').disabled = true; segar();
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('tidak ada');
      const a = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1600 } }, audio: false });
      if (tutup || foto) return a.getTracks().forEach((t) => t.stop());
      aliran = a; const v = $('#video'); v.srcObject = a; await v.play(); if (tutup || foto) return;
      v.hidden = false; $('#ketKamera').hidden = true; $('#jepret').textContent = 'Ambil foto'; $('#jepret').disabled = false;
    } catch { if (!tutup && !foto) { $('#ketKamera').textContent = 'Kamera tidak bisa dibuka. Izinkan kamera untuk situs ini, lalu coba lagi.'; $('#jepret').textContent = 'Buka kamera lagi'; $('#jepret').disabled = false; } }
  }
  const tampilGps = () => { $('#ketGps').textContent = `${contoh && lokasi.contoh ? 'Lokasi contoh' : 'GPS'} ${lokasi.lat.toFixed(5)}, ${lokasi.lng.toFixed(5)} (±${n(Math.round(lokasi.akurasi))} m)${lokasi.akurasi > 500 ? '. Belum cukup tepat, tunggu di tempat terbuka.' : ''}`; segar(); };
  $('#jepret').onclick = () => { const v = $('#video'); if (aliran && v.videoWidth) pasangFoto(v, v.videoWidth, v.videoHeight); else bukaKamera(); };
  if ($('#fotoContoh')) $('#fotoContoh').onclick = () => { contoh = true; pasangFoto(null, 1200, 900); };
  if ($('#gpsContoh')) $('#gpsContoh').onclick = () => { contoh = true; navigator.geolocation?.clearWatch(pantau); lokasi = { lat: -7.5819, lng: 110.2923, akurasi: 8, contoh: true }; tampilGps(); };
  if (serah) { ttd = kotakTtd($('#ttd'), () => segar()); $('#ttdUlang').onclick = ttd.bersih; if ($('#ttdContoh')) $('#ttdContoh').onclick = () => { contoh = true; ttd.contoh(); }; }
  if (navigator.geolocation) pantau = navigator.geolocation.watchPosition((p) => { if (tutup || lokasi?.contoh || (lokasi && lokasi.akurasi <= p.coords.accuracy)) return; lokasi = { lat: p.coords.latitude, lng: p.coords.longitude, akurasi: p.coords.accuracy }; tampilGps(); },
    () => { if (!tutup && !lokasi) $('#ketGps').textContent = 'Lokasi GPS tidak didapat. Izinkan lokasi untuk situs ini.'; }, { enableHighAccuracy: true, timeout: 20000 });
  // Peristiwa close datang belakangan: bila kotak ini dibuka sesaat setelah kotak lain ditutup, yang pertama tiba milik kotak lama.
  const saatTutup = () => { if (D.open) return; D.removeEventListener('close', saatTutup); tutup = true; matikan(); navigator.geolocation?.clearWatch(pantau); };
  D.addEventListener('close', saatTutup);
  $('#tutup').onclick = () => D.close();
  $('form', D).onsubmit = (e) => { e.preventDefault(); kerjakan($('#kirimB'), $('.salah', D), async () => {
    const lok = lokasi && { lat: lokasi.lat, lng: lokasi.lng, akurasi: lokasi.akurasi };
    if (serah) { await api(`/paket/${nama}/serah`, { foto, ttd: ttd.ambil(), lokasi: lok, waktu_perangkat: new Date().toISOString(), contoh }); D.close(); kabari(`${nama} diterima mustahik`); await sesudah(); return; }
    const r = await api(`/hewan/${eartag}/${lama ? 'bukti' : 'sembelih'}`, { foto, lokasi: lok, waktu_perangkat: new Date().toISOString(), contoh });
    D.close(); kabari(r.status === 'DITAHAN' ? `${eartag} tercatat, buktinya ditahan` : `${eartag} menunggu pengesahan`); await sesudah();
  }); };
  segar(); D.showModal(); bukaKamera();
}

async function rincianHewan(eartag, sesudah) {
  const D = $('#dialog');
  try {
    const { hewan: h, kiriman, akurasi_maks: maks } = await api('/hewan/' + eartag), periksa = h.bukti === 'MENUNGGU' && boleh('bukti.sahkan');
    const jalan = [['Didata', h.dicatat_pada, `${esc(h.asal_nama)}, ${kg(h.bobot_awal)}`], [h.status === 'TIDAK_SEHAT' ? 'SKSH ditolak' : 'SKSH terbit', h.sksh_pada, esc(h.sksh_nomor ?? '')], ['Dialokasikan', h.batch_status === 'DISETUJUI' && h.dialokasikan_pada, esc(h.batch ?? '')], ['Diterima di RPH', h.diterima_pada, h.bobot_terima ? kg(h.bobot_terima) : ''], [h.status === 'DITOLAK_RPH' ? 'Ditolak di RPH' : 'Layak sembelih', h.antemortem_pada, ''], ['Disembelih', h.waktu, esc(h.juleha ?? '')], ['Bukti disahkan', h.bukti === 'SAH' && h.diperiksa_pada, esc(h.pengesah ?? '')], ['Karkas ditimbang', h.karkas_pada, h.karkas_kg ? kg(h.karkas_kg) : '']];
    const beda = (k) => (k.waktu_perangkat ? Math.round(Math.abs(new Date(k.waktu_perangkat) - new Date(k.pada)) / 60000) : 0);
    D.innerHTML = `<div class="susun"><div class="baris"><h2 class="angka">${esc(h.eartag)}</h2>${h.bukti ? status(h.bukti, 'Bukti: ' + BUKTI[h.bukti].toLowerCase()) : status(h.status, HEWAN[h.status])}</div>
      ${alasanTahan(h) || h.alasan_tolak ? `<p class="catatan">${alasanTahan(h) || 'Alasan ditolak: ' + esc(h.alasan_tolak)}</p>` : ''}
      <dl><dt>Nomor DAM</dt><dd class="angka">${esc(h.dam ?? 'Belum')}</dd><dt>LAZ</dt><dd>${esc(h.laz ?? 'Belum')}</dd><dt>RPH</dt><dd>${esc(h.rph ?? 'Belum')}</dd></dl>
      ${kiriman.map((k) => `<figure class="bukti">${k.foto ? `<a href="${esc(k.foto)}" target="_blank" rel="noopener"><img src="${esc(k.foto)}" alt="Foto bukti ${esc(h.eartag)}"></a>` : '<p class="kosong">Kiriman ini tanpa foto</p>'}<figcaption>${k.contoh ? '<span class="status">Contoh demo</span> ' : ''}${waktu(k.pada)} · ${esc(k.oleh)}<br>
        ${k.lat === null ? '<span class="putus">Tanpa GPS</span>' : `<span class="${k.akurasi_m <= maks ? 'utuh' : 'putus'}">GPS ${k.lat.toFixed(5)}, ${k.lng.toFixed(5)} (±${n(k.akurasi_m)} m)</span>`}${beda(k) > 10 ? `<br><span class="putus">Jam perangkat berbeda ${n(beda(k))} menit dari server</span>` : ''}${k.sha256 ? `<br>Sidik <code>${esc(k.sha256.slice(0, 16))}…</code>` : ''}</figcaption></figure>`).join('')}
      <ol class="tahapan">${jalan.map(([nama, w, ket]) => `<li class="${w ? 'sudah' : ''}"><b>${nama}</b><span>${w ? `${ket ? ket + ' · ' : ''}${waktu(w)}` : 'Belum'}</span></li>`).join('')}</ol>
      <p class="salah" role="alert"></p><div class="baris"><button type="button" class="kedua" id="tutup">Tutup</button>${periksa ? '<span class="sebaris"><button type="button" class="bahaya" id="kembalikan">Kembalikan</button><button type="button" id="sahkanB">Sahkan bukti</button></span>' : ''}</div></div>`;
    $('#tutup').onclick = () => D.close();
    if (periksa) {
      $('#sahkanB').onclick = () => kerjakan($('#sahkanB'), $('.salah', D), async () => { await api(`/hewan/${eartag}/putus-bukti`, { sah: true }); await usaiH(`Bukti ${eartag} disahkan`, sesudah)(); });
      $('#kembalikan').onclick = () => tanya({ judul: `Kembalikan bukti ${esc(eartag)}`, isi: isian('alasan', 'Yang harus diperbaiki'), tombol: 'Kembalikan', bahaya: true, kirim: async () => { await api(`/hewan/${eartag}/putus-bukti`, { sah: false, alasan: $('#alasan').value }); await usaiH(`Bukti ${eartag} dikembalikan`, sesudah)(); } });
    }
    if (!D.open) D.showModal();
    D.scrollTop = 0;
  } catch (e) { kabari(e.message); }
}
