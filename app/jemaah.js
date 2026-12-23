'use strict';
// Data jemaah: daftar DAM yang juga dipakai dasbor, rincian satu DAM, dan unduhan.

// Tahap pelaksanaan: kode saringan, nama, dan nama angkanya di /ringkasan. Kode yang sama dipakai server untuk menyaring daftar.
const TAHAP = [['TERDAFTAR', 'Terdaftar', 'terdaftar'], ['LUNAS', 'Lunas', 'lunas'], ['DITERUSKAN', 'Dana diteruskan', 'diteruskan'], ['DIALOKASIKAN', 'Hewan dialokasikan', 'dialokasikan'], ['DISEMBELIH', 'Disembelih', 'disembelih'], ['BUKTI_SAH', 'Bukti sah', 'bukti_sah'], ['DIKEMAS', 'Dikemas', 'dikemas'], ['TERSALUR', 'Tersalur lengkap', 'disalurkan']];
const URUTAN = [['-terdaftar', 'Terbaru didaftarkan'], ['terdaftar', 'Terlama didaftarkan'], ['kab', 'Kab/kota, A ke Z'], ['laz', 'LAZ, A ke Z'], ['-sembelih', 'Terakhir disembelih']];

// Asal jemaah: jumlah dan persen terhadap seluruh pendaftar. Server mengirim delapan daerah terbanyak, sisanya digabung.
function grafikAsal(r) {
  const b = r.per_kab.map((x) => [daerah(x.nama), x.n]), sisa = r.terdaftar - b.reduce((a, [, j]) => a + j, 0), maks = Math.max(...b.map(([, j]) => j), 1);
  if (!b.length) return kosong('Belum ada pendaftar.');
  if (sisa > 0) b.push(['Kab/kota lainnya', sisa]);
  return W.bars({ lw: 150, rows: b.map(([nama, j], i) => [esc(nama), j, Math.max(maks, sisa), `${n(j)} <small>${persen(j, r.terdaftar)}</small>`, i === b.length - 1 && sisa > 0 ? 'var(--g-lalu)' : '', `${esc(nama)}: ${n(j)} dari ${n(r.terdaftar)} jemaah`]) });
}

const selBukti = (h) => (h?.bukti ? cell(cipBukti(h.bukti, h.kurang)) : '<span class="redup">Belum ada</span>');
const selSertifikat = (b) => (b.sertifikat ? status(b.sertifikat.status, SRT[b.sertifikat.status]) : b.paket?.jumlah ? `<span class="redup">${b.paket.diterima} dari ${b.paket.jumlah} paket</span>` : '<span class="redup">Belum terbit</span>');

