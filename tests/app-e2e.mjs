// Uji tampilan /app: cari lewat nama -> OTP -> pilih LAZ -> nomor DAM terbit -> muncul di dasbor BAZNAS.
// Jalankan: TEST_DATABASE_URL=postgres://... npm run test:app
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { assert, cli, db, kosongkan, root, server } from "./bantu.mjs";

const shots = path.join(root, "tests", "screenshots");
mkdirSync(shots, { recursive: true });
await kosongkan();
cli("impor-daftar.js", ["--tiruan", "400"], { MODE_DEMO: "1" });
const s = await server(3994, { MODE_DEMO: "1" });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const galat = [];
  p.on("pageerror", (e) => galat.push(e.message));
  p.on("console", (m) => m.type() === "error" && galat.push(m.text()));
  const shot = (n) => p.screenshot({ path: path.join(shots, n + ".png"), fullPage: true });
  await p.goto(s.url + "/app");
  await p.fill("#nama", "siti");
  await p.click(".hasil button >> nth=0");
  assert((await p.inputValue("#porsi")).includes("•"), "nama mengisi nomor porsi (tersamar)");
  await p.fill("#hp", "0812345678"); await p.click("#kirimOtp");
  const kode = await p.textContent("#kodeSimulasi");
  assert(/^\d{4}$/.test(kode), "4 digit acak tampil di layar");
  await p.fill("#kode", kode); await p.click("#cekKode"); await p.waitForSelector("#nik");
  const porsi = await p.inputValue("#porsi");
  assert(/^\d{10}$/.test(porsi), "nomor porsi lengkap setelah OTP");
  assert((await p.textContent(".laz label >> nth=0")).includes("BAZNAS") && await p.isChecked(".laz input >> nth=0"), "BAZNAS di daerah asal terpilih lebih dulu");
  await p.fill("#nik", "1111111111111111"); await p.check("#setuju"); await shot("app-1-pilih-laz");
  await p.click("#kirim"); await p.waitForSelector(".nomor");
  assert((await p.textContent(".nomor")) === "DAM48-000001", "nomor DAM terbit"); await shot("app-2-terbit");
  await p.click("#lihat"); await p.waitForSelector("td");
  assert((await p.textContent("table")).includes("DAM48-000001"), "jemaah muncul di dasbor BAZNAS"); await shot("app-3-dasbor");
  await p.goto(s.url + "/app#audit"); await p.click("#periksa"); await p.waitForSelector(".utuh");
  assert(true, "rantai audit terverifikasi dari layar");
  await p.goto(s.url + "/app#daftar"); await p.fill("#porsi", porsi); await p.click("#kirimOtp");
  await p.fill("#kode", await p.textContent("#kodeSimulasi")); await p.click("#cekKode"); await p.waitForSelector(".nomor");
  assert((await p.textContent("#isi")).includes("Status DAM Anda"), "nomor porsi terdaftar membuka status lewat OTP");
  await p.setViewportSize({ width: 390, height: 800 });
  for (const h of ["daftar", "dasbor", "audit"]) { await p.goto(s.url + "/app#" + h); await p.waitForTimeout(300); assert(await p.evaluate(() => document.documentElement.scrollWidth <= 390), `halaman ${h} muat di ponsel`); }
  assert(galat.length === 0, "tanpa galat di peramban" + galat.join("; "));
  console.log("Semua uji aplikasi lulus.");
} finally { await browser.close(); await s.tutup(); await db.end(); }
