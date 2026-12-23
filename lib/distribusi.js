// Dari karkas sampai mustahik: 4 paket per ekor, gudang dingin, surat jalan, dan serah terima.
// Serah terima hanya diterima lengkap dengan foto, tanda tangan, dan GPS. Paket yang tidak sampai tidak pernah hilang dari catatan.
// Nama dan alamat mustahik hanya terbuka untuk pelaksana program LAZ-nya dan petugas yang sedang mengantar.
'use strict';
const db = require('./db');
const K = require('./kripto');
const sla = require('./sla');
const hewan = require('./hewan');
const sertifikat = require('./sertifikat');
const { qr } = require('./qr');
const { tolak, teks, wajib, alasan } = require('./bantu');
const { cakupan } = require('./peran');
const lampiran = require('./lampiran');
const berkas = require('./berkas');

const PER_HALAMAN = 25, MAKS_SEKALI = 200, PAKET_PER_EKOR = 4;
const SEBAB = { KEMBALI: 'KEMBALI', RUSAK: 'SELISIH', HILANG: 'SELISIH' };
const nomorPaket = (v) => wajib(teks(v).toUpperCase(), /^PKT\d{2}-\d{6,}-[1-4]$/, 'Nomor paket tidak dikenal. Contoh: PKT48-000001-1.');
const samarNama = (nama) => { const [a, ...b] = nama.split(' '); return [a.slice(0, 3) + '•'.repeat(Math.max(0, a.length - 3)), ...b.map((k) => k[0] + '•'.repeat(k.length - 1))].join(' '); };

/* ---------- cakupan ---------- */
const DARI = `FROM paket k JOIN dam d ON d.id = k.dam_id JOIN laz l ON l.id = d.laz_id JOIN hewan h ON h.id = k.hewan_id JOIN batch b ON b.id = h.batch_id
  LEFT JOIN surat_jalan s ON s.id = k.surat_id LEFT JOIN titik t ON t.id = s.titik_id LEFT JOIN mustahik m ON m.id = k.mustahik_id LEFT JOIN serah_terima r ON r.paket_id = k.id`;
const LINGKUP = '($1::int IS NULL OR d.laz_id = $1) AND ($2::int IS NULL OR b.rph_id = $2) AND ($3::int IS NULL OR k.gudang_id = $3)';
const pLingkup = (u, q) => {
  const { laz, rph, logistik } = cakupan(u), saring = q?.get('laz');
  return [laz ?? (/^\d{1,2}$/.test(saring || '') ? Number(saring) : null), rph, logistik];
};
const KOLOM = `k.nomor, k.berat_kg::float8 AS berat, k.status, k.sebab, k.catatan, k.tindak_lanjut, k.dikemas_pada, k.masuk_pada, k.dilaporkan_pada, h.eartag, d.nomor AS dam, l.nama AS laz,
  s.nomor AS surat, s.status AS surat_status, s.petugas_id, t.nama AS titik, t.desa, t.kab_kota, m.nama_enc, m.alamat_enc, r.waktu AS diterima_pada`;
// Petugas pengiriman hanya melihat identitas mustahik selama perjalanannya sendiri belum selesai.
const bukaMustahik = (u, x) => !u.demo && (u.peran === 'pelaksana_program' || (u.peran === 'petugas_pengiriman' && x.petugas_id === u.id && ['DISIAPKAN', 'DIKIRIM'].includes(x.surat_status)));
function bentuk(u, { nama_enc: nama, alamat_enc: alamat, petugas_id, ...x }) {
  if (!nama) return { ...x, mustahik: null };
  const lengkap = bukaMustahik(u, { ...x, petugas_id }), asli = K.dekripsi(nama);
  return { ...x, mustahik: lengkap ? { nama: asli, alamat: K.dekripsi(alamat) } : { nama: samarNama(asli) } };
}
async function kunciPaket(c, u, nomor) {
  // Surat jalan dikunci lebih dulu, dengan urutan yang sama di semua tindakan, supaya tidak saling menunggu.
  await c.query('SELECT 1 FROM surat_jalan WHERE id = (SELECT surat_id FROM paket WHERE nomor = $1) FOR UPDATE', [nomor]);
  const { rows: [k] } = await c.query(`SELECT k.*, d.nomor AS dam, d.laz_id, s.nomor AS surat, s.status AS surat_status, s.petugas_id, s.berangkat_pada
    FROM paket k JOIN dam d ON d.id = k.dam_id LEFT JOIN surat_jalan s ON s.id = k.surat_id WHERE k.nomor = $1 FOR UPDATE OF k`, [nomor]);
  const { laz, logistik } = cakupan(u);
  if (!k) tolak(404, 'Paket tidak ditemukan.');
  if ((laz !== null && k.laz_id !== laz) || (logistik !== null && k.gudang_id !== logistik)) tolak(404, 'Paket tidak ditemukan.', true);
  return k;
}

/* ---------- pengemasan ---------- */
const SIAP_KEMAS = `FROM hewan h JOIN penyembelihan s ON s.hewan_id = h.id AND s.status = 'SAH' JOIN batch b ON b.id = h.batch_id JOIN dam d ON d.id = h.dam_id JOIN laz l ON l.id = d.laz_id
  WHERE h.karkas_kg IS NOT NULL AND NOT EXISTS (SELECT 1 FROM paket k WHERE k.hewan_id = h.id)`;
