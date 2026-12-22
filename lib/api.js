// API internal aplikasi (/api/app/*): masuk, pendaftaran jemaah, dasbor, jejak audit, dan pengguna.
// Hak akses: admin melihat semua lembaga; amil hanya lembaganya sendiri; pengawas hanya membaca.
// MODE_DEMO=1 (khusus dev): jemaah dan amil masuk tanpa akun; nomor porsi + OTP menggantikan kata sandi.
//   Nama dan nomor porsi disamarkan sampai OTP benar, dasbornya selalu tersamar, dan NIK contoh boleh berulang.
// OTP_SIMULASI=1 (khusus dev): kode OTP ditampilkan di layar karena WhatsApp/SMS belum tersambung.
'use strict';
const db = require('./db');
const audit = require('./audit');
const K = require('./kripto');
const kantor = require('./kantor');

const SESI_JAM = 12;
const COOKIE = 'sidam_sesi';
const PER_HALAMAN = 25;
const MAKS_NAMA = 20;
const BUKAN_PRODUKSI = process.env.APP_ENV !== 'production';
const DEMO = BUKAN_PRODUKSI && process.env.MODE_DEMO === '1';
const OTP_SIMULASI = BUKAN_PRODUKSI && process.env.OTP_SIMULASI === '1';
const OTP_MENIT = 5, OTP_COBA = 5, TIKET_MENIT = 30;
const PENGGUNA_DEMO = { id: null, username: 'demo', nama: 'Mode demo', peran: 'demo', laz_id: null };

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
const gagalAkun = pembatas(5, 15), gagalIp = pembatas(30, 15), kuotaCari = [pembatas(40, 1), pembatas(1000, 1440)], kuotaOtp = [pembatas(10, 1), pembatas(200, 1440)];
// Menit dan harian: cukup longgar untuk demo, tetapi memperlambat penyalinan daftar.
function batasi([menit, hari], k) {
  if (menit.penuh(k)) tolak(429, 'Terlalu banyak permintaan. Tunggu satu menit, lalu coba lagi.');
  if (hari.penuh(k)) tolak(429, 'Batas permintaan hari ini sudah tercapai. Coba lagi besok.');
  menit.tambah(k); hari.tambah(k);
}

/* ---------- validasi ---------- */
const teks = (v) => (typeof v === 'string' ? v.trim() : '');
const angka = (v) => teks(v).replace(/[\s.-]/g, '');
const wajib = (v, pola, pesan) => (pola.test(v) ? v : tolak(422, pesan));
const polaLike = (q) => '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
function sandiBaru(v) {
  if (typeof v !== 'string' || v.length < 10 || v.length > 200) tolak(422, 'Kata sandi baru minimal 10 karakter.');
  return v;
}

