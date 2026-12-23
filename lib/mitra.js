// Pendaftaran mitra peternak: data usaha, kapasitas ternak, dokumen, dan verifikasinya.
// Peternak tidak punya akun. Ia membuktikan diri lewat OTP ke nomor HP-nya, lalu memegang tiket berumur pendek.
// Verifikasi bertahap: koordinator wilayah memeriksa dokumen, dokter hewan menyurvei kandang, pejabat Kementerian menetapkan.
// NIK, nomor HP, dan rekening disimpan terenkripsi, dan tidak pernah ditulis ke jejak audit.
'use strict';
const db = require('./db');
const K = require('./kripto');
const berkas = require('./berkas');
const hewan = require('./hewan');
const { provinsi: WILAYAH } = require('./data/wilayah.json');
const { tolak, teks, angka, wajib, alasan } = require('./bantu');
const { punya, cakupan } = require('./peran');

const PER_HALAMAN = 25, MAKS_EKSPOR = 5000, MAKS_DOKUMEN = 20, MAKS_EKOR = 100000;
const JENIS = ['PERORANGAN', 'KELOMPOK', 'KOPERASI', 'BADAN_USAHA'];
// rahasia: dokumen yang memuat NIK atau rekening. Akun demo tidak pernah menerimanya.
const DOKUMEN = {
  KTP: { nama: 'KTP penanggung jawab', wajib: true, rahasia: true },
  FOTO_KANDANG: { nama: 'Foto kandang dan ternak', wajib: true },
  NIB: { nama: 'NIB (OSS)', rahasia: true },
  REKENING: { nama: 'Halaman depan buku rekening', rahasia: true },
  VAKSIN: { nama: 'Catatan vaksinasi atau surat dinas peternakan' },
  SURAT_DESA: { nama: 'Surat keterangan usaha dari desa' },
};
const BISA_DIUBAH = ['DRAF', 'DIKEMBALIKAN'];
const PROVINSI_KAB = new Map(Object.entries(WILAYAH).flatMap(([p, daftar]) => daftar.map((k) => [k, p])));
// Provinsi sebuah kab/kota di daftar jemaah, atau null jika namanya tidak dikenal.
const provinsiDari = (kab) => PROVINSI_KAB.get(kab) ?? null;

const isian = hewan.isian;
const bulat = (v, min, maks, pesan) => { const x = typeof v === 'string' && /^\s*\d{1,3}(\.?\d{3})*\s*$|^\s*\d+\s*$/.test(v) ? Number(v.replace(/[.\s]/g, '')) : v; return Number.isInteger(x) && x >= min && x <= maks ? x : tolak(422, pesan); };
const yaTidak = (v, pesan) => (typeof v === 'boolean' ? v : tolak(422, pesan));