async function kemas({ u, body, par, catatBanyak }) {
  if (!Array.isArray(body.berat) || body.berat.length !== PAKET_PER_EKOR) tolak(422, `Isi berat ${PAKET_PER_EKOR} paket.`);
  const berat = body.berat.map((v, i) => hewan.bilangan(v, 50, `Isi berat paket ${i + 1} dalam kg, misalnya 2,0.`));
  return db.transaksi(async (c) => {
    const h = await hewan.kunci(c, u, par);
    const { rows: [s] } = await c.query('SELECT status FROM penyembelihan WHERE hewan_id = $1', [h.id]);
    if (s?.status !== 'SAH') tolak(409, 'Bukti penyembelihannya belum disahkan, jadi dagingnya belum bisa dikemas.');
    if (h.karkas_kg === null) tolak(409, 'Timbang karkasnya dulu di halaman Hewan.');
    if ((await c.query('SELECT 1 FROM paket WHERE hewan_id = $1', [h.id])).rowCount) tolak(409, 'Hewan ini sudah dikemas.');
    const jumlah = berat.reduce((a, b) => a + b, 0);
    if (jumlah > Number(h.karkas_kg) + 0.05) tolak(422, `Jumlah berat paket ${jumlah.toFixed(1).replace('.', ',')} kg, melebihi karkasnya ${String(Number(h.karkas_kg)).replace('.', ',')} kg.`);
    const { rows: gudang } = await c.query("SELECT id FROM lembaga WHERE jenis = 'LOGISTIK' AND aktif ORDER BY id");
    const tuju = gudang.length === 1 && body.gudang_id === undefined ? gudang[0] : gudang.find((g) => g.id === Number(body.gudang_id));
    if (!tuju) tolak(422, 'Pilih gudang tujuan.');
    const nomor = berat.map((_, i) => `${h.dam.replace('DAM', 'PKT')}-${i + 1}`);
    await c.query('INSERT INTO paket (nomor, hewan_id, dam_id, urut, berat_kg, gudang_id, dikemas_oleh) SELECT x.nomor, $1, $2, x.urut, x.berat, $3, $4 FROM unnest($5::text[], $6::numeric[]) WITH ORDINALITY AS x (nomor, berat, urut)',
      [h.id, h.dam_id, tuju.id, u.id, nomor, berat]);
    await catatBanyak(c, nomor.map((x, i) => ({ aksi: 'PAKET_DIKEMAS', laz: h.laz_id, dam: h.dam, objek: x, sesudah: 'DIKEMAS', data: { berat: berat[i], eartag: h.eartag } })));
    return { status: 201, data: { nomor } };
  });
}
async function label({ u, par, asal }) {
  const { rows } = await db.query(`SELECT k.nomor, k.urut, k.berat_kg::float8 AS berat, k.dikemas_pada, h.eartag, h.jenis, b.nomor AS batch, d.nomor AS dam, l.nama AS laz, l.kode ${DARI} WHERE ${LINGKUP} AND h.eartag = $4 ORDER BY k.urut`, [...pLingkup(u), teks(par).toUpperCase()]);
  if (!rows.length) tolak(404, 'Belum ada paket dari hewan ini.');
  // QR label membuka halaman paket di aplikasi petugas; tanpa masuk, tidak ada data yang tampil.
  return { data: { paket: rows.map((p) => ({ ...p, qr: qr(`${asal}/app#paket=${p.nomor}`) })) } };
}

