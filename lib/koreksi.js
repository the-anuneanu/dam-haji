// Perbaikan salah tulis. Petugas mengajukan, pimpinan lembaganya menyetujui, dan baru saat itu datanya berubah.
// Setiap bidang hanya bisa dikoreksi sebelum langkah berikutnya memakai angkanya. Bukti, dana, dan serah terima tidak bisa dikoreksi di sini.
'use strict';
const db = require('./db');
const K = require('./kripto');
const { tolak, teks, alasan } = require('./bantu');
const { punya } = require('./peran');
const hewan = require('./hewan');
const distribusi = require('./distribusi');

const PER_HALAMAN = 25;
const bobot = (maks) => (v) => hewan.bilangan(v, maks, 'Isi beratnya dalam kg, misalnya 25,5.');
const kolom = (nama) => (c, x, v) => c.query(`UPDATE hewan SET ${nama} = $2 WHERE id = $1`, [x.id, v]);
const hewanBidang = (x) => ({ sumber: 'hewan', ...x });
const SEBELUM_SEMBELIH = ['TERDAFTAR', 'SEHAT', 'DIAJUKAN', 'DIALOKASIKAN', 'DITERIMA', 'LAYAK'];
// boleh: keadaan yang masih bisa dikoreksi. Diperiksa saat diajukan dan sekali lagi saat disetujui.
const BIDANG = {
  EARTAG: hewanBidang({ hak: 'hewan.catat', baca: (x) => x.eartag, sah: (v) => (/^[A-Z0-9][A-Z0-9-]{3,19}$/.test(teks(v).toUpperCase()) ? teks(v).toUpperCase() : tolak(422, 'Eartag terdiri dari 4 sampai 20 huruf, angka, atau strip.')),
    boleh: (x) => x.status === 'TERDAFTAR', telat: 'Eartag hanya bisa dikoreksi sebelum SKSH-nya terbit.',
    tulis: async (c, x, v) => { await c.query('UPDATE hewan SET eartag = $2 WHERE id = $1', [x.id, v]); await c.query("UPDATE sla_jam SET objek = $2 WHERE kode = 'SKSH' AND objek = $1", [x.eartag, v]); } }),
  BOBOT_AWAL: hewanBidang({ hak: 'hewan.catat', baca: (x) => x.bobot_awal, sah: bobot(200), boleh: (x) => ['TERDAFTAR', 'SEHAT'].includes(x.status), telat: 'Bobot pendataan hanya bisa dikoreksi sebelum hewannya dialokasikan.', tulis: kolom('bobot_awal') }),
  UMUR: hewanBidang({ hak: 'hewan.catat', baca: (x) => x.umur_bulan, sah: (v) => (/^\d{1,3}$/.test(teks(v)) && Number(v) >= 1 && Number(v) <= 180 ? Number(v) : tolak(422, 'Isi umur ternak dalam bulan.')), boleh: (x) => SEBELUM_SEMBELIH.includes(x.status), telat: 'Umur hanya bisa dikoreksi sebelum hewannya disembelih.', tulis: kolom('umur_bulan') }),
  ASAL_NAMA: hewanBidang({ hak: 'hewan.catat', baca: (x) => x.asal_nama, sah: (v) => hewan.isian(v, 3, 80, 'Isi nama peternakan asal, 3 sampai 80 huruf.'), boleh: (x) => !x.mitra && SEBELUM_SEMBELIH.includes(x.status), telat: 'Asal ternak mengikuti data mitra peternaknya. Kalau mitranya yang salah, koreksi mitranya.', tulis: kolom('asal_nama') }),
  ASAL_DAERAH: hewanBidang({ hak: 'hewan.catat', baca: (x) => x.asal_daerah, sah: (v) => hewan.isian(v, 3, 60, 'Isi kab/kota asal ternak.'), boleh: (x) => !x.mitra && SEBELUM_SEMBELIH.includes(x.status), telat: 'Asal ternak mengikuti data mitra peternaknya. Kalau mitranya yang salah, koreksi mitranya.', tulis: kolom('asal_daerah') }),
  // Juga dipakai menautkan hewan yang tercatat sebelum ada pendaftaran mitra.
  MITRA: hewanBidang({ hak: 'hewan.catat', baca: (x) => x.mitra ?? '-', sah: (v) => (/^MTR-\d{5,}$/.test(teks(v).toUpperCase()) ? teks(v).toUpperCase() : tolak(422, 'Nomor mitra ditulis seperti MTR-00012.')), boleh: (x) => ['TERDAFTAR', 'SEHAT'].includes(x.status), telat: 'Mitra peternak hanya bisa dikoreksi sebelum hewannya dialokasikan.',
    tulis: async (c, x, v) => { const m = await hewan.mitraAktif(c, v); await c.query('UPDATE hewan SET mitra_id = $2, asal_nama = $3, asal_daerah = $4 WHERE id = $1', [x.id, m.id, m.nama_usaha, m.kab_kota]); } }),
  BOBOT_TERIMA: hewanBidang({ hak: 'hewan.terima', baca: (x) => x.bobot_terima, sah: bobot(200), boleh: (x) => x.status === 'DITERIMA', telat: 'Bobot terima hanya bisa dikoreksi sebelum hewannya diperiksa dokter hewan.', tulis: kolom('bobot_terima') }),
  KARKAS: hewanBidang({ hak: 'karkas.catat', baca: (x) => x.karkas_kg, sah: bobot(100), boleh: (x) => x.karkas_kg !== null && !x.dikemas, telat: 'Berat karkas hanya bisa dikoreksi setelah ditimbang dan sebelum dikemas.',
    cek: (x, v) => { if (v >= x.bobot_terima) tolak(422, 'Berat karkas harus lebih kecil dari bobot hidupnya.'); }, tulis: kolom('karkas_kg') }),
  BERAT_PAKET: { sumber: 'paket', hak: 'paket.kemas', baca: (x) => x.berat_kg, sah: bobot(50), boleh: (x) => x.status === 'DIKEMAS', telat: 'Berat paket hanya bisa dikoreksi sebelum paketnya diterima gudang.',
    cek: (x, v) => { if (x.paket_lain + v > x.karkas_kg + 0.05) tolak(422, 'Jumlah berat paket melebihi berat karkasnya.'); }, tulis: (c, x, v) => c.query('UPDATE paket SET berat_kg = $2 WHERE id = $1', [x.id, v]) },
  NAMA_MUSTAHIK: { sumber: 'mustahik', hak: 'mustahik.catat', rahasia: 'nama', baca: (x) => x.nama, sah: (v) => hewan.isian(v, 3, 80, 'Isi nama mustahik, 3 sampai 80 huruf.'), boleh: (x) => !x.menerima, telat: 'Mustahik ini sudah menerima paketnya.', tulis: (c, x, v) => tulisMustahik(c, x, { nama: v }) },
  ALAMAT_MUSTAHIK: { sumber: 'mustahik', hak: 'mustahik.catat', rahasia: 'alamat', baca: (x) => x.alamat, sah: (v) => hewan.isian(v, 3, 160, 'Isi alamat mustahik.'), boleh: (x) => !x.menerima, telat: 'Mustahik ini sudah menerima paketnya.', tulis: (c, x, v) => tulisMustahik(c, x, { alamat: v }) },
};
const tulisMustahik = (c, x, ganti) => {
  const m = { nama: x.nama, alamat: x.alamat, ...ganti };
  return c.query('UPDATE mustahik SET nama_enc = $2, alamat_enc = $3, sidik = $4 WHERE id = $1', [x.id, K.enkripsi(m.nama), K.enkripsi(m.alamat), K.indeks('mustahik:' + `${m.nama}|${m.alamat}`.toUpperCase())]);
};
// Mengunci baris yang dikoreksi. lembaga: pemilik datanya. nomor: yang tampil di layar dan jejak audit.
const AMBIL = {
  hewan: async (c, syarat, nilai) => (await c.query(`SELECT h.id, h.eartag, h.eartag AS nomor, h.status, h.umur_bulan, h.bobot_awal::float8, h.bobot_terima::float8, h.karkas_kg::float8, h.asal_nama, h.asal_daerah, h.operator_id, b.rph_id, d.laz_id, (SELECT m.nomor FROM mitra m WHERE m.id = h.mitra_id) AS mitra,
    EXISTS (SELECT 1 FROM paket k WHERE k.hewan_id = h.id) AS dikemas FROM hewan h LEFT JOIN batch b ON b.id = h.batch_id AND b.status = 'DISETUJUI' LEFT JOIN dam d ON d.id = h.dam_id WHERE ${syarat ? 'h.id' : 'h.eartag'} = $1 FOR UPDATE OF h`, [nilai])).rows[0],
  // Baris hewannya ikut dikunci, supaya dua koreksi paket dari karkas yang sama tidak dihitung bersamaan.
  paket: async (c, syarat, nilai) => (await c.query(`SELECT k.id, k.nomor, k.status, k.berat_kg::float8, h.karkas_kg::float8, b.rph_id, d.laz_id, (SELECT coalesce(sum(x.berat_kg), 0) FROM paket x WHERE x.hewan_id = k.hewan_id AND x.id <> k.id)::float8 AS paket_lain
    FROM paket k JOIN hewan h ON h.id = k.hewan_id JOIN batch b ON b.id = h.batch_id JOIN dam d ON d.id = k.dam_id WHERE ${syarat ? 'k.id' : 'k.nomor'} = $1 FOR UPDATE OF h, k`, [nilai])).rows[0],
  mustahik: async (c, _, nilai) => {
    if (!/^\d{1,15}$/.test(String(nilai))) return null;
    const { rows: [m] } = await c.query(`SELECT m.id, 'mustahik:' || m.id AS nomor, m.nama_enc, m.alamat_enc, t.laz_id, EXISTS (SELECT 1 FROM paket k WHERE k.mustahik_id = m.id AND k.status = 'DITERIMA') AS menerima
      FROM mustahik m JOIN titik t ON t.id = m.titik_id WHERE m.id = $1 FOR UPDATE OF m`, [nilai]);
    return m && { ...m, nama: K.dekripsi(m.nama_enc), alamat: K.dekripsi(m.alamat_enc) };
  },
};
const pemilik = (B, x) => (B.sumber === 'mustahik' ? x.laz_id : B.hak === 'hewan.catat' ? x.operator_id : x.rph_id);
async function ambil(c, u, B, menurutId, nilai) {
  const x = await AMBIL[B.sumber](c, menurutId, nilai);
  if (!x) tolak(404, 'Data yang dikoreksi tidak ditemukan.');
  if (pemilik(B, x) !== u.lembaga_id) tolak(404, 'Data yang dikoreksi tidak ditemukan.', true);
  return x;
}

