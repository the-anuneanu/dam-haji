'use strict';
// Dasbor Operasional tiap pihak.
// Data nyata: angka per bidang, tahapan, dan panel dari database, semuanya bisa dibuka ke daftar asalnya.
// Data contoh: seluruh layar dari presentasi, di dalam bingkai tersendiri. Kedua sumber tidak pernah dicampur di satu layar.
const PIHAK = { DOKTER_HEWAN: 'rph', LAZ: 'laz', BANK: 'bank', KEMENTERIAN: 'kementerian', AUDITOR: 'kementerian', OPERATOR: 'operator', RPH: 'rph', LOGISTIK: 'logistik' };
const rpS = (v) => { const [b, s] = Math.abs(v) >= 1e12 ? [1e12, ' T'] : Math.abs(v) >= 1e9 ? [1e9, ' M'] : Math.abs(v) >= 1e6 ? [1e6, ' jt'] : [1, '']; return (v < 0 ? '−' : '') + 'Rp' + (Math.abs(v) / b).toLocaleString('id-ID', { maximumFractionDigits: 2 }) + s; };
const belum = 'nt:Belum';
const pendek = (nama) => nama.match(/\((.+)\)/)?.[1] ?? nama.replace(/^(LAZNAS|LAZ) /, '');
// Tautan ke halaman kerja, hanya bila peran ini boleh membukanya.
const ke = (hal, q = '') => (terbuka(hal) ? `#${hal}${q && '?' + q}` : '');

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
const barisBukti = (h) => [eartagBtn(h.eartag), `<span class="angka">${esc(h.dam)}</span>`, esc(pendek(h.laz)), esc(h.juleha), waktu(h.waktu).replace(/ \d{4}/, ''), h.kurang.includes('FOTO') ? 'er:Tidak ada' : 'ok:Ada', h.kurang.includes('GPS') ? 'er:Tidak ada' : 'ok:Ada', kg(h.karkas_kg), cipBukti(h.bukti, h.kurang)];

// Satu bidang: [judul, ikon, baris]. Baris: { nama, nilai, satuan, ket, href, awas, penuh }. penuh: angka lengkap saat nilainya disingkat.
const uang = (nama, v, ket, href, awas) => ({ nama, nilai: rpS(v), penuh: (v < 0 ? '−' : '') + rp(Math.abs(v)), ket, href, awas });
const bidang = (daftar) => `<div class="bidang">${daftar.map(([judul, gambar, baris]) => `<section class="panel"><h2>${ikon(gambar)}${judul}</h2>${baris.map((x) => { const t = x.href ? 'a' : 'div'; return `<${t} class="ang ${x.awas ? 'awas' : ''}" ${x.href ? `href="${x.href}"` : ''} ${x.penuh && x.penuh !== x.nilai ? `data-tip="${x.penuh}"` : ''}><span>${x.nama}</span>${x.href ? ikon('kanan', 'mini') : ''}<b>${x.nilai}${x.satuan ? `<i>${x.satuan}</i>` : ''}</b><small>${x.ket ?? ''}</small></${t}>`; }).join('')}</section>`).join('')}</div>`;
// Tahapan berurutan: [nama, jumlah, tautan]. Persennya terhadap langkah pertama, yang tertunda dihitung dari langkah sebelumnya.
const tahapanAlir = ({ judul, ket, langkah, satuan }) => { const awal = langkah[0][1]; return `<section class="panel"><div class="alat"><h2>${judul}</h2><p class="kecil redup">${ket}</p></div><ol class="alir" data-gaya="--n:${langkah.length}">${langkah.map(([nama, v, href], i) => {
  const t = href ? 'a' : 'div', tunda = i ? Math.max(0, langkah[i - 1][1] - v) : 0, selesai = awal && v >= awal;
  return `<li><${t} ${href ? `href="${href}"` : ''}><span class="nama">${nama}</span><span class="nilai"><b>${n(v)}</b><small>${persen(v, awal)}</small></span><span class="jalur" data-gaya="--p:${awal ? Math.min(100, v / awal * 100) : 0}%"></span><small>${i ? (tunda ? `${n(tunda)} ${satuan} tertunda` : awal ? 'Tidak ada yang tertunda' : 'Belum ada data') : 'Jumlah seluruhnya'}</small>${selesai ? label('ok', 'Lengkap') : v ? label('in', 'Berjalan') : label('nt', 'Belum mulai')}</${t}></li>`; }).join('')}</ol></section>`; };