/* ---------- daftar paket ---------- */
async function lihat({ u, q }) {
  const hal = Math.max(1, Math.min(100000, parseInt(q.get('hal'), 10) || 1)), cari = teks(q.get('q')).slice(0, 40).replace(/[\\%_]/g, '\\$&');
  const p = [...pLingkup(u, q), cari ? `%${cari}%` : null], status = q.get('status')?.split(',') ?? null;
  const syarat = `${LINGKUP} AND ($4::text IS NULL OR k.nomor ILIKE $4 OR d.nomor ILIKE $4 OR h.eartag ILIKE $4 OR s.nomor ILIKE $4)`;
  const { rph } = cakupan(u), kemasi = rph !== null;
  const [{ rows: jumlah }, { rows }, { rows: siap }, { rows: gudang }] = await Promise.all([
    db.query(`SELECT k.status, count(*) AS n ${DARI} WHERE ${syarat} GROUP BY 1`, p),
    db.query(`SELECT ${KOLOM} ${DARI} WHERE ${syarat} AND ($5::text[] IS NULL OR k.status = ANY ($5)) ORDER BY k.id DESC LIMIT ${PER_HALAMAN} OFFSET $6`, [...p, status, (hal - 1) * PER_HALAMAN]),
    kemasi ? db.query(`SELECT h.eartag, d.nomor AS dam, l.nama AS laz, h.karkas_kg::float8 AS karkas ${SIAP_KEMAS} AND b.rph_id = $1 ORDER BY h.karkas_pada LIMIT 100`, [rph]) : { rows: [] },
    kemasi ? db.query("SELECT id, nama FROM lembaga WHERE jenis = 'LOGISTIK' AND aktif ORDER BY id") : { rows: [] }]);
  const per = Object.fromEntries(jumlah.map((x) => [x.status, x.n]));
  return { data: { baris: rows.map((x) => bentuk(u, x)), jumlah: per, total: jumlah.filter((x) => !status || status.includes(x.status)).reduce((a, x) => a + x.n, 0), hal, per_halaman: PER_HALAMAN, siap, gudang } };
}
async function rincian({ u, par, tautBerkas }) {
  const nomor = nomorPaket(par);
  const { rows: [x] } = await db.query(`SELECT k.id AS paket_id, ${KOLOM}, r.luring, r.foto_sha, r.ttd_sha, r.lat, r.lng, r.akurasi_m, r.contoh, r.waktu_perangkat, p.nama AS petugas ${DARI} LEFT JOIN pengguna p ON p.id = r.oleh WHERE ${LINGKUP} AND k.nomor = $4`, [...pLingkup(u), nomor]);
  if (!x) tolak(404, 'Paket tidak ditemukan.', (await db.query('SELECT 1 FROM paket WHERE nomor = $1', [nomor])).rowCount > 0);
  const { paket_id, luring, foto_sha: foto, ttd_sha: ttd, lat, lng, akurasi_m, contoh, waktu_perangkat, petugas, ...paket } = x;
  // Foto, tanda tangan, dan koordinat rumah menunjukkan siapa mustahiknya, jadi mengikuti aturan namanya.
  // Akun demo boleh melihat bukti yang dibuat dari tombol contoh.
  const buka = bukaMustahik(u, x) || (u.demo && contoh);
  const serah = foto && { petugas, contoh, luring, waktu_perangkat, akurasi: akurasi_m, sidik_foto: foto, sidik_ttd: ttd, ...(buka && { foto: tautBerkas(foto), ttd: tautBerkas(ttd), lat, lng }) };
  return { data: { paket: bentuk(u, paket), lampiran: await lampiran.untuk('paket_id', paket_id, tautBerkas), serah, milik_saya: x.petugas_id === u.id } };
}

/* ---------- gudang ---------- */
async function masuk({ u, body, catatBanyak }) {
  if (!Array.isArray(body.nomor) || !body.nomor.length || body.nomor.length > MAKS_SEKALI) tolak(422, 'Pilih paket yang diterima.');
  const nomor = [...new Set(body.nomor.map(nomorPaket))];
  return db.transaksi(async (c) => {
    const { rows } = await c.query("SELECT k.id, k.nomor, k.status, k.dikemas_oleh, d.nomor AS dam, d.laz_id FROM paket k JOIN dam d ON d.id = k.dam_id WHERE k.nomor = ANY ($1) AND k.gudang_id = $2 AND k.status IN ('DIKEMAS', 'KEMBALI') ORDER BY k.id FOR UPDATE OF k", [nomor, u.lembaga_id]);
    if (rows.length !== nomor.length) tolak(409, 'Sebagian paket tidak sedang menuju gudang ini. Muat ulang halaman.');
    await c.query("UPDATE paket SET status = 'DI_GUDANG', masuk_oleh = $2, masuk_pada = now(), sebab = NULL WHERE id = ANY ($1)", [rows.map((r) => r.id), u.id]);
    await catatBanyak(c, rows.map((r) => ({ aksi: 'PAKET_MASUK_GUDANG', laz: r.laz_id, dam: r.dam, objek: r.nomor, sebelum: r.status, sesudah: 'DI_GUDANG' })));
    return { data: { jumlah: rows.length } };
  });
}

/* ---------- mustahik ---------- */
const MENUNGGU = '(SELECT count(*) FROM mustahik m WHERE m.titik_id = t.id AND NOT EXISTS (SELECT 1 FROM paket k WHERE k.mustahik_id = m.id))';
const lihatTitik = (laz) => db.query(`SELECT t.id, t.nama, t.desa, t.kab_kota, t.laz_id, l.nama AS laz, (SELECT count(*) FROM mustahik m WHERE m.titik_id = t.id) AS jumlah, ${MENUNGGU} AS menunggu,
    (SELECT count(*) FROM paket k JOIN surat_jalan s ON s.id = k.surat_id WHERE s.titik_id = t.id AND k.status = 'DITERIMA') AS diterima
  FROM titik t JOIN laz l ON l.id = t.laz_id WHERE ($1::int IS NULL OR t.laz_id = $1) ORDER BY t.id DESC LIMIT 200`, [laz]);
