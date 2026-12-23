// Hewan dari pendataan sampai bukti penyembelihan sah: SKSH, alokasi ke nomor DAM, penerimaan di RPH, penyembelihan, dan karkas.
// Bukti yang tidak punya foto atau GPS otomatis ditahan. DAM baru berstatus DISEMBELIH setelah buktinya disahkan pengawas mutu.
// Hasil di sini memuat nomor DAM, tetapi tidak pernah nama, nomor porsi, atau data jemaah lain.
'use strict';
const db = require('./db');
const sla = require('./sla');
const berkas = require('./berkas');
const { tolak, teks, wajib, alasan } = require('./bantu');
const { cakupan } = require('./peran');
const lampiran = require('./lampiran');

const PER_HALAMAN = 25, MAKS_SEKALI = 200, MAKS_BATCH = 500, MAKS_KIRIMAN = 10;
const BOBOT_MIN = 25; // kg, dokumen teknis: domba 25-27 kg per ekor
const AKURASI_MAKS = 500; // meter; lokasi yang lebih kasar dari ini tidak membuktikan tempatnya
const TANPA_BATAS = 1e6;

const nomorEartag = (v) => wajib(teks(v).toUpperCase(), /^[A-Z0-9][A-Z0-9-]{3,19}$/, 'Eartag terdiri dari 4 sampai 20 huruf, angka, atau strip.');
function bilangan(v, maks, pesan) {
  const x = typeof v === 'string' && /^\s*\d{1,3}([.,]\d)?\s*$/.test(v) ? Number(v.replace(',', '.')) : v;
  return typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= maks ? Math.round(x * 10) / 10 : tolak(422, pesan);
}
const isian = (v, min, maks, pesan) => { const t = teks(v).replace(/\s+/g, ' '); return t.length >= min && t.length <= maks ? t : tolak(422, pesan); };

/* ---------- cakupan ---------- */
const DARI = `FROM hewan h JOIN lembaga o ON o.id = h.operator_id LEFT JOIN batch b ON b.id = h.batch_id LEFT JOIN lembaga r ON r.id = b.rph_id
  LEFT JOIN dam d ON d.id = h.dam_id LEFT JOIN laz l ON l.id = d.laz_id LEFT JOIN penyembelihan s ON s.hewan_id = h.id LEFT JOIN pengguna j ON j.id = s.juleha_id LEFT JOIN mitra mp ON mp.id = h.mitra_id`;
// LAZ dan RPH baru melihat hewan setelah alokasinya disetujui.
const LINGKUP = `($1::int IS NULL OR (d.laz_id = $1 AND b.status = 'DISETUJUI')) AND ($2::int IS NULL OR (b.rph_id = $2 AND b.status = 'DISETUJUI')) AND ($3::int IS NULL OR h.operator_id = $3)`;
const pLingkup = (u, q) => {
  const { laz, rph, operator } = cakupan(u), saring = q?.get('laz');
  return [laz ?? (/^\d{1,2}$/.test(saring || '') ? Number(saring) : null), rph, operator];
};
const KOLOM = `h.eartag, h.jenis, h.umur_bulan, h.bobot_awal::float8, h.asal_nama, h.asal_daerah, h.status, h.dicatat_pada, h.sksh_nomor, h.sksh_pada, h.bobot_terima::float8, h.diterima_pada, h.antemortem_pada,
  h.alasan_tolak, h.karkas_kg::float8, h.karkas_pada, o.nama AS operator, b.nomor AS batch, b.jadwal, b.status AS batch_status, b.diputus_pada AS dialokasikan_pada, r.nama AS rph, d.nomor AS dam, l.nama AS laz,
  s.waktu, s.luring, s.status AS bukti, s.kurang, s.catatan, j.nama AS juleha, mp.nomor AS mitra`;

async function kunci(c, u, eartag) {
  const { rows: [h] } = await c.query(`SELECT h.*, h.bobot_terima::float8 AS bobot_terima, b.nomor AS batch, b.rph_id, b.status AS batch_status, d.nomor AS dam, d.laz_id, d.status AS dam_status
    FROM hewan h LEFT JOIN batch b ON b.id = h.batch_id LEFT JOIN dam d ON d.id = h.dam_id WHERE h.eartag = $1 FOR UPDATE OF h`, [nomorEartag(eartag)]);
  const { rph, operator } = cakupan(u);
  if (!h) tolak(404, 'Eartag tidak ditemukan.');
  if ((operator !== null && h.operator_id !== operator) || (rph !== null && (h.rph_id !== rph || h.batch_status !== 'DISETUJUI'))) tolak(404, 'Eartag tidak ditemukan.', true);
  return h;
}
const harus = (h, status, pesan) => { if (h.status !== status) tolak(409, pesan); };

/* ---------- pendataan dan SKSH ---------- */
// Hewan hanya boleh berasal dari peternak yang sudah ditetapkan sebagai mitra.
async function mitraAktif(c, nomor) {
  const { rows: [m] } = await c.query("SELECT id, nama_usaha, kab_kota FROM mitra WHERE nomor = $1 AND status = 'AKTIF'", [nomor]);
  return m ?? tolak(409, `${nomor} bukan mitra peternak yang aktif.`);
}
async function lihat({ u, q }) {
  const hal = Math.max(1, Math.min(100000, parseInt(q.get('hal'), 10) || 1));
  const cari = teks(q.get('q')).slice(0, 40).replace(/[\\%_]/g, '\\$&');
  const p = [...pLingkup(u, q), cari ? `%${cari}%` : null, q.get('batch') || null], status = q.get('status') || null, bukti = q.get('bukti') || null;
  const syarat = `${LINGKUP} AND ($4::text IS NULL OR h.eartag ILIKE $4 OR d.nomor ILIKE $4) AND ($5::text IS NULL OR b.nomor = $5)`;
  const [{ rows: jumlah }, { rows }] = await Promise.all([
    db.query(`SELECT h.status, s.status AS bukti, count(*) AS n ${DARI} WHERE ${syarat} GROUP BY 1, 2`, p),
    db.query(`SELECT ${KOLOM} ${DARI} WHERE ${syarat} AND ($6::text IS NULL OR h.status = $6) AND ($7::text IS NULL OR s.status = $7) ORDER BY s.waktu DESC NULLS LAST, h.id DESC LIMIT ${PER_HALAMAN} OFFSET $8`, [...p, status, bukti, (hal - 1) * PER_HALAMAN])]);
  const per = { status: {}, bukti: {} };
  for (const x of jumlah) { per.status[x.status] = (per.status[x.status] ?? 0) + x.n; if (x.bukti) per.bukti[x.bukti] = (per.bukti[x.bukti] ?? 0) + x.n; }
  const total = jumlah.filter((x) => (!status || x.status === status) && (!bukti || x.bukti === bukti)).reduce((a, x) => a + x.n, 0);
  return { data: { baris: rows, jumlah: per, total, hal, per_halaman: PER_HALAMAN, bobot_min: BOBOT_MIN } };
}