// Panel daftar DAM: cari, saring, urutkan, halaman, rincian, dan unduh. bukti: menampilkan kolom bukti pelaksanaan.
// ingat: menyimpan saringan di alamat. Mengembalikan fungsi untuk memuat ulang.
function panelDam(wadah, { judul, bukti = false, ingat = false, usai }) {
  const ini = giliran, bank = S.pengguna.jenis === 'BANK', P = ingat ? bacaParam() : new URLSearchParams();
  const tahapAda = bank ? TAHAP.slice(0, 3) : TAHAP, urutAda = URUTAN.filter(([k]) => (!bank || !/kab|sembelih/.test(k)) && (k !== 'laz' || !S.pengguna.laz_id));
  const pilihan = [...Object.keys(STATUS), ...tahapAda.map(([k]) => 't:' + k)];
  let hal = Number(P.get('hal')) || 1, saring = pilihan.includes(P.get('status')) ? P.get('status') : '', urut = urutAda.some(([k]) => k.replace('-', '') === (P.get('urut') ?? '').replace('-', '')) ? P.get('urut') : '-terdaftar', cari = P.get('q') || (ingat ? cariAwal : ''), tunda = null, nomorMuat = 0;
  if (ingat) cariAwal = '';
  wadah.innerHTML = `<section class="panel"><div class="alat"><h2>${judul}</h2><div class="saring">
      <label class="cari"><span class="sembunyi">Cari pendaftar</span>${ikon('cari')}<input id="q" type="search" placeholder="${S.pengguna.demo || S.pengguna.id === null ? 'Nomor DAM atau nama' : 'Nomor DAM, nama, atau porsi'}" maxlength="80" value="${esc(cari)}"></label>
      <select id="st" aria-label="Saring status"><option value="">Semua status</option><optgroup label="Status saat ini">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</optgroup><optgroup label="Sudah mencapai tahap">${tahapAda.map(([k, v]) => `<option value="t:${k}">Tahap: ${v}</option>`).join('')}</optgroup></select>
      <select id="urutDam" class="urutPilih" aria-label="Urutkan">${urutAda.map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      ${S.pengguna.id === null ? '' : `<button type="button" class="kedua" id="unduh">${ikon('unduh')}Unduh CSV</button>`}</div></div>
    <div id="tabel">${memuat}</div><div class="hal" id="hal"></div></section>`;
  $('#st').value = saring; $('#urutDam').value = urut;
  const syarat = () => ({ laz: lembaga ?? '', q: cari, urut, ...(saring.startsWith('t:') ? { tahap: saring.slice(2) } : { status: saring }) });
  async function muat() {
    const u = ++nomorMuat;
    try {
      const d = await api('/dam?' + new URLSearchParams({ ...syarat(), hal, ...(bukti && { per: 10 }) }));
      if (ini !== giliran || u !== nomorMuat) return;
      const akhir = Math.max(1, Math.ceil(d.total / d.per_halaman));
      if (hal > akhir) { hal = akhir; return muat(); }
      if (ingat) simpanParam({ status: saring, q: cariAman(cari), urut: urut === '-terdaftar' ? '' : urut, hal });
      const satuLaz = Boolean(lembaga), nomor = (b) => `<button type="button" class="tautan angka" data-dam="${esc(b.nomor)}">${esc(b.nomor)}</button>`, orang = (b) => `${esc(b.nama)}<small class="angka">Porsi ${esc(b.porsi)}</small>`;
      const kolom = bukti ? ['No. DAM', 'Nama jemaah', 'Kab/kota', 'Status', 'Eartag', 'Waktu sembelih', 'Status bukti', 'Sertifikat', ''] : ['Nomor DAM', 'Jemaah', ...(bank ? [] : ['Kab/kota']), ...(satuLaz ? [] : ['LAZ']), 'Terdaftar', 'Status', ...(bank ? [] : ['Sertifikat'])];
      const baris = d.baris.map((b) => { const h = b.hewan, asal = bank ? [] : [esc(daerah(b.kab_kota))], laz = satuLaz ? [] : [esc(pendek(b.laz))];
        return bukti ? [nomor(b), `${esc(b.nama)}${satuLaz ? '' : `<small>${esc(pendek(b.laz))}</small>`}`, ...asal, status(b.status, STATUS[b.status]), h ? (boleh('hewan.lihat') ? eartagBtn(h.eartag) : `<span class="angka">${esc(h.eartag)}</span>`) : '<span class="redup">Belum</span>', h?.waktu ? jam(h.waktu) : '<span class="redup">Belum</span>', selBukti(h), selSertifikat(b), `<button type="button" class="kedua" data-dam="${esc(b.nomor)}" aria-label="Rincian ${esc(b.nomor)}">Rincian</button>`]
          : [nomor(b), orang(b), ...asal, ...laz, jam(b.didaftarkan_pada), status(b.status, STATUS[b.status]), ...(bank ? [] : [selSertifikat(b)])]; });
      $('#tabel').innerHTML = tabel(kolom, baris, cari || saring ? 'Tidak ada pendaftar yang cocok dengan pencarian atau saringan ini.' : 'Belum ada jemaah yang terdaftar di sini. Pendaftar baru akan muncul otomatis.', { kunci: { 'Kab/kota': 'kab', LAZ: 'laz', Terdaftar: 'terdaftar', 'Waktu sembelih': 'sembelih' }, urut });
      $('#hal').innerHTML = navHal(hal, akhir, d.total, d.per_halaman);
      if ($('#unduh')) { $('#unduh').disabled = !d.total; $('#unduh').onclick = () => unduhDam(syarat(), d.total, saring); }
      pasangHal($('#hal'), (v) => { hal = v; muat(); });
      pasangUrut($('#tabel'), (v) => { urut = v; hal = 1; $('#urutDam').value = v; muat().then(() => $(`#tabel [data-urut="${v[0] === '-' ? v.slice(1) : '-' + v}"]`)?.focus()); });
      tiap($('#tabel'), 'dam', (v) => rincian(v, usai ?? muat)); tiap($('#tabel'), 'ekor', (v) => rincianHewan(v, usai ?? muat));
    } catch (e) { if (ini === giliran && u === nomorMuat) tampilGagal($('#tabel'), e, muat); }
  }
  $('#st').onchange = () => { saring = $('#st').value; hal = 1; muat(); };
  $('#urutDam').onchange = () => { urut = $('#urutDam').value; hal = 1; muat(); };
  $('#q').oninput = () => { clearTimeout(tunda); tunda = setTimeout(() => { if (ini !== giliran) return; cari = $('#q').value.trim(); hal = 1; muat(); }, 300); };
  return (awal) => { if (awal) hal = 1; return muat(); };
}
function unduhDam(syarat, total, saring) {
  const nama = STATUS[saring] ?? TAHAP.find(([k]) => 't:' + k === saring)?.[1] ?? 'Semua', batas = 5000;
  return konfirmasi({ judul: 'Unduh daftar jemaah?', tombol: 'Unduh CSV',
    isi: `<p>Berkasnya memuat data pribadi jemaah${S.pengguna.demo ? ' yang sudah disamarkan' : ', jadi simpan di tempat yang aman'}. Unduhan ini tercatat di jejak audit atas nama Anda.</p><dl><dt>Baris</dt><dd class="angka">${n(Math.min(total, batas))}${total > batas ? ` dari ${n(total)}, dibatasi per unduhan` : ''}</dd><dt>Lembaga</dt><dd>${esc(namaLembaga())}</dd><dt>Status</dt><dd>${nama}</dd></dl>`,
    kirim: async () => {
      const d = await api('/dam/ekspor', syarat), bank = S.pengguna.jenis === 'BANK';
      unduhCsv(`jemaah-dam-${S.musim.tahun_h}-${new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10)}.csv`, ['Nomor DAM', 'Nama', 'Nomor porsi', 'LAZ', 'Terdaftar', 'Status', ...(bank ? [] : ['Kab/kota', 'Eartag', 'Waktu sembelih', 'Status bukti', 'Sertifikat'])],
        d.baris.map((b) => [b.nomor, b.nama, b.porsi, b.laz, waktu(b.didaftarkan_pada), STATUS[b.status], ...(bank ? [] : [daerah(b.kab_kota), b.hewan?.eartag, b.hewan?.waktu && waktu(b.hewan.waktu), b.hewan?.bukti ? BUKTI[b.hewan.bukti] : 'Belum', b.sertifikat ? `${b.sertifikat.nomor} (${SRT[b.sertifikat.status]})` : 'Belum'])]));
      kabari(`${n(d.baris.length)} baris diunduh`);
    } });
}

