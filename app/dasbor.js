'use strict';
// Dasbor tiap pihak dengan susunan seperti di presentasi.
// Mode nyata: panel yang datanya sudah tercatat memakai database; panel tahap berikutnya memakai contoh dan diberi label.
// Mode contoh: seluruh layar memakai data mockup. Kedua mode tidak pernah dicampur di dalam satu panel.
const PIHAK = { DOKTER_HEWAN: 'rph', LAZ: 'laz', BANK: 'bank', KEMENTERIAN: 'kementerian', AUDITOR: 'kementerian', OPERATOR: 'operator', RPH: 'rph', LOGISTIK: 'logistik' };
const rpS = (v) => { const [b, s] = Math.abs(v) >= 1e12 ? [1e12, ' T'] : Math.abs(v) >= 1e9 ? [1e9, ' M'] : Math.abs(v) >= 1e6 ? [1e6, ' jt'] : [1, '']; return (v < 0 ? '−' : '') + 'Rp' + (Math.abs(v) / b).toLocaleString('id-ID', { maximumFractionDigits: 2 }) + s; };
const persen = (a, b) => (b ? (a / b * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%' : '0%');
const pakaiGaya = (el) => el.querySelectorAll('[data-gaya]').forEach((x) => { x.style.cssText = x.dataset.gaya; });
const belum = 'nt:Belum';
const pendek = (nama) => nama.match(/\((.+)\)/)?.[1] ?? nama.replace(/^(LAZNAS|LAZ) /, '');
// Tahap yang terakhir terisi disorot, seperti di mockup.
const alur = (langkah) => { const awal = langkah[0][1]; return { cur: Math.max(0, langkah.findLastIndex((l) => l[1] > 0)), steps: langkah.map(([nama, v]) => [nama, v, awal ? Math.min(100, v / awal * 100) : 0]) }; };

/* ---------- panel dari data nyata ---------- */
function temuan(d) {
  const t = [];
  for (const x of d.sla?.target ?? []) if (x.terlambat) t.push(['er', `${n(x.terlambat)} pekerjaan terlambat: ${esc(x.nama)}`, 'Melewati target SLA']);
  for (const x of d.p?.tahan ?? []) {
    const isiT = [x.tanpa_gps && `${n(x.tanpa_gps)} tanpa GPS`, x.tanpa_foto && `${n(x.tanpa_foto)} tanpa foto`, x.dikembalikan && `${n(x.dikembalikan)} dikembalikan pengawas mutu`].filter(Boolean);
    t.push(['er', `Bukti penyembelihan ditahan: ${isiT.join(', ')}`, `${esc(pendek(x.laz))} · ${esc(x.rph)}`]);
  }
  for (const s of d.rekon?.selisih ?? []) if (!s.setuju_laz_pada || !s.setuju_bank_pada) t.push(['er', `Selisih ${rp(Math.abs(s.nominal))} pada ${esc(s.nomor)}`, `${esc(s.laz)} · ${s.penjelasan ? 'menunggu persetujuan' : 'belum dijelaskan'}`]);
  for (const x of d.ds?.selisih ?? []) t.push(['er', `Paket ${esc(x.nomor)} ${x.sebab === 'RUSAK' ? 'rusak' : 'hilang'}`, `${esc(pendek(x.laz))} · menunggu keputusan LAZ`]);
  const r = d.rekon?.riwayat?.[0];
  if (r?.janggal.length) t.push(['wa', `${n(r.janggal.length)} temuan pada pencocokan terakhir`, waktu(r.pada)]);
  for (const x of d.sla?.target ?? []) if (x.mendekati) t.push(['wa', `${n(x.mendekati)} pekerjaan mendekati batas: ${esc(x.nama)}`, 'Sudah memakai 75% waktu SLA']);
  return t;
}
const sembelihKet = (r) => (r.disembelih ? `${n(r.bukti_sah)} bukti sah` : 'Belum ada');
const barisBukti = (h) => [eartagBtn(h.eartag), `<span class="angka">${esc(h.dam)}</span>`, esc(pendek(h.laz)), esc(h.juleha), waktu(h.waktu).replace(/ \d{4}/, ''), h.kurang.includes('FOTO') ? 'er:Tidak ada' : 'ok:Ada', h.kurang.includes('GPS') ? 'er:Tidak ada' : 'ok:Ada', kg(h.karkas_kg), cipBukti(h.bukti, h.kurang)];
const NYATA = {
  kementerian: (d) => {
    const r = d.r, t = temuan(d), kel = r.audit_kelompok ?? [], maks = Math.max(...kel.map((k) => k.n), 1);
    return {
      judul: 'Pengawasan nasional DAM/hadyu tanah air', ket: `Seluruh LAZ dan bank penerima dalam satu layar · ${S.musim.tahun_h} H / ${S.musim.tahun_m} M`,
      kpi: [[n(r.terdaftar), 'Jemaah memilih DAM di Indonesia', `${persen(r.lunas, r.terdaftar)} sudah lunas`, 'h'], [rpS(r.nilai_lunas), `Dana terkumpul (${n(r.lunas)} lunas)`, r.dana?.selisih ? `Selisih penerimaan ${rpS(r.dana.selisih)}` : 'Tidak ada selisih'], [n(r.disembelih), 'Hewan disembelih', sembelihKet(r)], [n(r.paket_diterima), 'Paket daging tersalur', `${n(r.sertifikat)} sertifikat terbit`], [n(t.length), 'Temuan terbuka', t.length ? 'Perlu ditindaklanjuti' : 'Tidak ada temuan', '', t.length]],
      panel: {
        'Tahapan pelaksanaan nasional': ['flow', alur([['Terdaftar', r.terdaftar], ['Lunas', r.lunas], ['Dana ke LAZ', r.diteruskan], ['Hewan dialokasikan', r.dialokasikan], ['Diterima & layak di RPH', d.p?.total.layak ?? 0], ['Disembelih', r.disembelih], ['Bukti sah', r.bukti_sah], ['Dikemas', r.dikemas], ['Tersalur lengkap', r.disalurkan]]), 'Dari data SiDAM'],
        'Progres per LAZ': ['bars', { lw: 130, legend: ['Lunas', 'Dana ke LAZ', 'Disembelih'], rows: r.per_laz.map((l) => [esc(pendek(l.nama)), [l.lunas - l.diteruskan, l.diteruskan - l.disembelih, l.disembelih], Math.max(l.n, 1), n(l.n)]) }, 'Jemaah terdaftar'],
        'Temuan otomatis': t.length ? ['alerts', { items: t }] : ['html', { h: '<p class="kosong">Belum ada temuan. SLA terlambat, selisih dana, dan bukti yang ditahan muncul di sini.</p>' }],
        'Integritas jejak audit': ['html', { h: `<div class="besar ${d.v?.utuh ? 'utuh' : 'putus'}">${d.v?.utuh ? 'Rantai utuh' : 'Rantai putus'}</div><p class="kecil redup">${d.v?.utuh ? `${n(d.v.jumlah)} catatan · baru diverifikasi` : `Periksa catatan nomor ${n(d.v?.rusak_di ?? 0)}`}</p>${W.bars({ lw: 130, rows: kel.map((k) => [esc(k.nama), k.n, maks]) })}` }],
      },
    };
  },
  bank: (d) => {
    const r = d.r, a = r.dana, saldo = a.masuk - a.diteruskan, terbukaS = d.t.transfer.some((t) => t.selisih && !(t.setuju_laz_pada && t.setuju_bank_pada)), cocok = a.masuk === r.nilai_lunas && !terbukaS, maks = Math.max(a.masuk, 1);
    const akhir = (nama) => d.t.transfer.find((t) => t.laz === nama && t.status !== 'DITOLAK');
    return {
      judul: 'Dana DAM: masuk, tercocokkan, tersalur', ket: `Pembayaran DAM ${S.musim.tahun_h} H${S.bayar_simulasi ? ' · simulasi, tidak ada uang yang berpindah' : ''}`, pil: cocok ? 'Rekonsiliasi: cocok' : 'Rekonsiliasi: ada selisih',
      kpi: [[rpS(a.masuk), `Dana masuk dari ${n(r.lunas)} jemaah`, `+${rpS(r.harian.at(-1).nominal)} hari ini`, 'h'], [rpS(a.diteruskan), 'Diteruskan ke LAZ', persen(a.diteruskan, a.masuk)], [rpS(saldo), 'Belum diteruskan', `${n(r.lunas - r.diteruskan)} jemaah`], [n(r.menunggu), 'VA aktif belum dibayar', `${rpS(r.nilai - r.nilai_lunas)} potensi`], [rpS(a.selisih), 'Selisih penerimaan LAZ', terbukaS ? 'Belum disepakati' : a.selisih ? 'Sudah dijelaskan dan disepakati' : 'Tidak ada selisih', '', terbukaS]],
      panel: {
        'Penerimaan harian (Rp juta)': ['cols', { v: r.harian.map((h) => h.nominal / 1e6), x: r.harian.map((h, i) => (i % 3 === 1 ? tglPanjang(h.tanggal).replace(/ \d{4}$/, '').replace(/( \w{3})\w*/, '$1') : '')) }, '14 hari terakhir'],
        'Penyaluran dana ke LAZ': ['table', { cols: ['LAZ', 'Jemaah lunas', 'Nominal', 'Diteruskan', 'Referensi', 'Status'], rows: r.per_laz.filter((l) => l.lunas).slice(0, 8).map((l) => { const t = akhir(l.nama); return [esc(pendek(l.nama)), l.lunas, rpS(l.nilai_lunas), rpS(l.nilai_diteruskan), esc(t?.referensi ?? 'Belum ada'), l.lunas > l.diteruskan ? (t?.status === 'DISIAPKAN' ? 'wa:Menunggu otorisasi' : 'in:Siap diteruskan') : 'ok:Diteruskan']; }) }],
        'Rekonsiliasi tiga arah': ['html', { h: `${W.bars({ lw: 100, rows: [['Bank', a.masuk, maks, rpS(a.masuk)], ['SiDAM', r.nilai_lunas, maks, rpS(r.nilai_lunas)], ['Laporan LAZ', a.diterima, maks, rpS(a.diterima), '#4aa3a8']] })}<p class="kecil">Masuk <b>${rpS(a.masuk)}</b> = diteruskan <b>${rpS(a.diteruskan)}</b> + belum diteruskan <b>${rpS(saldo)}</b></p><span class="cip ${cocok ? 'ok' : 'wa'}">${!cocok ? 'Ada selisih' : a.selisih ? 'Cocok, selisih sudah disepakati' : 'Cocok, tanpa selisih'}</span>` }],
      },
    };
  },
  laz: (d) => {
    const r = d.r, a = r.dana;
    return {
      judul: `Amanah ${n(r.terdaftar)} jemaah, dari dana sampai mustahik`, ket: `${esc(namaLembaga())}${S.pengguna.demo ? ' · nama dan nomor porsi disamarkan' : ''}`,
      kpi: [[n(r.terdaftar), 'Jemaah memilih LAZ ini', `${n(r.hari_ini)} mendaftar hari ini`, 'h'], a ? [rpS(a.diterima), 'Dana diterima dari bank', `${rpS(a.diteruskan)} sudah ditransfer`] : [rpS(r.nilai_diteruskan), 'Dana diteruskan bank', `${rpS(r.nilai_lunas)} sudah dibayar jemaah`], [n(r.lunas), 'Jemaah sudah lunas', persen(r.lunas, r.terdaftar)], [n(r.disembelih), 'Ekor disembelih', sembelihKet(r)], [n(r.paket_diterima), 'Paket tersalur', `${n(r.sertifikat)} sertifikat terbit`]],
      panel: {
        'Status pesanan hadyu': ['flow', alur([['Terdaftar', r.terdaftar], ['Lunas', r.lunas], ['Dana diteruskan', r.diteruskan], ['Hewan dialokasikan', r.dialokasikan], ['Disembelih', r.disembelih], ['Bukti sah', r.bukti_sah], ['Dikemas', r.dikemas], ['Tersalur lengkap', r.disalurkan]])],
        'Distribusi per wilayah': r.per_kab.length ? ['bars', { lw: 150, rows: r.per_kab.map((k) => [esc(daerah(k.nama)), k.n, Math.max(...r.per_kab.map((x) => x.n))]) }, '', 'Asal jemaah'] : ['html', { h: '<p class="kosong">Belum ada pendaftar.</p>' }, '', 'Asal jemaah'],
        'Bukti pelaksanaan per jemaah': d.dam.baris.length ? ['table', { cols: ['No. DAM', 'Jemaah', 'Kab/kota', 'Status', 'Eartag', 'Waktu sembelih', 'Bukti', 'Sertifikat'], rows: d.dam.baris.slice(0, 8).map((b) => [`<button type="button" class="tautan angka" data-dam="${esc(b.nomor)}">${esc(b.nomor)}</button>`, esc(b.nama), esc(daerah(b.kab_kota)), `${NADA[b.status]}:${STATUS[b.status]}`, b.hewan ? (boleh('hewan.lihat') ? eartagBtn(b.hewan.eartag) : esc(b.hewan.eartag)) : belum, b.hewan?.waktu ? waktu(b.hewan.waktu).replace(/ \d{4}/, '') : belum, cipBukti(b.hewan?.bukti, b.hewan?.kurang), b.sertifikat ? (b.sertifikat.status === 'TERBIT' ? 'ok:Terbit' : 'er:Ditahan') : b.paket?.jumlah ? `in:${b.paket.diterima}/${b.paket.jumlah} paket` : belum]) }] : ['html', { h: '<p class="kosong">Belum ada jemaah yang memilih lembaga ini. Pendaftar baru akan muncul di sini.</p>' }],
      },
    };
  },
  operator: (d) => {
    const t = d.p.total, x = temuan(d), menunggu = d.b.siap.reduce((a, s) => a + s.jumlah, 0);
    if (t.batch_menunggu) x.push(['wa', `${n(t.batch_menunggu)} batch menunggu persetujuan`, 'Diputuskan pimpinan operator']);
    if (menunggu > t.stok) x.push(['wa', `Kurang ${n(menunggu - t.stok)} hewan ber-SKSH`, `${n(menunggu)} nomor DAM menunggu, ${n(t.stok)} hewan siap`]);
    if (t.menunggu_sksh) x.push(['in', `SKSH ${n(t.menunggu_sksh)} ekor belum terbit`, 'Menunggu dokter hewan']);
    return {
      judul: 'Control tower hadyu tanah air', ket: `${esc(S.pengguna.lembaga_nama)} · data tanpa identitas jemaah`, pil: `${n(d.p.hari_ini.sembelih_hari_ini)} ekor hari ini`,
      kpi: [[n(t.terdaftar), 'Hewan terdata', `${n(t.sksh)} ber-SKSH`, 'h'], [n(menunggu), 'Nomor DAM menunggu hewan', `${n(t.stok)} hewan siap dialokasikan`], [n(t.dialokasikan), 'Hewan dialokasikan', t.batch_menunggu ? `${n(t.batch_menunggu)} batch menunggu persetujuan` : 'Tidak ada batch menunggu'], [n(t.disembelih), 'Disembelih', `${n(t.sah)} bukti sah`], [n(t.ditahan), 'Bukti ditahan', t.ditahan ? 'Perlu dilengkapi RPH' : 'Tidak ada', '', t.ditahan]],
      panel: {
        'Direktorat wilayah': d.p.per_rph.length ? ['table', { cols: ['RPH', 'Dialokasikan', 'Diterima', 'Disembelih', 'Hari ini', 'Bukti'], rows: d.p.per_rph.map((r) => [esc(r.nama), r.dialokasikan, r.diterima, r.disembelih, r.sembelih_hari_ini, r.ditahan ? `er:${n(r.ditahan)} ditahan` : r.disembelih ? `ok:${n(r.sah)} sah` : belum]) }, 'Dari data SiDAM', 'Pelaksanaan per RPH'] : ['html', { h: '<p class="kosong">Belum ada alokasi yang disetujui.</p>' }, '', 'Pelaksanaan per RPH'],
        'Peringatan operasional': x.length ? ['alerts', { items: x }] : ['html', { h: '<p class="kosong">Tidak ada peringatan.</p>' }],
        'Lacak batch': d.b.batch.length ? ['table', { cols: ['Batch', 'Disembelih', 'Status'], rows: d.b.batch.slice(0, 7).map((b) => [`<button type="button" class="tautan angka" data-batch="${esc(b.nomor)}">${esc(b.nomor)}</button>`, `${n(b.disembelih)} dari ${n(b.jumlah)}`, `${NADA[b.status]}:${b.status === 'DIAJUKAN' ? 'Menunggu' : BATCH[b.status]}`]) }] : ['html', { h: '<p class="kosong">Belum ada batch.</p>' }],
      },
    };
  },
  rph: (d) => {
    const t = d.p.total, h = d.p.hari_ini, jam = d.p.per_jam, dari = Math.min(5, ...jam.map((j) => j.jam)), sampai = Math.max(13, ...jam.map((j) => j.jam)), deret = Array.from({ length: sampai - dari + 1 }, (_, i) => dari + i), lain = t.ditolak - t.ditolak_bobot, menunggu = t.diterima - t.layak - t.ditolak;
    return {
      judul: `Produksi harian ${S.pengguna.jenis === 'RPH' ? esc(S.pengguna.lembaga_nama) : 'RPH'}`, ket: 'Setiap ekor dicatat dengan eartag, foto, GPS, dan waktu server', pil: tglPanjang(new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10)),
      kpi: [[n(h.diterima), 'Ternak diterima hari ini', `${n(t.dialokasikan - t.diterima)} masih menuju RPH`, 'h'], [n(h.layak), 'Lolos pemeriksaan', `${persen(h.layak, h.diterima)} · ${n(h.ditolak)} ditolak`], [n(h.sembelih_hari_ini), 'Disembelih hari ini', `${n(t.disembelih)} sejak awal`], [n(t.ditahan), 'Bukti ditahan', t.ditahan ? 'Perlu dilengkapi' : `${n(t.menunggu)} menunggu pengesahan`, '', t.ditahan], [h.rata_karkas === null ? 'Belum' : kg(h.rata_karkas), 'Rata-rata karkas hari ini', 'standar 8 kg']],
      panel: {
        'Lini produksi hari ini': ['flow', alur([['Ternak diterima', h.diterima], ['Ante-mortem', h.layak], ['Disembelih', h.disembelih], ['Bukti sah', h.sah], ['Karkas ditimbang', h.karkas]]), 'Ternak yang diterima hari ini'],
        'Penyembelihan per jam': ['cols', { v: deret.map((j) => jam.find((x) => x.jam === j)?.n ?? 0), x: deret.map((j) => String(j).padStart(2, '0')) }, 'Hari ini'],
        'Catatan penyembelihan terbaru': d.p.terbaru.length ? ['table', { cols: ['Eartag', 'No. DAM', 'LAZ', 'Juleha', 'Waktu', 'Foto', 'GPS', 'Karkas', 'Bukti'], rows: d.p.terbaru.map(barisBukti) }] : ['html', { h: '<p class="kosong">Belum ada penyembelihan yang dicatat.</p>' }],
        'Pemeriksaan ternak': t.diterima ? ['donut', { center: n(t.diterima), cl: 'ekor', off: 3, parts: [['Layak sembelih', t.layak], [`Bobot < ${d.p.bobot_min} kg`, t.ditolak_bobot], ['Ditolak, sebab lain', lain], ['Menunggu diperiksa', menunggu]] }, 'Sejak awal'] : ['html', { h: '<p class="kosong">Belum ada ternak yang diterima.</p>' }],
      },
    };
  },
};

/* ---------- halaman ---------- */
let modeContoh = false, cariAwal = '';
// Modul yang sudah punya halaman kerja; sisanya diberi tanda menyusul.
const TAUTAN = { 'Pendaftaran DAM': 'daftar', Pembayaran: 'daftar', 'Pernyataan elektronik': 'daftar', 'Lacak hadyu': 'daftar', 'Bukti penyembelihan': 'daftar', 'Data jemaah & kuota': 'jemaah', 'Data jemaah': 'jemaah', 'Pendaftaran & VA': 'jemaah', 'Pengawasan dana': 'dana', 'Penerimaan dana': 'dana', 'Penyaluran ke LAZ': 'dana', 'Dana & keuangan': 'dana', Rekonsiliasi: 'rekon', 'Jejak audit': 'audit', 'Temuan & tindak lanjut': 'sla',
  'Pemantauan pelaksanaan': 'sembelih', 'Bukti per jemaah': 'sembelih', 'Pesanan LAZ': 'alokasi', 'Pesanan pelaksanaan': 'alokasi', 'Pengadaan ternak': 'hewan', 'Kesehatan hewan & SKSH': 'hewan', 'Produksi RPH': 'sembelih', 'Traceability batch': 'alokasi',
  'Penerimaan ternak': 'hewan', 'Pemeriksaan & SKSH': 'hewan', Penyembelihan: 'sembelih', 'Karkas & potong 4 bagian': 'hewan',
  'Jadwal distribusi': 'kirim', 'Serah terima (POD)': 'kirim', Distribusi: 'kirim', 'Mustahik & distribusi': 'mustahik', 'Packing & vakum': 'paket', 'Sertifikat DAM': 'daftar' };
const modul = (R0) => {
  // Tiga keadaan yang dibedakan: bisa dibuka, ditangani peran lain, dan belum dibangun.
  const butir = R0.modsD.map(([nama, ket]) => ({ nama, ket, h: TAUTAN[nama] })), kartu = ({ nama, ket, h }) => { const ada = h && terbuka(h), t = ada ? 'a' : 'div'; return `<${t} class="md" ${ada ? `href="#${h}"` : ''}><b>${esc(nama)}${ada ? '' : `<span class="cip">${h ? 'Peran lain' : 'Menyusul'}</span>`}</b><p>${esc(ket)}</p></${t}>`; };
  return `<aside class="modul"><h2>Modul &amp; fitur</h2>${butir.map(kartu).join('')}</aside>`;
};
const panel = (span, judul, jenis, isiP, ket, contoh) => `<section class="w s${span}"><h2>${esc(judul)}${contoh ? '<em class="cip wa">Data contoh</em>' : ket ? `<span>${esc(ket)}</span>` : ''}</h2><div class="wi">${W[jenis](isiP)}</div></section>`;

function halDasbor() {
  const ini = giliran, p = PIHAK[S.pengguna.jenis] ?? 'laz', C0 = R[p], dataDam = boleh('dam.lihat'), bisaNyata = dataDam || boleh('hewan.lihat') || boleh('distribusi.lihat');
  const contoh = () => modeContoh || !bisaNyata;
  let urut = 0;
  isi(`<div class="dsb"><div class="kepala"><div><h1 id="judul">${esc(C0.title)}</h1><p class="redup" id="ket"></p></div>
      <div class="alat2">${bisaNyata ? `${p === 'laz' ? pilihanLaz() : ''}${dataDam ? '<form id="cariDam" role="search"><input type="search" id="qd" maxlength="80" placeholder="Cari nomor DAM atau nama" aria-label="Cari nomor DAM atau nama"></form>' : ''}
        <fieldset class="peran" aria-label="Sumber data"><label><input type="radio" name="sumber" value="" ${modeContoh ? '' : 'checked'}>Data nyata</label><label><input type="radio" name="sumber" value="1" ${modeContoh ? 'checked' : ''}>Data contoh</label></fieldset>` : ''}<span class="pill a" id="pil"></span></div></div>
    <p class="catatan" id="tanda" hidden></p><p class="salah" id="galat" role="alert"></p>
    <div class="tata"><div id="badan">${memuat}</div>${modul(C0)}</div></div>`);
  function gambar(d) {
    const N = d && NYATA[p](d);
    $('#judul').textContent = N ? N.judul : C0.title;
    $('#ket').innerHTML = N ? N.ket : esc(C0.desc);
    $('#pil').textContent = N ? N.pil ?? `Masa bayar s.d. ${tglPanjang(S.musim.bayar_sampai)}` : C0.pill;
    $('#tanda').hidden = Boolean(N);
    $('#tanda').textContent = bisaNyata ? 'Semua angka, nama, dan lokasi di layar ini adalah data contoh dari presentasi.' : 'Semua angka, nama, dan lokasi di layar ini adalah data contoh dari presentasi. Pencatatan sungguhan untuk pihak ini belum dibuka.';
    $('#badan').innerHTML = `${ringkas(N ? N.kpi : C0.kpi)}
      <div class="gr">${C0.w.map(([span, judul, jenis, isiP, ket]) => { const x = N?.panel[judul]; return x ? panel(span, x[3] ?? judul, x[0], x[1], x[2]) : panel(span, judul, jenis, isiP, ket, Boolean(N)); }).join('')}</div>`;
    pakaiGaya($('#badan'));
    $('#badan').querySelectorAll('[data-ekor]').forEach((b) => { b.onclick = () => rincianHewan(b.dataset.ekor, muat); });
    $('#badan').querySelectorAll('[data-batch]').forEach((b) => { b.onclick = () => isiBatch(b.dataset.batch, muat); });
    $('#badan').querySelectorAll('[data-dam]').forEach((b) => { b.onclick = () => rincian(b.dataset.dam, muat); });
  }
  async function muat() {
    const u = ++urut;
    if (contoh()) return gambar(null);
    try {
      const laz = p === 'laz' ? lembaga ?? '' : '', ambil = (h, j) => (boleh(h) ? api(j) : null);
      const [r, dam, t, rekon, sla, v, pl, b, ds] = await Promise.all([dataDam ? api('/ringkasan?laz=' + laz) : null, p === 'laz' ? api('/dam?laz=' + laz) : null, p === 'bank' ? api('/transfer') : null,
        p === 'kementerian' ? ambil('rekon.lihat', '/rekonsiliasi') : null, p === 'kementerian' ? ambil('sla.lihat', '/sla') : null, p === 'kementerian' ? ambil('audit.lihat', '/audit/verifikasi') : null,
        ['kementerian', 'operator', 'rph'].includes(p) ? ambil('hewan.lihat', '/pelaksanaan') : null, p === 'operator' ? api('/batch') : null, ['kementerian', 'logistik'].includes(p) ? ambil('distribusi.lihat', '/distribusi') : null]);
      if (ini !== giliran || u !== urut || contoh()) return;
      $('#galat').textContent = ''; gambar({ r, dam, t, rekon, sla, v, p: pl, b, ds });
    } catch (e) { if (ini === giliran && u === urut) tampilGagal($('#badan'), e, muat); }
  }
  if ($('#saring')) $('#saring').onchange = (e) => { lembaga = Number(e.target.value) || null; muat(); };
  document.querySelectorAll('[name=sumber]').forEach((x) => { x.onchange = () => { modeContoh = Boolean(x.value); muat(); }; });
  if ($('#cariDam')) $('#cariDam').onsubmit = (e) => { e.preventDefault(); cariAwal = $('#qd').value.trim(); location.hash = 'jemaah'; };
  muat();
  // Rantai audit panjang, jadi dasbor pengawas disegarkan lebih jarang. Tidak menyegarkan saat fokus ada di panel.
  if (bisaNyata) pewaktu = setInterval(() => { if (!document.hidden && !contoh() && !$('#dialog').open && !$('#badan').contains(document.activeElement)) muat(); }, p === 'kementerian' ? 60000 : 15000);
}
function halContohJemaah() {
  isi(`<div class="dsb"><div class="kepala"><div><h1>${esc(R.jemaah.title)}</h1><p class="redup">Gambaran layar jemaah setelah semua tahap berjalan.</p></div></div>
    <p class="catatan">Nama, nomor, bukti, dan kode QR di halaman ini adalah contoh dari presentasi.</p><div class="tata"><div id="badan">${phones()}</div>${modul(R.jemaah)}</div></div>`);
  pakaiGaya($('#badan'));
}
