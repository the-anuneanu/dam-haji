'use strict';
// Dasbor tiap pihak dengan susunan seperti di presentasi.
// Mode nyata: panel yang datanya sudah tercatat memakai database; panel tahap berikutnya memakai contoh dan diberi label.
// Mode contoh: seluruh layar memakai data mockup. Kedua mode tidak pernah dicampur di dalam satu panel.
const PIHAK = { LAZ: 'laz', BANK: 'bank', KEMENTERIAN: 'kementerian', AUDITOR: 'kementerian', OPERATOR: 'operator', RPH: 'rph', LOGISTIK: 'logistik' };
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
  for (const s of d.rekon?.selisih ?? []) if (!s.setuju_laz_pada || !s.setuju_bank_pada) t.push(['er', `Selisih ${rp(Math.abs(s.nominal))} pada ${esc(s.nomor)}`, `${esc(s.laz)} · ${s.penjelasan ? 'menunggu persetujuan' : 'belum dijelaskan'}`]);
  const r = d.rekon?.riwayat?.[0];
  if (r?.janggal.length) t.push(['wa', `${n(r.janggal.length)} temuan pada pencocokan terakhir`, waktu(r.pada)]);
  for (const x of d.sla?.target ?? []) if (x.mendekati) t.push(['wa', `${n(x.mendekati)} pekerjaan mendekati batas: ${esc(x.nama)}`, 'Sudah memakai 75% waktu SLA']);
  return t;
}
const NYATA = {
  kementerian: (d) => {
    const r = d.r, t = temuan(d), kel = r.audit_kelompok ?? [], maks = Math.max(...kel.map((k) => k.n), 1);
    return {
      judul: 'Pengawasan nasional DAM/hadyu tanah air', ket: `Seluruh LAZ dan bank penerima dalam satu layar · ${S.musim.tahun_h} H / ${S.musim.tahun_m} M`,
      kpi: [[n(r.terdaftar), 'Jemaah memilih DAM di Indonesia', `${persen(r.lunas, r.terdaftar)} sudah lunas`, 'h'], [rpS(r.nilai_lunas), `Dana terkumpul (${n(r.lunas)} lunas)`, `Selisih penerimaan ${rpS(r.dana?.selisih ?? 0)}`], ['0', 'Hewan disembelih', 'Pencatatan belum dibuka'], ['0', 'Paket daging tersalur', 'Pencatatan belum dibuka'], [n(t.length), 'Temuan terbuka', t.length ? 'Perlu ditindaklanjuti' : 'Tidak ada temuan', '', t.length]],
      panel: {
        'Tahapan pelaksanaan nasional': ['flow', alur([['Terdaftar', r.terdaftar], ['Lunas', r.lunas], ['Dana ke LAZ', r.diteruskan], ['Ternak diadakan', 0], ['Cek kesehatan & SKSH', 0], ['Disembelih', 0], ['Packing & beku', 0], ['Tersalur (paket)', 0]]), 'Dari data SiDAM'],
        'Progres per LAZ': ['bars', { lw: 130, legend: ['Lunas', 'Dana ke LAZ'], rows: r.per_laz.map((l) => [esc(pendek(l.nama)), [l.lunas - l.diteruskan, l.diteruskan], Math.max(l.n, 1), n(l.n)]) }, 'Jemaah terdaftar'],
        'Temuan otomatis': t.length ? ['alerts', { items: t }] : ['html', { h: '<p class="kosong">Belum ada temuan. SLA terlambat dan selisih dana muncul di sini.</p>' }],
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
      kpi: [[n(r.terdaftar), 'Jemaah memilih LAZ ini', `${n(r.hari_ini)} mendaftar hari ini`, 'h'], a ? [rpS(a.diterima), 'Dana diterima dari bank', `${rpS(a.diteruskan)} sudah ditransfer`] : [rpS(r.nilai_diteruskan), 'Dana diteruskan bank', `${rpS(r.nilai_lunas)} sudah dibayar jemaah`], [n(r.lunas), 'Jemaah sudah lunas', persen(r.lunas, r.terdaftar)], ['0', 'Ekor disembelih', 'Pencatatan belum dibuka'], ['0', 'Paket tersalur', 'Pencatatan belum dibuka']],
      panel: {
        'Status pesanan hadyu': ['flow', alur([['Terdaftar', r.terdaftar], ['Lunas', r.lunas], ['Dana diteruskan', r.diteruskan], ['Disembelih', 0], ['Paket tersalur', 0]])],
        'Distribusi per wilayah': r.per_kab.length ? ['bars', { lw: 150, rows: r.per_kab.map((k) => [esc(daerah(k.nama)), k.n, Math.max(...r.per_kab.map((x) => x.n))]) }, '', 'Asal jemaah'] : ['html', { h: '<p class="kosong">Belum ada pendaftar.</p>' }, '', 'Asal jemaah'],
        'Bukti pelaksanaan per jemaah': d.dam.baris.length ? ['table', { cols: ['No. DAM', 'Jemaah', 'Kab/kota', 'Dana', 'Eartag', 'Foto/video', 'Sertifikat'], rows: d.dam.baris.slice(0, 8).map((b) => [`<button type="button" class="tautan angka" data-dam="${esc(b.nomor)}">${esc(b.nomor)}</button>`, esc(b.nama), esc(daerah(b.kab_kota)), `${{ MENUNGGU_PEMBAYARAN: 'wa', DIBATALKAN: 'er', LUNAS: 'in' }[b.status] ?? 'ok'}:${STATUS[b.status]}`, belum, belum, belum]) }] : ['html', { h: '<p class="kosong">Belum ada jemaah yang memilih lembaga ini. Pendaftar baru akan muncul di sini.</p>' }],
      },
    };
  },
};

/* ---------- halaman ---------- */
let modeContoh = false, cariAwal = '';
// Modul yang sudah punya halaman kerja; sisanya diberi tanda menyusul.
const TAUTAN = { 'Pendaftaran DAM': 'daftar', Pembayaran: 'daftar', 'Data jemaah & kuota': 'jemaah', 'Data jemaah': 'jemaah', 'Pendaftaran & VA': 'jemaah', 'Pengawasan dana': 'dana', 'Penerimaan dana': 'dana', 'Penyaluran ke LAZ': 'dana', 'Dana & keuangan': 'dana', Rekonsiliasi: 'rekon', 'Jejak audit': 'audit', 'Temuan & tindak lanjut': 'sla' };
const modul = (R0) => `<aside class="modul"><h2>Modul &amp; fitur</h2>${R0.modsD.map(([nama, ket], i) => { const h = TAUTAN[nama], ada = h && terbuka(h); return `<div class="md"><b><i>${i + 1}</i>${ada ? `<a href="#${h}">${esc(nama)}</a>` : `${esc(nama)}${h ? '' : '<span class="cip nt">Menyusul</span>'}`}</b><p>${esc(ket)}</p></div>`; }).join('')}</aside>`;
const panel = (span, judul, jenis, isiP, ket, contoh) => `<section class="w s${span}"><h3>${esc(judul)}${contoh ? '<em class="cip wa">Data contoh</em>' : ket ? `<span>${esc(ket)}</span>` : ''}</h3><div class="wi">${W[jenis](isiP)}</div></section>`;

function halDasbor() {
  const ini = giliran, p = PIHAK[S.pengguna.jenis] ?? 'laz', C0 = R[p], bisaNyata = boleh('dam.lihat');
  const contoh = () => modeContoh || !bisaNyata;
  let urut = 0;
  isi(`<div class="dsb"><div class="kepala"><div><h1 id="judul">${esc(C0.title)}</h1><p class="redup" id="ket"></p></div>
      <div class="alat2">${bisaNyata ? `${p === 'laz' ? pilihanLaz() : ''}<form id="cariDam" role="search"><input type="search" id="qd" maxlength="80" placeholder="Cari nomor DAM atau nama" aria-label="Cari nomor DAM atau nama"></form>
        <fieldset class="peran" aria-label="Sumber data"><label><input type="radio" name="sumber" value="" ${modeContoh ? '' : 'checked'}>Data nyata</label><label><input type="radio" name="sumber" value="1" ${modeContoh ? 'checked' : ''}>Data contoh</label></fieldset>` : ''}<span class="pill a" id="pil"></span></div></div>
    <p class="catatan" id="tanda" hidden></p><p class="salah" id="galat" role="alert"></p>
    <div class="tata"><div id="badan"><p class="redup">Memuat…</p></div>${modul(C0)}</div></div>`);
  function gambar(d) {
    const N = d && NYATA[p](d);
    $('#judul').textContent = N ? N.judul : C0.title;
    $('#ket').innerHTML = N ? N.ket : esc(C0.desc);
    $('#pil').textContent = N ? N.pil ?? `Masa bayar s.d. ${tglPanjang(S.musim.bayar_sampai)}` : C0.pill;
    $('#tanda').hidden = Boolean(N);
    $('#tanda').textContent = bisaNyata ? 'Semua angka, nama, dan lokasi di layar ini adalah data contoh dari presentasi.' : 'Semua angka, nama, dan lokasi di layar ini adalah data contoh dari presentasi. Pencatatan sungguhan untuk pihak ini belum dibuka.';
    $('#badan').innerHTML = `<div class="kp">${(N ? N.kpi : C0.kpi).map((k) => `<div class="k ${k[3] || ''}"><b class="${k[4] ? 'merah' : ''}">${k[0]}</b><span>${k[1]}</span><small class="${k[4] ? 'wr' : ''}">${k[2]}</small></div>`).join('')}</div>
      <div class="gr">${C0.w.map(([span, judul, jenis, isiP, ket]) => { const x = N?.panel[judul]; return x ? panel(span, x[3] ?? judul, x[0], x[1], x[2]) : panel(span, judul, jenis, isiP, ket, Boolean(N)); }).join('')}</div>`;
    pakaiGaya($('#badan'));
    $('#badan').querySelectorAll('[data-dam]').forEach((b) => { b.onclick = () => rincian(b.dataset.dam, muat); });
  }
  async function muat() {
    const u = ++urut;
    if (contoh()) return gambar(null);
    try {
      const laz = p === 'laz' ? lembaga ?? '' : '', ambil = (h, j) => (boleh(h) ? api(j) : null);
      const [r, dam, t, rekon, sla, v] = await Promise.all([api('/ringkasan?laz=' + laz), p === 'laz' ? api('/dam?laz=' + laz) : null, p === 'bank' ? api('/transfer') : null,
        p === 'kementerian' ? ambil('rekon.lihat', '/rekonsiliasi') : null, p === 'kementerian' ? ambil('sla.lihat', '/sla') : null, p === 'kementerian' ? ambil('audit.lihat', '/audit/verifikasi') : null]);
      if (ini !== giliran || u !== urut || contoh()) return;
      $('#galat').textContent = ''; gambar({ r, dam, t, rekon, sla, v });
    } catch (e) { if (ini === giliran && u === urut) $('#galat').textContent = e.message; }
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
