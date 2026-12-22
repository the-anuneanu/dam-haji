#!/usr/bin/env node
// Impor daftar kuota jemaah dari PDF surat ke database.
//   node bin/impor-daftar.js /path/daftar.pdf            impor
//   node bin/impor-daftar.js /path/daftar.pdf --periksa  hanya membaca, tanpa menyimpan
//   node bin/impor-daftar.js --tiruan 2000               buat dan impor data tiruan untuk demo
// Butuh pdftotext (paket poppler-utils). Berkas .txt hasil `pdftotext -layout` juga diterima.
// Keluaran perintah ini hanya jumlah, tanpa data jemaah.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
require('../lib/env').loadEnv();
const db = require('../lib/db');
const audit = require('../lib/audit');
const { baca } = require('../lib/daftar');
const { buat } = require('../lib/tiruan');

async function main() {
  const arg = process.argv.slice(2);
  const periksa = arg.includes('--periksa'), paksa = arg.includes('--abaikan-masalah');
  const buatTiruan = arg.includes('--tiruan');
  const sisa = arg.find((a) => !a.startsWith('--'));
  let isi, teks;
  if (buatTiruan) {
    const n = Number(sisa || 2000);
    if (!Number.isInteger(n) || n < 20 || n > 50000) throw new Error('Jumlah data tiruan harus 20 sampai 50000.');
    teks = buat(n); isi = Buffer.from(teks);
  } else {
    if (!sisa) throw new Error('Sebutkan berkas PDF. Contoh: npm run impor -- /home/deploy/daftar.pdf');
    isi = fs.readFileSync(sisa);
    if (sisa.toLowerCase().endsWith('.txt')) teks = isi.toString('utf8');
    else {
      try { teks = execFileSync('pdftotext', ['-layout', path.resolve(sisa), '-'], { maxBuffer: 256 * 1024 * 1024, encoding: 'utf8' }); } catch (e) {
        throw e.code === 'ENOENT' ? new Error('pdftotext belum terpasang. Jalankan: sudo apt install -y poppler-utils') : e;
      }
    }
  }

  const { tahun_h, provinsi, tiruan, jemaah, masalah } = baca(teks);
  const lansia = jemaah.filter((j) => j.prioritas_lansia).length;
  console.log(`Kuota ${tahun_h ?? '?'} H, Provinsi ${provinsi ?? '?'}`);
  console.log(`Terbaca ${jemaah.length} jemaah: ${jemaah.length - lansia} urut porsi, ${lansia} prioritas lanjut usia, ${new Set(jemaah.map((j) => j.kab_kota)).size} kab/kota`);
  for (const m of masalah.slice(0, 20)) console.log(`  baris ${m.baris}: ${m.sebab}`);
  if (masalah.length) console.log(`${masalah.length} masalah ditemukan.`);
  if (!jemaah.length || !tahun_h) throw new Error('Format daftar tidak dikenali.');
  if (periksa) return;
  if (masalah.length && !paksa) throw new Error('Impor dibatalkan. Tambahkan --abaikan-masalah untuk tetap mengimpor baris yang terbaca.');
  if (!db.dikonfigurasi()) throw new Error('DATABASE_URL belum diisi di .env');

  if (!tiruan && process.env.MODE_DEMO === '1' && !arg.includes('--data-asli')) {
    throw new Error('Berkas ini berisi data jemaah sungguhan, dan mode demo membuka pencarian tanpa akun.\n'
      + 'Nama dan nomor porsi disamarkan sampai OTP dimasukkan, tetapi OTP simulasi tampil di layar sehingga tidak benar-benar melindungi.\n'
      + 'Kalau tetap ingin memuatnya, ulangi dengan --data-asli.');
  }

  await db.migrasi();
  const sha256 = crypto.createHash('sha256').update(isi).digest('hex');
  const hasil = await db.transaksi(async (c) => {
    const { rows: [b] } = await c.query('INSERT INTO impor (label, tahun_h, provinsi, sha256, baris, tiruan) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
      [`${tiruan ? 'Data tiruan' : 'Kuota'} ${tahun_h} H${provinsi ? ' Provinsi ' + provinsi : ''}`, tahun_h, provinsi, sha256, jemaah.length, tiruan]);
    let baru = 0;
    for (let i = 0; i < jemaah.length; i += 2000) {
      const p = jemaah.slice(i, i + 2000), kol = (k) => p.map((j) => j[k]);
      const r = await c.query(`
        INSERT INTO jemaah (porsi, nama, tgl_lahir, alamat, kab_kota, prioritas_lansia, impor_id)
        SELECT t.*, $7::bigint FROM unnest($1::text[], $2::text[], $3::date[], $4::text[], $5::text[], $6::boolean[]) t
        ON CONFLICT (porsi) DO UPDATE SET nama = excluded.nama, tgl_lahir = excluded.tgl_lahir, alamat = excluded.alamat,
          kab_kota = excluded.kab_kota, prioritas_lansia = excluded.prioritas_lansia, impor_id = excluded.impor_id
        RETURNING (xmax = 0) AS baru`,
      [kol('porsi'), kol('nama'), kol('tgl_lahir'), kol('alamat'), kol('kab_kota'), kol('prioritas_lansia'), b.id]);
      baru += r.rows.filter((x) => x.baru).length;
    }
    await audit.catat(c, { aksi: 'IMPOR_DAFTAR', aktor: 'server', data: { impor: b.id, tiruan, tahun_h, provinsi, baris: jemaah.length, baru, diperbarui: jemaah.length - baru, sha256 } });
    return { baru, diperbarui: jemaah.length - baru };
  });
  console.log(`Tersimpan: ${hasil.baru} baru, ${hasil.diperbarui} diperbarui.`);
}
main().catch((e) => { console.error('GAGAL:', e.message); process.exitCode = 1; }).finally(() => db.tutup());
