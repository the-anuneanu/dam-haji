'use strict';
// Pekerjaan yang menunggu tindakan pengguna ini, dihitung dari data yang memang boleh ia lihat.
// Hasilnya tampil di dasbor sebagai "Perlu Anda kerjakan" dan sebagai angka di menu samping.
// Tiap sumber: [alamat API, hak yang salah satunya harus dimiliki, fungsi yang mengembalikan [halaman, jumlah, kalimat, saringan]].
const SUMBER_TUGAS = [
  ['/transfer', ['transfer.siapkan', 'transfer.putus', 'dana.terima', 'dana.sahkan'], (d) => {
    const st = (k) => d.per_status[k]?.n ?? 0;
    return [boleh('transfer.siapkan') && ['dana', d.siap.length, 'LAZ dengan dana lunas yang belum disiapkan transfernya'], boleh('transfer.putus') && ['dana', st('DISIAPKAN'), 'transfer menunggu persetujuan'],
      boleh('dana.terima') && ['dana', st('DITRANSFER'), 'transfer menunggu konfirmasi penerimaan'], boleh('dana.sahkan') && ['dana', st('DITERIMA'), 'penerimaan dana menunggu pengesahan']];
  }],
  ['/rekonsiliasi', ['selisih.jelaskan', 'selisih.setuju'], (d) => {
    const pihak = S.pengguna.jenis === 'LAZ' ? 'setuju_laz_pada' : 'setuju_bank_pada';
    return [boleh('selisih.jelaskan') && ['rekon', d.selisih.filter((s) => !s.penjelasan).length, 'selisih belum dijelaskan'], boleh('selisih.setuju') && ['rekon', d.selisih.filter((s) => s.penjelasan && !s[pihak]).length, 'penjelasan selisih menunggu persetujuan']];
  }],
  ['/hewan', ['hewan.periksa', 'hewan.terima', 'sembelih.catat', 'bukti.sahkan'], (d) => {
    const st = (k) => d.jumlah.status[k] ?? 0, bk = (k) => d.jumlah.bukti[k] ?? 0;
    return [boleh('hewan.periksa') && ['hewan', st('TERDAFTAR'), 'hewan menunggu SKSH', 'tab=TERDAFTAR'], boleh('hewan.periksa') && ['hewan', st('DITERIMA'), 'hewan di RPH menunggu pemeriksaan', 'tab=DITERIMA'], boleh('hewan.terima') && ['hewan', st('DIALOKASIKAN'), 'hewan menuju RPH, belum diterima', 'tab=DIALOKASIKAN'],
      boleh('sembelih.catat') && ['sembelih', st('LAYAK'), 'hewan siap disembelih', 'tab=LAYAK'], boleh('sembelih.catat') && ['sembelih', bk('DITAHAN'), 'bukti ditahan karena belum lengkap', 'tab=DITAHAN'], boleh('sembelih.catat') && ['sembelih', bk('DIKEMBALIKAN'), 'bukti dikembalikan pengawas mutu', 'tab=DIKEMBALIKAN'],
      boleh('bukti.sahkan') && ['sembelih', bk('MENUNGGU'), 'bukti menunggu pengesahan', 'tab=MENUNGGU']];
  }],
  ['/mitra', ['mitra.periksa', 'mitra.survei', 'mitra.tetapkan'], (d) => [boleh('mitra.periksa') && ['peternak', d.jumlah.DIAJUKAN ?? 0, 'calon mitra peternak menunggu periksa dokumen', 'tab=DIAJUKAN'], boleh('mitra.survei') && ['peternak', d.jumlah.DOKUMEN_SAH ?? 0, 'kandang calon mitra menunggu survei', 'tab=DOKUMEN_SAH'], boleh('mitra.tetapkan') && ['peternak', d.jumlah.LAYAK ?? 0, 'calon mitra peternak menunggu penetapan', 'tab=LAYAK']]],
  ['/penugasan', ['penugasan.susun', 'penugasan.tetapkan'], (d) => [boleh('penugasan.susun') && ['penugasan', d.menunggu, 'jemaah belum mendapat peternak'], boleh('penugasan.tetapkan') && ['penugasan', d.jumlah.DIUSULKAN ?? 0, 'penugasan peternak menunggu penetapan', 'tab=DIUSULKAN']]],
  ['/batch', ['alokasi.ajukan', 'alokasi.putus'], (d) => [boleh('alokasi.ajukan') && ['alokasi', d.siap.reduce((a, x) => a + x.jumlah, 0), 'nomor DAM menunggu hewan'], boleh('alokasi.putus') && ['alokasi', d.total.diajukan, 'alokasi menunggu persetujuan']]],
  ['/paket', ['paket.kemas', 'gudang.masuk', 'selisih-paket.putus'], (d) => {
    const st = (k) => d.jumlah[k] ?? 0;
    return [boleh('paket.kemas') && ['paket', d.siap.length, 'hewan siap dikemas'], boleh('gudang.masuk') && ['paket', st('DIKEMAS') + st('KEMBALI'), 'paket menuju gudang, belum diterima', 'tab=DIKEMAS'], boleh('selisih-paket.putus') && ['paket', st('SELISIH'), 'selisih paket menunggu keputusan', 'tab=SELISIH']];
  }],
  ['/surat', ['surat.susun', 'paket.serah'], (d) => [boleh('surat.susun') && ['kirim', d.titik.filter((t) => t.menunggu).length, 'titik dengan mustahik yang menunggu paket'], boleh('paket.serah') && ['kirim', d.surat.filter((s) => s.milik_saya && ['DISIAPKAN', 'DIKIRIM'].includes(s.status)).length, 'surat jalan Anda belum selesai']]],
  ['/kendala', ['kendala.tangani'], (d) => [['kendala', d.jumlah.BARU ?? 0, 'laporan kendala belum ditangani', 'tab=BARU']]],
  ['/koreksi', ['koreksi.putus'], (d) => [['koreksi', d.jumlah.DIAJUKAN ?? 0, 'koreksi data menunggu persetujuan', 'tab=DIAJUKAN']]],
  ['/akun', ['akun.putus'], (d) => [['akun', d.baris.filter((a) => a.status === 'DIUSULKAN').length, 'usulan akun menunggu persetujuan', 'tab=DIUSULKAN']]],
];
const sumberTugas = () => SUMBER_TUGAS.filter(([, hak]) => hak.some(boleh));

