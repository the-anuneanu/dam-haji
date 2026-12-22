// Jam SLA. Mulai dan berhenti dipanggil di transaksi yang sama dengan kejadiannya, jadi tidak ada waktu yang diketik.
// Hari kerja: Senin-Jumat waktu Jakarta. Libur nasional belum diperhitungkan.
'use strict';
const db = require('./db');
const { tolak, teks } = require('./bantu');
const { cakupan } = require('./peran');

const HARI = 86400e3, WIB = 7 * 3600e3;
const tanggalWib = (t) => new Date(t.getTime() + WIB).toISOString().slice(0, 10);
const jamWib = (tanggal, jam) => new Date(Date.parse(tanggal + 'T00:00:00Z') - WIB + jam * 3600e3);
function tambahHariKerja(t, n) {
  let d = new Date(t);
  while (n > 0) { d = new Date(d.getTime() + HARI); if (![0, 6].includes(new Date(d.getTime() + WIB).getUTCDay())) n--; }
  return d;
}
function hitungBatas({ satuan, nilai }, mulai, jadwal) {
  if (satuan === 'HARI_KERJA') return tambahHariKerja(mulai, nilai);
  if (satuan === 'JAM') return new Date(mulai.getTime() + nilai * 3600e3);
  if (satuan === 'JAM_ESOK') return jamWib(tanggalWib(mulai), 24 + nilai);
  // Dana yang baru masuk setelah jadwal resmi mendapat satu hari kerja.
  return new Date(Math.max(jamWib(jadwal, 24).getTime(), tambahHariKerja(mulai, 1).getTime()));
}

async function mulai(c, { kode, objek, lembaga, laz = null }) {
  const { rows: [t] } = await c.query('SELECT satuan, nilai, (SELECT jadwal_transfer FROM musim WHERE aktif) AS jadwal FROM sla_target WHERE kode = $1', [kode]);
  const kini = new Date();
  await c.query('INSERT INTO sla_jam (kode, objek, lembaga_id, laz_id, mulai, batas) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (kode, objek) DO NOTHING',
    [kode, objek, lembaga, laz, kini, hitungBatas(t, kini, t.jadwal)]);
}
const selesai = (c, kode, objek) => c.query('UPDATE sla_jam SET selesai = now() WHERE kode = $1 AND objek = ANY ($2) AND selesai IS NULL', [kode, [].concat(objek)]);

const PAKAI = 'extract(epoch FROM (now() - s.mulai)) / nullif(extract(epoch FROM (s.batas - s.mulai)), 0)';
async function lihat({ u }) {
  const { laz, lembaga } = cakupan(u), p = [laz, lembaga], f = '($1::int IS NULL OR s.laz_id = $1) AND ($2::int IS NULL OR s.lembaga_id = $2)';
  const [{ rows: target }, { rows: jam }] = await Promise.all([
    db.query(`SELECT t.*, (SELECT jadwal_transfer FROM musim WHERE aktif) AS jadwal,
        count(s.id) FILTER (WHERE s.selesai IS NULL AND now() <= s.batas) AS berjalan,
        count(s.id) FILTER (WHERE s.selesai IS NULL AND now() <= s.batas AND ${PAKAI} >= 0.75) AS mendekati,
        count(s.id) FILTER (WHERE s.selesai IS NULL AND now() > s.batas) AS terlambat,
        count(s.id) FILTER (WHERE s.selesai <= s.batas) AS tepat, count(s.id) FILTER (WHERE s.selesai > s.batas) AS lewat
      FROM sla_target t LEFT JOIN sla_jam s ON s.kode = t.kode AND ${f} GROUP BY t.kode ORDER BY t.urut`, p),
    db.query(`SELECT t.nama, s.objek, l.nama AS lembaga, s.mulai, s.batas, round((${PAKAI} * 100)::numeric)::int AS persen
      FROM sla_jam s JOIN sla_target t ON t.kode = s.kode JOIN lembaga l ON l.id = s.lembaga_id WHERE s.selesai IS NULL AND ${f} ORDER BY s.batas, s.id LIMIT 50`, p)]);
  return { data: { target, jam } };
}
async function atur({ body, par, catat }) {
  const nilai = Number(body.nilai);
  if (!Number.isInteger(nilai) || nilai < 1) tolak(422, 'Isi target dengan bilangan bulat mulai dari 1.');
  return db.transaksi(async (c) => {
    const { rows: [t] } = await c.query('SELECT satuan, nilai FROM sla_target WHERE kode = $1 FOR UPDATE', [teks(par)]);
    if (!t) tolak(404, 'Target SLA tidak ditemukan.');
    if (t.satuan === 'JADWAL') tolak(409, 'Target ini mengikuti jadwal resmi, jadi tidak bisa diubah di sini.');
    const maks = { JAM_ESOK: 23, JAM: 168 }[t.satuan] ?? 60;
    if (nilai > maks) tolak(422, `Target paling besar ${maks}.`);
    await c.query('UPDATE sla_target SET nilai = $2 WHERE kode = $1', [par, nilai]);
    await catat(c, { aksi: 'SLA_DIUBAH', objek: par, sebelum: t.nilai, sesudah: nilai });
    return { data: { ok: true } };
  });
}
module.exports = { mulai, selesai, lihat, atur, tanggalWib, hitungBatas };
