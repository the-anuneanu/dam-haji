// API internal aplikasi (/api/app/*): masuk, pendaftaran jemaah, dasbor, jejak audit, dan pengguna.
// Hak akses per peran ada di lib/peran.js dan diperiksa di sini untuk setiap permintaan, bukan di tampilan.
// MODE_DEMO=1 (khusus dev): jemaah dan amil masuk tanpa akun; nomor porsi + OTP menggantikan kata sandi.
//   Nama dan nomor porsi disamarkan sampai OTP benar, dasbornya selalu tersamar, dan NIK contoh boleh berulang.
// OTP_SIMULASI=1 (khusus dev): kode OTP ditampilkan di layar karena WhatsApp/SMS belum tersambung.
'use strict';
const db = require('./db');
const audit = require('./audit');
const K = require('./kripto');
const kantor = require('./kantor');
const sla = require('./sla');
const dana = require('./dana');
const akun = require('./akun');
const hewan = require('./hewan');
const distribusi = require('./distribusi');
const sertifikat = require('./sertifikat');
const simulasi = require('./simulasi');
const lampiran = require('./lampiran');
const kendala = require('./kendala');
const koreksi = require('./koreksi');
const rekap = require('./rekap');
const mitra = require('./mitra');
const penugasan = require('./penugasan');
const { Galat, tolak, teks, angka, wajib, alasan: isiAlasan } = require('./bantu');
const { PERAN, punya, hakDari, bolehPribadi, cakupan } = require('./peran');

const SESI_JAM = 12;
const COOKIE = 'sidam_sesi';
const PER_HALAMAN = 25;
const MAKS_NAMA = 20;
const BODY_BIASA = 64 * 1024, BODY_FOTO = 1.5 * 1024 * 1024;
const BUKAN_PRODUKSI = process.env.APP_ENV !== 'production';
const DEMO = BUKAN_PRODUKSI && process.env.MODE_DEMO === '1';
const OTP_SIMULASI = BUKAN_PRODUKSI && process.env.OTP_SIMULASI === '1';
const OTP_MENIT = 5, OTP_COBA = 5, TIKET_MENIT = 30, MITRA_MENIT = 120, FOTO_MENIT = 10;
const PENGGUNA_DEMO = { id: null, username: 'demo', nama: 'Mode demo', peran: 'publik', demo: true, laz_id: null, lembaga_id: null, jenis: null };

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
const gagalAkun = pembatas(5, 15), gagalIp = pembatas(30, 15), kuotaCari = [pembatas(40, 1), pembatas(1000, 1440)], kuotaOtp = [pembatas(10, 1), pembatas(200, 1440)], kuotaSimulasi = [pembatas(60, 1), pembatas(1000, 1440)], kuotaUnggah = [pembatas(20, 1), pembatas(60, 1440)], kuotaVerifikasi = [pembatas(60, 1), pembatas(2000, 1440)];
// Jejak audit tidak bisa dihapus, jadi penolakan yang dicatat dibatasi supaya tidak bisa dibanjiri.
const catatTolak = pembatas(20, 15);
// Menit dan harian: cukup longgar untuk demo, tetapi memperlambat penyalinan daftar.
function batasi([menit, hari], k) {
  if (menit.penuh(k)) tolak(429, 'Terlalu banyak permintaan. Tunggu satu menit, lalu coba lagi.');
  if (hari.penuh(k)) tolak(429, 'Batas permintaan hari ini sudah tercapai. Coba lagi besok.');
  menit.tambah(k); hari.tambah(k);
}

/* ---------- validasi ---------- */
const polaLike = (q) => '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
function sandiBaru(v) {
  if (typeof v !== 'string' || v.length < 10 || v.length > 200) tolak(422, 'Kata sandi baru minimal 10 karakter.');
  return v;
}

/* ---------- samaran dan token ---------- */
// "SITI AMINAH" -> "SITI A•••••"; nama satu kata menyisakan tiga huruf depan.
const samarNama = (nama) => { const [a, ...b] = nama.split(' '); return b.length ? [a, ...b.map((k) => k[0] + '•'.repeat(k.length - 1))].join(' ') : a.slice(0, 3) + '•'.repeat(Math.max(0, a.length - 3)); };
const samarPorsi = (p) => K.samar(p, 4, 3);
// Akun demo dan peran yang tidak membutuhkan identitas jemaah selalu menerima bentuk tersamar.
const samarkan = (u, b) => (!bolehPribadi(u) ? { ...b, nama: samarNama(b.nama), porsi: samarPorsi(b.porsi) } : b);
// Token terenkripsi, jadi peramban bisa memegang pilihan jemaah tanpa melihat isinya.
const segel = (jenis, isi, menit) => K.enkripsi(JSON.stringify({ ...isi, jenis, sampai: Date.now() + menit * 60e3 }));
function buka(jenis, token) {
  try {
    const v = JSON.parse(K.dekripsi(token));
    if (v.jenis === jenis && v.sampai > Date.now()) return v;
  } catch { /* ditolak di bawah */ }
  return tolak(410, jenis === 'mitra' ? 'Waktu pengisian sudah habis. Masuk lagi dengan nomor HP Anda; isian yang sudah disimpan tidak hilang.' : 'Waktu pengisian sudah habis. Cari jemaah lagi dari awal.');
}
const tautFoto = (id) => '/api/app/foto?k=' + encodeURIComponent(segel('foto', { id }, FOTO_MENIT));
const bukaFoto = (token) => buka('foto', token).id;
const tautBerkas = (sha, tipe) => '/api/app/berkas?k=' + encodeURIComponent(segel('berkas', { sha, tipe }, FOTO_MENIT));
const bukaTautan = (token) => buka('berkas', token);

