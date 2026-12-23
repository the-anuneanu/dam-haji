// Penugasan peternak: pesanan hewan untuk DAM yang dananya sudah sah, dibagi menurut domisili jemaah dan sisa kapasitas peternak.
// Urutan pencocokan: kab/kota yang sama, lalu provinsi yang sama dari yang terdekat. Provinsi lain hanya jika diminta perencana.
// Operator menyusun, Kementerian menetapkan setelah melihat verifikasi bank, LAZ, dan dokter hewan, lalu peternak menyanggupi.
// Hasil di sini memuat nomor DAM dan kab/kota, tetapi tidak pernah nama, nomor porsi, atau alamat jemaah.
'use strict';
const db = require('./db');
const mitra = require('./mitra');
const hewan = require('./hewan');
const { pusat } = require('./data/kantor-laz.json');
const { jarakKm } = require('./kantor');
const { tolak, teks, alasan } = require('./bantu');
const { cakupan } = require('./peran');

const MAKS_SUSUN = 2000, PER_HALAMAN = 50, MAKS_PUTUS = 200;
const jarak = (a, b) => (pusat[a] && pusat[b] ? jarakKm(pusat[a], pusat[b]) : null);

// dam: [{ id, laz_id, kab_kota }] menurut urutan pendaftaran. calon: [{ id, kab_kota, provinsi, sisa }]; sisa berkurang saat dipakai.
// Mengembalikan pasangan dan nomor DAM yang belum mendapat peternak.
function cocokkan(dam, calon, lintas = false) {
  const pasangan = [], peringkat = new Map();
  // Yang sekabupaten dilayani lebih dulu di seluruh antrean, supaya kapasitas lokal tidak habis dipakai daerah lain.
  const urutan = (kab) => {
    if (peringkat.has(kab)) return peringkat.get(kab);
    const prov = mitra.provinsiDari(kab), nilai = { KAB: 0, PROVINSI: 1, LINTAS: 2 };
    const r = calon.map((m) => ({ m, kecocokan: m.kab_kota === kab ? 'KAB' : prov && m.provinsi === prov ? 'PROVINSI' : 'LINTAS', jarak_km: m.kab_kota === kab ? 0 : jarak(kab, m.kab_kota) }))
      .sort((a, b) => nilai[a.kecocokan] - nilai[b.kecocokan] || (a.jarak_km ?? Infinity) - (b.jarak_km ?? Infinity) || a.m.id - b.m.id);
    peringkat.set(kab, r);
    return r;
  };
  const ambil = (d, boleh) => {
    // Di antara peternak yang sama dekatnya, yang sisa kapasitasnya paling banyak didahulukan, supaya pesanan terbagi.
    const bisa = urutan(d.kab_kota).filter((x) => boleh.includes(x.kecocokan) && x.m.sisa > 0);
    if (!bisa.length) return false;
    const x = bisa.filter((y) => y.kecocokan === bisa[0].kecocokan && y.jarak_km === bisa[0].jarak_km).reduce((a, b) => (b.m.sisa > a.m.sisa ? b : a));
    x.m.sisa--; pasangan.push({ dam: d, mitra: x.m.id, kecocokan: x.kecocokan, jarak_km: x.jarak_km });
    return true;
  };
  let antre = dam;
  for (const boleh of [['KAB'], ['PROVINSI'], ...(lintas ? [['LINTAS']] : [])]) antre = antre.filter((d) => !ambil(d, boleh));
  return { pasangan, sisa: antre };
}

// Dana sudah disahkan LAZ, belum punya hewan, dan belum masuk penugasan yang berlaku.
const MENUNGGU = `${hewan.DANA_SAH} AND NOT EXISTS (SELECT 1 FROM penugasan_dam a WHERE a.dam_id = d.id AND a.aktif)`;
const CALON = `SELECT m.id, m.kab_kota, m.provinsi, (m.kapasitas_disetujui - ${mitra.TERPAKAI})::int AS sisa FROM mitra m WHERE m.status = 'AKTIF' ORDER BY m.id`;

