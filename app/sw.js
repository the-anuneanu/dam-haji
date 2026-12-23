// Service worker untuk /app. Tugasnya hanya satu: menampilkan halaman "sedang luring" saat perangkat tanpa koneksi.
// Halaman, API, sesi, dan kode aplikasi tidak pernah disimpan. Selama daring, halaman dan API tidak disentuh sama sekali.
// Berkas di BERKAS selalu dicoba dari server dulu; salinan di cache hanya dipakai kalau server tidak terjangkau.
// Jangan menambahkan /app, /api/app, atau halaman berisi data ke BERKAS: isinya data pribadi.
// Naikkan angka versi setiap kali berkas di BERKAS berubah.
'use strict';
const AWALAN = 'dam_haji_amalkan_app';
const CACHE = `${AWALAN}-luring-v3`;
const LURING = '/app/luring';
const BERKAS = [LURING, '/app/token.css', '/app/komponen.css', '/app/jakarta.woff2', '/app/ikon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(BERKAS.map((b) => new Request(b, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  // Hanya cache berawalan milik aplikasi ini yang boleh dihapus.
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith(AWALAN) && x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname !== '/app' && !url.pathname.startsWith('/app/')) return;
  // Selama daring, halaman dibuka langsung oleh peramban, supaya kotak kata sandi Nginx di dev tetap bekerja seperti biasa.
  const halaman = e.request.mode === 'navigate';
  if (halaman && navigator.onLine) return;
  const kunci = halaman ? LURING : url.pathname;
  if (!BERKAS.includes(kunci)) return;
  e.respondWith(fetch(e.request).catch(async () => (await (await caches.open(CACHE)).match(kunci)) ?? Response.error()));
});
