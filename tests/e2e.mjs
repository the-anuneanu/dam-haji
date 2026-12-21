// Uji alur ujung-ke-ujung SiDAM Haji: jemaah mendaftar -> bayar -> bank meneruskan dana
// -> LAZ alokasi, sembelih, salurkan -> jemaah melihat sertifikat -> Kementerian verifikasi audit.
// Jalankan: npm install && npx playwright install chromium && npm test
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// BASE_URL=http://127.0.0.1:3000/ untuk menguji lewat server.js; tanpa itu file dibuka langsung.
const url = process.env.BASE_URL || pathToFileURL(path.join(root, "index.html")).href;
const shots = path.join(root, "tests", "screenshots");
mkdirSync(shots, { recursive: true });

const assert = (c, m) => { if (!c) throw new Error("GAGAL: " + m); console.log("  ok  " + m); };

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
const go = async (h) => { await p.goto(url + "#" + h); await p.waitForTimeout(300); };
const shot = (n) => p.screenshot({ path: path.join(shots, n + ".png"), fullPage: true });

console.log("1. Jemaah mendaftar");
await go("jemaah");
await p.evaluate(() => localStorage.clear()); await go("jemaah");
await p.fill("#porsi", "1234567890");
await p.fill("#nik", "3201010101010001");
await p.click("#go0"); await p.waitForSelector("#rek");
assert(await p.isVisible("text=Diambil dari Siskohat"), "data Siskohat simulasi tampil");
await p.fill("#rek", "7123456789");
await p.fill("#hp", "081234567890");
await p.click("#go1"); await p.click("#laz4"); await p.click("#go2");
await p.click("#agree");
const box = await (await p.$("#sig")).boundingBox();
await p.mouse.move(box.x + 20, box.y + 30); await p.mouse.down();
await p.mouse.move(box.x + 140, box.y + 80); await p.mouse.move(box.x + 220, box.y + 40); await p.mouse.up();
await p.click("#go3"); await p.waitForSelector(".otp");
const otp = (await p.textContent(".otp")).match(/(\d{4})/)[1];
await p.fill("#otpin", otp); await p.click("#go3");
await p.waitForSelector("#autodebet");
assert(await p.isVisible(".va"), "virtual account terbit");
await shot("1-pembayaran");
await p.click("#autodebet"); await p.waitForSelector(".tl");
const me = await p.evaluate(() => JSON.parse(localStorage.getItem("sidam-proto-v1")).me);
assert(/^DAM48-\d{6}$/.test(me), "nomor DAM unik " + me);

console.log("2. Bank meneruskan dana");
await go("bank");
await p.click('[data-fwd="4"]'); await p.waitForTimeout(900);
assert(await p.isVisible("text=Cocok"), "rekonsiliasi cocok");

console.log("3. LAZ memproses");
await go("laz");
await p.click(`[data-a="${me}"]`); await p.click("#ok"); await p.waitForTimeout(900);
await p.click(`[data-s="${me}"]`); await p.click("#gps"); await p.click("#ok"); await p.waitForTimeout(900);
await p.click(`[data-d="${me}"]`); await p.click("#ok"); await p.waitForTimeout(900);
assert(await p.isVisible(`[data-v="${me}"]`), "status selesai di LAZ");
await shot("2-laz");

console.log("4. Jemaah melihat bukti & sertifikat");
await go("jemaah");
assert(await p.isVisible("text=Bukti penyembelihan"), "bukti penyembelihan tampil di ponsel");
await p.click("#cert"); await p.waitForSelector(".cert");
await shot("3-sertifikat"); await p.keyboard.press("Escape");

console.log("5. Kementerian memverifikasi jejak audit");
await go("kementerian");
assert(await p.isVisible("text=Rantai utuh"), "rantai audit utuh");
await p.click("#tam"); await p.click("#ver"); await p.waitForTimeout(300);
assert(await p.isVisible("text=Rantai putus"), "manipulasi terdeteksi");
await shot("4-kementerian");

console.log("6. Tampilan ponsel 400px");
await p.setViewportSize({ width: 400, height: 800 }); await go("laz");
assert(await p.evaluate(() => document.documentElement.scrollWidth) <= 400, "tanpa geser ke samping");

assert(errors.length === 0, "tanpa error JavaScript" + (errors.length ? ": " + errors.join("; ") : ""));
await browser.close();
console.log("\nSemua skenario lulus. Tangkapan layar di tests/screenshots/");
