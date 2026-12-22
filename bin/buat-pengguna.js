#!/usr/bin/env node
// Buat akun petugas, atau atur ulang kata sandinya jika sudah ada. Dipakai untuk akun pertama setiap lembaga;
// akun berikutnya diusulkan admin lembaga dan disetujui pimpinannya di aplikasi.
//   node bin/buat-pengguna.js NAMA_PENGGUNA PERAN:KODE_LEMBAGA "Nama Lengkap"
//   contoh: node bin/buat-pengguna.js rina admin_lembaga:BAZNAS "Rina"
'use strict';
require('../lib/env').loadEnv();
const db = require('../lib/db');
const audit = require('../lib/audit');
const { hashSandi, sandiAcak } = require('../lib/kripto');
const { PERAN, cocok } = require('../lib/peran');

async function main() {
  const [username, jenis = '', nama] = process.argv.slice(2);
  const [peran, kode] = jenis.split(':');
  if (!/^[a-z0-9._-]{3,40}$/.test(username || '') || username.startsWith('demo.')) throw new Error('Pakai: npm run buat-pengguna -- nama.pengguna PERAN:KODE_LEMBAGA "Nama Lengkap" (huruf kecil, angka, titik, strip; 3-40 karakter; tidak berawalan demo.)');
  if (!db.dikonfigurasi()) throw new Error('DATABASE_URL belum diisi di .env');
  await db.migrasi();
  const { rows: lembaga } = await db.query('SELECT id, jenis, kode, laz_id FROM lembaga WHERE aktif ORDER BY id');
  const l = lembaga.find((x) => x.kode === kode);
  if (!l) throw new Error(`Sebutkan lembaganya, misalnya admin_lembaga:BAZNAS. Kode yang ada: ${lembaga.map((x) => x.kode).join(', ')}`);
  if (!cocok(peran, l.jenis)) throw new Error(`Peran untuk ${kode}: ${Object.keys(PERAN).filter((p) => cocok(p, l.jenis)).join(', ')}`);
  const sandi = sandiAcak(), hash = await hashSandi(sandi);
  await db.transaksi(async (c) => {
    const { rows: [ada] } = await c.query('SELECT id, peran, lembaga_id, demo, status FROM pengguna WHERE username = $1 FOR UPDATE', [username]);
    if (ada && (ada.peran !== peran || ada.lembaga_id !== l.id || ada.demo)) throw new Error(`${username} sudah dipakai dengan peran atau lembaga lain.`);
    if (ada && ada.status !== 'AKTIF') throw new Error(`${username} berstatus ${ada.status}. Pakai nama pengguna lain.`);
    let id = ada?.id;
    if (ada) {
      await c.query('UPDATE pengguna SET sandi = $2 WHERE id = $1', [id, hash]);
      await c.query('DELETE FROM sesi WHERE pengguna_id = $1', [id]);
    } else ({ rows: [{ id }] } = await c.query('INSERT INTO pengguna (username, nama, peran, lembaga_id, sandi) VALUES ($1,$2,$3,$4,$5) RETURNING id', [username, nama || username, peran, l.id, hash]));
    await audit.catat(c, { aksi: ada ? 'SANDI_DIATUR_ULANG' : 'PENGGUNA_DIBUAT', aktor: 'server', laz: l.laz_id, objek: 'akun:' + id, data: { username, peran } });
  });
  console.log(`Akun ${PERAN[peran].nama} siap.\n  Nama pengguna: ${username}\n  Kata sandi   : ${sandi}\nKata sandi hanya ditampilkan sekali. Masuk di /app#masuk.`);
}
main().catch((e) => { console.error('GAGAL:', e.message); process.exitCode = 1; }).finally(() => db.tutup());