async function catatHewan({ u, body, catatBanyak }) {
  const mitra = wajib(teks(body.mitra).toUpperCase(), /^MTR-\d{5,}$/, 'Pilih mitra peternak asal hewan.');
  if (!['DOMBA', 'KAMBING'].includes(body.jenis)) tolak(422, 'Pilih jenis ternak.');
  const umur = Number(body.umur_bulan);
  if (!Number.isInteger(umur) || umur < 1 || umur > 180) tolak(422, 'Isi umur ternak dalam bulan.');
  if (!Array.isArray(body.ekor) || !body.ekor.length || body.ekor.length > MAKS_SEKALI) tolak(422, `Isi 1 sampai ${MAKS_SEKALI} eartag sekali simpan.`);
  const ekor = body.ekor.map((x, i) => {
    const eartag = teks(x?.eartag).toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9-]{3,19}$/.test(eartag)) tolak(422, `Baris ${i + 1}: eartag terdiri dari 4 sampai 20 huruf, angka, atau strip.`);
    return { eartag, bobot: bilangan(x.bobot, 200, `Baris ${i + 1} (${eartag}): isi bobotnya dalam kg.`) };
  });
  const ganda = ekor.find((x, i) => ekor.findIndex((y) => y.eartag === x.eartag) !== i);
  if (ganda) tolak(422, `Eartag ${ganda.eartag} ditulis dua kali.`);
  return db.transaksi(async (c) => {
    const m = await mitraAktif(c, mitra);
    const { rows } = await c.query(`INSERT INTO hewan (eartag, operator_id, jenis, umur_bulan, bobot_awal, asal_nama, asal_daerah, dicatat_oleh, mitra_id)
      SELECT x.eartag, $3, $4, $5, x.bobot, $6, $7, $8, $9 FROM unnest($1::text[], $2::numeric[]) AS x (eartag, bobot) ON CONFLICT (eartag) DO NOTHING RETURNING eartag`,
    [ekor.map((x) => x.eartag), ekor.map((x) => x.bobot), u.lembaga_id, body.jenis, umur, m.nama_usaha, m.kab_kota, u.id, m.id]);
    if (rows.length !== ekor.length) { const baru = new Set(rows.map((r) => r.eartag)); tolak(409, `Eartag ini sudah terdaftar: ${ekor.filter((x) => !baru.has(x.eartag)).slice(0, 5).map((x) => x.eartag).join(', ')}.`); }
    await catatBanyak(c, ekor.map((x) => ({ aksi: 'HEWAN_DICATAT', objek: x.eartag, sesudah: 'TERDAFTAR', data: { jenis: body.jenis, bobot: x.bobot, mitra } })));
    const { rows: [dokter] } = await c.query("SELECT id FROM lembaga WHERE jenis = 'DOKTER_HEWAN' AND aktif ORDER BY id LIMIT 1");
    if (dokter) for (const x of ekor) await sla.mulai(c, { kode: 'SKSH', objek: x.eartag, lembaga: dokter.id });
    return { status: 201, data: { jumlah: ekor.length } };
  });
}

async function periksaSksh({ u, body, catatBanyak }) {
  if (!Array.isArray(body.eartag) || !body.eartag.length || body.eartag.length > MAKS_SEKALI) tolak(422, 'Pilih hewan yang diperiksa.');
  const eartag = [...new Set(body.eartag.map(nomorEartag))], sehat = body.sehat === true;
  const nomor = sehat ? isian(body.nomor, 3, 60, 'Isi nomor SKSH.') : null, a = sehat ? null : alasan(body.alasan, 'alasan penolakan');
  const dokumen = sehat && body.dokumen ? berkas.bacaDokumen(body.dokumen) : null;
  return denganFoto(dokumen ? [dokumen] : [], async (c, simpanFoto) => {
    const { rows } = await c.query("SELECT id, eartag, dicatat_oleh FROM hewan WHERE eartag = ANY ($1) AND status = 'TERDAFTAR' ORDER BY id FOR UPDATE", [eartag]);
    if (rows.length !== eartag.length) tolak(409, 'Sebagian hewan sudah diperiksa. Muat ulang halaman.');
    if (rows.some((h) => h.dicatat_oleh === u.id)) tolak(403, 'Pencatat hewan tidak boleh menerbitkan SKSH-nya sendiri.');
    const status = sehat ? 'SEHAT' : 'TIDAK_SEHAT';
    await c.query('UPDATE hewan SET status = $2, sksh_nomor = $3, sksh_oleh = $4, sksh_pada = now(), alasan_tolak = $5 WHERE id = ANY ($1)', [rows.map((h) => h.id), status, nomor, u.id, a]);
    await catatBanyak(c, rows.map((h) => ({ aksi: sehat ? 'SKSH_TERBIT' : 'SKSH_DITOLAK', objek: h.eartag, sebelum: 'TERDAFTAR', sesudah: status, alasan: a, data: sehat ? { sksh: nomor, sha256: dokumen?.sha } : {} })));
    if (dokumen) await lampiran.tempel(c, u, 'SKSH', 'hewan_id', rows.map((h) => h.id), dokumen);
    await sla.selesai(c, 'SKSH', eartag);
    await simpanFoto();
    return { data: { jumlah: rows.length } };
  });
}

