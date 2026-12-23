// Foto dan dokumen pendukung: SKSH, bukti transfer, mutasi rekening, serta foto di tahap yang tidak punya bukti wajib.
// Lampiran tidak bisa diganti atau dihapus. Yang salah unggah ditambah dengan yang benar.
'use strict';
const db = require('./db');
const berkas = require('./berkas');
const { tolak, teks } = require('./bantu');
const { punya, cakupan } = require('./peran');

const MAKS_PER_JENIS = 5;
// untuk: kolom penunjuknya. hak: hak tahap yang menghasilkan dokumennya. sejak: kolom yang terisi kalau tahapnya sudah terjadi. dokumen: PDF boleh.
// Jenis tanpa hak hanya ditempel dari tindakan lain, misalnya laporan paket rusak.
const JENIS = {
  SKSH: { nama: 'Dokumen SKSH', untuk: 'hewan_id', hak: 'hewan.periksa', dokumen: true, sejak: 'sksh_nomor', belum: 'SKSH hewan ini belum terbit.' },
  FOTO_PENDATAAN: { nama: 'Foto pendataan', untuk: 'hewan_id', hak: 'hewan.catat' },
  FOTO_TERIMA: { nama: 'Foto penerimaan di RPH', untuk: 'hewan_id', hak: 'hewan.terima', sejak: 'diterima_pada', belum: 'Hewan ini belum diterima di RPH.' },
  FOTO_KEMAS: { nama: 'Foto pengemasan', untuk: 'paket_id', hak: 'paket.kemas' },
  FOTO_GUDANG: { nama: 'Foto di gudang dingin', untuk: 'paket_id', hak: 'gudang.masuk', sejak: 'masuk_pada', belum: 'Paket ini belum diterima di gudang.' },
  BUKTI_TRANSFER: { nama: 'Bukti transfer bank', untuk: 'transfer_id', hak: 'transfer.siapkan', dokumen: true, sejak: 'referensi', belum: 'Transfer ini belum disetujui.' },
  MUTASI: { nama: 'Mutasi rekening LAZ', untuk: 'transfer_id', hak: 'dana.terima', dokumen: true, sejak: 'diterima_pada', belum: 'Dana ini belum dikonfirmasi diterima.' },
  PAKET_BERMASALAH: { nama: 'Foto paket bermasalah', untuk: 'paket_id' },
  KENDALA: { nama: 'Foto kendala', untuk: 'kendala_id' },
};

async function tempel(c, u, jenis, kolom, id, b) {
  if (JENIS[jenis]?.untuk !== kolom) throw new Error(`Lampiran ${jenis} bukan untuk ${kolom}`);
  try {
    await c.query(`INSERT INTO lampiran (jenis, ${kolom}, sha256, tipe, ukuran, oleh) SELECT $1, x, $3, $4, $5, $6 FROM unnest($2::bigint[]) x`, [jenis, id, b.sha, b.tipe, b.ukuran, u.id]);
  } catch (e) {
    if (['lampiran_sekali', 'lampiran_sksh_sekali'].includes(e.constraint)) tolak(409, 'Berkas ini sudah pernah diunggah. Pakai berkas lain.');
    throw e;
  }
}
// Hak melihatnya sudah diperiksa saat objeknya dibaca.
async function untuk(kolom, id, tautBerkas) {
  if (!['hewan_id', 'paket_id', 'transfer_id', 'kendala_id'].includes(kolom)) throw new Error(kolom);
  const { rows } = await db.query(`SELECT l.jenis, l.sha256, l.tipe, l.pada, p.nama AS oleh FROM lampiran l JOIN pengguna p ON p.id = l.oleh WHERE l.${kolom} = $1 ORDER BY l.id`, [id]);
  return rows.map(({ sha256, ...x }) => ({ ...x, nama: JENIS[x.jenis].nama, sidik: sha256, tautan: tautBerkas(sha256, x.tipe) }));
}

