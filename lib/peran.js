// Peran, lembaga asalnya, dan hak setiap peran. Server menolak semua yang tidak tertulis di sini.
// tahap: tahap pembangunan yang mulai memakai peran itu. Akun hanya bisa dibuat untuk tahap yang sudah berjalan.
// pribadi: boleh melihat nama dan nomor porsi lengkap. Akun demo tidak pernah boleh, apa pun perannya.
'use strict';
const TAHAP = 6;

const PERAN = {
  jemaah: { nama: 'Jemaah', jenis: null, tahap: 1 }, // tanpa akun: nomor porsi dan OTP
  amil_pendaftaran: { nama: 'Amil pendaftaran', jenis: 'LAZ', tahap: 1, pribadi: true, hak: ['dam.daftar', 'dam.batal', 'dam.bayar', 'dam.lihat'] },
  pelaksana_program: { nama: 'Pelaksana program', jenis: 'LAZ', tahap: 5, pribadi: true, hak: ['mitra.lihat', 'dam.lihat', 'hewan.lihat', 'distribusi.lihat', 'mustahik.catat', 'selisih-paket.putus', 'sertifikat.lihat', 'sertifikat.tahan', 'sla.lihat', 'audit.lihat', 'kendala.lihat', 'kendala.lapor', 'rekap.lihat', 'koreksi.lihat', 'koreksi.ajukan'] },
  keuangan_laz: { nama: 'Keuangan LAZ', jenis: 'LAZ', tahap: 4, hak: ['dam.lihat', 'dana.lihat', 'dana.terima', 'rekon.lihat', 'sla.lihat', 'audit.lihat', 'lampiran.unggah'] },
  pimpinan_laz: { nama: 'Pimpinan LAZ', jenis: 'LAZ', tahap: 4, pribadi: true, hak: ['mitra.lihat', 'dam.lihat', 'dana.lihat', 'dana.sahkan', 'rekon.lihat', 'selisih.setuju', 'hewan.lihat', 'distribusi.lihat', 'sertifikat.lihat', 'sertifikat.lepas', 'sla.lihat', 'audit.lihat', 'akun.lihat', 'akun.putus', 'peran.lihat', 'kendala.lihat', 'kendala.tangani', 'rekap.lihat', 'koreksi.lihat', 'koreksi.putus'] },
  petugas_bank: { nama: 'Petugas bank', jenis: 'BANK', tahap: 4, pribadi: true, hak: ['dam.lihat', 'dana.lihat', 'transfer.siapkan', 'sla.lihat', 'audit.lihat', 'lampiran.unggah'] },
  pejabat_otorisasi_bank: { nama: 'Pejabat otorisasi bank', jenis: 'BANK', tahap: 4, hak: ['dam.lihat', 'dana.lihat', 'transfer.putus', 'rekon.lihat', 'selisih.setuju', 'sla.lihat', 'audit.lihat', 'akun.lihat', 'akun.putus', 'peran.lihat'] },
  petugas_rekonsiliasi: { nama: 'Petugas rekonsiliasi', jenis: 'BANK', tahap: 4, hak: ['dam.lihat', 'dana.lihat', 'rekon.lihat', 'rekon.jalankan', 'selisih.jelaskan', 'sla.lihat', 'audit.lihat'] },
  pengawas_kementerian: { nama: 'Pengawas Kementerian', jenis: 'KEMENTERIAN', tahap: 4, hak: ['mitra.lihat', 'dam.lihat', 'dana.lihat', 'rekon.lihat', 'hewan.lihat', 'distribusi.lihat', 'sertifikat.lihat', 'sla.lihat', 'audit.lihat', 'peran.lihat', 'kendala.lihat', 'koreksi.lihat'] },
  pejabat_penetapan: { nama: 'Pejabat penetapan', jenis: 'KEMENTERIAN', tahap: 4, hak: ['mitra.lihat', 'mitra.tetapkan', 'penugasan.tetapkan', 'dam.lihat', 'dana.lihat', 'hewan.lihat', 'distribusi.lihat', 'sertifikat.lihat', 'sla.lihat', 'audit.lihat', 'akun.lihat', 'akun.putus', 'peran.lihat'] },
  perencana_operator: { nama: 'Perencana operator', jenis: 'OPERATOR', tahap: 5, hak: ['mitra.lihat', 'penugasan.susun', 'hewan.lihat', 'alokasi.ajukan'] },
  koordinator_wilayah: { nama: 'Koordinator wilayah', jenis: 'OPERATOR', tahap: 5, hak: ['mitra.lihat', 'mitra.periksa', 'hewan.lihat', 'hewan.catat', 'kendala.lihat', 'kendala.lapor', 'rekap.lihat', 'koreksi.lihat', 'koreksi.ajukan', 'lampiran.unggah'] },
  pimpinan_operator: { nama: 'Pimpinan operator', jenis: 'OPERATOR', tahap: 5, hak: ['mitra.lihat', 'hewan.lihat', 'alokasi.putus', 'audit.lihat', 'akun.lihat', 'akun.putus', 'peran.lihat', 'kendala.lihat', 'kendala.tangani', 'rekap.lihat', 'koreksi.lihat', 'koreksi.putus'] },
  dokter_hewan: { nama: 'Dokter hewan', jenis: 'DOKTER_HEWAN', tahap: 5, hak: ['mitra.lihat', 'mitra.survei', 'hewan.lihat', 'hewan.periksa', 'sla.lihat', 'kendala.lihat', 'kendala.lapor', 'rekap.lihat', 'lampiran.unggah'] },
  pimpinan_dokter_hewan: { nama: 'Pimpinan dokter hewan', jenis: 'DOKTER_HEWAN', tahap: 5, hak: ['mitra.lihat', 'hewan.lihat', 'sla.lihat', 'audit.lihat', 'akun.lihat', 'akun.putus', 'peran.lihat', 'kendala.lihat', 'kendala.tangani', 'rekap.lihat'] },
  mitra_peternak: { nama: 'Mitra peternak', jenis: 'PETERNAK', tahap: 5 }, // tanpa akun: nomor HP dan OTP, lihat lib/mitra.js
  petugas_rph: { nama: 'Petugas produksi RPH', jenis: 'RPH', tahap: 5, hak: ['hewan.lihat', 'hewan.terima', 'karkas.catat', 'paket.kemas', 'distribusi.lihat', 'kendala.lihat', 'kendala.lapor', 'rekap.lihat', 'koreksi.lihat', 'koreksi.ajukan', 'lampiran.unggah'] },
  juleha: { nama: 'Juleha', jenis: 'RPH', tahap: 5, hak: ['hewan.lihat', 'sembelih.catat', 'kendala.lihat', 'kendala.lapor', 'rekap.lihat'] },
  pengawas_mutu_rph: { nama: 'Pengawas mutu RPH', jenis: 'RPH', tahap: 5, hak: ['hewan.lihat', 'bukti.sahkan', 'sla.lihat', 'audit.lihat', 'kendala.lihat', 'kendala.lapor', 'rekap.lihat'] },
  pimpinan_rph: { nama: 'Pimpinan RPH', jenis: 'RPH', tahap: 5, hak: ['hewan.lihat', 'distribusi.lihat', 'sla.lihat', 'audit.lihat', 'akun.lihat', 'akun.putus', 'peran.lihat', 'kendala.lihat', 'kendala.tangani', 'rekap.lihat', 'koreksi.lihat', 'koreksi.putus'] },
  petugas_gudang: { nama: 'Petugas gudang dingin', jenis: 'LOGISTIK', tahap: 6, hak: ['distribusi.lihat', 'gudang.masuk', 'surat.susun', 'paket.lapor', 'sla.lihat', 'kendala.lihat', 'kendala.lapor', 'rekap.lihat', 'lampiran.unggah'] },
  petugas_pengiriman: { nama: 'Petugas pengiriman', jenis: 'LOGISTIK', tahap: 6, hak: ['distribusi.lihat', 'paket.serah', 'paket.lapor', 'sla.lihat', 'kendala.lihat', 'kendala.lapor', 'rekap.lihat'] },
  pimpinan_logistik: { nama: 'Pimpinan logistik', jenis: 'LOGISTIK', tahap: 6, hak: ['distribusi.lihat', 'sla.lihat', 'audit.lihat', 'akun.lihat', 'akun.putus', 'peran.lihat', 'kendala.lihat', 'kendala.tangani', 'rekap.lihat'] },
  auditor: { nama: 'Auditor', jenis: 'AUDITOR', tahap: 4, hak: ['mitra.lihat', 'dam.lihat', 'dana.lihat', 'rekon.lihat', 'hewan.lihat', 'distribusi.lihat', 'sertifikat.lihat', 'sla.lihat', 'audit.lihat', 'akun.lihat', 'peran.lihat', 'kendala.lihat', 'koreksi.lihat'] },
  admin_lembaga: { nama: 'Admin lembaga', jenis: '*', tahap: 4, hak: ['akun.lihat', 'akun.usul', 'peran.lihat'] },
  admin_platform: { nama: 'Admin platform', jenis: 'PLATFORM', tahap: 4, hak: ['akun.lihat', 'peran.lihat', 'sla.lihat', 'sla.atur'] },
};
// Pengunjung tanpa akun di MODE_DEMO, sebagai jemaah, amil, atau peternak. Tindakannya tetap butuh tiket OTP.
const HAK_PUBLIK = ['dam.daftar', 'dam.batal', 'dam.bayar', 'dam.lihat', 'audit.lihat', 'mitra.daftar'];