/* ---------- alokasi ke nomor DAM ---------- */
// DANA_SAH: dananya sudah disahkan pimpinan LAZ dan belum punya hewan yang berlaku.
const DANA_SAH = `FROM dam d JOIN pembayaran p ON p.dam_id = d.id JOIN transfer t ON t.id = p.transfer_id AND t.status = 'DISAHKAN'
  WHERE d.status = 'DANA_DITERUSKAN' AND NOT EXISTS (SELECT 1 FROM hewan h WHERE h.dam_id = d.id AND h.status <> 'DITOLAK_RPH')`;
// Siap dialokasikan: peternaknya juga sudah ditetapkan Kementerian dan menyanggupi. $1 selalu operatornya.
const DAM_SIAP = `${DANA_SAH} AND EXISTS (SELECT 1 FROM penugasan_dam a JOIN penugasan g ON g.id = a.penugasan_id WHERE a.dam_id = d.id AND a.aktif AND g.status = 'DISANGGUPI' AND ($1::int IS NULL OR g.operator_id = $1))`;
const MITRA_DAM = '(SELECT g.mitra_id FROM penugasan_dam a JOIN penugasan g ON g.id = a.penugasan_id WHERE a.dam_id = d.id AND a.aktif)';
async function lihatBatch({ u }) {
  const { laz, rph, operator } = cakupan(u);
  const [{ rows: batch }, { rows: siap }, { rows: [stok] }, { rows: daftarRph }, { rows: [total] }] = await Promise.all([
    db.query(`SELECT b.nomor, b.jadwal, b.jumlah, b.status, b.alasan_tolak, b.disusun_pada, b.diputus_pada, r.nama AS rph, l.nama AS laz, p1.nama AS penyusun, p2.nama AS pemutus,
        count(h.id) FILTER (WHERE h.diterima_pada IS NOT NULL) AS diterima, count(h.id) FILTER (WHERE h.status = 'DITOLAK_RPH') AS ditolak, count(s.id) AS disembelih, count(s.id) FILTER (WHERE s.status = 'SAH') AS sah, count(s.id) FILTER (WHERE s.status IN ('DITAHAN', 'DIKEMBALIKAN')) AS ditahan
      FROM batch b JOIN lembaga r ON r.id = b.rph_id JOIN laz l ON l.id = b.laz_id JOIN pengguna p1 ON p1.id = b.disusun_oleh LEFT JOIN pengguna p2 ON p2.id = b.diputus_oleh
        LEFT JOIN hewan h ON h.batch_id = b.id LEFT JOIN penyembelihan s ON s.hewan_id = h.id
      WHERE ($1::int IS NULL OR (b.laz_id = $1 AND b.status = 'DISETUJUI')) AND ($2::int IS NULL OR (b.rph_id = $2 AND b.status = 'DISETUJUI')) AND ($3::int IS NULL OR b.operator_id = $3)
      GROUP BY b.id, r.nama, l.nama, p1.nama, p2.nama ORDER BY (b.status = 'DIAJUKAN') DESC, b.id DESC LIMIT 100`, [laz, rph, operator]),
    rph !== null ? { rows: [] } : // pasangan: nomor DAM yang peternaknya sudah punya hewan ber-SKSH, jadi bisa langsung dialokasikan.
    db.query(`SELECT x.laz_id, l.nama AS laz, sum(x.n)::int AS jumlah, sum(least(x.n, coalesce(s.n, 0)))::int AS pasangan
      FROM (SELECT d.laz_id, ${MITRA_DAM} AS mitra_id, count(*) AS n ${DAM_SIAP} AND ($2::int IS NULL OR d.laz_id = $2) GROUP BY 1, 2) x JOIN laz l ON l.id = x.laz_id
        LEFT JOIN (SELECT mitra_id, count(*) AS n FROM hewan WHERE status = 'SEHAT' AND ($1::int IS NULL OR operator_id = $1) GROUP BY 1) s ON s.mitra_id = x.mitra_id GROUP BY 1, 2 ORDER BY 1`, [operator, laz]),
    db.query("SELECT count(*) AS n FROM hewan WHERE status = 'SEHAT' AND ($1::int IS NULL OR operator_id = $1)", [operator]),
    operator === null ? { rows: [] } : db.query("SELECT id, nama FROM lembaga WHERE jenis = 'RPH' AND aktif ORDER BY id"),
    // Total dari semua batch, bukan hanya 100 yang ditampilkan.
    db.query(`SELECT count(DISTINCT b.id) FILTER (WHERE b.status = 'DIAJUKAN') AS diajukan, count(DISTINCT b.id) FILTER (WHERE b.status = 'DISETUJUI') AS disetujui, count(h.id) FILTER (WHERE b.status = 'DISETUJUI') AS hewan,
        count(s.id) AS disembelih, count(s.id) FILTER (WHERE s.status = 'SAH') AS sah, count(s.id) FILTER (WHERE s.status IN ('DITAHAN', 'DIKEMBALIKAN')) AS ditahan
      FROM batch b LEFT JOIN hewan h ON h.batch_id = b.id LEFT JOIN penyembelihan s ON s.hewan_id = h.id
      WHERE ($1::int IS NULL OR (b.laz_id = $1 AND b.status = 'DISETUJUI')) AND ($2::int IS NULL OR (b.rph_id = $2 AND b.status = 'DISETUJUI')) AND ($3::int IS NULL OR b.operator_id = $3)`, [laz, rph, operator])]);
  return { data: { batch, total, siap, stok_sehat: laz === null && rph === null ? stok.n : null, rph: daftarRph } };
}