/* ---------- sesi ---------- */
let sandiSemu;
// Akun demo hanya hidup di MODE_DEMO, dan akun lembaga yang dinonaktifkan ikut mati.
const AKUN_HIDUP = `p.status = 'AKTIF' AND l.aktif AND (p.berlaku_sampai IS NULL OR p.berlaku_sampai > now()) AND (NOT p.demo OR ${DEMO})`;
const KOLOM_AKUN = 'p.id, p.username, p.nama, p.peran, p.demo, p.lembaga_id, l.laz_id, l.jenis, l.nama AS lembaga_nama';
async function bukaSesi(c, u, { catat, https }) {
  const token = K.tokenBaru();
  await c.query('DELETE FROM sesi WHERE berlaku_sampai < now()');
  await c.query('INSERT INTO sesi (token_hash, pengguna_id, berlaku_sampai) VALUES ($1, $2, now() + make_interval(hours => $3))', [K.hashToken(token), u.id, SESI_JAM]);
  await catat(c, { aksi: 'MASUK', ...identitas(u), laz: u.laz_id });
  return `${COOKIE}=${token}; Path=/api/app; HttpOnly; SameSite=Strict; Max-Age=${SESI_JAM * 3600}${https ? '; Secure' : ''}`;
}
async function masuk({ body, ip, https, catat }) {
  const username = teks(body.username).toLowerCase().slice(0, 100), sandi = typeof body.sandi === 'string' ? body.sandi.slice(0, 200) : '';
  const kunci = username + '|' + ip;
  if (gagalAkun.penuh(kunci) || gagalIp.penuh(ip)) tolak(429, 'Terlalu banyak percobaan. Coba lagi 15 menit lagi.');
  const { rows: [u] } = await db.query(`SELECT ${KOLOM_AKUN}, p.sandi, (${AKUN_HIDUP}) AS hidup FROM pengguna p JOIN lembaga l ON l.id = p.lembaga_id WHERE p.username = $1`, [username]);
  // Tetap menghitung hash untuk akun yang tidak ada, supaya waktunya tidak membocorkan nama pengguna.
  sandiSemu ??= await K.hashSandi(K.sandiAcak());
  const cocok = await K.cekSandi(sandi, u ? u.sandi : sandiSemu);
  if (!u || !cocok || !u.hidup) {
    gagalAkun.tambah(kunci); gagalIp.tambah(ip);
    // Nama pengguna yang tidak dikenal tidak dicatat, karena bisa berisi sandi atau data pribadi yang salah ketik.
    if (u && !catatTolak.penuh('masuk|' + u.id)) { catatTolak.tambah('masuk|' + u.id); await db.transaksi((c) => catat(c, { aksi: 'MASUK', hasil: 'DITOLAK', ...identitas(u), laz: u.laz_id })); }
    tolak(401, 'Nama pengguna atau kata sandi salah.');
  }
  gagalAkun.reset(kunci);
  return { data: { ok: true }, cookie: await db.transaksi((c) => bukaSesi(c, u, { catat, https })) };
}
// Berpindah antar akun demo tanpa mengetik sandi lagi, untuk presentasi. Hanya dari akun demo ke akun demo.
async function gantiDemo({ u, body, req, https, catat }) {
  if (!DEMO || !u.demo || u.id === null) tolak(403, 'Hanya akun demo yang bisa berpindah peran.');
  const { rows: [t] } = await db.query(`SELECT ${KOLOM_AKUN} FROM pengguna p JOIN lembaga l ON l.id = p.lembaga_id WHERE p.username = $1 AND p.username LIKE 'demo.%' AND p.demo AND ${AKUN_HIDUP}`, [teks(body.username)]);
  if (!t) tolak(404, 'Akun demo tidak ditemukan.');
  return { data: { ok: true }, cookie: await db.transaksi(async (c) => {
    await c.query('DELETE FROM sesi WHERE token_hash = $1', [K.hashToken(ambilToken(req))]);
    return bukaSesi(c, t, { catat, https });
  }) };
}
const ambilToken = (req) => (req.headers.cookie || '').split(/;\s*/).find((x) => x.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
async function penggunaDari(req) {
  const t = ambilToken(req);
  if (!t) return DEMO ? PENGGUNA_DEMO : null;
  const { rows: [u] } = await db.query(`SELECT ${KOLOM_AKUN} FROM sesi s JOIN pengguna p ON p.id = s.pengguna_id JOIN lembaga l ON l.id = p.lembaga_id
    WHERE s.token_hash = $1 AND s.berlaku_sampai > now() AND ${AKUN_HIDUP}`, [K.hashToken(t)]);
  return u || (DEMO ? PENGGUNA_DEMO : null);
}
async function keluar({ req }) {
  const t = ambilToken(req);
  if (t) await db.query('DELETE FROM sesi WHERE token_hash = $1', [K.hashToken(t)]);
  return { data: { ok: true }, cookie: `${COOKIE}=; Path=/api/app; HttpOnly; SameSite=Strict; Max-Age=0` };
}
async function saya({ u }) {
  const [{ rows: [musim] }, { rows: laz }, { rows: sumber }] = await Promise.all([
    db.query('SELECT tahun_h, tahun_m, nominal, bayar_mulai, bayar_sampai, jadwal_transfer FROM musim WHERE aktif'), db.query('SELECT id, kode, nama FROM laz ORDER BY id'),
    db.query('SELECT label, tiruan FROM impor i WHERE EXISTS (SELECT 1 FROM jemaah WHERE impor_id = i.id) ORDER BY id DESC')]);
  // Beberapa nomor porsi tiruan sebagai contoh yang bisa langsung dicoba di demo.
  const contoh = DEMO ? (await db.query('SELECT porsi FROM jemaah j JOIN impor i ON i.id = j.impor_id WHERE i.tiruan AND NOT EXISTS (SELECT 1 FROM dam WHERE jemaah_id = j.id AND status <> \'DIBATALKAN\') ORDER BY j.id LIMIT 3')).rows.map((r) => r.porsi) : [];
  // Nama akun demo bawaan bukan rahasia; sandinya hanya ada di keluaran `npm run akun-demo`.
  const akunDemo = DEMO ? (await db.query(`SELECT p.username, p.peran AS kode, l.nama AS lembaga, l.jenis FROM pengguna p JOIN lembaga l ON l.id = p.lembaga_id WHERE p.demo AND p.username LIKE 'demo.%' AND ${AKUN_HIDUP} ORDER BY p.id`)).rows.map((a) => ({ ...a, peran: PERAN[a.kode].nama })) : [];
  return { data: { pengguna: { ...u, peran_nama: PERAN[u.peran]?.nama ?? null }, hak: hakDari(u), demo: DEMO, otp_simulasi: OTP_SIMULASI, bayar_simulasi: dana.SIMULASI, musim, laz, sumber, contoh, akun_demo: akunDemo } };
}
async function gantiSandi({ u, body, req, catat }) {
  if (u.id === null || u.demo) tolak(403, 'Kata sandi akun demo hanya bisa diatur ulang dari server.');
  const kunci = 'ganti|' + u.id;
  if (gagalAkun.penuh(kunci)) tolak(429, 'Terlalu banyak percobaan. Coba lagi 15 menit lagi.');
  const baru = sandiBaru(body.baru);
  const { rows: [p] } = await db.query('SELECT sandi FROM pengguna WHERE id = $1', [u.id]);
  if (!(await K.cekSandi(typeof body.lama === 'string' ? body.lama.slice(0, 200) : '', p.sandi))) { gagalAkun.tambah(kunci); tolak(422, 'Kata sandi lama salah.'); }
  const hash = await K.hashSandi(baru);
  await db.transaksi(async (c) => {
    await c.query('UPDATE pengguna SET sandi = $2 WHERE id = $1', [u.id, hash]);
    await c.query('DELETE FROM sesi WHERE pengguna_id = $1 AND token_hash <> $2', [u.id, K.hashToken(ambilToken(req))]);
    await catat(c, { aksi: 'SANDI_DIGANTI', laz: u.laz_id });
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

// untukMitra: kode calon mitra peternak tidak terikat jemaah, dan tidak bisa dipakai membuka data jemaah atau sebaliknya.
async function pakaiKode(body, untukMitra) {
  const id = wajib(teks(body.otp), /^[0-9a-f-]{36}$/, 'Minta kode OTP dulu.');
  const kode = wajib(angka(body.kode), /^\d{4}$/, 'Kode OTP terdiri dari 4 digit.');
  // Percobaan dihitung lebih dulu dalam satu perintah, supaya tebakan bersamaan tidak lolos dari batas.
  const { rows: [o] } = await db.query('UPDATE otp SET percobaan = percobaan + 1 WHERE id = $1 AND berlaku_sampai > now() AND percobaan < $2 AND (jemaah_id IS NULL) = $3 RETURNING jemaah_id, hp_enc, kode_hash, percobaan', [id, OTP_COBA, untukMitra]);
  if (!o) tolak(410, 'Kode ini sudah tidak berlaku. Minta kode baru.');
  if (o.kode_hash !== sidikOtp(id, kode)) tolak(422, o.percobaan < OTP_COBA ? `Kode salah. Sisa ${OTP_COBA - o.percobaan} percobaan.` : 'Kode salah. Minta kode baru.');
  if (!(await db.query('DELETE FROM otp WHERE id = $1', [id])).rowCount) tolak(410, 'Kode ini sudah dipakai. Minta kode baru.');
  return o;
}
async function cekOtp({ u, body, asal }) {
  const o = await pakaiKode(body, false);
  const [{ rows: [j] }, { rows: laz }, { rows: [d] }] = await Promise.all([
    db.query('SELECT porsi, nama, tgl_lahir, alamat, kab_kota FROM jemaah WHERE id = $1', [o.jemaah_id]),
    db.query('SELECT id, kode, nama FROM laz WHERE ($1::int IS NULL OR id = $1) ORDER BY id', [u.laz_id]),
    db.query(`SELECT d.nomor FROM dam d WHERE d.jemaah_id = $1 AND ${DAM_BERLAKU} AND ($2::int IS NULL OR d.laz_id = $2)`, [o.jemaah_id, u.laz_id])]);
  return { data: {
    jemaah: j, tiket: segel('tiket', { id: o.jemaah_id, hp: K.dekripsi(o.hp_enc) }, TIKET_MENIT),
    laz: kantor.urutkan(laz, j.kab_kota), dam: d ? await damPemilik(d.nomor, u, j, asal) : null } };
}

/* ---------- masuk peternak ---------- */
async function kirimOtpMitra({ u, ip, body }) {
  batasi(kuotaOtp, u.id ?? ip);
  const hp = wajib(angka(body.hp).replace(/^\+62/, '0'), /^0\d{9,12}$/, 'Nomor HP diawali 0 dan terdiri dari 10 sampai 13 digit.'), kode = K.kodeAcak(), otp = K.idAcak();
  kirimKode(hp, kode);
  await db.transaksi(async (c) => {
    await c.query('DELETE FROM otp WHERE berlaku_sampai < now()');
    await c.query('INSERT INTO otp (id, hp_enc, kode_hash, berlaku_sampai) VALUES ($1,$2,$3, now() + make_interval(mins => $4))', [otp, K.enkripsi(hp), sidikOtp(otp, kode), OTP_MENIT]);
  });
  return { data: { otp, hp: K.samar(hp, 4, 3), menit: OTP_MENIT, ...(OTP_SIMULASI && { kode_simulasi: kode }) } };
}
async function cekOtpMitra({ body }) {
  const hp = K.dekripsi((await pakaiKode(body, true)).hp_enc);
  return { data: { tiket: segel('mitra', { hp }, MITRA_MENIT), hp: K.samar(hp, 4, 3), mitra: await mitra.untukPeternak(hp), pilihan: mitra.PILIHAN } };
}

// DAM milik jemaah yang baru membuktikan diri lewat OTP, lengkap dengan foto bukti dan sertifikatnya.
async function damPemilik(nomor, u, j, asal) {
  const boleh = u.id === null || bolehPribadi(u), { id, dam } = await ambilDam(nomor, null, boleh ? tautFoto : undefined);
  const s = boleh && dam.sertifikat ? await sertifikat.untukPemilik(id, asal) : null;
  return { ...dam, nama: j.nama, porsi: j.porsi, sertifikat: s ? { ...dam.sertifikat, ...s } : dam.sertifikat };
}

async function daftarkan({ u, body, catat }) {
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
      const { rows: [d] } = await c.query(`
        INSERT INTO dam (nomor, tahun_h, jemaah_id, laz_id, nominal, nik_enc, nik_indeks, nik_samar, hp_enc, hp_samar, kantor_daerah, kantor_alamat, kanal, didaftarkan_oleh, didaftarkan_pada)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14, now()) RETURNING id`,
      [nomor, m.tahun_h, id, l.id, m.nominal, K.enkripsi(nik), DEMO ? null : K.indeks(nik), K.samar(nik, 4, 2), K.enkripsi(hp), K.samar(hp, 4, 3), k?.daerah, k?.alamat, kanal, u.id]);
      await dana.buatVa(c, { dam_id: d.id, nomor, tahun_h: m.tahun_h, nominal: m.nominal });
      await catat(c, { aksi: 'DAM_TERDAFTAR', ...(u.id === null && { aktor: `demo-${kanal}` }), laz: l.id, dam: nomor, sesudah: 'MENUNGGU_PEMBAYARAN', data: { nominal: m.nominal, status: 'MENUNGGU_PEMBAYARAN', kanal, persetujuan: OTP_SIMULASI ? 'OTP simulasi' : 'OTP' } });
      return { status: 201, data: { nomor, nama: j.nama, porsi: j.porsi, laz_id: l.id, laz: l.nama, kantor: k, nominal: m.nominal, pembayaran: (await bacaDana(c, d.id)).pembayaran } };
    });
  } catch (e) {
    if (e.constraint === 'dam_satu_per_jemaah') tolak(409, 'Jemaah ini sudah terdaftar untuk musim ini.');
    if (e.constraint === 'dam_satu_per_nik') tolak(409, 'NIK ini sudah dipakai pada pendaftaran lain. Periksa lagi NIK-nya.');
    throw e;
  }
}

// Tanpa akun, tindakan atas satu DAM hanya untuk jemaah yang baru saja membuktikan diri lewat OTP.
async function kunciDam(c, u, nomor, tiket) {
  const jemaah = u.id === null ? buka('tiket', tiket).id : null;
  const { rows: [d] } = await c.query('SELECT id, nomor, tahun_h, status, laz_id, nominal, jemaah_id FROM dam WHERE nomor = $1 FOR UPDATE', [nomor]);
  if (!d || (jemaah !== null && d.jemaah_id !== jemaah)) tolak(404, 'Nomor DAM tidak ditemukan.');
  if (u.laz_id && d.laz_id !== u.laz_id) tolak(404, 'Nomor DAM tidak ditemukan.', true);
  return d;
}
async function batalkan({ u, body, par, catat }) {
  const alasan = isiAlasan(body.alasan, 'alasan pembatalan');
  return db.transaksi(async (c) => {
    const d = await kunciDam(c, u, par, body.tiket);
    if (d.status !== 'MENUNGGU_PEMBAYARAN') tolak(409, 'Hanya pendaftaran yang belum dibayar yang bisa dibatalkan.');
    await c.query("UPDATE dam SET status = 'DIBATALKAN', alasan_batal = $2, dibatalkan_pada = now() WHERE id = $1", [d.id, alasan]);
    // Alasan ditulis bebas dan bisa memuat nama, jadi hanya disimpan di tabel dam.
    await catat(c, { aksi: 'DAM_DIBATALKAN', ...(u.id === null && { aktor: 'demo-jemaah' }), laz: d.laz_id, dam: par, sebelum: d.status, sesudah: 'DIBATALKAN', alasan });
    return { data: { ok: true } };
  });
}
async function bayarSimulasi({ u, body, par }) {
  await db.transaksi(async (c) => dana.lunaskan(c, await kunciDam(c, u, par, body.tiket), body.jalur));
  const { dam } = await ambilDam(par, null);
  // Tiket OTP sudah membuktikan pemiliknya, jadi kuitansinya memuat nama lengkap.
  return { data: { dam: u.demo && u.id !== null ? samarkan(u, dam) : dam } };
}

/* ---------- dasbor ---------- */
// Amil terkunci ke lembaganya; peran lain boleh menyaring lewat ?laz=.
const lembaga = (u, q) => u.laz_id ?? (/^\d{1,2}$/.test(q.get('laz') || '') ? Number(q.get('laz')) : null);
const F_BANK = '($2::int IS NULL OR EXISTS (SELECT 1 FROM pembayaran b WHERE b.dam_id = d.id AND b.bank_id = $2))';
async function ringkasan({ u, q }) {
  const p = [lembaga(u, q), cakupan(u).bank], f = `($1::int IS NULL OR d.laz_id = $1) AND ${F_BANK} AND d.tahun_h = (SELECT tahun_h FROM musim WHERE aktif)`;
  const bolehDana = punya(u, 'dana.lihat'), lintas = punya(u, 'audit.lihat') && ['KEMENTERIAN', 'AUDITOR'].includes(u.jenis);
  const [t, kab, laz, harian, uang, kelompok] = await Promise.all([
    db.query(`SELECT count(*) FILTER (WHERE status <> 'DIBATALKAN') AS terdaftar,
        count(*) FILTER (WHERE status = 'MENUNGGU_PEMBAYARAN') AS menunggu,
        count(*) FILTER (WHERE status = 'DIBATALKAN') AS batal,
        count(*) FILTER (WHERE status NOT IN ('DIBATALKAN', 'MENUNGGU_PEMBAYARAN')) AS lunas,
        count(*) FILTER (WHERE status NOT IN ('DIBATALKAN', 'MENUNGGU_PEMBAYARAN', 'LUNAS')) AS diteruskan,
        count(*) FILTER (WHERE status IN ('HEWAN_DIALOKASIKAN', 'DISEMBELIH', 'DAGING_DISALURKAN')) AS dialokasikan,
        count(*) FILTER (WHERE status IN ('DISEMBELIH', 'DAGING_DISALURKAN')) AS bukti_sah,
        count(*) FILTER (WHERE EXISTS (SELECT 1 FROM penyembelihan s WHERE s.dam_id = d.id)) AS disembelih,
        count(*) FILTER (WHERE EXISTS (SELECT 1 FROM paket k WHERE k.dam_id = d.id)) AS dikemas, count(*) FILTER (WHERE status = 'DAGING_DISALURKAN') AS disalurkan,
        (SELECT count(*) FROM sertifikat s JOIN dam x ON x.id = s.dam_id WHERE s.status = 'TERBIT' AND ($1::int IS NULL OR x.laz_id = $1)) AS sertifikat,
        (SELECT count(*) FROM paket k JOIN dam x ON x.id = k.dam_id WHERE k.status = 'DITERIMA' AND ($1::int IS NULL OR x.laz_id = $1)) AS paket_diterima,
        (SELECT count(*) FROM paket k JOIN dam x ON x.id = k.dam_id WHERE ($1::int IS NULL OR x.laz_id = $1)) AS paket,
        coalesce(sum(nominal) FILTER (WHERE status <> 'DIBATALKAN'), 0)::float8 AS nilai,
        coalesce(sum(nominal) FILTER (WHERE status NOT IN ('DIBATALKAN', 'MENUNGGU_PEMBAYARAN')), 0)::float8 AS nilai_lunas,
        coalesce(sum(nominal) FILTER (WHERE status NOT IN ('DIBATALKAN', 'MENUNGGU_PEMBAYARAN', 'LUNAS')), 0)::float8 AS nilai_diteruskan,
        count(*) FILTER (WHERE status <> 'DIBATALKAN' AND (didaftarkan_pada AT TIME ZONE 'Asia/Jakarta')::date = (now() AT TIME ZONE 'Asia/Jakarta')::date) AS hari_ini
      FROM dam d WHERE ${f}`, p),
    // Bank tidak melihat asal daerah jemaah.
    p[1] !== null ? { rows: [] } : db.query(`SELECT j.kab_kota AS nama, count(*) AS n FROM dam d JOIN jemaah j ON j.id = d.jemaah_id WHERE ${f} AND d.status <> 'DIBATALKAN' GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 8`, p),
    u.laz_id ? { rows: [] } : db.query(`SELECT l.nama, count(d.id) AS n, count(d.id) FILTER (WHERE d.status <> 'MENUNGGU_PEMBAYARAN') AS lunas, count(d.id) FILTER (WHERE d.status NOT IN ('MENUNGGU_PEMBAYARAN', 'LUNAS')) AS diteruskan, count(d.id) FILTER (WHERE EXISTS (SELECT 1 FROM penyembelihan s WHERE s.dam_id = d.id)) AS disembelih,
        coalesce(sum(d.nominal) FILTER (WHERE d.status <> 'MENUNGGU_PEMBAYARAN'), 0)::float8 AS nilai_lunas, coalesce(sum(d.nominal) FILTER (WHERE d.status NOT IN ('MENUNGGU_PEMBAYARAN', 'LUNAS')), 0)::float8 AS nilai_diteruskan FROM laz l LEFT JOIN dam d ON d.laz_id = l.id AND d.status <> 'DIBATALKAN' AND ${F_BANK.replaceAll('$2', '$1')} AND d.tahun_h = (SELECT tahun_h FROM musim WHERE aktif) GROUP BY l.id ORDER BY 2 DESC, l.id`, [p[1]]),
    // Angka dana dan jejak audit lintas lembaga hanya untuk peran yang berhak melihatnya.
    bolehDana ? db.query(`SELECT h::date AS tanggal, coalesce(sum(b.nominal), 0)::float8 AS nominal
      FROM generate_series((now() AT TIME ZONE 'Asia/Jakarta')::date - 13, (now() AT TIME ZONE 'Asia/Jakarta')::date, interval '1 day') h
      LEFT JOIN (pembayaran b JOIN dam d ON d.id = b.dam_id AND ($1::int IS NULL OR d.laz_id = $1)) ON (b.dibayar_pada AT TIME ZONE 'Asia/Jakarta')::date = h::date AND ($2::int IS NULL OR b.bank_id = $2) GROUP BY 1 ORDER BY 1`, p) : null,
    bolehDana ? db.query(`SELECT (SELECT coalesce(sum(b.nominal), 0) FROM pembayaran b JOIN dam d ON d.id = b.dam_id WHERE b.dibayar_pada IS NOT NULL AND ($1::int IS NULL OR d.laz_id = $1) AND ($2::int IS NULL OR b.bank_id = $2))::float8 AS masuk,
        coalesce(sum(nominal), 0)::float8 AS diteruskan, coalesce(sum(nominal_diterima), 0)::float8 AS diterima, coalesce(sum(nominal_diterima - nominal), 0)::float8 AS selisih
      FROM transfer WHERE status IN ('DITRANSFER', 'DITERIMA', 'DISAHKAN') AND ($1::int IS NULL OR laz_id = $1) AND ($2::int IS NULL OR bank_id = $2)`, p) : null,
    lintas ? db.query(`SELECT CASE coalesce(l.jenis, '') WHEN 'BANK' THEN 'Bank' WHEN 'LAZ' THEN 'LAZ' WHEN '' THEN 'Jemaah dan amil' ELSE 'Lainnya' END AS nama, count(*) AS n
      FROM audit a LEFT JOIN lembaga l ON l.id = a.lembaga_id GROUP BY 1 ORDER BY 2 DESC`) : null,
  ]);
  return { data: { ...t.rows[0], per_kab: kab.rows, per_laz: laz.rows, harian: harian?.rows, dana: uang?.rows[0], audit_kelompok: kelompok?.rows } };
}

const batasiKolom = (u, b) => { const { kab_kota, tahun_lahir, alasan_batal, peternak, hewan: h, paket, sertifikat: s, ...sisa } = b; return { ...sisa, ...(u.jenis !== 'BANK' && { kab_kota, tahun_lahir, peternak, hewan: h, paket, sertifikat: s }), ...(bolehPribadi(u) && { alasan_batal }) }; };
// Saringan "sudah mencapai tahap", dihitung sama dengan angka di ringkasan(), jadi daftar yang dibuka dari dasbor jumlahnya cocok.
const ADA = (t) => `EXISTS (SELECT 1 FROM ${t} x WHERE x.dam_id = d.id)`;
const TAHAP_DANA = { TERDAFTAR: "d.status <> 'DIBATALKAN'", LUNAS: "d.status NOT IN ('DIBATALKAN', 'MENUNGGU_PEMBAYARAN')", DITERUSKAN: "d.status NOT IN ('DIBATALKAN', 'MENUNGGU_PEMBAYARAN', 'LUNAS')" };
const TAHAP_DAM = { ...TAHAP_DANA, DIALOKASIKAN: "d.status IN ('HEWAN_DIALOKASIKAN', 'DISEMBELIH', 'DAGING_DISALURKAN')", DISEMBELIH: ADA('penyembelihan'), BUKTI_SAH: "d.status IN ('DISEMBELIH', 'DAGING_DISALURKAN')", DIKEMAS: ADA('paket'), TERSALUR: "d.status = 'DAGING_DISALURKAN'" };
// Hanya kolom yang memang tampil. Nama tidak bisa diurutkan, karena urutannya membocorkan nama yang disamarkan.
const URUT_DAM = { terdaftar: 'd.id', kab: 'j.kab_kota', laz: 'l.nama', sembelih: '(SELECT s.waktu FROM penyembelihan s WHERE s.dam_id = d.id)' };
const MAKS_EKSPOR = 5000;
async function bacaDaftarDam(u, q, { batas, lewati }) {
  const cari = teks(q.get('q')).slice(0, 80), status = q.get('status') || null, bank = u.jenis === 'BANK';
  const pilihan = bank ? TAHAP_DANA : TAHAP_DAM, tahap = q.get('tahap') || null, urut = q.get('urut') || '-terdaftar', kolom = urut.replace(/^-/, '');
  if (tahap && !Object.hasOwn(pilihan, tahap)) tolak(422, 'Tahap ini tidak dikenal.');
  if (!Object.hasOwn(URUT_DAM, kolom) || (bank && ['kab', 'sembelih'].includes(kolom))) tolak(422, 'Urutan ini tidak dikenal.');
  // Bagi yang melihat data tersamar, potongan nomor porsi tidak bisa dicari, supaya samarannya tidak bisa ditebak digit demi digit.
  const p = [lembaga(u, q), cakupan(u).bank, cari ? polaLike(cari) : null, status, bolehPribadi(u) ? polaLike(cari) : cari];
  const dari = `FROM dam d JOIN jemaah j ON j.id = d.jemaah_id JOIN laz l ON l.id = d.laz_id
    WHERE ($1::int IS NULL OR d.laz_id = $1) AND ${F_BANK} AND ($3::text IS NULL OR d.nomor ILIKE $3 OR j.nama ILIKE $3 OR j.porsi LIKE $5) AND ($4::text IS NULL OR d.status = $4)${tahap ? ` AND ${pilihan[tahap]} AND d.tahun_h = (SELECT tahun_h FROM musim WHERE aktif)` : ''}`;
  const [n, r] = await Promise.all([
    db.query(`SELECT count(*) AS n ${dari}`, p),
    db.query(`SELECT d.nomor, d.status, d.didaftarkan_pada, j.nama, j.porsi, j.kab_kota, l.nama AS laz, (SELECT json_build_object('nomor', s.nomor, 'status', s.status) FROM sertifikat s WHERE s.dam_id = d.id) AS sertifikat,
        (SELECT json_build_object('jumlah', count(*), 'diterima', count(*) FILTER (WHERE k.status = 'DITERIMA')) FROM paket k WHERE k.dam_id = d.id) AS paket,
        (SELECT json_build_object('eartag', h.eartag, 'rph', r.nama, 'waktu', s.waktu, 'bukti', s.status, 'kurang', s.kurang) FROM hewan h JOIN batch b ON b.id = h.batch_id AND b.status = 'DISETUJUI' JOIN lembaga r ON r.id = b.rph_id LEFT JOIN penyembelihan s ON s.hewan_id = h.id
          WHERE h.dam_id = d.id AND h.status <> 'DITOLAK_RPH') AS hewan ${dari} ORDER BY ${URUT_DAM[kolom]} ${urut[0] === '-' ? 'DESC' : 'ASC'} NULLS LAST, d.id DESC LIMIT ${batas} OFFSET $6`, [...p, lewati]),
  ]);
  return { total: n.rows[0].n, baris: r.rows.map((b) => batasiKolom(u, samarkan(u, b))) };
}
async function daftarDam({ u, q }) {
  const hal = Math.max(1, Math.min(100000, parseInt(q.get('hal'), 10) || 1));
  const per = q.get('per') === '10' ? 10 : PER_HALAMAN;
  return { data: { hal, per_halaman: per, ...await bacaDaftarDam(u, q, { batas: per, lewati: (hal - 1) * per }) } };
}
// Unduhan memuat kolom dan samaran yang sama dengan layar peran itu, dan setiap unduhan tercatat di jejak audit.
async function eksporDam({ u, body, catat }) {
  if (u.id === null) tolak(403, 'Unduh data hanya untuk petugas yang masuk dengan akun.');
  const q = new URLSearchParams(['laz', 'status', 'tahap', 'urut', 'q'].filter((k) => ['string', 'number'].includes(typeof body[k])).map((k) => [k, String(body[k])]));
  const d = await bacaDaftarDam(u, q, { batas: MAKS_EKSPOR, lewati: 0 });
  await db.transaksi((c) => catat(c, { aksi: 'DATA_DIEKSPOR', laz: lembaga(u, q), objek: 'daftar-jemaah', data: { baris: d.baris.length } }));
  return { data: d };
}

// Status pembayaran dan perjalanan dananya untuk satu DAM.
async function bacaDana(c, id) {
  const { rows: [b] } = await c.query(`SELECT b.va, b.nominal, b.jalur, b.dibayar_pada, b.referensi, b.simulasi, k.nama AS bank, t.nomor AS transfer, t.diputus_pada, t.referensi AS ref_transfer, t.diterima_pada, t.disahkan_pada
    FROM pembayaran b JOIN lembaga k ON k.id = b.bank_id LEFT JOIN transfer t ON t.id = b.transfer_id AND t.status IN ('DITRANSFER', 'DITERIMA', 'DISAHKAN') WHERE b.dam_id = $1`, [id]);
  if (!b) return { pembayaran: null, transfer: null };
  return { pembayaran: { va: b.va, nominal: b.nominal, jalur: b.jalur, dibayar_pada: b.dibayar_pada, referensi: b.referensi, simulasi: b.simulasi, bank: b.bank },
    transfer: b.transfer ? { nomor: b.transfer, referensi: b.ref_transfer, diteruskan_pada: b.diputus_pada, diterima_pada: b.diterima_pada, disahkan_pada: b.disahkan_pada } : null };
}
async function ambilDam(nomor, laz, foto) {
  const { rows: [d] } = await db.query(`
    SELECT d.id, d.laz_id, d.nomor, d.status, d.nominal, d.nik_samar, d.hp_samar, d.kantor_daerah, d.kantor_alamat, d.kanal, d.didaftarkan_pada, d.dibatalkan_pada, d.alasan_batal,
           j.nama, j.porsi, extract(year FROM j.tgl_lahir)::int AS tahun_lahir, j.kab_kota, l.nama AS laz, p.nama AS petugas
    FROM dam d JOIN jemaah j ON j.id = d.jemaah_id JOIN laz l ON l.id = d.laz_id LEFT JOIN pengguna p ON p.id = d.didaftarkan_oleh
    WHERE d.nomor = $1 AND ($2::int IS NULL OR d.laz_id = $2)`, [nomor, laz]);
  if (!d) tolak(404, 'Nomor DAM tidak ditemukan.');
  const { rows } = await db.query('SELECT no, isi, hash_sebelum, hash FROM audit WHERE dam_nomor = $1 ORDER BY no', [nomor]);
  const { id, laz_id, ...dam } = d;
  return { id, laz_id, dam: { ...dam, ...(await bacaDana(db, id)), peternak: await penugasan.untukDam(id), hewan: await hewan.untukDam(id, foto), paket: await distribusi.untukDam(id), sertifikat: await sertifikat.ringkas(id) }, jejak: rows.map(bentukAudit) };
}
async function pastikanCakupan(u, { id, laz_id }) {
  const { bank } = cakupan(u);
  if ((u.laz_id && laz_id !== u.laz_id) || (bank !== null && !(await db.query('SELECT 1 FROM pembayaran WHERE dam_id = $1 AND bank_id = $2', [id, bank])).rowCount)) tolak(404, 'Nomor DAM tidak ditemukan.', true);
}
// Tombol "Lanjutkan simulasi" melewati pemisahan peran, jadi hanya ada di MODE_DEMO dan hanya untuk pengunjung demo atau akun demo.
const bolehSimulasi = (u) => DEMO && dana.SIMULASI && (u.id === null || u.demo);
async function lanjutSimulasi({ u, ip, body, par, catat }) {
  if (!bolehSimulasi(u)) tolak(403, 'Lanjutkan simulasi hanya untuk akun demo di lingkungan dev.');
  batasi(kuotaSimulasi, u.id ?? ip);
  await pastikanCakupan(u, await ambilDam(par, null));
  return { data: await simulasi.lanjutkan({ nomor: par, langkah: teks(body.langkah), pemicu: u.username, catat }) };
}
async function rincianDam({ u, par }) {
  const { id, laz_id, dam, jejak } = await ambilDam(par, null);
  await pastikanCakupan(u, { id, laz_id });
  const d = batasiKolom(u, samarkan(u, dam));
  // Pengunjung tanpa akun tidak melihat nomor VA dan referensi milik jemaah lain.
  if (u.id === null && d.pembayaran) d.pembayaran = { dibayar_pada: d.pembayaran.dibayar_pada, bank: d.pembayaran.bank };
  return { data: { dam: d, jejak: jejak.map((a) => jejakUntuk(u, a)), simulasi: bolehSimulasi(u) ? await simulasi.berikutnya(par) : null } };
}

/* ---------- jejak audit ---------- */
const bentukAudit = (r) => { const i = JSON.parse(r.isi); return { no: r.no, waktu: i.waktu, aktor: i.aktor, peran: PERAN[i.peran]?.nama ?? null, aksi: i.aksi, hasil: i.hasil ?? 'BERHASIL', dam: i.dam, objek: i.objek ?? i.dam, sebelum: i.sebelum, sesudah: i.sesudah, data: i.data, hash_sebelum: r.hash_sebelum, hash: r.hash }; };
// Referensi pembayaran milik jemaah dan koordinat bukti tidak ditampilkan ke pengunjung tanpa akun.
const jejakUntuk = (u, a) => (u.id === null ? { ...a, data: { ...a.data, referensi: undefined, gps: undefined } } : a);
const awalHari = (v, tambah = 0) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') && !Number.isNaN(Date.parse(v)) ? new Date(Date.parse(v + 'T00:00:00+07:00') + tambah * 86400e3).toISOString() : null);
async function daftarAudit({ u, q }) {
  const sebelum = parseInt(q.get('sebelum'), 10) || null, cari = teks(q.get('q')).slice(0, 60);
  const aksi = /^[A-Z_]{3,40}$/.test(q.get('aksi') || '') ? q.get('aksi') : null;
  // Lembaga melihat catatannya sendiri; Kementerian dan auditor semuanya; pengunjung tanpa akun hanya kejadian DAM.
  const { rows } = await db.query(`SELECT no, isi, hash_sebelum, hash FROM audit WHERE ($1::int IS NULL OR laz_id = $1) AND ($2::int IS NULL OR lembaga_id = $2)
    AND (NOT $3 OR dam_nomor IS NOT NULL) AND ($4::bigint IS NULL OR no < $4) AND ($5::text IS NULL OR isi::jsonb->>'aksi' = $5)
    AND ($6::text IS NULL OR isi::jsonb->>'waktu' >= $6) AND ($7::text IS NULL OR isi::jsonb->>'waktu' < $7)
    AND ($8::text IS NULL OR dam_nomor ILIKE $8 OR isi::jsonb->>'objek' ILIKE $8 OR isi::jsonb->>'aktor' ILIKE $8) ORDER BY no DESC LIMIT 50`,
  [lembaga(u, q), cakupan(u).lembaga, u.id === null, sebelum, aksi, awalHari(q.get('dari')), awalHari(q.get('sampai'), 1), cari ? polaLike(cari) : null]);
  return { data: { baris: rows.map((r) => jejakUntuk(u, bentukAudit(r))), lagi: rows.length === 50 } };
}
const verifikasiAudit = async () => ({ data: await audit.verifikasi() });

/* ---------- rute ---------- */
// [metode, jalur, hak, fungsi, batas ukuran permintaan]. Hak null terbuka untuk siapa pun, MASUK untuk semua yang punya sesi atau mode demo.
const MASUK = Symbol('masuk');
const D = '(DAM\\d{2}-\\d{6,})', T = '(TRF\\d{2}-\\d{5,})', N = '(\\d{1,12})', E = '([A-Za-z0-9-]{4,40})', P = '(PKT\\d{2}-\\d{6,}-[1-4])', J = '(SJ\\d{2}-\\d{5,})', M = '(MTR-\\d{5,})', G = '(TGS\\d{2}-\\d{5,})';
const RUTE = [
  ['POST', '/masuk', null, masuk],
  ['POST', '/keluar', null, keluar],
  ['GET', '/saya', MASUK, saya],
  ['POST', '/saya/sandi', MASUK, gantiSandi],
  ['POST', '/demo/ganti', MASUK, gantiDemo],
  ['POST', '/jemaah/cari', 'dam.daftar', cari],
  ['POST', '/otp/kirim', 'dam.daftar', kirimOtp],
  ['POST', '/otp/cek', 'dam.daftar', cekOtp],
  ['GET', '/ringkasan', 'dam.lihat', ringkasan],
  ['GET', '/dam', 'dam.lihat', daftarDam],
  ['POST', '/dam', 'dam.daftar', daftarkan],
  ['POST', '/dam/ekspor', 'dam.lihat', eksporDam],
  ['GET', `/dam/${D}`, 'dam.lihat', rincianDam],
  ['POST', `/dam/${D}/batal`, 'dam.batal', batalkan],
  ['POST', `/dam/${D}/bayar-simulasi`, 'dam.bayar', bayarSimulasi],
  ['POST', `/dam/${D}/lanjut-simulasi`, 'dam.lihat', lanjutSimulasi],
  ['GET', '/transfer', 'dana.lihat', dana.lihat],
  ['POST', '/transfer', 'transfer.siapkan', dana.siapkan],
  ['GET', `/transfer/${T}`, 'dana.lihat', dana.rincian],
  ['POST', `/transfer/${T}/putus`, 'transfer.putus', dana.putuskan],
  ['POST', `/transfer/${T}/terima`, 'dana.terima', dana.terima],
  ['POST', `/transfer/${T}/sahkan`, 'dana.sahkan', dana.sahkan],
  ['GET', '/rekonsiliasi', 'rekon.lihat', dana.lihatRekon],
  ['POST', '/rekonsiliasi', 'rekon.jalankan', dana.jalankanRekon],
  ['POST', `/selisih/${N}/jelaskan`, 'selisih.jelaskan', dana.jelaskan],
  ['POST', `/selisih/${N}/setuju`, 'selisih.setuju', dana.setujuiSelisih],
  ['POST', '/mitra/otp', 'mitra.daftar', kirimOtpMitra],
  ['POST', '/mitra/cek', 'mitra.daftar', cekOtpMitra],
  ['POST', '/mitra/status', 'mitra.daftar', mitra.status],
  ['POST', '/mitra/simpan', 'mitra.daftar', mitra.simpan],
  ['POST', '/mitra/dokumen', 'mitra.daftar', mitra.unggah, BODY_FOTO],
  ['POST', '/mitra/kirim', 'mitra.daftar', mitra.kirim],
  ['POST', '/mitra/jawab', 'mitra.daftar', penugasan.jawab],
  ['GET', '/mitra', 'mitra.lihat', mitra.lihat],
  ['POST', '/mitra/ekspor', 'mitra.lihat', mitra.ekspor],
  ['GET', '/mitra/pilihan', 'hewan.catat', mitra.pilihan],
  ['GET', `/mitra/${M}`, 'mitra.lihat', mitra.rincian],
  ['POST', `/mitra/${M}/periksa`, 'mitra.periksa', mitra.periksa],
  ['POST', `/mitra/${M}/survei`, 'mitra.survei', mitra.survei],
  ['POST', `/mitra/${M}/tetapkan`, 'mitra.tetapkan', mitra.tetapkan],
  ['POST', `/mitra/${M}/bekukan`, 'mitra.tetapkan', mitra.bekukan],
  ['GET', '/penugasan', 'mitra.lihat', penugasan.lihat],
  ['POST', '/penugasan', 'penugasan.susun', penugasan.susun],
  ['POST', '/penugasan/putus', 'penugasan.tetapkan', penugasan.putuskan],
  ['GET', `/penugasan/${G}`, 'mitra.lihat', penugasan.rincian],
  ['GET', '/pelaksanaan', 'hewan.lihat', hewan.pelaksanaan],
  ['GET', '/hewan', 'hewan.lihat', hewan.lihat],
  ['POST', '/hewan', 'hewan.catat', hewan.catatHewan],
  ['POST', '/sksh', 'hewan.periksa', hewan.periksaSksh, BODY_FOTO],
  ['GET', '/batch', 'hewan.lihat', hewan.lihatBatch],
  ['POST', '/batch', 'alokasi.ajukan', hewan.ajukanBatch],
  ['POST', `/batch/${E}/putus`, 'alokasi.putus', hewan.putuskanBatch],
  ['GET', `/hewan/${E}`, 'hewan.lihat', hewan.rincian],
  ['POST', `/hewan/${E}/terima`, 'hewan.terima', hewan.terima],
  ['POST', `/hewan/${E}/antemortem`, 'hewan.periksa', hewan.antemortem],
  ['POST', `/hewan/${E}/sembelih`, 'sembelih.catat', hewan.sembelih, BODY_FOTO],
  ['POST', `/hewan/${E}/bukti`, 'sembelih.catat', hewan.lengkapi, BODY_FOTO],
  ['POST', `/hewan/${E}/putus-bukti`, 'bukti.sahkan', hewan.putuskanBukti],
  ['POST', `/hewan/${E}/karkas`, 'karkas.catat', hewan.karkas],
  ['GET', '/paket', 'distribusi.lihat', distribusi.lihat],
  ['GET', '/distribusi', 'distribusi.lihat', distribusi.ringkasan],
  ['POST', `/hewan/${E}/kemas`, 'paket.kemas', distribusi.kemas],
  ['GET', `/hewan/${E}/label`, 'paket.kemas', distribusi.label],
  ['POST', '/paket/masuk', 'gudang.masuk', distribusi.masuk],
  ['GET', `/paket/${P}`, 'distribusi.lihat', distribusi.rincian],
  ['POST', `/paket/${P}/serah`, 'paket.serah', distribusi.serahkan, BODY_FOTO],
  ['POST', `/paket/${P}/lapor`, 'paket.lapor', distribusi.laporkan, BODY_FOTO],
  ['POST', `/paket/${P}/putus-selisih`, 'selisih-paket.putus', distribusi.putuskanSelisih],
  ['GET', '/titik', 'mustahik.catat', distribusi.daftarTitik],
  ['POST', '/titik', 'mustahik.catat', distribusi.catatMustahik],
  ['GET', `/titik/${N}`, 'mustahik.catat', distribusi.rincianTitik],
  ['GET', '/surat', 'distribusi.lihat', distribusi.lihatSurat],
  ['POST', '/surat', 'surat.susun', distribusi.susunSurat],
  ['GET', `/surat/${J}`, 'distribusi.lihat', distribusi.rincianSurat],
  ['POST', `/surat/${J}/batal`, 'surat.susun', distribusi.batalkanSurat],
  ['POST', `/surat/${J}/berangkat`, 'paket.serah', distribusi.berangkat],
  ['GET', `/dam/${D}/sertifikat`, 'sertifikat.lihat', sertifikat.lihat],
  ['POST', `/dam/${D}/sertifikat/tahan`, 'sertifikat.tahan', sertifikat.tahan],
  ['POST', `/dam/${D}/sertifikat/lepas`, 'sertifikat.lepas', sertifikat.lepas],
  ['GET', '/verifikasi/([A-Za-z0-9_-]{22})', null, sertifikat.verifikasi],
  ['GET', '/foto', null, hewan.foto],
  ['GET', '/berkas', null, hewan.bukaBerkas],
  ['GET', '/lampiran', 'lampiran.unggah', lampiran.daftar],
  ['POST', '/lampiran', 'lampiran.unggah', lampiran.unggah, BODY_FOTO],
  ['GET', '/kendala', 'kendala.lihat', kendala.lihat],
  ['POST', '/kendala', 'kendala.lapor', kendala.laporkan, BODY_FOTO],
  ['GET', `/kendala/${N}`, 'kendala.lihat', kendala.rincian],
  ['POST', `/kendala/${N}/tangani`, 'kendala.tangani', kendala.tangani],
  ['GET', '/koreksi', 'koreksi.lihat', koreksi.lihat],
  ['POST', '/koreksi', 'koreksi.ajukan', koreksi.ajukan],
  ['POST', `/koreksi/${N}/putus`, 'koreksi.putus', koreksi.putuskan],
  ['GET', '/rekap', 'rekap.lihat', rekap.harian],
  ['GET', '/sla', 'sla.lihat', sla.lihat],
  ['POST', '/sla/([A-Z_]{3,30})', 'sla.atur', sla.atur],
  ['GET', '/akun', 'akun.lihat', akun.daftar],
  ['POST', '/akun', 'akun.usul', akun.usulkan],
  ['POST', `/akun/${N}/putus`, 'akun.putus', akun.putuskan],
  ['POST', `/akun/${N}/cabut`, 'akun.usul', akun.cabut],
  ['GET', '/peran', 'peran.lihat', akun.daftarPeran],
  ['GET', '/audit', 'audit.lihat', daftarAudit],
  ['GET', '/audit/verifikasi', 'audit.lihat', verifikasiAudit],
].map(([metode, jalur, hak, fn, maksBody = BODY_BIASA]) => [metode, new RegExp(`^${jalur}$`), hak, fn, maksBody]);

// Pelaku yang melekat di setiap catatan. Alamat IP hanya untuk akun petugas, bukan pengunjung.
const identitas = (u) => ({ aktor: u.username, peran: u.id === null ? null : u.peran, lembaga: u.lembaga_id });

async function bacaBody(req, maks) {
  // Tipe JSON wajib: permintaan lintas situs dengan tipe ini diblokir peramban (melengkapi SameSite=Strict).
  if (!/^application\/json\b/.test(req.headers['content-type'] || '')) tolak(415, 'Kirim data sebagai JSON.');
  const bagian = []; let n = 0;
  // Kelebihannya dibaca lalu dibuang, supaya pengirim menerima pesan ini dan bukan koneksi yang terputus.
  for await (const b of req) { n += b.length; if (n <= maks) bagian.push(b); else if (n > 4 * BODY_FOTO) break; }
  if (n > maks) tolak(413, 'Data terlalu besar.');
  let v;
  try { v = JSON.parse(Buffer.concat(bagian).toString('utf8')); } catch { tolak(400, 'JSON tidak sah.'); }
  return v && typeof v === 'object' && !Array.isArray(v) ? v : tolak(400, 'JSON tidak sah.');
}

// Alamat situs untuk isi QR. URL_PUBLIK dipakai jika diisi; kalau tidak, mengikuti alamat yang sedang dibuka.
function asalSitus(req) {
  if (process.env.URL_PUBLIK) return process.env.URL_PUBLIK.replace(/\/+$/, '');
  const host = /^[A-Za-z0-9.-]+(:\d+)?$/.test(req.headers.host || '') ? req.headers.host : 'localhost';
  return `${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${host}`;
}

let siap = null;
// Migrasi dijalankan sekali; jika database sedang mati, dicoba lagi pada permintaan berikutnya.
function siapkan() {
  siap ??= (async () => { K.kunciData(); await db.migrasi(); })().catch((e) => { siap = null; throw e; });
  return siap;
}

// Kiriman yang sama dari ponsel yang belum sempat menerima jawaban: datanya sudah tersimpan, jadi cukup dijawab berhasil.
const SUDAH = { status: 200, data: { ok: true, ulang: true } };
const sudahDiterima = async (id, u) => (await db.query('SELECT 1 FROM kiriman WHERE id = $1 AND pengguna_id = $2', [id, u.id])).rowCount > 0;

async function tangani(req, url) {
  let u = null, pelaku = {}, tujuan = '', kiriman = null;
  try {
    if (!db.dikonfigurasi()) tolak(503, 'Database belum dikonfigurasi di server ini.');
    const jalur = url.pathname.slice('/api/app'.length);
    const cocok = RUTE.map((r) => [r, jalur.match(r[1])]).filter(([, m]) => m);
    if (!cocok.length) tolak(404, 'Tidak ditemukan.');
    const dapat = cocok.find(([r]) => r[0] === req.method);
    if (!dapat) tolak(405, 'Metode tidak diizinkan.');
    const [[, , hak, fn, maksBody], m] = dapat;
    tujuan = `${req.method} ${jalur}`;
    try { await siapkan(); } catch (e) { console.error('Database belum siap:', e.message); tolak(503, 'Database belum siap. Coba lagi sebentar.'); }
    // Server hanya mendengar di 127.0.0.1, jadi header ini selalu dari Nginx.
    const ip = req.headers['x-real-ip'] || (req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress;
    const perangkat = { ip: String(ip).slice(0, 45), perangkat: String(req.headers['user-agent'] || '').slice(0, 160) };
    if (hak !== null) {
      u = await penggunaDari(req);
      if (!u) tolak(401, 'Silakan masuk dulu.');
      pelaku = { ...identitas(u), ...(u.id !== null && perangkat) };
      if (hak !== MASUK && !punya(u, hak)) tolak(403, 'Peran Anda tidak punya akses ke bagian ini.');
    } else pelaku = perangkat;
    // Dibaca setelah hak diperiksa, jadi yang tidak berhak tidak bisa mengirim berkas besar.
    const body = req.method === 'POST' ? await bacaBody(req, maksBody) : {};
    if (u && u.id !== null && body.kiriman_id !== undefined) {
      kiriman = wajib(teks(body.kiriman_id).toLowerCase(), /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, 'Nomor kiriman tidak sah.');
      if (await sudahDiterima(kiriman, u)) return SUDAH;
    }
    // Nomor kiriman ditulis bersama catatan audit yang pertama, jadi satu transaksi dengan datanya.
    let tertulis = false;
    const catatBanyak = async (c, d) => {
      if (kiriman && !tertulis) { await c.query('INSERT INTO kiriman (id, pengguna_id, tujuan) VALUES ($1,$2,$3)', [kiriman, u.id, tujuan]); tertulis = true; }
      return audit.catatBanyak(c, d.map((x) => ({ ...pelaku, ...x })));
    }, catat = (c, x) => catatBanyak(c, [x]);
    const h = await fn({ req, u, body, q: url.searchParams, par: m[1], ip, https: req.headers['x-forwarded-proto'] === 'https', catat, catatBanyak, samarkan, tautFoto, bukaFoto, tautBerkas, bukaTautan, bukaMitra: (t) => buka('mitra', t), batasiUnggah: (k) => batasi(kuotaUnggah, k), batasiVerifikasi: (k) => batasi(kuotaVerifikasi, k), asal: asalSitus(req), demo: DEMO, denganFoto: hewan.denganFoto });
    return { status: h.status || 200, ...h };
  } catch (e) {
    // Dua kiriman bersamaan: yang kedua kalah dari yang pertama dan ditolak karena statusnya sudah berubah.
    if (kiriman && (e.constraint === 'kiriman_pkey' || e.status === 409) && await sudahDiterima(kiriman, u).catch(() => false)) return SUDAH;
    if (e instanceof Galat && e.catat && u && u.id !== null && !catatTolak.penuh(u.id)) {
      catatTolak.tambah(u.id);
      await db.transaksi((c) => audit.catat(c, { ...pelaku, aksi: 'AKSES', hasil: 'DITOLAK', laz: u.laz_id, objek: tujuan })).catch((x) => console.error('Penolakan tidak tercatat:', x.message));
    }
    if (e instanceof Galat) return { status: e.status, data: { galat: e.message } };
    console.error('Kesalahan API:', e.code || '', e.message); // tanpa isi permintaan, karena bisa memuat data pribadi
    return { status: 500, data: { galat: 'Terjadi kesalahan di server. Coba lagi.' } };
  }
}
module.exports = { tangani, siapkan };
