// Uji tampilan aplikasi: cari lewat nama -> OTP -> pilih LAZ -> nomor DAM terbit -> muncul di dasbor BAZNAS -> bayar (simulasi) -> transfer -> diterima LAZ.
// Jalankan: TEST_DATABASE_URL=postgres://... npm run test:app
import { chromium } from "playwright";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { assert, cli, db, kosongkan, root, server } from "./bantu.mjs";

const shots = path.join(root, "tests", "screenshots");
mkdirSync(shots, { recursive: true });
await kosongkan();
cli("impor-daftar.js", ["--tiruan", "400"], { MODE_DEMO: "1" });
const sandi = cli("akun-demo.js", [], { MODE_DEMO: "1" }).teks.match(/semuanya: (\S+)/)[1];
const folder = mkdtempSync(path.join(tmpdir(), "bukti-uji-"));
const s = await server(3994, { MODE_DEMO: "1", BUKTI_DIR: folder });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 }, permissions: ["camera", "geolocation"], geolocation: { latitude: -7.58, longitude: 110.29, accuracy: 12 } });
  const galat = [];
  p.on("pageerror", (e) => galat.push(e.message));
  p.on("console", (m) => m.type() === "error" && galat.push(m.text()));
  const shot = (n) => p.screenshot({ path: path.join(shots, n + ".png"), fullPage: true });
  await p.goto(s.url + "/"); await p.waitForSelector("[data-pilih]");
  assert((await p.locator("[data-pilih]").count()) === 29 && !(await p.isVisible("#sisi")), "halaman depan menawarkan jemaah, amil, peternak, dan 26 akun petugas"); await shot("app-0-pilih-pengguna");
  assert(!(await p.content()).includes(sandi), "kata sandi demo tidak pernah dikirim ke halaman");
  await p.click("[data-pilih=jemaah]"); await p.waitForSelector("#porsi"); assert(!(await p.locator("#menu a[href='#jemaah']").count()) && !(await p.isVisible("#cariGlobal")), "menu jemaah tidak memuat halaman pendaftar maupun pencariannya");
  await p.click("#profil"); await p.click("#gantiPengguna"); await p.click("[data-pilih=amil]"); await p.waitForSelector("#porsi"); assert((await p.textContent("#siapa")).includes("Amil") && (await p.locator("#menu a[href='#jemaah']").count()) === 1, "amil masuk tanpa akun dan melihat menu pendaftar");
  await p.fill("#nama", "siti");
  await p.click(".hasil button >> nth=0");
  assert((await p.inputValue("#porsi")).includes("•"), "nama mengisi nomor porsi (tersamar)");
  await p.fill("#hp", "0812345678"); await p.click("#kirimOtp");
  const kode = await p.textContent("#kodeSimulasi");
  assert(/^\d{4}$/.test(kode), "4 digit acak tampil di layar");
  await p.fill("#kode", kode); await p.click("#cekKode"); await p.waitForSelector("#nik");
  const porsi = await p.inputValue("#porsi");
  assert(/^\d{10}$/.test(porsi), "nomor porsi lengkap setelah OTP");
  assert((await p.textContent(".laz label >> nth=0")).includes("BAZNAS") && !(await p.locator(".laz input:checked").count()), "BAZNAS di daerah asal di urutan pertama, tetapi jemaah yang memilih"); await p.check(".laz input >> nth=0");
  await p.fill("#nik", "1111111111111111"); await p.check("#setuju"); await shot("app-1-pilih-laz");
  await p.click("#kirim"); await p.waitForSelector("#yakin[open]"); assert((await p.textContent("#yakin")).includes("BAZNAS"), "LAZ pilihan ditegaskan sebelum nomor DAM terbit"); await p.click("#yakin button:not([type])"); await p.waitForSelector(".nomor");
  assert((await p.textContent(".nomor")) === "DAM48-000001", "nomor DAM terbit"); await shot("app-2-terbit");
  await p.click("#lihat"); await p.waitForSelector("td");
  assert((await p.textContent("table")).includes("DAM48-000001"), "jemaah muncul di dasbor BAZNAS"); await shot("app-3-dasbor");
  await p.goto(s.url + "/#audit"); await p.click("#periksa"); await p.waitForSelector(".utuh");
  assert(true, "rantai audit terverifikasi dari layar");
  await p.goto(s.url + "/#daftar"); await p.fill("#porsi", porsi); await p.click("#kirimOtp");
  await p.fill("#kode", await p.textContent("#kodeSimulasi")); await p.click("#cekKode"); await p.waitForSelector(".nomor");
  assert((await p.textContent("#isi")).includes("Status DAM Anda"), "nomor porsi terdaftar membuka status lewat OTP");
  assert((await p.textContent(".va")).startsWith("0000"), "nomor VA simulasi tampil");
  await p.check("[name=jalur][value=PELUNASAN]"); await shot("app-4-bayar"); await p.click("#bayar"); await p.waitForSelector(".kuitansi"); assert((await p.textContent(".kuitansi")).includes("Bersama pelunasan biaya haji"), "jemaah memilih jalur pembayaran");
  assert((await p.textContent(".kuitansi")).includes("KWT48-000001") && (await p.textContent(".tahapan .sudah >> nth=1")).includes("Pembayaran lunas"), "kuitansi dan status lunas tampil"); await shot("app-4-kuitansi");

  await p.goto(s.url + "/#dana"); await p.click("[data-pilih='demo.petugas-bank']"); await p.waitForSelector("#ks"); assert((await p.inputValue("#un")) === "demo.petugas-bank", "memilih peran mengisi nama akunnya"); await shot("app-5-masuk");
  await p.fill("#ks", "salah-sekali"); await p.click("form button:not([type])"); await p.waitForSelector(".salah:not(:empty)"); assert((await p.inputValue("#un")) === "demo.petugas-bank" && galat.splice(0).every((x) => x.includes("401")), "kata sandi yang salah ditolak tanpa mengosongkan isian");
  await p.fill("#ks", sandi); await p.click("form button:not([type])"); await p.waitForSelector("[data-siap]"); assert(p.url().endsWith("#dana"), "setelah masuk, halaman yang diminta terbuka");
  // Berganti peran lewat halaman pilihan. Selama sesi demo berjalan, kata sandi tidak diminta lagi, kecuali setelah menjadi pengguna tanpa akun.
  const peran = async (un, hal) => { await p.goto(s.url + "/#masuk"); await p.click(`[data-pilih='${un}']`); await p.waitForSelector("body:not(.depan) #gantiPengguna, #ks", { state: "attached" }); if (await p.locator("#ks").count()) { await p.fill("#ks", sandi); await p.click("form button:not([type])"); await p.waitForSelector("body:not(.depan) #gantiPengguna", { state: "attached" }); } await p.goto(s.url + "/#" + hal); await p.waitForLoadState("networkidle"); await p.waitForTimeout(400); };
  await p.goto(s.url + "/#dana"); await p.click("[data-siap]"); await p.click("#yakin button:not([type])"); await p.waitForSelector("[data-trf]");
  await peran("demo.otorisasi-bank", "dana"); await p.click("[data-trf]"); await p.waitForSelector("#setujuT"); await shot("app-6-setujui-transfer"); await p.click("#setujuT"); await p.click("#yakin button:not([type])"); await p.waitForSelector(".status.DITRANSFER");
  await peran("demo.keuangan-laz", "dana"); await p.click("[data-trf]"); await p.click("#terimaT"); await p.fill("#nominalT", "3.400.000"); await p.click("dialog button:not([type])"); await p.waitForSelector(".status.DITERIMA");
  assert((await p.textContent("#badan")).includes("Selisih"), "dana diterima dengan selisih yang ditandai"); await shot("app-7-dana-laz");
  await peran("demo.rekonsiliasi", "rekon"); await p.click("[data-jelas]"); await p.fill("#jelas", "Biaya transfer terpotong"); await p.click("dialog button:not([type])"); await p.waitForSelector("td:has-text('Biaya transfer')");
  await p.click("#cocokkan"); await p.waitForSelector(".temuan"); await shot("app-8-rekonsiliasi");
  await peran("demo.otorisasi-bank", "rekon"); await p.click("[data-setuju]"); await p.click("#yakin button:not([type])"); await p.waitForTimeout(400);
  await peran("demo.pimpinan-laz", "rekon"); await p.click("[data-setuju]"); await p.click("#yakin button:not([type])"); await p.waitForTimeout(400);
  await p.goto(s.url + "/#dana"); await p.click("[data-trf]"); await p.click("#sahkanT"); await p.click("#yakin button:not([type])"); await p.waitForSelector(".status.DISAHKAN");
  assert(true, "alur dana selesai sampai disahkan pimpinan LAZ");
  const simpan = "dialog button:not([type])", tutupDialog = () => p.waitForSelector("dialog[open]", { state: "detached" });
  // Peternak mendaftar sendiri, diverifikasi tiga pihak, lalu mendapat pesanan sesuai domisili jemaah.
  const hpMitra = "080012345678", keMitra = async () => { await p.goto(s.url + "/#masuk"); await p.click("[data-pilih=peternak]"); await p.waitForSelector("#hpM"); await p.fill("#hpM", hpMitra); await p.click("#kirimM"); await p.fill("#kode", await p.textContent("#kodeSimulasi")); await p.click("#cekKode"); };
  await keMitra(); await p.waitForSelector("#formM"); await p.click("#simpanM"); assert((await p.locator("[aria-invalid=true]").count()) > 10, "isian pendaftaran mitra yang kosong ditandai");
  await p.click("#contohM"); await shot("mitra-1-usaha"); await p.click("#simpanM"); await p.waitForSelector("[data-contoh=KTP]"); assert(await p.isDisabled("#kirimF button"), "pendaftaran belum bisa dikirim tanpa dokumen");
  for (const k of ["KTP", "FOTO_KANDANG"]) { await p.click(`[data-contoh=${k}]`); await p.waitForSelector(`li:has([data-dok=${k}]) .status.ok`); }
  await shot("mitra-2-dokumen"); await p.setViewportSize({ width: 390, height: 800 }); assert(await p.evaluate(() => document.documentElement.scrollWidth <= 390), "formulir mitra muat di ponsel"); await shot("mitra-3-ponsel"); await p.setViewportSize({ width: 1280, height: 900 });
  await p.fill("#mingguM", "45"); await p.check("#setujuM"); await p.click("#kirimF button"); await p.waitForSelector(".terbit:has-text('MTR-00001')"); assert((await p.textContent(".terbit")).includes("Menunggu periksa dokumen") && (await db.query("SELECT kirim_per_minggu FROM mitra")).rows[0].kirim_per_minggu === 45, "pendaftaran mitra terkirim, termasuk isian yang diubah terakhir");
  await peran("demo.koordinator", "peternak?tab=DIAJUKAN"); await p.click("button.kedua[data-mitra]"); await p.waitForSelector("dialog figure img"); await shot("mitra-4-periksa"); await p.click("#yaM"); await p.click("#yakin button:not([type])"); await tutupDialog();
  await peran("demo.dokter-hewan", "peternak?tab=DOKUMEN_SAH"); await p.click("button.kedua[data-mitra]"); await p.click("#yaM"); await p.fill("#kapM", "75"); await p.click(simpan); await tutupDialog();
  await peran("demo.penetapan", "peternak?tab=LAYAK"); await p.click("button.kedua[data-mitra]"); await p.click("#yaM"); await p.click("#yakin button:not([type])"); await tutupDialog(); await p.goto(s.url + "/#peternak"); await p.waitForSelector(".status.AKTIF"); await shot("mitra-5-database"); assert(true, "peternak menjadi mitra setelah tiga verifikasi");
  await peran("demo.perencana", "penugasan"); await shot("mitra-6-kebutuhan"); await p.click("#susunG"); await p.check("#lintasG"); await p.click(simpan); await tutupDialog(); await p.waitForSelector(".status.DIUSULKAN");
  await peran("demo.penetapan", "penugasan"); await p.click("button.kedua[data-tgs]"); await p.waitForSelector("#setujuT"); await shot("mitra-7-penugasan"); await p.click("#tutup"); await p.check("#semua"); await p.click("#setujuG"); await p.click("#yakin button:not([type])"); await p.waitForSelector("#semua", { state: "detached" });
  await keMitra(); await p.waitForSelector("[data-sanggup]"); await shot("mitra-8-pesanan"); await p.click("[data-sanggup]"); await p.click("#yakin button:not([type])"); await p.waitForSelector(".status.DISANGGUPI"); assert(true, "peternak menyanggupi pesanan yang sudah ditetapkan Kementerian");
  // Hewan sampai bukti penyembelihan sah.
  await peran("demo.koordinator", "hewan"); await p.click("#catatH"); await p.click("#contohH"); await shot("hewan-1-catat"); await p.click(simpan); await tutupDialog();
  await peran("demo.dokter-hewan", "hewan"); await p.check("#semua"); await p.click("#terbit"); await p.fill("#sksh", "SKSH/2026/001"); await p.click(simpan); await tutupDialog();
  await peran("demo.perencana", "alokasi"); await p.click("[data-susun]"); await p.click(simpan); await tutupDialog(); await p.waitForSelector(".status.DIAJUKAN");
  await peran("demo.operator", "alokasi"); await p.click("[data-ya]"); await p.click("#yakin button:not([type])"); await p.waitForSelector(".status.DISETUJUI"); await shot("hewan-2-alokasi");
  await peran("demo.rph", "hewan"); await p.click("[data-aksi=terima]"); await p.fill("#bobot", "26,2"); await p.click(simpan); await tutupDialog();
  await peran("demo.dokter-hewan", "hewan"); await p.click("[data-tab] >> text=Diterima RPH"); await p.click("[data-aksi=layak]"); await p.click(simpan); await tutupDialog();
  await peran("demo.juleha", "sembelih"); await p.click("[data-rekam]"); await p.waitForSelector("#jepret:not([disabled])"); await p.waitForSelector("#ketGps:has-text('±12')");
  assert((await p.textContent("#akibat")).includes("Belum ada foto"), "juleha diberi tahu bahwa bukti tanpa foto akan ditahan"); await p.click("#kirimB"); await tutupDialog();
  await p.click("[data-tab] >> text=Ditahan"); await p.waitForSelector("[data-lengkapi]");
  assert((await p.textContent("table")).includes("Belum ada foto"), "bukti tanpa foto masuk daftar ditahan"); await shot("hewan-3-ditahan");
  await peran("demo.rph", "dasbor"); await p.waitForSelector(".dsb .gr"); assert((await p.textContent("#badan")).includes("Tanpa foto"), "dasbor RPH menandai bukti yang ditahan");
  await peran("demo.juleha", "sembelih"); await p.click("[data-tab] >> text=Ditahan"); await p.click("[data-lengkapi]"); await p.waitForSelector("#video:visible"); await p.waitForSelector("#jepret:not([disabled])"); await p.click("#jepret"); await p.waitForSelector("#pratinjau:visible"); await shot("hewan-4-rekam"); await p.click("#kirimB"); await tutupDialog();
  await peran("demo.pengawas-mutu", "sembelih"); await p.click("button[data-ekor]:has-text('Periksa')"); await p.waitForSelector("#sahkanB");
  assert(await p.evaluate(async () => { const g = [...document.querySelectorAll("dialog figure img")]; await Promise.all(g.map((x) => x.decode())); return g.length === 1 && g[0].naturalWidth > 300; }), "foto dari kamera tampil untuk pengawas mutu"); await shot("hewan-5-periksa"); await p.click("#sahkanB"); await p.click("#yakin button:not([type])"); await tutupDialog();
  await peran("demo.rph", "hewan"); await p.click("[data-tab] >> text=Disembelih"); await p.click("[data-aksi=karkas]"); await p.fill("#karkas", "8,1"); await p.click(simpan); await tutupDialog();
  await peran("demo.pelaksana-laz", "sembelih"); await p.waitForSelector(".status.SAH"); assert(true, "pelaksana program LAZ melihat bukti yang sudah sah");
  // Paket sampai mustahik dan sertifikat.
  const bacaQr = async (l) => { const g = PNG.sync.read(await l.screenshot()); return jsQR(new Uint8ClampedArray(g.data), g.width, g.height)?.data; };
  await peran("demo.rph", "paket"); await p.click("[data-kemas]"); assert((await p.inputValue("#berat1")) === "2", "berat paket terisi dari karkas dibagi 4"); await p.click(simpan); await p.waitForSelector(".lbl"); await shot("kirim-1-label");
  const pkt = (await p.textContent(".lbl b >> nth=0")), isiLabel = await bacaQr(p.locator(".lbl .qr").first());
  assert(isiLabel === `${s.url}/#paket=${pkt}`, "QR label terbaca dan menunjuk paketnya"); await p.click("#tutup");
  await peran("demo.pelaksana-laz", "mustahik"); await p.click("#catatM"); await p.click("#contohM"); await p.click(simpan); await tutupDialog(); await p.waitForSelector("[data-titik]"); await p.click("[data-titik]"); await p.waitForSelector("dialog[open] td"); assert((await p.textContent("dialog")).includes("•"), "nama mustahik tersamar untuk akun demo"); await p.click("#tutup");
  await peran("demo.gudang", "paket"); await p.check("#semua"); await p.click("#terimaG"); await p.click("#yakin button:not([type])"); await p.waitForSelector(".kosong"); await p.goto(s.url + "/#kirim"); await p.waitForSelector("td"); await p.click("#susunS"); await shot("kirim-2-susun"); await p.click(simpan); await tutupDialog(); await p.waitForSelector("[data-batal]");
  await peran("demo.logistik", "kirim"); await p.click("[data-jalan]"); await p.fill("#hitung", "4"); await p.click(simpan); await tutupDialog();
  await p.goto(isiLabel); await p.reload(); await p.waitForSelector("#serahP"); assert((await p.textContent("dialog h2")) === pkt, "memindai label membuka paketnya"); await p.click("#serahP");
  await p.waitForSelector("#jepret:not([disabled])"); assert(await p.isDisabled("#kirimB"), "serah terima belum bisa disimpan sebelum buktinya lengkap");
  await p.click("#jepret"); await p.waitForSelector("#pratinjau:visible"); await p.waitForSelector("#ketGps:has-text('±12')"); await p.locator("#ttd").scrollIntoViewIfNeeded(); const kt = await p.locator("#ttd").boundingBox(); await p.mouse.move(kt.x + 40, kt.y + 60); await p.mouse.down(); for (let i = 1; i < 8; i++) await p.mouse.move(kt.x + 40 + i * 30, kt.y + 60 + (i % 2) * 40); await p.mouse.up(); await shot("kirim-3-serah"); await p.click("#kirimB"); await tutupDialog();
  await p.goto(s.url + "/#kirim"); for (let i = 0; i < 3; i++) { if (!(await p.isVisible("dialog[open]"))) await p.click("button[data-surat]:has-text('Serah')"); await p.click("[data-serah]"); await p.click("#fotoContoh"); await p.click("#gpsContoh"); await p.click("#ttdContoh"); await p.click("#kirimB"); await p.waitForSelector(".antar"); }
  await shot("kirim-4-surat"); await p.click("#tutup"); await p.waitForSelector(".status.SELESAI"); assert(true, "surat jalan selesai setelah 4 paket diserahkan");
  await peran("demo.pelaksana-laz", "jemaah"); await p.click("[data-dam]"); await p.click("#bukaSrt"); await p.waitForSelector("dialog .srt"); assert((await p.textContent("dialog .srt")).includes("CONTOH"), "petugas LAZ melihat sertifikat bertanda contoh"); await p.click("#tutup");
  await peran("demo.admin-laz", "akun"); await p.click("#usul"); await p.fill("#namaA", "Contoh Petugas"); await p.fill("#userA", "contoh.petugas"); await p.click("dialog button:not([type])"); await p.waitForSelector("dialog code"); await p.click("#tutup");
  await peran("demo.pimpinan-laz", "akun"); await shot("app-9-akun"); await p.click("[data-ya]"); await p.click("#yakin button:not([type])"); await p.waitForSelector("[data-ya]", { state: "detached" });
  assert(true, "akun diusulkan admin dan disetujui pimpinan");
  await peran("demo.platform", "sla"); await p.click("[data-ubah]"); await p.fill("#nilai", "2"); await p.click("dialog button:not([type])"); await p.waitForSelector("td:has-text('2 hari kerja')"); await shot("app-10-sla");
  await peran("demo.pengawas", "dasbor"); await shot("app-11-pengawas");
  await p.goto(s.url + "/#peran"); await p.waitForSelector("td"); await shot("app-12-peran");
  await p.goto(s.url + "/#audit"); await p.waitForSelector("td"); await shot("app-13-audit");
  // Dasbor tiap pihak, dengan data nyata dan data contoh.
  await p.setViewportSize({ width: 1440, height: 900 });
  for (const [un, nama] of [["demo.pengawas", "kementerian"], ["demo.petugas-bank", "bank"], ["demo.keuangan-laz", "laz"], ["demo.operator", "operator"], ["demo.rph", "rph"], ["demo.dokter-hewan", "dokter"], ["demo.logistik", "logistik"]]) {
    await peran(un, "dasbor"); await p.waitForSelector(".dsb .gr");
    const nyata = true;
    assert((await p.textContent("#judul")).includes("Dasbor Operasional") && (await p.isVisible("#tanda")) === !nyata, `dasbor ${nama} tampil${nyata ? " dengan data nyata" : " sebagai data contoh"}`); await shot("dasbor-" + nama);
    if (nyata) { await p.click(".peran label >> nth=1"); await p.waitForSelector("#tanda:visible"); await shot("dasbor-" + nama + "-contoh"); await p.click(".peran label >> nth=0"); await p.waitForSelector("#tanda", { state: "hidden" }); }
  }
  await p.setViewportSize({ width: 390, height: 800 });
  for (const [un, h] of [["demo.koordinator", "hewan"], ["demo.operator", "alokasi"], ["demo.juleha", "sembelih"], ["demo.gudang", "paket"], ["demo.logistik", "kirim"], ["demo.pelaksana-laz", "mustahik"]]) { await peran(un, h); assert(await p.evaluate(() => document.documentElement.scrollWidth <= 390), `halaman ${h} muat di ponsel`); if (h === "sembelih") { await p.click("[data-tab] >> text=Bukti sah"); await p.waitForSelector("[data-ekor]"); await p.click("[data-ekor]"); await p.waitForSelector("dialog[open] figure"); await shot("hewan-6-ponsel"); await p.click("#tutup"); } }
  for (const un of ["demo.pengawas", "demo.petugas-bank", "demo.keuangan-laz", "demo.operator", "demo.rph", "demo.logistik"]) { await peran(un, "dasbor"); await p.waitForSelector(".dsb .gr"); assert(await p.evaluate(() => document.documentElement.scrollWidth <= 390), `dasbor ${un} muat di ponsel`); if (un === "demo.keuangan-laz") await shot("dasbor-ponsel"); }
  await peran("demo.pengawas", "dana");
  for (const h of ["dana", "rekon", "sla", "peran"]) { await p.goto(s.url + "/#" + h); await p.waitForTimeout(400); assert(await p.evaluate(() => document.documentElement.scrollWidth <= 390), `halaman ${h} muat di ponsel`); if (h === "dana") await shot("app-14-ponsel"); }
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.click("#profil"); await p.click("#gantiPengguna"); await p.waitForSelector("[data-pilih][aria-current]"); await p.click("[data-pilih=jemaah]"); await p.waitForSelector("#porsi");
  await p.fill("#porsi", porsi); await p.click("#kirimOtp"); await p.fill("#kode", await p.textContent("#kodeSimulasi")); await p.click("#cekKode"); await p.waitForSelector("figure.bukti img");
  assert((await p.textContent("#isi")).includes("Eartag ET-"), "jemaah melihat eartag dan foto penyembelihannya"); await shot("hewan-7-jemaah");
  const tautan = await bacaQr(p.locator(".sertifikat .qr"));
  assert(/\/v\/[\w-]{22}$/.test(tautan ?? ""), "QR sertifikat terbaca"); await p.locator(".srt").screenshot({ path: path.join(shots, "sertifikat.png") });
  await p.evaluate(() => { document.body.dataset.cetak = "sertifikat"; }); const pdf = await p.pdf({ path: path.join(shots, "sertifikat.pdf"), preferCSSPageSize: true, printBackground: true }); await p.evaluate(() => { delete document.body.dataset.cetak; });
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(300); assert(await p.evaluate(() => document.documentElement.scrollWidth <= 390), "sertifikat muat di layar ponsel jemaah"); await shot("sertifikat-ponsel"); await p.setViewportSize({ width: 1280, height: 900 });
  assert((pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length === 1, "sertifikat tercetak di satu halaman");
  const umum = await (await browser.newContext({ viewport: { width: 390, height: 800 } })).newPage(); umum.on("pageerror", (e) => galat.push(e.message)); await umum.goto(tautan); await umum.waitForSelector(".hasil-v:not(.buruk)"); await umum.waitForLoadState("networkidle");
  const isiV = await umum.textContent("#isi"); assert(isiV.includes("CONTOH") && isiV.includes("4 dari 4 paket") && isiV.includes("•") && await umum.evaluate(() => document.documentElement.scrollWidth <= 390 && document.querySelector("figure img").naturalWidth > 300), "QR membuka bukti lengkap di ponsel, dengan nama tersamar"); await umum.screenshot({ path: path.join(shots, "verifikasi.png"), fullPage: true }); await umum.close();
  await p.goto(s.url + "/#contoh-jemaah"); await p.waitForSelector(".pn"); await shot("dasbor-jemaah"); await p.goto(s.url + "/#daftar");
  await p.setViewportSize({ width: 390, height: 800 });
  for (const h of ["daftar", "dasbor", "jemaah", "contoh-jemaah", "audit", "masuk"]) { await p.goto(s.url + "/#" + h); await p.waitForTimeout(300); assert(await p.evaluate(() => document.documentElement.scrollWidth <= 390), `halaman ${h} muat di ponsel`); }
  // Tombol Lanjutkan simulasi di rincian DAM: dari pendaftaran baru sampai sertifikat, tanpa berganti peran.
  const baru = await p.evaluate(async () => {
    const k = async (j, b) => (await fetch("/api/app" + j, b && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) })).json();
    const { kunci } = (await k("/jemaah/cari", { q: "ahmad" })).baris.find((x) => !x.terdaftar), o = await k("/otp/kirim", { kunci, hp: "0800123456" }), t = await k("/otp/cek", { otp: o.otp, kode: o.kode_simulasi });
    return (await k("/dam", { tiket: t.tiket, nik: "1111111111111111", laz_id: 1, pernyataan: true })).nomor;
  });
  await p.goto(s.url + "/#daftar=amil"); await p.waitForSelector("#porsi"); await p.goto(s.url + "/#jemaah"); await p.click(`[data-dam='${baru}']`);
  for (let i = 1; i <= 9; i++) {
    await p.click("#lanjutSim"); await p.waitForSelector(`dialog .tahapan li:nth-child(${i < 4 ? i + 1 : i + 2}).sudah`); // peternak dan hewan maju dalam satu tekanan
    if (i === 2) { assert((await p.textContent("#hasilSim")).includes("Dana diteruskan ke LAZ") && await p.evaluate(() => document.documentElement.scrollWidth <= 390 && document.querySelector("dialog").scrollWidth <= 390), "tombol Lanjutkan simulasi menyebut hasilnya dan muat di ponsel"); await p.screenshot({ path: path.join(shots, "simulasi-ponsel.png") }); await p.setViewportSize({ width: 1280, height: 900 }); }
    if (i === 5) await p.screenshot({ path: path.join(shots, "simulasi-lanjut.png") });
  }
  assert((await p.locator("dialog .tahapan li:not(.sudah)").count()) === 0 && !(await p.locator("#lanjutSim").count()), "sembilan tekanan membawa pendaftaran baru sampai sertifikat, lalu tombolnya hilang"); await p.screenshot({ path: path.join(shots, "simulasi-selesai.png") }); await p.click("#tutup");
  assert(galat.length === 0, "tanpa galat di peramban" + galat.join("; "));
  console.log("Semua uji aplikasi lulus.");
} finally { await browser.close(); await s.tutup(); await db.end(); rmSync(folder, { recursive: true, force: true }); }
