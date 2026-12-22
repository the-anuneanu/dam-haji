'use strict';
// Halaman publik dari QR sertifikat. Server hanya mengirim nama tersamar dan tempat serah terima sampai desanya.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const waktu = (v) => new Date(v).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' WIB';
const kg = (v) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' kg';
const isi = document.querySelector('#isi');
const contoh = '<p class="tanda-contoh"><b>CONTOH</b> Pelaksanaannya masih simulasi. Ini bukan dokumen resmi LAZ.</p>';
const gagal = (judul, ket) => { isi.innerHTML = `${contoh}<section class="hasil-v buruk"><h1>${judul}</h1><p>${ket}</p></section>`; };

function tampil(d) {
  if (d.status === 'DITAHAN') return gagal('Sertifikat sedang ditahan', `${esc(d.nomor)} sedang diperiksa oleh ${esc(d.laz)}, jadi belum bisa dipakai sebagai bukti.`);
  if (d.status === 'TIDAK_COCOK') return gagal('Isi sertifikat tidak cocok', `Data ${esc(d.nomor)} berubah sejak diterbitkan, jadi tidak bisa dipakai sebagai bukti.`);
  const i = d.isi, s = i.sembelih, h = i.hewan, terima = i.paket.filter((p) => p.diterima_pada);
  isi.innerHTML = `${contoh}<section class="hasil-v"><h1>Sertifikat cocok dengan catatan SiDAM</h1><p class="angka">${esc(d.nomor)}</p><p>Terbit ${waktu(i.terbit_pada)}. Cocokkan nomor, nama, dan eartag di bawah dengan sertifikat yang Anda pegang.</p></section>
    <section class="panel"><h2>Jemaah</h2><dl><dt>Nama</dt><dd>${esc(d.nama)}</dd><dt>Nomor porsi</dt><dd class="angka">${esc(d.porsi)}</dd><dt>Nomor DAM</dt><dd class="angka">${esc(i.dam)}</dd><dt>LAZ pelaksana</dt><dd>${esc(i.laz)}</dd></dl></section>
    <section class="panel"><h2>Penyembelihan</h2>${s.foto ? `<figure class="bukti"><img src="${esc(s.foto)}" alt="Foto penyembelihan hewan ${esc(h.eartag)}">${s.lokasi?.contoh ? '<figcaption>Foto atau lokasi contoh untuk demo</figcaption>' : ''}</figure>` : ''}
      <dl><dt>Hewan</dt><dd>${h.jenis === 'DOMBA' ? 'Domba' : 'Kambing'}, ${kg(h.bobot)}</dd><dt>Eartag</dt><dd class="angka">${esc(h.eartag)}</dd><dt>Waktu</dt><dd>${waktu(s.waktu)}</dd><dt>RPH</dt><dd>${esc(s.rph)}</dd>${s.lokasi ? `<dt>Lokasi</dt><dd class="angka">${s.lokasi.lat.toFixed(5)}, ${s.lokasi.lng.toFixed(5)}</dd>` : ''}<dt>Karkas</dt><dd>${kg(h.karkas)}</dd></dl></section>
    <section class="panel"><h2>Penyaluran</h2><p>${terima.length} dari ${i.paket.length} paket diterima mustahik. Identitas, foto, dan lokasi rumah mustahik tidak ditampilkan.</p>
      <ol class="tahapan">${i.paket.map((p) => (p.diterima_pada ? `<li class="sudah"><b class="angka">${esc(p.nomor)}</b><span>${kg(p.berat)} · ${esc(p.desa)}, ${esc(p.kab_kota)}<br>${waktu(p.diterima_pada)}<br>Foto, tanda tangan, dan GPS tercatat${p.contoh ? ' (contoh demo)' : ''}</span></li>` : `<li><b class="angka">${esc(p.nomor)}</b><span>${p.sebab === 'RUSAK' ? 'Rusak' : 'Hilang'}, tidak tersalur</span></li>`)).join('')}</ol></section>
    <section class="panel"><h2>Jejak audit</h2><p>Isi sertifikat ini tercatat di jejak audit nomor ${d.audit.no.toLocaleString('id-ID')}, dan sidiknya cocok.</p><p><code>${esc(d.audit.hash)}</code></p></section>`;
}
(async () => {
  try {
    const r = await fetch('/api/app/verifikasi/' + location.pathname.split('/').pop()), d = await r.json();
    if (r.ok) tampil(d); else gagal(r.status === 404 ? 'Sertifikat tidak ditemukan' : 'Belum bisa diperiksa', esc(d.galat));
  } catch { gagal('Belum bisa diperiksa', 'Tidak bisa menghubungi server. Periksa koneksi internet, lalu muat ulang halaman ini.'); }
})();
