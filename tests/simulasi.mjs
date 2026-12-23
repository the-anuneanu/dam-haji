// Uji tombol Lanjutkan simulasi: satu langkah per tekanan sampai sertifikat, hanya untuk satu nomor DAM, dan tertutup di luar mode demo.
// Jalankan: TEST_DATABASE_URL=postgres://... npm run test:simulasi
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { assert, cli, db, klien, kosongkan, server } from "./bantu.mjs";
const folder = mkdtempSync(path.join(tmpdir(), "bukti-uji-")), demo = { MODE_DEMO: "1", BUKTI_DIR: folder };
let s;
try {
  await kosongkan();
  cli("impor-daftar.js", ["--tiruan", "50"], demo);
  s = await server(3991, demo);
  const publik = klien(s.url), status = async (d) => (await publik("/dam/" + d)).d.dam.status;
  const daftar = async (i, laz) => {
    const porsi = (await db.query("SELECT porsi FROM jemaah ORDER BY id OFFSET $1 LIMIT 1", [i])).rows[0].porsi;
    const { kunci } = (await publik("/jemaah/cari", { q: porsi })).d.baris[0], o = (await publik("/otp/kirim", { kunci, hp: "0800123456" })).d;
    const { tiket } = (await publik("/otp/cek", { otp: o.otp, kode: o.kode_simulasi })).d;
    return (await publik("/dam", { tiket, nik: "1111111111111111", laz_id: laz, pernyataan: true })).d.nomor;
  };
  const lanjut = async (d, k = publik) => { const { simulasi } = (await k("/dam/" + d)).d; return { ...(await k(`/dam/${d}/lanjut-simulasi`, { langkah: simulasi })), langkah: simulasi }; };
  const sampai = async (d, langkah) => { for (let i = 0; i < 12; i++) { const { simulasi } = (await publik("/dam/" + d)).d; if (simulasi === langkah) return; const r = await lanjut(d); if (r.s !== 200) throw new Error(`GAGAL: ${d} ${r.langkah}: ${r.d.galat}`); } throw new Error("GAGAL: tidak sampai " + langkah); };
  const [satu, dua, tiga, empat, lima] = [await daftar(0, 1), await daftar(1, 1), await daftar(2, 7), await daftar(3, 1), await daftar(4, 1)];

  console.log("Satu langkah per tekanan");
  await lanjut(satu);
  let r = await lanjut(satu);
  assert(r.s === 409 && r.d.galat.includes("akun-demo") && (await status(satu)) === "LUNAS", "tanpa akun demo, pesannya menyebut yang harus dijalankan");
  const sandi = cli("akun-demo.js", [], demo).teks.match(/semuanya: (\S+)/)[1];
  await lanjut(dua);
  const urutan = [];
  while ((await publik("/dam/" + satu)).d.simulasi) { r = await lanjut(satu); if (r.s !== 200) throw new Error("GAGAL: " + r.langkah + ": " + r.d.galat); urutan.push(r.langkah); }
  assert(urutan.join("|") === "Dana diteruskan ke LAZ|Dana diterima LAZ|Hewan dialokasikan|Hewan layak sembelih|Disembelih|Bukti penyembelihan sah|Dikemas menjadi 4 paket|Daging tersalur dan sertifikat terbit", "delapan langkah dari lunas sampai sertifikat, sesuai urutan di layar");
  let d = (await publik("/dam/" + satu)).d.dam;
  assert(d.status === "DAGING_DISALURKAN" && d.sertifikat.status === "TERBIT" && d.paket.every((p) => p.status === "DITERIMA") && d.paket.length === 4, "keempat paket diterima dan sertifikatnya terbit");
  assert((await status(dua)) === "LUNAS", "nomor DAM lain di LAZ yang sama tidak ikut maju");
  assert((await publik(`/dam/${satu}/lanjut-simulasi`, { langkah: "Disembelih" })).s === 409, "setelah selesai tidak ada langkah lagi");
  await sampai(tiga, null);
  assert((await status(tiga)) === "DAGING_DISALURKAN", "LAZ yang tidak punya akun demo juga selesai sampai sertifikat");

  console.log("Tekanan ganda dan pekerjaan petugas");
  r = await Promise.all([1, 2, 3].map(() => publik(`/dam/${dua}/lanjut-simulasi`, { langkah: "Dana diteruskan ke LAZ" })));
  assert(r.filter((x) => x.s === 200).length === 1 && r.filter((x) => x.s === 409).length === 2 && (await status(dua)) === "DANA_DITERUSKAN", "tekanan bersamaan hanya menjalankan satu langkah");
  const masuk = async (un) => { const k = klien(s.url); if ((await k("/masuk", { username: "demo." + un, sandi })).s !== 200) throw new Error("GAGAL: masuk " + un); return k; };
  await lanjut(empat); await lanjut(lima);
  await (await masuk("petugas-bank"))("/transfer", { laz_id: 1 });
  r = await lanjut(empat);
  assert(r.d.ikut === 1 && (await status(lima)) === "DANA_DITERUSKAN", "transfer yang sudah digabung petugas diteruskan, dan jumlah yang ikut maju dilaporkan");
  await sampai(empat, "Hewan dialokasikan");
  const koordinator = await masuk("koordinator"), dokter = await masuk("dokter-hewan"), rph = await masuk("rph"), juleha = await masuk("juleha");
  await koordinator("/hewan", { mitra: (await db.query("SELECT nomor FROM mitra LIMIT 1")).rows[0].nomor, jenis: "DOMBA", umur_bulan: 14, ekor: [{ eartag: "ET-700001", bobot: 26 }] });
  await dokter("/sksh", { eartag: ["ET-700001"], sehat: true, nomor: "SKSH-1" });
  await sampai(empat, "Hewan layak sembelih");
  assert((await db.query("SELECT status FROM hewan WHERE eartag = 'ET-700001'")).rows[0].status === "SEHAT", "stok hewan petugas tidak terpakai");
  const tag = (await publik("/dam/" + empat)).d.dam.hewan.eartag;
  await rph(`/hewan/${tag}/terima`, { bobot: 20 });
  r = await lanjut(empat);
  assert(r.s === 409 && r.d.galat.includes("di bawah standar"), "hewan di bawah 25 kg tetap ditolak, dengan pesan yang sama");
  await dokter(`/hewan/${tag}/antemortem`, { layak: false, alasan: "bobot kurang" });
  await sampai(empat, "Disembelih");
  assert((await publik("/dam/" + empat)).d.dam.hewan.eartag !== tag, "hewan yang ditolak diganti");
  await juleha(`/hewan/${(await publik("/dam/" + empat)).d.dam.hewan.eartag}/sembelih`, {});
  await sampai(empat, null);
  assert((await status(empat)) === "DAGING_DISALURKAN", "bukti yang ditahan dilengkapi, lalu alurnya selesai");
  await sampai(lima, "Daging tersalur dan sertifikat terbit");
  await (await masuk("gudang"))("/paket/masuk", { nomor: [1, 2].map((i) => `${lima.replace("DAM", "PKT")}-${i}`) });
  await (await masuk("logistik"))("/surat");
  assert((await lanjut(lima)).s === 200 && (await status(lima)) === "DAGING_DISALURKAN", "paket yang sebagian sudah masuk gudang diteruskan");

  console.log("Jejak audit");
  const isi = (await db.query("SELECT isi FROM audit WHERE dam_nomor = $1 OR isi::json->'data'->>'lanjut_simulasi' = 'true'", [satu])).rows.map((x) => JSON.parse(x.isi));
  assert(isi.filter((x) => x.aktor === "simulasi").every((x) => x.data.lanjut_simulasi && x.peran && x.lembaga && x.data.pemicu === "demo"), "langkah dari tombol ditandai simulasi, lengkap dengan perannya");
  assert(isi.filter((x) => x.dam === satu && !["simulasi", "sistem", "sistem-bank-simulasi", "demo-jemaah"].includes(x.aktor)).length === 0, "tidak ada catatan yang tampak seperti tindakan petugas");
  assert((await db.query("SELECT isi FROM audit WHERE isi::json->>'aktor' = 'demo.juleha' AND isi::json->'data'->>'lanjut_simulasi' IS NOT NULL")).rowCount === 0, "tindakan petugas sendiri tidak ikut ditandai");
  assert((await db.query("SELECT 1 FROM bukti WHERE NOT contoh AND sha256 IS NOT NULL")).rowCount === 0 && (await db.query("SELECT 1 FROM serah_terima WHERE NOT contoh")).rowCount === 0, "semua foto dari tombol bertanda contoh");
  assert((await publik("/audit/verifikasi")).d.utuh, "rantai tetap utuh");

  console.log("Pembatas");
  const lain = await daftar(5, 7), keu = await masuk("keuangan-laz");
  assert((await keu("/dam/" + satu)).s === 200 && (await keu(`/dam/${lain}/lanjut-simulasi`, { langkah: "Pembayaran lunas" })).s === 404, "akun demo LAZ tidak bisa menjalankan DAM lembaga lain");
  const asli = klien(s.url), m = cli("buat-pengguna.js", ["amil.asli", "amil_pendaftaran:BMH"], demo).teks.match(/Kata sandi\s+: (\S+)/);
  await asli("/masuk", { username: "amil.asli", sandi: m[1] });
  assert((await asli("/dam/" + lain)).d.simulasi === null && (await asli(`/dam/${lain}/lanjut-simulasi`, { langkah: "Pembayaran lunas" })).s === 403, "akun petugas sungguhan tidak mendapat tombolnya");
  await s.tutup();
  for (const [nama, x] of [["tanpa mode demo", {}], ["di produksi walau MODE_DEMO=1", { MODE_DEMO: "1", APP_ENV: "production" }]]) {
    s = await server(3990, { BUKTI_DIR: folder, ...x });
    const k = klien(s.url), tanpa = await k(`/dam/${lain}/lanjut-simulasi`, { langkah: "Pembayaran lunas" });
    await k("/masuk", { username: "amil.asli", sandi: m[1] });
    assert(tanpa.s === 401 && (await k("/dam/" + lain)).d.simulasi === null && (await k(`/dam/${lain}/lanjut-simulasi`, { langkah: "Pembayaran lunas" })).s === 403 && (await db.query("SELECT status FROM dam WHERE nomor = $1", [lain])).rows[0].status === "MENUNGGU_PEMBAYARAN", `ditolak ${nama}`);
    await s.tutup();
  }
  s = null;
  console.log("Semua uji tombol simulasi lulus.");
} finally { await s?.tutup(); await db.end(); rmSync(folder, { recursive: true, force: true }); }
process.exit(0);