const daftarTitik = async ({ u }) => ({ data: { titik: (await lihatTitik(cakupan(u).laz)).rows } });
async function rincianTitik({ u, par }) {
  const { rows: [t] } = await db.query('SELECT * FROM titik WHERE id = $1', [par]);
  if (!t) tolak(404, 'Titik tidak ditemukan.');
  if (t.laz_id !== u.laz_id) tolak(404, 'Titik tidak ditemukan.', true);
  const { rows } = await db.query('SELECT m.id, m.nama_enc, m.alamat_enc, k.nomor AS paket, k.status FROM mustahik m LEFT JOIN paket k ON k.mustahik_id = m.id WHERE m.titik_id = $1 ORDER BY m.id LIMIT 500', [par]);
  return { data: { nama: t.nama, mustahik: rows.map(({ nama_enc: nama, alamat_enc: alamat, ...m }) => ({ ...m, nama: u.demo ? samarNama(K.dekripsi(nama)) : K.dekripsi(nama), alamat: u.demo ? null : K.dekripsi(alamat) })) } };
}
async function catatMustahik({ u, body, catat }) {
  const nama = hewan.isian(body.titik, 3, 80, 'Isi titik serah terima, misalnya Balai Desa Sumberjo.'), desa = hewan.isian(body.desa, 3, 60, 'Isi desa atau kelurahannya.'), kab = hewan.isian(body.kab_kota, 3, 60, 'Isi kab/kotanya.');
  if (!Array.isArray(body.mustahik) || !body.mustahik.length || body.mustahik.length > MAKS_SEKALI) tolak(422, `Isi 1 sampai ${MAKS_SEKALI} mustahik sekali simpan.`);
  const orang = body.mustahik.map((x, i) => {
    const m = { nama: hewan.isian(x?.nama, 3, 80, `Baris ${i + 1}: isi nama mustahik, 3 sampai 80 huruf.`), alamat: hewan.isian(x?.alamat, 3, 160, `Baris ${i + 1}: isi alamat mustahik.`) };
    return { ...m, sidik: K.indeks('mustahik:' + `${m.nama}|${m.alamat}`.toUpperCase()) };
  });
  if (new Set(orang.map((x) => x.sidik)).size !== orang.length) tolak(422, 'Ada mustahik yang ditulis dua kali.');
  return db.transaksi(async (c) => {
    const { rows: [t] } = await c.query('INSERT INTO titik (laz_id, nama, desa, kab_kota, dibuat_oleh) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (laz_id, nama, desa, kab_kota) DO UPDATE SET nama = excluded.nama RETURNING id', [u.laz_id, nama, desa, kab, u.id]);
    const { rowCount } = await c.query('INSERT INTO mustahik (titik_id, nama_enc, alamat_enc, sidik, dicatat_oleh) SELECT $1, x.nama, x.alamat, x.sidik, $5 FROM unnest($2::text[], $3::text[], $4::text[]) AS x (nama, alamat, sidik) ON CONFLICT DO NOTHING',
      [t.id, orang.map((x) => K.enkripsi(x.nama)), orang.map((x) => K.enkripsi(x.alamat)), orang.map((x) => x.sidik), u.id]);
    if (rowCount !== orang.length) tolak(409, 'Sebagian mustahik sudah tercatat di titik ini.');
    await catat(c, { aksi: 'MUSTAHIK_DICATAT', objek: 'titik:' + t.id, data: { jumlah: rowCount } });
    return { status: 201, data: { jumlah: rowCount } };
  });
}