// hanya: nomor DAM dan hewan tertentu, dipakai lib/simulasi.js. Tidak bisa diisi dari permintaan.
async function ajukanBatch({ u, body, catat, hanya = {} }) {
  const laz = Number(body.laz_id), rph = Number(body.rph_id), jumlah = Number(body.jumlah), jadwal = wajib(teks(body.jadwal), /^\d{4}-\d{2}-\d{2}$/, 'Isi jadwal penyembelihan.');
  if (!Number.isInteger(laz) || laz < 1 || laz > 32767) tolak(422, 'Pilih LAZ.');
  if (!Number.isInteger(rph) || rph < 1 || rph > 32767) tolak(422, 'Pilih RPH.');
  if (!Number.isInteger(jumlah) || jumlah < 1 || jumlah > MAKS_BATCH) tolak(422, `Isi jumlah hewan, 1 sampai ${MAKS_BATCH} ekor.`);
  if (Number.isNaN(Date.parse(jadwal)) || new Date(jadwal).toISOString().slice(0, 10) !== jadwal) tolak(422, 'Tanggal jadwal tidak sah.');
  if (jadwal < sla.tanggalWib(new Date())) tolak(422, 'Jadwal penyembelihan sudah lewat.');
  return db.transaksi(async (c) => {
    // Baris musim lebih dulu dikunci, jadi nomor DAM dan hewan yang sama tidak bisa terpakai di dua batch.
    await c.query('SELECT 1 FROM musim WHERE aktif FOR UPDATE');
    const { rows: [r] } = await c.query("SELECT id, kode FROM lembaga WHERE id = $1 AND jenis = 'RPH' AND aktif", [rph]);
    if (!r) tolak(422, 'Pilih RPH.');
    // Setiap nomor DAM hanya dipasangkan dengan hewan dari peternak yang ditugaskan untuknya. Yang mendaftar lebih dulu didahulukan.
    const { rows: pasangan } = await c.query(`WITH siap AS (SELECT d.id, ${MITRA_DAM} AS mitra_id ${DAM_SIAP} AND d.laz_id = $2 AND ($3::bigint IS NULL OR d.id = $3)),
        x AS (SELECT id, mitra_id, row_number() OVER (PARTITION BY mitra_id ORDER BY id) AS urut FROM siap),
        y AS (SELECT id, mitra_id, row_number() OVER (PARTITION BY mitra_id ORDER BY id) AS urut FROM hewan WHERE status = 'SEHAT' AND operator_id = $1 AND ($4::text IS NULL OR eartag = $4))
      SELECT x.id AS dam, y.id AS hewan, (SELECT count(*) FROM siap) AS siap FROM x LEFT JOIN y USING (mitra_id, urut) ORDER BY (y.id IS NULL), x.id LIMIT $5`, [u.lembaga_id, laz, hanya.dam ?? null, hanya.eartag ?? null, jumlah]);
    const siap = pasangan[0]?.siap ?? 0, cocok = pasangan.filter((x) => x.hewan !== null);
    if (siap < jumlah) tolak(409, siap ? `Baru ${siap} nomor DAM di LAZ ini yang siap dialokasikan.` : 'Belum ada nomor DAM di LAZ ini yang peternaknya sudah ditetapkan dan menyanggupi.');
    if (cocok.length < jumlah) tolak(409, `Baru ${cocok.length} hewan ber-SKSH dari peternak yang ditugaskan untuk nomor DAM ini.`);
    const awalan = `${r.kode}-${jadwal.slice(2).replaceAll('-', '')}-`;
    const { rows: [{ n }] } = await c.query('SELECT count(*) AS n FROM batch WHERE starts_with(nomor, $1)', [awalan]);
    const nomor = awalan + String(n + 1).padStart(2, '0');
    const { rows: [b] } = await c.query('INSERT INTO batch (nomor, operator_id, rph_id, laz_id, jadwal, jumlah, disusun_oleh) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id', [nomor, u.lembaga_id, rph, laz, jadwal, jumlah, u.id]);
    const { rowCount } = await c.query("UPDATE hewan h SET status = 'DIAJUKAN', batch_id = $1, dam_id = x.dam FROM unnest($2::bigint[], $3::bigint[]) AS x (hewan, dam) WHERE h.id = x.hewan AND h.status = 'SEHAT'", [b.id, cocok.map((x) => x.hewan), cocok.map((x) => x.dam)]);
    if (rowCount !== jumlah) tolak(409, 'Sebagian hewan baru saja berubah statusnya. Coba lagi.');
    await catat(c, { aksi: 'ALOKASI_DIAJUKAN', laz, objek: nomor, sesudah: 'DIAJUKAN', data: { jumlah, jadwal } });
    return { status: 201, data: { nomor, jumlah } };
  });
}