/* ---------- pendaftaran oleh peternak ---------- */
function bacaIsian(b) {
  const jenis = JENIS.includes(b.jenis) ? b.jenis : tolak(422, 'Pilih jenis mitra.');
  const nib = angka(b.nib) || null;
  if (nib) wajib(nib, /^\d{13}$/, 'NIB harus 13 digit.'); else if (jenis === 'BADAN_USAHA') tolak(422, 'Badan usaha wajib mengisi NIB.');
  const provinsi = teks(b.provinsi), kab = teks(b.kab_kota);
  if (!Object.hasOwn(WILAYAH, provinsi)) tolak(422, 'Pilih provinsi lokasi kandang.');
  if (!WILAYAH[provinsi].includes(kab)) tolak(422, 'Pilih kab/kota lokasi kandang.');
  let lat = null, lng = null;
  if (b.lokasi) {
    ({ lat, lng } = b.lokasi);
    // Kotak yang memuat seluruh Indonesia, supaya lokasi yang salah baca tidak tersimpan.
    if (![lat, lng].every(Number.isFinite) || lat < -11.5 || lat > 6.5 || lng < 94.5 || lng > 141.5) tolak(422, 'Titik lokasi kandang tidak berada di Indonesia. Ambil ulang lokasinya.');
  }
  const ternak = ['DOMBA', 'KAMBING'].map((j) => {
    const x = b.ternak?.[j] ?? {}, nama = j === 'DOMBA' ? 'domba' : 'kambing';
    const populasi = bulat(x.populasi || 0, 0, MAKS_EKOR, `Isi populasi ${nama} dengan angka.`), siap = bulat(x.siap || 0, 0, MAKS_EKOR, `Isi jumlah ${nama} siap potong dengan angka.`);
    if (siap > populasi) tolak(422, `Jumlah ${nama} siap potong tidak boleh melebihi populasinya.`);
    return { jenis: j, populasi, siap };
  }).filter((x) => x.populasi);
  if (!ternak.some((x) => x.siap)) tolak(422, 'Isi paling sedikit satu jenis ternak yang siap potong.');
  const siapMulai = wajib(teks(b.siap_mulai), /^\d{4}-\d{2}-\d{2}$/, 'Isi tanggal mulai siap kirim.');
  if (Number.isNaN(Date.parse(siapMulai)) || new Date(siapMulai).toISOString().slice(0, 10) !== siapMulai) tolak(422, 'Tanggal mulai siap kirim tidak sah.');
  const nik = wajib(angka(b.nik), /^\d{16}$/, 'NIK harus 16 digit.'), rekening = wajib(angka(b.rekening), /^\d{8,20}$/, 'Nomor rekening terdiri dari 8 sampai 20 digit.');
  return {
    ternak, kolom: {
      jenis, nib, nama_usaha: isian(b.nama_usaha, 3, 80, 'Isi nama usaha atau kelompok, 3 sampai 80 huruf.'), nama_pj: isian(b.nama_pj, 3, 80, 'Isi nama penanggung jawab sesuai KTP.'),
      nik_enc: K.enkripsi(nik), nik_samar: K.samar(nik, 4, 2), nik_indeks: K.indeks('mitra:' + nik),
      bank: isian(b.bank, 2, 60, 'Isi nama bank.'), rekening_enc: K.enkripsi(rekening), rekening_samar: K.samar(rekening, 2, 3), nama_rekening: isian(b.nama_rekening, 3, 80, 'Isi nama pemilik rekening.'),
      provinsi, kab_kota: kab, kecamatan: isian(b.kecamatan, 3, 60, 'Isi kecamatan.'), desa: isian(b.desa, 3, 60, 'Isi desa atau kelurahan.'), alamat: isian(b.alamat, 3, 160, 'Isi alamat kandang.'), lat, lng,
      akses_truk: yaTidak(b.akses_truk, 'Pilih akses jalan ke kandang.'),
      kapasitas_kandang: bulat(b.kapasitas_kandang, 1, MAKS_EKOR, 'Isi kapasitas kandang dalam ekor.'), kirim_per_minggu: bulat(b.kirim_per_minggu, 1, MAKS_EKOR, 'Isi kemampuan kirim per minggu dalam ekor.'), siap_mulai: siapMulai,
      dokter_hewan: teks(b.dokter_hewan) ? isian(b.dokter_hewan, 3, 80, 'Nama dokter hewan 3 sampai 80 huruf.') : null,
      vaksin_pmk: yaTidak(b.vaksin_pmk, 'Pilih status vaksin PMK.'), penyakit_menular: yaTidak(b.penyakit_menular, 'Pilih riwayat penyakit menular.'),
    } };
}
const ganda = (e) => {
  if (e.constraint === 'mitra_satu_per_hp') tolak(409, 'Nomor HP ini sudah punya pendaftaran mitra. Muat ulang halaman.');
  if (e.constraint === 'mitra_satu_per_nik') tolak(409, 'NIK ini sudah dipakai pada pendaftaran mitra lain. Periksa lagi NIK-nya.');
  throw e;
};
// Pendaftaran yang berlaku untuk satu nomor HP. Yang ditolak hanya ditampilkan selama belum ada yang baru.
async function milikHp(c, hp, kunci = false) {
  const { rows: [m] } = await c.query(`SELECT * FROM mitra WHERE hp_indeks = $1 ORDER BY (status <> 'DITOLAK') DESC, id DESC LIMIT 1${kunci ? ' FOR UPDATE' : ''}`, [K.indeks('mitra-hp:' + hp)]);
  return m ?? null;
}
const PETERNAK = { aktor: 'peternak', peran: null };

