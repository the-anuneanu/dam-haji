// Server SiDAM Haji di VPS (PM2): aplikasi di /, berkas pendukungnya di /app/*, API-nya di /api/app, prototipe lama di /prototipe.
// Tanpa DATABASE_URL di .env (produksi saat ini), / tetap menampilkan prototipe.
// Hanya file yang ada di daftar FILES yang dilayani; .git, tests, dan berkas lain tidak bisa diakses.
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

require('./lib/env').loadEnv();
const db = require('./lib/db');
const api = require('./lib/api');

const APP_ENV = process.env.APP_ENV || 'development';
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const pkg = require('./package.json');

const FILES = {
  '/': [db.dikonfigurasi() ? 'app/index.html' : 'index.html', 'text/html; charset=utf-8', 'no-cache'],
  '/prototipe': ['index.html', 'text/html; charset=utf-8', 'no-cache'],
  '/api/openapi.yaml': ['api/openapi.yaml', 'application/yaml; charset=utf-8', 'public, max-age=300'],
  ...Object.fromEntries(['komponen', 'rangka', 'grafik'].map((f) => [`/app/${f}.js`, [`app/${f}.js`, 'text/javascript; charset=utf-8', 'no-cache']])),
  '/app/app.js': ['app/app.js', 'text/javascript; charset=utf-8', 'no-cache'],
  '/app/contoh.js': ['app/contoh.js', 'text/javascript; charset=utf-8', 'no-cache'],
  '/app/dasbor.js': ['app/dasbor.js', 'text/javascript; charset=utf-8', 'no-cache'],
  ...Object.fromEntries(['tugas', 'jemaah', 'mitra', 'antrean', 'lapangan', 'unggah'].map((f) => [`/app/${f}.js`, [`app/${f}.js`, 'text/javascript; charset=utf-8', 'no-cache']])),
  '/app/hewan.js': ['app/hewan.js', 'text/javascript; charset=utf-8', 'no-cache'],
  '/app/distribusi.js': ['app/distribusi.js', 'text/javascript; charset=utf-8', 'no-cache'],
  '/app/verifikasi.js': ['app/verifikasi.js', 'text/javascript; charset=utf-8', 'no-cache'],
  '/app/logo-baznas.png': ['app/logo-baznas.png', 'image/png', 'public, max-age=604800'],
  ...Object.fromEntries(['token', 'komponen'].map((f) => [`/app/${f}.css`, [`app/${f}.css`, 'text/css; charset=utf-8', 'no-cache']])),
  '/app/app.css': ['app/app.css', 'text/css; charset=utf-8', 'no-cache'],
  '/app/manifest.webmanifest': ['app/manifest.webmanifest', 'application/manifest+json; charset=utf-8', 'no-cache'],
  // Halaman aplikasi beralamat /, di luar jangkauan bawaan sw.js (/app/), jadi perlu izin eksplisit.
  '/app/sw.js': ['app/sw.js', 'text/javascript; charset=utf-8', 'no-cache', { 'Service-Worker-Allowed': '/' }],
  '/app/luring': ['app/luring.html', 'text/html; charset=utf-8', 'no-cache'],
  ...Object.fromEntries(['ikon-192', 'ikon-512', 'ikon-maskable-192', 'ikon-maskable-512', 'ikon-apple-180'].map((i) => [`/app/${i}.png`, [`app/${i}.png`, 'image/png', 'public, max-age=86400']])),
  '/app/inter.woff2': ['app/inter.woff2', 'font/woff2', 'public, max-age=604800'],
};
// Katalog komponen untuk tim yang membangun halaman. Tidak ada di produksi.
if (APP_ENV !== 'production') Object.assign(FILES, { '/app/komponen': ['app/komponen.html', 'text/html; charset=utf-8', 'no-cache'], '/app/katalog.js': ['app/katalog.js', 'text/javascript; charset=utf-8', 'no-cache'] });
// Alamat lama. Peramban membawa serta bagian #..., jadi tautan dan QR label paket lama (/app#paket=NOMOR) tetap sampai ke halamannya.
const PINDAH = new Set(['/app', '/app/', '/index.html']);
// Aplikasi memuat data pribadi: hanya sumber dari server sendiri yang boleh jalan.
const APP_HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'X-Robots-Tag': 'noindex, nofollow',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), geolocation=(self), microphone=()',
};

