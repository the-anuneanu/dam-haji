// Uji modul petugas lapangan lewat API: kiriman tanpa sinyal, penyetuju akun baru, kendala, koreksi, lampiran, dan rekap harian.
// Jalankan: TEST_DATABASE_URL=postgres://... npm run test:lapangan
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { assert, benihLapangan, db, jpegTiruan as jpeg, server } from "./bantu.mjs";
const folder = mkdtempSync(path.join(tmpdir(), "bukti-uji-")), GPS = { lat: -7.58, lng: 110.29, akurasi: 9 };
const pdf = Buffer.from("%PDF-1.4\n" + "x".repeat(2000)).toString("base64"), lalu = (menit) => new Date(Date.now() - menit * 60000).toISOString();
let s;
try {
  const { masuk } = await benihLapangan();
  s = await server(3981, { MODE_DEMO: "1", BUKTI_DIR: folder });
  const A = {}; let r;
  await Promise.all(Object.entries({ koordinator: "koordinator", perencana: "perencana", operator: "operator", dokter: "dokter-hewan", rph: "rph", juleha: "juleha", mutu: "pengawas-mutu", gudang: "gudang", kirim: "logistik", program: "pelaksana-laz", pimpinan: "pimpinan-laz", keuangan: "keuangan-laz", bank: "petugas-bank",
    pengawas: "pengawas", auditor: "auditor", pRph: "pimpinan-rph", aRph: "admin-rph", pLogistik: "pimpinan-logistik", aLogistik: "admin-logistik", pDokter: "pimpinan-dokter", aDokter: "admin-dokter" }).map(async ([k, un]) => { A[k] = await masuk(s.url, un); }));
  const jumlahAudit = async (aksi) => (await db.query("SELECT count(*)::int AS n FROM audit WHERE isi::jsonb->>'aksi' = $1", [aksi])).rows[0].n;

  console.log("Penyetuju akun RPH, logistik, dan dokter hewan");
  for (const [admin, pimpinan, lain, peran] of [["aRph", "pRph", "pLogistik", "juleha"], ["aLogistik", "pLogistik", "pDokter", "petugas_gudang"], ["aDokter", "pDokter", "pRph", "dokter_hewan"]]) {
    r = await A[admin]("/akun", { nama: "Petugas Contoh", username: `uji.${peran.replace("_", "-")}`, peran }); const id = (await A[pimpinan]("/akun")).d.baris.find((a) => a.status === "DIUSULKAN").id;
    assert(r.s === 201 && (await A[lain](`/akun/${id}/putus`, { setuju: true })).s === 404 && (await A[admin](`/akun/${id}/putus`, { setuju: true })).s === 403 && (await A[pimpinan](`/akun/${id}/putus`, { setuju: true })).s === 200, `akun ${peran} diusulkan admin dan hanya disetujui pimpinan lembaganya`);
  }

  console.log("Kiriman yang diulang");
  const dasar = { asal_nama: "Peternakan Uji", asal_daerah: "Kab. Magelang", jenis: "DOMBA", umur_bulan: 14 }, k1 = randomUUID();
  const hewan = { ...dasar, ekor: [1, 2, 3, 4].map((i) => ({ eartag: "ET-70000" + i, bobot: "26,5" })), kiriman_id: k1 };
  r = await Promise.all([1, 2, 3].map(() => A.koordinator("/hewan", hewan)));
  assert(r.filter((x) => x.s === 201).length === 1 && r.filter((x) => x.s === 200 && x.d.ulang).length === 2 && await jumlahAudit("HEWAN_DICATAT") === 4, "kiriman bernomor sama yang datang bersamaan hanya tercatat sekali, dan semuanya dijawab berhasil");
  assert((await A.koordinator("/hewan", hewan)).d.ulang === true && (await A.koordinator("/hewan", { ...hewan, kiriman_id: "abc" })).s === 422, "pengiriman ulang dijawab berhasil, nomor yang tidak sah ditolak");
  assert((await A.dokter("/kendala", { jenis: "LAINNYA", uraian: "nomor milik orang lain", kiriman_id: k1 })).s >= 400, "nomor kiriman milik petugas lain tidak dijawab berhasil");
  const gagal = randomUUID();
  assert((await A.koordinator("/hewan", { ...hewan, kiriman_id: gagal })).s === 409 && (await db.query("SELECT 1 FROM kiriman WHERE id = $1", [gagal])).rowCount === 0, "kiriman yang ditolak tidak dianggap sudah diterima");

  console.log("Koreksi data");
  const koreksi = (k, bidang, objek, baru) => A[k]("/koreksi", { bidang, objek, baru, alasan: "salah ketik saat mencatat" });
  r = await koreksi("koordinator", "EARTAG", "ET-700004", "et-700009");
  const kor1 = r.d.id;
  assert(r.s === 201 && (await A.koordinator("/hewan/ET-700004")).s === 200 && (await koreksi("koordinator", "EARTAG", "ET-700004", "ET-700008")).s === 409, "koreksi belum mengubah data, dan hanya satu yang boleh menunggu");
  assert((await A.koordinator(`/koreksi/${kor1}/putus`, { setuju: true })).s === 403 && (await A.pRph(`/koreksi/${kor1}/putus`, { setuju: true })).s === 404 && await db.query("UPDATE koreksi SET status = 'DISETUJUI', diputus_oleh = diajukan_oleh").then(() => false, () => true), "pengaju dan pimpinan lembaga lain tidak bisa menyetujui, juga di database");
  assert((await A.operator(`/koreksi/${kor1}/putus`, { setuju: true })).s === 200 && (await A.koordinator("/hewan/ET-700009")).s === 200 && (await A.koordinator("/hewan/ET-700004")).s === 404 && (await A.operator(`/koreksi/${kor1}/putus`, { setuju: true })).s === 409, "eartag berubah setelah disetujui, dan hanya sekali");
  assert((await db.query("SELECT 1 FROM sla_jam WHERE kode = 'SKSH' AND objek = 'ET-700009'")).rowCount === 1, "jam SLA mengikuti eartag barunya");
  r = await koreksi("koordinator", "EARTAG", "ET-700009", "ET-700001");
  assert((await A.operator(`/koreksi/${r.d.id}/putus`, { setuju: true })).s === 409 && (await A.operator(`/koreksi/${r.d.id}/putus`, { setuju: false })).s === 422 && (await A.operator(`/koreksi/${r.d.id}/putus`, { setuju: false, alasan: "sudah dipakai" })).s === 200, "eartag yang sudah dipakai tidak bisa disetujui, penolakan wajib beralasan");
  assert((await koreksi("rph", "EARTAG", "ET-700001", "ET-700077")).s === 403 && (await koreksi("juleha", "KARKAS", "ET-700001", "9")).s === 403 && (await koreksi("koordinator", "BOBOT_AWAL", "ET-700001", "26,5")).s === 422, "peran lain dan nilai yang sama ditolak");

  console.log("SKSH dengan dokumen");
  const ekor = ["ET-700001", "ET-700002", "ET-700003", "ET-700009"];
  assert((await A.dokter("/sksh", { eartag: ekor, sehat: true, nomor: "SKSH/77", dokumen: pdf })).s === 200, "SKSH terbit bersama dokumennya");
  r = (await A.koordinator("/hewan/ET-700002")).d.lampiran;
  const unduh = await fetch(s.url + r[0].tautan);
  assert(r.length === 1 && r[0].jenis === "SKSH" && unduh.headers.get("content-type") === "application/pdf" && unduh.headers.get("content-disposition").startsWith("attachment") && Buffer.from(await unduh.arrayBuffer()).toString("base64") === pdf, "satu PDF berlaku untuk semua hewannya, dan selalu diunduh, tidak dijalankan di peramban");
  assert((await koreksi("koordinator", "EARTAG", "ET-700001", "ET-700078")).s === 409, "eartag terkunci setelah SKSH terbit");

  console.log("Daftar yang menunggu lampiran");
  const daftar = async (k) => Object.fromEntries((await A[k]("/lampiran")).d.jenis.map((j) => [j.kode, j]));
  r = [await daftar("koordinator"), await daftar("rph"), await daftar("gudang"), await daftar("bank"), await daftar("dokter")];
  assert(r.map((x) => Object.keys(x).join()).join("|") === "FOTO_PENDATAAN|FOTO_TERIMA,FOTO_KEMAS|FOTO_GUDANG|BUKTI_TRANSFER|SKSH" && (await A.juleha("/lampiran")).s === 403, "setiap peran hanya mendapat jenis lampiran tahapnya");
  assert(r[0].FOTO_PENDATAAN.menunggu === 4 && r[3].BUKTI_TRANSFER.baris[0].objek === "TRF48-00001" && r[1].FOTO_TERIMA.total === 0 && r[2].FOTO_GUDANG.total === 0 && r[4].SKSH.total === 4 && r[4].SKSH.menunggu === 0, "yang tahapnya belum terjadi dan yang sudah punya lampiran tidak ditawarkan");

  console.log("Lampiran di setiap tahap");
  const unggah = (k, jenis, objek, berkas) => A[k]("/lampiran", { jenis, objek, berkas });
  assert((await unggah("koordinator", "FOTO_PENDATAAN", "ET-700001", jpeg("data"))).s === 201 && (await unggah("koordinator", "FOTO_PENDATAAN", "ET-700002", jpeg("data"))).s === 409, "foto pendataan tersimpan, dan foto yang sama tidak bisa dipakai lagi");
  assert((await unggah("rph", "FOTO_TERIMA", "ET-700001", jpeg("terima"))).s === 404 && (await unggah("rph", "SKSH", "ET-700001", pdf)).s === 403 && (await unggah("koordinator", "FOTO_PENDATAAN", "ET-700001", pdf)).s === 422 && (await unggah("gudang", "PAKET_BERMASALAH", "PKT48-000001-1", jpeg("p"))).s === 422, "lampiran di luar tahap, hak, atau jenisnya ditolak");
  assert((await unggah("bank", "BUKTI_TRANSFER", "TRF48-00001", Buffer.from("%PDF-1.4\n" + "y".repeat(2000)).toString("base64"))).s === 201 && (await unggah("keuangan", "MUTASI", "TRF48-00001", jpeg("mutasi"))).s === 201 && (await unggah("keuangan", "BUKTI_TRANSFER", "TRF48-00001", jpeg("m2"))).s === 403, "bank mengunggah bukti transfer dan LAZ mengunggah mutasi rekeningnya");
  assert((await A.pengawas("/transfer/TRF48-00001")).d.lampiran.map((x) => x.jenis).join() === "BUKTI_TRANSFER,MUTASI" && await db.query("DELETE FROM lampiran").then(() => false, () => true), "pengawas melihat keduanya, dan lampiran tidak bisa dihapus");

  console.log("Penyembelihan tanpa sinyal");
  const hariIni = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10), B = (await A.perencana("/batch", { laz_id: 1, rph_id: 106, jumlah: 4, jadwal: hariIni })).d.nomor;
  await A.operator(`/batch/${B}/putus`, { setuju: true });
  for (const e of ekor) await A.rph(`/hewan/${e}/terima`, { bobot: "26,2" });
  r = await koreksi("rph", "BOBOT_TERIMA", ekor[3], "27,4");
  assert((await A.pRph(`/koreksi/${r.d.id}/putus`, { setuju: true })).s === 200 && (await A.rph("/hewan/" + ekor[3])).d.hewan.bobot_terima === 27.4, "bobot di RPH dikoreksi dengan persetujuan pimpinan RPH");
  assert((await unggah("rph", "FOTO_TERIMA", ekor[0], jpeg("terima"))).s === 201, "foto penerimaan bisa ditambahkan setelah hewan diterima");
  r = await koreksi("rph", "BOBOT_TERIMA", ekor[2], "28"); const telat = r.d.id;
  for (const e of ekor) await A.dokter(`/hewan/${e}/antemortem`, { layak: true });
  assert((await A.pRph(`/koreksi/${telat}/putus`, { setuju: true })).s === 409, "koreksi yang terlambat disetujui ditolak karena langkah berikutnya sudah berjalan");
  await db.query("UPDATE hewan SET antemortem_pada = now() - interval '5 hours', diterima_pada = now() - interval '6 hours'");
  const w = lalu(90), kS = { foto: jpeg("sembelih1"), lokasi: GPS, waktu_perangkat: w, luring: true, kiriman_id: randomUUID() };
  await A.juleha(`/hewan/${ekor[0]}/sembelih`, kS);
  assert((await A.juleha(`/hewan/${ekor[0]}/sembelih`, kS)).d.ulang === true, "foto yang terkirim dua kali karena jawabannya hilang tidak ditolak sebagai foto ganda");
  r = (await A.mutu("/hewan/" + ekor[0])).d;
  assert(r.hewan.waktu === w && r.hewan.luring === true && r.kiriman.length === 1 && r.kiriman[0].luring === true, "waktu penyembelihan diambil dari ponsel dan ditandai direkam tanpa sinyal");
  for (const [i, wt, ket] of [[1, lalu(60 * 24 * 5), "terlalu lama"], [2, lalu(60 * 5.5), "sebelum pemeriksaan dokter hewan"], [3, lalu(-60), "di masa depan"]]) {
    await A.juleha(`/hewan/${ekor[i]}/sembelih`, { foto: jpeg("s" + i), lokasi: GPS, waktu_perangkat: wt, luring: true, kiriman_id: randomUUID() });
    r = (await A.mutu("/hewan/" + ekor[i])).d; assert(Math.abs(new Date(r.hewan.waktu) - Date.now()) < 10000 && r.hewan.luring === false && r.kiriman[0].luring === true, `jam ponsel ${ket} tidak dipakai`);
  }
  for (const e of ekor.slice(0, 2)) { await A.mutu(`/hewan/${e}/putus-bukti`, { sah: true }); await A.rph(`/hewan/${e}/karkas`, { kg: "8,1" }); }

  console.log("Karkas, paket, dan mustahik");
  r = await koreksi("rph", "KARKAS", ekor[0], "9,2"); await A.pRph(`/koreksi/${r.d.id}/putus`, { setuju: true });
  assert((await A.rph("/hewan/" + ekor[0])).d.hewan.karkas_kg === 9.2, "berat karkas dikoreksi sebelum dikemas");
  for (const e of ekor.slice(0, 2)) await A.rph(`/hewan/${e}/kemas`, { berat: ["2", "2", "2", "2"] });
  const P = (await A.rph("/paket")).d.baris.map((x) => x.nomor).sort();
  assert((await koreksi("rph", "KARKAS", ekor[0], "8")).s === 409 && (await koreksi("rph", "BERAT_PAKET", P[0], "4")).s === 422, "karkas terkunci setelah dikemas, dan jumlah paket tidak boleh melebihi karkas");
  r = await koreksi("rph", "BERAT_PAKET", P[0], "2,3");
  assert((await A.pRph(`/koreksi/${r.d.id}/putus`, { setuju: true })).s === 200 && (await A.rph("/paket/" + P[0])).d.paket.berat === 2.3, "berat paket dikoreksi");
  assert((await unggah("rph", "FOTO_KEMAS", P[0], jpeg("kemas"))).s === 201 && (await unggah("gudang", "FOTO_GUDANG", P[0], jpeg("gudang"))).s === 409, "foto pengemasan tersimpan, foto gudang menunggu paketnya diterima");
  assert((await daftar("koordinator")).FOTO_PENDATAAN.menunggu === 3 && (await daftar("rph")).FOTO_KEMAS.menunggu === P.length - 1, "yang sudah diunggah hilang dari daftar");
  await A.gudang("/paket/masuk", { nomor: P });
  r = (await daftar("gudang")).FOTO_GUDANG;
  assert(r.menunggu === P.length && r.baris.every((x) => P.includes(x.objek)), "paket yang baru diterima menunggu foto gudang");
  assert((await unggah("gudang", "FOTO_GUDANG", P[0], jpeg("gudang"))).s === 201, "foto gudang tersimpan setelah paket diterima");
  assert((await A.gudang(`/paket/${P[7]}/lapor`, { sebab: "RUSAK", alasan: "plastiknya sobek" })).s === 422 && (await A.gudang(`/paket/${P[7]}/lapor`, { sebab: "RUSAK", alasan: "plastiknya sobek", foto: jpeg("rusak") })).s === 200 && (await A.program("/paket/" + P[7])).d.lampiran[0].jenis === "PAKET_BERMASALAH", "paket rusak wajib berfoto, dan LAZ melihat fotonya");
  await A.program("/titik", { titik: "Balai Desa Uji", desa: "Desa Uji", kab_kota: "Kab. Grobogan", mustahik: [1, 2, 3].map((i) => ({ nama: `Tertutup Salah${i}`, alamat: `Gang Rahasia ${i}` })) });
  const titik = (await A.program("/titik")).d.titik[0].id, M = (await A.program("/titik/" + titik)).d.mustahik;
  r = await koreksi("program", "NAMA_MUSTAHIK", M[0].id, "Tertutup Betul");
  assert(r.s === 201 && !JSON.stringify((await db.query("SELECT lama, baru FROM koreksi WHERE bidang = 'NAMA_MUSTAHIK'")).rows).includes("Tertutup") && !JSON.stringify((await A.pimpinan("/koreksi")).d).includes("Tertutup Betul") && (await A.pengawas("/koreksi")).d.baris.find((x) => x.bidang === "NAMA_MUSTAHIK").baru === null, "nama mustahik terenkripsi, tersamar untuk akun demo, dan tidak tampil bagi pengawas");
  assert((await A.pimpinan(`/koreksi/${r.d.id}/putus`, { setuju: true })).s === 200 && (await db.query("SELECT 1 FROM mustahik WHERE id = $1 AND nama_enc IS NOT NULL", [M[0].id])).rowCount === 1, "pimpinan LAZ menyetujui koreksi mustahik");
  const petugas = (await A.gudang("/surat")).d.petugas[0].id, J = (await A.gudang("/surat", { titik_id: titik, jumlah: 3, petugas_id: petugas })).d.nomor;
  await A.kirim(`/surat/${J}/berangkat`, { jumlah: 3 });
  await db.query("UPDATE surat_jalan SET berangkat_pada = now() - interval '4 hours'");
  const antar = (await A.kirim("/surat/" + J)).d.paket, wS = lalu(120), kT = { foto: jpeg("serah"), ttd: jpeg("ttd"), lokasi: GPS, waktu_perangkat: wS, luring: true, kiriman_id: randomUUID() };
  assert(!(await A.pimpinan("/koreksi")).d.baris.some((x) => /Betul/.test(JSON.stringify(x))) && antar.length === 3, "tiga paket dibawa petugas pengiriman");
  assert((await A.kirim(`/paket/${antar[0].nomor}/serah`, kT)).s === 201 && (await A.kirim(`/paket/${antar[0].nomor}/serah`, kT)).d.ulang === true, "serah terima tanpa sinyal terkirim sekali walau diulang");
  r = (await A.kirim("/paket/" + antar[0].nomor)).d;
  assert(r.serah.luring === true && r.paket.diterima_pada === wS, "waktu serah terima diambil dari ponsel");
  assert((await koreksi("program", "ALAMAT_MUSTAHIK", (await db.query("SELECT mustahik_id FROM serah_terima")).rows[0].mustahik_id, "Alamat Lain")).s === 409, "mustahik yang sudah menerima paket tidak bisa dikoreksi");

  console.log("Laporan kendala");
  assert((await A.juleha("/kendala", { jenis: "HEWAN_MATI", uraian: "x" })).s === 422 && (await A.juleha("/kendala", { jenis: "APA", uraian: "tidak dikenal" })).s === 422, "laporan wajib berjenis dan berpenjelasan");
  r = await Promise.all([A.juleha("/kendala", { jenis: "HEWAN_MATI", objek: "et-700003", uraian: "Hewan Tergeletak di kandang", mendesak: true, foto: jpeg("mati") }), A.gudang("/kendala", { jenis: "SUHU_GUDANG", uraian: "suhu naik ke minus sembilan" })]);
  assert(r.map((x) => x.d.nomor).sort().join() === "KDL48-00001,KDL48-00002", "dua laporan bersamaan mendapat nomor berurutan");
  const kdl = (await A.pRph("/kendala")).d;
  assert(kdl.total === 1 && kdl.baris[0].mendesak && (await A.pLogistik("/kendala")).d.baris[0].jenis === "SUHU_GUDANG" && (await A.pLogistik("/kendala/" + kdl.baris[0].id)).s === 404 && (await A.pengawas("/kendala")).d.total === 2, "setiap lembaga melihat laporannya sendiri, Kementerian melihat semuanya");
  assert((await A.pRph("/kendala/" + kdl.baris[0].id)).d.lampiran.length === 1 && (await A.pLogistik(`/kendala/${kdl.baris[0].id}/tangani`, { tindak_lanjut: "bukan milik saya" })).s === 404 && (await A.juleha(`/kendala/${kdl.baris[0].id}/tangani`, { selesai: true, tindak_lanjut: "beres" })).s === 403, "fotonya terbuka, dan hanya pimpinan lembaganya yang menangani");
  assert((await A.pRph(`/kendala/${kdl.baris[0].id}/tangani`, { tindak_lanjut: "dokter hewan dipanggil" })).s === 200 && (await A.pRph(`/kendala/${kdl.baris[0].id}/tangani`, { selesai: true, tindak_lanjut: "hewan diganti" })).s === 200 && (await A.pRph(`/kendala/${kdl.baris[0].id}/tangani`, { selesai: true, tindak_lanjut: "hewan diganti" })).s === 409, "kendala ditangani lalu ditutup sekali");
  assert((await db.query("SELECT count(selesai)::int AS n FROM sla_jam WHERE kode = 'KENDALA'")).rows[0].n === 1, "jam SLA kendala berhenti saat laporannya selesai");

  console.log("Rekap harian");
  r = (await A.juleha("/rekap")).d;
  assert(r.semua === false && r.baris.length === 5 && r.baris.every((x) => x.aktor === "demo.juleha") && r.baris.some((x) => x.luring), "juleha merekap pekerjaannya sendiri, tanpa catatan masuk");
  r = (await A.pRph("/rekap")).d;
  assert(r.semua && new Set(r.baris.map((x) => x.aktor)).size >= 4 && !r.baris.some((x) => x.aktor === "demo.gudang") && !JSON.stringify(r).includes("Tergeletak"), "pimpinan merekap seluruh lembaganya saja, tanpa isian bebas");
  assert((await A.pRph("/rekap?tanggal=2020-01-01")).d.baris.length === 0 && (await A.pRph("/rekap?tanggal=kemarin")).s === 422, "rekap mengikuti tanggalnya");

  console.log("Jejak audit");
  assert((await A.auditor("/audit/verifikasi")).d.utuh, "rantai tetap utuh");
  const audit = JSON.stringify((await db.query("SELECT isi FROM audit")).rows);
  assert(!/Tertutup|Rahasia|Tergeletak|salah ketik|sobek/.test(audit) && audit.includes("KOREKSI_DISETUJUI"), "tanpa nama mustahik dan tanpa isian bebas");
  console.log("Semua uji modul lapangan lulus.");
} finally { await s?.tutup(); await db.end(); rmSync(folder, { recursive: true, force: true }); }