function halJemaah() {
  const ini = giliran;
  isi(`${kepala({ judul: 'Data Jemaah', ket: `<span id="lembagaIni"></span> · pendaftar DAM ${S.musim.tahun_h} H, diperbarui otomatis.${S.pengguna.demo ? ' Nama dan nomor porsi disamarkan.' : ''}`, aksi: pilihanLaz() })}
    <p class="salah" id="galat" role="alert"></p><div id="kpi"></div><div id="daftarDam"></div><div class="gr" id="sebaran"></div>`);
  const muatDaftar = panelDam($('#daftarDam'), { judul: 'Jemaah terdaftar', ingat: true, usai: () => muat() });
  let urut = 0;
  async function ringkasanJ() {
    const u = ++urut, r = await api(`/ringkasan?laz=${lembaga ?? ''}`);
    if (ini !== giliran || u !== urut) return;
    $('#galat').textContent = ''; $('#lembagaIni').textContent = namaLembaga();
    $('#kpi').innerHTML = ringkas([[n(r.terdaftar), 'Jemaah terdaftar', `${n(r.hari_ini)} mendaftar hari ini`], [n(r.menunggu), 'Menunggu pembayaran', `${rp(r.nilai - r.nilai_lunas)} belum dibayar`], [n(r.lunas), 'Sudah lunas', rp(r.nilai_lunas)], [n(r.diteruskan), 'Dananya sudah ke LAZ', rp(r.nilai_diteruskan)], [n(r.batal), 'Dibatalkan']]);
    const laz = lembaga ? [] : r.per_laz.filter((x) => x.n), maks = Math.max(...laz.map((x) => x.n), 1);
    $('#sebaran').innerHTML = `${r.per_kab.length ? `<section class="w s3"><h2>Asal jemaah<span>${n(r.terdaftar)} jemaah</span></h2><div class="wi">${grafikAsal(r)}</div></section>` : ''}${laz.length ? `<section class="w s3"><h2>Pendaftar per LAZ<span>${n(r.terdaftar)} jemaah</span></h2><div class="wi">${W.bars({ lw: 150, rows: laz.map((x) => [esc(pendek(x.nama)), x.n, maks, `${n(x.n)} <small>${persen(x.n, r.terdaftar)}</small>`, '', `${esc(x.nama)}: ${n(x.n)} jemaah`]) })}</div></section>` : ''}`;
    pakaiGaya($('#sebaran'));
  }
  const muat = (awal) => Promise.all([muatDaftar(awal === true), ringkasanJ().catch((e) => { if (ini === giliran) $('#galat').textContent = e.message; })]);
  $('#lembagaIni').textContent = namaLembaga();
  if ($('#saring')) $('#saring').onchange = (e) => { lembaga = Number(e.target.value) || null; muat(true); };
  muat();
  // Tidak menyegarkan saat fokus ada di tabel, supaya pengguna papan ketik tidak kehilangan posisinya.
  pewaktu = setInterval(() => { if (!document.hidden && !$('#dialog').open && !$('#tabel').contains(document.activeElement)) muat(); }, 10000);
}

