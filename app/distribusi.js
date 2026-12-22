'use strict';
// Halaman paket, pengiriman, mustahik, dan sertifikat. Tombol mengikuti hak peran; pembatas yang sebenarnya ada di server.
const PAKET = { DIKEMAS: 'Menuju gudang', DI_GUDANG: 'Di gudang dingin', DIMUAT: 'Siap berangkat', DIKIRIM: 'Dalam pengiriman', KEMBALI: 'Kembali ke gudang', DITERIMA: 'Diterima mustahik', SELISIH: 'Selisih', SELISIH_DISETUJUI: 'Selisih ditutup' };
const SURAT = { DISIAPKAN: 'Siap berangkat', DIBATALKAN: 'Dibatalkan', DIKIRIM: 'Dalam perjalanan', SELESAI: 'Selesai' };
const SRT = { TERBIT: 'Terbit', DITAHAN: 'Ditahan' };
const SEBAB = { KEMBALI: 'Dibawa kembali ke gudang', RUSAK: 'Rusak', HILANG: 'Hilang' };
Object.assign(AKSI_TAMBAHAN, {
  PAKET_DIKEMAS: 'Paket dikemas', PAKET_MASUK_GUDANG: 'Paket masuk gudang', MUSTAHIK_DICATAT: 'Mustahik dicatat', SURAT_JALAN_DISUSUN: 'Surat jalan disusun', SURAT_JALAN_DIBATALKAN: 'Surat jalan dibatalkan', SURAT_JALAN_BERANGKAT: 'Truk berangkat',
  PAKET_DIMUAT: 'Paket masuk surat jalan', PAKET_DIKIRIM: 'Paket dikirim', PAKET_DITERIMA: 'Paket diterima mustahik', PAKET_KEMBALI: 'Paket kembali', PAKET_SELISIH: 'Selisih paket dilaporkan', SELISIH_PAKET_DITUTUP: 'Selisih paket ditutup',
  DAGING_DISALURKAN: 'Semua daging tersalur', SERTIFIKAT_TERBIT: 'Sertifikat terbit', SERTIFIKAT_DITAHAN: 'Sertifikat ditahan', SERTIFIKAT_DILEPAS: 'Sertifikat dilepas',
});
const paketBtn = (x) => `<button type="button" class="tautan angka" data-paket="${esc(x)}">${esc(x)}</button>`;
const statusPaket = (k) => `${status(k.status, PAKET[k.status])}${k.sebab ? `<br><small>${SEBAB[k.sebab]}</small>` : ''}`;
const gambarQr = (q, ket) => `<svg class="qr" viewBox="-2 -2 ${q.n + 4} ${q.n + 4}" role="img" aria-label="${esc(ket)}"><path d="${esc(q.d)}"/></svg>`;
const nomorHal = (hal, akhir) => (akhir > 1 ? `<div class="hal"><button type="button" class="kedua" data-ke="-1" ${hal === 1 ? 'disabled' : ''}>Sebelumnya</button><span>Halaman ${n(hal)} dari ${n(akhir)}</span><button type="button" class="kedua" data-ke="1" ${hal === akhir ? 'disabled' : ''}>Berikutnya</button></div>` : '');
// Mencetak satu bagian saja: kuitansi, sertifikat, atau label.
function cetak(apa) { document.body.dataset.cetak = apa; print(); }
addEventListener('afterprint', () => { delete document.body.dataset.cetak; });

