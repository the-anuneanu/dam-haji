// Rekap pekerjaan satu hari, dibaca dari jejak audit. Petugas melihat pekerjaannya sendiri, pimpinan melihat seluruh lembaganya.
'use strict';
const db = require('./db');
const { tolak } = require('./bantu');
const { punya, PERAN } = require('./peran');
const { tanggalWib } = require('./sla');

const MAKS = 2000;
const BUKAN_PEKERJAAN = ['MASUK', 'AKSES', 'SANDI_DIGANTI', 'DATA_DIEKSPOR'];
async function harian({ u, q }) {
  const tanggal = q.get('tanggal') || tanggalWib(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal) || Number.isNaN(Date.parse(tanggal))) tolak(422, 'Pilih tanggal rekap.');
  const awal = new Date(tanggal + 'T00:00:00+07:00'), semua = punya(u, 'kendala.tangani');
  const { rows } = await db.query(`SELECT isi FROM audit WHERE lembaga_id = $1 AND isi::jsonb->>'waktu' >= $2 AND isi::jsonb->>'waktu' < $3 AND isi::jsonb->>'hasil' = 'BERHASIL'
    AND NOT (isi::jsonb->>'aksi' = ANY ($4)) AND ($5::text IS NULL OR isi::jsonb->>'aktor' = $5) ORDER BY no LIMIT ${MAKS + 1}`,
  [u.lembaga_id, awal.toISOString(), new Date(awal.getTime() + 86400e3).toISOString(), BUKAN_PEKERJAAN, semua ? null : u.username]);
  const baris = rows.slice(0, MAKS).map((r) => { const i = JSON.parse(r.isi); return { waktu: i.waktu, aksi: i.aksi, objek: i.objek, dam: i.dam, aktor: i.aktor, peran: PERAN[i.peran]?.nama ?? null, sesudah: i.sesudah ?? null, luring: i.data?.luring === true }; });
  return { data: { tanggal, lembaga: u.lembaga_nama, semua, terpotong: rows.length > MAKS, baris } };
}
module.exports = { harian };