const cache = new Map();
let COMMIT = process.env.GIT_COMMIT || null;
try { if (!COMMIT) COMMIT = require('node:child_process').execSync('git rev-parse --short HEAD', { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* bukan checkout git */ }
// Pita penanda di lingkungan selain produksi, supaya dev tidak tertukar dengan produksi.
const BANNER = APP_ENV === 'production' ? '' :
  `<div style="position:fixed;z-index:99999;left:0;right:0;bottom:0;padding:4px 10px;background:#E0795F;color:#fff;font:600 12px/1.4 system-ui,sans-serif;text-align:center;pointer-events:none">LINGKUNGAN ${APP_ENV.toUpperCase()} · data uji, bukan produksi${process.env.MODE_DEMO === '1' ? ' · <a href="/" style="pointer-events:auto;color:#fff">Buka aplikasi SiDAM</a>' : ''}</div>`;

// Berubah setiap kali salah satu berkas aplikasi berubah, supaya service worker menyimpan salinan yang baru.
function sidikAplikasi() {
  const h = require('node:crypto').createHash('sha256');
  for (const [alamat, [file]] of Object.entries(FILES)) if (file.startsWith('app/')) h.update(alamat).update(fs.readFileSync(path.join(ROOT, file)));
  return h.digest('hex').slice(0, 12);
}

function load(file) {
  if (process.env.NODE_ENV === 'production' && cache.has(file)) return cache.get(file);
  let body = fs.readFileSync(path.join(ROOT, file));
  if (file === 'app/sw.js') body = Buffer.from(body.toString('utf8').replace('${AWALAN}-{{VERSI}}', '${AWALAN}-' + sidikAplikasi()));
  else if (file.startsWith('app/') && file.endsWith('.html')) body = Buffer.from(body.toString('utf8').replace('{{LINGKUNGAN}}', APP_ENV === 'production' ? '' : `Lingkungan ${APP_ENV}`));
  else if (BANNER && file.endsWith('.html')) body = Buffer.from(body.toString('utf8').replace('</body>', BANNER + '</body>'));
  cache.set(file, body);
  return body;
}

function send(res, status, type, body, extra = {}) {
  res.writeHead(status, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(body), ...SECURITY_HEADERS, ...extra });
  res.end(res.req.method === 'HEAD' ? undefined : body);
}

const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch { return send(res, 400, 'text/plain; charset=utf-8', 'Alamat tidak sah'); }
  if (url.pathname.startsWith('/api/app/')) {
    const { status, data, cookie, berkas, tipe } = await api.tangani(req, url);
    if (berkas) return send(res, status, tipe, berkas, { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex', ...(tipe !== 'image/jpeg' && { 'Content-Disposition': 'attachment; filename="dokumen.pdf"' }) });
    return send(res, status, 'application/json; charset=utf-8', JSON.stringify(data), { 'Cache-Control': 'no-store', ...(cookie && { 'Set-Cookie': cookie }) });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return send(res, 405, 'text/plain; charset=utf-8', 'Metode tidak diizinkan', { Allow: 'GET, HEAD' });
  }
  if (PINDAH.has(url.pathname)) { res.writeHead(302, { Location: '/' + url.search, 'Cache-Control': 'no-cache' }); return res.end(); }
  if (url.pathname === '/healthz') {
    return send(res, 200, 'application/json', JSON.stringify({ status: 'ok', app: pkg.name, env: APP_ENV, version: pkg.version, commit: COMMIT, uptime_s: Math.round(process.uptime()) }), { 'Cache-Control': 'no-store' });
  }
  // Halaman verifikasi sertifikat dari QR. Isinya diambil halaman itu sendiri lewat API.
  const verifikasi = /^\/v\/[A-Za-z0-9_-]{22}$/.test(url.pathname);
  const entry = verifikasi ? ['app/verifikasi.html', 'text/html; charset=utf-8', 'no-cache'] : FILES[url.pathname];
  if (!entry) return send(res, 404, 'text/plain; charset=utf-8', 'Tidak ditemukan');
  try {
    const [file, type, cacheControl, tambahan] = entry;
    send(res, 200, type, load(file), { 'Cache-Control': cacheControl, ...(file.startsWith('app/') && APP_HEADERS), ...tambahan });
  } catch (err) {
    console.error(err);
    send(res, 500, 'text/plain; charset=utf-8', 'Kesalahan server');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`SiDAM Haji prototipe [${APP_ENV}] berjalan di http://${HOST}:${PORT}`);
  if (process.send) process.send('ready'); // untuk PM2 wait_ready
  if (db.dikonfigurasi()) api.siapkan().then(() => console.log('Database siap.'), (e) => console.error('Database belum siap:', e.message));
});

function shutdown(sig) {
  console.log(`${sig} diterima, menutup server...`);
  server.close(() => db.tutup().finally(() => process.exit(0)));
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
