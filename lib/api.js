// API internal aplikasi (/api/app/*): masuk, pendaftaran jemaah, dasbor, jejak audit, dan pengguna.
// Hak akses: admin melihat semua lembaga; amil hanya lembaganya sendiri; pengawas hanya membaca.
'use strict';
const db = require('./db');
const audit = require('./audit');
const K = require('./kripto');

const SESI_JAM = 12;
const COOKIE = 'sidam_sesi';
const PER_HALAMAN = 25;

class Galat extends Error { constructor(status, pesan) { super(pesan); this.status = status; } }
const tolak = (status, pesan) => { throw new Galat(status, pesan); };

/* ---------- pembatas percobaan (per proses) ---------- */
function pembatas(maks, menit) {
  const m = new Map();
  setInterval(() => { for (const [k, v] of m) if (v.sampai < Date.now()) m.delete(k); }, 60e3).unref();
  const ambil = (k) => { const v = m.get(k); return v && v.sampai >= Date.now() ? v : null; };
  return {
    penuh: (k) => (ambil(k)?.n ?? 0) >= maks,
    tambah: (k) => { const v = ambil(k); if (v) v.n++; else m.set(k, { n: 1, sampai: Date.now() + menit * 60e3 }); },
    reset: (k) => m.delete(k),
  };
}
const gagalAkun = pembatas(5, 15), gagalIp = pembatas(30, 15), gagalCari = pembatas(20, 15);

/* ---------- validasi ---------- */
const teks = (v) => (typeof v === 'string' ? v.trim() : '');
const angka = (v) => teks(v).replace(/[\s.-]/g, '');
const wajib = (v, pola, pesan) => (pola.test(v) ? v : tolak(422, pesan));
const polaLike = (q) => '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
function tanggal(v) {
  const t = teks(v), d = new Date(t + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== t) tolak(422, 'Tanggal lahir belum benar.');
  return t;
}
function sandiBaru(v) {
  if (typeof v !== 'string' || v.length < 10 || v.length > 200) tolak(422, 'Kata sandi baru minimal 10 karakter.');
  return v;
}