async function ajukan({ u, body, catat }) {
  const B = Object.hasOwn(BIDANG, teks(body.bidang)) ? BIDANG[body.bidang] : tolak(422, 'Pilih data yang dikoreksi.');
  if (!punya(u, B.hak)) tolak(403, 'Peran Anda tidak mencatat data ini, jadi tidak bisa mengoreksinya.');
  const a = alasan(body.alasan, 'alasan koreksi'), baru = B.sah(body.baru);
  try {
    return await db.transaksi(async (c) => {
      const x = await ambil(c, u, B, false, typeof body.objek === 'number' ? body.objek : teks(body.objek).toUpperCase()), lama = B.baca(x);
      if (!B.boleh(x)) tolak(409, B.telat);
      B.cek?.(x, baru);
      if (String(lama) === String(baru)) tolak(422, 'Nilai barunya sama dengan yang sudah tercatat.');
      const simpan = (v) => (B.rahasia ? K.enkripsi(String(v)) : String(v));
      const { rows: [k] } = await c.query('INSERT INTO koreksi (bidang, lembaga_id, objek_id, objek, lama, baru, alasan, diajukan_oleh) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id', [body.bidang, u.lembaga_id, x.id, x.nomor, simpan(lama), simpan(baru), a, u.id]);
      await catat(c, { aksi: 'KOREKSI_DIAJUKAN', laz: x.laz_id, objek: x.nomor, alasan: a, data: { koreksi: k.id, bidang: body.bidang } });
      return { status: 201, data: { id: k.id } };
    });
  } catch (e) {
    if (e.constraint === 'koreksi_satu_menunggu') tolak(409, 'Koreksi untuk data ini sudah diajukan dan masih menunggu persetujuan.');
    throw e;
  }
}
async function putuskan({ u, body, par, catat }) {
  const setuju = body.setuju === true, a = setuju ? null : alasan(body.alasan, 'alasan penolakan');
  try {
    return await db.transaksi(async (c) => {
      const { rows: [k] } = await c.query('SELECT * FROM koreksi WHERE id = $1 FOR UPDATE', [par]);
      if (!k) tolak(404, 'Koreksi tidak ditemukan.');
      if (k.lembaga_id !== u.lembaga_id) tolak(404, 'Koreksi tidak ditemukan.', true);
      if (k.status !== 'DIAJUKAN') tolak(409, 'Koreksi ini sudah diputuskan. Muat ulang halaman.');
      if (k.diajukan_oleh === u.id) tolak(403, 'Pengaju koreksi tidak boleh menyetujuinya sendiri.');
      const B = BIDANG[k.bidang], x = await ambil(c, u, B, true, k.objek_id), buka = (v) => (B.rahasia ? K.dekripsi(v) : v);
      if (setuju) {
        if (!B.boleh(x)) tolak(409, `${B.telat} Koreksi ini hanya bisa ditolak.`);
        const baru = B.sah(buka(k.baru));
        if (String(B.baca(x)) !== buka(k.lama)) tolak(409, 'Datanya sudah berubah sejak koreksi diajukan. Tolak koreksi ini, lalu minta diajukan ulang.');
        B.cek?.(x, baru);
        await B.tulis(c, x, baru);
      }
      await c.query('UPDATE koreksi SET status = $2, diputus_oleh = $3, diputus_pada = now(), alasan_tolak = $4 WHERE id = $1', [k.id, setuju ? 'DISETUJUI' : 'DITOLAK', u.id, a]);
      // Nama dan alamat mustahik tidak ditulis ke jejak audit, karena catatannya tidak bisa dihapus. Nama peternakan juga tidak.
      const terbuka = !B.rahasia && k.bidang !== 'ASAL_NAMA';
      await catat(c, { aksi: setuju ? 'KOREKSI_DISETUJUI' : 'KOREKSI_DITOLAK', laz: x.laz_id, objek: k.objek, ...(setuju && terbuka && { sebelum: k.lama, sesudah: k.baru }), alasan: a, data: { koreksi: k.id, bidang: k.bidang } });
      return { data: { ok: true } };
    });
  } catch (e) {
    if (e.constraint === 'hewan_eartag_key') tolak(409, 'Eartag barunya sudah dipakai hewan lain. Koreksi ini hanya bisa ditolak.');
    if (e.constraint === 'mustahik_titik_id_sidik_key') tolak(409, 'Mustahik dengan nama dan alamat itu sudah tercatat di titik ini. Koreksi ini hanya bisa ditolak.');
    throw e;
  }
}

