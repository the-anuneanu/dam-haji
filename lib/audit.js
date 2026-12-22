// Jejak audit berantai: setiap catatan menyimpan hash catatan sebelumnya.
// Jangan menulis data pribadi (nama, NIK, rekening, HP) ke sini, karena catatannya tidak bisa dihapus.
// Alasan yang diketik bebas disimpan di tabelnya sendiri; yang masuk ke sini hanya sidiknya.
'use strict';
const crypto = require('node:crypto');
const db = require('./db');
const { indeks } = require('./kripto');

const AWAL = '0'.repeat(64);
const hitung = (sebelum, isi) => crypto.createHash('sha256').update(sebelum + '\n' + isi).digest('hex');

// Dipanggil di dalam transaksi yang sama dengan perubahan datanya. Banyak catatan sekaligus tetap berantai satu per satu.
async function catatBanyak(c, daftar) {
  if (!daftar.length) return null;
  await c.query('SELECT pg_advisory_xact_lock(481449)');
  const { rows: [akhir] } = await c.query('SELECT no, hash FROM audit ORDER BY no DESC LIMIT 1');
  let no = akhir ? akhir.no : 0, hash = akhir ? akhir.hash : AWAL;
  const waktu = new Date().toISOString(), baris = [];
  for (const { aksi, hasil = 'BERHASIL', aktor, peran = null, lembaga = null, laz = null, dam = null, objek = dam, sebelum, sesudah, alasan, ip, perangkat, data = {} } of daftar) {
    const isi = JSON.stringify({ no: ++no, waktu, aktor, peran, lembaga, aksi, hasil, laz, dam, objek, sebelum, sesudah, alasan_sidik: alasan && indeks('alasan:' + alasan), ip, perangkat, data });
    const lama = hash;
    hash = hitung(lama, isi);
    baris.push([no, isi, lama, hash, laz, dam, lembaga]);
  }
  await c.query(`INSERT INTO audit (no, isi, hash_sebelum, hash, laz_id, dam_nomor, lembaga_id)
    SELECT * FROM unnest($1::bigint[], $2::text[], $3::text[], $4::text[], $5::smallint[], $6::text[], $7::smallint[])`, baris[0].map((_, i) => baris.map((b) => b[i])));
  return no; // nomor catatan terakhir
}
const catat = (c, x) => catatBanyak(c, [x]);

async function verifikasi() {
  let no = 0, hash = AWAL;
  for (;;) {
    const { rows } = await db.query('SELECT * FROM audit WHERE no > $1 ORDER BY no LIMIT 2000', [no]);
    if (!rows.length) return { utuh: true, jumlah: no, hash_akhir: hash };
    for (const r of rows) {
      let isi = {};
      try { isi = JSON.parse(r.isi); } catch { /* ditandai rusak di bawah */ }
      const cocok = r.no === no + 1 && r.hash_sebelum === hash && r.hash === hitung(hash, r.isi)
        && isi.no === r.no && isi.laz === r.laz_id && isi.dam === r.dam_nomor
        && (isi.lembaga ?? null) === r.lembaga_id; // catatan sebelum ada peran tidak memuat lembaga
      if (!cocok) return { utuh: false, jumlah: no, rusak_di: no + 1 };
      no = r.no; hash = r.hash;
    }
  }
}
module.exports = { catat, catatBanyak, verifikasi, hitung };