/* ---------- samaran dan token ---------- */
// "SITI AMINAH" -> "SITI A•••••"; nama satu kata menyisakan tiga huruf depan.
const samarNama = (nama) => { const [a, ...b] = nama.split(' '); return b.length ? [a, ...b.map((k) => k[0] + '•'.repeat(k.length - 1))].join(' ') : a.slice(0, 3) + '•'.repeat(Math.max(0, a.length - 3)); };
const samarPorsi = (p) => K.samar(p, 4, 3);
const samarkan = (u, b) => (u.id === null ? { ...b, nama: samarNama(b.nama), porsi: samarPorsi(b.porsi) } : b);
// Token terenkripsi, jadi peramban bisa memegang pilihan jemaah tanpa melihat isinya.
const segel = (jenis, isi, menit) => K.enkripsi(JSON.stringify({ ...isi, jenis, sampai: Date.now() + menit * 60e3 }));
function buka(jenis, token) {
  try {
    const v = JSON.parse(K.dekripsi(token));
    if (v.jenis === jenis && v.sampai > Date.now()) return v;
  } catch { /* ditolak di bawah */ }
  return tolak(410, 'Waktu pengisian sudah habis. Cari jemaah lagi dari awal.');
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
  if (!t) return DEMO ? PENGGUNA_DEMO : null;
  const { rows: [u] } = await db.query(`
    SELECT p.id, p.username, p.nama, p.peran, p.laz_id, l.nama AS laz_nama, l.kode AS laz_kode
    FROM sesi s JOIN pengguna p ON p.id = s.pengguna_id LEFT JOIN laz l ON l.id = p.laz_id
    WHERE s.token_hash = $1 AND s.berlaku_sampai > now() AND p.aktif`, [K.hashToken(t)]);
  return u || (DEMO ? PENGGUNA_DEMO : null);
}
async function keluar({ req }) {
  const t = ambilToken(req);
  if (t) await db.query('DELETE FROM sesi WHERE token_hash = $1', [K.hashToken(t)]);
  return { data: { ok: true }, cookie: `${COOKIE}=; Path=/api/app; HttpOnly; SameSite=Strict; Max-Age=0` };
}
async function saya({ u }) {
  const [{ rows: [musim] }, { rows: laz }, { rows: sumber }] = await Promise.all([
    db.query('SELECT tahun_h, tahun_m, nominal FROM musim WHERE aktif'), db.query('SELECT id, kode, nama FROM laz ORDER BY id'),
    db.query('SELECT label, tiruan FROM impor i WHERE EXISTS (SELECT 1 FROM jemaah WHERE impor_id = i.id) ORDER BY id DESC')]);
  // Beberapa nomor porsi tiruan sebagai contoh yang bisa langsung dicoba di demo.
  const contoh = DEMO ? (await db.query('SELECT porsi FROM jemaah j JOIN impor i ON i.id = j.impor_id WHERE i.tiruan AND NOT EXISTS (SELECT 1 FROM dam WHERE jemaah_id = j.id AND status <> \'DIBATALKAN\') ORDER BY j.id LIMIT 3')).rows.map((r) => r.porsi) : [];
  return { data: { pengguna: u, demo: DEMO, otp_simulasi: OTP_SIMULASI, musim, laz, sumber, contoh } };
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
const DAM_BERLAKU = "d.status <> 'DIBATALKAN' AND d.tahun_h = (SELECT tahun_h FROM musim WHERE aktif)";
const KOLOM_JEMAAH = `j.id, j.porsi, j.nama, extract(year FROM j.tgl_lahir)::int AS tahun_lahir, j.kab_kota, EXISTS (SELECT 1 FROM dam d WHERE d.jemaah_id = j.id AND ${DAM_BERLAKU}) AS terdaftar`;

// Dua arah: 10 digit mengembalikan satu jemaah; nama mengembalikan daftar pilihan.
// Lewat POST supaya nama dan nomor porsi tidak tercatat di log akses Nginx.
async function cari({ u, ip, body }) {
  batasi(kuotaCari, u.id ?? ip);
  const q = teks(body.q).replace(/\s+/g, ' ').slice(0, 80);
  const kirim = (jenis, rows, lebih) => ({ data: { jenis, lebih, baris: rows.map(({ id, ...j }) => ({ ...samarkan(u, j), kunci: segel('pilih', { id }, TIKET_MENIT) })) } });
  if (/^[\d\s.-]+$/.test(q)) {
    const porsi = wajib(angka(q), /^\d{10}$/, 'Nomor porsi harus 10 digit.');
    return kirim('porsi', (await db.query(`SELECT ${KOLOM_JEMAAH} FROM jemaah j WHERE j.porsi = $1`, [porsi])).rows, false);
  }
  if (q.length < 3) tolak(422, 'Ketik minimal 3 huruf nama, atau 10 digit nomor porsi.');
  const { rows } = await db.query(`SELECT ${KOLOM_JEMAAH} FROM jemaah j WHERE j.nama ILIKE ALL ($1::text[])
    ORDER BY (upper(j.nama) = upper($2)) DESC, (j.nama ILIKE $3) DESC, j.nama, j.kab_kota, j.tgl_lahir LIMIT ${MAKS_NAMA + 1}`, [q.split(' ').map(polaLike), q, polaLike(q).slice(1)]);
  return kirim('nama', rows.slice(0, MAKS_NAMA), rows.length > MAKS_NAMA);
}

const sidikOtp = (id, kode) => K.indeks(`otp:${id}:${kode}`);
// Tempat menyambungkan WhatsApp Business API atau SMS.
function kirimKode() { if (!OTP_SIMULASI) tolak(503, 'Pengiriman OTP lewat WhatsApp belum tersambung.'); }

async function kirimOtp({ u, ip, body }) {
  batasi(kuotaOtp, u.id ?? ip);
  const { id } = buka('pilih', body.kunci);
  // Jemaah yang sudah terdaftar selalu menerima kode di nomor yang dulu didaftarkan, bukan nomor yang baru diketik.
  const { rows: [d] } = await db.query(`SELECT d.hp_enc FROM dam d WHERE d.jemaah_id = $1 AND ${DAM_BERLAKU}`, [id]);
  const hp = d ? K.dekripsi(d.hp_enc) : wajib(angka(body.hp).replace(/^\+62/, '0'), /^\d{10,13}$/, 'Nomor HP harus 10 sampai 13 digit.');
  const kode = K.kodeAcak(), otp = K.idAcak();
  kirimKode(hp, kode);
  await db.transaksi(async (c) => {
    await c.query('DELETE FROM otp WHERE berlaku_sampai < now()');
    await c.query('INSERT INTO otp (id, jemaah_id, hp_enc, kode_hash, berlaku_sampai) VALUES ($1,$2,$3,$4, now() + make_interval(mins => $5))', [otp, id, K.enkripsi(hp), sidikOtp(otp, kode), OTP_MENIT]);
  });
  return { data: { otp, hp: K.samar(hp, 4, 3), menit: OTP_MENIT, ...(OTP_SIMULASI && { kode_simulasi: kode }) } };
}

async function cekOtp({ u, body }) {
  const id = wajib(teks(body.otp), /^[0-9a-f-]{36}$/, 'Minta kode OTP dulu.');
  const kode = wajib(angka(body.kode), /^\d{4}$/, 'Kode OTP terdiri dari 4 digit.');
  // Percobaan dihitung lebih dulu dalam satu perintah, supaya tebakan bersamaan tidak lolos dari batas.
  const { rows: [o] } = await db.query('UPDATE otp SET percobaan = percobaan + 1 WHERE id = $1 AND berlaku_sampai > now() AND percobaan < $2 RETURNING jemaah_id, hp_enc, kode_hash, percobaan', [id, OTP_COBA]);
  if (!o) tolak(410, 'Kode ini sudah tidak berlaku. Minta kode baru.');
  if (o.kode_hash !== sidikOtp(id, kode)) tolak(422, o.percobaan < OTP_COBA ? `Kode salah. Sisa ${OTP_COBA - o.percobaan} percobaan.` : 'Kode salah. Minta kode baru.');
  if (!(await db.query('DELETE FROM otp WHERE id = $1', [id])).rowCount) tolak(410, 'Kode ini sudah dipakai. Minta kode baru.');
  const [{ rows: [j] }, { rows: laz }, { rows: [d] }] = await Promise.all([
    db.query('SELECT porsi, nama, tgl_lahir, alamat, kab_kota FROM jemaah WHERE id = $1', [o.jemaah_id]),
    db.query('SELECT id, kode, nama FROM laz WHERE ($1::int IS NULL OR id = $1) ORDER BY id', [u.laz_id]),
    db.query(`SELECT d.nomor FROM dam d WHERE d.jemaah_id = $1 AND ${DAM_BERLAKU} AND ($2::int IS NULL OR d.laz_id = $2)`, [o.jemaah_id, u.laz_id])]);
  return { data: {
    jemaah: j, tiket: segel('tiket', { id: o.jemaah_id, hp: K.dekripsi(o.hp_enc) }, TIKET_MENIT),
    laz: kantor.urutkan(laz, j.kab_kota), dam: d ? { ...(await ambilDam(d.nomor, null)).dam, nama: j.nama, porsi: j.porsi } : null } };
}

async function daftarkan({ u, body }) {
  const { id, hp } = buka('tiket', body.tiket);
  const nik = wajib(angka(body.nik), /^\d{16}$/, 'NIK harus 16 digit.');
  const lazId = u.laz_id ?? Number(body.laz_id);
  if (!Number.isInteger(lazId) || lazId < 1 || lazId > 11) tolak(422, 'Pilih LAZ pelaksana.');
  if (body.pernyataan !== true) tolak(422, 'Pernyataan jemaah harus disetujui.');
  const kanal = u.id === null && body.kanal !== 'amil' ? 'jemaah' : 'amil';
  try {
    return await db.transaksi(async (c) => {
      const { rows: [j] } = await c.query('SELECT nama, porsi, kab_kota FROM jemaah WHERE id = $1', [id]);
      const { rows: [l] } = await c.query('SELECT id, kode, nama FROM laz WHERE id = $1', [lazId]);
      const k = kantor.terdekat(l.kode, j.kab_kota);
      // Baris musim terkunci sampai commit, jadi nomor DAM urut tanpa celah walau pendaftaran bersamaan.
      const { rows: [m] } = await c.query('UPDATE musim SET nomor_terakhir = nomor_terakhir + 1 WHERE aktif RETURNING tahun_h, awalan, nominal, nomor_terakhir');
      const nomor = `${m.awalan}-${String(m.nomor_terakhir).padStart(6, '0')}`;
      await c.query(`
        INSERT INTO dam (nomor, tahun_h, jemaah_id, laz_id, nominal, nik_enc, nik_indeks, nik_samar, hp_enc, hp_samar, kantor_daerah, kantor_alamat, kanal, didaftarkan_oleh, didaftarkan_pada)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14, now())`,
      [nomor, m.tahun_h, id, l.id, m.nominal, K.enkripsi(nik), DEMO ? null : K.indeks(nik), K.samar(nik, 4, 2), K.enkripsi(hp), K.samar(hp, 4, 3), k?.daerah, k?.alamat, kanal, u.id]);
      await audit.catat(c, { aksi: 'DAM_TERDAFTAR', aktor: u.id === null ? `demo-${kanal}` : u.username, laz: l.id, dam: nomor, data: { nominal: m.nominal, status: 'MENUNGGU_PEMBAYARAN', kanal, persetujuan: OTP_SIMULASI ? 'OTP simulasi' : 'OTP' } });
      return { status: 201, data: { nomor, nama: j.nama, porsi: j.porsi, laz_id: l.id, laz: l.nama, kantor: k, nominal: m.nominal } };
    });
  } catch (e) {
    if (e.constraint === 'dam_satu_per_jemaah') tolak(409, 'Jemaah ini sudah terdaftar untuk musim ini.');
    if (e.constraint === 'dam_satu_per_nik') tolak(409, 'NIK ini sudah dipakai pada pendaftaran lain. Periksa lagi NIK-nya.');
    throw e;
  }
}

// Tanpa akun, pembatalan hanya untuk jemaah yang baru saja membuktikan diri lewat OTP.
async function batalkan({ u, body, par }) {
  const jemaah = u.id === null ? buka('tiket', body.tiket).id : null;
  const alasan = teks(body.alasan).slice(0, 300);
  if (alasan.length < 5) tolak(422, 'Tulis alasan pembatalan, minimal 5 huruf.');
  return db.transaksi(async (c) => {
    const { rows: [d] } = await c.query('SELECT id, status, laz_id FROM dam WHERE nomor = $1 AND ($2::int IS NULL OR laz_id = $2) AND ($3::bigint IS NULL OR jemaah_id = $3) FOR UPDATE', [par, u.laz_id, jemaah]);
    if (!d) tolak(404, 'Nomor DAM tidak ditemukan.');
    if (d.status !== 'MENUNGGU_PEMBAYARAN') tolak(409, 'Hanya pendaftaran yang belum dibayar yang bisa dibatalkan.');
    await c.query("UPDATE dam SET status = 'DIBATALKAN', alasan_batal = $2, dibatalkan_pada = now() WHERE id = $1", [d.id, alasan]);
    // Alasan ditulis bebas dan bisa memuat nama, jadi hanya disimpan di tabel dam.
    await audit.catat(c, { aksi: 'DAM_DIBATALKAN', aktor: u.id === null ? 'demo-jemaah' : u.username, laz: d.laz_id, dam: par });
    return { data: { ok: true } };
  });
}

/* ---------- dasbor ---------- */
// Amil terkunci ke lembaganya; peran lain boleh menyaring lewat ?laz=.
const lembaga = (u, q) => u.laz_id ?? (/^\d{1,2}$/.test(q.get('laz') || '') ? Number(q.get('laz')) : null);
async function ringkasan({ u, q }) {
  const p = [lembaga(u, q)], f = "($1::int IS NULL OR d.laz_id = $1) AND d.tahun_h = (SELECT tahun_h FROM musim WHERE aktif)";
  const [t, kab, laz] = await Promise.all([
    db.query(`SELECT count(*) FILTER (WHERE status <> 'DIBATALKAN') AS terdaftar,
        count(*) FILTER (WHERE status = 'MENUNGGU_PEMBAYARAN') AS menunggu,
        count(*) FILTER (WHERE status = 'DIBATALKAN') AS batal,
        coalesce(sum(nominal) FILTER (WHERE status <> 'DIBATALKAN'), 0)::float8 AS nilai,
        count(*) FILTER (WHERE status <> 'DIBATALKAN' AND (didaftarkan_pada AT TIME ZONE 'Asia/Jakarta')::date = (now() AT TIME ZONE 'Asia/Jakarta')::date) AS hari_ini
      FROM dam d WHERE ${f}`, p),
    db.query(`SELECT j.kab_kota AS nama, count(*) AS n FROM dam d JOIN jemaah j ON j.id = d.jemaah_id WHERE ${f} AND d.status <> 'DIBATALKAN' GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 8`, p),
    u.laz_id ? { rows: [] } : db.query("SELECT l.nama, count(d.id) AS n FROM laz l LEFT JOIN dam d ON d.laz_id = l.id AND d.status <> 'DIBATALKAN' AND d.tahun_h = (SELECT tahun_h FROM musim WHERE aktif) GROUP BY l.id ORDER BY 2 DESC, l.id"),
  ]);
  return { data: { ...t.rows[0], per_kab: kab.rows, per_laz: laz.rows } };
}

async function daftarDam({ u, q }) {
  const cari = teks(q.get('q')).slice(0, 80), hal = Math.max(1, Math.min(100000, parseInt(q.get('hal'), 10) || 1));
  const status = q.get('status') || null;
  // Tanpa akun, potongan nomor porsi tidak bisa dicari, supaya samarannya tidak bisa ditebak digit demi digit.
  const p = [lembaga(u, q), cari ? polaLike(cari) : null, status, u.id === null ? cari : polaLike(cari)];
  const dari = `FROM dam d JOIN jemaah j ON j.id = d.jemaah_id JOIN laz l ON l.id = d.laz_id
    WHERE ($1::int IS NULL OR d.laz_id = $1) AND ($2::text IS NULL OR d.nomor ILIKE $2 OR j.nama ILIKE $2 OR j.porsi LIKE $4) AND ($3::text IS NULL OR d.status = $3)`;
  const [n, r] = await Promise.all([
    db.query(`SELECT count(*) AS n ${dari}`, p),
    db.query(`SELECT d.nomor, d.status, d.didaftarkan_pada, j.nama, j.porsi, j.kab_kota, l.nama AS laz ${dari} ORDER BY d.id DESC LIMIT ${PER_HALAMAN} OFFSET $5`, [...p, (hal - 1) * PER_HALAMAN]),
  ]);
  return { data: { total: n.rows[0].n, hal, per_halaman: PER_HALAMAN, baris: r.rows.map((b) => samarkan(u, b)) } };
}

async function ambilDam(nomor, laz) {
  const { rows: [d] } = await db.query(`
    SELECT d.nomor, d.status, d.nominal, d.nik_samar, d.hp_samar, d.kantor_daerah, d.kantor_alamat, d.kanal, d.didaftarkan_pada, d.dibatalkan_pada, d.alasan_batal,
           j.nama, j.porsi, extract(year FROM j.tgl_lahir)::int AS tahun_lahir, j.kab_kota, l.nama AS laz, p.nama AS petugas
    FROM dam d JOIN jemaah j ON j.id = d.jemaah_id JOIN laz l ON l.id = d.laz_id LEFT JOIN pengguna p ON p.id = d.didaftarkan_oleh
    WHERE d.nomor = $1 AND ($2::int IS NULL OR d.laz_id = $2)`, [nomor, laz]);
  if (!d) tolak(404, 'Nomor DAM tidak ditemukan.');
  const { rows } = await db.query('SELECT no, isi, hash_sebelum, hash FROM audit WHERE dam_nomor = $1 ORDER BY no', [nomor]);
  return { dam: d, jejak: rows.map(bentukAudit) };
}
async function rincianDam({ u, par }) {
  const r = await ambilDam(par, u.laz_id);
  return { data: { ...r, dam: samarkan(u, r.dam) } };
}

/* ---------- jejak audit ---------- */
const bentukAudit = (r) => { const i = JSON.parse(r.isi); return { no: r.no, waktu: i.waktu, aktor: i.aktor, aksi: i.aksi, dam: i.dam, data: i.data, hash_sebelum: r.hash_sebelum, hash: r.hash }; };
async function daftarAudit({ u, q }) {
  const sebelum = parseInt(q.get('sebelum'), 10) || null;
  const { rows } = await db.query('SELECT no, isi, hash_sebelum, hash FROM audit WHERE ($1::int IS NULL OR laz_id = $1) AND ($2::bigint IS NULL OR no < $2) ORDER BY no DESC LIMIT 50', [lembaga(u, q), sebelum]);
  return { data: { baris: rows.map(bentukAudit), lagi: rows.length === 50 } };
}
const verifikasiAudit = async () => ({ data: await audit.verifikasi() });

/* ---------- rute ---------- */
const SEMUA = ['admin', 'amil', 'pengawas', 'demo'], TULIS = ['admin', 'amil', 'demo'];
const RUTE = [
  ['POST', /^\/masuk$/, null, masuk],
  ['POST', /^\/keluar$/, null, keluar],
  ['GET', /^\/saya$/, SEMUA, saya],
  ['POST', /^\/saya\/sandi$/, ['admin', 'amil', 'pengawas'], gantiSandi],
  ['POST', /^\/jemaah\/cari$/, TULIS, cari],
  ['POST', /^\/otp\/kirim$/, TULIS, kirimOtp],
  ['POST', /^\/otp\/cek$/, TULIS, cekOtp],
  ['GET', /^\/ringkasan$/, SEMUA, ringkasan],
  ['GET', /^\/dam$/, SEMUA, daftarDam],
  ['POST', /^\/dam$/, TULIS, daftarkan],
  ['GET', /^\/dam\/(DAM\d{2}-\d{6,})$/, SEMUA, rincianDam],
  ['POST', /^\/dam\/(DAM\d{2}-\d{6,})\/batal$/, TULIS, batalkan],
  ['GET', /^\/audit$/, SEMUA, daftarAudit],
  ['GET', /^\/audit\/verifikasi$/, SEMUA, verifikasiAudit],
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
    const ip = req.headers['x-real-ip'] || (req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress;
    const h = await fn({ req, u, body, q: url.searchParams, par: m[1], ip, https: req.headers['x-forwarded-proto'] === 'https' });
    return { status: h.status || 200, data: h.data, cookie: h.cookie };
  } catch (e) {
    if (e instanceof Galat) return { status: e.status, data: { galat: e.message } };
    console.error('Kesalahan API:', e.code || '', e.message); // tanpa isi permintaan, karena bisa memuat data pribadi
    return { status: 500, data: { galat: 'Terjadi kesalahan di server. Coba lagi.' } };
  }
}
module.exports = { tangani, siapkan };