// Nama dan alamat mustahik hanya terbuka untuk LAZ-nya. Akun demo menerima bentuk tersamar.
function nilai(u, B, v) {
  if (!B.rahasia) return v;
  if (u.jenis !== 'LAZ') return null;
  return !u.demo ? K.dekripsi(v) : B.rahasia === 'nama' ? distribusi.samarNama(K.dekripsi(v)) : 'Alamat disamarkan';
}
async function lihat({ u, q }) {
  const hal = Math.max(1, Math.min(100000, parseInt(q.get('hal'), 10) || 1)), status = q.get('status') || null, p = [['KEMENTERIAN', 'AUDITOR'].includes(u.jenis) ? null : u.lembaga_id];
  const dari = 'FROM koreksi k JOIN lembaga l ON l.id = k.lembaga_id JOIN pengguna p ON p.id = k.diajukan_oleh LEFT JOIN pengguna t ON t.id = k.diputus_oleh WHERE ($1::int IS NULL OR k.lembaga_id = $1)';
  const [{ rows: jumlah }, { rows }] = await Promise.all([
    db.query(`SELECT k.status, count(*) AS n ${dari} GROUP BY 1`, p),
    db.query(`SELECT k.id, k.bidang, k.objek, k.lama, k.baru, k.alasan, k.status, k.diajukan_pada, k.diputus_pada, k.alasan_tolak, l.nama AS lembaga, p.nama AS pengaju, t.nama AS pemutus ${dari} AND ($2::text IS NULL OR k.status = $2)
      ORDER BY (k.status = 'DIAJUKAN') DESC, k.id DESC LIMIT ${PER_HALAMAN} OFFSET $3`, [...p, status, (hal - 1) * PER_HALAMAN])]);
  const per = Object.fromEntries(jumlah.map((x) => [x.status, x.n]));
  return { data: { baris: rows.map((k) => ({ ...k, lama: nilai(u, BIDANG[k.bidang], k.lama), baru: nilai(u, BIDANG[k.bidang], k.baru) })), jumlah: per, total: status ? per[status] ?? 0 : jumlah.reduce((a, x) => a + x.n, 0), hal, per_halaman: PER_HALAMAN,
    bidang: Object.keys(BIDANG).filter((k) => punya(u, 'koreksi.ajukan') && punya(u, BIDANG[k].hak)) } };
}
module.exports = { ajukan, putuskan, lihat };