const HAK = {
  'dam.daftar': 'Mendaftarkan jemaah', 'dam.batal': 'Membatalkan pendaftaran', 'dam.bayar': 'Menjalankan simulasi pembayaran', 'dam.lihat': 'Melihat pendaftar',
  'dana.lihat': 'Melihat transfer dana', 'transfer.siapkan': 'Menyiapkan transfer', 'transfer.putus': 'Menyetujui atau menolak transfer',
  'dana.terima': 'Mengonfirmasi dana diterima', 'dana.sahkan': 'Mengesahkan penerimaan dana',
  'rekon.lihat': 'Melihat rekonsiliasi', 'rekon.jalankan': 'Menjalankan rekonsiliasi', 'selisih.jelaskan': 'Menjelaskan selisih', 'selisih.setuju': 'Menyetujui penjelasan selisih',
  'mitra.daftar': 'Mendaftar sebagai mitra peternak', 'mitra.lihat': 'Melihat database peternak dan penugasan', 'mitra.periksa': 'Memeriksa dokumen calon mitra peternak', 'mitra.survei': 'Menyurvei kandang dan menetapkan kapasitas', 'mitra.tetapkan': 'Menetapkan atau membekukan mitra peternak',
  'penugasan.susun': 'Menyusun penugasan peternak', 'penugasan.tetapkan': 'Menetapkan penugasan peternak',
  'hewan.lihat': 'Melihat hewan dan bukti penyembelihan', 'hewan.catat': 'Mencatat hewan dan eartag', 'hewan.periksa': 'Menerbitkan SKSH dan memeriksa ternak di RPH',
  'alokasi.ajukan': 'Menautkan eartag ke nomor DAM', 'alokasi.putus': 'Menyetujui alokasi hewan', 'hewan.terima': 'Menerima dan menimbang ternak di RPH',
  'sembelih.catat': 'Mencatat penyembelihan dan buktinya', 'bukti.sahkan': 'Mengesahkan atau mengembalikan bukti', 'karkas.catat': 'Mencatat berat karkas',
  'paket.kemas': 'Mengemas karkas dan mencetak label paket', 'distribusi.lihat': 'Melihat paket dan pengiriman', 'gudang.masuk': 'Menerima paket di gudang', 'surat.susun': 'Menyusun surat jalan', 'paket.serah': 'Mengantar paket dan merekam serah terima',
  'paket.lapor': 'Melaporkan paket kembali, rusak, atau hilang', 'selisih-paket.putus': 'Memutuskan selisih paket', 'mustahik.catat': 'Mencatat titik dan mustahik',
  'sertifikat.lihat': 'Melihat sertifikat', 'sertifikat.tahan': 'Menahan sertifikat', 'sertifikat.lepas': 'Melepas sertifikat yang ditahan',
  'lampiran.unggah': 'Mengunggah foto dan dokumen pendukung', 'kendala.lihat': 'Melihat laporan kendala', 'kendala.lapor': 'Melaporkan kendala', 'kendala.tangani': 'Menangani laporan kendala',
  'koreksi.lihat': 'Melihat koreksi data', 'koreksi.ajukan': 'Mengajukan koreksi data', 'koreksi.putus': 'Menyetujui koreksi data', 'rekap.lihat': 'Melihat dan mengunduh rekap harian',
  'sla.lihat': 'Melihat SLA', 'sla.atur': 'Mengubah target SLA', 'audit.lihat': 'Melihat jejak audit',
  'akun.lihat': 'Melihat akun', 'akun.usul': 'Mengusulkan dan mencabut akun', 'akun.putus': 'Menyetujui akun', 'peran.lihat': 'Melihat daftar peran',
};
// Pasangan hak yang tidak boleh ada pada satu peran. Diperiksa saat aplikasi mulai.
const DILARANG_RANGKAP = [
  ['transfer.siapkan', 'transfer.putus'], ['dana.terima', 'dana.sahkan'], ['selisih.jelaskan', 'selisih.setuju'], ['akun.usul', 'akun.putus'],
  ['hewan.catat', 'hewan.periksa'], ['alokasi.ajukan', 'alokasi.putus'], ['sembelih.catat', 'bukti.sahkan'],
  ['paket.kemas', 'gudang.masuk'], ['surat.susun', 'paket.serah'], ['mustahik.catat', 'paket.serah'], ['paket.lapor', 'selisih-paket.putus'], ['sertifikat.tahan', 'sertifikat.lepas'],
  ['mitra.periksa', 'mitra.tetapkan'], ['mitra.survei', 'mitra.tetapkan'], ['mitra.periksa', 'mitra.survei'], ['penugasan.susun', 'penugasan.tetapkan'],
  ['kendala.lapor', 'kendala.tangani'], ['koreksi.ajukan', 'koreksi.putus'],
  ...['transfer.siapkan', 'transfer.putus', 'dana.terima', 'dana.sahkan'].map((h) => ['rekon.jalankan', h]),
  ...['dam.daftar', 'dam.batal', 'dam.bayar', 'transfer.siapkan', 'transfer.putus', 'dana.terima', 'dana.sahkan',
    'mitra.daftar', 'mitra.periksa', 'mitra.survei', 'mitra.tetapkan', 'penugasan.susun', 'penugasan.tetapkan',
    'hewan.catat', 'hewan.periksa', 'alokasi.ajukan', 'alokasi.putus', 'hewan.terima', 'sembelih.catat', 'bukti.sahkan', 'karkas.catat',
    'paket.kemas', 'gudang.masuk', 'surat.susun', 'paket.serah', 'paket.lapor', 'selisih-paket.putus', 'mustahik.catat', 'sertifikat.tahan', 'sertifikat.lepas',
    'lampiran.unggah', 'kendala.lapor', 'kendala.tangani', 'koreksi.ajukan', 'koreksi.putus'].flatMap((h) => [['akun.usul', h], ['sla.atur', h]]),
];
for (const [kode, p] of Object.entries(PERAN)) {
  p.hak ??= [];
  for (const h of p.hak) if (!HAK[h]) throw new Error(`Hak ${h} pada peran ${kode} tidak dikenal`);
  for (const [a, b] of DILARANG_RANGKAP) if (p.hak.includes(a) && p.hak.includes(b)) throw new Error(`Peran ${kode} merangkap ${a} dan ${b}`);
}

