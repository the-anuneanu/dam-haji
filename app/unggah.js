'use strict';
// Unggah Dokumentasi: satu tempat untuk semua foto dan dokumen yang menjadi tugas pengguna ini.
// Yang belum bisa diunggah tetap disebut, lengkap dengan langkah yang harus terjadi lebih dulu.
// Bukti wajib direkam langsung dengan kamera dan GPS: [hak, sebutan].
const BUKTI_WAJIB = [['sembelih.catat', 'foto penyembelihan'], ['paket.serah', 'foto serah terima dan tanda tangan penerima']];
// Foto dan dokumen pendukung, menurut jenisnya di server: [hak, sebutan, yang harus terjadi lebih dulu, halaman rinciannya].
const PENDUKUNG = {
  SKSH: ['hewan.periksa', 'dokumen SKSH', 'Hewan muncul di sini setelah Anda menerbitkan SKSH-nya di halaman <a href="#hewan?tab=TERDAFTAR">Hewan</a>. Dokumennya juga bisa langsung dilampirkan saat SKSH diterbitkan.', 'hewan'],
  FOTO_PENDATAAN: ['hewan.catat', 'foto pendataan hewan', 'Hewan muncul di sini setelah Anda mencatatnya. Pilih Catat hewan di atas.', 'hewan'],
  FOTO_TERIMA: ['hewan.terima', 'foto penerimaan hewan di RPH', 'Hewan muncul di sini setelah pimpinan operator menyetujui alokasinya dan Anda menerimanya di halaman <a href="#hewan?tab=DIALOKASIKAN">Hewan</a>.', 'hewan'],
  FOTO_KEMAS: ['paket.kemas', 'foto pengemasan', 'Paket muncul di sini setelah bukti penyembelihan disahkan pengawas mutu, karkas ditimbang, dan Anda mengemasnya di halaman <a href="#paket">Paket Daging</a>.', 'paket'],
  FOTO_GUDANG: ['gudang.masuk', 'foto paket di gudang dingin', 'Paket muncul di sini setelah RPH mengemasnya dan Anda menerimanya di halaman <a href="#paket?tab=DIKEMAS">Paket Daging</a>.', 'paket'],
  BUKTI_TRANSFER: ['transfer.siapkan', 'bukti transfer bank', 'Transfer muncul di sini setelah Anda menyiapkannya di halaman <a href="#dana">Dana ke LAZ</a> dan pejabat otorisasi bank menyetujuinya.', 'dana'],
  MUTASI: ['dana.terima', 'mutasi rekening LAZ', 'Transfer muncul di sini setelah Anda mengonfirmasi dananya diterima di halaman <a href="#dana">Dana ke LAZ</a>.', 'dana'],
};
const sebutanUnggah = () => [...BUKTI_WAJIB.filter(([h]) => boleh(h)).map((x) => x[1]), ...Object.values(PENDUKUNG).filter(([h]) => boleh(h)).map((x) => x[1]), boleh('paket.lapor') && 'foto paket bermasalah', boleh('kendala.lapor') && 'foto kendala'].filter(Boolean);
const panelUnggah = () => `<section class="panel unggahan"><div><h2>Unggah dokumentasi</h2><p>Tugas Anda: ${sebutanUnggah().join(', ')}.</p></div><a class="tombol utama" href="#unggah">${ikon('unggah', 'mini')}Unggah foto atau dokumen</a></section>`;

function halUnggah() {
  halaman({ judul: 'Unggah Dokumentasi', ket: `Tugas Anda: ${sebutanUnggah().join(', ')}.`, aksi: boleh('hewan.catat') ? '<button type="button" class="kedua" id="catatU">Catat hewan</button>' : '' }, async () => {
    const wajib = PETUGAS_LAPANGAN.some(boleh), luring = S.luring || !navigator.onLine;
    const [bekal, antre, d] = await Promise.all([wajib ? siapkanBekal() : null, daftarAntre(), boleh('lampiran.unggah') && !luring ? api('/lampiran') : null]);
    return (el, muat) => {
      const pendukung = (j) => {
        const [, sebutan, langkah, asal] = PENDUKUNG[j.kode], sisa = j.menunggu - j.baris.length;
        return `<section class="panel" id="${j.kode}"><div class="alat"><h2>${j.nama} <small>Tidak wajib${j.dokumen ? ', foto atau PDF' : ''}</small></h2>${j.menunggu ? label('wa', `${n(j.menunggu)} belum ada`) : ''}</div>
          ${j.baris.length ? `<ul class="antar">${j.baris.map((x) => `<li><div><b class="angka">${esc(x.objek)}</b>${x.ket ? `<p class="kecil redup angka">${esc(x.ket)}</p>` : ''}</div><button type="button" data-tambah="${j.kode}|${esc(x.objek)}">Unggah</button></li>`).join('')}</ul>${sisa ? `<p class="kecil redup">Dan ${n(sisa)} lainnya. Daftar ini memuat yang terbaru dan berlanjut setelah sebagian diunggah.</p>` : ''}`
            : nihil(j.total ? `Semua ${n(j.total)} data sudah punya ${sebutan}. Untuk menambah atau melihatnya, pilih nomornya di halaman <a href="#${asal}">${HALAMAN[asal][0]}</a>.` : `Belum ada yang bisa diunggah. ${langkah}`, { gambar: 'unggah' })}</section>`;
      };
      el.innerHTML = `${antre.milik.length ? `<p class="catatan">${n(antre.milik.length)} rekaman masih tersimpan di ponsel ini. Periksa di <a href="#lapangan">Kerja Lapangan</a>.</p>` : ''}
        ${wajib ? daftarRekam(bekal, belumDirekam(antre)) : ''}${(d?.jenis ?? []).map(pendukung).join('')}
        ${boleh('lampiran.unggah') && !d ? `<section class="panel"><h2>Foto dan dokumen pendukung</h2>${nihil('Butuh sinyal. Daftarnya muncul lagi setelah ponsel tersambung.')}</section>` : ''}
        ${boleh('paket.lapor') ? `<section class="panel"><h2>Foto paket bermasalah <small>Wajib untuk paket rusak</small></h2><p>Paket rusak, hilang, atau kembali dilaporkan dari paketnya. ${boleh('paket.serah') ? 'Pilih Laporkan di sebelah paket yang sedang Anda antar.' : 'Buka <a href="#paket">Paket Daging</a>, pilih nomor paketnya, lalu Laporkan masalah.'}</p></section>` : ''}
        ${boleh('kendala.lapor') ? '<section class="panel"><div class="alat"><h2>Foto kendala <small>Tidak wajib</small></h2><button type="button" class="kedua" id="kendalaU">Laporkan kendala</button></div><p>Hewan sakit, alat rusak, suhu gudang, atau masalah lain di lokasi. Bisa dilaporkan kapan saja.</p></section>' : ''}`;
      if (wajib) pasangRekam(el, bekal, muat);
      tiap(el, 'tambah', (v) => { const [jenis, objek] = v.split('|'), j = d.jenis.find((x) => x.kode === jenis); formLampiran({ jenis, nama: j.nama, dokumen: j.dokumen, objek, sesudah: async (D) => { D.close(); await muat(); } }); });
      if ($('#kendalaU')) $('#kendalaU').onclick = () => formKendala(muat);
      if ($('#catatU')) $('#catatU').onclick = () => formHewan(muat);
    };
  });
}
