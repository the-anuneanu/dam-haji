'use strict';
// Antrean kiriman lapangan. Rekaman petugas disimpan dulu di ponsel, baru dikirim, jadi foto tidak hilang walau sinyal putus atau aplikasi ditutup.
// Isinya terenkripsi dengan kunci yang tidak bisa dikeluarkan dari peramban. Setiap kiriman bernomor, dan server tidak memproses nomor yang sama dua kali.
// Bekal kerja memakai penyimpanan yang sama: daftar pekerjaan terakhir, supaya tetap bisa dibuka tanpa sinyal.
const BEKAL_MAKS = 24 * 3600e3; // lewat dari ini daftar pekerjaannya dihapus dari ponsel; kiriman yang belum terkirim tidak ikut terhapus
const TUNGGU_KIRIM = 45000;
const PESAN_TERTUNDA = 'Tersimpan di ponsel. Akan terkirim sendiri saat ada sinyal.';

/* ---------- penyimpanan ---------- */
const janji = (r) => new Promise((ok, gagal) => { r.onsuccess = () => ok(r.result); r.onerror = () => gagal(r.error); });
let gudangLokal = null;
function bukaLokal() {
  gudangLokal ??= (async () => {
    const r = indexedDB.open('sidam-lapangan', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kunci'); r.result.createObjectStore('antrean', { keyPath: 'id' }); r.result.createObjectStore('bekal'); };
    const d = await janji(r);
    let kunci = await janji(d.transaction('kunci').objectStore('kunci').get('isi'));
    if (!kunci) {
      const baru = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']), t = d.transaction('kunci', 'readwrite').objectStore('kunci');
      // Dua tab yang terbuka bersamaan: yang dipakai kunci yang lebih dulu tersimpan.
      kunci = await janji(t.get('isi')); if (!kunci) { await janji(t.put(baru, 'isi')); kunci = baru; }
    }
    return { d, kunci };
  })().catch((e) => { gudangLokal = null; throw e; });
  return gudangLokal;
}
const segel = async (kunci, isi) => { const iv = crypto.getRandomValues(new Uint8Array(12)); return { iv, isi: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, kunci, new TextEncoder().encode(JSON.stringify(isi))) }; };
const bukaSegel = async (kunci, s) => JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: s.iv }, kunci, s.isi)));
// Selesai setelah transaksinya tuntas di penyimpanan, bukan baru diminta.
async function tulisLokal(simpanan, fn) {
  const { d } = await bukaLokal(), t = d.transaction(simpanan, 'readwrite');
  fn(t.objectStore(simpanan));
  await new Promise((ok, gagal) => { t.oncomplete = ok; t.onerror = t.onabort = () => gagal(t.error); });
}
const bacaSemua = async () => { const { d } = await bukaLokal(); return (await janji(d.transaction('antrean').objectStore('antrean').getAll())).sort((a, b) => a.dibuat - b.dibuat); };