/* ---------- sesi ---------- */
let sandiSemu;
async function masuk({ body, ip, https }) {
  const username = teks(body.username).toLowerCase().slice(0, 100), sandi = typeof body.sandi === 'string' ? body.sandi.slice(0, 200) : '';
  const kunci = username + '|' + ip;
  if (gagalAkun.penuh(kunci) || gagalIp.penuh(ip)) tolak(429, 'Terlalu banyak percobaan. Coba lagi 15 menit lagi.');
  const { rows: [u] } = await db.query('SELECT id, username, sandi, aktif, laz_id FROM pengguna WHERE username = $1', [username]);
  // Tetap menghitung hash untuk akun yang tidak ada, supaya waktunya tidak membocorkan nama pengguna.
  sandiSemu ??= await K.hashSandi(K.sandiAcak());
  const cocok = await K.cekSandi(sandi, u ? u.sandi : sandiSemu);
  if (!u || !cocok || !u.aktif) {
    gagalAkun.tambah(kunci); gagalIp.tambah(ip);
    tolak(401, 'Nama pengguna atau kata sandi salah.');
  }
  gagalAkun.reset(kunci);
  const token = K.tokenBaru();
  await db.transaksi(async (c) => {
    await c.query('DELETE FROM sesi WHERE berlaku_sampai < now()');
    await c.query('INSERT INTO sesi (token_hash, pengguna_id, berlaku_sampai) VALUES ($1, $2, now() + make_interval(hours => $3))', [K.hashToken(token), u.id, SESI_JAM]);
    await audit.catat(c, { aksi: 'MASUK', aktor: u.username, laz: u.laz_id });
  });
  return { data: { ok: true }, cookie: `${COOKIE}=${token}; Path=/api/app; HttpOnly; SameSite=Strict; Max-Age=${SESI_JAM * 3600}${https ? '; Secure' : ''}` };
}
const ambilToken = (req) => (req.headers.cookie || '').split(/;\s*/).find((x) => x.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
async function penggunaDari(req) {
  const t = ambilToken(req);
  if (!t) return null;
  const { rows: [u] } = await db.query(`
    SELECT p.id, p.username, p.nama, p.peran, p.laz_id, l.nama AS laz_nama, l.kode AS laz_kode
    FROM sesi s JOIN pengguna p ON p.id = s.pengguna_id LEFT JOIN laz l ON l.id = p.laz_id
    WHERE s.token_hash = $1 AND s.berlaku_sampai > now() AND p.aktif`, [K.hashToken(t)]);
  return u || null;
}
async function keluar({ req }) {
  const t = ambilToken(req);
  if (t) await db.query('DELETE FROM sesi WHERE token_hash = $1', [K.hashToken(t)]);
  return { data: { ok: true }, cookie: `${COOKIE}=; Path=/api/app; HttpOnly; SameSite=Strict; Max-Age=0` };
}
async function saya({ u }) {
  const [{ rows: [musim] }, { rows: laz }] = await Promise.all([
    db.query('SELECT tahun_h, tahun_m, nominal FROM musim WHERE aktif'), db.query('SELECT id, kode, nama FROM laz ORDER BY id')]);
  return { data: { pengguna: u, musim, laz } };
}
async function gantiSandi({ u, body, req }) {
  const kunci = 'ganti|' + u.id;
  if (gagalAkun.penuh(kunci)) tolak(429, 'Terlalu banyak percobaan. Coba lagi 15 menit lagi.');
  const baru = sandiBaru(body.baru);
  const { rows: [p] } = await db.query('SELECT sandi FROM pengguna WHERE id = $1', [u.id]);
  if (!(await K.cekSandi(typeof body.lama === 'string' ? body.lama.slice(0, 200) : '', p.sandi))) { gagalAkun.tambah(kunci); tolak(422, 'Kata sandi lama salah.'); }
  const hash = await K.hashSandi(baru);
  await db.transaksi(async (c) => {
    await c.query('UPDATE pengguna SET sandi = $2 WHERE id = $1', [u.id, hash]);
    await c.query('DELETE FROM sesi WHERE pengguna_id = $1 AND token_hash <> $2', [u.id, K.hashToken(ambilToken(req))]);
    await audit.catat(c, { aksi: 'SANDI_DIGANTI', aktor: u.username, laz: u.laz_id });
  });
  return { data: { ok: true } };
}

/* ---------- pendaftaran ---------- */
// Amil harus tahu nomor porsi DAN tanggal lahir, sehingga daftar kuota tidak bisa ditelusuri bebas.
async function cekJemaah({ u, body }) {
  const porsi = wajib(angka(body.porsi), /^\d{10}$/, 'Nomor porsi harus 10 digit.');
  const lahir = tanggal(body.tgl_lahir);
  if (gagalCari.penuh(u.id)) tolak(429, 'Terlalu banyak pencarian yang tidak cocok. Coba lagi 15 menit lagi.');
  const { rows: [j] } = await db.query(`
    SELECT j.id, j.porsi, j.nama, j.tgl_lahir, j.alamat, j.kab_kota, j.prioritas_lansia, i.label AS sumber,
           d.nomor AS dam_nomor, d.laz_id AS dam_laz
    FROM jemaah j JOIN impor i ON i.id = j.impor_id
    LEFT JOIN dam d ON d.jemaah_id = j.id AND d.status <> 'DIBATALKAN' AND d.tahun_h = (SELECT tahun_h FROM musim WHERE aktif)
    WHERE j.porsi = $1 AND j.tgl_lahir = $2`, [porsi, lahir]);
  if (!j) { gagalCari.tambah(u.id); tolak(404, 'Nomor porsi dan tanggal lahir ini tidak ditemukan di daftar kuota. Periksa lagi keduanya.'); }
  const { dam_nomor, dam_laz, ...jemaah } = j;
  // Nomor DAM milik lembaga lain tidak dibuka ke amil.
  const terdaftar = dam_nomor ? { nomor: u.laz_id && u.laz_id !== dam_laz ? null : dam_nomor } : null;
  return { data: { jemaah, terdaftar } };
}

async function daftarkan({ u, body }) {
  const porsi = wajib(angka(body.porsi), /^\d{10}$/, 'Nomor porsi harus 10 digit.');
  const lahir = tanggal(body.tgl_lahir);
  const nik = wajib(angka(body.nik), /^\d{16}$/, 'NIK harus 16 digit.');
  const rekening = wajib(angka(body.rekening), /^\d{10,16}$/, 'Nomor rekening harus 10 sampai 16 digit.');
  const hp = wajib(angka(body.hp).replace(/^\+?62/, '0'), /^08\d{8,11}$/, 'Nomor HP harus diawali 08 atau +62.');
  const laz = u.peran === 'amil' ? u.laz_id : Number(body.laz_id);
  if (!Number.isInteger(laz) || laz < 1 || laz > 11) tolak(422, 'Pilih LAZ pelaksana.');
  if (body.pernyataan !== true) tolak(422, 'Pernyataan jemaah harus disetujui.');
  if (gagalCari.penuh(u.id)) tolak(429, 'Terlalu banyak pencarian yang tidak cocok. Coba lagi 15 menit lagi.');
  try {
    return await db.transaksi(async (c) => {
      const { rows: [j] } = await c.query('SELECT id, nama FROM jemaah WHERE porsi = $1 AND tgl_lahir = $2', [porsi, lahir]);
      if (!j) { gagalCari.tambah(u.id); tolak(404, 'Jemaah tidak ditemukan di daftar kuota.'); }
      // Baris musim terkunci sampai commit, jadi nomor DAM urut tanpa celah walau pendaftaran bersamaan.
      const { rows: [m] } = await c.query('UPDATE musim SET nomor_terakhir = nomor_terakhir + 1 WHERE aktif RETURNING tahun_h, awalan, nominal, nomor_terakhir');
      const nomor = `${m.awalan}-${String(m.nomor_terakhir).padStart(6, '0')}`;
      await c.query(`
        INSERT INTO dam (nomor, tahun_h, jemaah_id, laz_id, nominal, nik_enc, nik_indeks, nik_samar, rekening_enc, rekening_samar, hp_enc, hp_samar, didaftarkan_oleh, didaftarkan_pada)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13, now())`,
      [nomor, m.tahun_h, j.id, laz, m.nominal, K.enkripsi(nik), K.indeks(nik), K.samar(nik, 4, 2), K.enkripsi(rekening), K.samar(rekening, 0, 4), K.enkripsi(hp), K.samar(hp, 4, 3), u.id]);
      const a = await audit.catat(c, { aksi: 'DAM_TERDAFTAR', aktor: u.username, laz, dam: nomor, data: { nominal: m.nominal, status: 'MENUNGGU_PEMBAYARAN', pernyataan: 'formulir ditandatangani jemaah' } });
      return { status: 201, data: { nomor, nama: j.nama, laz_id: laz, nominal: m.nominal, audit: a } };
    });
  } catch (e) {
    if (e.constraint === 'dam_satu_per_jemaah') tolak(409, 'Jemaah ini sudah terdaftar untuk musim ini.');
    if (e.constraint === 'dam_satu_per_nik') tolak(409, 'NIK ini sudah dipakai pada pendaftaran lain. Periksa lagi NIK-nya.');
    throw e;
  }
}

async function batalkan({ u, body, par }) {
  const alasan = teks(body.alasan).slice(0, 300);
  if (alasan.length < 5) tolak(422, 'Tulis alasan pembatalan, minimal 5 huruf.');
  return db.transaksi(async (c) => {
    const { rows: [d] } = await c.query('SELECT id, status, laz_id FROM dam WHERE nomor = $1 AND ($2::int IS NULL OR laz_id = $2) FOR UPDATE', [par, u.laz_id]);
    if (!d) tolak(404, 'Nomor DAM tidak ditemukan.');
    if (d.status !== 'MENUNGGU_PEMBAYARAN') tolak(409, 'Hanya pendaftaran yang belum dibayar yang bisa dibatalkan.');
    await c.query("UPDATE dam SET status = 'DIBATALKAN', alasan_batal = $2, dibatalkan_pada = now() WHERE id = $1", [d.id, alasan]);
    // Alasan ditulis bebas dan bisa memuat nama, jadi hanya disimpan di tabel dam.
    await audit.catat(c, { aksi: 'DAM_DIBATALKAN', aktor: u.username, laz: d.laz_id, dam: par });
    return { data: { ok: true } };
  });
}

/* ---------- dasbor ---------- */
async function ringkasan({ u }) {
  const p = [u.laz_id], f = "($1::int IS NULL OR d.laz_id = $1) AND d.tahun_h = (SELECT tahun_h FROM musim WHERE aktif)";
  const [t, kab, laz, hari] = await Promise.all([
    db.query(`SELECT count(*) FILTER (WHERE status <> 'DIBATALKAN') AS terdaftar,
        count(*) FILTER (WHERE status = 'MENUNGGU_PEMBAYARAN') AS menunggu,
        count(*) FILTER (WHERE status = 'DIBATALKAN') AS batal,
        coalesce(sum(nominal) FILTER (WHERE status <> 'DIBATALKAN'), 0)::float8 AS nilai,
        count(*) FILTER (WHERE status <> 'DIBATALKAN' AND (didaftarkan_pada AT TIME ZONE 'Asia/Jakarta')::date = (now() AT TIME ZONE 'Asia/Jakarta')::date) AS hari_ini
      FROM dam d WHERE ${f}`, p),
    db.query(`SELECT j.kab_kota AS nama, count(*) AS n FROM dam d JOIN jemaah j ON j.id = d.jemaah_id WHERE ${f} AND d.status <> 'DIBATALKAN' GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 8`, p),
    u.laz_id ? { rows: [] } : db.query("SELECT l.nama, count(d.id) AS n FROM laz l LEFT JOIN dam d ON d.laz_id = l.id AND d.status <> 'DIBATALKAN' AND d.tahun_h = (SELECT tahun_h FROM musim WHERE aktif) GROUP BY l.id ORDER BY 2 DESC, l.id"),
    u.peran === 'amil' ? { rows: [] } : db.query(`SELECT i.label, count(j.id) AS n FROM impor i JOIN jemaah j ON j.impor_id = i.id GROUP BY i.id ORDER BY i.id DESC`),
  ]);
  return { data: { ...t.rows[0], per_kab: kab.rows, per_laz: laz.rows, kuota: hari.rows } };
}

async function daftarDam({ u, q }) {
  const cari = teks(q.get('q')).slice(0, 80), hal = Math.max(1, Math.min(100000, parseInt(q.get('hal'), 10) || 1));
  const status = q.get('status') || null;
  const p = [u.laz_id, cari ? polaLike(cari) : null, status];
  const dari = `FROM dam d JOIN jemaah j ON j.id = d.jemaah_id JOIN laz l ON l.id = d.laz_id
    WHERE ($1::int IS NULL OR d.laz_id = $1) AND ($2::text IS NULL OR d.nomor ILIKE $2 OR j.nama ILIKE $2 OR j.porsi LIKE $2) AND ($3::text IS NULL OR d.status = $3)`;
  const [n, r] = await Promise.all([
    db.query(`SELECT count(*) AS n ${dari}`, p),
    db.query(`SELECT d.nomor, d.status, d.didaftarkan_pada, j.nama, j.porsi, j.kab_kota, l.nama AS laz ${dari} ORDER BY d.id DESC LIMIT ${PER_HALAMAN} OFFSET $4`, [...p, (hal - 1) * PER_HALAMAN]),
  ]);
  return { data: { total: n.rows[0].n, hal, per_halaman: PER_HALAMAN, baris: r.rows } };
}

async function rincianDam({ u, par }) {
  const { rows: [d] } = await db.query(`
    SELECT d.nomor, d.status, d.nominal, d.nik_samar, d.rekening_samar, d.hp_samar, d.didaftarkan_pada, d.dibatalkan_pada, d.alasan_batal,
           j.nama, j.porsi, j.tgl_lahir, j.alamat, j.kab_kota, l.nama AS laz, p.nama AS petugas
    FROM dam d JOIN jemaah j ON j.id = d.jemaah_id JOIN laz l ON l.id = d.laz_id JOIN pengguna p ON p.id = d.didaftarkan_oleh
    WHERE d.nomor = $1 AND ($2::int IS NULL OR d.laz_id = $2)`, [par, u.laz_id]);
  if (!d) tolak(404, 'Nomor DAM tidak ditemukan.');
  const { rows } = await db.query('SELECT no, isi, hash_sebelum, hash FROM audit WHERE dam_nomor = $1 ORDER BY no', [par]);
  return { data: { dam: d, jejak: rows.map(bentukAudit) } };
}

/* ---------- jejak audit ---------- */
const bentukAudit = (r) => { const i = JSON.parse(r.isi); return { no: r.no, waktu: i.waktu, aktor: i.aktor, aksi: i.aksi, dam: i.dam, data: i.data, hash_sebelum: r.hash_sebelum, hash: r.hash }; };
async function daftarAudit({ u, q }) {
  const sebelum = parseInt(q.get('sebelum'), 10) || null;
  const { rows } = await db.query('SELECT no, isi, hash_sebelum, hash FROM audit WHERE ($1::int IS NULL OR laz_id = $1) AND ($2::bigint IS NULL OR no < $2) ORDER BY no DESC LIMIT 50', [u.laz_id, sebelum]);
  return { data: { baris: rows.map(bentukAudit), lagi: rows.length === 50 } };
}
const verifikasiAudit = async () => ({ data: await audit.verifikasi() });

/* ---------- pengguna (admin) ---------- */
const daftarPengguna = async () => ({ data: (await db.query('SELECT p.id, p.username, p.nama, p.peran, p.aktif, l.nama AS laz FROM pengguna p LEFT JOIN laz l ON l.id = p.laz_id ORDER BY p.id')).rows });
async function buatPengguna({ u, body }) {
  const username = wajib(teks(body.username).toLowerCase(), /^[a-z0-9._-]{3,40}$/, 'Nama pengguna 3 sampai 40 karakter: huruf kecil, angka, titik, atau strip.');
  const nama = wajib(teks(body.nama), /^.{2,100}$/, 'Isi nama lengkap.');
  const peran = wajib(teks(body.peran), /^(admin|amil|pengawas)$/, 'Pilih peran.');
  const laz = peran === 'amil' ? Number(body.laz_id) : null;
  if (peran === 'amil' && !(Number.isInteger(laz) && laz >= 1 && laz <= 11)) tolak(422, 'Pilih lembaga untuk amil.');
  const sandi = K.sandiAcak(), hash = await K.hashSandi(sandi);
  try {
    await db.transaksi(async (c) => {
      await c.query('INSERT INTO pengguna (username, nama, peran, laz_id, sandi) VALUES ($1,$2,$3,$4,$5)', [username, nama, peran, laz, hash]);
      await audit.catat(c, { aksi: 'PENGGUNA_DIBUAT', aktor: u.username, laz, data: { username, peran } });
    });
  } catch (e) { if (e.constraint === 'pengguna_username_key') tolak(409, 'Nama pengguna sudah dipakai.'); throw e; }
  return { status: 201, data: { username, sandi } };
}
async function ubahPengguna({ u, body, par }) {
  const id = Number(par);
  if (!Number.isSafeInteger(id)) tolak(404, 'Pengguna tidak ditemukan.');
  if (id === u.id) tolak(422, 'Akun sendiri tidak bisa diubah dari sini.');
  const aksi = { nonaktifkan: 'PENGGUNA_DINONAKTIFKAN', aktifkan: 'PENGGUNA_DIAKTIFKAN', atur_ulang: 'SANDI_DIATUR_ULANG' }[body.aksi];
  if (!aksi) tolak(422, 'Aksi tidak dikenal.');
  const sandi = body.aksi === 'atur_ulang' ? K.sandiAcak() : null, hash = sandi && await K.hashSandi(sandi);
  return db.transaksi(async (c) => {
    const { rows: [p] } = await c.query('UPDATE pengguna SET aktif = coalesce($2, aktif), sandi = coalesce($3, sandi) WHERE id = $1 RETURNING username, laz_id',
      [id, sandi ? null : body.aksi === 'aktifkan', hash]);
    if (!p) tolak(404, 'Pengguna tidak ditemukan.');
    if (body.aksi !== 'aktifkan') await c.query('DELETE FROM sesi WHERE pengguna_id = $1', [id]);
    await audit.catat(c, { aksi, aktor: u.username, laz: p.laz_id, data: { username: p.username } });
    return { data: { username: p.username, sandi } };
  });
}

/* ---------- rute ---------- */
const SEMUA = ['admin', 'amil', 'pengawas'], TULIS = ['admin', 'amil'];
const RUTE = [
  ['POST', /^\/masuk$/, null, masuk],
  ['POST', /^\/keluar$/, null, keluar],
  ['GET', /^\/saya$/, SEMUA, saya],
  ['POST', /^\/saya\/sandi$/, SEMUA, gantiSandi],
  ['POST', /^\/jemaah\/cek$/, TULIS, cekJemaah],
  ['GET', /^\/ringkasan$/, SEMUA, ringkasan],
  ['GET', /^\/dam$/, SEMUA, daftarDam],
  ['POST', /^\/dam$/, TULIS, daftarkan],
  ['GET', /^\/dam\/(DAM\d{2}-\d{6,})$/, SEMUA, rincianDam],
  ['POST', /^\/dam\/(DAM\d{2}-\d{6,})\/batal$/, TULIS, batalkan],
  ['GET', /^\/audit$/, SEMUA, daftarAudit],
  ['GET', /^\/audit\/verifikasi$/, SEMUA, verifikasiAudit],
  ['GET', /^\/pengguna$/, ['admin'], daftarPengguna],
  ['POST', /^\/pengguna$/, ['admin'], buatPengguna],
  ['POST', /^\/pengguna\/(\d{1,15})$/, ['admin'], ubahPengguna],
];

async function bacaBody(req) {
  // Tipe JSON wajib: permintaan lintas situs dengan tipe ini diblokir peramban (melengkapi SameSite=Strict).
  if (!/^application\/json\b/.test(req.headers['content-type'] || '')) tolak(415, 'Kirim data sebagai JSON.');
  const bagian = []; let n = 0;
  for await (const b of req) { n += b.length; if (n > 65536) tolak(413, 'Data terlalu besar.'); bagian.push(b); }
  let v;
  try { v = JSON.parse(Buffer.concat(bagian).toString('utf8')); } catch { tolak(400, 'JSON tidak sah.'); }
  return v && typeof v === 'object' && !Array.isArray(v) ? v : tolak(400, 'JSON tidak sah.');
}

let siap = null;
// Migrasi dijalankan sekali; jika database sedang mati, dicoba lagi pada permintaan berikutnya.
function siapkan() {
  siap ??= (async () => { K.kunciData(); await db.migrasi(); })().catch((e) => { siap = null; throw e; });
  return siap;
}

async function tangani(req, url) {
  try {
    if (!db.dikonfigurasi()) tolak(503, 'Database belum dikonfigurasi di server ini.');
    const jalur = url.pathname.slice('/api/app'.length);
    const cocok = RUTE.map((r) => [r, jalur.match(r[1])]).filter(([, m]) => m);
    if (!cocok.length) tolak(404, 'Tidak ditemukan.');
    const dapat = cocok.find(([r]) => r[0] === req.method);
    if (!dapat) tolak(405, 'Metode tidak diizinkan.');
    const [[, , peran, fn], m] = dapat;
    try { await siapkan(); } catch (e) { console.error('Database belum siap:', e.message); tolak(503, 'Database belum siap. Coba lagi sebentar.'); }
    const body = req.method === 'POST' ? await bacaBody(req) : {};
    let u = null;
    if (peran) {
      u = await penggunaDari(req);
      if (!u) tolak(401, 'Silakan masuk dulu.');
      if (!peran.includes(u.peran)) tolak(403, 'Peran Anda tidak punya akses ke bagian ini.');
    }
    // Server hanya mendengar di 127.0.0.1, jadi header ini selalu dari Nginx.
    const ip = req.headers['x-real-ip'] || req.socket.remoteAddress;
    const h = await fn({ req, u, body, q: url.searchParams, par: m[1], ip, https: req.headers['x-forwarded-proto'] === 'https' });
    return { status: h.status || 200, data: h.data, cookie: h.cookie };
  } catch (e) {
    if (e instanceof Galat) return { status: e.status, data: { galat: e.message } };
    console.error('Kesalahan API:', e.code || '', e.message); // tanpa isi permintaan, karena bisa memuat data pribadi
    return { status: 500, data: { galat: 'Terjadi kesalahan di server. Coba lagi.' } };
  }
}
module.exports = { tangani, siapkan };
