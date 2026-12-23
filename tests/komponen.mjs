// Uji komponen bersama lewat katalog /app/komponen: formulir, dialog, konfirmasi, kabar, tabel, dan rangka di desktop dan ponsel. Tanpa database.
// Jalankan: npm run test:komponen
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))), shots = path.join(root, "tests", "screenshots");
mkdirSync(shots, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error("GAGAL: " + m); console.log("  ok  " + m); };
const server = async (port, APP_ENV) => {
  const s = spawn(process.execPath, ["server.js"], { cwd: root, env: { ...process.env, DATABASE_URL: "", PORT: String(port), APP_ENV }, stdio: ["ignore", "ignore", "inherit", "ipc"] });
  await new Promise((ok, gagal) => { s.on("message", (m) => m === "ready" && ok()); setTimeout(() => gagal(new Error("server tidak siap")), 5000).unref(); });
  return s;
};
const dev = await server(3985, "development"), prod = await server(3984, "production"), alamat = "http://127.0.0.1:3985/app/komponen";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
  for (const j of ["/app/komponen", "/app/katalog.js"]) assert((await fetch("http://127.0.0.1:3984" + j)).status === 404 && (await fetch("http://127.0.0.1:3985" + j)).status === 200, `${j} hanya ada di luar produksi`);
  for (const j of ["token.css", "komponen.css", "komponen.js", "rangka.js", "grafik.js"]) assert((await fetch("http://127.0.0.1:3984/app/" + j)).status === 200, `${j} dilayani di produksi`);
  const p = await browser.newPage({ viewport: { width: 1280, height: 850 } }), galat = [];
  p.on("pageerror", (e) => galat.push(e.message)); p.on("console", (m) => m.type() === "error" && galat.push(m.text()));
  const ke = async (h) => { await p.goto(`${alamat}#${h}`); await p.waitForSelector(`#menu [data-hal=${h}][aria-current]`, { state: "attached" }); };

  // Rangka
  await ke("formulir");
  assert((await p.textContent("#remah")).replace(/\s/g, "") === "Komponen/Formulir" && await p.isVisible("#atas #siapa"), "bilah atas menunjukkan letak halaman dan siapa yang masuk");

  // Formulir
  await p.click("#contohForm button");
  assert((await p.locator("[aria-invalid=true]").count()) === 5 && await p.evaluate(() => document.activeElement.id === "namaK"), "semua kolom wajib ditandai, fokus ke yang pertama");
  assert(await p.evaluate(() => { const b = document.querySelector("#bobotK"), id = b.getAttribute("aria-describedby").split(" "); return id.length === 2 && id.every((x) => document.getElementById(x)); }), "pesan kesalahan dan petunjuk terhubung ke kolomnya");
  await p.fill("#namaK", "Contoh"); assert(!(await p.getAttribute("#namaK", "aria-invalid")) && !(await p.locator("#namaK-salah").count()), "tanda salah hilang setelah kolom diubah");
  await p.selectOption("#peranK", "a"); await p.fill("#bobotK", "20"); await p.fill("#tglK", "2027-05-10"); await p.check("#setujuK"); await p.click("#contohForm button"); await p.waitForSelector("#bobotK-salah");
  assert(await p.evaluate(() => document.activeElement.id === "bobotK") && (await p.textContent("#contohForm .salah")) === "", "penolakan server menunjuk kolomnya, bukan di dekat tombol");
  await p.fill("#bobotK", "26,5"); await p.click("#contohForm button"); await p.waitForSelector("#kabar:has-text('Tersimpan')"); assert(await p.isEnabled("#contohForm button"), "formulir yang benar tersimpan");

  // Tombol
  await ke("tombol"); await p.click("#gagal"); assert(await p.isDisabled("#gagal") && (await p.getAttribute("#gagal", "aria-busy")) === "true", "tombol terkunci selama bekerja");
  await p.waitForSelector("#galat:not(:empty)"); assert(await p.evaluate(() => document.activeElement.id === "gagal"), "setelah gagal, fokus kembali ke tombolnya");

  // Dialog
  await ke("interaksi"); await p.click("#bukaTanya");
  assert(await p.evaluate(() => document.getElementById(document.querySelector("#dialog").getAttribute("aria-labelledby")).textContent === "Tolak ET-900101"), "dialog bernama sesuai judulnya");
  await p.keyboard.press("Escape"); await p.waitForSelector("#dialog", { state: "hidden" }); assert(true, "dialog yang belum diisi langsung tertutup");
  await p.click("#bukaTanya"); await p.fill("#alasanK", "ab"); await p.keyboard.press("Escape"); await p.waitForSelector("#yakin[open]"); await p.screenshot({ path: path.join(shots, "komponen-konfirmasi.png") });
  await p.click("#yakin .kedua"); assert(await p.isVisible("#dialog") && (await p.inputValue("#alasanK")) === "ab", "isian yang sudah diubah tidak hilang karena Escape");
  await p.click("#dialog button:not([type])"); await p.waitForSelector("#alasanK-salah"); assert(true, "penolakan 422 di formulir berkolom tunggal tampil di kolomnya");
  await p.click("#dialog .silang"); await p.click("#yakin button:not([type])"); await p.waitForSelector("#dialog", { state: "hidden" }); assert(!(await p.locator("#yakin[open]").count()), "menutup tanpa menyimpan setelah dikonfirmasi");
  await p.click("#bukaYakin"); await p.click("#yakin .kedua"); await p.waitForSelector("#kabar:has-text('Dibatalkan')");
  await p.click("#bukaYakin"); await p.click("#yakin button:not([type])"); await p.waitForSelector("#kabar:has-text('Alokasi disetujui')"); assert(true, "konfirmasi membedakan batal dan lanjut");
  await p.click("#bukaRinci"); await p.click("[data-ekor]"); await p.click(".kembali"); assert((await p.textContent("#dialog h2")) === "BATCH-01", "tombol kembali membuka dialog sebelumnya");
  await p.evaluate(() => kabari("Uji kabar", "er")); assert(await p.evaluate(() => { const b = document.querySelector("#kabar").getBoundingClientRect(); return document.querySelector("#kabar").matches(":popover-open") && b.width > 0 && b.bottom < innerHeight; }), "kabar tampil di atas dialog yang terbuka");
  await p.click("#dialog #tutup");

  // Tabel
  await ke("tabel"); await p.check("[name=ekorK] >> nth=0"); assert((await p.textContent("#terpilih")) === "1 hewan dipilih" && await p.evaluate(() => document.querySelector("#semua").indeterminate), "pilih massal menghitung pilihan");
  await p.check("#semua"); assert((await p.locator("[name=ekorK]:checked").count()) === 3 && await p.isEnabled("#terbitK"), "pilih semua mencentang seluruh baris");

  await p.click("#urutK [data-urut='-kab']"); assert((await p.getAttribute("#urutK th", "aria-sort")) === "descending" && (await p.textContent("#urutK td >> nth=0")) === "Kota Surabaya", "kepala kolom mengurutkan dan menyebut arahnya");
  await ke("interaksi"); await p.focus("abbr"); assert((await p.textContent("#tip")).includes("Surat keterangan"), "istilah dijelaskan saat difokuskan");
  await p.click("#bukaSamping"); await p.waitForTimeout(350); assert(await p.evaluate(() => { const b = document.querySelector("#dialog.samping").getBoundingClientRect(); return Math.round(b.right) === innerWidth && b.width < 700; }), "rincian terbuka sebagai panel samping"); await p.click("#dialog #tutup");
  assert(await p.evaluate(() => { document.querySelector("#lipat").click(); return document.querySelector("#sisi").getBoundingClientRect().width < 90; }), "menu samping bisa dilipat"); await p.click("#lipat");

  // Halaman lama yang baru selesai memuat tidak boleh menimpa alamat halaman yang baru dipilih.
  await ke("tabel"); await p.evaluate(() => { location.hash = "status"; simpanParam({ tab: "LAMA" }); }); await p.waitForTimeout(100);
  assert(await p.evaluate(() => location.hash === "#status" && document.querySelector("#menu [aria-current]").dataset.hal === "status"), "pilihan menu tidak hilang saat halaman lama selesai memuat");

  // Setiap lembar di desktop dan ponsel
  for (const [lebar, nama] of [[1280, "desktop"], [390, "ponsel"], [360, "ponsel kecil"]]) {
    await p.setViewportSize({ width: lebar, height: 850 });
    for (const h of ["token", "tombol", "formulir", "tabel", "status", "interaksi", "grafik"]) { await ke(h); if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error(`GAGAL: ${h} meluap di ${lebar}`); if (lebar !== 360) await p.screenshot({ path: path.join(shots, `komponen-${h}-${nama}.png`), fullPage: true }); }
    assert(true, `semua lembar katalog pas di ${nama} (${lebar} px)`);
  }
  await ke("tabel"); assert(await p.isVisible(".tabPilih") && !(await p.isVisible(".tab")), "lebih dari lima tab menjadi menu pilihan di ponsel");
  await p.selectOption(".tabPilih", "2"); await p.waitForSelector("#kabar:has-text('Tab 3')"); assert(true, "menu pilihan mengganti tab");
  assert(await p.evaluate(() => document.querySelector("#laci").contains(document.querySelector("#siapa"))), "di ponsel, info pengguna pindah ke laci menu");
  assert(galat.length === 0, "tanpa galat di peramban" + galat.join("; "));
  console.log("Semua uji komponen lulus.");
} finally { await browser.close(); dev.kill("SIGTERM"); prod.kill("SIGTERM"); }