async function putuskanBatch({ u, body, par, catat, catatBanyak }) {
  const setuju = body.setuju === true, a = setuju ? null : alasan(body.alasan, 'alasan penolakan');
  return db.transaksi(async (c) => {
    const { rows: [b] } = await c.query('SELECT * FROM batch WHERE nomor = $1 FOR UPDATE', [par]);
    if (!b) tolak(404, 'Batch tidak ditemukan.');
    if (b.operator_id !== u.lembaga_id) tolak(404, 'Batch tidak ditemukan.', true);
    if (b.status !== 'DIAJUKAN') tolak(409, 'Batch ini sudah diputuskan. Muat ulang halaman.');
    if (b.disusun_oleh === u.id) tolak(403, 'Penyusun alokasi tidak boleh menyetujuinya sendiri.');
    await c.query('UPDATE batch SET status = $2, diputus_oleh = $3, diputus_pada = now(), alasan_tolak = $4 WHERE id = $1', [b.id, setuju ? 'DISETUJUI' : 'DITOLAK', u.id, a]);
    if (!setuju) {
      await c.query("UPDATE hewan SET status = 'SEHAT', batch_id = NULL, dam_id = NULL WHERE batch_id = $1", [b.id]);
      await catat(c, { aksi: 'ALOKASI_DITOLAK', laz: b.laz_id, objek: par, sebelum: 'DIAJUKAN', sesudah: 'DITOLAK', alasan: a });
      return { data: { ok: true } };
    }
    const { rows } = await c.query("UPDATE hewan h SET status = 'DIALOKASIKAN' FROM dam d WHERE d.id = h.dam_id AND h.batch_id = $1 RETURNING h.eartag, d.id AS dam_id, d.nomor", [b.id]);
    const ubah = await c.query("UPDATE dam SET status = 'HEWAN_DIALOKASIKAN' WHERE id = ANY ($1) AND status = 'DANA_DITERUSKAN'", [rows.map((r) => r.dam_id)]);
    if (rows.length !== b.jumlah || ubah.rowCount !== b.jumlah) throw new Error(`Batch ${par}: ${rows.length} hewan dan ${ubah.rowCount} DAM dari ${b.jumlah}`);
    await catatBanyak(c, [
      { aksi: 'ALOKASI_DISETUJUI', laz: b.laz_id, objek: par, sebelum: 'DIAJUKAN', sesudah: 'DISETUJUI', data: { jumlah: b.jumlah, jadwal: b.jadwal } },
      ...rows.sort((x, y) => (x.nomor < y.nomor ? -1 : 1)).map((r) => ({ aksi: 'HEWAN_DIALOKASIKAN', laz: b.laz_id, dam: r.nomor, objek: r.eartag, sebelum: 'DANA_DITERUSKAN', sesudah: 'HEWAN_DIALOKASIKAN', data: { batch: par } }))]);
    return { data: { ok: true } };
  });
}

/* ---------- di RPH ---------- */
async function terima({ u, body, par, catat }) {
  const bobot = bilangan(body.bobot, 200, 'Isi bobot hidup dalam kg, misalnya 25,5.');
  return db.transaksi(async (c) => {
    const h = await kunci(c, u, par);
    harus(h, 'DIALOKASIKAN', 'Hewan ini sudah diterima di RPH.');
    await c.query("UPDATE hewan SET status = 'DITERIMA', bobot_terima = $2, diterima_oleh = $3, diterima_pada = now() WHERE id = $1", [h.id, bobot, u.id]);
    await catat(c, { aksi: 'HEWAN_DITERIMA', laz: h.laz_id, objek: h.eartag, sebelum: h.status, sesudah: 'DITERIMA', data: { bobot, batch: h.batch } });
    return { data: { ok: true, kurang_bobot: bobot < BOBOT_MIN } };
  });
}
async function antemortem({ u, body, par, catat }) {
  const layak = body.layak === true, a = layak ? null : alasan(body.alasan, 'alasan penolakan');
  return db.transaksi(async (c) => {
    const h = await kunci(c, u, par);
    harus(h, 'DITERIMA', 'Hewan ini belum diterima di RPH, atau sudah diperiksa.');
    if (layak && h.bobot_terima < BOBOT_MIN) tolak(409, `Bobotnya ${String(h.bobot_terima).replace('.', ',')} kg, di bawah standar ${BOBOT_MIN} kg. Hewan ini harus ditolak dan diganti.`);
    await c.query('UPDATE hewan SET status = $2, antemortem_oleh = $3, antemortem_pada = now(), alasan_tolak = $4 WHERE id = $1', [h.id, layak ? 'LAYAK' : 'DITOLAK_RPH', u.id, a]);
    if (layak) await catat(c, { aksi: 'HEWAN_LAYAK', laz: h.laz_id, objek: h.eartag, sebelum: h.status, sesudah: 'LAYAK' });
    else {
      // Nomor DAM-nya kembali menunggu hewan pengganti.
      const { rowCount } = await c.query("UPDATE dam SET status = 'DANA_DITERUSKAN' WHERE id = $1 AND status = 'HEWAN_DIALOKASIKAN'", [h.dam_id]);
      if (!rowCount) throw new Error(`DAM ${h.dam} tidak berstatus hewan dialokasikan`);
      await catat(c, { aksi: 'HEWAN_DITOLAK_RPH', laz: h.laz_id, dam: h.dam, objek: h.eartag, sebelum: 'HEWAN_DIALOKASIKAN', sesudah: 'DANA_DITERUSKAN', alasan: a });
    }
    return { data: { ok: true } };
  });
}

