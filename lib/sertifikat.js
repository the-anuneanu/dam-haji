// Sertifikat ber-QR. Terbit otomatis setelah paket terakhir satu DAM ditutup, di transaksi yang sama.
// Isinya disimpan sebagai JSON yang sidiknya dicatat di jejak audit, jadi perubahan apa pun ketahuan saat diverifikasi.
// Pelaksanaannya masih simulasi dan belum ada persetujuan LAZ, jadi setiap sertifikat bertanda contoh. Tidak ada pengaturan untuk mematikannya.
'use strict';
const crypto = require('node:crypto');
const db = require('./db');
const K = require('./kripto');
const audit = require('./audit');
const { qr } = require('./qr');
const { tolak, alasan } = require('./bantu');

const sidik = (isi) => crypto.createHash('sha256').update(isi).digest('hex');
// Nama dan nomor porsi tidak masuk ke isi; yang disimpan sidik berkuncinya, supaya nama yang diganti juga ketahuan.
const sidikPemilik = (j) => K.indeks(`pemilik:${j.nama}|${j.porsi}`);

async function terbitkan(c, dam_id, catat) {
  const { rows: [d] } = await c.query(`SELECT d.nomor, d.laz_id, m.tahun_h, m.tahun_m, l.nama AS laz, l.kode, j.nama, j.porsi, b.dibayar_pada,
      h.eartag, h.jenis, h.bobot_terima::float8 AS bobot, h.karkas_kg::float8 AS karkas, h.asal_daerah, h.sksh_nomor IS NOT NULL AS sksh, r.nama AS rph, s.waktu, s.luring,
      (SELECT sha256 FROM bukti WHERE penyembelihan_id = s.id AND sha256 IS NOT NULL ORDER BY id DESC LIMIT 1) AS foto,
      (SELECT json_build_object('lat', lat, 'lng', lng, 'akurasi', akurasi_m, 'contoh', contoh) FROM bukti WHERE penyembelihan_id = s.id AND lat IS NOT NULL ORDER BY id DESC LIMIT 1) AS lokasi
    FROM dam d JOIN musim m ON m.tahun_h = d.tahun_h JOIN laz l ON l.id = d.laz_id JOIN jemaah j ON j.id = d.jemaah_id LEFT JOIN pembayaran b ON b.dam_id = d.id
      JOIN penyembelihan s ON s.dam_id = d.id JOIN hewan h ON h.id = s.hewan_id JOIN lembaga r ON r.id = s.rph_id WHERE d.id = $1`, [dam_id]);
  const { rows: paket } = await c.query(`SELECT k.nomor, k.berat_kg::float8 AS berat, k.status, k.sebab, t.desa, t.kab_kota, r.waktu, r.foto_sha, r.ttd_sha, r.contoh
    FROM paket k LEFT JOIN serah_terima r ON r.paket_id = k.id LEFT JOIN surat_jalan s ON s.id = k.surat_id LEFT JOIN titik t ON t.id = s.titik_id WHERE k.dam_id = $1 ORDER BY k.urut`, [dam_id]);
  const nomor = d.nomor.replace('DAM', 'SRT'), terbit = new Date();
  const isi = JSON.stringify({
    contoh: true, nomor, dam: d.nomor, tahun_h: d.tahun_h, tahun_m: d.tahun_m, laz: d.laz, pemilik_sidik: sidikPemilik(d), terbit_pada: terbit, dibayar_pada: d.dibayar_pada,
    hewan: { eartag: d.eartag, jenis: d.jenis, bobot: d.bobot, karkas: d.karkas, asal: d.asal_daerah, sksh: d.sksh }, sembelih: { waktu: d.waktu, ...(d.luring && { luring: true }), rph: d.rph, foto: d.foto, lokasi: d.lokasi },
    // Titiknya cukup sampai desa. Identitas, koordinat, dan foto mustahik tidak ikut.
    paket: paket.map((p) => (p.status === 'DITERIMA' ? { nomor: p.nomor, berat: p.berat, diterima_pada: p.waktu, desa: p.desa, kab_kota: p.kab_kota, sidik_foto: p.foto_sha, sidik_ttd: p.ttd_sha, contoh: p.contoh } : { nomor: p.nomor, berat: p.berat, sebab: p.sebab })),
  });
  const no = await catat(c, { aksi: 'SERTIFIKAT_TERBIT', aktor: 'sistem', peran: null, lembaga: null, ip: undefined, perangkat: undefined, laz: d.laz_id, dam: d.nomor, objek: nomor, sesudah: 'TERBIT', data: { sidik: sidik(isi) } });
  await c.query('INSERT INTO sertifikat (dam_id, nomor, token, isi, audit_no, terbit_pada) VALUES ($1,$2,$3,$4,$5,$6)', [dam_id, nomor, crypto.randomBytes(16).toString('base64url'), isi, no, terbit]);
}

const AMBIL = `SELECT s.*, d.laz_id, j.nama, j.porsi, l.kode, l.pejabat, l.jabatan, l.nama AS laz, a.isi AS audit_isi, a.hash, a.hash_sebelum
  FROM sertifikat s JOIN dam d ON d.id = s.dam_id JOIN jemaah j ON j.id = d.jemaah_id JOIN laz l ON l.id = d.laz_id JOIN audit a ON a.no = s.audit_no`;