async function simpan({ body, bukaMitra, demo, catat, contoh = false }) {
  const { hp } = bukaMitra(body.tiket), { kolom, ternak } = bacaIsian(body);
  if (demo) kolom.nik_indeks = null;
  try {
    return await db.transaksi(async (c) => {
      const lama = await milikHp(c, hp, true), ubah = lama && lama.status !== 'DITOLAK';
      if (ubah && !BISA_DIUBAH.includes(lama.status)) tolak(409, 'Pendaftaran ini sedang diverifikasi, jadi datanya terkunci.');
      const nama = Object.keys(kolom), nilai = Object.values(kolom); let m;
      if (ubah) ({ rows: [m] } = await c.query(`UPDATE mitra SET ${nama.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1 RETURNING id, nomor, status`, [lama.id, ...nilai]));
      else {
        const semua = [...nama, 'hp_enc', 'hp_indeks', 'hp_samar', 'contoh'];
        ({ rows: [m] } = await c.query(`INSERT INTO mitra (${semua.join(', ')}) VALUES (${semua.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id, nomor, status`, [...nilai, K.enkripsi(hp), K.indeks('mitra-hp:' + hp), K.samar(hp, 4, 3), contoh]));
        await catat(c, { aksi: 'MITRA_DIDAFTARKAN', ...PETERNAK, objek: m.nomor, sesudah: 'DRAF', data: { kab_kota: kolom.kab_kota } });
      }
      await c.query('DELETE FROM mitra_ternak WHERE mitra_id = $1', [m.id]);
      for (const x of ternak) await c.query('INSERT INTO mitra_ternak (mitra_id, jenis, populasi, siap) VALUES ($1,$2,$3,$4)', [m.id, x.jenis, x.populasi, x.siap]);
      return { status: ubah ? 200 : 201, data: { nomor: m.nomor, status: m.status } };
    });
  } catch (e) { return ganda(e); }
}
async function kunciMilik(c, hp) {
  const m = await milikHp(c, hp, true);
  if (!m) tolak(404, 'Isi data usahanya dulu.');
  if (!BISA_DIUBAH.includes(m.status)) tolak(409, 'Pendaftaran ini sudah dikirim, jadi tidak bisa diubah.');
  return m;
}
async function unggah({ body, bukaMitra, catat, denganFoto, batasiUnggah }) {
  const { hp } = bukaMitra(body.tiket), jenis = teks(body.jenis);
  batasiUnggah(K.indeks('mitra-hp:' + hp));
  if (!Object.hasOwn(DOKUMEN, jenis)) tolak(422, 'Jenis dokumen tidak dikenal.');
  if (!body.berkas) tolak(422, 'Pilih berkasnya dulu.');
  const b = berkas.bacaDokumen(body.berkas);
  return denganFoto([b], async (c, simpanFoto) => {
    const m = await kunciMilik(c, hp);
    if ((await c.query('SELECT 1 FROM mitra_dokumen WHERE mitra_id = $1', [m.id])).rowCount >= MAKS_DOKUMEN) tolak(409, `Paling banyak ${MAKS_DOKUMEN} kali unggah untuk satu pendaftaran.`);
    await c.query('INSERT INTO mitra_dokumen (mitra_id, jenis, sha256, tipe, ukuran) VALUES ($1,$2,$3,$4,$5)', [m.id, jenis, b.sha, b.tipe, b.ukuran]);
    await catat(c, { aksi: 'MITRA_DOKUMEN', ...PETERNAK, objek: m.nomor, data: { jenis, sha256: b.sha } });
    await simpanFoto();
    return { status: 201, data: { ok: true } };
  });
}
async function kirim({ body, bukaMitra, catat, contoh = false }) {
  const { hp } = bukaMitra(body.tiket);
  if (body.pernyataan !== true) tolak(422, 'Pernyataan calon mitra harus disetujui.');
  return db.transaksi(async (c) => {
    const m = await kunciMilik(c, hp), { rows } = await c.query('SELECT DISTINCT jenis FROM mitra_dokumen WHERE mitra_id = $1', [m.id]);
    const kurang = Object.keys(DOKUMEN).filter((k) => (DOKUMEN[k].wajib || (k === 'NIB' && m.jenis === 'BADAN_USAHA')) && !rows.some((x) => x.jenis === k));
    if (kurang.length && !contoh) tolak(422, `Dokumen belum lengkap: ${kurang.map((k) => DOKUMEN[k].nama).join(', ')}.`);
    await c.query(`UPDATE mitra SET status = 'DIAJUKAN', dikirim_pada = now(), catatan = NULL, diperiksa_oleh = NULL, diperiksa_pada = NULL, disurvei_oleh = NULL, disurvei_pada = NULL, kapasitas_disetujui = NULL WHERE id = $1`, [m.id]);
    await catat(c, { aksi: 'MITRA_DIAJUKAN', ...PETERNAK, objek: m.nomor, sebelum: m.status, sesudah: 'DIAJUKAN' });
    return { data: { nomor: m.nomor, status: 'DIAJUKAN' } };
  });
}

