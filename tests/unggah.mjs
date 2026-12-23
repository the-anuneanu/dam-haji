// Uji peramban halaman Unggah Dokumentasi: setiap peran pengunggah, mulai dari database tanpa DAM sampai foto serah terima.
// Jalankan: TEST_DATABASE_URL=postgres://... npm run test:unggah
import { chromium } from "playwright";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PNG } from "pngjs";
import { assert, cli, db, klien, kosongkan, root, server } from "./bantu.mjs";
const shots = path.join(root, "tests", "screenshots"), folder = mkdtempSync(path.join(tmpdir(), "bukti-uji-")), demo = { MODE_DEMO: "1", BUKTI_DIR: folder };
mkdirSync(shots, { recursive: true });
await kosongkan(); cli("impor-daftar.js", ["--tiruan", "20"], demo);
const sandi = cli("akun-demo.js", [], demo).teks.match(/semuanya: (\S+)/)[1], s = await server(3979, demo);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
try {
  const galat = [];
  const buka = async (un, lebar = { width: 390, height: 800 }) => {
    const c = await browser.newContext({ viewport: lebar, isMobile: lebar.width < 600, hasTouch: lebar.width < 600, deviceScaleFactor: 2, permissions: ["camera", "geolocation"], geolocation: { latitude: -7.58, longitude: 110.29, accuracy: 12 } }), p = await c.newPage();
    p.on("pageerror", (e) => galat.push(`${un}: ${e.message}`));
    await p.goto(s.url + "/app"); await p.click(`[data-pilih='demo.${un}']`); await p.fill("#ks", sandi); await p.click("form button:not([type])"); await p.waitForSelector("#badan section, #badan .bidang");
    return p;
  };
  // Dari halaman utama lewat tombolnya, seperti yang dilakukan petugas.
  const keUnggah = async (p) => { await p.evaluate(() => { location.hash = "dasbor"; }); await p.click(".unggahan a[href='#unggah']"); await p.waitForSelector("h1:has-text('Unggah Dokumentasi')"); await p.waitForSelector("#badan section"); };
  const shot = (p, n) => p.screenshot({ path: path.join(shots, n + ".png"), fullPage: true });
  let nada = 0; // setiap gambar berbeda, karena foto yang sama ditolak
  const gambar = () => { const g = new PNG({ width: 640, height: 480 }); g.data.fill(255); g.data.fill(10 + 9 * ++nada, 0, 640 * 4 * 200); return { name: `foto-${nada}.png`, mimeType: "image/png", buffer: PNG.sync.write(g) }; };
  const tutup = (p) => p.waitForSelector("dialog[open]", { state: "detached" });
  const isi = async (p, jenis) => { const b = p.locator(`#${jenis} [data-tambah]`), awal = await b.count(); await b.first().click(); await p.setInputFiles("#berkasL", gambar()); await p.click("#dialog button:not([type])"); await tutup(p); return awal; };
  const lampiran = async () => (await db.query("SELECT string_agg(DISTINCT jenis, ',' ORDER BY jenis) AS j FROM lampiran")).rows[0].j;

  console.log("Setiap peran pengunggah, sebelum ada data");
  const PERAN = { "petugas-bank": ["BUKTI_TRANSFER"], "keuangan-laz": ["MUTASI"], koordinator: ["FOTO_PENDATAAN"], "dokter-hewan": ["SKSH"], rph: ["FOTO_TERIMA", "FOTO_KEMAS"], juleha: [], gudang: ["FOTO_GUDANG"], logistik: [], "pelaksana-laz": [], "pengawas-mutu": [] };
  const H = Object.fromEntries(await Promise.all(Object.keys(PERAN).map(async (un) => [un, await buka(un)])));
  for (const [un, jenis] of Object.entries(PERAN)) {
    const p = H[un];
    assert(await p.isVisible(".unggahan a.tombol") && (await p.textContent("#pintas")).includes("Unggah"), `${un}: tombol di dasbor dan pintasan di navigasi bawah`);
    if (un === "juleha") await shot(p, "unggah-1-dasbor");
    await keUnggah(p);
    const teks = await p.textContent("#badan"), ada = await p.$$eval("#badan section[id]", (a) => a.map((x) => x.id));
    assert(ada.join() === jenis.join() && !(await p.locator("[data-tambah], [data-rekam], [data-serah]").count()) && (!jenis.length || teks.includes("Belum ada yang bisa diunggah")) && await p.isVisible("#kendalaU") === !["petugas-bank", "keuangan-laz"].includes(un), `${un}: ${jenis.join(", ") || "tanpa dokumen pendukung"}, dengan penjelasan langkah sebelumnya`);
  }
  assert((await H.juleha.textContent("#badan")).includes("dokter hewan menyatakannya layak") && (await H.logistik.textContent("#badan")).includes("petugas gudang menyusun surat jalan"), "juleha dan petugas pengiriman tahu apa yang ditunggu");
  await shot(H.juleha, "unggah-2-kosong"); await shot(H.rph, "unggah-3-kosong-rph");
  const mimin = await buka("pimpinan-laz", { width: 1280, height: 800 });
  assert(!(await mimin.locator(".unggahan, #menu a[data-hal=unggah]").count()), "peran yang tidak mengunggah tidak mendapat tombolnya"); await mimin.context().close();

  console.log("Menyiapkan data dengan Lanjutkan simulasi");
  const publik = klien(s.url), porsi = (await db.query("SELECT porsi FROM jemaah ORDER BY id LIMIT 1")).rows[0].porsi;
  const { kunci } = (await publik("/jemaah/cari", { q: porsi })).d.baris[0], o = (await publik("/otp/kirim", { kunci, hp: "0800123456" })).d, { tiket } = (await publik("/otp/cek", { otp: o.otp, kode: o.kode_simulasi })).d;
  const dam = (await publik("/dam", { tiket, nik: "1111111111111111", laz_id: 1, pernyataan: true })).d.nomor;
  const amil = await browser.newPage({ viewport: { width: 1280, height: 800 } }); amil.on("pageerror", (e) => galat.push("amil: " + e.message));
  await amil.goto(s.url + "/app"); await amil.click("[data-pilih=amil]"); await amil.evaluate(() => { location.hash = "jemaah"; }); await amil.click(`[data-dam='${dam}']`);
  const lanjutkan = async (sampai) => { for (let i = 0; i < 9; i++) { await amil.waitForSelector("#lanjutSim:enabled"); const langkah = await amil.textContent("#dialog .catatan b"); if (langkah === sampai) return i; await amil.click("#lanjutSim"); await amil.waitForSelector(`#dialog .catatan b:not(:text-is("${langkah}"))`); } throw new Error("GAGAL: tidak sampai " + sampai); };
  assert(await lanjutkan("Disembelih") === 5, "lima kali tekan dari menunggu pembayaran sampai hewan layak sembelih");

  console.log("Mengunggah dari halaman Unggah Dokumentasi");
  for (const [un, jenis] of [["petugas-bank", "BUKTI_TRANSFER"], ["keuangan-laz", "MUTASI"], ["koordinator", "FOTO_PENDATAAN"], ["dokter-hewan", "SKSH"], ["rph", "FOTO_TERIMA"]]) {
    const p = H[un]; await keUnggah(p); await p.waitForSelector(`#${jenis} [data-tambah]`); if (un === "rph") await shot(p, "unggah-4-terisi");
    assert(await isi(p, jenis) === 1, `${un}: ${jenis} diunggah`); await p.waitForSelector(`#${jenis}:has-text('sudah punya')`);
  }
  assert(await lampiran() === "BUKTI_TRANSFER,FOTO_PENDATAAN,FOTO_TERIMA,MUTASI,SKSH", "kelima jenis tersimpan");
  const j = H.juleha, potret = async (p) => { await p.waitForSelector("#jepret:not([disabled])"); await p.click("#jepret"); await p.waitForSelector("#pratinjau:visible"); await p.waitForSelector("#ketGps:has-text('±12')"); };
  await keUnggah(j); await j.waitForSelector("[data-rekam]"); await shot(j, "unggah-5-juleha"); await j.click("[data-rekam]"); await potret(j); await j.click("#kirimB"); await tutup(j);
  await j.waitForSelector("#badan:has-text('Belum ada hewan yang siap disembelih')"); assert((await db.query("SELECT 1 FROM penyembelihan s WHERE s.status = 'MENUNGGU'")).rowCount === 1, "juleha: foto penyembelihan terkirim");

  await amil.reload(); await amil.click(`[data-dam='${dam}']`); await lanjutkan("Daging tersalur dan sertifikat terbit");
  await keUnggah(H.rph); await H.rph.waitForSelector("#FOTO_KEMAS [data-tambah]"); assert(await isi(H.rph, "FOTO_KEMAS") === 4, "rph: foto pengemasan diunggah"); await H.rph.waitForSelector("#FOTO_KEMAS:has-text('3 belum ada')");
  const api = async (un) => { const k = klien(s.url); await k("/masuk", { username: "demo." + un, sandi }); return k; }, [gudang, program, kurir] = await Promise.all(["gudang", "pelaksana-laz", "logistik"].map(api));
  await gudang("/paket/masuk", { nomor: (await gudang("/paket")).d.baris.map((x) => x.nomor) });
  await keUnggah(H.gudang); await H.gudang.waitForSelector("#FOTO_GUDANG [data-tambah]"); assert(await isi(H.gudang, "FOTO_GUDANG") === 4, "gudang: foto gudang diunggah");
  await program("/titik", { titik: "Balai Desa Contoh", desa: "Desa Contoh", kab_kota: "Kab. Grobogan", mustahik: ["Siti", "Budi"].map((x, i) => ({ nama: `${x} Contoh`, alamat: `RT 0${i + 1} RW 01` })) });
  const g = (await gudang("/surat")).d, J = (await gudang("/surat", { titik_id: g.titik[0].id, jumlah: 2, petugas_id: g.petugas[0].id })).d.nomor; await kurir(`/surat/${J}/berangkat`, { jumlah: 2 });
  const k = H.logistik; await keUnggah(k); await k.waitForSelector("[data-serah]"); await shot(k, "unggah-6-pengiriman"); await k.click("[data-serah] >> nth=0"); await potret(k); await k.click("#ttdContoh"); await k.click("#kirimB"); await tutup(k); await k.waitForSelector("[data-serah] >> nth=1", { state: "detached" });
  assert((await db.query("SELECT 1 FROM serah_terima")).rowCount === 1, "petugas pengiriman: foto serah terima terkirim");
  await H["pelaksana-laz"].click("#kendalaU"); await H["pelaksana-laz"].fill("#uraianK", "Jalan ke titik terputus"); await H["pelaksana-laz"].setInputFiles("#fotoK", gambar()); await H["pelaksana-laz"].click("#dialog button:not([type])"); await tutup(H["pelaksana-laz"]);
  assert((await lampiran()).includes("KENDALA"), "pelaksana LAZ: kendala berfoto terkirim");

  console.log("Tanpa sinyal");
  await H.gudang.context().setOffline(true); await H.gudang.waitForSelector("#badan:has-text('Butuh sinyal')"); assert(await H.gudang.isVisible("#kendalaU"), "daftar dokumen dijelaskan butuh sinyal, kendala tetap bisa dilaporkan");
  assert(!galat.length, "tanpa galat di peramban " + galat.join("; "));
  console.log("Semua uji halaman Unggah Dokumentasi lulus.");
} finally { await browser.close(); await s.tutup(); await db.end(); rmSync(folder, { recursive: true, force: true }); }
