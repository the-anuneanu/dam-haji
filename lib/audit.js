// Jejak audit berantai: setiap catatan menyimpan hash catatan sebelumnya.
// Jangan menulis data pribadi (nama, NIK, rekening, HP) ke sini, karena catatannya tidak bisa dihapus.
'use strict';
const crypto = require('node:crypto');
const db = require('./db');

const AWAL = '0'.repeat(64);
const hitung = (sebelum, isi) => crypto.createHash('sha256').update(sebelum + '\n' + isi).digest('hex');

// Dipanggil di dalam transaksi yang sama dengan perubahan datanya.
async function catat(c, { aksi, aktor, laz = null, dam = null, data = {} }) {
  await c.query('SELECT pg_advisory_xact_lock(481449)');
  const { rows: [akhir] } = await c.query('SELECT no, hash FROM audit ORDER BY no DESC LIMIT 1');
  const no = (akhir ? akhir.no : 0) + 1;
  const sebelum = akhir ? akhir.hash : AWAL;
  const isi = JSON.stringify({ no, waktu: new Date().toISOString(), aktor, aksi, laz, dam, data });
  const hash = hitung(sebelum, isi);
  await c.query('INSERT INTO audit (no, isi, hash_sebelum, hash, laz_id, dam_nomor) VALUES ($1,$2,$3,$4,$5,$6)', [no, isi, sebelum, hash, laz, dam]);
  return { no, hash };
}

async function verifikasi() {
  let no = 0, hash = AWAL;
  for (;;) {
    const { rows } = await db.query('SELECT * FROM audit WHERE no > $1 ORDER BY no LIMIT 2000', [no]);
    if (!rows.length) return { utuh: true, jumlah: no, hash_akhir: hash };
    for (const r of rows) {
      let isi = {};
      try { isi = JSON.parse(r.isi); } catch { /* ditandai rusak di bawah */ }
      const cocok = r.no === no + 1 && r.hash_sebelum === hash && r.hash === hitung(hash, r.isi)
        && isi.no === r.no && isi.laz === r.laz_id && isi.dam === r.dam_nomor;
      if (!cocok) return { utuh: false, jumlah: no, rusak_di: no + 1 };
      no = r.no; hash = r.hash;
    }
  }
}
module.exports = { catat, verifikasi };
