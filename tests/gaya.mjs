// Penjaga design system: warna, ukuran huruf, dan sudut hanya ditulis di app/token.css, jarak berkelipatan 4, dan setiap variabel yang dipakai memang ada.
// Jalankan: npm run test:gaya. Tidak memerlukan database atau peramban.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), "app");
const isi = Object.fromEntries(readdirSync(app).filter((f) => /\.(css|js|html)$/.test(f)).map((f) => [f, readFileSync(path.join(app, f), "utf8")]));
const salah = [];
// Yang memang tidak bisa memakai token: gambar di kanvas (foto dan tanda tangan), gambar ilustrasi, dan bingkai ponsel contoh.
const kecuali = { "hewan.js": /fillStyle/, "distribusi.js": /fillStyle|strokeStyle/, "contoh.js": /<svg/, "app.css": /^\.dsb \.(pn|ps)\{/ };
const aturan = [
  [/#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b(?![\w-])/i, "warna mentah, pakai var(--…)", (f) => f.endsWith(".css") || f.endsWith(".js")],
  [/font-size:\s*[\d.]+px/, "ukuran huruf mentah, pakai var(--t1) sampai var(--t7)", (f) => !f.endsWith(".html")],
  [/border-radius:\s*(?!50%|0[;}\s])[\d.]+(px|%)/, "sudut mentah, pakai var(--r1) sampai var(--r4)", (f) => f.endsWith(".css")],
  [/(?:padding|margin|gap)[a-z-]*:[^;}]*?(?<![\d.#-])(?!(?:[012]|4|8|12|16|20|24|28|32|36|40|44|48|56|64|104)px)[\d.]+px/, "jarak di luar kelipatan 4, pakai var(--j1) sampai var(--j8)", (f) => f === "komponen.css" || f === "app.css"],
  [/\sstyle="/, "atribut style ditolak CSP, pakai kelas atau data-gaya", (f) => f.endsWith(".js") || f.endsWith(".html")],
  [/class="cip\b/, "label status memakai status() atau label()", (f) => f.endsWith(".js")],
];
for (const [f, teks] of Object.entries(isi)) {
  if (f === "token.css") continue;
  teks.split("\n").forEach((baris, i) => {
    if (kecuali[f]?.test(baris)) return;
    // Alamat halaman seperti "#dana", nomor tiket "#2291", dan entitas seperti "&#39;" bukan warna.
    const b = f.endsWith(".js") ? baris.replace(/&#\d+;|\$\('#[^']*'|href="#[^"]*"|"#\d{4}"/g, "") : baris;
    for (const [pola, pesan, berlaku] of aturan) { const m = berlaku(f) && b.match(pola); if (m) salah.push(`app/${f}:${i + 1} ${m[0].trim()}: ${pesan}`); }
  });
}
const semua = Object.values(isi).join("\n"), ada = new Set([...semua.matchAll(/(--[\w-]+)\s*:/g), ...semua.matchAll(/setProperty\('(--[\w-]+)'/g)].map((m) => m[1]));
for (const [f, teks] of Object.entries(isi)) for (const m of teks.matchAll(/var\((--[\w-]+)[,)]/g)) if (!ada.has(m[1])) salah.push(`app/${f}: ${m[1]} dipakai tetapi tidak ada di token.css`);
if (salah.length) { console.error(`GAGAL: ${salah.length} pelanggaran\n` + [...new Set(salah)].join("\n")); process.exit(1); }
console.log(`  ok  ${Object.keys(isi).length} berkas memakai token, ${ada.size} variabel terdefinisi`);