/* ---------- yang dilihat peternak ---------- */
const TERPAKAI = '(SELECT count(*) FROM penugasan_dam a JOIN penugasan g ON g.id = a.penugasan_id WHERE g.mitra_id = m.id AND a.aktif)';
const ternakDari = async (c, id) => (await c.query('SELECT jenis, populasi, siap FROM mitra_ternak WHERE mitra_id = $1 ORDER BY jenis', [id])).rows;
const dokumenDari = async (c, id) => (await c.query('SELECT DISTINCT ON (jenis) jenis, sha256, tipe, pada FROM mitra_dokumen WHERE mitra_id = $1 ORDER BY jenis, id DESC', [id])).rows;
async function untukPeternak(hp) {
  const m = await milikHp(db, hp);
  if (!m) return null;
  const { rows: tugas } = await db.query(`SELECT g.nomor, g.status, l.nama AS laz, g.diputus_pada, g.dijawab_pada, count(a.dam_id) FILTER (WHERE a.aktif) AS jumlah,
      coalesce((SELECT json_agg(json_build_object('kab', kab, 'n', n) ORDER BY n DESC, kab) FROM (SELECT j.kab_kota AS kab, count(*) AS n FROM penugasan_dam x JOIN dam d ON d.id = x.dam_id JOIN jemaah j ON j.id = d.jemaah_id WHERE x.penugasan_id = g.id AND x.aktif GROUP BY 1) t), '[]') AS daerah,
      count(h.id) AS dicatat, count(h.id) FILTER (WHERE h.diterima_pada IS NOT NULL) AS diterima
    FROM penugasan g JOIN laz l ON l.id = g.laz_id JOIN penugasan_dam a ON a.penugasan_id = g.id LEFT JOIN hewan h ON h.dam_id = a.dam_id AND a.aktif AND h.status <> 'DITOLAK_RPH' AND h.mitra_id = g.mitra_id
    WHERE g.mitra_id = $1 AND g.status IN ('DITETAPKAN', 'DISANGGUPI', 'DITOLAK_MITRA') GROUP BY g.id, l.nama ORDER BY (g.status = 'DITETAPKAN') DESC, g.id DESC LIMIT 100`, [m.id]);
  const dokumen = await dokumenDari(db, m.id);
  const { id, nik_enc, nik_indeks, hp_enc, hp_indeks, rekening_enc, diperiksa_oleh, disurvei_oleh, ditetapkan_oleh, ...x } = m;
  // Saat masih bisa diubah, pemiliknya menerima isian lengkap supaya tidak perlu mengetik ulang.
  return { ...x, ...(BISA_DIUBAH.includes(m.status) && { nik: K.dekripsi(nik_enc), rekening: K.dekripsi(rekening_enc) }), ternak: await ternakDari(db, id), dokumen: dokumen.map(({ jenis, pada }) => ({ jenis, pada })), tugas };
}
const status = async ({ body, bukaMitra }) => ({ data: { mitra: await untukPeternak(bukaMitra(body.tiket).hp) } });
const PILIHAN = { wilayah: WILAYAH, dokumen: Object.entries(DOKUMEN).map(([kode, d]) => ({ kode, nama: d.nama, wajib: Boolean(d.wajib) })) };

