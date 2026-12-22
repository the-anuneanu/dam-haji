// Uji API pendaftaran dengan PostgreSQL. Jalankan: TEST_DATABASE_URL=postgres://... npm run test:api
import { assert, cli, db, klien, kosongkan, server } from "./bantu.mjs";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

await kosongkan();
const demo = { MODE_DEMO: "1" };
let s;
try {
  console.log("Impor");
  let r = cli("impor-daftar.js", ["--tiruan", "400"], demo);
  assert(r.kode === 0 && r.teks.includes("400 baru"), "data tiruan terimpor");
  r = cli("impor-daftar.js", ["--tiruan", "400"], demo);
  assert(r.teks.includes("0 baru, 400 diperbarui"), "impor ulang tidak menggandakan jemaah");
  const berkas = path.join(mkdtempSync(path.join(tmpdir(), "sidam-")), "daftar.txt");
  writeFileSync(berkas, "ALOKASI KUOTA TAHUN 1446H\nJEMAAH URUT PORSI\n 1   9911111111   CONTOH TUNGGAL   02/03/1960   JL. RAHASIA 7   KAB. TUBAN\n");
  r = cli("impor-daftar.js", [berkas], demo);
  assert(r.kode === 1 && r.teks.includes("--data-asli"), "data bukan tiruan butuh penegasan di mode demo");
  assert(cli("impor-daftar.js", [berkas, "--data-asli"], demo).kode === 0, "impor berjalan setelah ditegaskan");

  s = await server(3991, demo);
  const api = klien(s.url);
  const { rows: J } = await db.query("SELECT porsi, nama, kab_kota FROM jemaah WHERE porsi LIKE '990%' ORDER BY id");

  console.log("Pencarian dua arah");
  r = await api("/jemaah/cari", { q: J[0].porsi });
  assert(r.s === 200 && r.d.baris.length === 1 && r.d.baris[0].kab_kota === J[0].kab_kota, "nomor porsi menemukan satu jemaah");
  assert(!JSON.stringify(r.d).includes(J[0].nama) && r.d.baris[0].nama.includes("•"), "nama tersamar sebelum OTP");
  r = await api("/jemaah/cari", { q: "contoh tunggal" });
  assert(r.d.baris[0].porsi === "9911•••111" && r.d.baris[0].tahun_lahir === 1960, "nama menemukan nomor porsi yang tersamar");
  assert(!/RAHASIA|1960-03-02|9911111111/.test(JSON.stringify(r.d)), "alamat, tanggal lengkap, dan porsi penuh tidak bocor sebelum OTP");
  r = await api("/jemaah/cari", { q: "siti" });
  assert(r.d.baris.length === 20 && r.d.lebih, "hasil nama dibatasi 20");
  assert((await api("/jemaah/cari", { q: "%%%" })).d.baris.length === 0, "tanda % tidak dianggap wildcard");
  assert((await api("/jemaah/cari", { q: "ab" })).s === 422 && (await api("/jemaah/cari", { q: "99000" })).s === 422, "pencarian terlalu pendek ditolak");

  console.log("OTP");
  const pilih = async (p) => (await api("/jemaah/cari", { q: p })).d.baris[0].kunci;
  const kunci = await pilih("9911111111");
  assert((await api("/otp/kirim", { kunci, hp: "123" })).s === 422, "nomor HP terlalu pendek ditolak");
  assert((await api("/otp/kirim", { kunci: "palsu", hp: "0800123456" })).s === 410, "kunci palsu ditolak");
  let o = (await api("/otp/kirim", { kunci, hp: "9999999999" })).d;
  assert(/^\d{4}$/.test(o.kode_simulasi), "HP sembarang menghasilkan 4 digit acak");
  const salah = o.kode_simulasi === "0000" ? "1111" : "0000";
  const tebak = await Promise.all(Array.from({ length: 8 }, () => api("/otp/cek", { otp: o.otp, kode: salah })));
  assert(tebak.filter((t) => t.s === 422).length === 5 && (await api("/otp/cek", { otp: o.otp, kode: o.kode_simulasi })).s === 410, "setelah 5 tebakan salah, kode hangus");
  o = (await api("/otp/kirim", { kunci, hp: "0800123456" })).d;
  let t = await api("/otp/cek", { otp: o.otp, kode: o.kode_simulasi });
  assert(t.s === 200 && t.d.jemaah.porsi === "9911111111" && t.d.jemaah.alamat === "JL. RAHASIA 7" && t.d.jemaah.tgl_lahir === "1960-03-02", "OTP benar membuka data lengkap");
  assert((await api("/otp/cek", { otp: o.otp, kode: o.kode_simulasi })).s === 410, "kode hanya bisa dipakai sekali");
  assert(t.d.laz[0].kode === "BAZNAS" && t.d.laz[0].kantor.daerah === "KAB. TUBAN" && t.d.laz.length === 11, "LAZ terdekat dari Tuban di urutan pertama");

  console.log("Pendaftaran");
  const isi = (x) => ({ tiket: t.d.tiket, nik: "1234567890123456", laz_id: 1, pernyataan: true, ...x });
  assert((await api("/dam", isi({ nik: "123" }))).s === 422, "NIK kurang digit ditolak");
  assert((await api("/dam", isi({ pernyataan: false }))).s === 422, "pernyataan wajib disetujui");
  assert((await api("/dam", isi({ laz_id: 12 }))).s === 422, "LAZ di luar daftar ditolak");
  assert((await api("/dam", isi({ tiket: kunci }))).s === 410, "kunci pencarian tidak bisa dipakai sebagai tiket OTP");
  r = await api("/dam", isi());
  assert(r.s === 201 && r.d.nomor === "DAM48-000001", "nomor DAM pertama terbit");
  assert((await api("/dam", isi())).s === 409, "jemaah yang sama tidak bisa didaftarkan dua kali");

  const tiket = [];
  for (const j of J.slice(1, 6)) { const k = (await api("/otp/kirim", { kunci: await pilih(j.porsi), hp: "0800123456" }, { "x-real-ip": "10.0.0.2" })).d; tiket.push((await api("/otp/cek", { otp: k.otp, kode: k.kode_simulasi })).d.tiket); }
  const hasil = await Promise.all(tiket.map((k, i) => api("/dam", isi({ tiket: k, laz_id: i ? 7 : 1 }))));
  assert(hasil.every((h) => h.s === 201) && hasil.map((h) => h.d.nomor).sort().join() === [2, 3, 4, 5, 6].map((i) => "DAM48-00000" + i).join(), "pendaftaran bersamaan mendapat nomor urut tanpa celah; NIK contoh boleh berulang");
  const { rows: [baris] } = await db.query("SELECT * FROM dam WHERE nomor = 'DAM48-000001'");
  assert(!JSON.stringify(baris).includes("1234567890123456") && !JSON.stringify(baris).includes("0800123456"), "NIK dan HP terenkripsi di database");

  console.log("Dasbor");
  r = await api("/ringkasan?laz=1");
  assert(r.d.terdaftar === 2 && r.d.hari_ini === 2 && r.d.nilai === 7000000, "dasbor BAZNAS menghitung pendaftarnya");
  r = await api("/dam?laz=1");
  assert(r.d.total === 2 && r.d.baris.every((b) => b.nama.includes("•") && b.porsi.includes("•")), "daftar di dasbor demo tersamar");
  assert((await api("/dam?q=991111")).d.total === 0 && (await api("/dam?q=9911111111")).d.total === 1, "potongan nomor porsi tidak bisa ditebak lewat pencarian dasbor");
  assert(!/RAHASIA|CONTOH TUNGGAL|1960-03/.test(JSON.stringify((await api("/dam/DAM48-000001")).d)), "rincian di dasbor demo tersamar");

  console.log("Pantau dan batal");
  o = (await api("/otp/kirim", { kunci: await pilih("9911111111"), hp: "0999999999" })).d;
  assert(o.hp === "0800•••456", "jemaah terdaftar menerima kode di HP lamanya, bukan HP yang baru diketik");
  t = await api("/otp/cek", { otp: o.otp, kode: o.kode_simulasi });
  assert(t.d.dam.nomor === "DAM48-000001" && t.d.dam.status === "MENUNGGU_PEMBAYARAN", "OTP membuka status DAM yang sudah ada");
  assert((await api("/dam/DAM48-000001/batal", { alasan: "salah pilih" })).s === 410, "tanpa tiket OTP tidak bisa membatalkan");
  assert((await api("/dam/DAM48-000002/batal", { alasan: "salah pilih", tiket: t.d.tiket })).s === 404, "tiket tidak bisa membatalkan DAM orang lain");
  assert((await api("/dam/DAM48-000001/batal", { alasan: "salah pilih", tiket: t.d.tiket })).s === 200, "pemilik bisa membatalkan");
  r = await api("/dam", isi());
  assert(r.s === 201 && r.d.nomor === "DAM48-000007", "setelah batal bisa mendaftar lagi dengan nomor baru");

  console.log("Jejak audit");
  r = await api("/audit/verifikasi");
  assert(r.d.utuh && r.d.jumlah === 11, "rantai utuh");
  assert(!/CONTOH TUNGGAL|9911111111|1234567890123456/.test(JSON.stringify((await api("/audit")).d)), "jejak audit tanpa data pribadi");
  assert(await db.query("UPDATE audit SET isi = '{}' WHERE no = 5").then(() => false, () => true), "database menolak perubahan jejak audit");
  await db.query("ALTER TABLE audit DISABLE TRIGGER audit_kunci; UPDATE audit SET isi = replace(isi, '3500000', '1') WHERE no = 5; ALTER TABLE audit ENABLE TRIGGER audit_kunci");
  r = await api("/audit/verifikasi");
  assert(!r.d.utuh && r.d.rusak_di === 5, "manipulasi catatan ke-5 terdeteksi");

  console.log("Batas laju");
  let kena = 0;
  for (let i = 0; i < 45; i++) kena += (await api("/jemaah/cari", { q: "siti" }, { "x-real-ip": "10.0.0.9" })).s === 429;
  assert(kena === 5, "pencarian dibatasi 40 per menit per alamat");
  assert((await fetch(s.url + "/api/app/dam", { method: "POST", body: "{}" })).status === 415, "kiriman selain JSON ditolak");
  await s.tutup();

  console.log("Mode dengan akun (tanpa demo)");
  const akun = (n, p) => cli("buat-pengguna.js", [n, p, n]).teks.match(/Kata sandi\s+: (\S+)/)[1];
  const sandiAmil = akun("amil.bmh", "amil_pendaftaran:BMH"), sandiAwas = akun("awas", "pengawas_kementerian:KEMENHAJ");
  s = await server(3992, {});
  const tamu = klien(s.url), amil = klien(s.url), awas = klien(s.url);
  assert((await tamu("/dam")).s === 401 && (await tamu("/jemaah/cari", { q: "siti" })).s === 401, "tanpa akun semua tertutup");
  assert((await tamu("/masuk", { username: "amil.bmh", sandi: "salah" })).s === 401, "kata sandi salah ditolak");
  r = await amil("/masuk", { username: "amil.bmh", sandi: sandiAmil }, { "x-forwarded-proto": "https" });
  assert(r.s === 200 && /HttpOnly; SameSite=Strict/.test(r.c) && r.c.includes("Secure"), "amil masuk dengan cookie aman");
  r = await amil("/dam?laz=1");
  assert(r.d.total === 4 && !r.d.baris[0].nama.includes("•"), "amil hanya melihat lembaganya sendiri, tanpa samaran");
  assert((await amil("/dam/DAM48-000007")).s === 404, "rincian DAM lembaga lain tertutup");
  await awas("/masuk", { username: "awas", sandi: sandiAwas });
  assert((await awas("/dam")).d.total === 7 && (await awas("/jemaah/cari", { q: "siti" })).s === 403, "pengawas melihat semua tetapi tidak bisa mendaftarkan");
  await amil("/keluar", {});
  assert((await amil("/dam")).s === 401, "keluar mengakhiri sesi");
  for (let i = 0; i < 5; i++) await tamu("/masuk", { username: "awas", sandi: "x" });
  assert((await tamu("/masuk", { username: "awas", sandi: sandiAwas })).s === 429, "percobaan masuk dibatasi");
  await s.tutup();

  s = await server(3993, { MODE_DEMO: "1", APP_ENV: "production" });
  assert((await klien(s.url)("/dam")).s === 401, "mode demo diabaikan di produksi");
  console.log("Semua uji API lulus.");
} finally { await s?.tutup(); await db.end(); }
process.exit(0);
