// Kode QR sebagai satu jalur SVG, digambar peramban tanpa pustaka tambahan.
'use strict';
const qrcode = require('qrcode-generator');

function qr(teks, koreksi = 'M') {
  const q = qrcode(0, koreksi);
  q.addData(teks); q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return { n, d };
}
module.exports = { qr };