/* ---------- paket ---------- */
function halPaket(buka) {
  const semua = (d) => Object.values(d.jumlah).reduce((a, b) => a + b, 0), J = (...k) => (d) => k.reduce((a, x) => a + (d.jumlah[x] ?? 0), 0);
  const tab = [['Semua', '', semua], ['Menuju gudang', 'DIKEMAS,KEMBALI', J('DIKEMAS', 'KEMBALI')], ['Di gudang dingin', 'DI_GUDANG', J('DI_GUDANG')], ['Dalam pengiriman', 'DIMUAT,DIKIRIM', J('DIMUAT', 'DIKIRIM')], ['Diterima mustahik', 'DITERIMA', J('DITERIMA')], ['Selisih', 'SELISIH,SELISIH_DISETUJUI', J('SELISIH', 'SELISIH_DISETUJUI')]];
  let t = boleh('gudang.masuk') ? 1 : 0, hal = 1, cari = '';
  halaman('<div><h1>Paket daging</h1><p class="redup">Satu ekor menjadi 4 paket. Setiap paket dilacak dari RPH sampai mustahik.</p></div>', async () => {
    const d = await api(`/paket?hal=${hal}&q=${encodeURIComponent(cari)}${tab[t][1] ? '&status=' + tab[t][1] : ''}`);
    return (el, muat) => {
      const akhir = Math.max(1, Math.ceil(d.total / d.per_halaman)), pilih = t === 1 && boleh('gudang.masuk') && d.baris.length;
      if (hal > akhir) { hal = akhir; muat(); return; }
      el.innerHTML = `${boleh('paket.kemas') ? `<section class="panel"><h2>Siap dikemas</h2>${tabel(['Eartag', 'Nomor DAM', 'LAZ', 'Karkas', ''], d.siap.map((h) => [eartagBtn(h.eartag), `<span class="angka">${esc(h.dam)}</span>`, esc(pendek(h.laz)), kg(h.karkas), `<button type="button" data-kemas="${esc(h.eartag)}">Kemas 4 paket</button>`]), 'Tidak ada. Hewan muncul di sini setelah buktinya disahkan dan karkasnya ditimbang.')}</section>` : ''}
        <div class="tab" role="group" aria-label="Saring status">${tab.map(([nama, , f], i) => `<button type="button" data-tab="${i}" aria-pressed="${i === t}">${nama} <b class="angka">${n(f(d))}</b></button>`).join('')}</div>
        <section class="panel"><div class="alat"><h2>${tab[t][0]}</h2><form id="cariP" role="search"><input type="search" id="qp" maxlength="40" placeholder="Nomor paket, DAM, eartag, surat" aria-label="Cari nomor paket, DAM, eartag, atau surat jalan" value="${esc(cari)}"></form></div>
        ${pilih ? '<div class="sebaris massal"><button type="button" id="terimaG">Terima di gudang</button><span class="kecil redup" id="terpilih"></span></div>' : ''}
        ${tabel([...(pilih ? ['<input type="checkbox" id="semua" aria-label="Pilih semua di halaman ini">'] : []), 'Paket', 'Nomor DAM', 'LAZ', 'Berat', 'Tujuan', 'Status', ''], d.baris.map((k) => [...(pilih ? [`<input type="checkbox" name="pkt" value="${esc(k.nomor)}" aria-label="Pilih ${esc(k.nomor)}">`] : []), paketBtn(k.nomor), `<span class="angka">${esc(k.dam)}</span><br><small class="redup">${esc(k.eartag)}</small>`, esc(pendek(k.laz)), kg(k.berat),
          k.mustahik ? `${esc(k.titik)}<br><small class="redup">${esc(k.desa)}, ${esc(k.kab_kota)}</small>` : 'Belum', statusPaket(k),
          k.status === 'SELISIH' && boleh('selisih-paket.putus') ? `<button type="button" data-putus="${esc(k.nomor)}">Putuskan</button>` : boleh('paket.kemas') && k.status === 'DIKEMAS' ? `<button type="button" class="kedua" data-label="${esc(k.eartag)}">Cetak label</button>` : '']), cari ? 'Tidak ada paket yang cocok dengan pencarian.' : 'Tidak ada paket di sini.')}${nomorHal(hal, akhir)}</section>`;
      const tiap = (k, fn) => el.querySelectorAll(`[data-${k}]`).forEach((b) => { b.onclick = () => fn(b.dataset[k], b); });
      tiap('tab', (v) => { t = Number(v); hal = 1; muat(); }); tiap('ke', (v) => { hal += Number(v); muat(); });
      tiap('paket', (v) => rincianPaket(v, muat)); tiap('ekor', (v) => rincianHewan(v, muat)); tiap('label', cetakLabel);
      tiap('putus', (v) => putuskanSelisih(v, muat)); tiap('kemas', (v) => formKemas(d.siap.find((h) => h.eartag === v), d.gudang, muat));
      $('#cariP').onsubmit = (e) => { e.preventDefault(); cari = $('#qp').value.trim(); hal = 1; muat(); };
      if (buka) { const x = buka; buka = null; rincianPaket(x, muat); }
      if (!pilih) return;
      const kotak = [...el.querySelectorAll('[name=pkt]')], dipilih = () => kotak.filter((k) => k.checked).map((k) => k.value);
      const segar = () => { const j = dipilih().length; $('#terpilih').textContent = j ? `${n(j)} paket dipilih` : 'Pilih paket yang sudah ada di gudang'; $('#terimaG').disabled = !j; };
      kotak.forEach((k) => { k.onchange = segar; }); $('#semua').onchange = (e) => { kotak.forEach((k) => { k.checked = e.target.checked; }); segar(); }; segar();
      $('#terimaG').onclick = () => kerjakan($('#terimaG'), $('#galat'), async () => { const r = await api('/paket/masuk', { nomor: dipilih() }); kabari(`${n(r.jumlah)} paket masuk gudang`); await muat(); });
    };
  });
}
function formKemas(h, gudang, muat) {
  const bagi = Math.floor(h.karkas / 4 * 10) / 10;
  tanya({ judul: `Kemas ${esc(h.eartag)}`, tombol: 'Simpan dan buat label', isi: `<p>Karkas ${kg(h.karkas)}, dibagi 4. Sesuaikan dengan hasil timbangan.</p><div class="empat">${[1, 2, 3, 4].map((i) => isian('berat' + i, `Paket ${i} (kg)`, `inputmode="decimal" autocomplete="off" value="${String(bagi).replace('.', ',')}"`)).join('')}</div>
    ${gudang.length > 1 ? `<div><label for="gudangK">Gudang tujuan</label><select id="gudangK">${gudang.map((g) => `<option value="${g.id}">${esc(g.nama)}</option>`).join('')}</select></div>` : ''}`, kirim: async () => {
    await api(`/hewan/${h.eartag}/kemas`, { berat: [1, 2, 3, 4].map((i) => $('#berat' + i).value), gudang_id: $('#gudangK') ? Number($('#gudangK').value) : undefined });
    await muat(); await cetakLabel(h.eartag);
  } });
}
async function cetakLabel(eartag) {
  const D = $('#dialog');
  try {
    const { paket } = await api(`/hewan/${eartag}/label`);
    D.innerHTML = `<div class="susun"><h2>Label paket ${esc(eartag)}</h2><div class="label4">${paket.map((p) => `<article class="lbl">${gambarQr(p.qr, 'QR ' + p.nomor)}<div><small>DAGING HADYU</small><b class="angka">${esc(p.nomor)}</b><span>Paket ${p.urut} dari 4 · ${kg(p.berat)}</span><span>${esc(pendek(p.laz))}</span><span>${p.jenis === 'DOMBA' ? 'Domba' : 'Kambing'} · ${esc(p.eartag)}</span><span>Dikemas ${waktu(p.dikemas_pada)}</span><span>Simpan pada −18°C</span></div></article>`).join('')}</div>
      <div class="baris"><button type="button" class="kedua" id="tutup">Tutup</button><button type="button" id="cetakL">Cetak label</button></div></div>`;
    $('#tutup').onclick = () => D.close(); $('#cetakL').onclick = () => cetak('label');
    if (!D.open) D.showModal();
  } catch (e) { kabari(e.message); }
}
function putuskanSelisih(nomor, sesudah) {
  tanya({ judul: `Putuskan ${esc(nomor)}`, isi: `<p>Paket ini tidak akan diganti. Sertifikat menyebutkan jumlah paket yang benar-benar diterima.</p>${isian('tl', 'Tindak lanjut')}`, tombol: 'Tutup selisih', kirim: async () => { await api(`/paket/${nomor}/putus-selisih`, { tindak_lanjut: $('#tl').value }); await usaiH(`Selisih ${nomor} ditutup`, sesudah)(); } });
}
function laporkan(nomor, sesudah) {
  const kirim = boleh('paket.serah');
  tanya({ judul: `Laporkan ${esc(nomor)}`, tombol: 'Simpan laporan', bahaya: true, isi: `<div><label for="sebab">Yang terjadi</label><select id="sebab">${Object.entries(SEBAB).filter(([k]) => kirim || k !== 'KEMBALI').map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>${isian('alasan', 'Penjelasan')}<p class="kecil redup">Jangan menulis nama mustahik di sini.${kirim ? ' Mustahiknya kembali menunggu paket lain.' : ''}</p>`, kirim: async () => { await api(`/paket/${nomor}/lapor`, { sebab: $('#sebab').value, alasan: $('#alasan').value }); await usaiH(`${nomor} dilaporkan`, sesudah)(); } });
}
const mustahikHtml = (m) => (m ? `<b>${esc(m.nama)}</b>${m.alamat ? `<br><small>${esc(m.alamat)}</small>` : ''}` : 'Belum');
async function rincianPaket(nomor, sesudah) {
  const D = $('#dialog');
  try {
    const { paket: k, serah, milik_saya: saya } = await api('/paket/' + encodeURIComponent(nomor)), antar = k.status === 'DIKIRIM' && saya && boleh('paket.serah');
    const lapor = boleh('paket.lapor') && (antar || (boleh('gudang.masuk') && ['DIKEMAS', 'DI_GUDANG', 'KEMBALI'].includes(k.status)));
    const jalan = [['Dikemas di RPH', k.dikemas_pada, kg(k.berat)], ['Masuk gudang dingin', k.masuk_pada], ...(k.dilaporkan_pada ? [[SEBAB[k.sebab] ?? 'Pernah kembali', k.dilaporkan_pada, esc(k.catatan)]] : []), ['Diterima mustahik', k.diterima_pada, serah && esc(serah.petugas)]];
    D.innerHTML = `<div class="susun"><div class="baris"><h2 class="angka">${esc(k.nomor)}</h2>${status(k.status, PAKET[k.status])}</div>
      <dl><dt>Nomor DAM</dt><dd class="angka">${esc(k.dam)}</dd><dt>Eartag</dt><dd class="angka">${esc(k.eartag)}</dd><dt>LAZ</dt><dd>${esc(k.laz)}</dd>${k.mustahik ? `<dt>Surat jalan</dt><dd class="angka">${esc(k.surat)}</dd><dt>Titik</dt><dd>${esc(k.titik)}, ${esc(k.desa)}, ${esc(k.kab_kota)}</dd><dt>Mustahik</dt><dd>${mustahikHtml(k.mustahik)}</dd>` : ''}${k.tindak_lanjut ? `<dt>Tindak lanjut</dt><dd>${esc(k.tindak_lanjut)}</dd>` : ''}</dl>
      ${serah ? `<figure class="bukti">${serah.foto ? `<img src="${esc(serah.foto)}" alt="Foto serah terima ${esc(k.nomor)}"><img class="ttd" src="${esc(serah.ttd)}" alt="Tanda tangan penerima">` : '<p class="kosong">Foto, tanda tangan, dan lokasi tercatat, tetapi hanya terbuka untuk pelaksana program LAZ.</p>'}
        <figcaption>${serah.contoh ? '<span class="status">Contoh demo</span> ' : ''}${serah.lat === undefined ? `GPS tercatat (±${n(serah.akurasi)} m)` : `GPS ${serah.lat.toFixed(5)}, ${serah.lng.toFixed(5)} (±${n(serah.akurasi)} m)`}<br>Sidik foto <code>${esc(serah.sidik_foto.slice(0, 16))}…</code></figcaption></figure>` : ''}
      <ol class="tahapan">${jalan.map(([nama, w, ket]) => `<li class="${w ? 'sudah' : ''}"><b>${nama}</b><span>${w ? `${ket ? ket + ' · ' : ''}${waktu(w)}` : 'Belum'}</span></li>`).join('')}</ol>
      <div class="baris"><button type="button" class="kedua" id="tutup">Tutup</button><span class="sebaris">${lapor ? '<button type="button" class="bahaya" id="laporP">Laporkan masalah</button>' : ''}${antar ? '<button type="button" id="serahP">Serahkan</button>' : ''}</span></div></div>`;
    $('#tutup').onclick = () => D.close();
    if (lapor) $('#laporP').onclick = () => laporkan(k.nomor, sesudah);
    if (antar) $('#serahP').onclick = () => { D.close(); rekam({ serah: k, sesudah }); };
    if (!D.open) D.showModal();
    D.scrollTop = 0;
  } catch (e) { kabari(e.message); }
}