let tugasTadi = { pada: 0, siapa: null, isi: [] };
// Sumber yang gagal dilewati: daftar tugas hanya bantuan, jadi tidak boleh menggagalkan halaman. Yang terlewat disebut lewat kurang.
async function muatTugas(segera) {
  const siapa = S.pengguna.id;
  if (siapa === null) return tugasTadi = { pada: 0, siapa, isi: [], kurang: false };
  if (!segera && tugasTadi.siapa === siapa && Date.now() - tugasTadi.pada < 30000) { tandaiTugas(); return tugasTadi; }
  const hasil = await Promise.allSettled(sumberTugas().map(async ([alamat, , baca]) => baca(await api(alamat))));
  if (S?.pengguna.id !== siapa) return tugasTadi;
  tugasTadi = { pada: Date.now(), siapa, kurang: hasil.some((x) => x.status === 'rejected'), isi: hasil.flatMap((x) => (x.status === 'fulfilled' ? x.value : [])).filter((x) => x && x[1] > 0) };
  tandaiTugas();
  return tugasTadi;
}
function tandaiTugas() {
  const jumlah = { lapangan: jumlahAntre };
  for (const [hal, j] of tugasTadi.isi) jumlah[hal] = (jumlah[hal] ?? 0) + j;
  tandaiMenu(jumlah);
}
const panelTugas = ({ isi: t, kurang }) => `<section class="panel"><h2>Perlu Anda kerjakan</h2>${t.length ? `<ul class="tugas">${t.map(([hal, j, teks, saring]) => `<li><a href="#${hal}${saring ? '?' + saring : ''}"><b>${n(j)}</b><span>${teks}</span>${ikon('kanan', 'mini')}</a></li>`).join('')}</ul>` : kurang ? '' : '<p class="redup">Tidak ada pekerjaan yang menunggu Anda saat ini.</p>'}${kurang ? '<p class="kecil redup">Sebagian daftar pekerjaan belum bisa dimuat.</p>' : ''}</section>`;
