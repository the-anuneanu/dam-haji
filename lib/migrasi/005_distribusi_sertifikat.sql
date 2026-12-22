-- Paket daging, mustahik, pengiriman, serah terima, dan sertifikat.
-- Hanya menambah: data jemaah, pendaftaran, dana, hewan, bukti, dan jejak audit yang sudah ada tidak diubah.

-- Kosong berarti nama penanda tangannya belum diketahui. Sertifikat di aplikasi ini belum ditandatangani siapa pun.
ALTER TABLE laz ADD COLUMN pejabat text, ADD COLUMN jabatan text;
UPDATE laz SET pejabat = 'Dr. Ir. H. Sodik Mudjahid, M.Sc.', jabatan = 'Ketua BAZNAS RI' WHERE kode = 'BAZNAS';

-- Tempat serah terima, misalnya balai desa atau masjid.
CREATE TABLE titik (
  id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  laz_id   smallint NOT NULL REFERENCES laz (id),
  nama     text NOT NULL,
  desa     text NOT NULL,
  kab_kota text NOT NULL,
  dibuat_oleh bigint NOT NULL REFERENCES pengguna (id),
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  UNIQUE (laz_id, nama, desa, kab_kota)
);
-- Nama dan alamat mustahik terenkripsi, seperti NIK dan nomor HP jemaah.
CREATE TABLE mustahik (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  titik_id   bigint NOT NULL REFERENCES titik (id),
  nama_enc   text NOT NULL,
  alamat_enc text NOT NULL,
  sidik      text NOT NULL, -- sidik berkunci nama dan alamat, untuk menolak pencatatan ganda
  dicatat_oleh bigint NOT NULL REFERENCES pengguna (id),
  dicatat_pada timestamptz NOT NULL DEFAULT now(),
  UNIQUE (titik_id, sidik)
);

-- Surat jalan: satu perjalanan ke satu titik, disusun petugas gudang dan dijalankan petugas pengiriman.
CREATE TABLE surat_jalan (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nomor     text NOT NULL UNIQUE,
  gudang_id smallint NOT NULL REFERENCES lembaga (id),
  titik_id  bigint NOT NULL REFERENCES titik (id),
  jumlah    integer NOT NULL CHECK (jumlah > 0),
  status    text NOT NULL DEFAULT 'DISIAPKAN' CHECK (status IN ('DISIAPKAN', 'DIBATALKAN', 'DIKIRIM', 'SELESAI')),
  disusun_oleh bigint NOT NULL REFERENCES pengguna (id),
  disusun_pada timestamptz NOT NULL DEFAULT now(),
  petugas_id   bigint NOT NULL REFERENCES pengguna (id),
  berangkat_pada timestamptz,
  selesai_pada   timestamptz,
  CONSTRAINT surat_penyusun_bukan_pengirim CHECK (disusun_oleh <> petugas_id),
  CHECK ((status IN ('DIKIRIM', 'SELESAI')) = (berangkat_pada IS NOT NULL)),
  CHECK ((status = 'SELESAI') = (selesai_pada IS NOT NULL))
);
CREATE INDEX surat_gudang ON surat_jalan (gudang_id, id DESC);
CREATE INDEX surat_titik ON surat_jalan (titik_id);