/* ---------- pengiriman ---------- */
function halKirim() {
  halaman(`<div><h1>Pengiriman</h1><p class="redup">Satu surat jalan untuk satu titik. Petugas gudang menyusunnya, petugas pengiriman menghitung ulang lalu mengantarnya.</p></div>${boleh('surat.susun') ? '<button type="button" id="susunS">Susun surat jalan</button>' : ''}`, async () => {
    const d = await api('/surat');
    return (el, muat) => {
      el.innerHTML = `${boleh('surat.susun') ? `<section class="panel"><h2>Mustahik yang menunggu paket</h2>${tabel(['Titik', 'LAZ', 'Menunggu', 'Stok gudang'], d.titik.map((t) => [`${esc(t.nama)}<br><small class="redup">${esc(t.desa)}, ${esc(t.kab_kota)}</small>`, esc(pendek(t.laz)), n(t.menunggu), n(d.stok.find((s) => s.laz_id === t.laz_id)?.n ?? 0)]), 'Belum ada. Pelaksana program LAZ mencatat mustahik di halaman Mustahik.')}</section>` : ''}
        <section class="panel"><h2>Surat jalan</h2>${tabel(['Nomor', 'Titik', 'LAZ', 'Petugas', 'Diterima', 'Status', ''], d.surat.map((s) => [`<button type="button" class="tautan angka" data-surat="${esc(s.nomor)}">${esc(s.nomor)}</button>`, `${esc(s.titik)}<br><small class="redup">${esc(s.desa)}, ${esc(s.kab_kota)}</small>`, esc(pendek(s.laz)), esc(s.petugas), `<span class="angka">${n(s.diterima)} dari ${n(s.jumlah)}</span>`, `${status(s.status, SURAT[s.status])}${s.berangkat_pada ? `<br><small class="redup">${waktu(s.berangkat_pada)}</small>` : ''}`,
        s.status === 'DISIAPKAN' && boleh('surat.susun') ? `<button type="button" class="bahaya" data-batal="${esc(s.nomor)}">Batalkan</button>` : s.status === 'DISIAPKAN' && s.milik_saya ? `<button type="button" data-jalan="${esc(s.nomor)}">Berangkat</button>` : s.status === 'DIKIRIM' && s.milik_saya ? `<button type="button" data-surat="${esc(s.nomor)}">Serah terima</button>` : '']), 'Belum ada surat jalan.')}</section>`;
      const tiap = (k, fn) => el.querySelectorAll(`[data-${k}]`).forEach((b) => { b.onclick = () => fn(b.dataset[k], b); });
      tiap('surat', (v) => rincianSurat(v, muat));
      tiap('batal', (v, b) => kerjakan(b, $('#galat'), async () => { await api(`/surat/${v}/batal`, {}); kabari(`${v} dibatalkan`); await muat(); }));
      tiap('jalan', (v) => tanya({ judul: `Berangkatkan ${esc(v)}`, isi: `<p>Hitung paket yang sudah ada di truk.</p>${isian('hitung', 'Jumlah paket di truk', 'inputmode="numeric" autocomplete="off"')}`, tombol: 'Berangkat', kirim: async () => { await api(`/surat/${v}/berangkat`, { jumlah: Number($('#hitung').value) }); await usaiH(`${v} berangkat`, muat)(); } }));
      if ($('#susunS')) $('#susunS').onclick = () => {
        const siap = d.titik.map((t) => ({ ...t, maks: Math.min(t.menunggu, d.stok.find((s) => s.laz_id === t.laz_id)?.n ?? 0, 200) })).filter((t) => t.maks);
        if (!siap.length || !d.petugas.length) return kabari(!d.titik.length ? 'Belum ada mustahik yang menunggu.' : !siap.length ? 'Belum ada paket di gudang untuk mustahik yang menunggu.' : 'Belum ada petugas pengiriman yang aktif.');
        tanya({ judul: 'Susun surat jalan', tombol: 'Simpan', isi: `<div><label for="titikS">Titik serah terima</label><select id="titikS">${siap.map((t) => `<option value="${t.id}">${esc(t.nama)}, ${esc(t.kab_kota)} (${esc(pendek(t.laz))})</option>`).join('')}</select></div><div class="dua">${isian('jumlahS', 'Jumlah paket', `inputmode="numeric" value="${siap[0].maks}"`)}<div><label for="petugasS">Petugas pengiriman</label><select id="petugasS">${d.petugas.map((p) => `<option value="${p.id}">${esc(p.nama)}</option>`).join('')}</select></div></div><p class="kecil redup">Paket yang lebih dulu dikemas dikirim lebih dulu, satu paket untuk satu mustahik.</p>`, kirim: async () => {
          const r = await api('/surat', { titik_id: Number($('#titikS').value), jumlah: Number($('#jumlahS').value), petugas_id: Number($('#petugasS').value) }); await usaiH(`${r.nomor} siap berangkat`, muat)(); } });
        $('#titikS').onchange = (e) => { $('#jumlahS').value = siap.find((t) => t.id === Number(e.target.value)).maks; };
      };
    };
  });
}
async function rincianSurat(nomor, sesudah) {
  const D = $('#dialog'), kembali = async () => { await sesudah(); await rincianSurat(nomor, sesudah); };
  try {
    const { surat: s, paket } = await api('/surat/' + nomor);
    D.innerHTML = `<div class="susun"><div class="baris"><h2 class="angka">${esc(s.nomor)}</h2>${status(s.status, SURAT[s.status])}</div>
      <dl><dt>Titik</dt><dd>${esc(s.titik)}, ${esc(s.desa)}, ${esc(s.kab_kota)}</dd><dt>Petugas</dt><dd>${esc(s.petugas)}</dd><dt>Berangkat</dt><dd>${s.berangkat_pada ? waktu(s.berangkat_pada) : 'Belum'}</dd></dl>
      <ul class="antar">${paket.map((k) => `<li><div>${paketBtn(k.nomor)}<p>${k.mustahik ? mustahikHtml(k.mustahik) : `<span class="redup">${k.sebab ? SEBAB[k.sebab] : 'Dikembalikan ke gudang'}</span>`}</p></div>${k.status === 'DIKIRIM' && s.milik_saya ? `<button type="button" data-serah="${esc(k.nomor)}">Serahkan</button>` : status(k.status, PAKET[k.status])}</li>`).join('') || '<li class="redup">Surat ini tidak memuat paket.</li>'}</ul>
      <div class="baris"><span></span><button type="button" class="kedua" id="tutup">Tutup</button></div></div>`;
    $('#tutup').onclick = () => D.close();
    D.querySelectorAll('[data-paket]').forEach((b) => { b.onclick = () => rincianPaket(b.dataset.paket, sesudah); });
    D.querySelectorAll('[data-serah]').forEach((b) => { b.onclick = () => { D.close(); rekam({ serah: paket.find((k) => k.nomor === b.dataset.serah), sesudah: kembali }); }; });
    if (!D.open) D.showModal();
  } catch (e) { kabari(e.message); }
}
// Kotak tanda tangan. ambil() mengembalikan JPEG base64, atau null jika masih kosong.
function kotakTtd(kanvas, berubah) {
  const x = kanvas.getContext('2d'); let ada = false, tekan = false;
  const bersih = () => { x.fillStyle = '#fff'; x.fillRect(0, 0, kanvas.width, kanvas.height); x.strokeStyle = '#141a1c'; x.lineWidth = 5; x.lineCap = x.lineJoin = 'round'; ada = false; berubah(); };
  const titik = (e) => { const b = kanvas.getBoundingClientRect(); return [(e.clientX - b.left) * kanvas.width / b.width, (e.clientY - b.top) * kanvas.height / b.height]; };
  kanvas.onpointerdown = (e) => { tekan = true; kanvas.setPointerCapture(e.pointerId); x.beginPath(); x.moveTo(...titik(e)); };
  kanvas.onpointermove = (e) => { if (!tekan) return; x.lineTo(...titik(e)); x.stroke(); if (!ada) { ada = true; berubah(); } };
  kanvas.onpointerup = kanvas.onpointercancel = () => { tekan = false; };
  bersih();
  return { bersih, ada: () => ada, ambil: () => (ada ? kanvas.toDataURL('image/jpeg', 0.9).split(',')[1] : null),
    contoh: () => { bersih(); x.beginPath(); x.moveTo(60, 150); for (let i = 1; i < 14; i++) x.lineTo(60 + i * 36, 110 + (i % 2 ? -1 : 1) * (20 + Math.random() * 60)); x.stroke(); x.fillStyle = '#b42318'; x.font = '700 26px sans-serif'; x.fillText('TANDA TANGAN CONTOH', 150, 226); ada = true; berubah(); } };
}