const jejakHtml = (jejak, rinci) => `<ul class="jejak">${jejak.map((a) => `<li><b>${esc(AKSI[a.aksi] || a.aksi)}</b><br><span class="redup">${waktu(a.waktu)} · ${rinci(a)}</span></li>`).join('')}</ul>`;
async function rincian(nomor, sesudah, gulir = 0, hasil = '') {
  const D = $('#dialog');
  try {
    const { dam: d, jejak, simulasi } = await api('/dam/' + nomor);
    const bisaBatal = d.status === 'MENUNGGU_PEMBAYARAN' && S.pengguna.id !== null && boleh('dam.batal');
    rincianSamping(`<div class="susun">${judulDialog(esc(d.nomor), status(d.status, STATUS[d.status]))}
      <div><h3>Jemaah</h3><dl><dt>Nama</dt><dd>${esc(d.nama)}</dd><dt>Nomor porsi</dt><dd class="angka">${esc(d.porsi)}</dd>${d.kab_kota ? `<dt>Tahun lahir</dt><dd>${d.tahun_lahir}</dd><dt>Kab/kota</dt><dd>${esc(daerah(d.kab_kota))}</dd>` : ''}
      <dt>NIK</dt><dd class="angka">${esc(d.nik_samar)}</dd><dt>Nomor HP</dt><dd class="angka">${esc(d.hp_samar)}</dd></dl></div>
      <div><h3>Pendaftaran</h3><dl><dt>LAZ pelaksana</dt><dd>${esc(d.laz)}</dd>
      <dt>Kantor terdekat</dt><dd>${d.kantor_alamat ? `${esc(d.kantor_alamat)}, ${esc(daerah(d.kantor_daerah))}` : 'Belum terdata'}</dd><dt>Nominal</dt><dd class="angka">${rp(d.nominal)}</dd>
      <dt>Didaftarkan oleh</dt><dd>${esc(d.petugas || (d.kanal === 'amil' ? 'Amil' : 'Jemaah sendiri'))}</dd>${d.alasan_batal ? `<dt>Alasan batal</dt><dd>${esc(d.alasan_batal)}</dd>` : ''}</dl></div>
      ${d.status === 'DIBATALKAN' ? '' : `<div><h3>Perjalanan DAM</h3>${langkahDam(d)}</div>`}${simulasi ? `<p class="catatan">Langkah simulasi berikutnya: <b>${esc(simulasi)}</b>. Tombol Lanjutkan simulasi mengerjakannya atas nama petugas demo, dengan foto dan data contoh.</p>` : ''}
      <div><h3>Riwayat aktivitas</h3>${jejakHtml(jejak, (a) => `Catatan nomor ${n(a.no)}, ${istilah('Sidik', 'sidik')} <code>${esc(a.hash.slice(0, 16))}…</code>`)}</div>
      <form id="batal" novalidate hidden><p class="catatan">Pendaftaran yang dibatalkan tidak bisa dipulihkan. Jemaah harus mendaftar ulang.</p>${isian('alasan', 'Alasan pembatalan')}<p class="salah" role="alert"></p><button class="bahaya">Batalkan pendaftaran ini</button></form>
      <div class="tindakan">${hasil ? `<p class="kecil" id="hasilSim" role="status">${esc(hasil)}</p>` : ''}${simulasi ? '<p class="salah" id="galatSim" role="alert"></p>' : ''}<button type="button" class="kedua" id="tutup">Tutup</button>${simulasi ? '<button type="button" id="lanjutSim">Lanjutkan simulasi</button>' : ''}${bisaBatal ? '<button type="button" class="bahaya" id="mulaiBatal">Batalkan pendaftaran</button>' : d.sertifikat && boleh('sertifikat.lihat') ? '<button type="button" id="bukaSrt">Lihat sertifikat</button>' : ''}</div></div>`);
    D.scrollTop = gulir;
    if ($('#bukaSrt')) $('#bukaSrt').onclick = () => lihatSertifikat(nomor, sesudah);
    // Setelah satu langkah selesai, dialog dimuat ulang di posisi yang sama supaya tombolnya bisa langsung ditekan lagi.
    if (simulasi) $('#lanjutSim').onclick = () => kerjakan($('#lanjutSim'), $('#galatSim'), async () => {
      const r = await api(`/dam/${nomor}/lanjut-simulasi`, { langkah: simulasi });
      if (!D.open) return sesudah();
      await rincian(nomor, sesudah, D.scrollTop, `Selesai: ${r.langkah}.${r.ikut ? ` ${n(r.ikut)} nomor DAM lain yang sudah digabung petugas ikut maju.` : ''}`); sesudah();
      ($('#lanjutSim') ?? $('#bukaSrt') ?? $('#tutup')).focus({ preventScroll: true });
    });
    if (bisaBatal) $('#mulaiBatal').onclick = () => { $('#batal').hidden = false; $('#mulaiBatal').hidden = true; $('#alasan').focus(); };
    $('#batal').onsubmit = (e) => { e.preventDefault(); if (periksaForm($('#batal'))) kerjakan($('#batal button'), $('#batal .salah'), async () => { await api(`/dam/${nomor}/batal`, { alasan: $('#alasan').value }); D.close(); kabari(`${nomor} dibatalkan`); sesudah(); }); };
  } catch (e) { kabari(e.message, 'er'); }
}
