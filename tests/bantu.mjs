// Alat bersama uji yang memakai database. TEST_DATABASE_URL harus menunjuk database uji; isinya dihapus.
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
export const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pg = createRequire(import.meta.url)("pg");
export const assert = (c, m) => { if (!c) throw new Error("GAGAL: " + m); console.log("  ok  " + m); };
const DB = process.env.TEST_DATABASE_URL;
if (!DB) { console.error("Isi TEST_DATABASE_URL dengan database khusus uji (namanya harus memuat kata uji)."); process.exit(1); }
if (!/uji/.test(new URL(DB).pathname)) { console.error("Nama database uji harus memuat kata uji, supaya data lain tidak terhapus."); process.exit(1); }
export const env = (tambahan) => ({ ...process.env, DATABASE_URL: DB, DATA_KEY: "ab".repeat(32), APP_ENV: "development", MODE_DEMO: "", OTP_SIMULASI: "1", ...tambahan });
export const db = new pg.Pool({ connectionString: DB, max: 2 });
export const kosongkan = () => db.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
export function cli(berkas, args, tambahan) {
  const r = spawnSync(process.execPath, [path.join(root, "bin", berkas), ...args], { env: env(tambahan), encoding: "utf8" });
  return { kode: r.status, teks: r.stdout + r.stderr };
}
export async function server(port, tambahan) {
  const p = spawn(process.execPath, ["server.js"], { cwd: root, env: env({ PORT: String(port), ...tambahan }), stdio: ["ignore", "ignore", "inherit", "ipc"] });
  await new Promise((ok, gagal) => { p.on("message", (m) => m === "ready" && ok()); setTimeout(() => gagal(new Error("server tidak siap")), 5000).unref(); });
  return { url: `http://127.0.0.1:${port}`, tutup: () => new Promise((ok) => { if (p.exitCode !== null || p.signalCode) return ok(); p.on("exit", ok); p.kill("SIGTERM"); }) };
}
export function klien(url) {
  let cookie = "";
  return async (jalur, body, kepala = {}) => {
    const r = await fetch(url + "/api/app" + jalur, { method: body === undefined ? "GET" : "POST", headers: { ...(body !== undefined && { "Content-Type": "application/json" }), cookie, ...kepala }, body: body === undefined ? undefined : JSON.stringify(body) });
    const c = r.headers.get("set-cookie"); if (c) cookie = c.split(";")[0];
    return { s: r.status, d: await r.json(), c };
  };
}
// Menyiapkan empat DAM BAZNAS yang dananya sudah disahkan dan semua akun demo yang diminta, untuk uji lapangan. Semua datanya tiruan.
export async function benihLapangan() {
  await kosongkan();
  cli("impor-daftar.js", ["--tiruan", "20"], { MODE_DEMO: "1" });
  const sandi = cli("akun-demo.js", [], { MODE_DEMO: "1" }).teks.match(/semuanya: (\S+)/)[1], id = async (u) => (await db.query("SELECT id FROM pengguna WHERE username = $1", ["demo." + u])).rows[0].id;
  const [siap, putus, terima, sah] = await Promise.all(["petugas-bank", "otorisasi-bank", "keuangan-laz", "pimpinan-laz"].map(id));
  await db.query(`INSERT INTO dam (nomor, tahun_h, jemaah_id, laz_id, nominal, nik_enc, nik_samar, hp_enc, hp_samar, kanal, didaftarkan_pada, status) SELECT 'DAM48-00000' || i, 1448, (SELECT id FROM jemaah ORDER BY id LIMIT 1 OFFSET i), 1, 3500000, 'x', 'x', 'x', 'x', 'jemaah', now(), 'DANA_DITERUSKAN' FROM generate_series(1, 4) i;
    UPDATE musim SET nomor_terakhir = 4, transfer_terakhir = 1;
    INSERT INTO transfer (nomor, bank_id, laz_id, jumlah, nominal, status, disiapkan_oleh, diputus_oleh, diputus_pada, referensi, diterima_oleh, diterima_pada, nominal_diterima, disahkan_oleh, disahkan_pada) VALUES ('TRF48-00001', 102, 1, 4, 14000000, 'DISAHKAN', ${siap}, ${putus}, now(), 'R1', ${terima}, now(), 14000000, ${sah}, now());
    INSERT INTO pembayaran (dam_id, bank_id, va, nominal, dibayar_pada, referensi, simulasi, transfer_id) SELECT id, 102, 'VA' || id, 3500000, now(), 'P' || id, true, (SELECT id FROM transfer) FROM dam;
    INSERT INTO transfer_rincian SELECT transfer_id, id FROM pembayaran`);
  const masuk = async (url, un) => { const k = klien(url), r = await k("/masuk", { username: "demo." + un, sandi }, { "x-real-ip": "10.3.0.1" }); if (r.s !== 200) throw new Error("GAGAL: masuk " + un + " " + r.d.galat); return k; };
  return { sandi, masuk };
}
// JPEG tiruan: server memeriksa tanda awal, ukuran, dan sidiknya, bukan isi gambarnya.
export const jpegTiruan = (benih, ukuran = 3000) => { const b = Buffer.alloc(ukuran, benih); b.set([0xff, 0xd8, 0xff, 0xe0]); b.write(benih, 8); return b.toString("base64"); };
// Satu mitra peternak aktif (MTR-00001) yang sudah menyanggupi semua DAM yang dananya sah. Dipakai uji yang menguji tahap sesudahnya.
export async function benihMitra(penetap = "penetapan") {
  const id = async (u) => (await db.query("SELECT id FROM pengguna WHERE username = $1", ["demo." + u])).rows[0].id;
  const [periksa, survei, tetap, susun] = await Promise.all(["koordinator", "dokter-hewan", penetap, "perencana"].map(id));
  await db.query(`INSERT INTO mitra (status, jenis, nama_usaha, nama_pj, nik_enc, nik_samar, hp_enc, hp_indeks, hp_samar, bank, rekening_enc, rekening_samar, nama_rekening, provinsi, kab_kota, kecamatan, desa, alamat, akses_truk, kapasitas_kandang, kirim_per_minggu, siap_mulai, kapasitas_disetujui, vaksin_pmk, penyakit_menular, diperiksa_oleh, disurvei_oleh, ditetapkan_oleh)
    VALUES ('AKTIF', 'KELOMPOK', 'Peternakan Uji', 'Peternak Uji', 'x', 'x', 'x', 'x', 'x', 'Bank Uji', 'x', 'x', 'Uji', 'JAWA TENGAH', 'KAB. MAGELANG', 'Uji', 'Uji', 'Uji', true, 500, 100, '2026-01-01', 500, true, false, ${periksa}, ${survei}, ${tetap});
    INSERT INTO penugasan (nomor, mitra_id, laz_id, operator_id, jumlah, status, disusun_oleh, diputus_oleh, diputus_pada, dijawab_pada)
      SELECT 'TGS48-' || lpad((row_number() OVER (ORDER BY laz_id))::text, 5, '0'), 1, laz_id, 105, count(*), 'DISANGGUPI', ${susun}, ${tetap}, now(), now() FROM dam WHERE status = 'DANA_DITERUSKAN' GROUP BY laz_id;
    INSERT INTO penugasan_dam (penugasan_id, dam_id, kecocokan) SELECT g.id, d.id, 'LINTAS' FROM dam d JOIN penugasan g ON g.laz_id = d.laz_id WHERE d.status = 'DANA_DITERUSKAN';
    UPDATE musim SET penugasan_terakhir = (SELECT count(*) FROM penugasan) WHERE aktif`);
}
