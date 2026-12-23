// Uji paket sampai sertifikat: pemisahan tugas, bukti serah terima, kerahasiaan mustahik, QR, dan migrasi dari data tahap 5.
// Jalankan: TEST_DATABASE_URL=postgres://... npm run test:distribusi
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { assert, cli, db, env, klien, kosongkan, root, server } from "./bantu.mjs";
process.env.DATA_KEY = env().DATA_KEY;
const { hashSandi, enkripsi } = createRequire(import.meta.url)("../lib/kripto.js");
const folder = mkdtempSync(path.join(tmpdir(), "bukti-uji-")), demo = { MODE_DEMO: "1", BUKTI_DIR: folder, URL_PUBLIK: "https://contoh.test/" };
const jpeg = (benih, ukuran = 3000) => { const b = Buffer.alloc(ukuran, benih); b.set([0xff, 0xd8, 0xff, 0xe0]); b.write(benih, 8); return b; };
const b64 = (b) => b.toString("base64"), sha = (b) => createHash("sha256").update(b).digest("hex");
const GPS = { lat: -7.0812, lng: 110.9155, akurasi: 9 }, gagalDb = (sql) => db.query(sql).then(() => false, () => true);
const bukti = (x) => ({ foto: b64(jpeg("foto" + x)), ttd: b64(jpeg("ttd" + x)), lokasi: GPS });
let s;
try {
  console.log("Migrasi dari data tahap 5");
  await kosongkan();
  await db.query("CREATE TABLE migrasi (nama text PRIMARY KEY, pada timestamptz NOT NULL DEFAULT now())");
  for (const f of readdirSync(path.join(root, "lib/migrasi")).sort().filter((x) => x < "005")) { await db.query(readFileSync(path.join(root, "lib/migrasi", f), "utf8")); await db.query("INSERT INTO migrasi (nama) VALUES ($1)", [f]); }
  const sandi = "sandi-demo-uji";
  const akun = [["platform", "admin_platform", 104], ["pelaksana-laz", "pelaksana_program", 1], ["pimpinan-laz", "pimpinan_laz", 1], ["pengawas", "pengawas_kementerian", 101], ["auditor", "auditor", 103], ["operator", "pimpinan_operator", 105], ["perencana", "perencana_operator", 105], ["koordinator", "koordinator_wilayah", 105], ["dokter-hewan", "dokter_hewan", 108], ["rph", "petugas_rph", 106], ["juleha", "juleha", 106], ["pengawas-mutu", "pengawas_mutu_rph", 106], ["logistik", "petugas_pengiriman", 107], ["petugas-bank", "petugas_bank", 102]];
  const hash = await hashSandi(sandi);
  for (const [u, p, l] of akun) await db.query("INSERT INTO pengguna (username, nama, peran, lembaga_id, sandi, demo) VALUES ($1, $1, $2, $3, $4, true)", ["demo." + u, p, l, hash]);
  // DAM 1-3 BAZNAS: bukti sah dan karkas ditimbang. DAM 4: karkas belum ditimbang. DAM 5: bukti belum sah. DAM 6: BMH, siap dikemas.
  const id = async (u) => (await db.query("SELECT id FROM pengguna WHERE username = $1", ["demo." + u])).rows[0].id;
  const [perencana, operator, koordinator, dokter, juleha, mutu] = await Promise.all(["perencana", "operator", "koordinator", "dokter-hewan", "juleha", "pengawas-mutu"].map(id));
  await db.query(`INSERT INTO impor (label, tahun_h, sha256, baris, tiruan) VALUES ('uji', 1446, 'x', 6, true);
    INSERT INTO jemaah (porsi, nama, tgl_lahir, alamat, kab_kota, prioritas_lansia, impor_id) SELECT '991111111' || i, 'JEMAAH RAHASIA' || i, '1960-01-01', 'JL. RAHASIA', 'KAB. TUBAN', false, 1 FROM generate_series(1, 6) i;
    INSERT INTO dam (nomor, tahun_h, jemaah_id, laz_id, nominal, nik_enc, nik_samar, hp_enc, hp_samar, kanal, didaftarkan_pada, status) SELECT 'DAM48-00000' || i, 1448, i, CASE i WHEN 6 THEN 7 ELSE 1 END, 3500000, 'x', 'x', '${enkripsi("0800123456")}', 'x', 'jemaah', now(), CASE i WHEN 5 THEN 'HEWAN_DIALOKASIKAN' ELSE 'DISEMBELIH' END FROM generate_series(1, 6) i;
    UPDATE musim SET nomor_terakhir = 6;
    INSERT INTO pembayaran (dam_id, bank_id, va, nominal, dibayar_pada, referensi, simulasi) SELECT i, 102, 'VA' || i, 3500000, now(), 'P' || i, true FROM generate_series(1, 6) i;
    INSERT INTO batch (nomor, operator_id, rph_id, laz_id, jadwal, jumlah, status, disusun_oleh, diputus_oleh, diputus_pada) VALUES ('B-01', 105, 106, 1, now(), 5, 'DISETUJUI', ${perencana}, ${operator}, now()), ('B-02', 105, 106, 7, now(), 1, 'DISETUJUI', ${perencana}, ${operator}, now());
    INSERT INTO hewan (eartag, operator_id, jenis, umur_bulan, bobot_awal, asal_nama, asal_daerah, status, dicatat_oleh, sksh_nomor, sksh_oleh, sksh_pada, batch_id, dam_id, bobot_terima, diterima_pada, antemortem_pada, karkas_kg, karkas_pada)
      SELECT 'ET-10000' || i, 105, 'DOMBA', 14, 26, 'Peternakan Uji', 'Kab. Magelang', 'DISEMBELIH', ${koordinator}, 'S1', ${dokter}, now(), CASE i WHEN 6 THEN 2 ELSE 1 END, i, 26.4, now(), now(), CASE i WHEN 4 THEN NULL ELSE 8.1 END, now() FROM generate_series(1, 6) i;
    INSERT INTO penyembelihan (hewan_id, dam_id, rph_id, juleha_id, status, kurang, diperiksa_oleh, diperiksa_pada) SELECT i, i, 106, ${juleha}, CASE i WHEN 5 THEN 'MENUNGGU' ELSE 'SAH' END, '{}', CASE i WHEN 5 THEN NULL ELSE ${mutu} END, now() FROM generate_series(1, 6) i;`);
  for (let i = 1; i <= 6; i++) {
    const f = jpeg("sembelih" + i); mkdirSync(path.join(folder, sha(f).slice(0, 2)), { recursive: true }); writeFileSync(path.join(folder, sha(f).slice(0, 2), sha(f) + ".jpg"), f);
    await db.query("INSERT INTO bukti (penyembelihan_id, sha256, ukuran, lat, lng, akurasi_m, oleh) VALUES ($1,$2,3000,-7.58,110.29,9,$3)", [i, sha(f), juleha]);
  }
  const potret = async () => JSON.stringify((await Promise.all(["jemaah", "dam", "pembayaran", "hewan", "penyembelihan", "bukti", "batch", "musim"].map((t) => db.query(`SELECT * FROM ${t} ORDER BY 1`)))).map((r) => r.rows), (k, v) => (["luring", "jalur", "mitra_id", "penugasan_terakhir"].includes(k) ? undefined : v)); // kolom baru dari migrasi 006 dan 007
  const sebelum = await potret();
  s = await server(3993, demo);
  const publik = klien(s.url), A = {};
  let r;
  for (const [k, un] of Object.entries({ program: "pelaksana-laz", pimpinan: "pimpinan-laz", pengawas: "pengawas", auditor: "auditor", operator: "operator", rph: "rph", mutu: "pengawas-mutu", gudang: "gudang", kirim: "logistik", bank: "petugas-bank" })) {
    A[k] = klien(s.url); r = await A[k]("/masuk", { username: "demo." + un, sandi }, { "x-real-ip": "10.2.0.1" });
    if (r.s !== 200) throw new Error("GAGAL: masuk " + un + " " + r.d.galat);
  }
  assert((await potret()) === sebelum, "data tahap 1-5 tidak berubah, dan akun petugas gudang hidup dengan kata sandi lama");

  console.log("Pengemasan");
  r = (await A.rph("/paket")).d;
  assert(r.siap.map((x) => x.eartag).sort().join() === "ET-100001,ET-100002,ET-100003,ET-100006", "hanya hewan berbukti sah dan berkarkas yang siap dikemas");
  const isi = { berat: ["2,0", "2,0", "2,0", "2,0"] };
  assert((await A.rph("/hewan/ET-100005/kemas", isi)).s === 409 && (await A.rph("/hewan/ET-100004/kemas", isi)).s === 409, "bukti belum sah dan karkas belum ditimbang ditolak");
  assert((await A.rph("/hewan/ET-100001/kemas", { berat: [2, 2, 2] })).s === 422 && (await A.rph("/hewan/ET-100001/kemas", { berat: [3, 2, 2, 2] })).s === 422, "harus 4 paket dan tidak melebihi karkasnya");
  r = await Promise.all([1, 2].map(() => A.rph("/hewan/ET-100001/kemas", isi)));
  assert(r.map((x) => x.s).sort().join() === "201,409", "satu hewan hanya dikemas sekali walau bersamaan");
  for (const e of ["ET-100002", "ET-100003", "ET-100006"]) await A.rph(`/hewan/${e}/kemas`, isi);
  r = (await A.rph("/hewan/ET-100001/label")).d.paket;
  assert(r.length === 4 && r[0].nomor === "PKT48-000001-1" && r[0].qr.n > 20, "empat label ber-QR siap dicetak");

  console.log("Gudang dan mustahik");
  const P = (d, i) => `PKT48-00000${d}-${i}`, empat = (d) => [1, 2, 3, 4].map((i) => P(d, i));
  assert((await A.rph("/paket/masuk", { nomor: empat(1) })).s === 403, "pengemas tidak bisa menerima paketnya di gudang");
  assert((await A.gudang("/paket/masuk", { nomor: [...empat(1), ...empat(2), ...empat(6)] })).d.jumlah === 12 && (await A.gudang("/paket/masuk", { nomor: empat(1) })).s === 409, "paket masuk gudang sekali");
  const orang = (a, k) => Array.from({ length: k }, (_, i) => ({ nama: `Mustahik Tertutup${a + i}`, alamat: `Gang Tertutup ${a + i}` }));
  const T = { titik: "Balai Desa Uji", desa: "Desa Uji", kab_kota: "Kab. Grobogan" };
  assert((await A.program("/titik", { ...T, mustahik: orang(1, 6) })).s === 201 && (await A.program("/titik", { ...T, mustahik: orang(1, 1) })).s === 409, "mustahik dicatat dan tidak bisa ganda");
  r = (await db.query("SELECT nama_enc, alamat_enc FROM mustahik")).rows;
  assert(!JSON.stringify(r).includes("Tertutup"), "nama dan alamat mustahik terenkripsi di database");
  const titik = (await A.gudang("/surat")).d;
  assert(titik.titik[0].menunggu === 6 && titik.stok.find((x) => x.laz_id === 1).n === 8, "gudang melihat jumlah mustahik dan stok, tanpa identitas");
  const pesan = { titik_id: titik.titik[0].id, petugas_id: titik.petugas[0].id, jumlah: 6 };
  assert((await A.gudang("/surat", { ...pesan, jumlah: 7 })).s === 409 && (await A.gudang("/surat", { ...pesan, petugas_id: 1 })).s === 422, "jumlah dan petugas surat jalan diperiksa");
  r = await Promise.all([1, 2].map(() => A.gudang("/surat", pesan)));
  assert(r.map((x) => x.s).sort().join() === "201,409", "mustahik yang sama tidak masuk dua surat jalan");
  let J = r.find((x) => x.s === 201).d.nomor;
  assert((await A.gudang(`/surat/${J}/batal`, {})).s === 200 && (await A.gudang("/surat")).d.titik[0].menunggu === 6 && (await A.gudang("/surat")).d.stok.find((x) => x.laz_id === 1).n === 8, "surat yang dibatalkan mengembalikan paket dan mustahiknya");
  J = (await A.gudang("/surat", pesan)).d.nomor;
  assert(J === "SJ48-00002", "nomor surat jalan urut");
  assert((await A.kirim(`/paket/${P(1, 1)}/serah`, bukti("dini"))).s === 409, "paket belum bisa diserahkan sebelum truk berangkat");
  assert((await A.kirim(`/surat/${J}/berangkat`, { jumlah: 5 })).s === 409 && (await A.gudang(`/surat/${J}/berangkat`, { jumlah: 6 })).s === 403 && (await A.kirim(`/surat/${J}/berangkat`, { jumlah: 6 })).s === 200, "petugas pengiriman menghitung ulang sebelum berangkat");
  assert((await A.gudang(`/surat/${J}/batal`, {})).s === 409, "surat yang sudah berangkat tidak bisa dibatalkan");

  console.log("Serah terima");
  const satu = `/paket/${P(1, 1)}/serah`;
  assert((await A.kirim(satu, { ...bukti("a"), foto: undefined })).s === 422 && (await A.kirim(satu, { ...bukti("a"), ttd: undefined })).s === 422 && (await A.kirim(satu, { ...bukti("a"), lokasi: undefined })).s === 422 && (await A.kirim(satu, { ...bukti("a"), lokasi: { ...GPS, akurasi: 4000 } })).s === 422, "tanpa foto, tanda tangan, atau GPS yang tepat, serah terima ditolak");
  assert((await A.kirim(satu, { ...bukti("a"), foto: b64(jpeg("sembelih1")) })).s === 409, "foto penyembelihan tidak bisa dipakai lagi untuk serah terima");
  r = await Promise.all([1, 2].map((i) => A.kirim(satu, bukti("satu" + i))));
  assert(r.map((x) => x.s).sort().join() === "201,409", "satu paket diserahkan sekali");
  const berkas = () => readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).length, awal = berkas();
  assert((await A.kirim(`/paket/${P(1, 2)}/serah`, { ...bukti("dua"), ttd: b64(jpeg("ttdsatu" + (r[0].s === 201 ? 1 : 2))) })).s === 409 && berkas() === awal, "tanda tangan tidak bisa dipakai dua kali, dan berkas yang batal tidak tertinggal");
  await A.kirim(`/paket/${P(1, 2)}/serah`, bukti("dua"));
  assert((await publik("/dam/DAM48-000001")).d.dam.status === "DISEMBELIH" && (await db.query("SELECT 1 FROM sertifikat")).rowCount === 0, "sertifikat belum terbit sebelum semua paket selesai");
  r = await Promise.all([3, 4].map((i) => A.kirim(`/paket/${P(1, i)}/serah`, bukti("akhir" + i))));
  assert(r.every((x) => x.s === 201) && (await db.query("SELECT 1 FROM sertifikat")).rowCount === 1 && (await publik("/dam/DAM48-000001")).d.dam.status === "DAGING_DISALURKAN", "dua paket terakhir yang bersamaan menerbitkan tepat satu sertifikat");
  assert(await gagalDb("UPDATE serah_terima SET lat = 0") && await gagalDb("DELETE FROM serah_terima"), "database menolak perubahan bukti serah terima");

  console.log("Selisih paket");
  assert((await A.kirim(`/paket/${P(2, 1)}/lapor`, { sebab: "HILANG" })).s === 422 && (await A.kirim(`/paket/${P(2, 1)}/lapor`, { sebab: "HILANG", alasan: "terjatuh di jalan" })).s === 200, "laporan wajib berpenjelasan");
  assert((await A.kirim(`/paket/${P(2, 2)}/lapor`, { sebab: "KEMBALI", alasan: "penerima pindah" })).s === 200 && (await A.kirim("/surat")).d.surat.find((x) => x.nomor === J).status === "SELESAI", "surat jalan selesai setelah semua paketnya jelas");
  assert((await A.gudang("/surat")).d.titik[0].menunggu === 2, "mustahik yang belum menerima kembali menunggu");
  await A.gudang("/paket/masuk", { nomor: [P(2, 2)] });
  const J2 = (await A.gudang("/surat", { ...pesan, jumlah: 2 })).d.nomor; await A.kirim(`/surat/${J2}/berangkat`, { jumlah: 2 });
  await A.program("/titik", { ...T, mustahik: orang(20, 1) });
  const J3 = (await A.gudang("/surat", { ...pesan, jumlah: 1 })).d.nomor; await A.kirim(`/surat/${J3}/berangkat`, { jumlah: 1 });
  for (const i of [2, 3, 4]) if ((await A.kirim(`/paket/${P(2, i)}/serah`, bukti("lagi" + i))).s !== 201) throw new Error("GAGAL: serah " + i);
  assert((await db.query("SELECT 1 FROM sertifikat")).rowCount === 1, "sertifikat menunggu keputusan LAZ atas paket yang hilang");
  assert((await A.kirim(`/paket/${P(2, 1)}/putus-selisih`, { tindak_lanjut: "ditutup saja" })).s === 403 && (await A.program(`/paket/${P(2, 1)}/putus-selisih`, { tindak_lanjut: "dicatat sebagai kerugian" })).s === 200, "yang melapor tidak bisa memutuskan selisihnya");
  r = (await A.program("/dam/DAM48-000002/sertifikat")).d;
  assert(r.isi.paket.filter((p) => p.diterima_pada).length === 3 && r.isi.paket[0].sebab === "HILANG", "sertifikat menyebut 3 paket diterima dan 1 hilang");

  console.log("QR dan halaman verifikasi");
  const buka = async (porsi) => { const c = (await publik("/jemaah/cari", { q: porsi })).d.baris[0].kunci, o = (await publik("/otp/kirim", { kunci: c })).d; return (await publik("/otp/cek", { otp: o.otp, kode: o.kode_simulasi })).d.dam; };
  const milik = (await buka("9911111111")).sertifikat;
  assert(milik.nama === "JEMAAH RAHASIA1" && milik.isi.contoh === true && /^https:\/\/contoh\.test\/v\/[\w-]{22}$/.test(milik.tautan) && milik.utuh, "jemaah menerima sertifikat bertanda contoh setelah OTP");
  const kode = milik.tautan.split("/").pop(), v = await publik("/verifikasi/" + kode), teksV = JSON.stringify(v.d);
  assert(v.s === 200 && v.d.isi.paket.length === 4 && v.d.isi.hewan.eartag === "ET-100001" && v.d.audit.no > 0, "QR membuka bukti lengkap satu jemaah");
  assert((await fetch(s.url + v.d.isi.sembelih.foto)).status === 200, "foto penyembelihan terbuka dari halaman verifikasi");
  assert(!["RAHASIA1", "9911111111", "Tertutup", "110.9155", "Balai Desa", "pemilik_sidik"].some((x) => teksV.includes(x)), "halaman publik tidak memuat identitas jemaah, mustahik, atau koordinat rumahnya");
  assert((await publik("/verifikasi/" + "A".repeat(22))).s === 404 && (await publik("/verifikasi/SRT48-000001")).s === 404, "nomor sertifikat tidak bisa dipakai menebak halaman verifikasi");
  r = await fetch(`${s.url}/v/${kode}`);
  assert(r.status === 200 && r.headers.get("x-robots-tag").includes("noindex") && r.headers.get("content-security-policy") && (await fetch(s.url + "/v/salah")).status === 404, "halaman verifikasi dilayani dan tidak diindeks");
  assert(!JSON.stringify((await publik("/dam/DAM48-000001")).d).includes(kode), "pengunjung lain tidak menerima tautan QR milik jemaah");
  assert((await A.program("/dam/DAM48-000001/sertifikat/tahan", {})).s === 422 && (await A.program("/dam/DAM48-000001/sertifikat/tahan", { alasan: "foto perlu diperiksa" })).s === 200, "pelaksana program bisa menahan sertifikat");
  r = (await publik("/verifikasi/" + kode)).d;
  assert(r.status === "DITAHAN" && !r.isi && !JSON.stringify(r).includes("foto perlu") && !(await buka("9911111111")).sertifikat.isi, "sertifikat yang ditahan tidak menampilkan bukti");
  assert((await A.program("/dam/DAM48-000001/sertifikat/lepas", {})).s === 403 && (await A.pimpinan("/dam/DAM48-000001/sertifikat/lepas", {})).s === 200 && (await publik("/verifikasi/" + kode)).d.status === "TERBIT", "pimpinan LAZ yang melepasnya");
  await db.query("UPDATE sertifikat SET isi = replace(isi, 'ET-100001', 'ET-999999') WHERE nomor = 'SRT48-000001'");
  assert((await publik("/verifikasi/" + kode)).d.status === "TIDAK_COCOK", "isi sertifikat yang diubah di database ketahuan");
  await db.query("UPDATE sertifikat SET isi = replace(isi, 'ET-999999', 'ET-100001') WHERE nomor = 'SRT48-000001'; UPDATE jemaah SET nama = 'ORANG LAIN' WHERE id = 1");
  assert((await publik("/verifikasi/" + kode)).d.status === "TIDAK_COCOK", "nama pemilik yang diganti juga ketahuan");
  await db.query("UPDATE jemaah SET nama = 'JEMAAH RAHASIA1' WHERE id = 1");

  console.log("Cakupan dan data pribadi");
  await db.query("INSERT INTO lembaga (id, jenis, kode, nama) VALUES (196, 'LOGISTIK', 'GDLAIN', 'Gudang lain')");
  const akunBaru = async (un, p) => { const m = cli("buat-pengguna.js", [un, p, un], demo).teks.match(/Kata sandi\s+: (\S+)/); const k = klien(s.url); await k("/masuk", { username: un, sandi: m[1] }); return k; };
  assert((await A.rph("/hewan/ET-100006/kemas", isi)).s === 409, "hewan yang sudah dikemas tetap tertutup");
  const gdLain = await akunBaru("gd.lain", "petugas_gudang:GDLAIN"), lazLain = await akunBaru("laz.lain", "pelaksana_program:BMH"), progAsli = await akunBaru("prog.asli", "pelaksana_program:BAZNAS"), gdAsli = await akunBaru("gd.asli", "petugas_gudang:LOGISTIKSIM"), krAsli = await akunBaru("kr.asli", "petugas_pengiriman:LOGISTIKSIM"), krLain = await akunBaru("kr.lain", "petugas_pengiriman:LOGISTIKSIM");
  assert((await gdLain("/paket")).d.total === 0 && (await gdLain("/paket/" + P(6, 1))).s === 404 && (await gdLain("/surat")).d.surat.length === 0 && (await gdLain("/paket/masuk", { nomor: empat(3) })).s === 409, "gudang lain terpisah");
  assert((await lazLain("/paket")).d.total === 4 && (await lazLain("/paket/" + P(1, 1))).s === 404 && (await lazLain("/titik")).d.titik.length === 0 && (await lazLain("/titik/" + pesan.titik_id)).s === 404 && (await lazLain("/dam/DAM48-000001/sertifikat")).s === 404 && (await lazLain("/dam/DAM48-000001/sertifikat/tahan", { alasan: "coba dari luar" })).s === 404, "LAZ lain tidak melihat paket, mustahik, dan sertifikat ini");
  r = (await progAsli("/paket/" + P(1, 1))).d;
  assert(r.paket.mustahik.nama === "Mustahik Tertutup1" && r.serah.lat === GPS.lat && (await fetch(s.url + r.serah.foto)).status === 200, "pelaksana program sungguhan melihat bukti serah terima lengkap");
  const bocor = [];
  for (const k of ["program", "pimpinan", "pengawas", "auditor", "rph", "gudang", "kirim"]) for (const jalur of ["/paket", "/paket/" + P(1, 1), "/surat", "/surat/" + J, "/distribusi", "/audit"]) { const t = JSON.stringify((await A[k](jalur)).d); if (["Tertutup", "RAHASIA", "110.9155", "9911111111"].some((x) => t.includes(x))) bocor.push(k + jalur); }
  assert(!bocor.length, "peran lain dan akun demo menerima identitas mustahik yang tersamar " + bocor.join("; "));
  // Petugas sungguhan hanya melihat identitas mustahik selama tugasnya berjalan.
  await gdAsli("/paket/masuk", { nomor: empat(3) }); await progAsli("/titik", { ...T, titik: "Masjid Uji", mustahik: orang(40, 1) });
  r = (await gdAsli("/surat")).d;
  const J4 = (await gdAsli("/surat", { titik_id: r.titik.find((t) => t.nama === "Masjid Uji").id, petugas_id: r.petugas.find((p) => p.nama === "kr.asli").id, jumlah: 1 })).d.nomor;
  assert((await krAsli("/surat/" + J4)).d.paket[0].mustahik.nama === "Mustahik Tertutup40" && !JSON.stringify((await krLain("/surat/" + J4)).d).includes("Tertutup"), "hanya petugas yang ditugaskan yang melihat nama dan alamat mustahik");
  assert((await krLain(`/surat/${J4}/berangkat`, { jumlah: 1 })).s === 403, "petugas lain tidak bisa menjalankan surat ini");
  await krAsli(`/surat/${J4}/berangkat`, { jumlah: 1 });
  const pk = (await krAsli("/surat/" + J4)).d.paket[0].nomor;
  assert((await krLain(`/paket/${pk}/serah`, bukti("x"))).s === 403 && (await krAsli(`/paket/${pk}/serah`, bukti("y"))).s === 201 && !JSON.stringify((await krAsli("/surat/" + J4)).d).includes("Tertutup") && !(await krAsli("/paket/" + pk)).d.serah.foto, "setelah tugas selesai, identitas mustahik tertutup lagi");
  assert((await A.bank("/paket")).s === 403 && (await publik("/paket")).s === 403 && (await A.operator("/surat")).s === 403 && !JSON.stringify((await A.bank("/dam/DAM48-000001")).d.dam).includes("PKT48"), "bank, operator, dan pengunjung tanpa akun tidak bisa membuka paket");

  console.log("Dasbor, SLA, dan jejak audit");
  r = (await A.gudang("/distribusi")).d;
  assert(r.total.dikemas === 16 && r.total.diterima === 8 && r.total.selisih_tutup === 1 && r.total.stok === 7 && r.wilayah[0].diterima === 8 && r.terbaru.length === 4, "angka dasbor logistik sesuai kejadiannya");
  r = (await A.pengawas("/ringkasan")).d;
  assert(r.paket_diterima === 8 && r.sertifikat === 2 && r.disalurkan === 2 && r.dikemas === 4, "ringkasan nasional memuat paket dan sertifikat");
  r = (await A.kirim("/sla")).d.target.find((t) => t.kode === "SERAH_TERIMA");
  assert(r.tepat === 4 && r.berjalan === 0, "jam SLA serah terima mulai saat berangkat dan berhenti saat semua paket jelas");
  assert((await A.auditor("/audit/verifikasi")).d.utuh, "rantai tetap utuh");
  const teks = (await db.query("SELECT isi FROM audit")).rows.map((x) => x.isi).join("\n");
  assert(!["Tertutup", "RAHASIA", "110.9155", "terjatuh", "penerima pindah", "kerugian", "foto perlu"].some((x) => teks.includes(x)) && teks.includes('"aksi":"SERTIFIKAT_TERBIT"') && teks.includes('"aktor":"sistem"'), "jejak audit tanpa identitas, koordinat mustahik, dan alasan bebas");
  await s.tutup();

  s = await server(3992, { BUKTI_DIR: folder });
  const kr = klien(s.url); await kr("/masuk", { username: "kr.asli", sandi: cli("buat-pengguna.js", ["kr.asli", "petugas_pengiriman:LOGISTIKSIM"]).teks.match(/Kata sandi\s+: (\S+)/)[1] });
  assert((await kr(`/paket/${P(3, 4)}/serah`, { ...bukti("z"), contoh: true })).s === 422, "bukti contoh ditolak di luar mode demo");
  r = (await klien(s.url)("/verifikasi/" + kode)).d;
  assert(r.status === "TERBIT" && r.isi.contoh === true, "verifikasi QR terbuka tanpa mode demo, tetap bertanda contoh");
  console.log("Semua uji distribusi dan sertifikat lulus.");
} finally { await s?.tutup(); await db.end(); rmSync(folder, { recursive: true, force: true }); }
process.exit(0);
