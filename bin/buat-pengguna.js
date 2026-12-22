#!/usr/bin/env node
// Buat akun, atau atur ulang kata sandinya jika sudah ada. Tidak diperlukan di mode demo.
//   node bin/buat-pengguna.js NAMA_PENGGUNA admin|pengawas|amil:KODE_LAZ "Nama Lengkap"
//   contoh: node bin/buat-pengguna.js rina amil:BAZNAS "Rina"
'use strict';
require('../lib/env').loadEnv();
const db = require('../lib/db');
const audit = require('../lib/audit');
const { hashSandi, sandiAcak } = require('../lib/kripto');

async function main() {
  const [username, jenis = '', nama] = process.argv.slice(2);
  const [peran, kode] = jenis.split(':');
  if (!/^[a-z0-9._-]{3,40}$/.test(username || '')) throw new Error('Pakai: npm run buat-pengguna -- nama.pengguna admin|pengawas|amil:KODE_LAZ "Nama Lengkap" (huruf kecil, angka, titik, strip; 3-40 karakter)');
  if (!['admin', 'pengawas', 'amil'].includes(peran) || (peran === 'amil') !== Boolean(kode)) throw new Error('Peran harus admin, pengawas, atau amil:KODE_LAZ, misalnya amil:BAZNAS.');
  if (!db.dikonfigurasi()) throw new Error('DATABASE_URL belum diisi di .env');
  await db.migrasi();
  const sandi = sandiAcak(), hash = await hashSandi(sandi);
  await db.transaksi(async (c) => {
    const { rows: [l] } = kode ? await c.query('SELECT id FROM laz WHERE kode = $1', [kode]) : { rows: [{ id: null }] };
    if (!l) throw new Error(`Kode LAZ ${kode} tidak dikenal.`);
    const { rows: [ada] } = await c.query('SELECT id, peran, laz_id FROM pengguna WHERE username = $1 FOR UPDATE', [username]);
    if (ada && (ada.peran !== peran || ada.laz_id !== l.id)) throw new Error(`${username} sudah dipakai dengan peran atau lembaga lain.`);
    if (ada) {
      await c.query('UPDATE pengguna SET sandi = $2, aktif = true WHERE id = $1', [ada.id, hash]);
      await c.query('DELETE FROM sesi WHERE pengguna_id = $1', [ada.id]);
    } else await c.query("INSERT INTO pengguna (username, nama, peran, laz_id, sandi) VALUES ($1,$2,$3,$4,$5)", [username, nama || username, peran, l.id, hash]);
    await audit.catat(c, { aksi: ada ? 'SANDI_DIATUR_ULANG' : 'PENGGUNA_DIBUAT', aktor: 'server', laz: l.id, data: { username, peran } });
  });
  console.log(`Akun ${peran} siap.\n  Nama pengguna: ${username}\n  Kata sandi   : ${sandi}\nKata sandi hanya ditampilkan sekali. Masuk di /app.`);
}
main().catch((e) => { console.error('GAGAL:', e.message); process.exitCode = 1; }).finally(() => db.tutup());