/* ---------- antrean ---------- */
let jumlahAntre = 0, sedangKirim = false;
const berjalan = new Set(); // kiriman yang sedang dikirim dari layar ini
async function hitungAntre() { try { jumlahAntre = (await bacaSemua()).filter((x) => x.pengguna === S?.pengguna.id).length; } catch { jumlahAntre = 0; } if (S?.pengguna.id != null) tandaiTugas(); return jumlahAntre; }
// { milik: kiriman akun ini, lain: jumlah kiriman akun lain di ponsel yang sama }.
async function daftarAntre() {
  try {
    const { kunci } = await bukaLokal(), semua = await bacaSemua(), saya = semua.filter((x) => x.pengguna === S.pengguna.id);
    return { milik: await Promise.all(saya.map(async (x) => { const { nama, objek, jalur } = await bukaSegel(kunci, x.segel); return { id: x.id, dibuat: x.dibuat, pesan: x.pesan, nama, objek, jalur }; })), lain: semua.length - saya.length };
  } catch { return { milik: [], lain: 0 }; }
}
const hapusAntre = async (id) => { await tulisLokal('antrean', (t) => t.delete(id)); await hitungAntre(); };
// Gangguan yang tidak menyangkut isi kiriman: sinyal, server sibuk, atau sesi berakhir. Kirimannya tetap disimpan.
const gangguan = (e) => !e.status || e.status >= 500 || e.sesi || [401, 408, 429].includes(e.status);
// Mengembalikan { tertunda: true } bila kiriman masih menunggu sinyal, atau { d } berisi jawaban server.
// Penolakan server dilempar seperti api(), supaya pesannya tampil di formulir dan petugas langsung memperbaikinya.
async function kirimLapangan({ jalur, body, nama, objek }) {
  const id = crypto.randomUUID(), isiKirim = { waktu_perangkat: new Date().toISOString(), ...body, kiriman_id: id };
  let tersimpan = false;
  try {
    const { kunci } = await bukaLokal(), s = await segel(kunci, { jalur, body: isiKirim, nama, objek });
    berjalan.add(id);
    await tulisLokal('antrean', (t) => t.put({ id, pengguna: S.pengguna.id, dibuat: Date.now(), pesan: null, segel: s }));
    tersimpan = true;
    navigator.storage?.persist?.().catch(() => {});
  } catch (e) { console.warn('Penyimpanan ponsel tidak bisa dipakai:', e?.message); }
  try {
    if (tersimpan && !navigator.onLine) return { tertunda: true };
    const d = await api(jalur, isiKirim, tersimpan ? TUNGGU_KIRIM : 0);
    if (tersimpan) await hapusAntre(id).catch(() => {});
    return { d };
  } catch (e) {
    if (!tersimpan) throw e;
    if (gangguan(e)) return { tertunda: true };
    await hapusAntre(id).catch(() => {}); throw e;
  } finally { berjalan.delete(id); hitungAntre(); }
}
// Mengirim yang tertunda, dari yang paling lama. Yang ditolak server tidak dihapus: petugas yang memutuskan.
async function kirimTertunda() {
  if (sedangKirim || !navigator.onLine || !S || S.luring || S.pengguna.id === null) return 0;
  sedangKirim = true; let terkirim = 0, ditolak = 0;
  try {
    const siapa = S.pengguna.id, { kunci } = await bukaLokal();
    for (const x of await bacaSemua()) {
      if (S?.pengguna.id !== siapa) break;
      if (x.pengguna !== siapa || x.pesan || berjalan.has(x.id)) continue;
      const { jalur, body } = await bukaSegel(kunci, x.segel);
      try { await api(jalur, { ...body, luring: true }, TUNGGU_KIRIM); await tulisLokal('antrean', (t) => t.delete(x.id)); terkirim++; }
      catch (e) {
        if (gangguan(e)) break;
        await tulisLokal('antrean', (t) => t.put({ ...x, pesan: e.message })); ditolak++;
      }
    }
  } catch (e) { console.warn('Antrean belum bisa dikirim:', e?.message); } finally { sedangKirim = false; }
  if (terkirim || ditolak) {
    await hitungAntre();
    kabari(ditolak ? `${n(ditolak)} kiriman ditolak server. Buka Kerja Lapangan untuk melihat sebabnya.` : `${n(terkirim)} kiriman tertunda sudah terkirim`, ditolak ? 'er' : '');
    segarkanLapangan();
  }
  return terkirim;
}
const ulangiAntre = async (id) => { const x = (await bacaSemua()).find((y) => y.id === id); if (x) await tulisLokal('antrean', (t) => t.put({ ...x, pesan: null })); };

/* ---------- bekal kerja ---------- */
async function simpanBekal(isiB) {
  const { kunci } = await bukaLokal(), s = await segel(kunci, isiB);
  await tulisLokal('bekal', (t) => t.put({ pengguna: S.pengguna.id, pada: Date.now(), segel: s }, 'kini'));
}
async function bacaBekal() {
  try {
    const { d, kunci } = await bukaLokal(), x = await janji(d.transaction('bekal').objectStore('bekal').get('kini'));
    if (!x) return null;
    if (Date.now() - x.pada > BEKAL_MAKS || (S && S.pengguna.id !== x.pengguna)) { await hapusBekal(); return null; }
    return { ...await bukaSegel(kunci, x.segel), pada: x.pada };
  } catch { return null; }
}
const hapusBekal = () => tulisLokal('bekal', (t) => t.clear()).catch(() => {});
