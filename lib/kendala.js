// Laporan kendala dari lapangan: hewan mati, alat rusak, suhu gudang, dan sejenisnya.
// Dilihat dan ditangani di lembaga pelapornya; Kementerian dan auditor melihat semuanya. Laporan tidak mengubah status hewan atau paket.
'use strict';
const db = require('./db');
const sla = require('./sla');
const berkas = require('./berkas');
const hewan = require('./hewan');
const lampiran = require('./lampiran');
const { tolak, teks, alasan } = require('./bantu');

const PER_HALAMAN = 25;
const JENIS = ['HEWAN_SAKIT', 'HEWAN_MATI', 'HEWAN_HILANG', 'ALAT_RUSAK', 'SUHU_GUDANG', 'KENDARAAN', 'LOKASI', 'LAINNYA'];
const lintas = (u) => (['KEMENTERIAN', 'AUDITOR'].includes(u.jenis) ? null : u.lembaga_id);
const KOLOM = `k.id, k.nomor, k.jenis, k.mendesak, k.objek, k.uraian, k.waktu, k.luring, k.status, k.dilaporkan_pada, k.ditangani_pada, k.tindak_lanjut, k.dilaporkan_oleh, l.nama AS lembaga, p.nama AS pelapor, t.nama AS penangan`;
const DARI = 'FROM kendala k JOIN lembaga l ON l.id = k.lembaga_id JOIN pengguna p ON p.id = k.dilaporkan_oleh LEFT JOIN pengguna t ON t.id = k.ditangani_oleh WHERE ($1::int IS NULL OR k.lembaga_id = $1)';

async function lihat({ u, q }) {
  const hal = Math.max(1, Math.min(100000, parseInt(q.get('hal'), 10) || 1)), status = q.get('status') || null, p = [lintas(u)];
  const [{ rows: jumlah }, { rows }] = await Promise.all([
    db.query(`SELECT k.status, count(*) AS n ${DARI} GROUP BY 1`, p),
    db.query(`SELECT ${KOLOM} ${DARI} AND ($2::text IS NULL OR k.status = $2) ORDER BY (k.status = 'SELESAI'), k.mendesak DESC, k.id DESC LIMIT ${PER_HALAMAN} OFFSET $3`, [...p, status, (hal - 1) * PER_HALAMAN])]);
  const per = Object.fromEntries(jumlah.map((x) => [x.status, x.n]));
  return { data: { baris: rows.map(({ dilaporkan_oleh, ...x }) => x), jumlah: per, total: status ? per[status] ?? 0 : jumlah.reduce((a, x) => a + x.n, 0), hal, per_halaman: PER_HALAMAN } };
}
async function rincian({ u, par, tautBerkas }) {
  const { rows: [k] } = await db.query(`SELECT ${KOLOM} ${DARI} AND k.id = $2`, [lintas(u), par]);
  if (!k) tolak(404, 'Laporan tidak ditemukan.', (await db.query('SELECT 1 FROM kendala WHERE id = $1', [par])).rowCount > 0);
  const { dilaporkan_oleh, ...kendala } = k;
  return { data: { kendala, lampiran: await lampiran.untuk('kendala_id', k.id, tautBerkas) } };
}

async function laporkan({ u, body, demo, catat }) {
  if (!JENIS.includes(body.jenis)) tolak(422, 'Pilih jenis kendalanya.');
  const uraian = alasan(body.uraian, 'apa yang terjadi'), objek = teks(body.objek).toUpperCase() || null, foto = body.foto ? berkas.bacaFoto(body.foto) : null;
  if (objek && !/^[A-Z0-9][A-Z0-9-]{3,39}$/.test(objek)) tolak(422, 'Nomor terkait hanya berisi huruf, angka, dan strip.');
  const k0 = hewan.bacaKiriman({ waktu_perangkat: body.waktu_perangkat, luring: body.luring }, demo), waktu = hewan.waktuLuring(k0), luring = waktu !== null;
  return hewan.denganFoto(foto ? [foto] : [], async (c, simpanFoto) => {
    await c.query('SELECT pg_advisory_xact_lock(481451)');
    const { rows: [{ nomor }] } = await c.query("SELECT 'KDL' || right(m.tahun_h::text, 2) || '-' || lpad((count(k.id) + 1)::text, 5, '0') AS nomor FROM musim m LEFT JOIN kendala k ON starts_with(k.nomor, 'KDL' || right(m.tahun_h::text, 2)) WHERE m.aktif GROUP BY m.tahun_h");
    const { rows: [k] } = await c.query('INSERT INTO kendala (nomor, lembaga_id, jenis, mendesak, objek, uraian, waktu, luring, dilaporkan_oleh) VALUES ($1,$2,$3,$4,$5,$6, coalesce($7, now()), $8, $9) RETURNING id',
      [nomor, u.lembaga_id, body.jenis, body.mendesak === true, objek, uraian, waktu, luring, u.id]);
    if (foto) await lampiran.tempel(c, u, 'KENDALA', 'kendala_id', [k.id], foto);
    // Uraian ditulis bebas, jadi yang masuk jejak audit hanya sidiknya.
    await catat(c, { aksi: 'KENDALA_DILAPORKAN', laz: u.laz_id, objek: nomor, sesudah: 'BARU', alasan: uraian, data: { jenis: body.jenis, mendesak: body.mendesak === true, terkait: objek ?? undefined, sha256: foto?.sha, luring: luring || undefined } });
    await sla.mulai(c, { kode: 'KENDALA', objek: nomor, lembaga: u.lembaga_id, laz: u.laz_id });
    await simpanFoto();
    return { status: 201, data: { nomor } };
  });
}
async function tangani({ u, body, par, catat }) {
  const status = body.selesai === true ? 'SELESAI' : 'DITANGANI', a = alasan(body.tindak_lanjut, 'tindak lanjutnya');
  return db.transaksi(async (c) => {
    const { rows: [k] } = await c.query('SELECT * FROM kendala WHERE id = $1 FOR UPDATE', [par]);
    if (!k) tolak(404, 'Laporan tidak ditemukan.');
    if (k.lembaga_id !== u.lembaga_id) tolak(404, 'Laporan tidak ditemukan.', true);
    if (k.status === 'SELESAI') tolak(409, 'Laporan ini sudah selesai.');
    if (k.dilaporkan_oleh === u.id) tolak(403, 'Pelapor tidak boleh menutup laporannya sendiri.');
    await c.query('UPDATE kendala SET status = $2, tindak_lanjut = $3, ditangani_oleh = $4, ditangani_pada = now() WHERE id = $1', [k.id, status, a, u.id]);
    await catat(c, { aksi: status === 'SELESAI' ? 'KENDALA_SELESAI' : 'KENDALA_DITANGANI', laz: u.laz_id, objek: k.nomor, sebelum: k.status, sesudah: status, alasan: a });
    if (status === 'SELESAI') await sla.selesai(c, 'KENDALA', k.nomor);
    return { data: { ok: true } };
  });
}
module.exports = { lihat, rincian, laporkan, tangani };
