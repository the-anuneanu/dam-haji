// Galat yang aman ditampilkan ke pengguna, dan validasi isian yang dipakai bersama.
'use strict';

// catat: penolakan hak akses yang harus masuk jejak audit walau jawabannya "tidak ditemukan".
class Galat extends Error { constructor(status, pesan, catat = status === 403) { super(pesan); this.status = status; this.catat = catat; } }
const tolak = (status, pesan, catat) => { throw new Galat(status, pesan, catat); };

const teks = (v) => (typeof v === 'string' ? v.trim() : '');
const angka = (v) => teks(v).replace(/[\s.-]/g, '');
const wajib = (v, pola, pesan) => (pola.test(v) ? v : tolak(422, pesan));
function alasan(v, untuk) {
  const a = teks(v).slice(0, 300);
  return a.length < 5 ? tolak(422, `Tulis ${untuk}, minimal 5 huruf.`) : a;
}
module.exports = { Galat, tolak, teks, angka, wajib, alasan };
