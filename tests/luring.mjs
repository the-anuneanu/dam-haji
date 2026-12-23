// Uji peramban modul petugas lapangan: merekam tanpa sinyal, menutup aplikasi, mengirim setelah tersambung, lalu layar kendala, koreksi, lampiran, dan rekap.
// Jalankan: TEST_DATABASE_URL=postgres://... npm run test:luring
import { chromium } from "playwright";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PNG } from "pngjs";
import { assert, benihLapangan, db, root, server } from "./bantu.mjs";
const shots = path.join(root, "tests", "screenshots"), folder = mkdtempSync(path.join(tmpdir(), "bukti-uji-")), demo = { MODE_DEMO: "1", BUKTI_DIR: folder }, PORT = 3980;
mkdirSync(shots, { recursive: true });
const { sandi, masuk } = await benihLapangan();
let s = await server(PORT, demo);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
try {
  // Empat hewan sampai layak sembelih, lewat API.
  const A = Object.fromEntries(await Promise.all(["koordinator", "dokter-hewan", "perencana", "operator", "rph", "pengawas-mutu", "gudang", "logistik", "pelaksana-laz"].map(async (u) => [u, await masuk(s.url, u)])));
  const E = [1, 2, 3, 4].map((i) => "ET-80000" + i), lebar = { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
  await A.koordinator("/hewan", { asal_nama: "Peternakan Contoh", asal_daerah: "Kab. Magelang", jenis: "DOMBA", umur_bulan: 14, ekor: E.map((eartag) => ({ eartag, bobot: "26,5" })) });
  await A["dokter-hewan"]("/sksh", { eartag: E, sehat: true, nomor: "SKSH/01" });
  const B = (await A.perencana("/batch", { laz_id: 1, rph_id: 106, jumlah: 4, jadwal: new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10) })).d.nomor;
  await A.operator(`/batch/${B}/putus`, { setuju: true });
  for (const e of E) { await A.rph(`/hewan/${e}/terima`, { bobot: "26,2" }); await A["dokter-hewan"](`/hewan/${e}/antemortem`, { layak: true }); }

  const buka = async (un, hal) => {
    const c = await browser.newContext({ ...lebar, permissions: ["camera", "geolocation"], geolocation: { latitude: -7.58, longitude: 110.29, accuracy: 12 }, acceptDownloads: true }), p = await c.newPage();
    p.galat = []; p.on("pageerror", (e) => p.galat.push(e.message));
    await p.goto(s.url + "/"); await p.evaluate(async () => { await navigator.serviceWorker.ready; if (!navigator.serviceWorker.controller) await new Promise((ok) => navigator.serviceWorker.addEventListener("controllerchange", ok, { once: true })); });
    await p.click(`[data-pilih='demo.${un}']`); await p.fill("#ks", sandi); await p.click("form button:not([type])"); await p.waitForSelector("#bawah:visible");
    if (hal) await ke(p, hal);
    return p;
  };
  const ke = async (p, hal) => { await p.evaluate((h) => { location.hash = h; }, hal); await p.waitForSelector("#badan section"); };
  const ganti = async (p, un, hal) => { await p.evaluate(async (u) => { await fetch("/api/app/demo/ganti", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: u }) }); }, "demo." + un); await p.goto(s.url + "/#" + hal); await p.reload(); await p.waitForSelector("#badan section"); };
  const putus = async (p) => { await p.context().setOffline(true); await s.tutup(); await p.waitForSelector("#badan:has-text('Tanpa sinyal')"); };
  const sambung = async (p) => { s = await server(PORT, demo); await p.context().setOffline(false); await p.evaluate(() => dispatchEvent(new Event("online"))); };
  const shot = (p, n) => p.screenshot({ path: path.join(shots, n + ".png"), fullPage: true });
  const simpan = "#dialog button:not([type])", tutup = (p) => p.waitForSelector("dialog[open]", { state: "detached" });
  const potret = async (p) => { await p.waitForSelector("#jepret:not([disabled])"); await p.click("#jepret"); await p.waitForSelector("#pratinjau:visible"); await p.waitForSelector("#ketGps:has-text('±12')"); };

  console.log("Juleha tanpa sinyal");
  const j = await buka("juleha", "lapangan"); await j.waitForSelector("[data-rekam]");
  assert((await j.locator("[data-rekam]").count()) === 4 && (await j.textContent("#badan")).includes("Tersambung"), "daftar pekerjaan tersimpan di ponsel selagi ada sinyal"); await shot(j, "lapangan-1-siap");
  await putus(j); await j.click(`[data-rekam='${E[0]}']`); await potret(j); await j.click("#kirimB"); await tutup(j);
  assert((await j.textContent("#kabar")).includes("Tersimpan di ponsel"), "penyembelihan tanpa sinyal tersimpan di ponsel"); await j.waitForSelector(`[data-rekam='${E[0]}']`, { state: "detached" });
  await j.click(`[data-rekam='${E[1]}']`); await potret(j); await j.click("#kirimB"); await tutup(j);
  await j.waitForSelector(".status:has-text('Menunggu sinyal') >> nth=1"); await shot(j, "lapangan-2-tanpa-sinyal");
  await j.goto("about:blank"); await j.goto(`http://127.0.0.1:${PORT}/`); await j.waitForSelector("[data-rekam]");
  assert(j.url().endsWith("#lapangan") && (await j.textContent("#badan")).match(/Menunggu sinyal/g).length === 2 && (await j.locator("[data-rekam]").count()) === 2, "aplikasi yang ditutup terbuka lagi tanpa sinyal, dan rekamannya masih ada");
  await j.goto("about:blank"); await j.goto(`http://127.0.0.1:${PORT}/app`); await j.waitForSelector("[data-rekam]"); assert(true, "ikon lama yang membuka /app juga tetap terbuka tanpa sinyal");
  const lokal = await j.evaluate(async () => {
    const d = await new Promise((ok) => { const r = indexedDB.open("sidam-lapangan"); r.onsuccess = () => ok(r.result); }), semua = (t) => new Promise((ok) => { const r = d.transaction(t).objectStore(t).getAll(); r.onsuccess = () => ok(r.result); });
    const [k] = await semua("kunci"), baca = (x) => new TextDecoder().decode(x.segel.isi);
    return { ekspor: k.extractable, isi: (await semua("antrean")).concat(await semua("bekal")).map((x) => baca(x) + Object.keys(x)).join() };
  });
  // Penanda minimal 4 huruf: foto terenkripsi panjangnya puluhan ribu byte acak, jadi kata 3 huruf bisa muncul kebetulan.
  const bocor = lokal.isi.match(/ET-8|DAM48|demo\.|"hak"/)?.[0]; if (bocor) console.error("Terbaca di ponsel:", bocor);
  assert(lokal.ekspor === false && !bocor, "isi antrean dan daftar pekerjaan terenkripsi di ponsel");
  await j.click("#laporK"); await j.selectOption("#jenisK", "ALAT_RUSAK"); await j.fill("#uraianK", "Timbangan mati sejak pagi"); await j.check("#mendesakK");
  const gambar = new PNG({ width: 2400, height: 1800 }); for (let i = 0; i < gambar.data.length; i++) gambar.data[i] = i % 4 === 3 ? 255 : (i * 7919) % 251;
  await j.setInputFiles("#fotoK", { name: "timbangan.png", mimeType: "image/png", buffer: PNG.sync.write(gambar) }); await shot(j, "lapangan-3-lapor-kendala"); await j.click(simpan); await tutup(j);
  await j.waitForSelector("#badan:has-text('Kendala: Alat rusak')");
  // Selagi ponsel tanpa sinyal, hewan kedua berubah di server, jadi kiriman keduanya akan ditolak.
  await db.query("UPDATE hewan SET status = 'DITOLAK_RPH', alasan_tolak = 'sakit' WHERE eartag = $1", [E[1]]);
  await sambung(j); await j.waitForSelector(".status:has-text('Ditolak server')", { timeout: 20000 });
  let r = (await db.query("SELECT h.eartag, s.luring, s.status FROM penyembelihan s JOIN hewan h ON h.id = s.hewan_id")).rows;
  assert(r.length === 1 && r[0].eartag === E[0] && r[0].luring && r[0].status === "MENUNGGU" && (await db.query("SELECT ukuran FROM lampiran WHERE jenis = 'KENDALA'")).rows[0].ukuran < 1048576, "setelah tersambung, rekaman terkirim sendiri dan foto besar sudah dikecilkan");
  assert((await j.textContent("#badan")).includes("belum dinyatakan layak"), "kiriman yang ditolak tidak hilang, dan sebabnya tampil"); await shot(j, "lapangan-4-ditolak");

  console.log("Keluar selagi ada yang belum terkirim");
  await j.click("#bukaMenu"); await j.click("#keluar"); await j.waitForSelector("#yakin[open]"); assert((await j.textContent("#yakin")).includes("1 rekaman"), "pengguna diberi tahu sebelum keluar"); await j.click("#yakin button:not([type])"); await j.waitForSelector("[data-pilih]");
  assert((await j.evaluate(async () => { const { d } = await bukaLokal(); return janji(d.transaction("bekal").objectStore("bekal").count()); })) === 0, "daftar pekerjaan dihapus dari ponsel saat keluar");
  await j.click("[data-pilih='demo.pengawas-mutu']"); await j.fill("#ks", sandi); await j.click("form button:not([type])"); await j.waitForSelector("#bawah:visible"); await ke(j, "lapangan");
  assert((await j.textContent("#badan")).includes("1 rekaman milik akun lain") && !(await j.textContent("#badan")).includes(E[1]), "akun lain di ponsel yang sama hanya melihat jumlahnya");
  await ganti(j, "juleha", "lapangan"); await j.click("[data-hapus]"); await j.click("#yakin button:not([type])"); await j.waitForSelector("#badan:has-text('Semua rekaman sudah terkirim')");
  assert(true, "pemiliknya menghapus kiriman yang ditolak setelah konfirmasi");

  console.log("Pengiriman tanpa sinyal");
  for (const [u, jalur, isi] of [["pengawas-mutu", `/hewan/${E[0]}/putus-bukti`, { sah: true }], ["rph", `/hewan/${E[0]}/karkas`, { kg: "8,2" }], ["rph", `/hewan/${E[0]}/kemas`, { berat: ["2", "2", "2", "2"] }]]) { r = await A[u](jalur, isi); if (r.s >= 400) throw new Error(jalur + r.d.galat); }
  const P = (await A.rph("/paket")).d.baris.map((x) => x.nomor).sort(); await A.gudang("/paket/masuk", { nomor: P });
  await A["pelaksana-laz"]("/titik", { titik: "Balai Desa Contoh", desa: "Desa Contoh", kab_kota: "Kab. Grobogan", mustahik: ["Siti", "Budi", "Wati"].map((x, i) => ({ nama: `${x} Contoh`, alamat: `RT 0${i + 1} RW 01` })) });
  const g = (await A.gudang("/surat")).d, J = (await A.gudang("/surat", { titik_id: g.titik[0].id, jumlah: 3, petugas_id: g.petugas[0].id })).d.nomor; await A.logistik(`/surat/${J}/berangkat`, { jumlah: 3 });
  const k = await buka("logistik", "lapangan"); await k.waitForSelector("[data-serah]"); assert((await k.locator("[data-serah]").count()) === 3, "paket di surat jalan sendiri ikut tersimpan"); await shot(k, "lapangan-5-antar");
  await putus(k); await k.click("[data-serah] >> nth=0"); await potret(k); await k.click("#ttdContoh"); await k.click("#kirimB"); await tutup(k);
  await k.click("[data-lapor] >> nth=0"); await k.selectOption("#sebab", "RUSAK"); await k.fill("#alasan", "Plastiknya sobek"); await k.click(simpan); await k.waitForSelector(".salahKolom"); assert((await k.textContent(".salahKolom")).includes("foto paket yang rusak"), "laporan paket rusak meminta foto");
  gambar.data.fill(120, 0, 2e6); // foto yang sama dengan laporan kendala tadi akan ditolak server
  await k.setInputFiles("#fotoL", { name: "a.png", mimeType: "image/png", buffer: PNG.sync.write(gambar) }); await k.click(simpan); await tutup(k);
  await sambung(k); await k.waitForSelector("#badan:has-text('Semua rekaman sudah terkirim')", { timeout: 20000 });
  assert(JSON.stringify((await db.query("SELECT status, count(*)::int AS n FROM paket WHERE surat_id IS NOT NULL GROUP BY 1 ORDER BY 1")).rows.map((x) => [x.status, x.n])) === '[["DIKIRIM",1],["DITERIMA",1],["SELISIH",1]]', "serah terima dan laporan rusak terkirim setelah tersambung");

  console.log("Layar pimpinan dan petugas");
  await ganti(k, "pimpinan-rph", "kendala"); await k.click("[data-kendala]"); await k.waitForSelector("#dialog .bukti img"); await k.click("#selesaiK"); await k.fill("#tlK", "Timbangan cadangan dipakai"); await k.click(simpan); await tutup(k); await k.waitForSelector(".status.SELESAI"); assert(true, "pimpinan RPH menutup laporan kendala dari layar");
  await ganti(k, "rph", "paket"); await k.click(`[data-paket='${P[3]}']`); await k.click("[data-unggah=FOTO_KEMAS]"); await k.setInputFiles("#berkasL", { name: "k.png", mimeType: "image/png", buffer: PNG.sync.write(new PNG({ width: 640, height: 480 })) }); await k.click(simpan); await k.waitForSelector("#dialog .bukti img"); assert((await k.textContent("#dialog")).includes("Foto pengemasan"), "foto pengemasan tampil di rincian paket"); await shot(k, "lapangan-6-lampiran");
  await A.rph(`/hewan/${E[2]}/terima`, {}); await ganti(k, "koordinator", "hewan"); await k.click(`[data-ekor='${E[2]}']`); await k.click("#koreksiH"); await k.selectOption("#bidangK", "UMUR"); assert((await k.textContent("#kiniK")).includes("14"), "nilai yang tercatat tampil di formulir koreksi"); await k.fill("#baruK", "15"); await k.fill("#alasanK", "Salah baca catatan peternak"); await shot(k, "lapangan-7-koreksi"); await k.click(simpan); await tutup(k);
  await ganti(k, "operator", "koreksi"); await k.click("[data-ya]"); await k.click("#yakin button:not([type])"); await k.waitForSelector(".status.DISETUJUI"); assert((await db.query("SELECT umur_bulan FROM hewan WHERE eartag = $1", [E[2]])).rows[0].umur_bulan === 15, "koreksi disetujui dari layar pimpinan operator"); await shot(k, "lapangan-8-koreksi-disetujui");
  await ganti(k, "pimpinan-rph", "rekap"); const [u] = await Promise.all([k.waitForEvent("download"), k.click("#unduhR")]), csv = readFileSync(await u.path(), "utf8");
  assert(/^rekap-harian-\d{4}-\d\d-\d\d\.csv$/.test(u.suggestedFilename()) && csv.includes("Penyembelihan dicatat") && csv.includes(E[0]), "rekap harian bisa diunduh"); await shot(k, "lapangan-9-rekap");
  await ganti(k, "petugas-bank", "dana"); await k.click("[data-trf]"); await k.click("[data-unggah=BUKTI_TRANSFER]"); await k.setInputFiles("#berkasL", { name: "bukti.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n" + "x".repeat(2000)) }); await k.click(simpan); await k.waitForSelector("#dialog a:has-text('Unduh PDF')"); assert(true, "bank mengunggah bukti transfer berupa PDF");
  assert(!j.galat.length && !k.galat.length, "tanpa galat di peramban " + [...j.galat, ...k.galat].join("; "));
  console.log("Semua uji kerja lapangan di peramban lulus.");
} finally { await browser.close(); await s.tutup(); await db.end(); rmSync(folder, { recursive: true, force: true }); }
