// Penyimpanan foto bukti dan dokumen pendukung di disk server, di folder BUKTI_DIR (bawaan: data/bukti di folder aplikasi).
// Nama berkas adalah sidik SHA-256 isinya, jadi perubahan pada berkas selalu ketahuan saat dibuka.
'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { tolak } = require('./bantu');

const MAKS_FOTO = 1024 * 1024; // dalam base64 tetap di bawah batas 2 MB di Nginx
const SISA_DISK = 1024 ** 3; // database memakai disk yang sama, jadi foto tidak boleh menghabiskannya
const JPEG = 'image/jpeg', PDF = 'application/pdf';
const folder = () => path.resolve(__dirname, '..', process.env.BUKTI_DIR || 'data/bukti');
const lokasi = (sha, tipe = JPEG) => path.join(folder(), sha.slice(0, 2), sha + (tipe === PDF ? '.pdf' : '.jpg'));
const sidik = (isi) => crypto.createHash('sha256').update(isi).digest('hex');

function bacaFoto(b64) {
  if (typeof b64 !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) tolak(422, 'Foto tidak terbaca. Ambil ulang fotonya.');
  const isi = Buffer.from(b64, 'base64');
  if (isi.length > MAKS_FOTO) tolak(413, 'Foto terlalu besar. Batasnya 1 MB.');
  if (isi.length < 1000 || isi.readUIntBE(0, 3) !== 0xffd8ff) tolak(422, 'Foto harus berformat JPEG.');
  return { isi, sha: sidik(isi), ukuran: isi.length, tipe: JPEG };
}
// Dokumen boleh berupa foto atau PDF. Jenisnya dibaca dari isinya, bukan dari nama berkas.
function bacaDokumen(b64) {
  if (typeof b64 !== 'string' || !b64.startsWith('JVBERi0')) return bacaFoto(b64); // base64 dari "%PDF-"
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) tolak(422, 'Dokumen tidak terbaca. Pilih ulang berkasnya.');
  const isi = Buffer.from(b64, 'base64');
  if (isi.length > MAKS_FOTO) tolak(413, 'Dokumen terlalu besar. Batasnya 1 MB.');
  return { isi, sha: sidik(isi), ukuran: isi.length, tipe: PDF };
}
// Mengembalikan fungsi pembatal, dipakai jika transaksi databasenya gagal.
async function simpan({ isi, sha, tipe }) {
  const tujuan = lokasi(sha, tipe), sementara = `${tujuan}.${crypto.randomUUID()}`;
  await fs.mkdir(path.dirname(tujuan), { recursive: true, mode: 0o750 });
  const { bavail, bsize } = await fs.statfs(folder());
  if (bavail * bsize < SISA_DISK) { console.error('Disk bukti hampir penuh:', folder()); tolak(507, 'Penyimpanan bukti hampir penuh. Hubungi pengelola server.'); }
  await fs.writeFile(sementara, isi, { mode: 0o440, flush: true });
  try { await fs.link(sementara, tujuan); } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    return async () => {}; // sudah ada dari kiriman lain, jadi bukan milik kita untuk dihapus
  } finally { await fs.unlink(sementara); }
  return () => fs.unlink(tujuan).catch((e) => console.error('Foto batal tidak terhapus:', e.message));
}
async function baca(sha, tipe) {
  const isi = await fs.readFile(lokasi(sha, tipe)).catch((e) => { console.error('Foto bukti tidak terbaca:', e.message); return tolak(404, 'Berkas foto tidak ditemukan di server.'); });
  if (sidik(isi) !== sha) tolak(409, 'Berkas foto ini berubah sejak dikirim, jadi tidak bisa dipakai sebagai bukti.');
  return isi;
}
module.exports = { PDF, bacaFoto, bacaDokumen, simpan, baca };