CREATE TABLE paket (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nomor     text NOT NULL UNIQUE,
  hewan_id  bigint NOT NULL REFERENCES hewan (id),
  dam_id    bigint NOT NULL REFERENCES dam (id),
  urut      smallint NOT NULL CHECK (urut BETWEEN 1 AND 4),
  berat_kg  numeric(4,1) NOT NULL CHECK (berat_kg > 0),
  gudang_id smallint NOT NULL REFERENCES lembaga (id),
  status    text NOT NULL DEFAULT 'DIKEMAS' CHECK (status IN ('DIKEMAS', 'DI_GUDANG', 'DIMUAT', 'DIKIRIM', 'KEMBALI', 'DITERIMA', 'SELISIH', 'SELISIH_DISETUJUI')),
  dikemas_oleh bigint NOT NULL REFERENCES pengguna (id),
  dikemas_pada timestamptz NOT NULL DEFAULT now(),
  masuk_oleh   bigint REFERENCES pengguna (id),
  masuk_pada   timestamptz,
  surat_id     bigint REFERENCES surat_jalan (id), -- perjalanan terakhirnya
  mustahik_id  bigint REFERENCES mustahik (id),
  sebab        text CHECK (sebab IN ('KEMBALI', 'RUSAK', 'HILANG')),
  catatan      text, -- penjelasan paket yang kembali, rusak, atau hilang
  dilaporkan_oleh bigint REFERENCES pengguna (id),
  dilaporkan_pada timestamptz,
  diputus_oleh bigint REFERENCES pengguna (id),
  diputus_pada timestamptz,
  tindak_lanjut text,
  UNIQUE (hewan_id, urut),
  CONSTRAINT paket_pengemas_bukan_penerima CHECK (dikemas_oleh <> masuk_oleh),
  CONSTRAINT paket_pelapor_bukan_pemutus CHECK (dilaporkan_oleh <> diputus_oleh),
  CHECK (status NOT IN ('DIMUAT', 'DIKIRIM', 'DITERIMA') OR (surat_id IS NOT NULL AND mustahik_id IS NOT NULL)),
  CHECK (status IN ('DIMUAT', 'DIKIRIM', 'DITERIMA') OR mustahik_id IS NULL),
  CHECK (status NOT IN ('SELISIH', 'SELISIH_DISETUJUI') OR (sebab IN ('RUSAK', 'HILANG') AND catatan IS NOT NULL)),
  CHECK (status <> 'SELISIH_DISETUJUI' OR diputus_oleh IS NOT NULL)
);
-- Satu mustahik menerima satu paket.
CREATE UNIQUE INDEX paket_satu_per_mustahik ON paket (mustahik_id) WHERE mustahik_id IS NOT NULL;
CREATE INDEX paket_dam ON paket (dam_id);
CREATE INDEX paket_surat ON paket (surat_id);
CREATE INDEX paket_status ON paket (gudang_id, status, id);

-- Bukti serah terima selalu lengkap: foto, tanda tangan penerima, dan GPS. Berkasnya ada di BUKTI_DIR.
CREATE TABLE serah_terima (
  paket_id    bigint PRIMARY KEY REFERENCES paket (id),
  mustahik_id bigint NOT NULL REFERENCES mustahik (id),
  foto_sha    text NOT NULL UNIQUE CHECK (foto_sha ~ '^[0-9a-f]{64}$'),
  ttd_sha     text NOT NULL UNIQUE CHECK (ttd_sha ~ '^[0-9a-f]{64}$'),
  lat         double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng         double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
  akurasi_m   integer NOT NULL,
  waktu       timestamptz NOT NULL DEFAULT now(), -- waktu server
  waktu_perangkat timestamptz,
  oleh        bigint NOT NULL REFERENCES pengguna (id),
  contoh      boolean NOT NULL DEFAULT false
);
CREATE TRIGGER serah_kunci BEFORE UPDATE OR DELETE ON serah_terima FOR EACH ROW EXECUTE FUNCTION bukti_tolak_ubah();
CREATE TRIGGER serah_kunci_truncate BEFORE TRUNCATE ON serah_terima FOR EACH STATEMENT EXECUTE FUNCTION bukti_tolak_ubah();

-- isi adalah JSON persis seperti yang sidiknya tercatat di jejak audit. Tidak memuat nama atau nomor porsi.
CREATE TABLE sertifikat (
  dam_id   bigint PRIMARY KEY REFERENCES dam (id),
  nomor    text NOT NULL UNIQUE,
  token    text NOT NULL UNIQUE, -- isi QR; acak, jadi tidak bisa ditebak dari nomor sertifikat
  isi      text NOT NULL,
  audit_no bigint NOT NULL UNIQUE REFERENCES audit (no),
  status   text NOT NULL DEFAULT 'TERBIT' CHECK (status IN ('TERBIT', 'DITAHAN')),
  terbit_pada timestamptz NOT NULL,
  ditahan_oleh bigint REFERENCES pengguna (id),
  ditahan_pada timestamptz,
  alasan   text,
  dilepas_oleh bigint REFERENCES pengguna (id),
  dilepas_pada timestamptz,
  CONSTRAINT sertifikat_penahan_bukan_pelepas CHECK (ditahan_oleh <> dilepas_oleh),
  CHECK (status = 'TERBIT' OR ditahan_oleh IS NOT NULL)
);

INSERT INTO sla_target VALUES ('SERAH_TERIMA', 8, 'Paket sampai ke mustahik', 'JAM', 24, 'petugas_pengiriman', 'Usulan, sejak truk berangkat');

-- Di server yang akun demonya sudah disiapkan, akun baru memakai kata sandi demo yang sama.
INSERT INTO pengguna (username, nama, peran, lembaga_id, sandi, demo)
  SELECT 'demo.gudang', 'Petugas gudang dingin (demo)', 'petugas_gudang', 107, p.sandi, true
  FROM pengguna p WHERE p.username = 'demo.platform' AND p.demo
  ON CONFLICT (username) DO NOTHING;
