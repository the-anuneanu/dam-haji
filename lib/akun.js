// Akun petugas: admin lembaga mengusulkan dan mencabut, pimpinan lembaganya memutuskan.
// Pelaku demo hanya melihat dan mengelola akun demo, sehingga sandi demo tidak menyentuh akun sungguhan.
'use strict';
const db = require('./db');
const K = require('./kripto');
const { tolak, teks, wajib, alasan } = require('./bantu');
const { PERAN, HAK, TAHAP, cocok, punya } = require('./peran');

const MAKS_USULAN = 30;
// Admin platform dan auditor melihat semua lembaga; yang lain hanya lembaganya.
const lembagaku = (u) => (['PLATFORM', 'AUDITOR'].includes(u.jenis) ? null : u.lembaga_id);

async function daftar({ u }) {
  const { rows } = await db.query(`SELECT p.id, p.username, p.nama, p.peran, p.status, p.dibuat_pada, p.berlaku_sampai, l.nama AS lembaga, q.nama AS pengusul
    FROM pengguna p JOIN lembaga l ON l.id = p.lembaga_id LEFT JOIN pengguna q ON q.id = p.diusulkan_oleh
    WHERE ($1::int IS NULL OR p.lembaga_id = $1) AND (p.demo OR NOT $2) ORDER BY (p.status = 'DIUSULKAN') DESC, l.id, p.id LIMIT 500`, [lembagaku(u), u.demo]);
  const pilihan = punya(u, 'akun.usul') ? Object.keys(PERAN).filter((k) => cocok(k, u.jenis)).map((k) => ({ kode: k, nama: PERAN[k].nama })) : [];
  return { data: { baris: rows.map((r) => ({ ...r, peran: PERAN[r.peran]?.nama ?? r.peran, bawaan: r.username.startsWith('demo.') })), pilihan } };
}

async function usulkan({ u, body, catat }) {
  const username = wajib(teks(body.username).toLowerCase(), /^[a-z0-9._-]{3,40}$/, 'Nama pengguna terdiri dari 3 sampai 40 huruf kecil, angka, titik, atau strip.');
  const nama = wajib(teks(body.nama), /^.{3,80}$/, 'Isi nama petugas, 3 sampai 80 huruf.');
  if (username.startsWith('demo.')) tolak(422, 'Awalan demo. dipakai untuk akun demo bawaan. Pilih nama pengguna lain.');
  if (!cocok(body.peran, u.jenis)) tolak(422, 'Pilih peran yang tersedia untuk lembaga ini.');
  const sandi = K.sandiAcak(), hash = await K.hashSandi(sandi);
  try {
    return await db.transaksi(async (c) => {
      const { rows: [{ n }] } = await c.query("SELECT count(*) AS n FROM pengguna WHERE lembaga_id = $1 AND status = 'DIUSULKAN'", [u.lembaga_id]);
      if (n >= MAKS_USULAN) tolak(409, 'Terlalu banyak usulan yang belum diputuskan. Tunggu keputusan pimpinan dulu.');
      const { rows: [p] } = await c.query("INSERT INTO pengguna (username, nama, peran, lembaga_id, sandi, demo, status, diusulkan_oleh) VALUES ($1,$2,$3,$4,$5,$6,'DIUSULKAN',$7) RETURNING id",
        [username, nama, body.peran, u.lembaga_id, hash, u.demo, u.id]);
      await catat(c, { aksi: 'AKUN_DIUSULKAN', laz: u.laz_id, objek: 'akun:' + p.id, sesudah: 'DIUSULKAN', data: { username, peran: body.peran } });
      return { status: 201, data: { username, sandi } };
    });
  } catch (e) {
    if (e.constraint === 'pengguna_username_key') tolak(409, 'Nama pengguna ini sudah dipakai.');
    throw e;
  }
}

async function ambil(c, u, id) {
  const { rows: [p] } = await c.query('SELECT id, username, peran, status, lembaga_id, demo, diusulkan_oleh FROM pengguna WHERE id = $1 FOR UPDATE', [id]);
  if (!p) tolak(404, 'Akun tidak ditemukan.');
  if (p.lembaga_id !== u.lembaga_id || (u.demo && !p.demo)) tolak(404, 'Akun tidak ditemukan.', true);
  return p;
}
async function putuskan({ u, body, par, catat }) {
  const setuju = body.setuju === true, a = setuju ? null : alasan(body.alasan, 'alasan penolakan');
  return db.transaksi(async (c) => {
    const p = await ambil(c, u, par);
    if (p.status !== 'DIUSULKAN') tolak(409, 'Usulan ini sudah diputuskan.');
    if (p.diusulkan_oleh === u.id) tolak(403, 'Pengusul tidak boleh memutuskan usulannya sendiri.');
    const status = setuju ? 'AKTIF' : 'DITOLAK';
    await c.query('UPDATE pengguna SET status = $2, diputus_oleh = $3, alasan = $4 WHERE id = $1', [p.id, status, u.id, a]);
    await catat(c, { aksi: setuju ? 'AKUN_DISETUJUI' : 'AKUN_DITOLAK', laz: u.laz_id, objek: 'akun:' + p.id, sebelum: p.status, sesudah: status, alasan: a, data: { username: p.username, peran: p.peran } });
    return { data: { ok: true } };
  });
}
async function cabut({ u, body, par, catat }) {
  const a = alasan(body.alasan, 'alasan pencabutan');
  return db.transaksi(async (c) => {
    const p = await ambil(c, u, par);
    if (p.id === u.id) tolak(409, 'Akun sendiri tidak bisa dicabut.');
    if (p.status !== 'AKTIF') tolak(409, 'Hanya akun aktif yang bisa dicabut.');
    if (p.username.startsWith('demo.')) tolak(409, 'Akun demo bawaan tidak bisa dicabut.');
    await c.query("UPDATE pengguna SET status = 'DICABUT', alasan = $2 WHERE id = $1", [p.id, a]);
    await c.query('DELETE FROM sesi WHERE pengguna_id = $1', [p.id]);
    await catat(c, { aksi: 'AKUN_DICABUT', laz: u.laz_id, objek: 'akun:' + p.id, sebelum: 'AKTIF', sesudah: 'DICABUT', alasan: a, data: { username: p.username, peran: p.peran } });
    return { data: { ok: true } };
  });
}
async function daftarPeran() {
  return { data: { tahap: TAHAP, peran: Object.values(PERAN).map((p) => ({ nama: p.nama, jenis: p.jenis, tahap: p.tahap, pribadi: Boolean(p.pribadi), hak: p.hak.map((h) => HAK[h]) })) } };
}
module.exports = { daftar, usulkan, putuskan, cabut, daftarPeran };
