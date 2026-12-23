// Uji pendaftaran mitra peternak, verifikasi bertahap, pencocokan pesanan menurut domisili dan kapasitas, dan dua jalur pembayaran.
// Jalankan: TEST_DATABASE_URL=postgres://... npm run test:mitra
import { createRequire } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { assert, benihLapangan, db, env, jpegTiruan, klien, server } from "./bantu.mjs";
process.env.DATA_KEY = env().DATA_KEY; process.env.DATABASE_URL = env().DATABASE_URL;
const wajib = createRequire(import.meta.url), { cocokkan } = wajib("../lib/penugasan.js"), { provinsi } = wajib("../lib/data/wilayah.json");
const folder = mkdtempSync(path.join(tmpdir(), "bukti-uji-")), demo = { MODE_DEMO: "1", BUKTI_DIR: folder };
let s;
try {
  console.log("Pencocokan");
  const dam = (...kab) => kab.map((kab_kota, i) => ({ id: i + 1, laz_id: 1, kab_kota })), calon = (...x) => x.map(([kab_kota, sisa], i) => ({ id: i + 1, kab_kota, provinsi: Object.keys(provinsi).find((p) => provinsi[p].includes(kab_kota)), sisa }));
  let c = cocokkan(dam("KAB. BLITAR", "KAB. TUBAN", "KAB. TUBAN"), calon(["KAB. TUBAN", 2]));
  assert(c.pasangan.length === 2 && c.pasangan.every((p) => p.dam.kab_kota === "KAB. TUBAN" && p.kecocokan === "KAB") && c.sisa.length === 1, "kapasitas lokal didahulukan untuk jemaah sekabupaten, walau daerah lain mendaftar lebih dulu");
  c = cocokkan(dam("KAB. TUBAN"), calon(["KAB. BANYUWANGI", 5], ["KAB. LAMONGAN", 5]));
  assert(c.pasangan[0].mitra === 2 && c.pasangan[0].kecocokan === "PROVINSI" && c.pasangan[0].jarak_km < 100, "tanpa peternak sekabupaten, dipilih yang terdekat di provinsi yang sama");
  c = cocokkan(dam("KAB. TUBAN", "KAB. TUBAN"), calon(["KAB. MAGELANG", 9]));
  assert(!c.pasangan.length && c.sisa.length === 2 && cocokkan(dam("KAB. TUBAN"), calon(["KAB. MAGELANG", 9]), true).pasangan[0].kecocokan === "LINTAS", "provinsi lain hanya dipakai jika diminta");
  c = cocokkan(dam(...Array(6).fill("KAB. TUBAN")), calon(["KAB. TUBAN", 2], ["KAB. TUBAN", 9]));
  assert(c.pasangan.filter((p) => p.mitra === 1).length <= 2 && c.pasangan.length === 6, "tidak ada peternak yang melebihi kapasitasnya");

  const { masuk } = await benihLapangan();
  await db.query("UPDATE jemaah SET kab_kota = 'KAB. TUBAN' WHERE id IN (SELECT jemaah_id FROM dam)");
  s = await server(3989, demo);
  const publik = klien(s.url), A = {};
  for (const [k, un] of Object.entries({ koordinator: "koordinator", dokter: "dokter-hewan", penetapan: "penetapan", perencana: "perencana", operator: "operator", pimpinan: "pimpinan-laz", bank: "petugas-bank", program: "pelaksana-laz", rph: "rph", auditor: "auditor" })) A[k] = await masuk(s.url, un);
  let r;

  console.log("Pendaftaran peternak");
  const masukHp = async (hp) => { const o = (await publik("/mitra/otp", { hp })).d; return (await publik("/mitra/cek", { otp: o.otp, kode: o.kode_simulasi })).d; };
  const isian = { jenis: "KELOMPOK", nama_usaha: "Kelompok Ternak Uji Tuban", nama_pj: "Rahasia Peternak", nik: "3523010101800001", bank: "Bank Uji", rekening: "123456789012", nama_rekening: "Rahasia Peternak", provinsi: "JAWA TIMUR", kab_kota: "KAB. TUBAN", kecamatan: "Palang", desa: "Contoh", alamat: "Jalan Uji 1", lokasi: { lat: -6.9, lng: 112.1 },
    akses_truk: true, kapasitas_kandang: 60, kirim_per_minggu: 20, siap_mulai: "2027-04-01", vaksin_pmk: true, penyakit_menular: false, ternak: { DOMBA: { populasi: "50", siap: "3" }, KAMBING: { populasi: 10, siap: 0 } } };
  assert((await publik("/mitra/otp", { hp: "123" })).s === 422 && (await publik("/mitra/simpan", { tiket: "palsu", ...isian })).s === 410, "nomor HP diperiksa, dan tanpa OTP tidak bisa mendaftar");
  const m1 = await masukHp("081200000001"), t1 = m1.tiket;
  assert(t1 && m1.mitra === null && m1.pilihan.wilayah["JAWA TIMUR"].includes("KAB. TUBAN"), "peternak masuk dengan nomor HP dan kode OTP");
  const j = (await db.query("SELECT porsi FROM jemaah WHERE id NOT IN (SELECT jemaah_id FROM dam) LIMIT 1")).rows[0], kunci = (await publik("/jemaah/cari", { q: j.porsi })).d.baris[0].kunci, oj = (await publik("/otp/kirim", { kunci, hp: "0800123456" })).d, om = (await publik("/mitra/otp", { hp: "081200000009" })).d;
  assert((await publik("/mitra/cek", { otp: oj.otp, kode: oj.kode_simulasi })).s !== 200 && (await publik("/otp/cek", { otp: om.otp, kode: om.kode_simulasi })).s !== 200, "kode jemaah dan kode peternak tidak bisa saling dipakai");
  const tj = (await publik("/otp/cek", { otp: oj.otp, kode: oj.kode_simulasi })).d.tiket;
  assert(tj && (await publik("/mitra/status", { tiket: tj })).s === 410 && (await publik("/dam", { tiket: t1, nik: "1234567890123456", laz_id: 1, pernyataan: true })).s === 410, "tiket jemaah dan tiket peternak juga tidak bisa saling dipakai");
  for (const [ubah, nama] of [[{ kab_kota: "KAB. MAGELANG" }, "kab/kota di provinsi lain"], [{ ternak: { DOMBA: { populasi: 5, siap: 6 } } }, "siap potong melebihi populasi"], [{ ternak: {} }, "tanpa ternak"], [{ nik: "12" }, "NIK salah"], [{ jenis: "BADAN_USAHA" }, "badan usaha tanpa NIB"], [{ siap_mulai: "2027-02-31" }, "tanggal salah"], [{ lokasi: { lat: 50, lng: 5 } }, "lokasi di luar Indonesia"], [{ akses_truk: "ya" }, "akses jalan kosong"]]) if ((await publik("/mitra/simpan", { tiket: t1, ...isian, ...ubah })).s !== 422) throw new Error("GAGAL: diterima padahal " + nama);
  r = await publik("/mitra/simpan", { tiket: t1, ...isian });
  assert(r.s === 201 && r.d.nomor === "MTR-00001" && (await publik("/mitra/simpan", { tiket: t1, ...isian, kapasitas_kandang: 70 })).s === 200, "isian yang salah ditolak; data usaha dan kapasitas ternak tersimpan dan bisa diubah selama draf");
  assert((await publik("/mitra/kirim", { tiket: t1, pernyataan: true })).s === 422 && (await A.koordinator("/mitra")).d.total === 0, "tanpa dokumen belum bisa dikirim, dan draf tidak tampil ke petugas");
  for (const jenis of ["KTP", "FOTO_KANDANG"]) if ((await publik("/mitra/dokumen", { tiket: t1, jenis, berkas: jpegTiruan(jenis) })).s !== 201) throw new Error("GAGAL: unggah " + jenis);
  assert((await publik("/mitra/kirim", { tiket: t1 })).s === 422 && (await publik("/mitra/kirim", { tiket: t1, pernyataan: true })).d.status === "DIAJUKAN" && (await publik("/mitra/simpan", { tiket: t1, ...isian })).s === 409, "setelah dikirim datanya terkunci");
  const mentah = JSON.stringify((await db.query("SELECT * FROM mitra")).rows);
  assert(!mentah.includes(isian.nik) && !mentah.includes("081200000001") && !mentah.includes(isian.rekening), "NIK, nomor HP, dan rekening terenkripsi di database");

  console.log("Verifikasi bertahap");
  const M = "/mitra/MTR-00001", putus = (k, apa, body) => A[k](M + apa, body);
  assert((await putus("dokter", "/survei", { layak: true, kapasitas: 3 })).s === 409 && (await putus("penetapan", "/tetapkan", { putusan: "SETUJU" })).s === 409 && (await publik(M)).s === 403 && (await A.bank("/mitra")).s === 403 && (await A.rph("/mitra")).s === 403, "tahap tidak bisa dilompati, dan database peternak tertutup untuk yang tidak berkepentingan");
  assert((await putus("koordinator", "/periksa", { sah: false })).s === 422 && (await putus("koordinator", "/periksa", { sah: false, alasan: "foto KTP buram" })).s === 200, "pengembalian wajib beralasan");
  r = (await publik("/mitra/status", { tiket: t1 })).d.mitra;
  assert(r.status === "DIKEMBALIKAN" && r.catatan === "foto KTP buram" && r.nik === isian.nik && (await publik("/mitra/kirim", { tiket: t1, pernyataan: true })).s === 200, "peternak melihat alasannya dan mengirim ulang");
  r = (await A.koordinator(M)).d;
  assert(r.dokumen.length === 2 && r.dokumen.find((x) => x.jenis === "KTP").tautan === null && r.dokumen.find((x) => x.jenis === "FOTO_KANDANG").tautan && !JSON.stringify(r).includes(isian.nik), "akun demo tidak mendapat KTP atau NIK");
  await putus("koordinator", "/periksa", { sah: true });
  assert((await A.program(M)).s === 404, "LAZ belum melihat peternak yang belum menjadi mitra");
  assert((await putus("dokter", "/survei", { layak: true, kapasitas: 4 })).s === 422 && (await putus("dokter", "/survei", { layak: true, kapasitas: 3 })).s === 200, "kapasitas hasil survei tidak bisa melebihi ternak siap potong");
  assert((await putus("penetapan", "/tetapkan", { putusan: "SETUJU" })).s === 200 && await db.query("UPDATE mitra SET ditetapkan_oleh = disurvei_oleh").then(() => false, () => true), "Kementerian menetapkan mitra; satu orang tidak bisa memverifikasi dan menetapkan, juga di database");
  r = (await A.program(M)).d.mitra;
  assert(r.status === "AKTIF" && !("alamat" in r) && !("rekening_samar" in r) && !JSON.stringify(r).includes("Rahasia Peternak"), "LAZ hanya melihat usaha, daerah, dan kapasitasnya");
  r = await publik("/mitra/simpan", { tiket: (await masukHp("081200000002")).tiket, ...isian, nama_usaha: "Ternak Lamongan", kab_kota: "KAB. LAMONGAN", ternak: { KAMBING: { populasi: 9, siap: 9 } } });
  assert(r.d.nomor === "MTR-00002" && (await A.perencana("/mitra?status=AKTIF")).d.ringkas.kapasitas === 3, "kapasitas yang dijumlah hanya milik mitra aktif");

  console.log("Penugasan peternak");
  assert((await A.perencana("/batch")).d.siap.length === 0 && (await A.perencana("/penugasan")).d.daerah[0].menunggu === 4, "dana yang sah belum bisa dialokasikan sebelum ada peternaknya");
  const dua = await Promise.all([1, 2].map(() => A.perencana("/penugasan", {})));
  assert(dua.map((x) => x.s).sort().join() === "201,409" && dua.find((x) => x.s === 201).d.jumlah === 3 && dua.find((x) => x.s === 201).d.tersisa === 1, "penyusunan bersamaan tidak menggandakan pesanan, dan berhenti di batas kapasitas");
  const G = "TGS48-00001";
  r = (await A.penetapan("/penugasan/" + G)).d;
  assert(r.daerah[0].kab_kota === "KAB. TUBAN" && r.penugasan.kab === 3 && r.dana.bank && r.dana.laz && r.penugasan.diperiksa_pada && !/JEMAAH|porsi/.test(JSON.stringify(r)), "Kementerian melihat verifikasi bank, LAZ, dan kandang, tanpa data jemaah");
  assert((await A.perencana("/penugasan/putus", { nomor: [G], setuju: true })).s === 403 && (await publik("/mitra/jawab", { tiket: t1, nomor: G, sanggup: true })).s === 404, "penyusun tidak menetapkan, dan peternak belum melihat usulan");
  assert((await A.penetapan("/penugasan/putus", { nomor: [G], setuju: true })).s === 200 && (await A.penetapan("/penugasan/putus", { nomor: [G], setuju: true })).s === 409 && (await publik("/mitra/status", { tiket: t1 })).d.mitra.tugas[0].jumlah === 3, "pesanan diteruskan ke peternak setelah ditetapkan");
  assert((await publik("/mitra/jawab", { tiket: (await masukHp("081200000002")).tiket, nomor: G, sanggup: true })).s === 404, "peternak lain tidak bisa menjawab pesanan ini");
  assert((await publik("/mitra/jawab", { tiket: t1, nomor: G, sanggup: false, alasan: "kandang direnovasi" })).s === 200 && (await A.perencana("/penugasan")).d.menunggu === 4, "pesanan yang ditolak peternak kembali ke antrean");
  await A.perencana("/penugasan", {}); await A.penetapan("/penugasan/putus", { nomor: ["TGS48-00002"], setuju: true });
  assert((await A.perencana("/batch")).d.siap.length === 0 && (await publik("/mitra/jawab", { tiket: t1, nomor: "TGS48-00002", sanggup: true })).s === 200 && (await A.perencana("/batch")).d.siap[0].jumlah === 3, "DAM siap dialokasikan setelah peternak menyanggupi");

  console.log("Hewan dari peternak yang ditugaskan");
  const ekor = (awal, n) => Array.from({ length: n }, (_, i) => ({ eartag: `ET-${awal + i}`, bobot: 26 })), hewan = (mitra, awal, n) => A.koordinator("/hewan", { mitra, jenis: "DOMBA", umur_bulan: 14, ekor: ekor(awal, n) });
  assert((await hewan("MTR-00002", 600001, 1)).s === 409 && (await hewan(undefined, 600001, 1)).s === 422 && (await hewan("MTR-00001", 600001, 2)).s === 201, "hewan hanya bisa dicatat dari mitra aktif");
  await db.query("INSERT INTO hewan (eartag, operator_id, jenis, umur_bulan, bobot_awal, asal_nama, asal_daerah, dicatat_oleh) SELECT 'ET-500001', 105, 'DOMBA', 14, 26, 'Lama', 'Lama', dicatat_oleh FROM hewan LIMIT 1");
  await A.dokter("/sksh", { eartag: ["ET-500001", "ET-600001", "ET-600002"], sehat: true, nomor: "SKSH/01" });
  const batch = (jumlah) => A.perencana("/batch", { laz_id: 1, rph_id: 106, jumlah, jadwal: new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10) });
  r = (await A.perencana("/batch")).d;
  assert(r.siap[0].jumlah === 3 && r.siap[0].pasangan === 2 && (await batch(3)).s === 409, "hewan lama tanpa mitra tidak dipasangkan");
  const k = await A.koordinator("/koreksi", { bidang: "MITRA", objek: "ET-500001", baru: "mtr-00001", alasan: "tautkan ke mitra peternaknya" });
  assert(k.s === 201 && (await A.operator(`/koreksi/${k.d.id}/putus`, { setuju: true })).s === 200 && (await A.koordinator("/hewan/ET-500001")).d.hewan.mitra === "MTR-00001", "hewan lama ditautkan ke mitranya lewat koreksi data");
  r = await batch(3);
  assert(r.s === 201 && (await A.operator(`/batch/${r.d.nomor}/putus`, { setuju: true })).s === 200, "setelah ditautkan, semuanya bisa dialokasikan");
  const D = (await db.query("SELECT nomor FROM dam WHERE status = 'HEWAN_DIALOKASIKAN' LIMIT 1")).rows[0].nomor;
  r = (await publik("/dam/" + D)).d.dam;
  assert(r.peternak.kab_kota === "KAB. TUBAN" && r.peternak.kecocokan === "KAB" && !JSON.stringify(r.peternak).includes("Rahasia"), "rincian DAM menampilkan daerah peternaknya");

  console.log("Pembekuan");
  assert((await putus("penetapan", "/bekukan", { aktif: false })).s === 422 && (await putus("penetapan", "/bekukan", { aktif: false, alasan: "ada laporan penyakit" })).d.dilepas === 0 && (await hewan("MTR-00001", 600009, 1)).s === 409, "mitra yang dibekukan tidak bisa memasok hewan baru; hewan yang sudah dialokasikan tidak berubah");
  assert((await putus("penetapan", "/bekukan", { aktif: true })).s === 200, "mitra bisa diaktifkan lagi");

  console.log("Jalur pembayaran");
  const d = (await publik("/dam", { tiket: tj, nik: "1234567890123456", laz_id: 1, pernyataan: true })).d;
  assert((await publik(`/dam/${d.nomor}/bayar-simulasi`, { tiket: tj, jalur: "TUNAI" })).s === 422 && (await publik(`/dam/${d.nomor}/bayar-simulasi`, { tiket: tj, jalur: "PELUNASAN" })).d.dam.pembayaran.jalur === "PELUNASAN", "DAM bisa dibayar bersama pelunasan biaya haji");
  r = (await A.bank("/transfer")).d.jalur;
  assert(r.find((x) => x.jalur === "PELUNASAN").n === 1 && r.find((x) => x.jalur === "LAZ").n === 4, "bank melihat jumlah per jalur");

  console.log("Jejak audit");
  assert((await A.auditor("/audit/verifikasi")).d.utuh, "rantai tetap utuh");
  const audit = (await db.query("SELECT string_agg(isi, ' ') AS isi FROM audit")).rows[0].isi;
  assert(["MITRA_DIDAFTARKAN", "MITRA_DITETAPKAN", "PENUGASAN_DITETAPKAN", "PENUGASAN_DISANGGUPI"].every((x) => audit.includes(x)) && ![isian.nik, "081200000001", isian.rekening, "Rahasia", "Kelompok Ternak"].some((x) => audit.includes(x)), "semua tahap tercatat tanpa data pribadi peternak");
  console.log("\nSemua uji mitra peternak lulus.");
} catch (e) { console.error(e); process.exitCode = 1; } finally { await s?.tutup(); await db.end(); rmSync(folder, { recursive: true, force: true }); }
process.exit();