/* ---------- database peternak untuk petugas ---------- */
// LAZ hanya melihat peternak yang sudah menjadi mitra. Draf belum dikirim peternaknya, jadi tidak ditampilkan ke siapa pun.
const LINGKUP = "m.status <> 'DRAF' AND ($1::int IS NULL OR m.status IN ('AKTIF', 'DIBEKUKAN'))";
const samarNama = (nama) => nama.split(' ').map((k, i) => (i ? k[0] + '•'.repeat(k.length - 1) : k)).join(' ');
const bolehRinci = (u) => !u.demo && (punya(u, 'mitra.periksa') || punya(u, 'mitra.tetapkan'));
const KOLOM = `m.nomor, m.nama_usaha, m.jenis, m.nama_pj, m.kab_kota, m.provinsi, m.status, m.contoh, m.kapasitas_kandang, m.kirim_per_minggu, m.siap_mulai, m.kapasitas_disetujui, m.dikirim_pada,
  (SELECT coalesce(sum(populasi), 0) FROM mitra_ternak t WHERE t.mitra_id = m.id) AS populasi, (SELECT coalesce(sum(siap), 0) FROM mitra_ternak t WHERE t.mitra_id = m.id) AS siap, ${TERPAKAI} AS terpakai`;
async function bacaDaftar(u, q, { batas, lewati }) {
  const cari = teks(q.get('q')).slice(0, 60).replace(/[\\%_]/g, '\\$&'), p = [cakupan(u).laz, cari ? `%${cari}%` : null];
  const syarat = `${LINGKUP} AND ($2::text IS NULL OR m.nomor ILIKE $2 OR m.nama_usaha ILIKE $2 OR m.kab_kota ILIKE $2 OR m.provinsi ILIKE $2)`, st = q.get('status') || null;
  const [{ rows: jumlah }, { rows }, { rows: [total] }] = await Promise.all([
    db.query(`SELECT m.status, count(*) AS n FROM mitra m WHERE ${syarat} GROUP BY 1`, p),
    db.query(`SELECT ${KOLOM} FROM mitra m WHERE ${syarat} AND ($3::text IS NULL OR m.status = $3) ORDER BY m.id DESC LIMIT ${batas} OFFSET $4`, [...p, st, lewati]),
    db.query(`SELECT count(*) AS aktif, count(DISTINCT m.kab_kota) AS daerah, coalesce(sum(m.kapasitas_disetujui), 0)::int AS kapasitas, coalesce(sum(${TERPAKAI}), 0)::int AS terpakai FROM mitra m WHERE m.status = 'AKTIF'`)]);
  const per = Object.fromEntries(jumlah.map((x) => [x.status, x.n]));
  return { baris: rows.map((m) => ({ ...m, populasi: Number(m.populasi), siap: Number(m.siap), nama_pj: bolehRinci(u) ? m.nama_pj : samarNama(m.nama_pj) })), jumlah: per, ringkas: total, total: st ? per[st] ?? 0 : jumlah.reduce((a, x) => a + x.n, 0) };
}
async function lihat({ u, q }) {
  const hal = Math.max(1, Math.min(100000, parseInt(q.get('hal'), 10) || 1));
  return { data: { hal, per_halaman: PER_HALAMAN, ...await bacaDaftar(u, q, { batas: PER_HALAMAN, lewati: (hal - 1) * PER_HALAMAN }) } };
}
async function ekspor({ u, body, catat }) {
  const d = await bacaDaftar(u, new URLSearchParams(['status', 'q'].filter((k) => typeof body[k] === 'string').map((k) => [k, body[k]])), { batas: MAKS_EKSPOR, lewati: 0 });
  await db.transaksi((c) => catat(c, { aksi: 'DATA_DIEKSPOR', objek: 'database-peternak', data: { peternak: d.baris.length } }));
  return { data: d };
}
// Mitra aktif untuk pilihan asal ternak saat hewan dicatat. perlu: pesanan yang hewannya belum tercatat.
async function pilihan({ u }) {
  const { rows } = await db.query(`SELECT m.nomor, m.nama_usaha, m.kab_kota, greatest(0, (SELECT count(*) FROM penugasan_dam a JOIN penugasan g ON g.id = a.penugasan_id WHERE g.mitra_id = m.id AND a.aktif AND g.status = 'DISANGGUPI' AND g.operator_id = $1
        AND NOT EXISTS (SELECT 1 FROM hewan h WHERE h.dam_id = a.dam_id AND h.status <> 'DITOLAK_RPH')) - (SELECT count(*) FROM hewan h WHERE h.mitra_id = m.id AND h.operator_id = $1 AND h.status IN ('TERDAFTAR', 'SEHAT'))) AS perlu
    FROM mitra m WHERE m.status = 'AKTIF' ORDER BY 4 DESC, m.nama_usaha, m.id LIMIT 1000`, [u.lembaga_id]);
  return { data: { mitra: rows } };
}
async function rincian({ u, par, tautBerkas }) {
  const { rows: [m] } = await db.query(`SELECT m.*, ${TERPAKAI} AS terpakai, p1.nama AS pemeriksa, p2.nama AS penyurvei, p3.nama AS penetap FROM mitra m LEFT JOIN pengguna p1 ON p1.id = m.diperiksa_oleh LEFT JOIN pengguna p2 ON p2.id = m.disurvei_oleh LEFT JOIN pengguna p3 ON p3.id = m.ditetapkan_oleh
    WHERE ${LINGKUP} AND m.nomor = $2`, [cakupan(u).laz, par]);
  if (!m) tolak(404, 'Peternak tidak ditemukan.');
  const rinci = bolehRinci(u), { id, nik_enc, nik_indeks, hp_enc, hp_indeks, rekening_enc, diperiksa_oleh, disurvei_oleh, ditetapkan_oleh, ...x } = m;
  const verifikator = ['mitra.periksa', 'mitra.survei', 'mitra.tetapkan'].some((h) => punya(u, h));
  // Yang tidak memverifikasi hanya melihat usaha, lokasi kab/kota, dan kapasitasnya.
  if (!verifikator) for (const k of ['nik_samar', 'hp_samar', 'bank', 'rekening_samar', 'nama_rekening', 'nib', 'alamat', 'lat', 'lng']) delete x[k];
  const dokumen = verifikator ? (await dokumenDari(db, id)).map((d) => ({ jenis: d.jenis, nama: DOKUMEN[d.jenis].nama, pada: d.pada, tipe: d.tipe, sidik: d.sha256, tautan: DOKUMEN[d.jenis].rahasia && !rinci ? null : tautBerkas(d.sha256, d.tipe) })) : [];
  return { data: { mitra: { ...x, nama_pj: rinci ? m.nama_pj : samarNama(m.nama_pj), ...(verifikator && !rinci && { nama_rekening: samarNama(m.nama_rekening) }), ...(rinci && { nik_samar: K.dekripsi(nik_enc), hp_samar: K.dekripsi(hp_enc), rekening_samar: K.dekripsi(rekening_enc) }) }, ternak: await ternakDari(db, id), dokumen } };
}

