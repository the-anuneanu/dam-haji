// Pembayaran jemaah, transfer bank ke LAZ, penerimaan di LAZ, dan rekonsiliasi.
// Uang tidak pernah bergerak di sini. Sebelum ada PKS dengan bank, pembayaran dan transfernya simulasi:
//   lunaskan() adalah tempat notifikasi bertanda tangan dari bank masuk, dan putuskan() tempat referensi transfer bank dicatat.
'use strict';
const crypto = require('node:crypto');
const db = require('./db');
const sla = require('./sla');
const audit = require('./audit');
const { tolak, alasan } = require('./bantu');
const { cakupan } = require('./peran');
const lampiran = require('./lampiran');

const SIMULASI = process.env.APP_ENV !== 'production' && process.env.BAYAR_SIMULASI !== '0';
const BANK_SIMULASI = 102;
const PER_HALAMAN = 25;
const referensi = (awalan) => `${awalan}-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;

/* ---------- pembayaran ---------- */
// PELUNASAN: dibayar bersama pelunasan biaya haji. LAZ: dibayar lewat kanal LAZ. Keduanya ditampung bank yang ditunjuk sampai diverifikasi.
const JALUR = { PELUNASAN: 'Bersama pelunasan biaya haji', LAZ: 'Lewat kanal LAZ' };
async function buatVa(c, { dam_id, nomor, tahun_h, nominal }) {
  if (!SIMULASI) return;
  await c.query('INSERT INTO pembayaran (dam_id, bank_id, va, nominal, simulasi) VALUES ($1,$2,$3,$4,true) ON CONFLICT (dam_id) DO NOTHING',
    [dam_id, BANK_SIMULASI, `0000${tahun_h}${nomor.split('-')[1].padStart(8, '0')}`, nominal]);
}

// d: baris dam yang sudah dikunci FOR UPDATE oleh pemanggil, jadi tidak berpacu dengan pembatalan.
async function lunaskan(c, d, jalur = 'LAZ') {
  if (!Object.hasOwn(JALUR, jalur)) tolak(422, 'Pilih jalur pembayaran.');
  if (!SIMULASI) tolak(503, 'Pembayaran lewat bank belum tersambung.');
  if (d.status !== 'MENUNGGU_PEMBAYARAN') tolak(409, d.status === 'DIBATALKAN' ? 'Pendaftaran ini sudah dibatalkan.' : 'DAM ini sudah lunas.');
  await buatVa(c, { ...d, dam_id: d.id });
  const { rows: [b] } = await c.query('UPDATE pembayaran SET dibayar_pada = now(), referensi = $2, jalur = $3 WHERE dam_id = $1 RETURNING bank_id, nominal, referensi', [d.id, referensi('SIM'), jalur]);
  await c.query("UPDATE dam SET status = 'LUNAS' WHERE id = $1", [d.id]);
  await audit.catat(c, { aksi: 'PEMBAYARAN_LUNAS', aktor: 'sistem-bank-simulasi', lembaga: b.bank_id, laz: d.laz_id, dam: d.nomor, sebelum: d.status, sesudah: 'LUNAS', data: { nominal: b.nominal, referensi: b.referensi, jalur, simulasi: true } });
  await sla.mulai(c, { kode: 'TRANSFER', objek: d.nomor, lembaga: b.bank_id, laz: d.laz_id });
  await sla.mulai(c, { kode: 'REKONSILIASI', objek: `${b.bank_id}:${sla.tanggalWib(new Date())}`, lembaga: b.bank_id });
}

/* ---------- transfer ke LAZ ---------- */
const SIAP = "b.dibayar_pada IS NOT NULL AND b.transfer_id IS NULL AND d.status = 'LUNAS'";
const F_TRANSFER = '($1::int IS NULL OR t.laz_id = $1) AND ($2::int IS NULL OR t.bank_id = $2)';
const KOLOM_TRANSFER = `t.nomor, t.jumlah, t.nominal, t.status, t.referensi, t.nominal_diterima, t.disiapkan_pada, t.diputus_pada, t.diterima_pada, t.disahkan_pada, t.alasan_tolak,
  l.nama AS laz, k.nama AS bank, p1.nama AS penyiap, p2.nama AS pemutus, p3.nama AS penerima, p4.nama AS pengesah,
  s.id AS selisih_id, s.nominal AS selisih, s.penjelasan, s.setuju_laz_pada, s.setuju_bank_pada`;
const DARI_TRANSFER = `FROM transfer t JOIN laz l ON l.id = t.laz_id JOIN lembaga k ON k.id = t.bank_id JOIN pengguna p1 ON p1.id = t.disiapkan_oleh
  LEFT JOIN pengguna p2 ON p2.id = t.diputus_oleh LEFT JOIN pengguna p3 ON p3.id = t.diterima_oleh LEFT JOIN pengguna p4 ON p4.id = t.disahkan_oleh LEFT JOIN selisih s ON s.transfer_id = t.id`;

async function lihat({ u }) {
  const { laz, bank } = cakupan(u), p = [laz, bank];
  const [{ rows: siap }, { rows: transfer }, { rows: [musim] }, { rows: per }, { rows: jalur }] = await Promise.all([
    db.query(`SELECT d.laz_id, l.nama AS laz, count(*) AS jumlah, sum(b.nominal)::float8 AS nominal, min(b.dibayar_pada) AS sejak
      FROM pembayaran b JOIN dam d ON d.id = b.dam_id JOIN laz l ON l.id = d.laz_id
      WHERE ${SIAP} AND ($1::int IS NULL OR d.laz_id = $1) AND ($2::int IS NULL OR b.bank_id = $2) GROUP BY 1, 2 ORDER BY 1`, p),
    db.query(`SELECT ${KOLOM_TRANSFER} ${DARI_TRANSFER} WHERE ${F_TRANSFER} ORDER BY (t.status IN ('DISIAPKAN', 'DITRANSFER', 'DITERIMA')) DESC, t.id DESC LIMIT 100`, p),
    db.query('SELECT jadwal_transfer FROM musim WHERE aktif'),
    // Jumlah per status dihitung dari semua transfer, bukan hanya 100 terbaru yang ditampilkan.
    db.query(`SELECT t.status, count(*) AS n, sum(t.nominal)::float8 AS nominal FROM transfer t WHERE ${F_TRANSFER} GROUP BY 1`, p),
    db.query('SELECT b.jalur, count(*) AS n, sum(b.nominal)::float8 AS nominal FROM pembayaran b JOIN dam d ON d.id = b.dam_id WHERE b.dibayar_pada IS NOT NULL AND ($1::int IS NULL OR d.laz_id = $1) AND ($2::int IS NULL OR b.bank_id = $2) GROUP BY 1', p)]);
  return { data: { siap, transfer, jalur, per_status: Object.fromEntries(per.map((x) => [x.status, { n: x.n, nominal: x.nominal }])), jadwal: musim.jadwal_transfer, sebelum_jadwal: sla.tanggalWib(new Date()) < musim.jadwal_transfer } };
}

// hanyaDam: dipakai lib/simulasi.js supaya transfernya hanya memuat satu nomor DAM. Tidak bisa diisi dari permintaan.
async function siapkan({ u, body, catat, hanyaDam = null }) {
  const laz = Number(body.laz_id);
  if (!Number.isInteger(laz) || laz < 1 || laz > 32767) tolak(422, 'Pilih LAZ tujuan.');
  return db.transaksi(async (c) => {
    // Baris musim lebih dulu dikunci, jadi dua petugas tidak bisa menyiapkan dana yang sama dan nomornya tanpa celah.
    const { rows: [m] } = await c.query('SELECT tahun_h, awalan, transfer_terakhir + 1 AS urut FROM musim WHERE aktif FOR UPDATE');
    const { rows } = await c.query(`SELECT b.id, b.nominal FROM pembayaran b JOIN dam d ON d.id = b.dam_id WHERE ${SIAP} AND b.bank_id = $1 AND d.laz_id = $2 AND ($3::bigint IS NULL OR d.id = $3) ORDER BY b.id FOR UPDATE OF b`, [u.lembaga_id, laz, hanyaDam]);
    if (!rows.length) tolak(409, 'Tidak ada dana lunas yang menunggu diteruskan ke LAZ ini.');
    const nomor = `TRF${m.awalan.slice(3)}-${String(m.urut).padStart(5, '0')}`, nominal = rows.reduce((a, r) => a + r.nominal, 0), id = rows.map((r) => r.id);
    await c.query('UPDATE musim SET transfer_terakhir = $2 WHERE tahun_h = $1', [m.tahun_h, m.urut]);
    const { rows: [t] } = await c.query('INSERT INTO transfer (nomor, bank_id, laz_id, jumlah, nominal, disiapkan_oleh) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [nomor, u.lembaga_id, laz, rows.length, nominal, u.id]);
    await c.query('INSERT INTO transfer_rincian SELECT $1, unnest($2::bigint[])', [t.id, id]);
    await c.query('UPDATE pembayaran SET transfer_id = $1 WHERE id = ANY ($2)', [t.id, id]);
    await catat(c, { aksi: 'TRANSFER_DISIAPKAN', laz, objek: nomor, sesudah: 'DISIAPKAN', data: { jumlah: rows.length, nominal } });
    return { status: 201, data: { nomor, jumlah: rows.length, nominal } };
  });
}

function dalamCakupan(u, t) {
  const { laz, bank } = cakupan(u);
  if ((laz !== null && t.laz_id !== laz) || (bank !== null && t.bank_id !== bank)) tolak(404, 'Transfer tidak ditemukan.', true);
}
async function kunci(c, u, nomor, status) {
  const { rows: [t] } = await c.query('SELECT * FROM transfer WHERE nomor = $1 FOR UPDATE', [nomor]);
  if (!t) tolak(404, 'Transfer tidak ditemukan.');
  dalamCakupan(u, t);
  if (t.status !== status) tolak(409, 'Status transfer ini sudah berubah. Muat ulang halaman.');
  return t;
}

async function putuskan({ u, body, par, catat, catatBanyak }) {
  const setuju = body.setuju === true, a = setuju ? null : alasan(body.alasan, 'alasan penolakan');
  return db.transaksi(async (c) => {
    const t = await kunci(c, u, par, 'DISIAPKAN');
    if (t.disiapkan_oleh === u.id) tolak(403, 'Penyiap transfer tidak boleh menyetujuinya sendiri.');
    if (!setuju) {
      await c.query("UPDATE transfer SET status = 'DITOLAK', diputus_oleh = $2, diputus_pada = now(), alasan_tolak = $3 WHERE id = $1", [t.id, u.id, a]);
      await c.query('UPDATE pembayaran SET transfer_id = NULL WHERE transfer_id = $1', [t.id]);
      await catat(c, { aksi: 'TRANSFER_DITOLAK', laz: t.laz_id, objek: par, sebelum: 'DISIAPKAN', sesudah: 'DITOLAK', alasan: a });
      return { data: { ok: true } };
    }
    if (!SIMULASI) tolak(503, 'Transfer lewat bank belum tersambung.');
    const { rows: [m] } = await c.query('SELECT jadwal_transfer FROM musim WHERE aktif');
    const ref = referensi('SIMTRF'), lebihAwal = sla.tanggalWib(new Date()) < m.jadwal_transfer;
    await c.query("UPDATE transfer SET status = 'DITRANSFER', diputus_oleh = $2, diputus_pada = now(), referensi = $3 WHERE id = $1", [t.id, u.id, ref]);
    const { rows: d } = await c.query("UPDATE dam d SET status = 'DANA_DITERUSKAN' FROM pembayaran b WHERE b.dam_id = d.id AND b.transfer_id = $1 AND d.status = 'LUNAS' RETURNING d.nomor", [t.id]);
    if (d.length !== t.jumlah) throw new Error(`Transfer ${par}: ${d.length} dari ${t.jumlah} DAM berstatus lunas`);
    await catatBanyak(c, [
      { aksi: 'TRANSFER_DISETUJUI', laz: t.laz_id, objek: par, sebelum: 'DISIAPKAN', sesudah: 'DITRANSFER', data: { jumlah: t.jumlah, nominal: t.nominal, referensi: ref, simulasi: true, sebelum_jadwal_resmi: lebihAwal } },
      ...d.map((x) => x.nomor).sort().map((nomor) => ({ aksi: 'DANA_DITERUSKAN', laz: t.laz_id, dam: nomor, objek: par, sebelum: 'LUNAS', sesudah: 'DANA_DITERUSKAN' }))]);
    await sla.selesai(c, 'TRANSFER', d.map((x) => x.nomor));
    await sla.mulai(c, { kode: 'TERIMA_DANA', objek: par, lembaga: t.laz_id, laz: t.laz_id }); // id lembaga LAZ sama dengan id LAZ
    return { data: { ok: true, referensi: ref } };
  });
}

/* ---------- penerimaan di LAZ ---------- */
async function terima({ u, body, par, catat }) {
  const nominal = body.nominal;
  if (!Number.isSafeInteger(nominal) || nominal < 0 || nominal > 1e13) tolak(422, 'Isi nominal yang masuk ke rekening LAZ, tanpa titik atau koma.');
  return db.transaksi(async (c) => {
    const t = await kunci(c, u, par, 'DITRANSFER');
    const beda = nominal - t.nominal;
    await c.query("UPDATE transfer SET status = 'DITERIMA', diterima_oleh = $2, diterima_pada = now(), nominal_diterima = $3 WHERE id = $1", [t.id, u.id, nominal]);
    await catat(c, { aksi: 'DANA_DITERIMA', laz: t.laz_id, objek: par, sebelum: 'DITRANSFER', sesudah: 'DITERIMA', data: { nominal, selisih: beda } });
    await sla.selesai(c, 'TERIMA_DANA', par);
    if (beda) {
      await c.query('INSERT INTO selisih (transfer_id, nominal) VALUES ($1,$2)', [t.id, beda]);
      await sla.mulai(c, { kode: 'SELISIH', objek: par, lembaga: t.bank_id, laz: t.laz_id });
    }
    return { data: { ok: true, selisih: beda } };
  });
}
async function sahkan({ u, par, catat }) {
  return db.transaksi(async (c) => {
    const t = await kunci(c, u, par, 'DITERIMA');
    if (t.diterima_oleh === u.id) tolak(403, 'Yang mengonfirmasi dana tidak boleh mengesahkannya sendiri.');
    const { rows: [s] } = await c.query('SELECT 1 FROM selisih WHERE transfer_id = $1 AND (setuju_laz_oleh IS NULL OR setuju_bank_oleh IS NULL)', [t.id]);
    if (s) tolak(409, 'Selisihnya harus dijelaskan dan disetujui LAZ serta bank dulu.');
    await c.query("UPDATE transfer SET status = 'DISAHKAN', disahkan_oleh = $2, disahkan_pada = now() WHERE id = $1", [t.id, u.id]);
    await catat(c, { aksi: 'PENERIMAAN_DISAHKAN', laz: t.laz_id, objek: par, sebelum: 'DITERIMA', sesudah: 'DISAHKAN' });
    return { data: { ok: true } };
  });
}
async function rincian({ u, par, q, samarkan, tautBerkas }) {
  const { rows: [kunciT] } = await db.query('SELECT id, laz_id, bank_id FROM transfer WHERE nomor = $1', [par]);
  if (!kunciT) tolak(404, 'Transfer tidak ditemukan.');
  dalamCakupan(u, kunciT);
  const hal = Math.max(1, Math.min(100000, parseInt(q.get('hal'), 10) || 1));
  const [{ rows: [t] }, { rows: dam }, { rows: jejak }] = await Promise.all([
    db.query(`SELECT ${KOLOM_TRANSFER} ${DARI_TRANSFER} WHERE t.id = $1`, [kunciT.id]),
    db.query(`SELECT d.nomor, d.status, b.nominal, b.referensi, j.nama, j.porsi FROM transfer_rincian r JOIN pembayaran b ON b.id = r.pembayaran_id JOIN dam d ON d.id = b.dam_id JOIN jemaah j ON j.id = d.jemaah_id
      WHERE r.transfer_id = $1 ORDER BY d.id LIMIT ${PER_HALAMAN} OFFSET $2`, [kunciT.id, (hal - 1) * PER_HALAMAN]),
    db.query("SELECT isi FROM audit WHERE laz_id = $1 AND dam_nomor IS NULL AND isi::json->>'objek' = $2 ORDER BY no", [kunciT.laz_id, par])]);
  return { data: { transfer: t, lampiran: await lampiran.untuk('transfer_id', kunciT.id, tautBerkas), dam: dam.map((b) => samarkan(u, b)), hal, per_halaman: PER_HALAMAN, jejak: jejak.map((r) => { const i = JSON.parse(r.isi); return { no: i.no, waktu: i.waktu, aksi: i.aksi, aktor: i.aktor }; }) } };
}

/* ---------- rekonsiliasi ---------- */
async function lihatRekon({ u }) {
  const { laz, bank } = cakupan(u), p = [laz, bank];
  const [{ rows }, { rows: selisih }, { rows: riwayat }] = await Promise.all([
    db.query(`SELECT l.nama AS laz, coalesce(m.n, 0) AS jumlah, coalesce(m.masuk, 0) AS masuk, coalesce(x.diteruskan, 0) AS diteruskan, coalesce(x.diterima, 0) AS diterima, coalesce(x.beda, 0) AS selisih
      FROM laz l
      LEFT JOIN (SELECT d.laz_id, count(*) AS n, sum(b.nominal)::float8 AS masuk FROM pembayaran b JOIN dam d ON d.id = b.dam_id WHERE b.dibayar_pada IS NOT NULL AND ($2::int IS NULL OR b.bank_id = $2) GROUP BY 1) m ON m.laz_id = l.id
      LEFT JOIN (SELECT laz_id, sum(nominal)::float8 AS diteruskan, sum(nominal_diterima)::float8 AS diterima, sum(nominal_diterima - nominal)::float8 AS beda
        FROM transfer WHERE status IN ('DITRANSFER', 'DITERIMA', 'DISAHKAN') AND ($2::int IS NULL OR bank_id = $2) GROUP BY 1) x ON x.laz_id = l.id
      WHERE ($1::int IS NULL OR l.id = $1) AND (m.n > 0 OR x.diteruskan > 0) ORDER BY l.id`, p),
    db.query(`SELECT s.id, t.nomor, l.nama AS laz, s.nominal, s.penjelasan, s.setuju_laz_pada, s.setuju_bank_pada FROM selisih s JOIN transfer t ON t.id = s.transfer_id JOIN laz l ON l.id = t.laz_id
      WHERE ${F_TRANSFER} ORDER BY (s.setuju_laz_pada IS NULL OR s.setuju_bank_pada IS NULL) DESC, s.id DESC LIMIT 100`, p),
    // Hasil pencocokan memuat nomor dari semua LAZ, jadi tidak dikirim ke LAZ.
    laz === null ? db.query('SELECT r.pada, r.diperiksa, r.janggal, p.nama AS oleh FROM rekonsiliasi r JOIN pengguna p ON p.id = r.oleh WHERE ($1::int IS NULL OR r.bank_id = $1) ORDER BY r.id DESC LIMIT 10', [bank]) : { rows: [] }]);
  return { data: { baris: rows, selisih, riwayat } };
}
// Mencocokkan pembayaran, status DAM, dan transfer untuk satu bank.
async function jalankanRekon({ u, catat }) {
  return db.transaksi(async (c) => {
    // Satu potret data, supaya transfer yang disetujui di tengah pencocokan tidak tampak janggal.
    const { rows: [r] } = await c.query(`WITH b AS (SELECT b.*, d.nomor, d.status, d.nominal AS tagihan, t.status AS ts FROM pembayaran b JOIN dam d ON d.id = b.dam_id LEFT JOIN transfer t ON t.id = b.transfer_id WHERE b.bank_id = $1),
      j AS (
        SELECT nomor, 'Dana masuk, tetapi status DAM belum lunas' AS sebab FROM b WHERE dibayar_pada IS NOT NULL AND status IN ('MENUNGGU_PEMBAYARAN', 'DIBATALKAN')
        UNION ALL SELECT nomor, 'Status DAM lunas, tetapi dana tidak tercatat' FROM b WHERE dibayar_pada IS NULL AND status NOT IN ('MENUNGGU_PEMBAYARAN', 'DIBATALKAN')
        UNION ALL SELECT nomor, 'Nominal pembayaran berbeda dari tagihan' FROM b WHERE nominal <> tagihan
        UNION ALL SELECT nomor, 'Status DAM tidak sesuai dengan transfernya' FROM b WHERE dibayar_pada IS NOT NULL AND (status = 'LUNAS') = coalesce(ts IN ('DITRANSFER', 'DITERIMA', 'DISAHKAN'), false) AND status NOT IN ('MENUNGGU_PEMBAYARAN', 'DIBATALKAN')
        UNION ALL SELECT t.nomor, 'Nominal transfer berbeda dari rinciannya' FROM transfer t WHERE t.bank_id = $1 AND (t.nominal, t.jumlah) <> (SELECT sum(x.nominal), count(*) FROM transfer_rincian r JOIN pembayaran x ON x.id = r.pembayaran_id WHERE r.transfer_id = t.id)
        UNION ALL SELECT t.nomor, 'Dana diterima LAZ berbeda dan belum disepakati' FROM transfer t JOIN selisih s ON s.transfer_id = t.id WHERE t.bank_id = $1 AND (s.setuju_laz_oleh IS NULL OR s.setuju_bank_oleh IS NULL))
      SELECT (SELECT count(*) FROM b WHERE dibayar_pada IS NOT NULL) AS diperiksa, (SELECT count(*) FROM j) AS janggal, (SELECT coalesce(json_agg(x), '[]') FROM (SELECT * FROM j ORDER BY 1 LIMIT 200) x) AS daftar`, [u.lembaga_id]);
    const { rows: [k] } = await c.query('INSERT INTO rekonsiliasi (bank_id, oleh, diperiksa, janggal) VALUES ($1,$2,$3,$4) RETURNING id', [u.lembaga_id, u.id, r.diperiksa, JSON.stringify(r.daftar)]);
    await catat(c, { aksi: 'REKONSILIASI', objek: 'rekonsiliasi:' + k.id, data: { diperiksa: r.diperiksa, janggal: r.janggal } });
    // Jam sebuah hari baru berhenti setelah hari itu tutup.
    await c.query("UPDATE sla_jam SET selesai = now() WHERE kode = 'REKONSILIASI' AND lembaga_id = $1 AND selesai IS NULL AND split_part(objek, ':', 2) < $2", [u.lembaga_id, sla.tanggalWib(new Date())]);
    return { data: { diperiksa: r.diperiksa, janggal: r.janggal } };
  });
}
async function kunciSelisih(c, u, id) {
  const { rows: [s] } = await c.query('SELECT s.*, t.nomor, t.laz_id, t.bank_id FROM selisih s JOIN transfer t ON t.id = s.transfer_id WHERE s.id = $1 FOR UPDATE OF s', [id]);
  if (!s) tolak(404, 'Selisih tidak ditemukan.');
  dalamCakupan(u, s);
  return s;
}
async function jelaskan({ u, body, par, catat }) {
  const a = alasan(body.penjelasan, 'penjelasan selisih');
  return db.transaksi(async (c) => {
    const s = await kunciSelisih(c, u, par);
    if (s.setuju_laz_oleh || s.setuju_bank_oleh) tolak(409, 'Penjelasan yang sudah disetujui tidak bisa diganti.');
    await c.query('UPDATE selisih SET penjelasan = $2, dijelaskan_oleh = $3, dijelaskan_pada = now() WHERE id = $1', [s.id, a, u.id]);
    await catat(c, { aksi: 'SELISIH_DIJELASKAN', laz: s.laz_id, objek: s.nomor, alasan: a, data: { selisih: s.nominal } });
    await sla.selesai(c, 'SELISIH', s.nomor);
    return { data: { ok: true } };
  });
}
async function setujuiSelisih({ u, par, catat }) {
  const pihak = u.jenis === 'LAZ' ? 'laz' : 'bank';
  return db.transaksi(async (c) => {
    const s = await kunciSelisih(c, u, par);
    if (!s.dijelaskan_oleh) tolak(409, 'Selisih ini belum dijelaskan.');
    if (s[`setuju_${pihak}_oleh`]) tolak(409, 'Penjelasan ini sudah disetujui lembaga Anda.');
    if (s.dijelaskan_oleh === u.id) tolak(403, 'Yang menjelaskan selisih tidak boleh menyetujuinya sendiri.');
    await c.query(`UPDATE selisih SET setuju_${pihak}_oleh = $2, setuju_${pihak}_pada = now() WHERE id = $1`, [s.id, u.id]);
    await catat(c, { aksi: 'SELISIH_DISETUJUI', laz: s.laz_id, objek: s.nomor, data: { pihak, selisih: s.nominal } });
    return { data: { ok: true } };
  });
}
module.exports = { SIMULASI, buatVa, lunaskan, lihat, siapkan, putuskan, terima, sahkan, rincian, lihatRekon, jalankanRekon, jelaskan, setujuiSelisih };
