// Uji tampilan /app: cari lewat nama -> OTP -> pilih LAZ -> nomor DAM terbit -> muncul di dasbor BAZNAS -> bayar (simulasi) -> transfer -> diterima LAZ.
// Jalankan: TEST_DATABASE_URL=postgres://... npm run test:app
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { assert, cli, db, kosongkan, root, server } from "./bantu.mjs";

const shots = path.join(root, "tests", "screenshots");
mkdirSync(shots, { recursive: true });
await kosongkan();
cli("impor-daftar.js", ["--tiruan", "400"], { MODE_DEMO: "1" });
const sandi = cli("akun-demo.js", [], { MODE_DEMO: "1" }).teks.match(/semuanya: (\S+)/)[1];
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
  assert((await p.textContent(".va")).startsWith("0000"), "nomor VA simulasi tampil");
  await p.click("#bayar"); await p.waitForSelector(".kuitansi");
  assert((await p.textContent(".kuitansi")).includes("KWT48-000001") && (await p.textContent(".tahapan .sudah >> nth=1")).includes("Pembayaran lunas"), "kuitansi dan status lunas tampil"); await shot("app-4-kuitansi");

  await p.goto(s.url + "/app#masuk"); await p.selectOption("#akunDemo", "demo.petugas-bank"); await shot("app-5-masuk");
  await p.fill("#ks", sandi); await p.click("form button"); await p.waitForSelector("#gantiPeran");
  const peran = async (un, hal) => { await p.goto(s.url + "/app#" + hal); await p.selectOption("#gantiPeran", un); await p.waitForFunction((x) => document.querySelector("#gantiPeran")?.value === x, un); await p.waitForTimeout(400); };
  await p.goto(s.url + "/app#dana"); await p.click("[data-siap]"); await p.waitForSelector("[data-trf]");
  await peran("demo.otorisasi-bank", "dana"); await p.click("[data-trf]"); await p.waitForSelector("#setujuT"); await shot("app-6-setujui-transfer"); await p.click("#setujuT"); await p.waitForSelector(".status.DITRANSFER");
  await peran("demo.keuangan-laz", "dana"); await p.click("[data-trf]"); await p.click("#terimaT"); await p.fill("#nominalT", "3.400.000"); await p.click("dialog button:not([type])"); await p.waitForSelector(".status.DITERIMA");
  assert((await p.textContent("#badan")).includes("Selisih"), "dana diterima dengan selisih yang ditandai"); await shot("app-7-dana-laz");
  await peran("demo.rekonsiliasi", "rekon"); await p.click("[data-jelas]"); await p.fill("#jelas", "Biaya transfer terpotong"); await p.click("dialog button:not([type])"); await p.waitForSelector("td:has-text('Biaya transfer')");
  await p.click("#cocokkan"); await p.waitForSelector(".temuan"); await shot("app-8-rekonsiliasi");
  await peran("demo.otorisasi-bank", "rekon"); await p.click("[data-setuju]"); await p.waitForTimeout(300);
  await peran("demo.pimpinan-laz", "rekon"); await p.click("[data-setuju]"); await p.waitForTimeout(300);
  await p.goto(s.url + "/app#dana"); await p.click("[data-trf]"); await p.click("#sahkanT"); await p.waitForSelector(".status.DISAHKAN");
  assert(true, "alur dana selesai sampai disahkan pimpinan LAZ");
  await peran("demo.admin-laz", "akun"); await p.click("#usul"); await p.fill("#namaA", "Contoh Petugas"); await p.fill("#userA", "contoh.petugas"); await p.click("dialog button:not([type])"); await p.waitForSelector("dialog code"); await p.click("#tutup");
  await peran("demo.pimpinan-laz", "akun"); await shot("app-9-akun"); await p.click("[data-ya]"); await p.waitForSelector("[data-ya]", { state: "detached" });
  assert(true, "akun diusulkan admin dan disetujui pimpinan");
  await peran("demo.platform", "sla"); await p.click("[data-ubah]"); await p.fill("#nilai", "2"); await p.click("dialog button:not([type])"); await p.waitForSelector("td:has-text('2 hari kerja')"); await shot("app-10-sla");
  await peran("demo.pengawas", "dasbor"); await shot("app-11-pengawas");
  await p.goto(s.url + "/app#peran"); await p.waitForSelector("td"); await shot("app-12-peran");
  await p.goto(s.url + "/app#audit"); await p.waitForSelector("td"); await shot("app-13-audit");
  await p.setViewportSize({ width: 390, height: 800 });
  for (const h of ["dana", "rekon", "sla", "peran"]) { await p.goto(s.url + "/app#" + h); await p.waitForTimeout(400); assert(await p.evaluate(() => document.documentElement.scrollWidth <= 390), `halaman ${h} muat di ponsel`); if (h === "dana") await shot("app-14-ponsel"); }
  await p.selectOption("#gantiPeran", ""); await p.waitForSelector("#porsi");
  await p.setViewportSize({ width: 390, height: 800 });
  for (const h of ["daftar", "dasbor", "audit", "masuk"]) { await p.goto(s.url + "/app#" + h); await p.waitForTimeout(300); assert(await p.evaluate(() => document.documentElement.scrollWidth <= 390), `halaman ${h} muat di ponsel`); }
  assert(galat.length === 0, "tanpa galat di peramban" + galat.join("; "));
  console.log("Semua uji aplikasi lulus.");
} finally { await browser.close(); await s.tutup(); await db.end(); }
