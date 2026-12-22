// Pembaca "Daftar Jemaah Haji Reguler Masuk Alokasi Kuota" (keluaran `pdftotext -layout`).
'use strict';

// NO, NO. PORSI, NAMA, TANGGAL LAHIR, ALAMAT, KAB/KOTA.
// Alamat bisa memuat kata KOTA dan bisa menempel ke kolom KAB/KOTA, jadi dicari KAB./KOTA yang paling kanan.
const BARIS = /^\s*(\d+)\s+(\d{10})\s+(.+?)\s*(\d{2})\/(\d{2})\/(\d{4})\s+(.*)(KAB\.\s.+|KOTA\s.+)$/;

const rapikan = (s) => s.trim().replace(/\s+/g, ' ');
// Di surat sebagian nama daerah ditulis berspasi: "KAB. M A L A N G".
function rapikanKab(s) {
  const [jenis, ...kata] = rapikan(s).split(' ');
  return jenis + ' ' + (kata.length > 1 && kata.every((k) => k.length === 1) ? kata.join('') : kata.join(' '));
}

function baca(teks) {
  const jemaah = [], masalah = [], porsi = new Set(), urut = { false: 0, true: 0 };
  let bagian = null, tahun_h = null, provinsi = null;
  teks.split(/\r?\n/).forEach((mentah, i) => {
    const l = mentah.replace(/\f/g, '');
    let m;
    if ((m = l.match(/ALOKASI KUOTA TAHUN (\d{4})\s*H/))) tahun_h = Number(m[1]);
    if (bagian === null && (m = l.match(/^\s*PROVINSI ([A-Z .]+?)\s*$/))) provinsi = m[1];
    if (/^\s*JEMAAH URUT PORSI/.test(l)) { bagian = false; return; }
    if (/^\s*JEMAAH PRIORITAS LANJUT USIA/.test(l)) { bagian = true; return; }
    if (bagian === null) return;
    m = l.match(BARIS);
    if (!m) {
      // Baris yang tampak seperti data tetapi tidak terbaca tidak boleh hilang diam-diam.
      if (/\d{10}/.test(l) || /\d{2}\/\d{2}\/\d{4}/.test(l)) masalah.push({ baris: i + 1, sebab: 'tidak terbaca' });
      return;
    }
    const [, no, p, nama, hh, bb, tttt, alamat, kab] = m;
    const tgl = `${tttt}-${bb}-${hh}`;
    const d = new Date(tgl + 'T00:00:00Z');
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== tgl) { masalah.push({ baris: i + 1, sebab: 'tanggal lahir tidak sah' }); return; }
    if (porsi.has(p)) { masalah.push({ baris: i + 1, sebab: 'nomor porsi ganda' }); return; }
    if (Number(no) !== urut[bagian] + 1) masalah.push({ baris: i + 1, sebab: `nomor urut melompat dari ${urut[bagian]} ke ${no}` });
    urut[bagian] = Number(no);
    porsi.add(p);
    jemaah.push({ porsi: p, nama: rapikan(nama), tgl_lahir: tgl, alamat: rapikan(alamat), kab_kota: rapikanKab(kab), prioritas_lansia: bagian });
  });
  return { tahun_h, provinsi, tiruan: /^DATA TIRUAN/.test(teks), jemaah, masalah };
}
module.exports = { baca };