const AMBIL = {
  hewan_id: ['SELECT h.id, h.eartag AS nomor, h.operator_id, h.sksh_nomor, h.diterima_pada, b.rph_id, b.status AS batch_status, d.laz_id, NULL AS dam FROM hewan h LEFT JOIN batch b ON b.id = h.batch_id LEFT JOIN dam d ON d.id = h.dam_id WHERE h.eartag = $1 FOR UPDATE OF h',
    (u, x) => { const { operator, rph } = cakupan(u); return (operator === null || x.operator_id === operator) && (rph === null || (x.rph_id === rph && x.batch_status === 'DISETUJUI')); }],
  paket_id: ['SELECT k.id, k.nomor, k.gudang_id, k.masuk_pada, b.rph_id, d.laz_id, d.nomor AS dam FROM paket k JOIN hewan h ON h.id = k.hewan_id JOIN batch b ON b.id = h.batch_id JOIN dam d ON d.id = k.dam_id WHERE k.nomor = $1 FOR UPDATE OF k',
    (u, x) => { const { rph, logistik } = cakupan(u); return (rph === null || x.rph_id === rph) && (logistik === null || x.gudang_id === logistik); }],
  transfer_id: ['SELECT id, nomor, bank_id, laz_id, referensi, diterima_pada, NULL AS dam FROM transfer WHERE nomor = $1 FOR UPDATE',
    (u, x) => { const { laz, bank } = cakupan(u); return (laz === null || x.laz_id === laz) && (bank === null || x.bank_id === bank); }],
};
async function unggah({ u, body, catat, denganFoto }) {
  const J = Object.hasOwn(JENIS, teks(body.jenis)) ? JENIS[body.jenis] : null;
  if (!J?.hak) tolak(422, 'Jenis lampiran tidak dikenal.');
  if (!punya(u, J.hak)) tolak(403, 'Peran Anda tidak bisa mengunggah lampiran ini.');
  if (!body.berkas) tolak(422, 'Pilih berkasnya dulu.');
  const b = J.dokumen ? berkas.bacaDokumen(body.berkas) : berkas.bacaFoto(body.berkas), [sql, milik] = AMBIL[J.untuk];
  return denganFoto([b], async (c, simpanFoto) => {
    const { rows: [x] } = await c.query(sql, [teks(body.objek).toUpperCase()]);
    if (!x || !milik(u, x)) tolak(404, 'Data yang dilampiri tidak ditemukan.', Boolean(x));
    if (J.sejak && x[J.sejak] === null) tolak(409, J.belum);
    if ((await c.query(`SELECT 1 FROM lampiran WHERE jenis = $1 AND ${J.untuk} = $2`, [body.jenis, x.id])).rowCount >= MAKS_PER_JENIS) tolak(409, `Paling banyak ${MAKS_PER_JENIS} berkas untuk ${J.nama.toLowerCase()}.`);
    await tempel(c, u, body.jenis, J.untuk, [x.id], b);
    await catat(c, { aksi: 'LAMPIRAN_DIUNGGAH', laz: x.laz_id, dam: x.dam, objek: x.nomor, data: { jenis: body.jenis, sha256: b.sha } });
    await simpanFoto();
    return { status: 201, data: { ok: true } };
  });
}

// Yang bisa dilampiri pengguna ini, per jenis: berapa yang ada, berapa yang belum punya lampiran, dan yang terbaru di antaranya.
// Lingkupnya sama dengan AMBIL: $1 LAZ, $2 bank, $3 operator, $4 RPH, $5 logistik.
const MAKS_DAFTAR = 20;
const DAFTAR = {
  hewan_id: ['x.eartag', 'd.nomor', `hewan x LEFT JOIN batch b ON b.id = x.batch_id LEFT JOIN dam d ON d.id = x.dam_id
    WHERE ($1::int IS NULL OR d.laz_id = $1) AND $2::int IS NULL AND ($3::int IS NULL OR x.operator_id = $3) AND ($4::int IS NULL OR (b.rph_id = $4 AND b.status = 'DISETUJUI')) AND $5::int IS NULL`],
  paket_id: ['x.nomor', 'h.eartag', `paket x JOIN hewan h ON h.id = x.hewan_id JOIN batch b ON b.id = h.batch_id JOIN dam d ON d.id = x.dam_id
    WHERE ($1::int IS NULL OR d.laz_id = $1) AND $2::int IS NULL AND $3::int IS NULL AND ($4::int IS NULL OR b.rph_id = $4) AND ($5::int IS NULL OR x.gudang_id = $5)`],
  transfer_id: ['x.nomor', 'x.referensi', `transfer x
    WHERE ($1::int IS NULL OR x.laz_id = $1) AND ($2::int IS NULL OR x.bank_id = $2) AND $3::int IS NULL AND $4::int IS NULL AND $5::int IS NULL`],
};
async function daftar({ u }) {
  const { laz, bank, operator, rph, logistik } = cakupan(u);
  const jenis = await Promise.all(Object.entries(JENIS).filter(([, J]) => J.hak && punya(u, J.hak)).map(async ([kode, J]) => {
    const [nomor, ket, dari] = DAFTAR[J.untuk], { rows } = await db.query(`WITH semua AS (
        SELECT x.id, ${nomor} AS objek, ${ket} AS ket, EXISTS (SELECT 1 FROM lampiran l WHERE l.${J.untuk} = x.id AND l.jenis = $6) AS sudah FROM ${dari}${J.sejak ? ` AND x.${J.sejak} IS NOT NULL` : ''})
      SELECT (SELECT count(*)::int FROM semua) AS total, (SELECT count(*)::int FROM semua WHERE NOT sudah) AS menunggu,
        coalesce((SELECT json_agg(json_build_object('objek', objek, 'ket', ket) ORDER BY id DESC) FROM (SELECT * FROM semua WHERE NOT sudah ORDER BY id DESC LIMIT ${MAKS_DAFTAR}) t), '[]') AS baris`, [laz, bank, operator, rph, logistik, kode]);
    return { kode, nama: J.nama, dokumen: Boolean(J.dokumen), ...rows[0] };
  }));
  return { data: { jenis } };
}
module.exports = { JENIS, tempel, untuk, unggah, daftar };
