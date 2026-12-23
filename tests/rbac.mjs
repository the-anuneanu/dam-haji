// Uji peran, pemisahan tugas, simulasi pembayaran sampai dana diterima LAZ, dan migrasi dari data lama.
// Jalankan: TEST_DATABASE_URL=postgres://... npm run test:rbac
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { assert, cli, db, klien, kosongkan, root, server } from "./bantu.mjs";
const { PERAN } = createRequire(import.meta.url)("../lib/peran.js");
const { hitungBatas } = createRequire(import.meta.url)("../lib/sla.js");
const demo = { MODE_DEMO: "1" };
let s;
try {
  console.log("Migrasi dari data tahap 1-3");
  await kosongkan();
  await db.query(readFileSync(path.join(root, "lib/migrasi/001_awal.sql"), "utf8"));
  await db.query("CREATE TABLE migrasi (nama text PRIMARY KEY, pada timestamptz NOT NULL DEFAULT now()); INSERT INTO migrasi (nama) VALUES ('001_awal.sql')");
  await db.query(`INSERT INTO pengguna (username, nama, peran, laz_id, sandi, aktif) VALUES ('lama.admin','A','admin',NULL,'x:y',true),('lama.amil','B','amil',7,'x:y',true),('lama.awas','C','pengawas',NULL,'x:y',false);
    INSERT INTO impor (label, tahun_h, sha256, baris, tiruan) VALUES ('lama', 1446, 'x', 3, false);
    INSERT INTO jemaah (porsi, nama, tgl_lahir, alamat, kab_kota, prioritas_lansia, impor_id) SELECT '991111111' || i, 'LAMA RAHASIA ' || i, '1960-01-01', 'JL. RAHASIA', 'KAB. TUBAN', false, 1 FROM generate_series(1, 3) i;
    INSERT INTO dam (nomor, tahun_h, jemaah_id, laz_id, nominal, nik_enc, nik_samar, hp_enc, hp_samar, kanal, didaftarkan_pada, status)
      SELECT 'DAM48-00000' || i, 1448, i, 1, 3500000, 'x', 'x', 'x', 'x', 'jemaah', now(), CASE i WHEN 3 THEN 'DIBATALKAN' ELSE 'MENUNGGU_PEMBAYARAN' END FROM generate_series(1, 3) i;
    UPDATE musim SET nomor_terakhir = 3`);
  let hash = "0".repeat(64);
  for (let no = 1; no <= 3; no++) {
    const isi = JSON.stringify({ no, waktu: "2026-12-22T01:00:00.000Z", aktor: "demo-jemaah", aksi: "DAM_TERDAFTAR", laz: 1, dam: "DAM48-00000" + no, data: {} }), h = createHash("sha256").update(hash + "\n" + isi).digest("hex");
    await db.query("INSERT INTO audit VALUES ($1,$2,$3,$4,1,$5)", [no, isi, hash, h, "DAM48-00000" + no]); hash = h;
  }
  const potret = async () => JSON.stringify((await Promise.all(["jemaah", "impor", "dam", "SELECT no, isi, hash_sebelum, hash, laz_id, dam_nomor FROM audit WHERE no <= 3"].map((t) => db.query(t.startsWith("SELECT") ? t : `SELECT * FROM ${t} ORDER BY id`)))).map((r) => r.rows));
  const sebelum = await potret();
  let r = cli("akun-demo.js", [], demo);
  assert(r.kode === 0, "migrasi dan akun demo berjalan di atas data lama" + (r.kode ? r.teks : ""));
  const sandi = r.teks.match(/semuanya: (\S+)/)[1];
  assert((await potret()) === sebelum, "jemaah, pendaftaran, dan jejak audit lama tidak berubah sedikit pun");
  const { rows: lama } = await db.query("SELECT username, peran, lembaga_id, status FROM pengguna WHERE username LIKE 'lama%' ORDER BY id");
  assert(JSON.stringify(lama.map((p) => [p.peran, p.lembaga_id, p.status])) === '[["admin_platform",104,"AKTIF"],["amil_pendaftaran",7,"AKTIF"],["pengawas_kementerian",101,"DICABUT"]]', "akun lama dipetakan ke peran baru");
  assert((await db.query("SELECT count(*)::int AS n FROM pembayaran")).rows[0].n === 2, "pendaftaran lama yang belum dibayar mendapat nomor VA");
  assert(cli("akun-demo.js", [], {}).kode === 1 && cli("akun-demo.js", [], { ...demo, APP_ENV: "production" }).kode === 1, "akun demo ditolak di luar mode demo dan di produksi");
  assert(cli("buat-pengguna.js", ["x.juleha", "juleha:BAZNAS"]).kode === 1 && cli("buat-pengguna.js", ["x.bank", "petugas_bank:BAZNAS"]).kode === 1, "peran tahap berikutnya dan peran milik lembaga lain ditolak");
  cli("impor-daftar.js", ["--tiruan", "100"], demo);

  s = await server(3995, demo);
  const publik = klien(s.url), A = {};
  for (const [k, un] of Object.entries({ bank: "petugas-bank", otorisasi: "otorisasi-bank", rekon: "rekonsiliasi", keuangan: "keuangan-laz", pimpinan: "pimpinan-laz", admin: "admin-laz", pengawas: "pengawas", penetapan: "penetapan", auditor: "auditor", platform: "platform", operator: "operator", rph: "rph", logistik: "logistik", gudang: "gudang", program: "pelaksana-laz", perencana: "perencana", koordinator: "koordinator", dokter: "dokter-hewan", juleha: "juleha", mutu: "pengawas-mutu", pimpinanRph: "pimpinan-rph", pimpinanLogistik: "pimpinan-logistik", pimpinanDokter: "pimpinan-dokter" })) {
    A[k] = klien(s.url); r = await A[k]("/masuk", { username: "demo." + un, sandi }, { "x-real-ip": "10.1.0.1" });
    if (r.s !== 200) throw new Error("GAGAL: masuk " + un);
  }
  assert((await publik("/audit/verifikasi")).d.utuh, "rantai lama dan catatan baru tersambung utuh");

  console.log("Pembayaran oleh jemaah");
  const tiketUntuk = async (porsi, hp = "0800123456") => {
    const kunci = (await publik("/jemaah/cari", { q: porsi })).d.baris[0].kunci, o = (await publik("/otp/kirim", { kunci, hp }, { "x-real-ip": "10.2.0." + porsi.slice(-2) })).d;
    return (await publik("/otp/cek", { otp: o.otp, kode: o.kode_simulasi })).d;
  };
  const { rows: J } = await db.query("SELECT porsi, nama FROM jemaah WHERE porsi LIKE '990%' ORDER BY id LIMIT 6");
  const D = [];
  for (const [i, j] of J.entries()) {
    const { tiket } = await tiketUntuk(j.porsi);
    r = await publik("/dam", { tiket, nik: "1234567890123456", laz_id: i === 5 ? 7 : 1, pernyataan: true });
    D.push({ nomor: r.d.nomor, tiket, va: r.d.pembayaran.va });
  }
  assert(D[0].nomor === "DAM48-000004" && D[0].va === "0000144800000004", "pendaftaran baru mendapat VA simulasi berawalan 0000");
  assert((await publik(`/dam/${D[1].nomor}/bayar-simulasi`, { tiket: D[0].tiket })).s === 404 && (await publik(`/dam/${D[1].nomor}/bayar-simulasi`, {})).s === 410, "hanya pemilik tiket OTP yang bisa membayar DAM-nya");
  const dobel = await Promise.all([1, 2, 3].map(() => publik(`/dam/${D[0].nomor}/bayar-simulasi`, { tiket: D[0].tiket })));
  assert(dobel.map((x) => x.s).sort().join() === "200,409,409", "pembayaran bersamaan hanya tercatat sekali");
  r = dobel.find((x) => x.s === 200);
  assert(r.d.dam.status === "LUNAS" && r.d.dam.nama === J[0].nama && /^SIM-/.test(r.d.dam.pembayaran.referensi), "jemaah menerima status lunas dan data kuitansinya");
  assert((await publik(`/dam/${D[0].nomor}/batal`, { tiket: D[0].tiket, alasan: "berubah pikiran" })).s === 409, "DAM lunas tidak bisa dibatalkan");
  for (const d of [D[1], D[2], D[5]]) await publik(`/dam/${d.nomor}/bayar-simulasi`, { tiket: d.tiket });
  assert(!/"va"|"referensi"/.test(JSON.stringify((await publik("/dam/" + D[0].nomor)).d)), "pengunjung tanpa akun tidak melihat VA dan referensi orang lain");

  console.log("Matriks hak akses");
  const rute = { "dam.daftar": ["/jemaah/cari", { q: "siti" }], "dam.lihat": ["/dam"], "dana.lihat": ["/transfer"], "transfer.siapkan": ["/transfer", {}], "transfer.putus": ["/transfer/TRF48-99999/putus", { setuju: true }], "dana.terima": ["/transfer/TRF48-99999/terima", { nominal: 1 }],
    "dana.sahkan": ["/transfer/TRF48-99999/sahkan", {}], "rekon.lihat": ["/rekonsiliasi"], "rekon.jalankan": ["/rekonsiliasi", {}], "selisih.jelaskan": ["/selisih/999/jelaskan", { penjelasan: "contoh" }], "selisih.setuju": ["/selisih/999/setuju", {}], "sla.lihat": ["/sla"], "sla.atur": ["/sla/TIDAK_ADA", { nilai: 1 }],
    "akun.lihat": ["/akun"], "akun.usul": ["/akun", {}], "akun.putus": ["/akun/999/putus", { setuju: true }], "peran.lihat": ["/peran"], "audit.lihat": ["/audit"], "dam.batal": ["/dam/DAM48-999999/batal", { alasan: "contoh" }], "dam.bayar": ["/dam/DAM48-999999/bayar-simulasi", {}],
    "hewan.lihat": ["/hewan"], "hewan.catat": ["/hewan", {}], "hewan.periksa": ["/sksh", {}], "alokasi.ajukan": ["/batch", {}], "alokasi.putus": ["/batch/TIDAK-ADA/putus", { setuju: true }], "hewan.terima": ["/hewan/ET-999999/terima", { bobot: 26 }],
    "sembelih.catat": ["/hewan/ET-999999/sembelih", {}], "bukti.sahkan": ["/hewan/ET-999999/putus-bukti", { sah: true }], "karkas.catat": ["/hewan/ET-999999/karkas", { kg: 8 }],
    "distribusi.lihat": ["/paket"], "paket.kemas": ["/hewan/ET-999999/kemas", { berat: [2, 2, 2, 2] }], "gudang.masuk": ["/paket/masuk", {}], "surat.susun": ["/surat", {}], "paket.serah": ["/surat/SJ48-99999/berangkat", {}], "paket.lapor": ["/paket/PKT48-999999-1/lapor", {}],
    "mitra.lihat": ["/mitra"], "mitra.periksa": ["/mitra/MTR-99999/periksa", { sah: true }], "mitra.survei": ["/mitra/MTR-99999/survei", { layak: true, kapasitas: 1 }], "mitra.tetapkan": ["/mitra/MTR-99999/tetapkan", { putusan: "SETUJU" }], "penugasan.susun": ["/penugasan", {}], "penugasan.tetapkan": ["/penugasan/putus", {}],
    "lampiran.unggah": ["/lampiran", {}], "kendala.lihat": ["/kendala"], "kendala.lapor": ["/kendala", {}], "kendala.tangani": ["/kendala/999999/tangani", { tindak_lanjut: "diperiksa" }], "koreksi.lihat": ["/koreksi"], "koreksi.ajukan": ["/koreksi", {}], "koreksi.putus": ["/koreksi/999999/putus", { setuju: true }], "rekap.lihat": ["/rekap"],
    "selisih-paket.putus": ["/paket/PKT48-999999-1/putus-selisih", {}], "mustahik.catat": ["/titik", {}], "sertifikat.lihat": ["/dam/DAM48-999999/sertifikat"], "sertifikat.tahan": ["/dam/DAM48-999999/sertifikat/tahan", {}], "sertifikat.lepas": ["/dam/DAM48-999999/sertifikat/lepas", {}] };
  const kode = { bank: "petugas_bank", otorisasi: "pejabat_otorisasi_bank", rekon: "petugas_rekonsiliasi", keuangan: "keuangan_laz", pimpinan: "pimpinan_laz", admin: "admin_lembaga", pengawas: "pengawas_kementerian", penetapan: "pejabat_penetapan", auditor: "auditor", platform: "admin_platform", operator: "pimpinan_operator", rph: "petugas_rph", logistik: "petugas_pengiriman", gudang: "petugas_gudang", program: "pelaksana_program", perencana: "perencana_operator", koordinator: "koordinator_wilayah", dokter: "dokter_hewan", juleha: "juleha", mutu: "pengawas_mutu_rph", pimpinanRph: "pimpinan_rph", pimpinanLogistik: "pimpinan_logistik", pimpinanDokter: "pimpinan_dokter_hewan" };
  let salah = [], periksa = 0;
  for (const [k, api] of Object.entries(A)) for (const [hak, [jalur, body]] of Object.entries(rute)) {
    const st = (await api(jalur, body)).s; periksa++;
    if ((st === 403) === PERAN[kode[k]].hak.includes(hak)) salah.push(`${k} ${hak} ${st}`);
  }
  assert(!salah.length, `${periksa} kombinasi peran dan hak sesuai rancangan ${salah.join("; ")}`);
  assert(cli("buat-pengguna.js", ["x.peternak", "mitra_peternak:LOGISTIKSIM"]).kode === 1, "peran yang belum punya hak belum bisa dibuatkan akun");
  assert((await publik("/transfer")).s === 403 && (await publik("/akun")).s === 403 && (await publik("/transfer", { laz_id: 1 })).s === 403, "pengunjung tanpa akun tidak bisa membuka dana dan akun");
  r = await A.auditor("/audit");
  assert(r.d.baris.some((a) => a.hasil === "DITOLAK" && a.aksi === "AKSES" && a.peran) && (await db.query("SELECT 1 FROM audit WHERE isi::json->>'peran' = 'auditor' AND isi::json->>'hasil' = 'DITOLAK'")).rowCount > 0, "penolakan tercatat beserta perannya");
  assert((await publik("/audit")).d.baris.every((a) => a.dam), "pengunjung tanpa akun hanya melihat kejadian DAM");

  console.log("Transfer dan penerimaan");
  r = (await A.bank("/transfer")).d;
  assert(r.siap.length === 2 && r.siap[0].jumlah === 3 && r.siap[0].nominal === 10500000, "dana lunas terkumpul per LAZ");
  const siap = await Promise.all([1, 2].map(() => A.bank("/transfer", { laz_id: 1 })));
  assert(siap.map((x) => x.s).sort().join() === "201,409", "dana yang sama tidak bisa disiapkan dua kali");
  const T = "TRF48-00001";
  assert((await A.bank("/transfer/" + T + "/putus", { setuju: true })).s === 403, "penyiap tidak bisa menyetujui transfernya");
  assert(await db.query("UPDATE transfer SET diputus_oleh = disiapkan_oleh").then(() => false, () => true), "database juga menolak penyiap yang merangkap penyetuju");
  assert((await A.otorisasi(`/transfer/${T}/putus`, { setuju: false })).s === 422 && (await A.otorisasi(`/transfer/${T}/putus`, { setuju: false, alasan: "daftar belum lengkap" })).s === 200, "penolakan wajib beralasan");
  assert((await A.bank("/transfer")).d.siap[0].jumlah === 3, "dana dari transfer yang ditolak kembali menunggu");
  await A.bank("/transfer", { laz_id: 1 }); await A.bank("/transfer", { laz_id: 7 });
  const T2 = "TRF48-00002", T3 = "TRF48-00003";
  assert((await A.keuangan(`/transfer/${T2}/terima`, { nominal: 10500000 })).s === 409, "dana belum bisa dikonfirmasi sebelum ditransfer");
  assert((await A.otorisasi(`/transfer/${T2}/putus`, { setuju: true })).s === 200 && (await A.otorisasi(`/transfer/${T3}/putus`, { setuju: true })).s === 200, "pejabat otorisasi menyetujui");
  assert((await publik("/dam/" + D[0].nomor)).d.dam.status === "DANA_DITERUSKAN", "status DAM ikut berubah");
  assert((await A.keuangan(`/transfer/${T3}/terima`, { nominal: 3500000 })).s === 404 && (await A.keuangan("/transfer/" + T3)).s === 404 && !JSON.stringify((await A.keuangan("/transfer")).d).includes(T3), "LAZ lain tidak melihat dan tidak bisa menerima transfer ini");
  assert((await A.keuangan("/dam/" + D[5].nomor)).s === 404, "pendaftar LAZ lain tertutup");
  assert((await A.keuangan(`/transfer/${T2}/terima`, { nominal: "10500000" })).s === 422, "nominal harus angka");
  r = await A.keuangan(`/transfer/${T2}/terima`, { nominal: 10400000 });
  assert(r.d.selisih === -100000, "selisih otomatis ditandai");
  assert((await A.pimpinan(`/transfer/${T2}/sahkan`, {})).s === 409, "penerimaan berselisih belum bisa disahkan");
  const id = (await A.rekon("/rekonsiliasi")).d.selisih[0].id;
  assert((await A.pimpinan(`/selisih/${id}/setuju`, {})).s === 409, "selisih harus dijelaskan dulu");
  await A.rekon(`/selisih/${id}/jelaskan`, { penjelasan: "biaya transfer terpotong" });
  assert((await A.pimpinan(`/selisih/${id}/setuju`, {})).s === 200 && (await A.pimpinan(`/transfer/${T2}/sahkan`, {})).s === 409, "persetujuan LAZ saja belum cukup");
  assert((await A.otorisasi(`/selisih/${id}/setuju`, {})).s === 200 && (await A.pimpinan(`/transfer/${T2}/sahkan`, {})).s === 200, "setelah LAZ dan bank setuju, penerimaan disahkan");
  const pantau = await tiketUntuk(J[0].porsi);
  assert(pantau.dam.transfer.diteruskan_pada && pantau.dam.transfer.diterima_pada, "jemaah bisa memantau dananya sampai di LAZ");

  console.log("Rekonsiliasi dan SLA");
  r = await A.rekon("/rekonsiliasi", {});
  assert(r.d.diperiksa === 4 && r.d.janggal === 0, "semua pembayaran cocok");
  await db.query("UPDATE dam SET status = 'LUNAS' WHERE nomor = $1", [D[1].nomor]);
  assert((await A.rekon("/rekonsiliasi", {})).d.janggal === 1, "status yang diubah langsung di database terdeteksi");
  await db.query("UPDATE dam SET status = 'DANA_DITERUSKAN' WHERE nomor = $1", [D[1].nomor]);
  r = (await A.pengawas("/rekonsiliasi")).d.baris.find((b) => b.laz.includes("BAZNAS"));
  assert(r.masuk === 10500000 && r.diteruskan === 10500000 && r.diterima === 10400000 && r.selisih === -100000, "ringkasan rekonsiliasi benar");
  r = (await A.bank("/ringkasan")).d;
  assert(r.harian.length === 14 && r.harian.at(-1).nominal === 14000000 && r.dana.masuk === 14000000 && r.dana.diteruskan === 14000000 && r.dana.diterima === 10400000 && r.dana.selisih === -100000, "angka dasbor bank sesuai dengan transaksinya");
  assert(r.per_laz.find((l) => l.nama.includes("BAZNAS")).diteruskan === 3 && !r.audit_kelompok && !r.per_kab.length, "dasbor bank tanpa asal jemaah dan tanpa rekap audit");
  r = (await A.keuangan("/ringkasan")).d;
  assert(r.dana.masuk === 10500000 && !r.per_laz.length && !r.audit_kelompok, "dasbor LAZ hanya memuat dananya sendiri");
  r = (await A.pengawas("/ringkasan")).d;
  assert(r.audit_kelompok.reduce((a, k) => a + k.n, 0) === (await db.query("SELECT count(*)::int AS n FROM audit")).rows[0].n, "rekap jejak audit pengawas lengkap");
  r = (await publik("/ringkasan")).d;
  assert(!r.dana && !r.harian && !r.audit_kelompok, "pengunjung tanpa akun tidak menerima angka transaksi dan audit");
  const wib = (t) => new Date(t + "+07:00"), batas = (...a) => hitungBatas(...a).getTime();
  assert(batas({ satuan: "HARI_KERJA", nilai: 1 }, wib("2026-12-25T10:00")) === wib("2026-12-28T10:00").getTime(), "1 hari kerja dari Jumat jatuh di Senin");
  assert(batas({ satuan: "JAM_ESOK", nilai: 10 }, wib("2026-12-22T03:00")) === wib("2026-12-23T10:00").getTime(), "rekonsiliasi jatuh pukul 10.00 WIB esok harinya");
  assert(batas({ satuan: "JADWAL" }, wib("2026-12-22T03:00"), "2027-01-06") === wib("2027-01-07T00:00").getTime(), "transfer jatuh di akhir hari jadwal resmi");
  r = Object.fromEntries((await A.pengawas("/sla")).d.target.map((t) => [t.kode, t]));
  assert(r.TRANSFER.tepat === 4 && r.TERIMA_DANA.tepat === 1 && r.TERIMA_DANA.berjalan === 1 && r.SELISIH.tepat === 1 && r.REKONSILIASI.berjalan === 1, "jam SLA mulai dan berhenti dari kejadiannya");
  await db.query("UPDATE sla_jam SET mulai = now() - interval '3 days', batas = now() - interval '1 day' WHERE kode = 'TERIMA_DANA' AND selesai IS NULL");
  assert((await A.pengawas("/sla")).d.target.find((t) => t.kode === "TERIMA_DANA").terlambat === 1, "pekerjaan yang lewat batas tampil terlambat");
  const lama2 = (await db.query("SELECT batas FROM sla_jam ORDER BY id")).rows.map((x) => +x.batas).join();
  assert((await A.platform("/sla/TERIMA_DANA", { nilai: 2 })).s === 200 && (await A.platform("/sla/TRANSFER", { nilai: 2 })).s === 409 && lama2 === (await db.query("SELECT batas FROM sla_jam ORDER BY id")).rows.map((x) => +x.batas).join(), "target usulan bisa diubah tanpa mengubah pekerjaan yang berjalan; jadwal resmi tidak");

  console.log("Bank lain");
  await db.query("INSERT INTO lembaga (id, jenis, kode, nama) VALUES (199, 'BANK', 'BANKLAIN', 'Bank lain')");
  const akunBaru = (n, p) => cli("buat-pengguna.js", [n, p, n]).teks.match(/Kata sandi\s+: (\S+)/)[1];
  const lain = klien(s.url), asli = klien(s.url), sandiAsli = akunBaru("asli.pimpinan", "pimpinan_laz:BAZNAS");
  await lain("/masuk", { username: "bank.lain", sandi: akunBaru("bank.lain", "petugas_bank:BANKLAIN") });
  assert((await lain("/dam")).d.total === 0 && (await lain("/transfer")).d.transfer.length === 0 && (await lain("/transfer/" + T2)).s === 404 && (await lain("/dam/" + D[0].nomor)).s === 404 && (await lain("/ringkasan")).d.terdaftar === 0, "bank hanya melihat transaksinya sendiri");
  await asli("/masuk", { username: "asli.pimpinan", sandi: sandiAsli });

  console.log("Data pribadi");
  const rahasia = [...J.map((j) => j.porsi), ...(await db.query("SELECT DISTINCT nama FROM jemaah WHERE nama LIKE '% %'")).rows.map((x) => x.nama), "9911111111", "RAHASIA", "1960-01-01"];
  let bocor = [];
  for (const [k, api] of Object.entries(A)) for (const jalur of ["/dam", "/dam?q=LAMA", "/dam/DAM48-000001", "/dam/" + D[0].nomor, "/transfer", "/transfer/" + T2, "/rekonsiliasi", "/sla", "/akun", "/audit", "/ringkasan", "/saya"]) {
    const t = JSON.stringify((await api(jalur)).d).replace(/"contoh":\[[^\]]*\]/, ""); // contoh nomor porsi tiruan memang ditampilkan
    if (rahasia.some((x) => t.includes(x))) bocor.push(k + " " + jalur);
  }
  assert(!bocor.length, "tidak ada akun demo yang menerima nama atau nomor porsi lengkap " + bocor.join("; "));
  assert((await A.pimpinan("/dam?q=991111")).d.total === 0, "akun demo tidak bisa menebak potongan nomor porsi");
  assert((await asli("/dam/DAM48-000001")).d.dam.nama === "LAMA RAHASIA 1", "pimpinan LAZ dengan akun sungguhan melihat identitas lengkap");

  console.log("Saringan dan unduhan");
  r = (await A.pimpinan("/ringkasan")).d; const tahapan = await Promise.all(["TERDAFTAR", "LUNAS", "DITERUSKAN", "DIALOKASIKAN", "TERSALUR"].map(async (t) => (await A.pimpinan("/dam?tahap=" + t)).d.total));
  assert(tahapan.every((x, i) => !i || x <= tahapan[i - 1]) && tahapan[0] > 0 && (await A.pimpinan("/dam?tahap=LAIN")).s === 422, "saringan tahap mengerucut dan tahap yang tidak dikenal ditolak");
  assert((await A.pimpinan("/dam?urut=nama")).s === 422 && (await A.pimpinan("/dam?urut=kab")).s === 200, "urutan nama ditolak karena membocorkan nama yang tersamar");
  assert((await A.bank("/dam?urut=kab")).s === 422 && (await A.bank("/dam?tahap=DISEMBELIH")).s === 422 && (await A.bank("/dam?tahap=LUNAS")).s === 200, "bank tidak bisa menyaring atau mengurutkan dengan data di luar cakupannya");
  assert((await publik("/dam/ekspor", {})).s === 403, "pengunjung tanpa akun tidak bisa mengunduh daftar");
  r = await A.pimpinan("/dam/ekspor", { status: "", q: "" });
  assert(r.s === 200 && r.d.baris.length === r.d.total && r.d.baris.length > 0 && !rahasia.some((x) => JSON.stringify(r.d).includes(x)), "unduhan akun demo memuat bentuk tersamar yang sama dengan layar");
  r = await A.bank("/dam/ekspor", {}); assert(r.s === 200 && r.d.baris.every((b) => !("kab_kota" in b) && !("hewan" in b)), "unduhan bank memuat kolom yang sama dengan layarnya");
  r = (await A.auditor("/audit?aksi=DATA_DIEKSPOR")).d.baris; assert(r.length === 2 && r.every((a) => a.data.baris > 0), "setiap unduhan tercatat dan jejak audit bisa disaring per kejadian");
  assert((await A.auditor("/audit?dari=2099-01-01")).d.baris.length === 0 && (await A.auditor("/audit?sampai=2099-01-01")).d.baris.length > 0, "jejak audit bisa disaring per tanggal");
  assert((await A.pimpinan("/audit?q=TRF")).d.baris.every((a) => a.no) && !(await A.pimpinan("/audit?aksi=DATA_DIEKSPOR")).d.baris.some((a) => a.aktor === "demo.petugas-bank"), "saringan audit tetap mengikuti cakupan lembaga");

  console.log("Akun");
  r = await A.admin("/akun", { username: "rina.keu", nama: "Rina", peran: "keuangan_laz" });
  assert(r.s === 201 && (await publik("/masuk", { username: "rina.keu", sandi: r.d.sandi })).s === 401, "akun usulan belum bisa dipakai");
  const usul = (await A.pimpinan("/akun")).d.baris.find((a) => a.username === "rina.keu"), sandiRina = r.d.sandi;
  assert((await A.otorisasi(`/akun/${usul.id}/putus`, { setuju: true })).s === 404, "pimpinan lembaga lain tidak bisa memutuskan");
  assert((await A.admin(`/akun/${usul.id}/putus`, { setuju: true })).s === 403 && (await A.pimpinan(`/akun/${usul.id}/putus`, { setuju: true })).s === 200, "pimpinan yang menyetujui, bukan pengusul");
  const rina = klien(s.url); await rina("/masuk", { username: "rina.keu", sandi: sandiRina });
  assert((await rina("/dam")).d.baris[0].nama.includes("•"), "akun yang dibuat dari akun demo tetap akun demo");
  assert((await A.admin(`/akun/${usul.id}/cabut`, { alasan: "pindah tugas" })).s === 200 && (await rina("/transfer")).s === 403, "pencabutan langsung mengakhiri sesi");
  const idAsli = (await db.query("SELECT id FROM pengguna WHERE username = 'asli.pimpinan'")).rows[0].id;
  assert(!JSON.stringify((await A.admin("/akun")).d).includes("asli.pimpinan") && (await A.admin(`/akun/${idAsli}/cabut`, { alasan: "coba cabut" })).s === 404, "akun demo tidak melihat dan tidak bisa mencabut akun sungguhan");
  assert((await A.admin("/akun", { username: "x.bank", nama: "Xena", peran: "petugas_bank" })).s === 422 && (await A.admin("/akun", { username: "x.jul", nama: "Xena", peran: "juleha" })).s === 422, "admin LAZ tidak bisa mengusulkan peran bank atau peran yang belum aktif");
  assert((await A.bank("/saya/sandi", { lama: sandi, baru: "sandi-baru-123" })).s === 403, "sandi akun demo tidak bisa diganti dari aplikasi");
  assert((await A.bank("/demo/ganti", { username: "asli.pimpinan" })).s === 404 && (await publik("/demo/ganti", { username: "demo.auditor" })).s === 403 && (await asli("/demo/ganti", { username: "demo.auditor" })).s === 403, "ganti peran hanya dari akun demo ke akun demo bawaan");
  assert((await A.bank("/demo/ganti", { username: "demo.auditor" })).s === 200 && (await A.bank("/saya")).d.pengguna.peran === "auditor", "akun demo bisa berganti peran untuk presentasi");

  console.log("Jejak audit");
  assert((await A.auditor("/audit/verifikasi")).d.utuh, "rantai tetap utuh");
  const semua = JSON.stringify((await db.query("SELECT isi FROM audit")).rows);
  assert(!rahasia.some((x) => semua.includes(x)) && !semua.includes("biaya transfer terpotong") && !semua.includes("daftar belum lengkap") && semua.includes("alasan_sidik"), "tanpa data pribadi dan tanpa alasan bebas, hanya sidiknya");
  r = JSON.parse((await db.query("SELECT isi FROM audit WHERE isi LIKE '%TRANSFER_DISETUJUI%' LIMIT 1")).rows[0].isi);
  assert(r.peran === "pejabat_otorisasi_bank" && r.lembaga === 102 && r.sebelum === "DISIAPKAN" && r.sesudah === "DITRANSFER" && r.objek === T2 && r.ip, "catatan memuat pelaku, peran, lembaga, objek, dan nilai sebelum-sesudah");
  await s.tutup();

  s = await server(3996, {});
  const luar = klien(s.url);
  assert((await luar("/masuk", { username: "demo.auditor", sandi })).s === 401, "akun demo mati saat mode demo dimatikan");
  assert((await luar("/masuk", { username: "asli.pimpinan", sandi: sandiAsli })).s === 200, "akun sungguhan tetap bisa masuk");
  console.log("Semua uji peran dan dana lulus.");
} finally { await s?.tutup(); await db.end(); }
process.exit(0);