// Mencocokkan isi, pemilik, dan catatan auditnya. Rantai penuh diperiksa di halaman Jejak audit.
function utuh(s) {
  try {
    const a = JSON.parse(s.audit_isi), i = JSON.parse(s.isi);
    return s.hash === audit.hitung(s.hash_sebelum, s.audit_isi) && a.aksi === 'SERTIFIKAT_TERBIT' && a.objek === s.nomor && a.data.sidik === sidik(s.isi) && i.nomor === s.nomor && i.pemilik_sidik === sidikPemilik(s);
  } catch { return false; }
}
function bentuk(s, asal) {
  const { pemilik_sidik, ...isi } = JSON.parse(s.isi), tautan = `${asal}/v/${s.token}`;
  return { nomor: s.nomor, status: s.status, alasan: s.status === 'DITAHAN' ? s.alasan : null, nama: s.nama, porsi: s.porsi, kode: s.kode, pejabat: s.pejabat, jabatan: s.jabatan, isi, tautan, qr: qr(tautan), utuh: utuh(s), audit: { no: s.audit_no, hash: s.hash } };
}
// Hanya untuk pemilik DAM atau petugas yang haknya sudah diperiksa. Sertifikat yang ditahan tidak dikirim.
async function untukPemilik(dam_id, asal) {
  const { rows: [s] } = await db.query(AMBIL + ' WHERE s.dam_id = $1', [dam_id]);
  return !s ? null : s.status === 'DITAHAN' ? { nomor: s.nomor, status: s.status } : bentuk(s, asal);
}
const ringkas = async (dam_id) => (await db.query('SELECT nomor, status, terbit_pada FROM sertifikat WHERE dam_id = $1', [dam_id])).rows[0] ?? null;
async function lihat({ u, par, asal, samarkan }) {
  const { rows: [s] } = await db.query(AMBIL + ' WHERE d.nomor = $1', [par]);
  if (!s) tolak(404, 'Sertifikat DAM ini belum terbit.');
  if (u.laz_id && s.laz_id !== u.laz_id) tolak(404, 'Sertifikat DAM ini belum terbit.', true);
  return { data: samarkan(u, bentuk(s, asal)) };
}

// Terbuka untuk siapa pun yang memegang QR-nya: identitas jemaah tersamar, dan mustahik hanya sampai desanya.
async function verifikasi({ par, ip, batasiVerifikasi, samarkan, tautBerkas }) {
  batasiVerifikasi(ip);
  const { rows: [s] } = await db.query(AMBIL + ' WHERE s.token = $1', [par]);
  if (!s) tolak(404, 'Sertifikat dengan kode ini tidak ada di SiDAM.');
  if (s.status === 'DITAHAN') return { data: { nomor: s.nomor, status: s.status, laz: s.laz } };
  const { nama, porsi, isi, utuh: cocok, audit: a } = bentuk(s, ''), { foto, ...sembelih } = isi.sembelih;
  if (!cocok) return { data: { nomor: s.nomor, status: 'TIDAK_COCOK', laz: s.laz } };
  return { data: { nomor: s.nomor, status: s.status, ...samarkan({ id: null }, { nama, porsi }), isi: { ...isi, sembelih: { ...sembelih, sidik_foto: foto, foto: foto && tautBerkas(foto) } }, audit: a } };
}

const ubah = (tahan) => async ({ u, body, par, catat }) => {
  const a = tahan ? alasan(body.alasan, 'alasan sertifikat ditahan') : null, [dari, ke] = tahan ? ['TERBIT', 'DITAHAN'] : ['DITAHAN', 'TERBIT'];
  return db.transaksi(async (c) => {
    const { rows: [s] } = await c.query('SELECT s.dam_id, s.nomor, s.status, s.ditahan_oleh, d.laz_id FROM sertifikat s JOIN dam d ON d.id = s.dam_id WHERE d.nomor = $1 FOR UPDATE OF s', [par]);
    if (!s) tolak(404, 'Sertifikat DAM ini belum terbit.');
    if (s.laz_id !== u.laz_id) tolak(404, 'Sertifikat DAM ini belum terbit.', true);
    if (s.status !== dari) tolak(409, tahan ? 'Sertifikat ini sudah ditahan.' : 'Sertifikat ini tidak sedang ditahan.');
    if (!tahan && s.ditahan_oleh === u.id) tolak(403, 'Yang menahan sertifikat tidak boleh melepasnya sendiri.');
    if (tahan) await c.query("UPDATE sertifikat SET status = 'DITAHAN', ditahan_oleh = $2, ditahan_pada = now(), alasan = $3, dilepas_oleh = NULL, dilepas_pada = NULL WHERE dam_id = $1", [s.dam_id, u.id, a]);
    else await c.query("UPDATE sertifikat SET status = 'TERBIT', dilepas_oleh = $2, dilepas_pada = now() WHERE dam_id = $1", [s.dam_id, u.id]);
    await catat(c, { aksi: tahan ? 'SERTIFIKAT_DITAHAN' : 'SERTIFIKAT_DILEPAS', laz: s.laz_id, dam: par, objek: s.nomor, sebelum: dari, sesudah: ke, alasan: a });
    return { data: { ok: true } };
  });
};
module.exports = { terbitkan, untukPemilik, ringkas, lihat, verifikasi, tahan: ubah(true), lepas: ubah(false) };