// Isi satu kiriman bukti. Foto dan GPS boleh tidak ada: kejadiannya tetap tercatat, tetapi buktinya ditahan.
function bacaKiriman(body, demo) {
  const contoh = body.contoh === true;
  if (contoh && !demo) tolak(422, 'Foto dan lokasi contoh hanya bisa dipakai di mode demo.');
  const foto = body.foto ? berkas.bacaFoto(body.foto) : null;
  let lokasi = null;
  if (body.lokasi) {
    const { lat, lng, akurasi } = body.lokasi;
    if (![lat, lng, akurasi].every(Number.isFinite) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || akurasi < 0) tolak(422, 'Lokasi GPS tidak terbaca. Ambil ulang lokasinya.');
    lokasi = { lat, lng, akurasi: Math.min(Math.round(akurasi), TANPA_BATAS) };
  }
  const w = new Date(typeof body.waktu_perangkat === 'string' ? body.waktu_perangkat : NaN);
  return { foto, lokasi, contoh, luring: body.luring === true, waktu: Number.isNaN(w.getTime()) || Math.abs(w - Date.now()) > 3650 * 86400e3 ? null : w };
}
// Waktu kejadian yang direkam tanpa sinyal diambil dari jam ponsel, selama masuk akal: tidak di masa depan, tidak lebih dari 3 hari lalu,
// dan tidak mendahului langkah sebelumnya. Selain itu null, dan yang dipakai jam server.
const LURING_MAKS = 72 * 3600e3;
const waktuLuring = (k, sejak) => (k.luring && k.waktu && k.waktu <= Date.now() + 120e3 && Date.now() - k.waktu <= LURING_MAKS && (!sejak || k.waktu >= sejak) ? new Date(Math.min(k.waktu, Date.now())) : null);
async function simpanKiriman(c, u, id, k) {
  try {
    await c.query('INSERT INTO bukti (penyembelihan_id, sha256, ukuran, lat, lng, akurasi_m, waktu_perangkat, oleh, contoh, luring) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [id, k.foto?.sha, k.foto?.ukuran, k.lokasi?.lat, k.lokasi?.lng, k.lokasi?.akurasi, k.waktu, u.id, k.contoh, k.luring]);
  } catch (e) {
    if (e.constraint === 'bukti_sha256_key') tolak(409, 'Foto ini sudah pernah dipakai sebagai bukti. Ambil foto baru.');
    throw e;
  }
}
// Kelengkapan dihitung dari kiriman setelah pengembalian terakhir, jadi bukti yang dikembalikan harus diambil ulang.
async function kelengkapan(c, id) {
  const { rows: [x] } = await c.query(`SELECT coalesce(bool_or(k.sha256 IS NOT NULL), false) AS foto, coalesce(bool_or(k.akurasi_m <= ${AKURASI_MAKS}), false) AS gps
    FROM penyembelihan s LEFT JOIN bukti k ON k.penyembelihan_id = s.id AND k.pada > coalesce(s.diperiksa_pada, '-infinity') WHERE s.id = $1`, [id]);
  return [...(x.foto ? [] : ['FOTO']), ...(x.gps ? [] : ['GPS'])];
}
const dataKiriman = (k, kurang) => ({ kurang, sha256: k.foto?.sha, gps: k.lokasi && [k.lokasi.lat, k.lokasi.lng, k.lokasi.akurasi], waktu_perangkat: k.waktu?.toISOString(), contoh: k.contoh || undefined, luring: k.luring || undefined });
const tutupSla = (c, kode, eartag) => c.query("UPDATE sla_jam SET selesai = now() WHERE kode = $1 AND split_part(objek, '/', 1) = $2 AND selesai IS NULL", [kode, eartag]);
// Jam yang sesuai dengan status bukti sekarang. Kiriman ke-n membuka jam baru, sehingga bukti yang berulang dihitung satu per satu.
async function aturSla(c, h, status, id) {
  const { rows: [{ n }] } = await c.query('SELECT count(*) AS n FROM bukti WHERE penyembelihan_id = $1', [id]);
  const menunggu = status === 'MENUNGGU', perlu = ['DITAHAN', 'DIKEMBALIKAN'].includes(status);
  if (!menunggu) await tutupSla(c, 'PENGESAHAN_BUKTI', h.eartag);
  if (!perlu) await tutupSla(c, 'PERBAIKAN_BUKTI', h.eartag);
  if (menunggu) await sla.mulai(c, { kode: 'PENGESAHAN_BUKTI', objek: `${h.eartag}/${n}`, lembaga: h.rph_id, laz: h.laz_id });
  if (perlu && !(await c.query("SELECT 1 FROM sla_jam WHERE kode = 'PERBAIKAN_BUKTI' AND split_part(objek, '/', 1) = $1 AND selesai IS NULL", [h.eartag])).rowCount)
    await sla.mulai(c, { kode: 'PERBAIKAN_BUKTI', objek: `${h.eartag}/${n}`, lembaga: h.rph_id, laz: h.laz_id });
}
// Foto ditulis ke disk sebelum commit. Jika transaksinya batal, berkas yang baru ditulis ikut dihapus.
async function denganFoto(foto, fn) {
  const batal = [];
  try {
    return await db.transaksi(async (c) => { const h = await fn(c, async () => { for (const f of foto) batal.push(await berkas.simpan(f)); }); return h; });
  } catch (e) { for (const b of batal) await b(); throw e; }
}

async function sembelih({ u, body, par, demo, catat }) {
  const k = bacaKiriman(body, demo);
  return denganFoto(k.foto ? [k.foto] : [], async (c, simpanFoto) => {
    const h = await kunci(c, u, par), waktu = waktuLuring(k, h.antemortem_pada);
    harus(h, 'LAYAK', h.status === 'DISEMBELIH' ? 'Penyembelihan hewan ini sudah tercatat.' : 'Hewan ini belum dinyatakan layak oleh dokter hewan.');
    const { rows: [s] } = await c.query("INSERT INTO penyembelihan (hewan_id, dam_id, rph_id, juleha_id, status, kurang, waktu, luring) VALUES ($1,$2,$3,$4,'DITAHAN','{FOTO,GPS}', coalesce($5, now()), $6) RETURNING id, waktu", [h.id, h.dam_id, h.rph_id, u.id, waktu, waktu !== null]);
    await simpanKiriman(c, u, s.id, k);
    const kurang = await kelengkapan(c, s.id), status = kurang.length ? 'DITAHAN' : 'MENUNGGU';
    await c.query('UPDATE penyembelihan SET status = $2, kurang = $3 WHERE id = $1', [s.id, status, kurang]);
    await c.query("UPDATE hewan SET status = 'DISEMBELIH' WHERE id = $1", [h.id]);
    await catat(c, { aksi: 'PENYEMBELIHAN_DICATAT', laz: h.laz_id, dam: h.dam, objek: h.eartag, sesudah: status, data: dataKiriman(k, kurang) });
    await aturSla(c, h, status, s.id);
    await simpanFoto();
    return { status: 201, data: { status, kurang } };
  });
}
async function kunciBukti(c, h) {
  const { rows: [s] } = await c.query('SELECT * FROM penyembelihan WHERE hewan_id = $1 FOR UPDATE', [h.id]);
  return s ?? tolak(409, 'Penyembelihan hewan ini belum tercatat.');
}
async function lengkapi({ u, body, par, demo, catat }) {
  const k = bacaKiriman(body, demo);
  if (!k.foto && !k.lokasi) tolak(422, 'Tambahkan foto atau lokasi GPS.');
  return denganFoto(k.foto ? [k.foto] : [], async (c, simpanFoto) => {
    const h = await kunci(c, u, par), s = await kunciBukti(c, h);
    if (!['DITAHAN', 'DIKEMBALIKAN'].includes(s.status)) tolak(409, 'Bukti ini sudah lengkap.');
    if ((await c.query('SELECT 1 FROM bukti WHERE penyembelihan_id = $1', [s.id])).rowCount >= MAKS_KIRIMAN) tolak(409, 'Kiriman bukti untuk hewan ini sudah terlalu banyak. Hubungi pengawas mutu.');
    await simpanKiriman(c, u, s.id, k);
    const kurang = await kelengkapan(c, s.id), status = kurang.length ? 'DITAHAN' : 'MENUNGGU';
    await c.query('UPDATE penyembelihan SET status = $2, kurang = $3 WHERE id = $1', [s.id, status, kurang]);
    await catat(c, { aksi: 'BUKTI_DILENGKAPI', laz: h.laz_id, dam: h.dam, objek: h.eartag, sebelum: s.status, sesudah: status, data: dataKiriman(k, kurang) });
    await aturSla(c, h, status, s.id);
    await simpanFoto();
    return { data: { status, kurang } };
  });
}
async function putuskanBukti({ u, body, par, catat }) {
  const sah = body.sah === true, a = sah ? null : alasan(body.alasan, 'alasan pengembalian');
  return db.transaksi(async (c) => {
    const h = await kunci(c, u, par), s = await kunciBukti(c, h);
    if (s.status === 'DITAHAN') tolak(409, 'Bukti ini belum lengkap, jadi belum bisa diperiksa.');
    if (s.status !== 'MENUNGGU') tolak(409, 'Bukti ini sudah diperiksa. Muat ulang halaman.');
    if ((await c.query('SELECT 1 FROM bukti WHERE penyembelihan_id = $1 AND oleh = $2', [s.id, u.id])).rowCount) tolak(403, 'Yang merekam bukti tidak boleh mengesahkannya sendiri.');
    const status = sah ? 'SAH' : 'DIKEMBALIKAN';
    await c.query('UPDATE penyembelihan SET status = $2, diperiksa_oleh = $3, diperiksa_pada = now(), catatan = $4 WHERE id = $1', [s.id, status, u.id, a]);
    if (sah && !(await c.query("UPDATE dam SET status = 'DISEMBELIH' WHERE id = $1 AND status = 'HEWAN_DIALOKASIKAN'", [h.dam_id])).rowCount) throw new Error(`DAM ${h.dam} tidak berstatus hewan dialokasikan`);
    await catat(c, { aksi: sah ? 'BUKTI_DISAHKAN' : 'BUKTI_DIKEMBALIKAN', laz: h.laz_id, dam: h.dam, objek: h.eartag, sebelum: sah ? 'HEWAN_DIALOKASIKAN' : 'MENUNGGU', sesudah: sah ? 'DISEMBELIH' : status, alasan: a });
    await aturSla(c, h, status, s.id);
    return { data: { ok: true } };
  });
}
async function karkas({ u, body, par, catat }) {
  const kg = bilangan(body.kg, 100, 'Isi berat karkas dalam kg, misalnya 8,1.');
  return db.transaksi(async (c) => {
    const h = await kunci(c, u, par);
    harus(h, 'DISEMBELIH', 'Penyembelihan hewan ini belum tercatat.');
    if (h.karkas_kg !== null) tolak(409, 'Berat karkas hewan ini sudah dicatat.');
    if (kg >= h.bobot_terima) tolak(422, 'Berat karkas harus lebih kecil dari bobot hidupnya.');
    await c.query('UPDATE hewan SET karkas_kg = $2, karkas_oleh = $3, karkas_pada = now() WHERE id = $1', [h.id, kg, u.id]);
    await catat(c, { aksi: 'KARKAS_DICATAT', laz: h.laz_id, objek: h.eartag, data: { karkas: kg } });
    return { data: { ok: true } };
  });
}

/* ---------- rincian dan foto ---------- */
async function rincian({ u, par, tautFoto, tautBerkas }) {
  const eartag = nomorEartag(par);
  const { rows: [h] } = await db.query(`SELECT h.id AS hewan_id, s.id AS penyembelihan_id, pk.nama AS pengesah, s.diperiksa_pada, ${KOLOM} ${DARI} LEFT JOIN pengguna pk ON pk.id = s.diperiksa_oleh WHERE ${LINGKUP} AND h.eartag = $4`, [...pLingkup(u), eartag]);
  if (!h) tolak(404, 'Eartag tidak ditemukan.', (await db.query('SELECT 1 FROM hewan WHERE eartag = $1', [eartag])).rowCount > 0);
  const { hewan_id, penyembelihan_id: id, ...hewan } = h;
  const { rows: kiriman } = await db.query('SELECT k.id, k.sha256, k.lat, k.lng, k.akurasi_m, k.waktu_perangkat, k.pada, k.contoh, k.luring, p.nama AS oleh FROM bukti k JOIN pengguna p ON p.id = k.oleh WHERE k.penyembelihan_id = $1 ORDER BY k.id', [id]);
  return { data: { hewan, lampiran: await lampiran.untuk('hewan_id', hewan_id, tautBerkas), akurasi_maks: AKURASI_MAKS, kiriman: kiriman.map(({ id: k, ...x }) => ({ ...x, foto: x.sha256 && tautFoto(k) })) } };
}
// Berkas serah terima dan sertifikat ditunjuk langsung dengan sidiknya, juga lewat token terenkripsi.
const bukaBerkas = async ({ q, bukaTautan }) => { const { sha, tipe = 'image/jpeg' } = bukaTautan(q.get('k') ?? ''); return { berkas: await berkas.baca(sha, tipe), tipe }; };
// Tautan foto berupa token terenkripsi berumur pendek. Haknya diperiksa saat token dibuat.
async function foto({ q, bukaFoto }) {
  const { rows: [k] } = await db.query('SELECT sha256 FROM bukti WHERE id = $1 AND sha256 IS NOT NULL', [bukaFoto(q.get('k') ?? '')]);
  if (!k) tolak(404, 'Foto tidak ditemukan.');
  return { berkas: await berkas.baca(k.sha256), tipe: 'image/jpeg' };
}
// Untuk jemaah dan rincian DAM. Fotonya hanya disertakan untuk pemilik DAM, dan hanya setelah buktinya sah.
async function untukDam(id, tautFoto) {
  const { rows: [h] } = await db.query(`SELECT s.id, h.eartag, h.jenis, r.nama AS rph, b.nomor AS batch, b.diputus_pada AS dialokasikan_pada, h.diterima_pada, h.antemortem_pada, s.waktu, s.luring, s.status AS bukti, s.kurang, s.diperiksa_pada
    ${DARI} WHERE h.dam_id = $1 AND h.status <> 'DITOLAK_RPH' AND b.status = 'DISETUJUI'`, [id]);
  if (!h) return null;
  const { id: s, ...hewan } = h;
  if (tautFoto && h.bukti === 'SAH') hewan.foto = (await db.query('SELECT id FROM bukti WHERE penyembelihan_id = $1 AND sha256 IS NOT NULL ORDER BY id DESC LIMIT 1', [s])).rows.map((x) => tautFoto(x.id));
  return hewan;
}

/* ---------- angka dasbor ---------- */
const HARI_INI = (k) => `(${k} AT TIME ZONE 'Asia/Jakarta')::date = (now() AT TIME ZONE 'Asia/Jakarta')::date`;
async function pelaksanaan({ u, q }) {
  const p = pLingkup(u, q), dari = `${DARI} WHERE ${LINGKUP}`;
  const tahap = (x) => `count(*) FILTER (WHERE h.diterima_pada IS NOT NULL ${x}) AS diterima, count(*) FILTER (WHERE h.antemortem_pada IS NOT NULL AND h.status <> 'DITOLAK_RPH' ${x}) AS layak, count(*) FILTER (WHERE h.status = 'DITOLAK_RPH' ${x}) AS ditolak,
    count(*) FILTER (WHERE h.status = 'DITOLAK_RPH' AND h.bobot_terima < ${BOBOT_MIN} ${x}) AS ditolak_bobot, count(s.id) FILTER (WHERE true ${x}) AS disembelih, count(*) FILTER (WHERE s.status = 'SAH' ${x}) AS sah, count(h.karkas_kg) FILTER (WHERE true ${x}) AS karkas`;
  const [total, hari, jam, rph, terbaru, tahan] = await Promise.all([
    db.query(`SELECT count(*) AS terdaftar, count(*) FILTER (WHERE h.sksh_nomor IS NOT NULL) AS sksh, count(*) FILTER (WHERE h.status = 'TIDAK_SEHAT') AS tidak_sehat, count(*) FILTER (WHERE h.status = 'TERDAFTAR') AS menunggu_sksh, count(*) FILTER (WHERE h.status = 'SEHAT') AS stok,
        count(*) FILTER (WHERE b.status = 'DISETUJUI') AS dialokasikan, count(DISTINCT b.id) FILTER (WHERE b.status = 'DIAJUKAN') AS batch_menunggu, ${tahap('')},
        count(*) FILTER (WHERE s.status = 'MENUNGGU') AS menunggu, count(*) FILTER (WHERE s.status IN ('DITAHAN', 'DIKEMBALIKAN')) AS ditahan, avg(h.karkas_kg)::float8 AS rata_karkas ${dari}`, p),
    // Lini hari ini mengikuti ternak yang diterima hari ini.
    db.query(`SELECT ${tahap(`AND ${HARI_INI('h.diterima_pada')}`)}, count(s.id) FILTER (WHERE ${HARI_INI('s.waktu')}) AS sembelih_hari_ini, avg(h.karkas_kg) FILTER (WHERE ${HARI_INI('h.karkas_pada')})::float8 AS rata_karkas ${dari}`, p),
    db.query(`SELECT extract(hour FROM s.waktu AT TIME ZONE 'Asia/Jakarta')::int AS jam, count(*) AS n ${dari} AND ${HARI_INI('s.waktu')} GROUP BY 1 ORDER BY 1`, p),
    db.query(`SELECT r.nama, count(*) AS dialokasikan, ${tahap('')}, count(*) FILTER (WHERE s.status IN ('DITAHAN', 'DIKEMBALIKAN')) AS ditahan, count(s.id) FILTER (WHERE ${HARI_INI('s.waktu')}) AS sembelih_hari_ini ${dari} AND b.status = 'DISETUJUI' GROUP BY r.id ORDER BY r.id`, p),
    db.query(`SELECT ${KOLOM} ${dari} AND s.id IS NOT NULL ORDER BY s.id DESC LIMIT 8`, p),
    db.query(`SELECT r.nama AS rph, l.nama AS laz, count(*) FILTER (WHERE 'FOTO' = ANY (s.kurang)) AS tanpa_foto, count(*) FILTER (WHERE 'GPS' = ANY (s.kurang)) AS tanpa_gps, count(*) FILTER (WHERE s.status = 'DIKEMBALIKAN') AS dikembalikan
      ${dari} AND s.status IN ('DITAHAN', 'DIKEMBALIKAN') GROUP BY r.id, l.id ORDER BY count(*) DESC, r.id, l.id LIMIT 10`, p)]);
  return { data: { total: total.rows[0], hari_ini: hari.rows[0], per_jam: jam.rows, per_rph: rph.rows, terbaru: terbaru.rows, tahan: tahan.rows, bobot_min: BOBOT_MIN } };
}
module.exports = { DANA_SAH, mitraAktif, lihat, catatHewan, periksaSksh, lihatBatch, ajukanBatch, putuskanBatch, terima, antemortem, sembelih, lengkapi, putuskanBukti, karkas, rincian, foto, bukaBerkas, untukDam, pelaksanaan,
  kunci, bilangan, isian, bacaKiriman, waktuLuring, denganFoto, bacaFoto: berkas.bacaFoto, AKURASI_MAKS };
