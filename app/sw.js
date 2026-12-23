// Service worker untuk aplikasi di /. Tugasnya: membuka kerangka aplikasi saat perangkat tanpa koneksi, supaya petugas lapangan tetap bisa merekam.
// Yang disimpan hanya kode aplikasi, yang sama untuk semua orang. Jawaban API, foto, dan data jemaah tidak pernah masuk ke cache ini.
// Daftar pekerjaan dan rekaman yang belum terkirim diurus app/antrean.js, terenkripsi di IndexedDB.
// Berkas di BERKAS selalu dicoba dari server dulu; salinan di cache hanya dipakai kalau server tidak terjangkau.
// Jangan menambahkan /api/app atau halaman berisi data ke BERKAS. Script baru di app/index.html harus ditambahkan di sini.
// {{VERSI}} diisi server.js dengan sidik isi BERKAS, jadi cache diperbarui sendiri setiap kali aplikasinya berubah.
'use strict';
const AWALAN = 'dam_haji_amalkan_app';
const CACHE = `${AWALAN}-{{VERSI}}`;
const LURING = '/app/luring';
const BERKAS = ['/', LURING, '/app/token.css', '/app/komponen.css', '/app/app.css', '/app/inter.woff2', '/app/ikon-192.png', '/app/logo-baznas.png',
  ...['komponen', 'rangka', 'grafik', 'contoh', 'dasbor', 'tugas', 'jemaah', 'hewan', 'mitra', 'distribusi', 'antrean', 'lapangan', 'unggah', 'app'].map((f) => `/app/${f}.js`)];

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
  // /app adalah alamat lama; aplikasi yang terpasang di ponsel sebelum pindah masih membukanya. Prototipe dan /v/ bukan urusan berkas ini.
  const depan = ['/', '/app', '/app/'].includes(url.pathname);
  if (!depan && !url.pathname.startsWith('/app/')) return;
  // Selama daring, halaman dibuka langsung oleh peramban, supaya kotak kata sandi Nginx di dev tetap bekerja seperti biasa.
  const halaman = e.request.mode === 'navigate';
  // Halaman luring sendiri isinya tetap, jadi boleh dari cache walau perangkat mengaku tersambung.
  if (halaman && navigator.onLine && url.pathname !== LURING) return;
  const kunci = halaman ? (depan ? '/' : LURING) : url.pathname;
  if (!BERKAS.includes(kunci)) return;
  e.respondWith(fetch(e.request).catch(async () => (await (await caches.open(CACHE)).match(kunci)) ?? Response.error()));
});