const punya = (u, hak) => (u.id === null ? HAK_PUBLIK : (Object.hasOwn(PERAN, u.peran) ? PERAN[u.peran].hak : [])).includes(hak);
const hakDari = (u) => Object.keys(HAK).filter((h) => punya(u, h));
const bolehPribadi = (u) => u.id !== null && !u.demo && Boolean(PERAN[u.peran]?.pribadi);
// Peran yang akunnya bisa dibuat di jenis lembaga tertentu.
const cocok = (kode, jenis) => Object.hasOwn(PERAN, kode) && PERAN[kode].hak.length > 0 && PERAN[kode].tahap <= TAHAP && (PERAN[kode].jenis === jenis || PERAN[kode].jenis === '*');
// Pembatas data: LAZ melihat LAZ-nya, bank melihat transaksinya, operator hewannya, RPH batch-nya, gudang paketnya; Kementerian dan auditor melihat semua.
// lembaga: pembatas catatan audit dan SLA milik lembaga sendiri.
const cakupan = (u) => ({
  laz: u.laz_id ?? null, bank: u.jenis === 'BANK' ? u.lembaga_id : null, operator: u.jenis === 'OPERATOR' ? u.lembaga_id : null, rph: u.jenis === 'RPH' ? u.lembaga_id : null,
  logistik: u.jenis === 'LOGISTIK' ? u.lembaga_id : null,
  lembaga: ['BANK', 'OPERATOR', 'RPH', 'DOKTER_HEWAN', 'LOGISTIK'].includes(u.jenis) ? u.lembaga_id : null,
});
module.exports = { PERAN, HAK, TAHAP, punya, hakDari, bolehPribadi, cocok, cakupan };
