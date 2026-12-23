#!/usr/bin/env node
// Siapkan akun demo, satu untuk setiap peran lembaga, dengan satu kata sandi acak yang sama.
//   npm run akun-demo            (aman diulang: kata sandinya diganti dan sesi lama berakhir)
// Akun demo hanya bisa dipakai di MODE_DEMO dan selalu melihat data jemaah dalam bentuk tersamar.
'use strict';
require('../lib/env').loadEnv();
const db = require('../lib/db');
const audit = require('../lib/audit');
const { hashSandi, sandiAcak } = require('../lib/kripto');
const { PERAN } = require('../lib/peran');

// Jemaah dan amil tidak ada di sini, karena di dev keduanya masuk tanpa akun.
const AKUN = [
  ['demo.petugas-bank', 'petugas_bank', 'BANKSIM'], ['demo.otorisasi-bank', 'pejabat_otorisasi_bank', 'BANKSIM'], ['demo.rekonsiliasi', 'petugas_rekonsiliasi', 'BANKSIM'],
  ['demo.keuangan-laz', 'keuangan_laz', 'BAZNAS'], ['demo.pimpinan-laz', 'pimpinan_laz', 'BAZNAS'], ['demo.admin-laz', 'admin_lembaga', 'BAZNAS'], ['demo.pelaksana-laz', 'pelaksana_program', 'BAZNAS'],
  ['demo.pengawas', 'pengawas_kementerian', 'KEMENHAJ'], ['demo.penetapan', 'pejabat_penetapan', 'KEMENHAJ'],
  ['demo.koordinator', 'koordinator_wilayah', 'OPERATORSIM'], ['demo.perencana', 'perencana_operator', 'OPERATORSIM'], ['demo.operator', 'pimpinan_operator', 'OPERATORSIM'],
  ['demo.dokter-hewan', 'dokter_hewan', 'DOKTERSIM'], ['demo.rph', 'petugas_rph', 'RPHSIM'], ['demo.juleha', 'juleha', 'RPHSIM'], ['demo.pengawas-mutu', 'pengawas_mutu_rph', 'RPHSIM'],
  ['demo.gudang', 'petugas_gudang', 'LOGISTIKSIM'], ['demo.logistik', 'petugas_pengiriman', 'LOGISTIKSIM'],
  ['demo.pimpinan-rph', 'pimpinan_rph', 'RPHSIM'], ['demo.admin-rph', 'admin_lembaga', 'RPHSIM'], ['demo.pimpinan-logistik', 'pimpinan_logistik', 'LOGISTIKSIM'], ['demo.admin-logistik', 'admin_lembaga', 'LOGISTIKSIM'],
  ['demo.pimpinan-dokter', 'pimpinan_dokter_hewan', 'DOKTERSIM'], ['demo.admin-dokter', 'admin_lembaga', 'DOKTERSIM'],
  ['demo.auditor', 'auditor', 'AUDITORSIM'], ['demo.platform', 'admin_platform', 'SIDAM'],
];
async function main() {
  if (process.env.APP_ENV === 'production' || process.env.MODE_DEMO !== '1') throw new Error('Akun demo hanya untuk lingkungan dev dengan MODE_DEMO=1.');
  if (!db.dikonfigurasi()) throw new Error('DATABASE_URL belum diisi di .env');
  await db.migrasi();
  const sandi = sandiAcak(), hash = await hashSandi(sandi);
  await db.transaksi(async (c) => {
    for (const [username, peran, kode] of AKUN) {
      const { rows: [p] } = await c.query(`INSERT INTO pengguna (username, nama, peran, lembaga_id, sandi, demo) SELECT $1, $2, $3, id, $4, true FROM lembaga WHERE kode = $5
        ON CONFLICT (username) DO UPDATE SET sandi = excluded.sandi WHERE pengguna.demo RETURNING id`, [username, PERAN[peran].nama + ' (demo)', peran, hash, kode]);
      if (!p) throw new Error(`${username} sudah dipakai akun yang bukan demo.`);
      await c.query('DELETE FROM sesi WHERE pengguna_id = $1', [p.id]);
    }
    await audit.catat(c, { aksi: 'AKUN_DEMO_DISIAPKAN', aktor: 'server', data: { jumlah: AKUN.length } });
  });
  console.log(`${AKUN.length} akun demo siap. Kata sandi untuk semuanya: ${sandi}\n`);
  for (const [username, peran, kode] of AKUN) console.log(`  ${username.padEnd(22)} ${PERAN[peran].nama} (${kode})`);
  console.log('\nKata sandi hanya ditampilkan sekali. Buka alamat utama situs, pilih perannya, lalu isi kata sandi ini. Setelah masuk, peran bisa diganti tanpa sandi.');
}
main().catch((e) => { console.error('GAGAL:', e.message); process.exitCode = 1; }).finally(() => db.tutup());