/* ---------- mustahik ---------- */
function halMustahik() {
  halaman('<div><h1>Mustahik</h1><p class="redup">Setiap mustahik menerima satu paket. Nama dan alamatnya hanya terbuka untuk pelaksana program dan petugas yang sedang mengantar.</p></div><button type="button" id="catatM">Catat mustahik</button>', async () => {
    const d = await api('/titik');
    return (el, muat) => {
      el.innerHTML = `<section class="panel"><h2>Titik serah terima</h2>${tabel(['Titik', 'Mustahik', 'Menunggu paket', 'Sudah menerima'], d.titik.map((t) => [`<button type="button" class="tautan" data-titik="${t.id}">${esc(t.nama)}</button><br><small class="redup">${esc(t.desa)}, ${esc(t.kab_kota)}</small>`, n(t.jumlah), n(t.menunggu), n(t.diterima)]), 'Belum ada titik. Catat mustahik untuk membuat titik pertama.')}</section>`;
      el.querySelectorAll('[data-titik]').forEach((b) => { b.onclick = async () => {
        const D = $('#dialog');
        try {
          const r = await api('/titik/' + b.dataset.titik);
          D.innerHTML = `<div class="susun"><h2>${esc(r.nama)}</h2>${tabel(['Mustahik', 'Paket'], r.mustahik.map((m) => [mustahikHtml(m), m.paket ? `<span class="angka">${esc(m.paket)}</span><br>${status(m.status, PAKET[m.status])}` : 'Menunggu']), 'Belum ada mustahik.')}<div class="baris"><span></span><button type="button" class="kedua" id="tutup">Tutup</button></div></div>`;
          $('#tutup').onclick = () => D.close(); D.showModal();
        } catch (e) { kabari(e.message); }
      }; });
      $('#catatM').onclick = () => {
        tanya({ judul: 'Catat mustahik', tombol: 'Simpan', isi: `<div class="dua">${isian('titikM', 'Titik serah terima', 'maxlength="80" placeholder="Balai Desa Sumberjo"')}${isian('desaM', 'Desa atau kelurahan', 'maxlength="60"')}${isian('kabM', 'Kab/kota', 'maxlength="60"')}</div>
          <div><label for="orangM">Nama dan alamat, satu mustahik per baris</label><textarea id="orangM" rows="6" placeholder="Nama; RT 02 RW 01"></textarea></div>${S.demo ? '<p class="kecil redup">Situs demo: jangan isi data mustahik sungguhan. <button type="button" class="tautan" id="contohM">Isi 4 mustahik contoh</button></p>' : ''}`, kirim: async () => {
          const mustahik = $('#orangM').value.split('\n').map((x) => x.trim()).filter(Boolean).map((x, i) => { const [nama, ...a] = x.split(';'); if (!a.join('').trim()) throw new Error(`Baris ${i + 1}: tulis nama, titik koma, lalu alamatnya.`); return { nama, alamat: a.join(';') }; });
          const r = await api('/titik', { titik: $('#titikM').value, desa: $('#desaM').value, kab_kota: $('#kabM').value, mustahik }); await usaiH(`${n(r.jumlah)} mustahik tercatat`, muat)();
        } });
        if ($('#contohM')) $('#contohM').onclick = () => { const no = 100 + crypto.getRandomValues(new Uint32Array(1))[0] % 900; $('#titikM').value = 'Balai Desa Contoh'; $('#desaM').value = 'Desa Contoh'; $('#kabM').value = 'Kab. Grobogan'; $('#orangM').value = ['Siti', 'Budi', 'Wati', 'Joko'].map((x, i) => `${x} Contoh ${no + i}; RT 0${i + 1} RW 01`).join('\n'); };
      };
    };
  });
}

