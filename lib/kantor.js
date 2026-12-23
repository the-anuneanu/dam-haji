// LAZ terdekat dari kab/kota asal jemaah.
// Jarak = garis lurus antar pusat kab/kota (perkiraan), bukan jarak tempuh ke alamat kantornya.
// LAZ yang kantornya di Jawa Timur belum terdata tidak punya entri di kantor-laz.json dan tidak diberi jarak.
'use strict';
const { pusat, laz } = require('./data/kantor-laz.json');

const rad = (d) => (d * Math.PI) / 180;
function jarakKm([a1, b1], [a2, b2]) {
  const h = Math.sin(rad(a2 - a1) / 2) ** 2 + Math.cos(rad(a1)) * Math.cos(rad(a2)) * Math.sin(rad(b2 - b1) / 2) ** 2;
  return Math.round(12742 * Math.asin(Math.sqrt(h)));
}
function terdekat(kode, kab) {
  if (!laz[kode] || !pusat[kab]) return null;
  return Object.entries(laz[kode].kantor)
    .map(([daerah, alamat]) => ({ daerah, alamat, jarak_km: jarakKm(pusat[kab], pusat[daerah]), catatan: laz[kode].catatan || null }))
    .sort((a, b) => a.jarak_km - b.jarak_km)[0];
}
// daftar: [{id, kode, nama}]; yang belum terdata selalu di bawah.
const urutkan = (daftar, kab) => daftar.map((l) => ({ ...l, kantor: terdekat(l.kode, kab) }))
  .sort((a, b) => (a.kantor?.jarak_km ?? Infinity) - (b.kantor?.jarak_km ?? Infinity) || a.id - b.id);
module.exports = { jarakKm, terdekat, urutkan, DAERAH: Object.keys(pusat) };