/* ---------- surat jalan ---------- */
const LINGKUP_SURAT = '($1::int IS NULL OR t.laz_id = $1) AND ($2::int IS NULL OR s.gudang_id = $2)';
async function lihatSurat({ u }) {
  const { laz, logistik, rph } = cakupan(u), susun = u.peran === 'petugas_gudang';
  if (rph !== null) return { data: { surat: [], titik: [], stok: [], petugas: [] } };
  const [{ rows: surat }, { rows: titik }, { rows: stok }, { rows: petugas }] = await Promise.all([
    db.query(`SELECT s.nomor, s.status, s.jumlah, s.disusun_pada, s.berangkat_pada, s.selesai_pada, t.nama AS titik, t.desa, t.kab_kota, l.nama AS laz, p.nama AS petugas, s.petugas_id = $3 AS milik_saya,
        count(k.id) FILTER (WHERE k.status = 'DITERIMA') AS diterima, count(k.id) FILTER (WHERE k.status = 'DIKIRIM') AS di_jalan
      FROM surat_jalan s JOIN titik t ON t.id = s.titik_id JOIN laz l ON l.id = t.laz_id JOIN pengguna p ON p.id = s.petugas_id LEFT JOIN paket k ON k.surat_id = s.id
      WHERE ${LINGKUP_SURAT} GROUP BY s.id, t.id, l.id, p.id ORDER BY (s.status IN ('DISIAPKAN', 'DIKIRIM')) DESC, s.id DESC LIMIT 100`, [laz, logistik, u.id]),
    susun ? lihatTitik(null) : { rows: [] },
    susun ? db.query("SELECT d.laz_id, l.nama AS laz, count(*) AS n FROM paket k JOIN dam d ON d.id = k.dam_id JOIN laz l ON l.id = d.laz_id WHERE k.status = 'DI_GUDANG' AND k.gudang_id = $1 GROUP BY 1, 2 ORDER BY 1", [u.lembaga_id]) : { rows: [] },
    susun ? db.query("SELECT id, nama FROM pengguna WHERE peran = 'petugas_pengiriman' AND lembaga_id = $1 AND status = 'AKTIF' AND demo = $2 ORDER BY id", [u.lembaga_id, u.demo]) : { rows: [] }]);
  return { data: { surat, titik: titik.filter((t) => t.menunggu > 0), stok, petugas } };
}
// hanyaPaket: nomor paket tertentu, dipakai lib/simulasi.js. Tidak bisa diisi dari permintaan.
async function susunSurat({ u, body, catat, catatBanyak, hanyaPaket = null }) {
  const titik = Number(body.titik_id), petugas = Number(body.petugas_id), jumlah = Number(body.jumlah);
  if (!Number.isSafeInteger(titik) || titik < 1) tolak(422, 'Pilih titik serah terima.');
  if (!Number.isSafeInteger(petugas) || petugas < 1) tolak(422, 'Pilih petugas pengiriman.');
  if (!Number.isInteger(jumlah) || jumlah < 1 || jumlah > MAKS_SEKALI) tolak(422, `Isi jumlah paket, 1 sampai ${MAKS_SEKALI}.`);
  return db.transaksi(async (c) => {
    // Baris titik dikunci, jadi mustahik yang sama tidak masuk ke dua surat jalan.
    const { rows: [t] } = await c.query('SELECT id, laz_id FROM titik WHERE id = $1 FOR UPDATE', [titik]);
    if (!t) tolak(422, 'Pilih titik serah terima.');
    const { rows: [p] } = await c.query("SELECT id FROM pengguna WHERE id = $1 AND peran = 'petugas_pengiriman' AND lembaga_id = $2 AND status = 'AKTIF' AND demo = $3", [petugas, u.lembaga_id, u.demo]);
    if (!p) tolak(422, 'Pilih petugas pengiriman.');
    const { rows: orang } = await c.query('SELECT m.id FROM mustahik m WHERE m.titik_id = $1 AND NOT EXISTS (SELECT 1 FROM paket k WHERE k.mustahik_id = m.id) ORDER BY m.id LIMIT $2', [titik, jumlah]);
    if (orang.length < jumlah) tolak(409, `Baru ${orang.length} mustahik di titik ini yang belum mendapat paket.`);
    const { rows: isi } = await c.query("SELECT k.id, k.nomor, d.nomor AS dam FROM paket k JOIN dam d ON d.id = k.dam_id WHERE k.status = 'DI_GUDANG' AND k.gudang_id = $1 AND d.laz_id = $2 AND ($4::text[] IS NULL OR k.nomor = ANY ($4)) ORDER BY k.id LIMIT $3 FOR UPDATE OF k SKIP LOCKED", [u.lembaga_id, t.laz_id, jumlah, hanyaPaket]);
    if (isi.length < jumlah) tolak(409, `Baru ${isi.length} paket dari LAZ ini yang tersedia di gudang.`);
    // Nomor surat memakai kunci tersendiri supaya urut dan tidak bentrok.
    await c.query('SELECT pg_advisory_xact_lock(481450)');
    const { rows: [{ nomor }] } = await c.query("SELECT 'SJ' || right(m.tahun_h::text, 2) || '-' || lpad((count(s.id) + 1)::text, 5, '0') AS nomor FROM musim m LEFT JOIN surat_jalan s ON starts_with(s.nomor, 'SJ' || right(m.tahun_h::text, 2)) WHERE m.aktif GROUP BY m.tahun_h");
    const { rows: [s] } = await c.query('INSERT INTO surat_jalan (nomor, gudang_id, titik_id, jumlah, disusun_oleh, petugas_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [nomor, u.lembaga_id, titik, jumlah, u.id, petugas]);
    await c.query("UPDATE paket k SET status = 'DIMUAT', surat_id = $1, mustahik_id = x.orang FROM unnest($2::bigint[], $3::bigint[]) AS x (paket, orang) WHERE k.id = x.paket", [s.id, isi.map((x) => x.id), orang.map((x) => x.id)]);
    await catat(c, { aksi: 'SURAT_JALAN_DISUSUN', laz: t.laz_id, objek: nomor, sesudah: 'DISIAPKAN', data: { jumlah } });
    await catatBanyak(c, isi.map((x) => ({ aksi: 'PAKET_DIMUAT', laz: t.laz_id, dam: x.dam, objek: x.nomor, sebelum: 'DI_GUDANG', sesudah: 'DIMUAT', data: { surat: nomor } })));
    return { status: 201, data: { nomor, jumlah } };
  });
}
async function kunciSurat(c, u, nomor) {
  const { rows: [s] } = await c.query('SELECT s.*, t.laz_id FROM surat_jalan s JOIN titik t ON t.id = s.titik_id WHERE s.nomor = $1 FOR UPDATE OF s', [nomor]);
  if (!s) tolak(404, 'Surat jalan tidak ditemukan.');
  if (s.gudang_id !== u.lembaga_id) tolak(404, 'Surat jalan tidak ditemukan.', true);
  return s;
}
async function batalkanSurat({ u, par, catat }) {
  return db.transaksi(async (c) => {
    const s = await kunciSurat(c, u, par);
    if (s.status !== 'DISIAPKAN') tolak(409, 'Hanya surat jalan yang belum berangkat yang bisa dibatalkan.');
    await c.query("UPDATE paket SET status = 'DI_GUDANG', surat_id = NULL, mustahik_id = NULL WHERE surat_id = $1 AND status = 'DIMUAT'", [s.id]);
    await c.query("UPDATE surat_jalan SET status = 'DIBATALKAN' WHERE id = $1", [s.id]);
    await catat(c, { aksi: 'SURAT_JALAN_DIBATALKAN', laz: s.laz_id, objek: par, sebelum: 'DISIAPKAN', sesudah: 'DIBATALKAN', data: { jumlah: s.jumlah } });
    return { data: { ok: true } };
  });
}
async function berangkat({ u, body, par, catat, catatBanyak }) {
  return db.transaksi(async (c) => {
    const s = await kunciSurat(c, u, par);
    if (s.petugas_id !== u.id) tolak(403, 'Surat jalan ini ditugaskan ke petugas lain.');
    if (s.status !== 'DISIAPKAN') tolak(409, 'Surat jalan ini sudah berangkat atau dibatalkan.');
    if (Number(body.jumlah) !== s.jumlah) tolak(409, 'Jumlah paket di truk berbeda dari surat jalan. Hitung ulang, atau minta gudang membatalkan dan menyusunnya lagi.');
    await c.query("UPDATE surat_jalan SET status = 'DIKIRIM', berangkat_pada = now() WHERE id = $1", [s.id]);
    const { rows } = await c.query("UPDATE paket k SET status = 'DIKIRIM' FROM dam d WHERE d.id = k.dam_id AND k.surat_id = $1 AND k.status = 'DIMUAT' RETURNING k.nomor, d.nomor AS dam", [s.id]);
    if (rows.length !== s.jumlah) throw new Error(`Surat ${par}: ${rows.length} paket dari ${s.jumlah}`);
    await catat(c, { aksi: 'SURAT_JALAN_BERANGKAT', laz: s.laz_id, objek: par, sebelum: 'DISIAPKAN', sesudah: 'DIKIRIM', data: { jumlah: s.jumlah } });
    await catatBanyak(c, rows.map((x) => ({ aksi: 'PAKET_DIKIRIM', laz: s.laz_id, dam: x.dam, objek: x.nomor, sebelum: 'DIMUAT', sesudah: 'DIKIRIM', data: { surat: par } })));
    await sla.mulai(c, { kode: 'SERAH_TERIMA', objek: par, lembaga: s.gudang_id, laz: s.laz_id });
    return { data: { ok: true } };
  });
}
async function rincianSurat({ u, par }) {
  const { laz, logistik, rph } = cakupan(u);
  const { rows: [s] } = await db.query(`SELECT s.id, s.nomor, s.status, s.jumlah, s.berangkat_pada, s.selesai_pada, t.nama AS titik, t.desa, t.kab_kota, p.nama AS petugas, s.petugas_id = $3 AS milik_saya FROM surat_jalan s JOIN titik t ON t.id = s.titik_id JOIN pengguna p ON p.id = s.petugas_id WHERE ${LINGKUP_SURAT} AND s.nomor = $4`, [laz, logistik, u.id, par]);
  if (!s || rph !== null) tolak(404, 'Surat jalan tidak ditemukan.', true);
  const { id, ...surat } = s;
  const { rows } = await db.query(`SELECT ${KOLOM} ${DARI} WHERE k.surat_id = $1 ORDER BY k.id`, [id]);
  return { data: { surat, paket: rows.map((x) => bentuk(u, x)) } };
}

/* ---------- serah terima ---------- */
// Surat jalan selesai setelah semua paketnya diterima, kembali, atau tercatat sebagai selisih.
async function tutupSurat(c, k) {
  const { rowCount } = await c.query("UPDATE surat_jalan s SET status = 'SELESAI', selesai_pada = now() WHERE s.id = $1 AND s.status = 'DIKIRIM' AND NOT EXISTS (SELECT 1 FROM paket WHERE surat_id = s.id AND status = 'DIKIRIM')", [k.surat_id]);
  // Serah terima yang direkam tanpa sinyal dihitung selesai saat paketnya diserahkan, bukan saat ponselnya tersambung lagi.
  if (rowCount) await c.query(`UPDATE sla_jam SET selesai = coalesce((SELECT greatest(max(r.waktu), max(k.dilaporkan_pada)) FROM paket k LEFT JOIN serah_terima r ON r.paket_id = k.id WHERE k.surat_id = $1), now())
    WHERE kode = 'SERAH_TERIMA' AND objek = $2 AND selesai IS NULL`, [k.surat_id, k.surat]);
}
const milikPengirim = (u, k) => {
  if (k.petugas_id !== u.id) tolak(403, 'Paket ini dibawa petugas lain.');
  if (k.status !== 'DIKIRIM') tolak(409, k.status === 'DITERIMA' ? 'Paket ini sudah diserahkan.' : 'Paket ini tidak sedang dalam pengiriman.');
};
async function serahkan({ u, body, par, demo, catat }) {
  const nomor = nomorPaket(par), k0 = hewan.bacaKiriman(body, demo);
  if (!k0.foto) tolak(422, 'Foto serah terima belum ada.');
  if (!body.ttd) tolak(422, 'Tanda tangan penerima belum ada.');
  const ttd = hewan.bacaFoto(body.ttd);
  if (!k0.lokasi || k0.lokasi.akurasi > hewan.AKURASI_MAKS) tolak(422, 'Lokasi GPS belum cukup tepat. Tunggu sebentar di tempat terbuka.');
  return hewan.denganFoto([k0.foto, ttd], async (c, simpanFoto) => {
    const k = await kunciPaket(c, u, nomor);
    milikPengirim(u, k);
    const waktu = hewan.waktuLuring(k0, k.berangkat_pada);
    if ((await c.query('SELECT 1 FROM bukti WHERE sha256 = $1', [k0.foto.sha])).rowCount) tolak(409, 'Foto ini sudah pernah dipakai sebagai bukti. Ambil foto baru.');
    try {
      await c.query('INSERT INTO serah_terima (paket_id, mustahik_id, foto_sha, ttd_sha, lat, lng, akurasi_m, waktu_perangkat, oleh, contoh, waktu, luring) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, coalesce($11, now()), $12)',
        [k.id, k.mustahik_id, k0.foto.sha, ttd.sha, k0.lokasi.lat, k0.lokasi.lng, k0.lokasi.akurasi, k0.waktu, u.id, k0.contoh, waktu, waktu !== null]);
    } catch (e) {
      if (e.constraint === 'serah_terima_foto_sha_key') tolak(409, 'Foto ini sudah pernah dipakai sebagai bukti. Ambil foto baru.');
      if (e.constraint === 'serah_terima_ttd_sha_key') tolak(409, 'Tanda tangan ini sudah pernah dipakai. Minta penerima menandatangani lagi.');
      throw e;
    }
    await c.query("UPDATE paket SET status = 'DITERIMA' WHERE id = $1", [k.id]);
    // Koordinat dan identitas mustahik tidak ditulis ke jejak audit, karena catatannya tidak bisa dihapus.
    await selesaikan(c, k, catat, { aksi: 'PAKET_DITERIMA', laz: k.laz_id, dam: k.dam, objek: nomor, sebelum: 'DIKIRIM', sesudah: 'DITERIMA', data: { surat: k.surat, sha256: k0.foto.sha, ttd: ttd.sha, contoh: k0.contoh || undefined, luring: k0.luring || undefined } });
    await simpanFoto();
    return { status: 201, data: { ok: true } };
  });
}
// Catatan paketnya ditulis setelah baris DAM dikunci, jadi dua paket terakhir yang bersamaan tetap menerbitkan satu sertifikat.
async function selesaikan(c, k, catat, catatan) {
  const { rows: [d] } = await c.query('SELECT status FROM dam WHERE id = $1 FOR UPDATE', [k.dam_id]);
  await catat(c, catatan);
  await tutupSurat(c, k);
  const { rows: [n] } = await c.query("SELECT count(*) FILTER (WHERE status = 'DITERIMA') AS diterima, count(*) FILTER (WHERE status NOT IN ('DITERIMA', 'SELISIH_DISETUJUI')) AS sisa FROM paket WHERE dam_id = $1", [k.dam_id]);
  if (n.sisa || !n.diterima || d.status !== 'DISEMBELIH') return;
  await c.query("UPDATE dam SET status = 'DAGING_DISALURKAN' WHERE id = $1", [k.dam_id]);
  await catat(c, { aksi: 'DAGING_DISALURKAN', laz: k.laz_id, dam: k.dam, sebelum: 'DISEMBELIH', sesudah: 'DAGING_DISALURKAN', data: { diterima: n.diterima } });
  await sertifikat.terbitkan(c, k.dam_id, catat);
}
async function laporkan({ u, body, par, catat }) {
  const nomor = nomorPaket(par), sebab = teks(body.sebab), status = Object.hasOwn(SEBAB, sebab) ? SEBAB[sebab] : tolak(422, 'Pilih yang terjadi pada paket ini.'), a = alasan(body.alasan, 'penjelasannya');
  if (sebab === 'RUSAK' && !body.foto) tolak(422, 'Tambahkan foto paket yang rusak.');
  const foto = body.foto ? berkas.bacaFoto(body.foto) : null;
  return hewan.denganFoto(foto ? [foto] : [], async (c, simpanFoto) => {
    const k = await kunciPaket(c, u, nomor);
    if (u.peran === 'petugas_pengiriman') milikPengirim(u, k);
    else if (!['DIKEMAS', 'DI_GUDANG', 'KEMBALI'].includes(k.status)) tolak(409, 'Paket ini tidak sedang di gudang.');
    else if (sebab === 'KEMBALI') tolak(422, 'Pilih rusak atau hilang.');
    // Mustahiknya kembali menunggu paket pengganti.
    await c.query('UPDATE paket SET status = $2, sebab = $3, catatan = $4, dilaporkan_oleh = $5, dilaporkan_pada = now(), mustahik_id = NULL WHERE id = $1', [k.id, status, sebab, a, u.id]);
    await catat(c, { aksi: sebab === 'KEMBALI' ? 'PAKET_KEMBALI' : 'PAKET_SELISIH', laz: k.laz_id, dam: k.dam, objek: nomor, sebelum: k.status, sesudah: status, alasan: a, data: { sebab, sha256: foto?.sha } });
    if (foto) await lampiran.tempel(c, u, 'PAKET_BERMASALAH', 'paket_id', [k.id], foto);
    if (k.status === 'DIKIRIM') await tutupSurat(c, k);
    await simpanFoto();
    return { data: { ok: true } };
  });
}
async function putuskanSelisih({ u, body, par, catat }) {
  const nomor = nomorPaket(par), a = alasan(body.tindak_lanjut, 'tindak lanjutnya');
  return db.transaksi(async (c) => {
    const k = await kunciPaket(c, u, nomor);
    if (k.status !== 'SELISIH') tolak(409, 'Paket ini tidak sedang menunggu keputusan.');
    await c.query("UPDATE paket SET status = 'SELISIH_DISETUJUI', diputus_oleh = $2, diputus_pada = now(), tindak_lanjut = $3 WHERE id = $1", [k.id, u.id, a]);
    await selesaikan(c, k, catat, { aksi: 'SELISIH_PAKET_DITUTUP', laz: k.laz_id, dam: k.dam, objek: nomor, sebelum: 'SELISIH', sesudah: 'SELISIH_DISETUJUI', alasan: a });
    return { data: { ok: true } };
  });
}

/* ---------- untuk DAM dan dasbor ---------- */
async function untukDam(id) {
  const { rows } = await db.query('SELECT k.nomor, k.berat_kg::float8 AS berat, k.status, k.dikemas_pada, r.waktu AS diterima_pada, t.desa, t.kab_kota FROM paket k LEFT JOIN serah_terima r ON r.paket_id = k.id LEFT JOIN surat_jalan s ON s.id = k.surat_id LEFT JOIN titik t ON t.id = s.titik_id WHERE k.dam_id = $1 ORDER BY k.urut', [id]);
  return rows;
}
const HARI_INI = (k) => `(${k} AT TIME ZONE 'Asia/Jakarta')::date = (now() AT TIME ZONE 'Asia/Jakarta')::date`;
async function ringkasan({ u, q }) {
  const p = pLingkup(u, q), dari = `${DARI} WHERE ${LINGKUP}`;
  const [total, surat, wilayah, terbaru, selisih] = await Promise.all([
    db.query(`SELECT count(*) AS dikemas, coalesce(sum(k.berat_kg), 0)::float8 AS berat, count(*) FILTER (WHERE k.status = 'DIKEMAS') AS menuju_gudang, count(*) FILTER (WHERE k.status = 'DI_GUDANG') AS stok, coalesce(sum(k.berat_kg) FILTER (WHERE k.status = 'DI_GUDANG'), 0)::float8 AS berat_stok,
        count(*) FILTER (WHERE k.status = 'DIMUAT') AS dimuat, count(*) FILTER (WHERE k.status = 'DIKIRIM') AS dikirim, count(*) FILTER (WHERE k.status = 'KEMBALI') AS kembali, count(*) FILTER (WHERE k.status = 'DITERIMA') AS diterima, count(*) FILTER (WHERE k.status = 'SELISIH') AS selisih,
        count(*) FILTER (WHERE k.status = 'SELISIH_DISETUJUI') AS selisih_tutup, count(*) FILTER (WHERE ${HARI_INI('r.waktu')}) AS hari_ini, count(DISTINCT s.titik_id) FILTER (WHERE ${HARI_INI('r.waktu')}) AS titik_hari_ini ${dari}`, p),
    lihatSurat({ u }),
    db.query(`SELECT t.kab_kota AS nama, count(*) AS n, count(*) FILTER (WHERE k.status = 'DITERIMA') AS diterima ${dari} AND k.status IN ('DIMUAT', 'DIKIRIM', 'DITERIMA') GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 8`, p),
    db.query(`SELECT t.nama AS titik, t.kab_kota, s.nomor AS surat, count(*) FILTER (WHERE k.status = 'DITERIMA') AS diterima, s.jumlah, max(r.waktu) AS waktu ${dari} AND r.waktu IS NOT NULL GROUP BY s.id, t.id ORDER BY max(r.waktu) DESC LIMIT 6`, p),
    db.query(`SELECT k.nomor, k.sebab, l.nama AS laz, k.dilaporkan_pada ${dari} AND k.status = 'SELISIH' ORDER BY k.dilaporkan_pada LIMIT 10`, p)]);
  return { data: { total: total.rows[0], surat: surat.data.surat.filter((s) => ['DISIAPKAN', 'DIKIRIM'].includes(s.status)), wilayah: wilayah.rows, terbaru: terbaru.rows, selisih: selisih.rows } };
}
module.exports = { kunciPaket, samarNama, kemas, label, lihat, rincian, masuk, daftarTitik, rincianTitik, catatMustahik, lihatSurat, susunSurat, batalkanSurat, berangkat, rincianSurat, serahkan, laporkan, putuskanSelisih, untukDam, ringkasan };
