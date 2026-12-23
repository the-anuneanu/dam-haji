// Tombol "Lanjutkan simulasi": menjalankan satu langkah berikutnya untuk satu nomor DAM tanpa berganti peran.
// Hanya untuk MODE_DEMO; pembatasnya ada di lib/api.js. Setiap langkah tetap lewat fungsi yang dipakai petugas,
// atas nama akun demo peran itu, jadi semua syarat dan pemisahan pelaku di database tetap berlaku.
// Di jejak audit pelakunya tertulis "simulasi" dengan data.lanjut_simulasi, supaya tidak tertukar dengan tindakan petugas.
'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const db = require('./db');
const sla = require('./sla');
const dana = require('./dana');
const hewan = require('./hewan');
const distribusi = require('./distribusi');
const mitra = require('./mitra');
const penugasan = require('./penugasan');
const { tolak } = require('./bantu');
const { PERAN } = require('./peran');
const K = require('./kripto');

const GPS_RPH = { lat: -7.5819, lng: 110.2923, akurasi: 8 }, GPS_TITIK = { lat: -7.0812, lng: 110.9155, akurasi: 9 };
const KAPASITAS = 500, BOBOT = 26.4, KARKAS = 8.1, MAKS_TINDAKAN = 15;

// Foto yang sama tidak bisa dipakai dua kali sebagai bukti, jadi setiap salinan diberi komentar JPEG yang unik.
const gambar = {};
function fotoContoh(nama) {
  const asli = gambar[nama] ??= fs.readFileSync(path.join(__dirname, 'data', `contoh-${nama}.jpg`));
  const isi = Buffer.from(`Contoh simulasi SiDAM ${crypto.randomUUID()}`), kepala = Buffer.from([0xff, 0xfe, 0, 0]);
  kepala.writeUInt16BE(isi.length + 2, 2);
  return Buffer.concat([asli.subarray(0, 2), kepala, isi, asli.subarray(2)]).toString('base64');
}
const kiriman = (nama, lokasi) => ({ foto: fotoContoh(nama), lokasi, contoh: true, waktu_perangkat: new Date().toISOString() });

/* ---------- pelaku ---------- */
const AKUN = `SELECT p.id, p.username, p.nama, p.peran, p.demo, p.lembaga_id, l.laz_id, l.jenis FROM pengguna p JOIN lembaga l ON l.id = p.lembaga_id WHERE p.demo AND p.status = 'AKTIF'`;
// Akun demo LAZ hanya ada di satu LAZ. Untuk DAM di lembaga lain, akun yang sama bertindak di lembaga itu.
async function petugas(peran, lembaga) {
  if (peran === 'mitra_peternak') return { id: null, peran, lembaga_id: null, laz_id: null }; // peternak tidak punya akun
  const { rows: [p] } = await db.query(`${AKUN} AND p.username LIKE 'demo.%' AND p.peran = $1 ORDER BY p.id LIMIT 1`, [peran]);
  if (!p) tolak(409, `Akun demo ${PERAN[peran].nama} belum ada di server ini. Jalankan npm run akun-demo di server.`);
  return { ...p, lembaga_id: lembaga ?? p.lembaga_id, laz_id: p.jenis === 'LAZ' ? lembaga ?? p.laz_id : null };
}
async function pengirim(id) {
  const { rows: [p] } = await db.query(`${AKUN} AND p.id = $1`, [id]);
  return p ?? tolak(409, 'Paket ini ditugaskan ke petugas yang bukan akun demo, jadi harus dilanjutkan oleh petugas itu.');
}

