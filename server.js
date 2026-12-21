// Server statis tanpa dependensi untuk menjalankan prototipe SiDAM Haji di VPS (PM2).
// Hanya file yang ada di daftar FILES yang dilayani; .git, tests, dan berkas lain tidak bisa diakses.
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const pkg = require('./package.json');

const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8', 'no-cache'],
  '/index.html': ['index.html', 'text/html; charset=utf-8', 'no-cache'],
  '/api/openapi.yaml': ['api/openapi.yaml', 'application/yaml; charset=utf-8', 'public, max-age=300'],
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), geolocation=(self), microphone=()',
};

const cache = new Map();
function load(file) {
  if (process.env.NODE_ENV === 'production' && cache.has(file)) return cache.get(file);
  const body = fs.readFileSync(path.join(ROOT, file));
  cache.set(file, body);
  return body;
}

function send(res, status, type, body, extra = {}) {
  res.writeHead(status, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(body), ...SECURITY_HEADERS, ...extra });
  res.end(res.req.method === 'HEAD' ? undefined : body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return send(res, 405, 'text/plain; charset=utf-8', 'Metode tidak diizinkan', { Allow: 'GET, HEAD' });
  }
  if (url.pathname === '/healthz') {
    return send(res, 200, 'application/json', JSON.stringify({ status: 'ok', app: pkg.name, version: pkg.version, uptime_s: Math.round(process.uptime()) }), { 'Cache-Control': 'no-store' });
  }
  const entry = FILES[url.pathname];
  if (!entry) return send(res, 404, 'text/plain; charset=utf-8', 'Tidak ditemukan');
  try {
    const [file, type, cacheControl] = entry;
    send(res, 200, type, load(file), { 'Cache-Control': cacheControl });
  } catch (err) {
    console.error(err);
    send(res, 500, 'text/plain; charset=utf-8', 'Kesalahan server');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`SiDAM Haji prototipe berjalan di http://${HOST}:${PORT} (${process.env.NODE_ENV || 'development'})`);
  if (process.send) process.send('ready'); // untuk PM2 wait_ready
});

function shutdown(sig) {
  console.log(`${sig} diterima, menutup server...`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