const langkahDamR = (r, daftar) => daftar.map(([kode, nama, k]) => [nama, r[k], ke('jemaah', `status=t:${kode}`)]);

const kosongP = (t) => ['html', { h: kosong(t) }];
const panelSla = (sla) => { const d = sla.target.filter((t) => t.berjalan || t.terlambat).slice(0, 6); return [3, 'Ketepatan waktu (SLA)', ...(d.length ? ['table', { cols: ['Pekerjaan', 'Berjalan', 'Mendekati batas', 'Terlambat'], rows: d.map((t) => [esc(t.nama), t.berjalan, t.mendekati, t.terlambat]) }] : kosongP('Tidak ada pekerjaan yang sedang dihitung.')), 'Pekerjaan berjalan', [ke('sla'), 'Buka SLA']]; };
const panelSurat = (surat) => [3, 'Jadwal penyaluran', ...(surat.length ? ['table', { cols: ['Surat jalan', 'Tujuan', 'Paket', 'Status'], rows: surat.slice(0, 6).map((s) => [`<span class="angka">${esc(s.nomor)}</span>`, `${esc(s.titik)}<small>${esc(s.kab_kota)}</small>`, `${n(s.diterima)} dari ${n(s.jumlah)}`, s.status === 'DIKIRIM' ? 'in:' + SURAT.DIKIRIM : 'wa:' + SURAT.DISIAPKAN]) }] : kosongP('Tidak ada surat jalan yang aktif.')), 'Surat jalan aktif', [ke('kirim'), 'Buka Penyaluran Mustahik']];
const panelTemuan = (t) => [3, 'Temuan otomatis', ...(t.length ? ['alerts', { items: t.slice(0, 8) }] : kosongP('Belum ada temuan. SLA terlambat, selisih dana, dan bukti yang ditahan muncul di sini.')), t.length > 8 ? `8 dari ${n(t.length)} temuan` : ''];

