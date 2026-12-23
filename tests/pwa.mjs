// Uji PWA dan navigasi ponsel: manifest, ikon, service worker, layar luring, lalu navigasi bawah untuk setiap peran di lebar 360 dan 390.
// Jalankan: TEST_DATABASE_URL=postgres://... npm run test:pwa
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import { assert, cli, db, kosongkan, root, server } from "./bantu.mjs";

const shots = path.join(root, "tests", "screenshots");
mkdirSync(shots, { recursive: true });
await kosongkan();
cli("impor-daftar.js", ["--tiruan", "60"], { MODE_DEMO: "1" });
const sandi = cli("akun-demo.js", [], { MODE_DEMO: "1" }).teks.match(/semuanya: (\S+)/)[1];
let s = await server(3989, { MODE_DEMO: "1" });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
  // Berkas PWA
  let r = await fetch(s.url + "/app/manifest.webmanifest", { redirect: "manual" });
  assert(r.status === 200 && r.headers.get("content-type").startsWith("application/manifest+json"), "manifest dilayani dengan tipe MIME yang benar");
  const m = await r.json();
  assert(m.start_url === "/" && m.scope === "/" && m.id.includes("dam_haji_amalkan_app") && m.display === "standalone", "manifest mencakup alamat utama, dengan identitas yang sama seperti sebelum pindah");
  for (const i of m.icons) {
    r = await fetch(s.url + i.src, { redirect: "manual" }); const g = PNG.sync.read(Buffer.from(await r.arrayBuffer()));
    assert(r.status === 200 && r.headers.get("content-type") === "image/png" && `${g.width}x${g.height}` === i.sizes, `ikon ${i.sizes} ${i.purpose}`);
  }
  for (const u of ["any", "maskable"]) for (const z of ["192x192", "512x512"]) assert(m.icons.some((i) => i.purpose === u && i.sizes === z), `manifest memuat ikon ${u} ${z}`);
  r = await fetch(s.url + "/app/sw.js", { redirect: "manual" });
  assert(r.status === 200 && r.headers.get("content-type").startsWith("text/javascript") && r.headers.get("service-worker-allowed") === "/", "service worker boleh mencakup /");
  assert((await fetch(s.url + m.start_url, { redirect: "manual" })).status === 200, "start_url dibuka tanpa pengalihan");

  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage(), galat = [];
  p.on("pageerror", (e) => galat.push(e.message)); p.on("console", (x) => x.type() === "error" && galat.push(x.text()));
  const shot = (n) => p.screenshot({ path: path.join(shots, n + ".png") });
  // Service worker
  await p.goto(s.url + "/"); await p.waitForSelector("[data-pilih]");
  assert((await p.evaluate(async () => (await navigator.serviceWorker.ready).scope)) === s.url + "/", "service worker aktif dengan scope /");
  await p.evaluate(() => navigator.serviceWorker.controller || new Promise((ok) => navigator.serviceWorker.addEventListener("controllerchange", ok, { once: true })).then(() => true));
  const cdp = await ctx.newCDPSession(p);
  const mf = await cdp.send("Page.getAppManifest"); assert(mf.url.endsWith("/app/manifest.webmanifest") && !mf.errors.length, "Chrome membaca manifest tanpa galat");
  const pasang = (await cdp.send("Page.getInstallabilityErrors")).installabilityErrors.map((x) => x.errorId).filter((x) => x !== "in-incognito");
  assert(!pasang.length, "Chrome menilai aplikasi bisa dipasang" + pasang.join());
  assert(!(await p.isVisible("#bawah")), "halaman pilihan pengguna tanpa navigasi bawah");

  // Navigasi bawah, setiap peran di dua lebar
  const api = (j, b, h = p) => h.evaluate(async ([j, b]) => (await fetch("/api/app" + j, b && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) })).json(), [j, b]);
  const akun = (await api("/saya")).akun_demo.map((a) => a.username);
  const periksa = async (nama, p) => {
    const hal = await p.$$eval("#menu a", (a) => a.map((x) => x.dataset.hal)), pintas = await p.locator("#pintas a").count();
    assert(pintas <= 4 && pintas === Math.min(4, hal.length), `${nama}: ${pintas} pintasan dan tombol Menu`);
    await p.click("#bukaMenu"); const sisa = await p.locator("#menu a:visible").count();
    assert(sisa === hal.length && await p.isVisible("#gantiPengguna"), `${nama}: ${hal.length} halaman terjangkau, info akun ada di laci`); await p.keyboard.press("Escape");
    for (const h of hal) {
      await p.evaluate((x) => { location.hash = x; }, h); await p.waitForLoadState("networkidle");
      for (const lebar of [360, 390]) {
        await p.setViewportSize({ width: lebar, height: 740 });
        const k = await p.evaluate((h) => {
          scrollTo(0, document.documentElement.scrollHeight);
          const b = document.querySelector("#bawah").getBoundingClientRect(), isi = document.querySelector("#isi");
          const akhir = Math.max(...[...isi.children].map((x) => x.getBoundingClientRect().bottom));
          const t = [...document.querySelectorAll("#bawah a, #bawah button")].map((x) => x.getBoundingClientRect());
          const kini = document.querySelector("#pintas [aria-current]"), menu = document.querySelector(`#menu [data-hal="${h}"]`);
          return { meluap: document.documentElement.scrollWidth > innerWidth, tertutup: akhir > b.top, kecil: t.some((x) => x.height < 48 || x.width < 48), potong: [...document.querySelectorAll("#bawah span")].some((x) => x.scrollWidth > x.parentElement.clientWidth),
            aktif: menu.hasAttribute("aria-current") && (kini ? kini.getAttribute("href") === menu.getAttribute("href") : document.querySelector("#bukaMenu").classList.contains("kini")), menempel: Math.round(b.bottom) === innerHeight };
        }, h);
        if (k.meluap || k.tertutup || k.kecil || k.potong || !k.aktif || !k.menempel) throw new Error(`GAGAL: ${nama} #${h} ${lebar}px ${JSON.stringify(k)}`);
      }
    }
    assert(true, `${nama}: semua halaman pas di 360 dan 390, menu aktif sesuai, isi terbawah tidak tertutup`);
  };
  for (const x of ["jemaah", "amil"]) { await p.goto(s.url + "/#masuk"); await p.click(`[data-pilih=${x}]`); await p.waitForSelector("#bawah:visible"); await periksa(x, p); }
  const masuk = async (h, un) => { await h.goto(s.url + "/"); await h.click(`[data-pilih='${un}']`); await h.fill("#ks", sandi); await h.click("form button:not([type])"); await h.waitForSelector("#bawah:visible"); };
  // Empat peramban sekaligus; setiap peramban memeriksa seperempat peran.
  await Promise.all([0, 1, 2, 3].map(async (i) => {
    const c = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true }), h = await c.newPage(); h.on("pageerror", (e) => galat.push(e.message));
    await masuk(h, akun[i]);
    for (const un of akun.filter((_, k) => k % 4 === i)) { await api("/demo/ganti", { username: un }, h); await h.goto(s.url + "/"); await h.reload(); await h.waitForSelector("#bawah:visible"); await periksa(un, h); }
    await c.close();
  }));
  await p.goto(s.url + "/"); await masuk(p, "demo.pengawas");

  // Laci menu
  await p.goto(s.url + "/#dasbor"); await p.waitForSelector(".dsb .gr"); await shot("ponsel-1-dasbor");
  await p.click("#bukaMenu"); assert(await p.isVisible("#keluar") && await p.evaluate(() => document.querySelector("#isi").inert), "laci memuat tombol keluar dan mengunci isi di belakangnya"); await shot("ponsel-2-lainnya");
  await p.mouse.click(350, 400); assert(!(await p.isVisible("#laci")), "ketukan di luar laci menutupnya");
  await p.click("#bukaMenu"); await p.click("#menu a[data-hal=audit]"); await p.waitForSelector("#bukaMenu.kini"); assert(!(await p.isVisible("#laci")), "memilih menu menutup laci dan menandai Menu");
  await p.click("#bukaCari"); assert(await p.evaluate(() => document.activeElement.id === "qg"), "tombol cari membuka kolom pencarian dan memindah fokus"); await p.keyboard.press("Escape"); assert(!(await p.isVisible("#cariGlobal")), "Escape menutup pencarian");
  await p.click("#bukaMenu"); await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForSelector("#isi:not([inert])");
  assert(!(await p.isVisible("#bawah")) && await p.isVisible("#menu a[data-hal=dasbor]"), "desktop tetap memakai menu samping lengkap");

  // Ponsel yang memakai aplikasi sebelum pindah: service worker lamanya (scope /app) diganti, lalu /app tetap terbuka.
  await p.evaluate(() => navigator.serviceWorker.register("/app/sw.js", { scope: "/app" })); await p.goto("about:blank"); await p.goto(s.url + "/app#audit"); await p.waitForSelector("#menu a[data-hal=audit][aria-current]", { state: "attached" });
  assert(p.url() === s.url + "/#audit", "tautan lama /app#audit sampai ke halaman yang sama di alamat utama");
  await p.waitForFunction(async () => (await navigator.serviceWorker.getRegistrations()).length === 1); assert((await p.evaluate(async () => (await navigator.serviceWorker.getRegistrations())[0].scope)) === s.url + "/", "service worker alamat lama dilepas, yang baru tetap aktif");

  // Cache dan layar luring
  await p.setViewportSize({ width: 360, height: 740 });
  const isiCache = await p.evaluate(async () => Object.fromEntries(await Promise.all((await caches.keys()).map(async (k) => [k, (await (await caches.open(k)).keys()).map((x) => new URL(x.url).pathname).sort()]))));
  assert(Object.keys(isiCache).every((k) => k.startsWith("dam_haji_amalkan_app")) && Object.keys(isiCache).length === 1 && Object.values(isiCache).flat().every((x) => x === "/" || x.startsWith("/app/")), "cache berawalan dam_haji_amalkan_app dan hanya berisi kode aplikasi, tanpa jawaban API"); assert((await p.$$eval("script[src], link[rel=stylesheet]", (x) => x.map((y) => new URL(y.src || y.href).pathname))).every((x) => Object.values(isiCache)[0].includes(x)), "semua script dan gaya halaman ada di cache");
  assert(galat.length === 0, "tanpa galat di peramban" + galat.join("; "));
  // setOffline tidak memutus fetch milik service worker, jadi servernya ikut dimatikan.
  await ctx.setOffline(true); await s.tutup(); await p.reload(); await p.waitForURL("**/app/luring"); assert((await p.textContent("h1")) === "Tidak ada koneksi internet", "peran tanpa pekerjaan lapangan melihat halaman luring saat tanpa koneksi"); assert(await p.evaluate(() => getComputedStyle(document.body).fontFamily.includes("Inter")), "halaman luring tetap bergaya"); await shot("ponsel-3-luring");
  assert(!(await p.evaluate(() => fetch("/api/app/saya").then(() => true, () => false))), "API tidak pernah dijawab dari cache");
  s = await server(3989, { MODE_DEMO: "1" }); await ctx.setOffline(false); await p.click("a.tombol"); await p.waitForSelector("#bawah:visible"); assert(true, "setelah tersambung, tombol coba lagi membuka aplikasi");
  console.log("Semua uji PWA dan navigasi ponsel lulus.");
} finally { await browser.close(); await s.tutup(); await db.end(); }