/* ---------- sertifikat ---------- */
// Tanda CONTOH selalu tampil: pelaksanaannya masih simulasi dan belum disetujui LAZ mana pun.
function sertifikatHtml(s) {
  const i = s.isi, h = i.hewan, sb = i.sembelih, diterima = i.paket.filter((p) => p.diterima_pada), lain = i.paket.length - diterima.length;
  const tempat = [...new Set(diterima.map((p) => `${p.desa}, ${p.kab_kota}`))], akhir = diterima.map((p) => p.diterima_pada).sort().at(-1), hari = (v) => new Date(v).toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric' });
  const kotak = [['Hewan', `${h.jenis === 'DOMBA' ? 'Domba' : 'Kambing'} · ${kg(h.bobot)}`, `Eartag ${esc(h.eartag)}${h.sksh ? ' · ber-SKSH' : ''}`], ['Disembelih', waktu(sb.waktu), 'Waktu dari server SiDAM'], ['Rumah potong hewan', esc(sb.rph), sb.lokasi ? `GPS ${sb.lokasi.lat.toFixed(4)}; ${sb.lokasi.lng.toFixed(4)}` : ''],
    ['Asal ternak', esc(h.asal), 'Dicatat saat pendataan hewan'], ['Hasil', `Karkas ${kg(h.karkas)}`, `${n(i.paket.length)} paket`], ['Disalurkan', `${n(diterima.length)} paket · ${n(diterima.length)} mustahik`, `${esc(tempat[0])}${tempat.length > 1 ? ` dan ${n(tempat.length - 1)} tempat lain` : ''} · ${hari(akhir)}${lain ? ` · ${n(lain)} paket tidak tersalur` : ''}`]];
  return `<div class="srt"><div class="srt-pg"><div class="srt-in"><i class="c1"></i><i class="c2"></i><i class="c3"></i><i class="c4"></i><div class="srt-wm" aria-hidden="true">CONTOH</div>
    <div class="srt-hd">${s.kode === 'BAZNAS' ? '<img src="/app/logo-baznas.png" alt="Logo BAZNAS">' : `<b class="srt-laz">${esc(i.laz)}</b>`}<div class="srt-no">Nomor sertifikat<b>${esc(s.nomor)}</b>Diterbitkan ${hari(i.terbit_pada)}</div></div>
    <div class="srt-tt"><h3>SERTIFIKAT PELAKSANAAN DAM</h3><p>Hadyu haji ${i.tahun_h} H / ${i.tahun_m} M · dilaksanakan di tanah air</p></div>
    <div class="srt-nm"><p>Dengan ini menerangkan bahwa DAM atas nama</p><b>${esc(s.nama)}</b><p>No. porsi ${esc(s.porsi.includes('•') ? s.porsi : s.porsi.slice(0, 4) + '•••' + s.porsi.slice(-3))} · ${esc(i.dam)}${i.dibayar_pada ? ` · Dibayar ${hari(i.dibayar_pada)}` : ''}</p></div>
    <p class="srt-st">telah dilaksanakan melalui ${esc(pendek(i.laz))} dengan penyembelihan satu ekor hewan, dan dagingnya disalurkan kepada mustahik dengan rincian berikut.</p>
    <div class="srt-gr">${kotak.map(([a, b, c]) => `<div><small>${a}</small><b>${b}</b><span>${c}</span></div>`).join('')}</div>
    <div class="srt-ft"><div class="srt-qr">${gambarQr(s.qr, 'QR verifikasi sertifikat')}<p><b>Pindai untuk verifikasi.</b><br>Lihat foto penyembelihan, lokasi, dan catatan serah terima.<br><code>Jejak audit ${esc(s.audit.hash.slice(0, 4))}…${esc(s.audit.hash.slice(-4))}</code></p></div>
      <div class="srt-sg"><span>Belum ditandatangani</span><hr><b>${esc(s.pejabat ?? `Pimpinan ${pendek(i.laz)}`)}</b><small>${esc(s.jabatan ?? i.laz)}</small></div><div class="srt-pw">Dicatat melalui<br><b>SiDAM Haji</b></div></div>
    <p class="srt-nt">CONTOH · PELAKSANAAN MASIH SIMULASI, BUKAN DOKUMEN RESMI ${esc(pendek(i.laz)).toUpperCase()}</p></div></div></div>`;
}
const bagianSertifikat = (s) => (!s ? '' : s.status === 'DITAHAN' ? `<section class="langkah"><h2>Sertifikat DAM</h2><p class="catatan">Sertifikat ${esc(s.nomor)} sedang ditahan LAZ untuk diperiksa.</p></section>` : !s.isi ? '' : `<section class="sertifikat"><h2>Sertifikat DAM</h2><div class="gulir">${sertifikatHtml(s)}</div>
    ${s.utuh ? '' : '<p class="putus">Isi sertifikat ini tidak cocok dengan jejak audit. Hubungi LAZ Anda.</p>'}<div class="sebaris"><button type="button" id="cetakS">Cetak atau simpan PDF</button><a class="tombol" href="${esc(s.tautan)}" target="_blank" rel="noopener">Buka halaman verifikasi</a></div></section>`);