/* ---------- keadaan ---------- */
async function baca(nomor) {
  const { rows: [d] } = await db.query(`SELECT d.id, d.nomor, d.status, d.laz_id, j.kab_kota, b.bank_id, t.nomor AS transfer, t.status AS transfer_status, t.nominal AS transfer_nominal, t.jumlah AS transfer_jumlah
    FROM dam d JOIN jemaah j ON j.id = d.jemaah_id LEFT JOIN pembayaran b ON b.dam_id = d.id LEFT JOIN transfer t ON t.id = b.transfer_id WHERE d.nomor = $1`, [nomor]);
  if (!d) tolak(404, 'Nomor DAM tidak ditemukan.');
  const [{ rows: [h] }, { rows: paket }, { rows: [tugas] }] = await Promise.all([
    db.query(`SELECT h.eartag, h.status, h.operator_id, h.karkas_kg::float8 AS karkas, b.nomor AS batch, b.jumlah AS batch_jumlah, b.rph_id, s.status AS bukti
      FROM hewan h JOIN batch b ON b.id = h.batch_id LEFT JOIN penyembelihan s ON s.hewan_id = h.id WHERE h.dam_id = $1 AND h.status <> 'DITOLAK_RPH'`, [d.id]),
    db.query(`SELECT k.nomor, k.status, k.gudang_id, k.surat_id, s.nomor AS surat, s.jumlah AS surat_jumlah, s.petugas_id
      FROM paket k LEFT JOIN surat_jalan s ON s.id = k.surat_id WHERE k.dam_id = $1 ORDER BY k.urut`, [d.id]),
    db.query('SELECT g.nomor, g.status, g.jumlah, g.operator_id, m.nomor AS mitra, m.hp_enc FROM penugasan_dam a JOIN penugasan g ON g.id = a.penugasan_id JOIN mitra m ON m.id = g.mitra_id WHERE a.dam_id = $1 AND a.aktif', [d.id])]);
  return { ...d, hewan: h ?? null, paket, tugas: tugas ?? null };
}

// Mitra contoh melewati pendaftaran dan verifikasi yang sama dengan peternak sungguhan, hanya tanpa unggahan dokumen.
async function mitraContoh(asal, jalan) {
  const kab = mitra.provinsiDari(asal) ? asal : 'KAB. MAGELANG';
  const { rows: [ada] } = await db.query(`SELECT m.id FROM mitra m WHERE m.contoh AND m.status = 'AKTIF' AND m.kab_kota = $1 AND m.kapasitas_disetujui > ${mitra.TERPAKAI} ORDER BY m.id LIMIT 1`, [kab]);
  if (ada) return ada.id;
  const hp = '0800' + String(crypto.randomInt(1e8)).padStart(8, '0'), bukaMitra = () => ({ hp }), peternak = await petugas('mitra_peternak'), tempat = kab.replace(/^KAB\. /, '');
  const { data: { nomor: par } } = await jalan(peternak, mitra.simpan, { bukaMitra, contoh: true, body: { jenis: 'KELOMPOK', nama_usaha: `Peternakan Contoh ${tempat}`, nama_pj: 'Peternak Contoh', nik: '9'.repeat(16), bank: 'Bank contoh', rekening: '0000000000', nama_rekening: 'Peternakan Contoh',
    provinsi: mitra.provinsiDari(kab), kab_kota: kab, kecamatan: 'Kecamatan Contoh', desa: 'Desa Contoh', alamat: 'Alamat contoh', akses_truk: true, kapasitas_kandang: KAPASITAS, kirim_per_minggu: 100, siap_mulai: sla.tanggalWib(new Date()), vaksin_pmk: true, penyakit_menular: false, ternak: { DOMBA: { populasi: KAPASITAS, siap: KAPASITAS } } } });
  await jalan(peternak, mitra.kirim, { bukaMitra, contoh: true, body: { pernyataan: true } });
  await jalan(await petugas('koordinator_wilayah'), mitra.periksa, { par, body: { sah: true } });
  await jalan(await petugas('dokter_hewan'), mitra.survei, { par, body: { layak: true, kapasitas: KAPASITAS } });
  await jalan(await petugas('pejabat_penetapan'), mitra.tetapkan, { par, body: { putusan: 'SETUJU' } });
  return (await db.query('SELECT id FROM mitra WHERE nomor = $1', [par])).rows[0].id;
}

