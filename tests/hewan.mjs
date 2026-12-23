// Uji hewan sampai bukti penyembelihan sah: pemisahan tugas, bukti yang ditahan otomatis, foto di disk, dan migrasi dari data tahap 4.
// Jalankan: TEST_DATABASE_URL=postgres://... npm run test:hewan
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { chmodSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { assert, benihMitra, cli, db, env, klien, kosongkan, root, server } from "./bantu.mjs";
process.env.DATA_KEY = env().DATA_KEY;
const { hashSandi, enkripsi } = createRequire(import.meta.url)("../lib/kripto.js");
const { hitungBatas } = createRequire(import.meta.url)("../lib/sla.js");
const folder = mkdtempSync(path.join(tmpdir(), "bukti-uji-")), demo = { MODE_DEMO: "1", BUKTI_DIR: folder };
// JPEG tiruan: server memeriksa tanda awal, ukuran, dan sidiknya, bukan isi gambarnya.
const jpeg = (benih, ukuran = 3000) => { const b = Buffer.alloc(ukuran, benih); b.set([0xff, 0xd8, 0xff, 0xe0]); b.write(benih, 8); return b; };
const b64 = (b) => b.toString("base64"), sha = (b) => createHash("sha256").update(b).digest("hex");
const berkasFoto = () => readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => f.name);
const GPS = { lat: -7.58, lng: 110.29, akurasi: 9 };
let s;
try {
  console.log("Migrasi dari data tahap 4");
  await kosongkan();
  await db.query("CREATE TABLE migrasi (nama text PRIMARY KEY, pada timestamptz NOT NULL DEFAULT now())");
  for (const f of ["001_awal.sql", "002_rbac_pembayaran.sql", "003_dasbor_contoh.sql"]) { await db.query(readFileSync(path.join(root, "lib/migrasi", f), "utf8")); await db.query("INSERT INTO migrasi (nama) VALUES ($1)", [f]); }
  const sandi = "sandi-demo-uji";
  await db.query("INSERT INTO pengguna (username, nama, peran, lembaga_id, sandi, demo) SELECT v.u, v.u, v.p, v.l, $1, true FROM (VALUES ('demo.platform','admin_platform',104),('demo.petugas-bank','petugas_bank',102),('demo.otorisasi-bank','pejabat_otorisasi_bank',102),('demo.keuangan-laz','keuangan_laz',1),('demo.pimpinan-laz','pimpinan_laz',1),('demo.pengawas','pengawas_kementerian',101),('demo.auditor','auditor',103),('demo.operator','pimpinan_operator',105),('demo.rph','petugas_rph',106)) v(u,p,l)", [await hashSandi(sandi)]);
  // DAM 1-6 BAZNAS dananya sah, 7 BAZNAS baru ditransfer, 8 LAZ lain dananya sah, 9 belum bayar.
  await db.query(`INSERT INTO impor (label, tahun_h, sha256, baris, tiruan) VALUES ('uji', 1446, 'x', 9, true);
    INSERT INTO jemaah (porsi, nama, tgl_lahir, alamat, kab_kota, prioritas_lansia, impor_id) SELECT '991111111' || i, 'JEMAAH RAHASIA' || i, '1960-01-01', 'JL. RAHASIA', 'KAB. TUBAN', false, 1 FROM generate_series(1, 9) i;
    INSERT INTO dam (nomor, tahun_h, jemaah_id, laz_id, nominal, nik_enc, nik_samar, hp_enc, hp_samar, kanal, didaftarkan_pada, status) SELECT 'DAM48-00000' || i, 1448, i, CASE i WHEN 8 THEN 7 ELSE 1 END, 3500000, 'x', 'x', 'x', 'x', 'jemaah', now(), CASE i WHEN 9 THEN 'MENUNGGU_PEMBAYARAN' ELSE 'DANA_DITERUSKAN' END FROM generate_series(1, 9) i;
    UPDATE musim SET nomor_terakhir = 9, transfer_terakhir = 3;
    INSERT INTO transfer (nomor, bank_id, laz_id, jumlah, nominal, status, disiapkan_oleh, diputus_oleh, diputus_pada, referensi, diterima_oleh, diterima_pada, nominal_diterima, disahkan_oleh, disahkan_pada) VALUES
      ('TRF48-00001', 102, 1, 6, 21000000, 'DISAHKAN', 2, 3, now(), 'R1', 4, now(), 21000000, 5, now()), ('TRF48-00002', 102, 1, 1, 3500000, 'DITRANSFER', 2, 3, now(), 'R2', NULL, NULL, NULL, NULL, NULL), ('TRF48-00003', 102, 7, 1, 3500000, 'DISAHKAN', 2, 3, now(), 'R3', 4, now(), 3500000, 5, now());
    INSERT INTO pembayaran (dam_id, bank_id, va, nominal, dibayar_pada, referensi, simulasi, transfer_id) SELECT i, 102, 'VA' || i, 3500000, now(), 'P' || i, true, CASE i WHEN 7 THEN 2 WHEN 8 THEN 3 ELSE 1 END FROM generate_series(1, 8) i;
    INSERT INTO transfer_rincian SELECT transfer_id, id FROM pembayaran`);
  const potret = async () => JSON.stringify((await Promise.all(["jemaah", "dam", "transfer", "pembayaran", "musim"].map((t) => db.query(`SELECT * FROM ${t} ORDER BY 1`)))).map((r) => r.rows), (k, v) => (["jalur", "penugasan_terakhir"].includes(k) ? undefined : v)); // kolom baru dari migrasi 007
  const sebelum = await potret();
  s = await server(3997, demo);
  const publik = klien(s.url), A = {};
  let r;
  for (const [k, un] of Object.entries({ koordinator: "koordinator", perencana: "perencana", operator: "operator", dokter: "dokter-hewan", rph: "rph", juleha: "juleha", mutu: "pengawas-mutu", program: "pelaksana-laz", pimpinan: "pimpinan-laz", keuangan: "keuangan-laz", pengawas: "pengawas", auditor: "auditor", bank: "petugas-bank" })) {
    A[k] = klien(s.url); r = await A[k]("/masuk", { username: "demo." + un, sandi }, { "x-real-ip": "10.1.0.1" });
    if (r.s !== 200) throw new Error("GAGAL: masuk " + un + " " + r.d.galat);
  }
  assert((await potret()) === sebelum, "data jemaah, pendaftaran, dan dana lama tidak berubah, dan akun demo baru hidup dengan kata sandi lama");

  console.log("Pendataan dan SKSH");
  await benihMitra("pengawas");
  const dasar = { mitra: "MTR-00001", jenis: "DOMBA", umur_bulan: 14 };
  const ekor = Array.from({ length: 9 }, (_, i) => ({ eartag: `et-40000${i + 1}`, bobot: "26,5" }));
  assert((await A.koordinator("/hewan", { ...dasar, ekor })).d.jumlah === 9, "beberapa hewan dicatat sekaligus");
  assert((await A.koordinator("/hewan", { ...dasar, ekor: [{ eartag: "ET-500001", bobot: 26 }, { eartag: "ET-400001", bobot: 26 }] })).s === 409 && (await db.query("SELECT 1 FROM hewan WHERE eartag = 'ET-500001'")).rowCount === 0, "eartag ganda ditolak dan tidak tersimpan sebagian");
  assert((await A.koordinator("/hewan", { ...dasar, ekor: [{ eartag: "ET 1", bobot: 26 }] })).s === 422 && (await A.koordinator("/hewan", { ...dasar, ekor: [{ eartag: "ET-500002", bobot: "abc" }] })).s === 422 && (await A.koordinator("/hewan", { ...dasar, ekor: [] })).s === 422, "isian yang salah ditolak");
  assert((await A.koordinator("/sksh", { eartag: ["ET-400001"], sehat: true, nomor: "SKSH-1" })).s === 403, "pencatat hewan tidak bisa menerbitkan SKSH");
  assert((await A.dokter("/sksh", { eartag: ["ET-400001"], sehat: true })).s === 422 && (await A.dokter("/sksh", { eartag: ["ET-400009"], sehat: false })).s === 422, "SKSH wajib bernomor dan penolakan wajib beralasan");
  await A.dokter("/sksh", { eartag: ekor.slice(0, 8).map((x) => x.eartag), sehat: true, nomor: "SKSH/01" }); await A.dokter("/sksh", { eartag: ["ET-400009"], sehat: false, alasan: "gejala sakit mata" });
  assert((await A.dokter("/sksh", { eartag: ["ET-400001"], sehat: true, nomor: "SKSH/02" })).s === 409, "SKSH tidak bisa terbit dua kali");

  console.log("Alokasi ke nomor DAM");
  const hariIni = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10), pesan = { laz_id: 1, rph_id: 106, jumlah: 5, jadwal: hariIni };
  r = (await A.perencana("/batch")).d;
  assert(r.stok_sehat === 8 && JSON.stringify(r.siap.map((x) => [x.laz_id, x.jumlah])) === "[[1,6],[7,1]]", "hanya DAM yang dananya sudah disahkan LAZ yang siap dialokasikan");
  assert((await A.perencana("/batch", { ...pesan, jumlah: 7 })).s === 409 && (await A.perencana("/batch", { ...pesan, jadwal: "2020-01-01" })).s === 422 && (await A.perencana("/batch", { ...pesan, jadwal: "2027-02-31" })).s === 422 && (await A.perencana("/batch", { ...pesan, rph_id: 105 })).s === 422, "jumlah, jadwal, dan RPH diperiksa");
  const dua = await Promise.all([1, 2].map(() => A.perencana("/batch", pesan)));
  assert(dua.map((x) => x.s).sort().join() === "201,409", "alokasi bersamaan tidak memakai nomor DAM yang sama");
  const B1 = dua.find((x) => x.s === 201).d.nomor;
  assert(/^RPHSIM-\d{6}-01$/.test(B1), "nomor batch memuat RPH dan tanggal");
  assert((await A.perencana(`/batch/${B1}/putus`, { setuju: true })).s === 403 && await db.query("UPDATE batch SET status = 'DISETUJUI', diputus_oleh = disusun_oleh").then(() => false, () => true), "penyusun tidak bisa menyetujui alokasinya, juga di database");
  assert((await A.rph("/batch")).d.batch.length === 0 && (await A.rph("/hewan")).d.total === 0 && (await A.rph("/hewan/ET-400001")).s === 404, "RPH belum melihat alokasi yang belum disetujui");
  assert((await A.operator(`/batch/${B1}/putus`, { setuju: false })).s === 422 && (await A.operator(`/batch/${B1}/putus`, { setuju: false, alasan: "ganti jadwal" })).s === 200 && (await A.perencana("/batch")).d.stok_sehat === 8, "alokasi yang ditolak mengembalikan hewan dan nomor DAM");
  const B2 = (await A.perencana("/batch", pesan)).d.nomor;
  assert((await A.operator(`/batch/${B2}/putus`, { setuju: true })).s === 200 && (await A.operator(`/batch/${B2}/putus`, { setuju: true })).s === 409, "alokasi disetujui sekali");
  const taut = (await db.query("SELECT h.eartag, d.nomor, d.status FROM hewan h JOIN dam d ON d.id = h.dam_id ORDER BY h.eartag")).rows;
  assert(taut.length === 5 && taut[0].nomor === "DAM48-000001" && taut.every((x) => x.status === "HEWAN_DIALOKASIKAN"), "eartag tertaut ke nomor DAM sesuai urutan pendaftaran");

  console.log("Penerimaan di RPH");
  const E = taut.map((x) => x.eartag);
  assert((await A.juleha(`/hewan/${E[0]}/sembelih`, {})).s === 409 && (await A.dokter(`/hewan/${E[0]}/antemortem`, { layak: true })).s === 409, "hewan yang belum diterima dan diperiksa tidak bisa disembelih");
  for (const [i, bobot] of ["26,4", "24,9", "27", "26", "25"].entries()) await A.rph(`/hewan/${E[i]}/terima`, { bobot });
  assert((await A.dokter(`/hewan/${E[1]}/antemortem`, { layak: true })).s === 409, "hewan di bawah 25 kg tidak bisa dinyatakan layak");
  assert((await A.dokter(`/hewan/${E[1]}/antemortem`, { layak: false, alasan: "bobot kurang dari standar" })).s === 200 && (await publik("/dam/DAM48-000002")).d.dam.status === "DANA_DITERUSKAN" && (await A.perencana("/batch")).d.siap[0].jumlah === 2, "nomor DAM dari hewan yang ditolak kembali menunggu pengganti");
  for (const i of [0, 2, 3, 4]) await A.dokter(`/hewan/${E[i]}/antemortem`, { layak: true });

  console.log("Bukti penyembelihan");
  const f1 = jpeg("satu"), f2 = jpeg("dua"), f3 = jpeg("tiga");
  assert((await A.juleha(`/hewan/${E[0]}/sembelih`, { foto: b64(Buffer.from("bukan gambar".repeat(200))), lokasi: GPS })).s === 422 && (await A.juleha(`/hewan/${E[0]}/sembelih`, { foto: b64(jpeg("x", 1048577)), lokasi: GPS })).s === 413 && (await A.juleha(`/hewan/${E[0]}/sembelih`, { foto: "x".repeat(2e6) })).s === 413, "berkas selain JPEG dan foto terlalu besar ditolak");
  assert((await A.juleha(`/hewan/${E[0]}/sembelih`, { lokasi: { lat: 200, lng: 0, akurasi: 1 } })).s === 422, "koordinat yang mustahil ditolak");
  r = await Promise.all([1, 2].map(() => A.juleha(`/hewan/${E[0]}/sembelih`, { foto: b64(f1), lokasi: GPS, waktu_perangkat: new Date().toISOString() })));
  assert(r.map((x) => x.s).sort().join() === "201,409" && r.find((x) => x.s === 201).d.status === "MENUNGGU", "bukti lengkap menunggu pengesahan dan hanya tercatat sekali");
  assert(berkasFoto().join() === sha(f1) + ".jpg", "foto tersimpan di disk dengan nama sidiknya");
  r = await A.juleha(`/hewan/${E[2]}/sembelih`, { foto: b64(f1), lokasi: GPS });
  assert(r.s === 409 && (await A.juleha("/hewan/" + E[2])).d.hewan.status === "LAYAK" && existsSync(path.join(folder, sha(f1).slice(0, 2), sha(f1) + ".jpg")), "foto yang sama tidak bisa dipakai untuk hewan lain, dan foto aslinya tetap ada");
  r = await A.juleha(`/hewan/${E[2]}/sembelih`, { foto: b64(f2) });
  assert(r.d.status === "DITAHAN" && r.d.kurang.join() === "GPS", "bukti tanpa GPS otomatis ditahan");
  assert((await A.juleha(`/hewan/${E[3]}/sembelih`, { lokasi: { ...GPS, akurasi: 4000 } })).d.kurang.join() === "FOTO,GPS", "tanpa foto dan GPS yang terlalu kasar juga ditahan");
  assert((await A.mutu(`/hewan/${E[2]}/putus-bukti`, { sah: true })).s === 409 && await db.query("UPDATE penyembelihan SET status = 'SAH', diperiksa_oleh = 1 WHERE cardinality(kurang) > 0").then(() => false, () => true), "bukti yang ditahan tidak bisa disahkan, juga di database");
  assert((await publik("/dam/DAM48-000003")).d.dam.status === "HEWAN_DIALOKASIKAN", "DAM belum berstatus disembelih selama buktinya ditahan");
  assert((await A.juleha(`/hewan/${E[2]}/bukti`, { lokasi: GPS })).d.status === "MENUNGGU", "bukti yang dilengkapi lanjut ke pengesahan");
  assert((await A.juleha(`/hewan/${E[2]}/putus-bukti`, { sah: true })).s === 403 && await db.query("UPDATE penyembelihan SET status = 'SAH', diperiksa_oleh = juleha_id WHERE status = 'MENUNGGU'").then(() => false, () => true), "juleha tidak bisa mengesahkan buktinya sendiri, juga di database");
  assert((await A.mutu(`/hewan/${E[2]}/putus-bukti`, { sah: false })).s === 422 && (await A.mutu(`/hewan/${E[2]}/putus-bukti`, { sah: false, alasan: "eartag tidak terlihat" })).s === 200, "pengembalian wajib beralasan");
  r = await A.juleha(`/hewan/${E[2]}/bukti`, { foto: b64(f3) });
  assert(r.d.status === "DITAHAN" && r.d.kurang.join() === "GPS", "bukti yang dikembalikan harus diambil ulang lengkap");
  await A.juleha(`/hewan/${E[2]}/bukti`, { lokasi: GPS });
  assert((await A.mutu(`/hewan/${E[0]}/putus-bukti`, { sah: true })).s === 200 && (await A.mutu(`/hewan/${E[2]}/putus-bukti`, { sah: true })).s === 200 && (await publik("/dam/DAM48-000001")).d.dam.status === "DISEMBELIH", "setelah disahkan, DAM berstatus disembelih");
  assert((await A.juleha(`/hewan/${E[0]}/bukti`, { lokasi: GPS })).s === 409, "bukti sah tidak bisa ditambah lagi");
  assert(await db.query("UPDATE bukti SET lat = 0").then(() => false, () => true) && await db.query("DELETE FROM bukti").then(() => false, () => true), "database menolak perubahan dan penghapusan bukti");
  assert((await A.rph(`/hewan/${E[0]}/karkas`, { kg: "30" })).s === 422 && (await A.rph(`/hewan/${E[0]}/karkas`, { kg: "8,1" })).s === 200 && (await A.rph(`/hewan/${E[0]}/karkas`, { kg: 9 })).s === 409, "karkas ditimbang sekali dan masuk akal");

  console.log("Foto");
  r = (await A.program("/hewan/" + E[0])).d;
  const unduh = (u) => fetch(s.url + u), f = await unduh(r.kiriman[0].foto);
  assert(f.status === 200 && f.headers.get("content-type") === "image/jpeg" && f.headers.get("cache-control").includes("no-store") && Buffer.from(await f.arrayBuffer()).equals(f1), "foto bisa dibuka lewat tautan berumur pendek");
  assert((await unduh("/api/app/foto?k=salah")).status === 410 && (await unduh("/api/app/foto")).status === 410 && (await unduh(`/data/bukti/${sha(f1)}.jpg`)).status === 404, "tanpa tautan yang sah, foto tertutup");
  const letak = path.join(folder, sha(f1).slice(0, 2), sha(f1) + ".jpg");
  chmodSync(letak, 0o640); writeFileSync(letak, jpeg("palsu"));
  assert((await unduh(r.kiriman[0].foto)).status === 409, "foto yang diganti di disk terdeteksi");
  writeFileSync(letak, f1);
  const jumlahFoto = berkasFoto().length;
  await db.query("ALTER TABLE hewan ADD CONSTRAINT uji_gagal CHECK (eartag <> 'ET-400005' OR status <> 'DISEMBELIH')");
  assert((await A.juleha(`/hewan/${E[4]}/sembelih`, { foto: b64(jpeg("batal")), lokasi: GPS })).s === 500 && berkasFoto().length === jumlahFoto, "transaksi yang gagal tidak meninggalkan berkas foto");
  await db.query("ALTER TABLE hewan DROP CONSTRAINT uji_gagal");

  console.log("Cakupan dan data pribadi");
  await db.query("INSERT INTO lembaga (id, jenis, kode, nama) VALUES (198, 'RPH', 'RPHLAIN', 'RPH lain'), (197, 'OPERATOR', 'OPLAIN', 'Operator lain')");
  const akunBaru = async (un, p) => { const m = cli("buat-pengguna.js", [un, p, un], demo).teks.match(/Kata sandi\s+: (\S+)/); const k = klien(s.url); await k("/masuk", { username: un, sandi: m[1] }); return k; };
  const lain = await akunBaru("rph.lain", "juleha:RPHLAIN"), opLain = await akunBaru("op.lain", "pimpinan_operator:OPLAIN"), lazLain = await akunBaru("laz.lain", "pelaksana_program:BMH");
  assert((await lain("/hewan")).d.total === 0 && (await lain("/hewan/" + E[4])).s === 404 && (await lain(`/hewan/${E[4]}/sembelih`, { foto: b64(jpeg("lain")), lokasi: GPS })).s === 404, "RPH lain tidak melihat dan tidak bisa mencatat hewan ini");
  assert((await opLain("/hewan")).d.total === 0 && (await opLain("/batch")).d.batch.length === 0 && (await opLain(`/batch/${B2}/putus`, { setuju: true })).s === 404 && (await opLain("/audit")).d.baris.every((a) => a.aktor === "op.lain"), "operator lain terpisah, termasuk jejak auditnya");
  assert((await lazLain("/hewan")).d.total === 0 && (await lazLain("/hewan/" + E[0])).s === 404 && (await A.program("/hewan?laz=7")).d.total === 5, "LAZ hanya melihat hewannya sendiri");
  assert((await A.bank("/hewan")).s === 403 && (await A.keuangan("/hewan/" + E[0])).s === 403 && (await publik("/hewan")).s === 403 && (await publik("/pelaksanaan")).s === 403 && (await publik("/batch")).s === 403, "peran di luar pelaksanaan tidak bisa membuka hewan dan bukti");
  assert(!JSON.stringify((await A.bank("/dam/DAM48-000001")).d.dam).includes("ET-4") && !JSON.stringify((await publik("/dam/DAM48-000001")).d).includes("/foto?"), "bank tidak menerima data hewan dan pengunjung tanpa akun tidak menerima foto");
  const rahasia = ["RAHASIA", "9911111111", "1960-01-01", "TUBAN"]; const bocor = [];
  for (const k of ["koordinator", "perencana", "operator", "dokter", "rph", "juleha", "mutu"]) {
    for (const jalur of ["/hewan", "/hewan/" + E[0], "/batch", "/pelaksanaan", "/audit", "/sla"]) { const t = JSON.stringify((await A[k](jalur)).d); if (rahasia.some((x) => t.includes(x))) bocor.push(k + jalur); }
    if ((await A[k]("/dam")).s !== 403 || (await A[k]("/ringkasan")).s !== 403 || (await A[k]("/dam/DAM48-000001")).s !== 403) bocor.push(k + " /dam");
  }
  assert(!bocor.length, "operator, dokter hewan, dan RPH tidak menerima data jemaah " + bocor.join("; "));

  console.log("Dasbor, jemaah, dan SLA");
  r = (await A.rph("/pelaksanaan")).d;
  assert(r.hari_ini.diterima === 5 && r.hari_ini.layak === 4 && r.hari_ini.ditolak === 1 && r.total.ditolak_bobot === 1 && r.total.disembelih === 3 && r.total.sah === 2 && r.total.ditahan === 1 && r.hari_ini.rata_karkas === 8.1 && r.per_jam.reduce((a, x) => a + x.n, 0) === 3 && r.terbaru.length === 3, "angka dasbor RPH sesuai kejadiannya");
  r = (await A.operator("/pelaksanaan")).d;
  assert(r.total.terdaftar === 9 && r.total.tidak_sehat === 1 && r.total.sksh === 8 && r.total.stok === 3 && r.per_rph[0].dialokasikan === 5 && r.tahan[0].tanpa_foto === 1, "angka dasbor operator sesuai kejadiannya");
  r = (await A.pengawas("/ringkasan")).d;
  assert(r.disembelih === 3 && r.bukti_sah === 2 && r.dialokasikan === 4 && r.per_laz.find((l) => l.nama.includes("BAZNAS")).disembelih === 3, "ringkasan nasional memuat penyembelihan");
  await db.query("UPDATE dam SET hp_enc = $1 WHERE id IN (1, 4)", [enkripsi("0800123456")]);
  const buka = async (porsi) => { const c = (await publik("/jemaah/cari", { q: porsi })).d.baris[0].kunci, o = (await publik("/otp/kirim", { kunci: c })).d; return (await publik("/otp/cek", { otp: o.otp, kode: o.kode_simulasi })).d.dam; };
  r = await buka("9911111111");
  assert(r.hewan.eartag === E[0] && r.hewan.foto.length === 1 && (await unduh(r.hewan.foto[0])).status === 200, "jemaah melihat eartag dan foto hewannya setelah OTP");
  r = await buka("9911111114");
  assert(r.hewan.bukti === "DITAHAN" && !r.hewan.foto, "foto yang belum sah tidak ditampilkan ke jemaah");
  assert(hitungBatas({ satuan: "JAM", nilai: 8 }, new Date(0)).getTime() === 8 * 3600e3, "target dalam jam dihitung benar");
  r = Object.fromEntries((await A.pengawas("/sla")).d.target.map((t) => [t.kode, t]));
  assert(r.SKSH.tepat === 9 && r.PENGESAHAN_BUKTI.tepat === 3 && r.PENGESAHAN_BUKTI.berjalan === 0 && r.PERBAIKAN_BUKTI.tepat === 2 && r.PERBAIKAN_BUKTI.berjalan === 1, "jam SLA hewan dan bukti mulai dan berhenti sendiri");
  assert((await A.dokter("/sla")).d.target.find((t) => t.kode === "PERBAIKAN_BUKTI").berjalan === 0, "dokter hewan hanya melihat SLA miliknya");

  console.log("Jejak audit");
  assert((await A.auditor("/audit/verifikasi")).d.utuh, "rantai tetap utuh");
  const semua = (await db.query("SELECT isi FROM audit ORDER BY no")).rows.map((x) => JSON.parse(x.isi)), teks = JSON.stringify(semua);
  r = semua.find((x) => x.aksi === "PENYEMBELIHAN_DICATAT" && x.objek === E[0]);
  assert(r.data.sha256 === sha(f1) && r.data.gps.join() === "-7.58,110.29,9" && r.dam === "DAM48-000001" && r.peran === "juleha" && r.lembaga === 106, "catatan penyembelihan memuat sidik foto, GPS, dan pelakunya");
  assert(!rahasia.some((x) => teks.includes(x)) && !["eartag tidak terlihat", "bobot kurang dari", "gejala sakit", "Peternakan Uji"].some((x) => teks.includes(x)), "tanpa data pribadi dan tanpa alasan bebas");
  assert((await publik("/audit")).d.baris.every((a) => a.dam && !a.data.gps), "pengunjung tanpa akun tidak melihat koordinat bukti");
  await s.tutup();

  s = await server(3998, { BUKTI_DIR: folder });
  const jul = klien(s.url), sandiJul = cli("buat-pengguna.js", ["asli.juleha", "juleha:RPHSIM", "Juleha"]).teks.match(/Kata sandi\s+: (\S+)/)[1];
  await jul("/masuk", { username: "asli.juleha", sandi: sandiJul });
  assert((await jul(`/hewan/${E[4]}/sembelih`, { foto: b64(jpeg("contoh")), lokasi: GPS, contoh: true })).s === 422, "foto contoh ditolak di luar mode demo");
  assert((await jul(`/hewan/${E[4]}/sembelih`, { foto: b64(jpeg("asli")), lokasi: GPS })).s === 201, "bukti sungguhan tetap diterima");
  console.log("Semua uji hewan dan penyembelihan lulus.");
} finally { await s?.tutup(); await db.end(); rmSync(folder, { recursive: true, force: true }); }
process.exit(0);