// Dasbor pemilik data jemaah: LAZ, amil, Kementerian, dan auditor.
function dasborDam(d, nasional) {
  const r = d.r, a = r.dana, t = temuan(d), laz = r.per_laz.filter((l) => l.n), sisa = r.nilai_lunas - r.nilai_diteruskan, belumSalur = r.paket - r.paket_diterima, kel = r.audit_kelompok ?? [];
  const selisihTerbuka = d.rekon?.selisih.some((s) => !s.setuju_laz_pada || !s.setuju_bank_pada);
  return {
    bidang: [
      ['Jemaah', 'jemaah', [{ nama: 'Total jemaah', nilai: n(r.terdaftar), satuan: 'jemaah', ket: `${n(r.hari_ini)} mendaftar hari ini`, href: ke('jemaah', 'status=t:TERDAFTAR') }, { nama: 'Belum lunas', nilai: n(r.menunggu), satuan: 'jemaah', ket: `${rpS(r.nilai - r.nilai_lunas)} belum dibayar`, href: ke('jemaah', 'status=MENUNGGU_PEMBAYARAN') }, { nama: 'Sudah lunas', nilai: n(r.lunas), satuan: 'jemaah', ket: `${persen(r.lunas, r.terdaftar)} dari pendaftar`, href: ke('jemaah', 'status=t:LUNAS') }]],
      ['Keuangan', 'dana', [uang('Dana diterima', r.nilai_lunas, `Dibayar ${n(r.lunas)} jemaah ke bank`, ke('dana')), uang('Diteruskan ke LAZ', r.nilai_diteruskan, `${persen(r.nilai_diteruskan, r.nilai_lunas)} dari dana diterima`, ke('dana')), a ? uang('Selisih penerimaan', a.selisih, selisihTerbuka ? 'Belum disepakati LAZ dan bank' : a.selisih ? 'Dibanding catatan transfer bank' : 'Tidak ada selisih', ke('rekon'), selisihTerbuka) : uang('Belum diteruskan', sisa, `${n(r.lunas - r.diteruskan)} jemaah`, '')]],
      ['Pelaksanaan', 'sembelih', [{ nama: 'Hewan dialokasikan', nilai: n(r.dialokasikan), satuan: 'ekor', ket: `${n(Math.max(0, r.diteruskan - r.dialokasikan))} jemaah menunggu hewan`, href: ke('jemaah', 'status=t:DIALOKASIKAN') }, { nama: 'Hewan disembelih', nilai: n(r.disembelih), satuan: 'ekor', ket: `${persen(r.disembelih, r.dialokasikan)} dari yang dialokasikan`, href: ke('jemaah', 'status=t:DISEMBELIH') }, { nama: 'Bukti tervalidasi', nilai: n(r.bukti_sah), satuan: 'bukti', ket: `${n(Math.max(0, r.disembelih - r.bukti_sah))} belum disahkan`, href: ke('jemaah', 'status=t:BUKTI_SAH') }]],
      ['Distribusi', 'paket', [{ nama: 'Paket disiapkan', nilai: n(r.paket), satuan: 'paket', ket: '4 paket dari setiap ekor', href: ke('paket') }, { nama: 'Paket tersalurkan', nilai: n(r.paket_diterima), satuan: 'paket', ket: `${persen(r.paket_diterima, r.paket)} dari yang disiapkan`, href: ke('paket', 'tab=DITERIMA') }, { nama: 'Belum tersalurkan', nilai: n(belumSalur), satuan: 'paket', ket: `${n(r.sertifikat)} sertifikat sudah terbit`, href: ke('paket') }]],
    ],
    tahap: { judul: 'Progres operasional', ket: 'Buka satu tahap untuk melihat jemaah yang sudah mencapainya.', satuan: 'jemaah', langkah: langkahDamR(r, TAHAP) },
    panel: [
      [3, 'Asal jemaah', 'html', { h: grafikAsal(r) }, `${n(r.terdaftar)} jemaah`],
      ...(!lembaga && laz.length ? [[3, 'Progres per LAZ', 'bars', { lw: 130, legend: ['Baru lunas', 'Dana diteruskan', 'Disembelih'], rows: laz.map((l) => [esc(pendek(l.nama)), [l.lunas - l.diteruskan, Math.max(0, l.diteruskan - l.disembelih), l.disembelih], Math.max(l.n, 1), `${n(l.lunas)}/${n(l.n)}`, '', `${esc(l.nama)}: ${n(l.n)} terdaftar, ${n(l.lunas)} lunas, ${n(l.diteruskan)} dananya diteruskan, ${n(l.disembelih)} disembelih`]) }, 'Lunas dari terdaftar']] : []),
      ...(nasional || t.length ? [panelTemuan(t)] : []), ...(d.sla ? [panelSla(d.sla)] : []), ...(d.ds ? [panelSurat(d.ds.surat)] : []),
      ...(d.v ? [[3, 'Integritas jejak audit', 'html', { h: `<div class="besar ${d.v.utuh ? 'utuh' : 'putus'}">${d.v.utuh ? 'Rantai utuh' : 'Rantai putus'}</div><p class="kecil redup">${d.v.utuh ? `${n(d.v.jumlah)} catatan, baru diverifikasi` : `Periksa catatan nomor ${n(d.v.rusak_di ?? 0)}`}</p>${W.bars({ lw: 130, rows: kel.map((k) => [esc(k.nama), k.n, Math.max(...kel.map((x) => x.n), 1)]) })}` }, 'Catatan per pihak', [ke('audit'), 'Buka Jejak Audit']]] : []),
    ],
    bukti: true, catatan: 'Kemitraan dan MoU serta desain kemasan belum dicatat di SiDAM. Gambarannya ada di Data contoh.',
  };
}
const NYATA = {
  kementerian: (d) => dasborDam(d, true),
  laz: (d) => dasborDam(d, false),
  bank: (d) => {
    const r = d.r, a = r.dana, saldo = a.masuk - a.diteruskan, terbukaS = d.t.transfer.some((t) => t.selisih && !(t.setuju_laz_pada && t.setuju_bank_pada)), cocok = a.masuk === r.nilai_lunas && !terbukaS, maks = Math.max(a.masuk, 1), hari = r.harian.map((h) => tglPanjang(h.tanggal).replace(/ \d{4}$/, '').replace(/( \w{3})\w*/, '$1'));
    const akhir = (nama) => d.t.transfer.find((t) => t.laz === nama && t.status !== 'DITOLAK');
    return {
      bidang: [
        ['Jemaah', 'jemaah', [{ nama: 'Total jemaah', nilai: n(r.terdaftar), satuan: 'jemaah', ket: `${n(r.hari_ini)} mendaftar hari ini`, href: ke('jemaah', 'status=t:TERDAFTAR') }, { nama: 'Belum lunas', nilai: n(r.menunggu), satuan: 'jemaah', ket: `${rpS(r.nilai - r.nilai_lunas)} belum dibayar`, href: ke('jemaah', 'status=MENUNGGU_PEMBAYARAN') }, { nama: 'Sudah lunas', nilai: n(r.lunas), satuan: 'jemaah', ket: `${persen(r.lunas, r.terdaftar)} dari pendaftar`, href: ke('jemaah', 'status=t:LUNAS') }]],
        ['Keuangan', 'dana', [uang('Dana diterima', a.masuk, `${rpS(r.harian.at(-1).nominal)} masuk hari ini`, ke('dana')), uang('Diteruskan ke LAZ', a.diteruskan, `${persen(a.diteruskan, a.masuk)} dari dana diterima`, ke('dana')), uang('Belum diteruskan', saldo, `${n(r.lunas - r.diteruskan)} jemaah`, ke('dana'))]],
        ['Rekonsiliasi', 'rekon', [uang('Diterima LAZ', a.diterima, 'Menurut konfirmasi LAZ', ke('rekon')), uang('Selisih penerimaan', a.selisih, terbukaS ? 'Belum disepakati' : a.selisih ? 'Sudah dijelaskan dan disepakati' : 'Tidak ada selisih', ke('rekon'), terbukaS), { nama: 'Hasil pencocokan', nilai: cocok ? 'Cocok' : 'Ada selisih', ket: 'Catatan bank dibanding SiDAM', href: ke('rekon'), awas: !cocok }]],
      ],
      tahap: { judul: 'Perjalanan dana', ket: 'Buka satu tahap untuk melihat jemaah yang sudah mencapainya.', satuan: 'jemaah', langkah: langkahDamR(r, TAHAP.slice(0, 3)) },
      panel: [
        [3, 'Penerimaan harian', 'cols', { v: r.harian.map((h) => h.nominal / 1e6), x: hari.map((h, i) => (i % 3 === 1 ? h : '')), tip: r.harian.map((h, i) => `${hari[i]}: ${rp(h.nominal)}`) }, '14 hari terakhir, juta rupiah'],
        [3, 'Rekonsiliasi tiga arah', 'html', { h: `${W.bars({ lw: 100, rows: [['Bank', a.masuk, maks, rpS(a.masuk)], ['SiDAM', r.nilai_lunas, maks, rpS(r.nilai_lunas)], ['Laporan LAZ', a.diterima, maks, rpS(a.diterima)]] })}<p class="kecil">Masuk <b>${rpS(a.masuk)}</b> = diteruskan <b>${rpS(a.diteruskan)}</b> + belum diteruskan <b>${rpS(saldo)}</b></p>${label(cocok ? 'ok' : 'wa', !cocok ? 'Ada selisih' : a.selisih ? 'Cocok, selisih sudah disepakati' : 'Cocok, tanpa selisih')}` }, '', [ke('rekon'), 'Buka Rekonsiliasi']],
        [6, 'Penyaluran dana ke LAZ', 'table', { cols: ['LAZ', 'Jemaah lunas', 'Nominal', 'Diteruskan', 'Referensi', 'Status'], rows: r.per_laz.filter((l) => l.lunas).map((l) => { const t = akhir(l.nama); return [esc(pendek(l.nama)), l.lunas, rpS(l.nilai_lunas), rpS(l.nilai_diteruskan), esc(t?.referensi ?? 'Belum ada'), l.lunas > l.diteruskan ? (t?.status === 'DISIAPKAN' ? 'wa:Menunggu otorisasi' : 'in:Siap diteruskan') : 'ok:Diteruskan']; }) }, '', [ke('dana'), 'Buka Dana ke LAZ']],
      ],
    };
  },
  operator: (d) => {
    const t = d.p.total, x = temuan(d), menunggu = d.b.siap.reduce((a, s) => a + s.jumlah, 0);
    if (menunggu > t.stok) x.push(['wa', `Kurang ${n(menunggu - t.stok)} hewan ber-SKSH`, `${n(menunggu)} nomor DAM menunggu, ${n(t.stok)} hewan siap`]);
    return {
      bidang: [
        ['Hewan', 'hewan', [{ nama: 'Hewan terdata', nilai: n(t.terdaftar), satuan: 'ekor', ket: `${n(t.tidak_sehat)} ditolak dokter hewan`, href: ke('hewan') }, { nama: 'Menunggu SKSH', nilai: n(t.menunggu_sksh), satuan: 'ekor', ket: 'Diperiksa dokter hewan', href: ke('hewan', 'tab=TERDAFTAR') }, { nama: 'Siap dialokasikan', nilai: n(t.stok), satuan: 'ekor', ket: 'Sudah ber-SKSH', href: ke('hewan', 'tab=SEHAT') }]],
        ['Alokasi', 'alokasi', [{ nama: 'Nomor DAM menunggu', nilai: n(menunggu), satuan: 'DAM', ket: 'Dananya sudah disahkan LAZ', href: ke('alokasi') }, { nama: 'Batch menunggu keputusan', nilai: n(t.batch_menunggu), satuan: 'batch', ket: 'Diputuskan pimpinan operator', href: ke('alokasi') }, { nama: 'Hewan dialokasikan', nilai: n(t.dialokasikan), satuan: 'ekor', ket: `${n(t.dialokasikan - t.diterima)} belum tiba di RPH`, href: ke('hewan', 'tab=DIALOKASIKAN') }]],
        ['Pelaksanaan', 'sembelih', [{ nama: 'Hewan disembelih', nilai: n(t.disembelih), satuan: 'ekor', ket: `${n(d.p.hari_ini.sembelih_hari_ini)} ekor hari ini`, href: ke('hewan', 'tab=DISEMBELIH') }, { nama: 'Bukti tervalidasi', nilai: n(t.sah), satuan: 'bukti', ket: `${n(t.menunggu)} menunggu pengesahan`, href: ke('sembelih', 'tab=SAH') }, { nama: 'Bukti ditahan', nilai: n(t.ditahan), satuan: 'bukti', ket: t.ditahan ? 'Perlu dilengkapi RPH' : 'Tidak ada', href: ke('sembelih', 'tab=DITAHAN'), awas: t.ditahan }]],
      ],
      tahap: { judul: 'Progres operasional', ket: 'Dari hewan didata sampai buktinya sah.', satuan: 'ekor', langkah: [['Hewan terdata', t.terdaftar, ke('hewan')], ['SKSH terbit', t.sksh, ke('hewan', 'tab=SEHAT')], ['Dialokasikan', t.dialokasikan, ke('alokasi')], ['Diterima di RPH', t.diterima, ke('hewan', 'tab=DITERIMA')], ['Layak sembelih', t.layak, ke('hewan', 'tab=LAYAK')], ['Disembelih', t.disembelih, ke('hewan', 'tab=DISEMBELIH')], ['Bukti sah', t.sah, ke('sembelih', 'tab=SAH')]] },
      panel: [
        [3, 'Peringatan operasional', ...(x.length ? ['alerts', { items: x }] : kosongP('Tidak ada peringatan.'))],
        [3, 'Batch terbaru', ...(d.b.batch.length ? ['table', { cols: ['Batch', 'Disembelih', 'Status'], rows: d.b.batch.slice(0, 7).map((b) => [`<button type="button" class="tautan angka" data-batch="${esc(b.nomor)}">${esc(b.nomor)}</button>`, `${n(b.disembelih)} dari ${n(b.jumlah)}`, `${NADA[b.status]}:${b.status === 'DIAJUKAN' ? 'Menunggu' : BATCH[b.status]}`]) }] : kosongP('Belum ada batch.')), '', [ke('alokasi'), 'Buka Alokasi Hewan']],
        [6, 'Pelaksanaan per RPH', ...(d.p.per_rph.length ? ['table', { cols: ['RPH', 'Dialokasikan', 'Diterima', 'Disembelih', 'Hari ini', 'Bukti'], rows: d.p.per_rph.map((r) => [esc(r.nama), r.dialokasikan, r.diterima, r.disembelih, r.sembelih_hari_ini, r.ditahan ? `er:${n(r.ditahan)} ditahan` : r.disembelih ? `ok:${n(r.sah)} sah` : belum]) }] : kosongP('Belum ada alokasi yang disetujui.'))],
      ],
    };
  },
  rph: (d) => {
    const t = d.p.total, h = d.p.hari_ini, jamN = d.p.per_jam, dari = Math.min(5, ...jamN.map((j) => j.jam)), sampai = Math.max(13, ...jamN.map((j) => j.jam)), deret = Array.from({ length: sampai - dari + 1 }, (_, i) => dari + i), nJam = (j) => jamN.find((x) => x.jam === j)?.n ?? 0, menunggu = t.diterima - t.layak - t.ditolak, maks = Math.max(t.diterima, 1);
    return {
      bidang: [
        ['Penerimaan ternak', 'hewan', [{ nama: 'Diterima hari ini', nilai: n(h.diterima), satuan: 'ekor', ket: `${n(t.diterima)} sejak awal musim`, href: ke('hewan', 'tab=DITERIMA') }, { nama: 'Menuju RPH', nilai: n(t.dialokasikan - t.diterima), satuan: 'ekor', ket: 'Sudah dialokasikan', href: ke('hewan', 'tab=DIALOKASIKAN') }, { nama: 'Menunggu pemeriksaan', nilai: n(menunggu), satuan: 'ekor', ket: `${n(t.ditolak)} pernah ditolak`, href: ke('hewan', 'tab=DITERIMA') }]],
        ['Penyembelihan', 'sembelih', [{ nama: 'Disembelih hari ini', nilai: n(h.sembelih_hari_ini), satuan: 'ekor', ket: `${n(t.disembelih)} sejak awal musim`, href: ke('hewan', 'tab=DISEMBELIH') }, { nama: 'Siap disembelih', nilai: n(t.layak - t.disembelih), satuan: 'ekor', ket: 'Sudah dinyatakan layak', href: ke('sembelih', 'tab=LAYAK') }, { nama: 'Rata-rata karkas hari ini', nilai: h.rata_karkas === null ? 'Belum ada' : kg(h.rata_karkas), ket: 'Perkiraan dokumen teknis 8 kg' }]],
        ['Bukti', 'audit', [{ nama: 'Bukti tervalidasi', nilai: n(t.sah), satuan: 'bukti', ket: `${persen(t.sah, t.disembelih)} dari yang disembelih`, href: ke('sembelih', 'tab=SAH') }, { nama: 'Menunggu pengesahan', nilai: n(t.menunggu), satuan: 'bukti', ket: 'Diperiksa pengawas mutu', href: ke('sembelih', 'tab=MENUNGGU') }, { nama: 'Bukti ditahan', nilai: n(t.ditahan), satuan: 'bukti', ket: t.ditahan ? 'Perlu dilengkapi' : 'Tidak ada', href: ke('sembelih', 'tab=DITAHAN'), awas: t.ditahan }]],
      ],
      tahap: { judul: 'Lini produksi hari ini', ket: 'Mengikuti ternak yang diterima hari ini.', satuan: 'ekor', langkah: [['Ternak diterima', h.diterima, ke('hewan', 'tab=DITERIMA')], ['Layak sembelih', h.layak, ke('hewan', 'tab=LAYAK')], ['Disembelih', h.disembelih, ke('hewan', 'tab=DISEMBELIH')], ['Bukti sah', h.sah, ke('sembelih', 'tab=SAH')], ['Karkas ditimbang', h.karkas, ke('hewan', 'tab=DISEMBELIH')]] },
      panel: [
        [3, 'Penyembelihan per jam', 'cols', { v: deret.map(nJam), x: deret.map((j) => String(j).padStart(2, '0')), tip: deret.map((j) => `Pukul ${String(j).padStart(2, '0')}: ${n(nJam(j))} ekor`) }, 'Hari ini'],
        [3, 'Hasil pemeriksaan ternak', ...(t.diterima ? ['bars', { lw: 150, rows: [['Layak sembelih', t.layak, maks, '', 'var(--ok-titik)'], [`Bobot di bawah ${d.p.bobot_min} kg`, t.ditolak_bobot, maks, '', 'var(--er-titik)'], ['Ditolak, sebab lain', t.ditolak - t.ditolak_bobot, maks, '', 'var(--er-titik)'], ['Menunggu diperiksa', menunggu, maks, '', 'var(--nt-titik)']].map((x) => [x[0], x[1], x[2], `${n(x[1])} <small>${persen(x[1], t.diterima)}</small>`, x[4]]) }] : kosongP('Belum ada ternak yang diterima.')), 'Sejak awal musim'],
        [6, 'Catatan penyembelihan terbaru', ...(d.p.terbaru.length ? ['table', { cols: ['Eartag', 'No. DAM', 'LAZ', 'Juleha', 'Waktu', 'Foto', 'GPS', 'Karkas', 'Bukti'], rows: d.p.terbaru.map(barisBukti) }] : kosongP('Belum ada penyembelihan yang dicatat.')), '', [ke('sembelih'), 'Buka Penyembelihan']],
      ],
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
  const butir = R0.modsD.map(([nama, ket]) => ({ nama, ket, h: TAUTAN[nama] })), kartu = ({ nama, ket, h }) => { const ada = h && terbuka(h), t = ada ? 'a' : 'div'; return `<${t} class="md" ${ada ? `href="#${h}"` : ''}><b>${esc(nama)}${ada ? '' : label('nt', h ? 'Peran lain' : 'Menyusul')}</b><p>${esc(ket)}</p></${t}>`; };
  return `<aside class="modul"><h2>Modul dan fitur</h2>${butir.map(kartu).join('')}</aside>`;
};
// Panel: judul, isi grafik atau tabel, keterangan singkat, dan tautan ke halaman rincinya bila boleh dibuka.
const panel = ([span, judul, jenis, isiP, ket, lanjut]) => `<section class="w s${span}"><h2>${esc(judul)}${ket ? `<span>${esc(ket)}</span>` : ''}</h2><div class="wi">${W[jenis](isiP)}</div>${lanjut?.[0] ? `<a class="lanjut" href="${lanjut[0]}">${lanjut[1]}</a>` : ''}</section>`;
const sisaHari = (v) => { const h = Math.round((Date.parse(v) - Date.parse(new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10))) / 86400e3); return h > 0 ? `${n(h)} hari lagi` : h === 0 ? 'hari ini' : 'sudah lewat'; };

function halDasbor() {
  const ini = giliran, p = PIHAK[S.pengguna.jenis] ?? 'laz', C0 = R[p], dataDam = boleh('dam.lihat'), bisaNyata = dataDam || boleh('hewan.lihat') || boleh('distribusi.lihat'), punyaTugas = sumberTugas().length > 0;
  const contoh = () => modeContoh || !bisaNyata;
  let urut = 0, muatBukti = null;
  isi(`<div class="dsb">${kepala({ judul: 'Dasbor Operasional', ket: 'Ringkasan pengelolaan dana amanah, jemaah, pelaksanaan hadyu, dan distribusi manfaat.', aksi: bisaNyata ? `<div class="alat2">${p === 'laz' || p === 'kementerian' ? pilihanLaz() : ''}
        <fieldset class="peran" aria-label="Sumber data"><label><input type="radio" name="sumber" value="" ${modeContoh ? '' : 'checked'}>Data nyata</label><label><input type="radio" name="sumber" value="1" ${modeContoh ? 'checked' : ''}>Data contoh</label></fieldset></div>` : '' })}
    <div class="konteks" id="konteks"><dl><div><dt>Lembaga</dt><dd id="lembagaIni"></dd></div><div><dt>Periode data</dt><dd>Musim haji ${S.musim.tahun_h} H / ${S.musim.tahun_m} M</dd></div><div><dt>Batas pembayaran</dt><dd>${tglPanjang(S.musim.bayar_sampai)}, ${sisaHari(S.musim.bayar_sampai)}</dd></div></dl>
      <div class="alat2">${S.bayar_simulasi ? label('wa', 'Pembayaran simulasi') : ''}<span class="redup angka">Diperbarui <span id="diperbarui">…</span></span><button type="button" class="kedua" id="segar">${ikon('segar', 'mini')}Perbarui</button></div></div>
    <p class="salah" id="galat" role="alert"></p>${terbuka('unggah') ? panelUnggah() : ''}<div id="tugas"></div><div id="badan">${memuat}</div><div id="buktiDam"></div></div>`);
  $('#lembagaIni').textContent = p === 'laz' || p === 'kementerian' ? namaLembaga() : S.pengguna.lembaga_nama;
  function gambarContoh() {
    $('#konteks').hidden = true; $('#tugas').innerHTML = ''; $('#buktiDam').innerHTML = ''; muatBukti = null;
    $('#badan').innerHTML = `<div class="contohBingkai"><div class="kepalaContoh">${label('wa', 'Data contoh')}<h2>${esc(C0.title)}</h2><p id="tanda">Semua angka, nama, dan lokasi di dalam bingkai ini adalah data contoh dari presentasi.${bisaNyata ? '' : ' Pencatatan sungguhan untuk pihak ini belum dibuka.'}</p></div>
      ${ringkas(C0.kpi)}<div class="gr">${C0.w.map(panel).join('')}</div>${modul(C0)}</div>`;
    pakaiGaya($('#badan'));
  }
  function gambar(d, tugas) {
    const N = NYATA[p](d);
    $('#konteks').hidden = false;
    $('#diperbarui').textContent = `${new Date().toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', second: '2-digit' })} WIB`;
    $('#tugas').innerHTML = tugas ? panelTugas(tugas) : '';
    $('#badan').innerHTML = `${bidang(N.bidang)}${N.tahap ? tahapanAlir(N.tahap) : ''}<div class="gr">${N.panel.map(panel).join('')}</div>${N.catatan ? `<p class="kecil redup catatanDasbor">${N.catatan}</p>` : ''}`;
    pakaiGaya($('#badan'));
    tiap($('#badan'), 'ekor', (v) => rincianHewan(v, muat));
    tiap($('#badan'), 'batch', (v) => isiBatch(v, muat));
    if (N.bukti && !muatBukti) muatBukti = panelDam($('#buktiDam'), { judul: 'Bukti pelaksanaan per jemaah', bukti: true, usai: muat });
    if (muatBukti && !$('#tabel').contains(document.activeElement)) muatBukti();
  }
  async function muat() {
    const u = ++urut;
    if (contoh()) return gambarContoh();
    try {
      const dam = p === 'laz' || p === 'kementerian', laz = dam ? lembaga ?? '' : '', ambil = (h, j) => (boleh(h) ? api(j) : null), nasional = p === 'kementerian';
      const [r, t, rekon, sla, v, pl, b, ds, tugas] = await Promise.all([dataDam ? api('/ringkasan?laz=' + laz) : null, p === 'bank' ? api('/transfer') : null,
        dam ? ambil('rekon.lihat', '/rekonsiliasi') : null, dam ? ambil('sla.lihat', '/sla') : null, nasional ? ambil('audit.lihat', '/audit/verifikasi') : null,
        nasional || ['operator', 'rph'].includes(p) ? ambil('hewan.lihat', '/pelaksanaan') : null, p === 'operator' ? api('/batch') : null, dam || p === 'logistik' ? ambil('distribusi.lihat', '/distribusi') : null, punyaTugas ? muatTugas(true) : null]);
      if (ini !== giliran || u !== urut || contoh()) return;
      $('#galat').textContent = ''; gambar({ r, t, rekon, sla, v, p: pl, b, ds }, tugas);
    } catch (e) { if (ini === giliran && u === urut) tampilGagal($('#badan'), e, muat); }
  }
  if ($('#saring')) $('#saring').onchange = (e) => { lembaga = Number(e.target.value) || null; $('#lembagaIni').textContent = namaLembaga(); muatBukti?.(true); muat(); };
  document.querySelectorAll('[name=sumber]').forEach((x) => { x.onchange = () => { modeContoh = Boolean(x.value); $('#badan').innerHTML = memuat; muat(); }; });
  $('#segar').onclick = () => kerjakan($('#segar'), $('#galat'), muat);
  muat();
  // Rantai audit panjang, jadi dasbor pengawas disegarkan lebih jarang. Tidak menyegarkan saat fokus ada di panel.
  if (bisaNyata) pewaktu = setInterval(() => { if (!document.hidden && !contoh() && !$('#dialog').open && !$('#badan').contains(document.activeElement) && !$('#tugas').contains(document.activeElement)) muat(); }, p === 'kementerian' ? 60000 : 15000);
}
function halContohJemaah() {
  isi(`<div class="dsb">${kepala({ judul: 'Contoh Layar Jemaah', ket: 'Gambaran layar jemaah setelah semua tahap berjalan.' })}
    <div class="contohBingkai"><div class="kepalaContoh">${label('wa', 'Data contoh')}<h2>${esc(R.jemaah.title)}</h2><p>Nama, nomor, bukti, dan kode QR di halaman ini adalah contoh dari presentasi.</p></div><div id="badan">${phones()}</div>${modul(R.jemaah)}</div></div>`);
  pakaiGaya($('#badan'));
}
