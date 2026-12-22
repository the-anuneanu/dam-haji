// Uji pembaca daftar jemaah dan LAZ terdekat, tanpa database. Semua data di sini tiruan.
// Jalankan: npm run test:daftar
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { baca } = require("../lib/daftar.js");
const { buat } = require("../lib/tiruan.js");
const { terdekat, urutkan, DAERAH } = require("../lib/kantor.js");
const assert = (c, m) => { if (!c) throw new Error("GAGAL: " + m); console.log("  ok  " + m); };

const surat = (...b) => ["DAFTAR JEMAAH HAJI REGULER MASUK ALOKASI KUOTA TAHUN 1446H/2025M", "   PROVINSI JAWA TIMUR", "JEMAAH URUT PORSI", ...b].join("\n");
let r = baca(surat(
  "  1   9900000001     SITI CONTOH, S.PD        05/03/1970   JL. CONTOH NO.1 RT.01      KAB. M A L A N G",
  "  2   9900000002     BUDI                     06/04/1971   JL KOTA LAMA NO. 5 RW 11KOTA MALANG",
  "Token : AbCdEf", "\f NO   NO. PORSI    NAMA   TANGGAL LAHIR   ALAMAT    KAB/KOTA",
  "  3   9900000003     NAMA YANG SANGAT PANJANG SEKALI 07/05/1972   PERUM KOTA ASRI            KAB. PROBOLINGGO",
  "JEMAAH PRIORITAS LANJUT USIA", "  1   9900000004     TUA CONTOH     01/07/1940   DSN CONTOH     KAB. T U B A N"));
assert(r.jemaah.length === 4 && r.masalah.length === 0, "semua baris terbaca, kop dan token diabaikan");
assert(r.tahun_h === 1446 && r.provinsi === "JAWA TIMUR" && !r.tiruan, "tahun dan provinsi terbaca");
assert(r.jemaah[0].kab_kota === "KAB. MALANG" && r.jemaah[0].tgl_lahir === "1970-03-05", "nama daerah berspasi dirapikan, tanggal benar");
assert(r.jemaah[1].kab_kota === "KOTA MALANG" && r.jemaah[1].alamat === "JL KOTA LAMA NO. 5 RW 11", "alamat yang menempel ke kab/kota dipisah");
assert(r.jemaah[2].nama === "NAMA YANG SANGAT PANJANG SEKALI", "nama panjang tidak tercampur tanggal");
assert(!r.jemaah[2].prioritas_lansia && r.jemaah[3].prioritas_lansia, "bagian lanjut usia dikenali");

r = baca(surat("  1   9900000001     A B     31/02/1970   X    KAB. TUBAN", "  2   9900000002     A B     01/02/1970   X    KAB. TUBAN", "  3   9900000002     A B     01/02/1970   X    KAB. TUBAN", "  5   9900000005     A B     01/02/1970   X    KAB. TUBAN", "  6   9900000006     RUSAK"));
assert(r.jemaah.length === 2 && ["tanggal", "ganda", "melompat", "tidak terbaca"].every((k) => r.masalah.some((m) => m.sebab.includes(k))), "baris bermasalah dilaporkan, tidak hilang diam-diam");

r = baca(buat(1000));
assert(r.tiruan && r.jemaah.length === 1000 && r.masalah.length === 0 && r.jemaah.every((j) => j.porsi.startsWith("99")), "data tiruan lewat pembaca yang sama");

assert(DAERAH.length === 38 && DAERAH.every((d) => terdekat("BAZNAS", d).daerah === d), "BAZNAS ada di ke-38 kab/kota");
assert(terdekat("NURULHAYAT", "KAB. SIDOARJO").jarak_km === 0 && terdekat("NURULHAYAT", "KAB. PASURUAN").daerah === "KAB. SIDOARJO", "kantor terdekat dipilih menurut jarak");
assert(terdekat("IKADI", "KAB. TUBAN") === null && terdekat("BAZNAS", "KAB. SLEMAN") === null, "kantor atau daerah yang belum terdata tidak dikarang");
const u = urutkan([{ id: 3, kode: "IKADI" }, { id: 7, kode: "BMH" }, { id: 1, kode: "BAZNAS" }], "KAB. JEMBER").map((l) => l.kode);
assert(u.join() === "BAZNAS,BMH,IKADI", "LAZ diurutkan dari yang terdekat, yang belum terdata di bawah");
console.log("Semua uji daftar lulus.");