/* ---------- tindakan ---------- */
// jalan(petugas, fungsi, { par, body, ... }) memanggil fungsi yang sama dengan yang dipakai layar petugas.
// Angka yang dikembalikan sebuah tindakan adalah banyaknya nomor DAM lain yang ikut maju.
const T = {
  bayar: (x) => db.transaksi(async (c) => {
    const { rows: [d] } = await c.query('SELECT id, nomor, tahun_h, status, laz_id, nominal FROM dam WHERE id = $1 FOR UPDATE', [x.id]);
    await dana.lunaskan(c, d);
  }),
  siapkanTransfer: async (x, jalan) => { await jalan(await petugas('petugas_bank', x.bank_id), dana.siapkan, { body: { laz_id: x.laz_id }, hanyaDam: x.id }); },
  setujuiTransfer: async (x, jalan) => { await jalan(await petugas('pejabat_otorisasi_bank', x.bank_id), dana.putuskan, { par: x.transfer, body: { setuju: true } }); return x.transfer_jumlah - 1; },
  terimaDana: async (x, jalan) => { await jalan(await petugas('keuangan_laz', x.laz_id), dana.terima, { par: x.transfer, body: { nominal: x.transfer_nominal } }); return x.transfer_jumlah - 1; },
  sahkanDana: async (x, jalan) => { await jalan(await petugas('pimpinan_laz', x.laz_id), dana.sahkan, { par: x.transfer }); return x.transfer_jumlah - 1; },
  // Peternak yang sudah ditugaskan petugas dipakai apa adanya. Kalau belum ada, dipakai mitra contoh di kab/kota jemaah.
  tugaskan: async (x, jalan) => {
    if (!x.tugas) return void await jalan(await petugas('perencana_operator'), penugasan.susun, { body: { lintas: true }, hanya: { dam: x.id, mitra: await mitraContoh(x.kab_kota, jalan) } });
    if (x.tugas.status === 'DIUSULKAN') await jalan(await petugas('pejabat_penetapan'), penugasan.putuskan, { body: { nomor: [x.tugas.nomor], setuju: true } });
    else await jalan(await petugas('mitra_peternak'), penugasan.jawab, { body: { nomor: x.tugas.nomor, sanggup: true }, bukaMitra: () => ({ hp: K.dekripsi(x.tugas.hp_enc) }) });
    return x.tugas.jumlah - 1;
  },
  // Hewannya dibuat baru, supaya stok yang dicatat lewat layar koordinator tidak terpakai.
  ajukanHewan: async (x, jalan) => {
    const [perencana, rph] = [await petugas('perencana_operator'), await petugas('petugas_rph')], eartag = `SIM-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    await jalan(await petugas('koordinator_wilayah', x.tugas.operator_id), hewan.catatHewan, { body: { mitra: x.tugas.mitra, jenis: 'DOMBA', umur_bulan: 14, ekor: [{ eartag, bobot: 26.5 }] } });
    await jalan(await petugas('dokter_hewan'), hewan.periksaSksh, { body: { eartag: [eartag], sehat: true, nomor: `SKSH/${eartag}` } });
    await jalan({ ...perencana, lembaga_id: x.tugas.operator_id }, hewan.ajukanBatch, { body: { laz_id: x.laz_id, rph_id: rph.lembaga_id, jumlah: 1, jadwal: sla.tanggalWib(new Date()) }, hanya: { dam: x.id, eartag } });
  },
  setujuiHewan: async (x, jalan) => { await jalan(await petugas('pimpinan_operator', x.hewan.operator_id), hewan.putuskanBatch, { par: x.hewan.batch, body: { setuju: true } }); return x.hewan.batch_jumlah - 1; },
  terimaHewan: async (x, jalan) => { await jalan(await petugas('petugas_rph', x.hewan.rph_id), hewan.terima, { par: x.hewan.eartag, body: { bobot: BOBOT } }); },
  periksaHewan: async (x, jalan) => { await jalan(await petugas('dokter_hewan'), hewan.antemortem, { par: x.hewan.eartag, body: { layak: true } }); },
  sembelih: async (x, jalan) => { await jalan(await petugas('juleha', x.hewan.rph_id), hewan.sembelih, { par: x.hewan.eartag, body: kiriman('sembelih', GPS_RPH) }); },
  lengkapiBukti: async (x, jalan) => { await jalan(await petugas('juleha', x.hewan.rph_id), hewan.lengkapi, { par: x.hewan.eartag, body: kiriman('sembelih', GPS_RPH) }); },
  sahkanBukti: async (x, jalan) => { await jalan(await petugas('pengawas_mutu_rph', x.hewan.rph_id), hewan.putuskanBukti, { par: x.hewan.eartag, body: { sah: true } }); },
  timbangKarkas: async (x, jalan) => { await jalan(await petugas('petugas_rph', x.hewan.rph_id), hewan.karkas, { par: x.hewan.eartag, body: { kg: KARKAS } }); },
  kemas: async (x, jalan) => {
    const berat = Math.floor(x.hewan.karkas * 10 / 4) / 10, gudang = await petugas('petugas_gudang');
    await jalan(await petugas('petugas_rph', x.hewan.rph_id), distribusi.kemas, { par: x.hewan.eartag, body: { berat: [berat, berat, berat, berat], gudang_id: gudang.lembaga_id } });
  },
  salurkan: async (x, jalan) => {
    const ada = (...s) => x.paket.filter((k) => s.includes(k.status)), gudang = () => petugas('petugas_gudang', x.paket[0].gudang_id);
    const masuk = ada('DIKEMAS', 'KEMBALI'), stok = ada('DI_GUDANG'), [muat] = ada('DIMUAT'), jalanan = ada('DIKIRIM');
    if (masuk.length) return void await jalan(await gudang(), distribusi.masuk, { body: { nomor: masuk.map((k) => k.nomor) } });
    if (stok.length) return susun(x, stok, await gudang(), jalan);
    if (muat) {
      await jalan(await pengirim(muat.petugas_id), distribusi.berangkat, { par: muat.surat, body: { jumlah: muat.surat_jumlah } });
      return (await db.query('SELECT count(DISTINCT dam_id) - 1 AS n FROM paket WHERE surat_id = $1', [muat.surat_id])).rows[0].n;
    }
    if (!jalanan.length) tolak(409, 'Ada paket yang dilaporkan rusak atau hilang. Pelaksana program LAZ harus memutuskan selisihnya dulu di halaman Paket daging.');
    for (const k of jalanan) await jalan(await pengirim(k.petugas_id), distribusi.serahkan, { par: k.nomor, body: { ...kiriman('serah', GPS_TITIK), ttd: fotoContoh('ttd') } });
  },
};
// Setiap surat jalan simulasi punya titik sendiri, supaya mustahik yang dicatat lewat layar petugas tidak terpakai.
async function susun(x, stok, gudang, jalan) {
  const program = await petugas('pelaksana_program', x.laz_id), kurir = await petugas('petugas_pengiriman', gudang.lembaga_id);
  const titik = `Balai Desa Contoh ${x.nomor} ${crypto.randomBytes(2).toString('hex')}`, desa = 'Desa Contoh', kab_kota = 'Kab. Grobogan';
  await jalan(program, distribusi.catatMustahik, { body: { titik, desa, kab_kota, mustahik: stok.map((_, i) => ({ nama: `Mustahik Contoh ${i + 1}`, alamat: `Alamat contoh ${i + 1}` })) } });
  const { rows: [t] } = await db.query('SELECT id FROM titik WHERE laz_id = $1 AND nama = $2', [x.laz_id, titik]);
  await jalan(gudang, distribusi.susunSurat, { body: { titik_id: t.id, petugas_id: kurir.id, jumlah: stok.length }, hanyaPaket: stok.map((k) => k.nomor) });
}

// Langkah berikutnya: nama langkahnya seperti di layar jemaah, dan tindakan pertama yang belum dikerjakan.
// Satu langkah bisa terdiri dari beberapa tindakan, jadi langkah yang terputus di tengah bisa diteruskan.
function tentukan(x) {
  const h = x.hewan;
  switch (x.status) {
    case 'MENUNGGU_PEMBAYARAN': return ['Pembayaran lunas', T.bayar];
    case 'LUNAS': return ['Dana diteruskan ke LAZ', x.transfer ? T.setujuiTransfer : T.siapkanTransfer];
    case 'DANA_DITERUSKAN':
      if (x.transfer_status !== 'DISAHKAN') return ['Dana diterima LAZ', x.transfer_status === 'DITRANSFER' ? T.terimaDana : T.sahkanDana];
      return ['Hewan dialokasikan', h ? T.setujuiHewan : x.tugas?.status === 'DISANGGUPI' ? T.ajukanHewan : T.tugaskan];
    case 'HEWAN_DIALOKASIKAN':
      if (h.status === 'DIALOKASIKAN' || h.status === 'DITERIMA') return ['Hewan layak sembelih', h.status === 'DITERIMA' ? T.periksaHewan : T.terimaHewan];
      if (h.status === 'LAYAK') return ['Disembelih', T.sembelih];
      return ['Bukti penyembelihan sah', h.bukti === 'MENUNGGU' ? T.sahkanBukti : T.lengkapiBukti];
    case 'DISEMBELIH':
      if (!x.paket.length) return ['Dikemas menjadi 4 paket', h.karkas === null ? T.timbangKarkas : T.kemas];
      return ['Daging tersalur dan sertifikat terbit', T.salurkan];
    default: return [null];
  }
}
const berikutnya = async (nomor) => tentukan(await baca(nomor))[0];

const berjalan = new Set();
// langkah: nama yang tampil di layar saat tombol ditekan, supaya tekanan ganda tidak melompati langkah yang belum dilihat.
async function lanjutkan({ nomor, langkah, pemicu, catat }) {
  if (berjalan.has(nomor)) tolak(409, 'Simulasi nomor DAM ini sedang berjalan. Tunggu sebentar.');
  berjalan.add(nomor);
  try {
    const jalan = (u, fn, sisa) => {
      const tandai = (x) => ({ aktor: 'simulasi', peran: u.peran, lembaga: u.lembaga_id, ...x, data: { ...x.data, lanjut_simulasi: true, pemicu } });
      const satu = (c, x) => catat(c, tandai(x));
      return fn({ u, body: {}, demo: true, catat: satu, catatBanyak: async (c, daftar) => { for (const x of daftar) await satu(c, x); }, ...sisa });
    };
    let ikut = 0;
    for (let i = 0; i < MAKS_TINDAKAN; i++) {
      const x = await baca(nomor), [nama, tindakan] = tentukan(x);
      if (i === 0 && !nama) tolak(409, 'Tidak ada langkah simulasi yang tersisa untuk nomor DAM ini.');
      if (i === 0 && nama !== langkah) tolak(409, 'Status DAM ini sudah berubah. Tutup, lalu buka lagi rinciannya.');
      if (nama !== langkah) return { langkah, berikutnya: nama, ikut };
      ikut = Math.max(ikut, await tindakan(x, jalan) ?? 0);
    }
    throw new Error(`Simulasi ${nomor}: langkah ${langkah} tidak selesai`);
  } finally { berjalan.delete(nomor); }
}
module.exports = { berikutnya, lanjutkan };