// hanya: satu nomor DAM dan satu peternak, dipakai lib/simulasi.js. Tidak bisa diisi dari permintaan.
async function susun({ u, body, catatBanyak, hanya = {} }) {
  const laz = body.laz_id === undefined || body.laz_id === null || body.laz_id === '' ? null : Number(body.laz_id);
  if (laz !== null && (!Number.isInteger(laz) || laz < 1 || laz > 32767)) tolak(422, 'Pilih LAZ.');
  return db.transaksi(async (c) => {
    // Baris musim dikunci, jadi dua penyusunan tidak bisa memakai nomor DAM atau kapasitas yang sama.
    const { rows: [m] } = await c.query('SELECT tahun_h, awalan, penugasan_terakhir FROM musim WHERE aktif FOR UPDATE');
    const { rows: dam } = await c.query(`SELECT d.id, d.laz_id, (SELECT j.kab_kota FROM jemaah j WHERE j.id = d.jemaah_id) AS kab_kota ${MENUNGGU} AND ($1::int IS NULL OR d.laz_id = $1) AND ($2::bigint IS NULL OR d.id = $2) ORDER BY d.id LIMIT ${MAKS_SUSUN}`, [laz, hanya.dam ?? null]);
    if (!dam.length) tolak(409, 'Tidak ada nomor DAM yang menunggu peternak. Nomor DAM muncul setelah pimpinan LAZ mengesahkan dananya.');
    const calon = (await c.query(CALON)).rows.filter((x) => hanya.mitra === undefined || x.id === hanya.mitra);
    const { pasangan, sisa } = cocokkan(dam, calon, body.lintas === true);
    if (!pasangan.length) tolak(409, calon.some((x) => x.sisa > 0) ? 'Belum ada peternak dengan sisa kapasitas di kab/kota atau provinsi jemaah. Sertakan peternak dari provinsi lain, atau tunggu mitra baru.' : 'Belum ada mitra peternak aktif yang kapasitasnya masih tersisa.');
    const kelompok = new Map();
    for (const p of pasangan) { const k = `${p.mitra}|${p.dam.laz_id}`; kelompok.set(k, [...(kelompok.get(k) ?? []), p]); }
    let urut = m.penugasan_terakhir; const catatan = [];
    for (const isi of kelompok.values()) {
      const nomor = `TGS${m.awalan.slice(3)}-${String(++urut).padStart(5, '0')}`, l = isi[0].dam.laz_id;
      const { rows: [g] } = await c.query('INSERT INTO penugasan (nomor, mitra_id, laz_id, operator_id, jumlah, disusun_oleh) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [nomor, isi[0].mitra, l, u.lembaga_id, isi.length, u.id]);
      await c.query('INSERT INTO penugasan_dam (penugasan_id, dam_id, kecocokan, jarak_km) SELECT $1, * FROM unnest($2::bigint[], $3::text[], $4::int[])', [g.id, isi.map((p) => p.dam.id), isi.map((p) => p.kecocokan), isi.map((p) => p.jarak_km)]);
      catatan.push({ aksi: 'PENUGASAN_DISUSUN', laz: l, objek: nomor, sesudah: 'DIUSULKAN', data: { jumlah: isi.length } });
    }
    await c.query('UPDATE musim SET penugasan_terakhir = $2 WHERE tahun_h = $1', [m.tahun_h, urut]);
    await catatBanyak(c, catatan);
    return { status: 201, data: { penugasan: catatan.map((x) => x.objek), jumlah: pasangan.length, tersisa: sisa.length } };
  });
}

async function putuskan({ u, body, catatBanyak }) {
  const setuju = body.setuju === true, a = setuju ? null : alasan(body.alasan, 'alasan penolakan');
  if (!Array.isArray(body.nomor) || !body.nomor.length || body.nomor.length > MAKS_PUTUS) tolak(422, 'Pilih penugasan yang diputuskan.');
  const nomor = [...new Set(body.nomor.map(teks))];
  return db.transaksi(async (c) => {
    await c.query('SELECT 1 FROM musim WHERE aktif FOR UPDATE');
    const { rows } = await c.query("SELECT g.id, g.nomor, g.laz_id, g.disusun_oleh, m.status AS mitra FROM penugasan g JOIN mitra m ON m.id = g.mitra_id WHERE g.nomor = ANY ($1) AND g.status = 'DIUSULKAN' ORDER BY g.id FOR UPDATE OF g", [nomor]);
    if (rows.length !== nomor.length) tolak(409, 'Sebagian penugasan sudah diputuskan. Muat ulang halaman.');
    if (rows.some((g) => g.disusun_oleh === u.id)) tolak(403, 'Penyusun penugasan tidak boleh menetapkannya sendiri.');
    const beku = setuju && rows.find((g) => g.mitra !== 'AKTIF');
    if (beku) tolak(409, `Peternak di ${beku.nomor} sudah tidak aktif. Penugasan ini hanya bisa ditolak.`);
    const id = rows.map((g) => g.id), status = setuju ? 'DITETAPKAN' : 'DITOLAK';
    await c.query('UPDATE penugasan SET status = $2, diputus_oleh = $3, diputus_pada = now(), alasan_tolak = $4 WHERE id = ANY ($1)', [id, status, u.id, a]);
    const { rows: dam } = await c.query('SELECT g.nomor, g.laz_id, d.nomor AS dam FROM penugasan_dam x JOIN penugasan g ON g.id = x.penugasan_id JOIN dam d ON d.id = x.dam_id WHERE x.penugasan_id = ANY ($1) AND x.aktif ORDER BY d.id', [id]);
    if (!setuju) await c.query('UPDATE penugasan_dam SET aktif = false WHERE penugasan_id = ANY ($1)', [id]);
    await catatBanyak(c, [...rows.map((g) => ({ aksi: setuju ? 'PENUGASAN_DITETAPKAN' : 'PENUGASAN_DITOLAK', laz: g.laz_id, objek: g.nomor, sebelum: 'DIUSULKAN', sesudah: status, alasan: a })),
      ...(setuju ? dam.map((d) => ({ aksi: 'PETERNAK_DITUGASKAN', laz: d.laz_id, dam: d.dam, objek: d.nomor })) : [])]);
    return { data: { jumlah: rows.length } };
  });
}

// Jawaban peternak, dengan tiket OTP-nya.
async function jawab({ body, bukaMitra, catat }) {
  const { hp } = bukaMitra(body.tiket), sanggup = body.sanggup === true, a = sanggup ? null : alasan(body.alasan, 'alasan tidak sanggup');
  return db.transaksi(async (c) => {
    await c.query('SELECT 1 FROM musim WHERE aktif FOR UPDATE');
    const m = await mitra.milikHp(c, hp), { rows: [g] } = await c.query('SELECT * FROM penugasan WHERE nomor = $1 FOR UPDATE', [teks(body.nomor)]);
    if (!m || !g || g.mitra_id !== m.id || ['DIUSULKAN', 'DITOLAK'].includes(g.status)) tolak(404, 'Pesanan tidak ditemukan.');
    if (g.status !== 'DITETAPKAN') tolak(409, 'Pesanan ini sudah dijawab.');
    if (sanggup && m.status !== 'AKTIF') tolak(409, 'Kemitraan Anda sedang dibekukan, jadi pesanan ini tidak bisa disanggupi.');
    const status = sanggup ? 'DISANGGUPI' : 'DITOLAK_MITRA';
    await c.query('UPDATE penugasan SET status = $2, dijawab_pada = now(), alasan_tolak = $3 WHERE id = $1', [g.id, status, a]);
    if (!sanggup) await c.query('UPDATE penugasan_dam SET aktif = false WHERE penugasan_id = $1', [g.id]);
    await catat(c, { aksi: sanggup ? 'PENUGASAN_DISANGGUPI' : 'PENUGASAN_DITOLAK_MITRA', aktor: 'peternak', peran: null, laz: g.laz_id, objek: g.nomor, sebelum: g.status, sesudah: status, alasan: a });
    return { data: { ok: true } };
  });
}

/* ---------- halaman petugas ---------- */
const LINGKUP = '($1::int IS NULL OR g.laz_id = $1) AND ($2::int IS NULL OR g.operator_id = $2)';
const KOLOM = `g.nomor, g.status, g.jumlah, g.disusun_pada, g.diputus_pada, g.dijawab_pada, g.alasan_tolak, l.nama AS laz, m.nomor AS mitra, m.nama_usaha, m.kab_kota`;
const COCOK = "count(*) FILTER (WHERE x.kecocokan = 'KAB') AS kab, count(*) FILTER (WHERE x.kecocokan = 'PROVINSI') AS provinsi_n, count(*) FILTER (WHERE x.kecocokan = 'LINTAS') AS lintas, max(x.jarak_km) AS terjauh, count(*) FILTER (WHERE x.aktif) AS berlaku";
async function lihat({ u, q }) {
  const { laz, operator } = cakupan(u), p = [laz, operator], hal = Math.max(1, Math.min(100000, parseInt(q.get('hal'), 10) || 1)), st = q.get('status') || null;
  const [{ rows: jumlah }, { rows }, { rows: daerah }, { rows: perLaz }] = await Promise.all([
    db.query(`SELECT g.status, count(*) AS n, sum(g.jumlah)::int AS ekor FROM penugasan g WHERE ${LINGKUP} GROUP BY 1`, p),
    db.query(`SELECT ${KOLOM}, c.* FROM penugasan g JOIN laz l ON l.id = g.laz_id JOIN mitra m ON m.id = g.mitra_id CROSS JOIN LATERAL (SELECT ${COCOK} FROM penugasan_dam x WHERE x.penugasan_id = g.id) c
      WHERE ${LINGKUP} AND ($3::text IS NULL OR g.status = $3) ORDER BY (g.status = 'DIUSULKAN') DESC, g.id DESC LIMIT ${PER_HALAMAN} OFFSET $4`, [...p, st, (hal - 1) * PER_HALAMAN]),
    // Kebutuhan dan kapasitas per kab/kota jemaah, supaya daerah yang kekurangan mitra terlihat.
    db.query(`WITH butuh AS (SELECT j.kab_kota, count(*) AS n FROM (SELECT d.jemaah_id ${MENUNGGU} AND ($1::int IS NULL OR d.laz_id = $1)) x JOIN jemaah j ON j.id = x.jemaah_id GROUP BY 1),
        ada AS (SELECT m.kab_kota, count(*) AS mitra, sum(m.kapasitas_disetujui - ${mitra.TERPAKAI})::int AS sisa FROM mitra m WHERE m.status = 'AKTIF' GROUP BY 1)
      SELECT b.kab_kota, b.n AS menunggu, coalesce(a.mitra, 0)::int AS mitra, coalesce(a.sisa, 0)::int AS sisa FROM butuh b LEFT JOIN ada a USING (kab_kota) ORDER BY b.n - least(b.n, coalesce(a.sisa, 0)) DESC, b.n DESC, 1`, [laz]),
    db.query(`SELECT l.id, l.nama, x.n AS menunggu FROM (SELECT d.laz_id, count(*) AS n ${MENUNGGU} AND ($1::int IS NULL OR d.laz_id = $1) GROUP BY 1) x JOIN laz l ON l.id = x.laz_id ORDER BY 1`, [laz])]);
  const per = Object.fromEntries(jumlah.map((x) => [x.status, x.n])), ekor = Object.fromEntries(jumlah.map((x) => [x.status, x.ekor]));
  return { data: { baris: rows, jumlah: per, ekor, total: st ? per[st] ?? 0 : jumlah.reduce((a, x) => a + x.n, 0), hal, per_halaman: PER_HALAMAN, menunggu: daerah.reduce((a, x) => a + x.menunggu, 0), daerah, per_laz: perLaz } };
}
async function rincian({ u, par }) {
  const { laz, operator } = cakupan(u);
  const { rows: [g] } = await db.query(`SELECT g.id, ${KOLOM}, m.provinsi, m.kapasitas_disetujui, ${mitra.TERPAKAI} AS terpakai, m.diperiksa_pada, m.disurvei_pada, p1.nama AS penyusun, p2.nama AS penetap, c.*
    FROM penugasan g JOIN laz l ON l.id = g.laz_id JOIN mitra m ON m.id = g.mitra_id JOIN pengguna p1 ON p1.id = g.disusun_oleh LEFT JOIN pengguna p2 ON p2.id = g.diputus_oleh
      CROSS JOIN LATERAL (SELECT ${COCOK} FROM penugasan_dam x WHERE x.penugasan_id = g.id) c WHERE ${LINGKUP} AND g.nomor = $3`, [laz, operator, par]);
  if (!g) tolak(404, 'Penugasan tidak ditemukan.');
  const { id, ...penugasan } = g;
  const [{ rows: daerah }, { rows: [dana] }] = await Promise.all([
    db.query('SELECT j.kab_kota, x.kecocokan, x.jarak_km, count(*) AS n FROM penugasan_dam x JOIN dam d ON d.id = x.dam_id JOIN jemaah j ON j.id = d.jemaah_id WHERE x.penugasan_id = $1 GROUP BY 1, 2, 3 ORDER BY 4 DESC, 1', [id]),
    // Waktu verifikasi bank dan LAZ diambil dari kejadian dananya sendiri: yang paling akhir di antara semua nomor DAM-nya.
    db.query('SELECT max(t.diputus_pada) AS bank, max(t.disahkan_pada) AS laz FROM penugasan_dam x JOIN pembayaran b ON b.dam_id = x.dam_id JOIN transfer t ON t.id = b.transfer_id WHERE x.penugasan_id = $1', [id])]);
  return { data: { penugasan, daerah, dana } };
}
// Untuk jemaah dan rincian DAM: peternak yang ditetapkan, tanpa data pribadinya.
async function untukDam(id) {
  const { rows: [x] } = await db.query(`SELECT g.nomor, g.diputus_pada AS ditetapkan_pada, m.kab_kota, a.kecocokan FROM penugasan_dam a JOIN penugasan g ON g.id = a.penugasan_id AND g.status IN ('DITETAPKAN', 'DISANGGUPI') JOIN mitra m ON m.id = g.mitra_id WHERE a.dam_id = $1 AND a.aktif`, [id]);
  return x ?? null;
}
module.exports = { cocokkan, susun, putuskan, jawab, lihat, rincian, untukDam };