function pasangSertifikat() { if ($('#cetakS')) $('#cetakS').onclick = () => cetak('sertifikat'); }
async function lihatSertifikat(dam, sesudah) {
  const D = $('#dialog');
  try {
    const s = await api(`/dam/${dam}/sertifikat`), tahan = s.status === 'TERBIT' && boleh('sertifikat.tahan'), lepas = s.status === 'DITAHAN' && boleh('sertifikat.lepas');
    D.innerHTML = `<div class="susun"><div class="baris"><h2 class="angka">${esc(s.nomor)}</h2>${status(s.status, SRT[s.status])}</div>${s.alasan ? `<p class="catatan">Alasan ditahan: ${esc(s.alasan)}</p>` : ''}${s.utuh ? '' : '<p class="putus">Isi sertifikat tidak cocok dengan jejak audit.</p>'}
      <div class="gulir">${sertifikatHtml(s)}</div><p class="salah" role="alert"></p><div class="baris"><button type="button" class="kedua" id="tutup">Tutup</button><span class="sebaris"><a class="tombol" href="${esc(s.tautan)}" target="_blank" rel="noopener">Halaman verifikasi</a>${tahan ? '<button type="button" class="bahaya" id="tahanS">Tahan sertifikat</button>' : ''}${lepas ? '<button type="button" id="lepasS">Lepas sertifikat</button>' : ''}</span></div></div>`;
    $('#tutup').onclick = () => D.close();
    if (tahan) $('#tahanS').onclick = () => tanya({ judul: `Tahan ${esc(s.nomor)}`, isi: `<p>Jemaah dan halaman QR akan melihat bahwa sertifikat ini sedang ditahan. Yang melepasnya pimpinan LAZ.</p>${isian('alasan', 'Alasan')}`, tombol: 'Tahan sertifikat', bahaya: true, kirim: async () => { await api(`/dam/${dam}/sertifikat/tahan`, { alasan: $('#alasan').value }); await usaiH(`${s.nomor} ditahan`, sesudah)(); } });
    if (lepas) $('#lepasS').onclick = () => kerjakan($('#lepasS'), $('.salah', D), async () => { await api(`/dam/${dam}/sertifikat/lepas`, {}); await usaiH(`${s.nomor} dilepas`, sesudah)(); });
    if (!D.open) D.showModal();
    D.scrollTop = 0;
  } catch (e) { kabari(e.message); }
}

