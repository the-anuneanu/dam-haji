// Pembuat daftar jemaah tiruan dengan tata letak yang sama seperti surat asli, sehingga lewat pembaca yang sama.
// Nomor porsi tiruan selalu berawalan 99 supaya tidak tertukar dengan nomor porsi sungguhan.
'use strict';
const { DAERAH } = require('./kantor');

const DEPAN = ['SITI', 'MOCH', 'SRI', 'ABDUL', 'NUR', 'AHMAD', 'DEWI', 'AGUS', 'ENDANG', 'BAMBANG', 'UMI', 'IMAM', 'RINA', 'SLAMET', 'TITIK'];
const TENGAH = ['AMINAH', 'RAHMAN', 'WAHYUNI', 'HIDAYAT', 'KHASANAH', 'SETIAWAN', 'LESTARI', 'MAULANA', 'FATIMAH', 'SANTOSO', 'ROHMAH', 'PRASETYO'];
const AKHIR = ['', '', '', 'BINTI CONTOH', 'BIN CONTOH', 'SAPUTRA', 'UTAMI', 'WIBOWO', 'ANGGRAINI'];
const JALAN = ['JL. CONTOH', 'DSN CONTOH', 'PERUM CONTOH INDAH', 'JL. SIMULASI', 'DUSUN PERAGA', 'JL. KOTA CONTOH'];

function buat(jumlah, benih = 48) {
  let s = benih;
  const acak = (n) => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return (s >>> 8) % n; };
  const dua = (n) => String(n).padStart(2, '0');
  const baris = (no, porsi, tua) => {
    const nama = [DEPAN[acak(DEPAN.length)], TENGAH[acak(TENGAH.length)], AKHIR[acak(AKHIR.length)]].filter(Boolean).join(' ');
    const lahir = `${dua(1 + acak(28))}/${dua(1 + acak(12))}/${tua ? 1935 + acak(7) : 1945 + acak(50)}`;
    const alamat = `${JALAN[acak(JALAN.length)]} NO.${1 + acak(99)} RT.${dua(1 + acak(12))} RW.${dua(1 + acak(9))}`;
    const daerah = DAERAH[acak(DAERAH.length)];
    const [jenis, ...kata] = daerah.split(' ');
    // Surat asli menulis sebagian nama daerah berspasi.
    const tampil = daerah === 'KAB. MALANG' || daerah === 'KAB. JEMBER' ? `${jenis} ${[...kata.join('')].join(' ')}` : daerah;
    return ` ${String(no).padStart(5)}   ${porsi}     ${nama.padEnd(36)} ${lahir}   ${alamat.padEnd(42)} ${tampil}`;
  };
  const lansia = Math.floor(jumlah / 20), biasa = jumlah - lansia, porsi = (i) => String(9900000001 + i * 7);
  const judul = 'DAFTAR JEMAAH HAJI REGULER MASUK ALOKASI KUOTA TAHUN 1448H/2027M';
  return ['DATA TIRUAN UNTUK DEMO DAN PENGUJIAN', judul, '   PROVINSI JAWA TIMUR', '', 'JEMAAH URUT PORSI',
    ...Array.from({ length: biasa }, (_, i) => baris(i + 1, porsi(i), false)),
    '\f' + judul, 'JEMAAH PRIORITAS LANJUT USIA',
    ...Array.from({ length: lansia }, (_, i) => baris(i + 1, porsi(biasa + i), true)), ''].join('\n');
}
module.exports = { buat };