/* ---------- verifikasi ---------- */
async function kunci(c, nomor, st) {
  const { rows: [m] } = await c.query('SELECT * FROM mitra WHERE nomor = $1 FOR UPDATE', [nomor]);
  if (!m || m.status === 'DRAF') tolak(404, 'Peternak tidak ditemukan.');
  if (st && !st.includes(m.status)) tolak(409, 'Status pendaftaran ini sudah berubah. Muat ulang halaman.');
  return m;
}
// Mengembalikan pendaftaran ke peternak untuk diperbaiki. Bisa dilakukan di setiap tahap verifikasi.
async function kembalikan(c, u, m, a, catat) {
  await c.query("UPDATE mitra SET status = 'DIKEMBALIKAN', catatan = $2 WHERE id = $1", [m.id, a]);
  await catat(c, { aksi: 'MITRA_DIKEMBALIKAN', objek: m.nomor, sebelum: m.status, sesudah: 'DIKEMBALIKAN', alasan: a });
  return { data: { ok: true } };
}
async function periksa({ u, body, par, catat }) {
  const a = body.sah === true ? null : alasan(body.alasan, 'yang harus diperbaiki');
  return db.transaksi(async (c) => {
    const m = await kunci(c, par, ['DIAJUKAN']);
    if (a) return kembalikan(c, u, m, a, catat);
    await c.query("UPDATE mitra SET status = 'DOKUMEN_SAH', diperiksa_oleh = $2, diperiksa_pada = now() WHERE id = $1", [m.id, u.id]);
    await catat(c, { aksi: 'MITRA_DOKUMEN_SAH', objek: par, sebelum: m.status, sesudah: 'DOKUMEN_SAH' });
    return { data: { ok: true } };
  });
}
async function survei({ u, body, par, catat }) {
  const a = body.layak === true ? null : alasan(body.alasan, 'yang harus diperbaiki'), kapasitas = a ? null : bulat(body.kapasitas, 1, MAKS_EKOR, 'Isi jumlah ekor yang layak dipasok.');
  return db.transaksi(async (c) => {
    const m = await kunci(c, par, ['DOKUMEN_SAH']);
    if (a) return kembalikan(c, u, m, a, catat);
    const siap = (await ternakDari(c, m.id)).reduce((x, t) => x + t.siap, 0);
    if (kapasitas > siap) tolak(422, `Peternak menyatakan ${siap} ekor siap potong, jadi kapasitasnya tidak bisa lebih dari itu.`);
    await c.query("UPDATE mitra SET status = 'LAYAK', disurvei_oleh = $2, disurvei_pada = now(), kapasitas_disetujui = $3 WHERE id = $1", [m.id, u.id, kapasitas]);
    await catat(c, { aksi: 'MITRA_LAYAK', objek: par, sebelum: m.status, sesudah: 'LAYAK', data: { kapasitas } });
    return { data: { ok: true } };
  });
}
async function tetapkan({ u, body, par, catat }) {
  const putusan = ['SETUJU', 'KEMBALIKAN', 'TOLAK'].includes(body.putusan) ? body.putusan : tolak(422, 'Pilih putusannya.'), a = putusan === 'SETUJU' ? null : alasan(body.alasan, 'alasannya');
  return db.transaksi(async (c) => {
    const m = await kunci(c, par, ['LAYAK']);
    if (putusan === 'KEMBALIKAN') return kembalikan(c, u, m, a, catat);
    const st = putusan === 'SETUJU' ? 'AKTIF' : 'DITOLAK';
    await c.query('UPDATE mitra SET status = $2, ditetapkan_oleh = $3, ditetapkan_pada = now(), catatan = $4 WHERE id = $1', [m.id, st, u.id, a]);
    await catat(c, { aksi: st === 'AKTIF' ? 'MITRA_DITETAPKAN' : 'MITRA_DITOLAK', objek: par, sebelum: m.status, sesudah: st, alasan: a });
    return { data: { ok: true } };
  });
}
// Peternak yang dibekukan tidak menerima pesanan baru, dan pesanan yang belum ada hewannya kembali ke antrean.
async function bekukan({ u, body, par, catat }) {
  const buka = body.aktif === true, a = buka ? null : alasan(body.alasan, 'alasan pembekuan');
  return db.transaksi(async (c) => {
    // Baris musim dikunci lebih dulu, sama seperti penyusunan penugasan dan alokasi, supaya tidak berpacu.
    await c.query('SELECT 1 FROM musim WHERE aktif FOR UPDATE');
    const m = await kunci(c, par, [buka ? 'DIBEKUKAN' : 'AKTIF']), st = buka ? 'AKTIF' : 'DIBEKUKAN';
    await c.query('UPDATE mitra SET status = $2, catatan = $3 WHERE id = $1', [m.id, st, a]);
    const lepas = buka ? 0 : (await c.query(`UPDATE penugasan_dam a SET aktif = false FROM penugasan g WHERE g.id = a.penugasan_id AND g.mitra_id = $1 AND a.aktif
      AND NOT EXISTS (SELECT 1 FROM hewan h WHERE h.dam_id = a.dam_id AND h.status <> 'DITOLAK_RPH')`, [m.id])).rowCount;
    await catat(c, { aksi: buka ? 'MITRA_DIAKTIFKAN' : 'MITRA_DIBEKUKAN', objek: par, sebelum: m.status, sesudah: st, alasan: a, data: buka ? {} : { pesanan_dilepas: lepas } });
    return { data: { ok: true, dilepas: lepas } };
  });
}
module.exports = { simpan, unggah, kirim, status, untukPeternak, milikHp, PILIHAN, TERPAKAI, provinsiDari, lihat, ekspor, pilihan, rincian, periksa, survei, tetapkan, bekukan };
