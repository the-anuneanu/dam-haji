// Enkripsi data sensitif, kata sandi, dan token sesi.
'use strict';
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);

function kunciData() {
  const k = process.env.DATA_KEY || '';
  if (!/^[0-9a-f]{64}$/i.test(k)) throw new Error('DATA_KEY harus 64 karakter heksadesimal. Buat dengan: openssl rand -hex 32');
  return Buffer.from(k, 'hex');
}
function enkripsi(teks) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', kunciData(), iv);
  const isi = Buffer.concat([c.update(teks, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), isi]).toString('base64');
}
function dekripsi(b64) {
  const b = Buffer.from(b64, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', kunciData(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}
// Sidik berkunci untuk mendeteksi NIK ganda tanpa membuka enkripsinya.
const indeks = (teks) => crypto.createHmac('sha256', kunciData()).update('indeks:' + teks).digest('hex');
const samar = (teks, depan, belakang) => teks.slice(0, depan) + '•'.repeat(teks.length - depan - belakang) + teks.slice(-belakang);

const PARAM = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
async function hashSandi(sandi) {
  const garam = crypto.randomBytes(16);
  return garam.toString('hex') + ':' + (await scrypt(sandi, garam, 32, PARAM)).toString('hex');
}
async function cekSandi(sandi, tersimpan) {
  const [garam, hash] = tersimpan.split(':');
  return crypto.timingSafeEqual(await scrypt(sandi, Buffer.from(garam, 'hex'), 32, PARAM), Buffer.from(hash, 'hex'));
}
const sandiAcak = () => crypto.randomBytes(12).toString('base64url');
const kodeAcak = () => String(crypto.randomInt(1e4)).padStart(4, '0');
const idAcak = () => crypto.randomUUID();
const tokenBaru = () => crypto.randomBytes(32).toString('base64url');
const hashToken = (t) => crypto.createHash('sha256').update(t).digest('hex');

module.exports = { kunciData, enkripsi, dekripsi, indeks, samar, hashSandi, cekSandi, sandiAcak, kodeAcak, idAcak, tokenBaru, hashToken };