/* ---------- dasbor logistik ---------- */
const kosongP = (t) => ['html', { h: `<p class="kosong">${t}</p>` }];
NYATA.logistik = (d) => {
  const t = d.ds.total, jalan = d.ds.surat.filter((s) => s.status === 'DIKIRIM').length;
  return {
    judul: 'Dari gudang dingin ke mustahik', ket: `${esc(S.pengguna.lembaga_nama)} · data tanpa identitas jemaah`, pil: `${n(t.hari_ini)} paket hari ini`,
    kpi: [[n(t.stok), 'Paket di gudang dingin', kg(t.berat_stok), 'h'], [n(t.menuju_gudang + t.kembali), 'Menuju gudang', t.kembali ? `${n(t.kembali)} kembali dari pengiriman` : 'Dari RPH'], [n(t.dimuat + t.dikirim), 'Dalam pengiriman', `${n(jalan)} surat jalan di perjalanan`], [n(t.selisih), 'Selisih paket', t.selisih ? 'Menunggu keputusan LAZ' : 'Tidak ada', '', t.selisih], [n(t.diterima), 'Paket diterima mustahik', `${n(t.hari_ini)} hari ini di ${n(t.titik_hari_ini)} titik`]],
    panel: {
      'Armada aktif': d.ds.surat.length ? ['table', { cols: ['Surat', 'Tujuan', 'Paket', 'Status'], rows: d.ds.surat.slice(0, 6).map((s) => [`<span class="angka">${esc(s.nomor)}</span>`, esc(s.kab_kota), `${n(s.diterima)}/${n(s.jumlah)}`, s.status === 'DIKIRIM' ? 'in:Di jalan' : 'wa:Siap berangkat']) }, '', 'Surat jalan aktif'] : [...kosongP('Tidak ada surat jalan yang aktif.'), '', 'Surat jalan aktif'],
      'Jadwal distribusi': d.ds.wilayah.length ? ['bars', { lw: 140, rows: d.ds.wilayah.map((w) => [esc(w.nama), w.diterima, w.n, `${n(w.diterima)}/${n(w.n)}`]) }, 'diterima dari yang dikirim', 'Distribusi per wilayah'] : [...kosongP('Belum ada paket yang dikirim.'), '', 'Distribusi per wilayah'],
      'Serah terima terbaru (POD)': d.ds.terbaru.length ? ['alerts', { items: d.ds.terbaru.map((x) => [x.diterima === x.jumlah ? 'ok' : 'wa', `${esc(x.titik)}, ${esc(x.kab_kota)} · ${n(x.diterima)} dari ${n(x.jumlah)} paket`, `Foto + tanda tangan + GPS · ${waktu(x.waktu)}`]) }] : kosongP('Belum ada serah terima.'),
    },
  };
};
