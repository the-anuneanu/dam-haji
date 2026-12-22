#!/usr/bin/env node
// Buat akun admin, atau atur ulang kata sandinya jika sudah ada.
//   node bin/buat-admin.js NAMA_PENGGUNA "Nama Lengkap"
'use strict';
require('../lib/env').loadEnv();
const db = require('../lib/db');
const audit = require('../lib/audit');
const { hashSandi, sandiAcak } = require('../lib/kripto');

async function main() {
  const [username, nama] = process.argv.slice(2);
  if (!/^[a-z0-9._-]{3,40}$/.test(username || '')) throw new Error('Pakai: npm run buat-admin -- nama.pengguna "Nama Lengkap" (huruf kecil, angka, titik, strip; 3-40 karakter)');
  if (!db.dikonfigurasi()) throw new Error('DATABASE_URL belum diisi di .env');
  await db.migrasi();
  const sandi = sandiAcak(), hash = await hashSandi(sandi);
  await db.transaksi(async (c) => {
    const { rows: [ada] } = await c.query('SELECT id, peran FROM pengguna WHERE username = $1 FOR UPDATE', [username]);
    if (ada && ada.peran !== 'admin') throw new Error(`${username} sudah dipakai oleh akun ${ada.peran}.`);
    if (ada) {
      await c.query('UPDATE pengguna SET sandi = $2, aktif = true WHERE id = $1', [ada.id, hash]);
      await c.query('DELETE FROM sesi WHERE pengguna_id = $1', [ada.id]);
    } else await c.query("INSERT INTO pengguna (username, nama, peran, sandi) VALUES ($1,$2,'admin',$3)", [username, nama || username, hash]);
    await audit.catat(c, { aksi: ada ? 'SANDI_DIATUR_ULANG' : 'PENGGUNA_DIBUAT', aktor: 'server', data: { username, peran: 'admin' } });
  });
  console.log(`Akun admin siap.\n  Nama pengguna: ${username}\n  Kata sandi   : ${sandi}\nKata sandi hanya ditampilkan sekali. Masuk di /app, lalu ganti lewat menu Akun.`);
}
main().catch((e) => { console.error('GAGAL:', e.message); process.exitCode = 1; }).finally(() => db.tutup());
