-- Lembaga dan peran, perluasan jejak audit, jam SLA, serta pembayaran sampai dana diterima LAZ.
-- Hanya menambah dan memetakan: data jemaah, pendaftaran, dan jejak audit yang sudah ada tidak diubah.

CREATE TABLE lembaga (
  id     smallint PRIMARY KEY,
  jenis  text NOT NULL CHECK (jenis IN ('LAZ', 'BANK', 'KEMENTERIAN', 'OPERATOR', 'DOKTER_HEWAN', 'PETERNAK', 'RPH', 'LOGISTIK', 'AUDITOR', 'PLATFORM')),
  kode   text NOT NULL UNIQUE,
  nama   text NOT NULL,
  laz_id smallint UNIQUE REFERENCES laz (id),
  aktif  boolean NOT NULL DEFAULT true,
  CHECK ((jenis = 'LAZ') = (laz_id IS NOT NULL))
);
INSERT INTO lembaga (id, jenis, kode, nama, laz_id) SELECT id, 'LAZ', kode, nama, id FROM laz;
INSERT INTO lembaga (id, jenis, kode, nama) VALUES
  (101, 'KEMENTERIAN', 'KEMENHAJ',   'Kementerian Haji dan Umrah'),
  (102, 'BANK',        'BANKSIM',    'Bank Penerima (simulasi)'),
  (103, 'AUDITOR',     'AUDITORSIM', 'Auditor (simulasi)'),
  (104, 'PLATFORM',    'SIDAM',      'Pengelola SiDAM');

-- Daftar peran ada di lib/peran.js. Kecocokan peran dengan jenis lembaga diperiksa di sana.
ALTER TABLE pengguna
  ADD COLUMN lembaga_id smallint REFERENCES lembaga (id),
  ADD COLUMN demo boolean NOT NULL DEFAULT false, -- akun demo hanya hidup di MODE_DEMO dan selalu melihat data tersamar
  ADD COLUMN status text NOT NULL DEFAULT 'AKTIF' CHECK (status IN ('DIUSULKAN', 'AKTIF', 'DITOLAK', 'DICABUT')),
  ADD COLUMN berlaku_sampai timestamptz, -- misalnya masa surat tugas auditor
  ADD COLUMN diusulkan_oleh bigint REFERENCES pengguna (id),
  ADD COLUMN diputus_oleh bigint REFERENCES pengguna (id),
  ADD COLUMN alasan text;
ALTER TABLE pengguna DROP CONSTRAINT pengguna_peran_check, DROP CONSTRAINT pengguna_check;
UPDATE pengguna SET
  lembaga_id = CASE peran WHEN 'amil' THEN laz_id WHEN 'pengawas' THEN 101 ELSE 104 END,
  peran = CASE peran WHEN 'amil' THEN 'amil_pendaftaran' WHEN 'pengawas' THEN 'pengawas_kementerian' ELSE 'admin_platform' END,
  status = CASE WHEN aktif THEN 'AKTIF' ELSE 'DICABUT' END;
ALTER TABLE pengguna
  ALTER COLUMN lembaga_id SET NOT NULL,
  DROP COLUMN laz_id,
  DROP COLUMN aktif,
  ADD CONSTRAINT pengguna_pengusul_bukan_pemutus CHECK (diusulkan_oleh <> diputus_oleh);

-- Catatan lama tetap apa adanya: lembaga_id kosong dan isinya tidak dihitung ulang.
ALTER TABLE audit ADD COLUMN lembaga_id smallint REFERENCES lembaga (id);
CREATE INDEX audit_laz ON audit (laz_id, no DESC);
CREATE INDEX audit_lembaga ON audit (lembaga_id, no DESC);

ALTER TABLE musim
  ADD COLUMN bayar_mulai date, ADD COLUMN bayar_sampai date,
  ADD COLUMN jadwal_transfer date,
  ADD COLUMN transfer_terakhir integer NOT NULL DEFAULT 0;
-- Sumber: publikasi Kemenhaj Batam tentang KEP-61/BN/2026.
UPDATE musim SET bayar_mulai = '2026-12-05', bayar_sampai = '2026-12-31', jadwal_transfer = '2027-01-06' WHERE tahun_h = 1448;

-- Satu transfer = dana semua DAM lunas dari satu bank untuk satu LAZ.
CREATE TABLE transfer (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nomor     text NOT NULL UNIQUE,
  bank_id   smallint NOT NULL REFERENCES lembaga (id),
  laz_id    smallint NOT NULL REFERENCES laz (id),
  jumlah    integer NOT NULL CHECK (jumlah > 0),
  nominal   bigint NOT NULL CHECK (nominal > 0),
  status    text NOT NULL DEFAULT 'DISIAPKAN' CHECK (status IN ('DISIAPKAN', 'DITOLAK', 'DITRANSFER', 'DITERIMA', 'DISAHKAN')),
  disiapkan_oleh bigint NOT NULL REFERENCES pengguna (id),
  disiapkan_pada timestamptz NOT NULL DEFAULT now(),
  diputus_oleh   bigint REFERENCES pengguna (id),
  diputus_pada   timestamptz,
  alasan_tolak   text,
  referensi      text UNIQUE,
  diterima_oleh  bigint REFERENCES pengguna (id),
  diterima_pada  timestamptz,
  nominal_diterima bigint CHECK (nominal_diterima >= 0),
  disahkan_oleh  bigint REFERENCES pengguna (id),
  disahkan_pada  timestamptz,
  CONSTRAINT transfer_penyiap_bukan_pemutus CHECK (disiapkan_oleh <> diputus_oleh),
  CONSTRAINT transfer_penerima_bukan_pengesah CHECK (diterima_oleh <> disahkan_oleh),
  CHECK (status IN ('DISIAPKAN', 'DITOLAK') OR (diputus_oleh IS NOT NULL AND referensi IS NOT NULL)),
  CHECK (status NOT IN ('DITERIMA', 'DISAHKAN') OR (diterima_oleh IS NOT NULL AND nominal_diterima IS NOT NULL)),
  CHECK (status <> 'DISAHKAN' OR disahkan_oleh IS NOT NULL)
);
CREATE INDEX transfer_laz ON transfer (laz_id, id DESC);

CREATE TABLE pembayaran (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  dam_id    bigint NOT NULL UNIQUE REFERENCES dam (id),
  bank_id   smallint NOT NULL REFERENCES lembaga (id),
  -- VA simulasi berawalan 0000, supaya tidak mungkin tertukar dengan rekening sungguhan.
  va        text NOT NULL UNIQUE,
  nominal   integer NOT NULL,
  dibayar_pada timestamptz,
  referensi text UNIQUE,
  simulasi  boolean NOT NULL,
  transfer_id bigint REFERENCES transfer (id), -- transfer yang sedang memuatnya; kosong lagi jika transfernya ditolak
  CHECK ((dibayar_pada IS NULL) = (referensi IS NULL)),
  CHECK (transfer_id IS NULL OR dibayar_pada IS NOT NULL)
);
CREATE INDEX pembayaran_siap ON pembayaran (bank_id) WHERE dibayar_pada IS NOT NULL AND transfer_id IS NULL;
CREATE INDEX pembayaran_transfer ON pembayaran (transfer_id);
INSERT INTO pembayaran (dam_id, bank_id, va, nominal, simulasi)
  SELECT id, 102, '0000' || tahun_h || lpad(split_part(nomor, '-', 2), 8, '0'), nominal, true FROM dam WHERE status = 'MENUNGGU_PEMBAYARAN';

-- Isi setiap transfer tetap tersimpan, termasuk yang ditolak.
CREATE TABLE transfer_rincian (
  transfer_id   bigint NOT NULL REFERENCES transfer (id),
  pembayaran_id bigint NOT NULL REFERENCES pembayaran (id),
  PRIMARY KEY (transfer_id, pembayaran_id)
);

CREATE TABLE selisih (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  transfer_id bigint NOT NULL UNIQUE REFERENCES transfer (id),
  nominal     bigint NOT NULL CHECK (nominal <> 0), -- diterima dikurangi ditransfer
  penjelasan  text,
  dijelaskan_oleh bigint REFERENCES pengguna (id),
  dijelaskan_pada timestamptz,
  setuju_laz_oleh  bigint REFERENCES pengguna (id),
  setuju_laz_pada  timestamptz,
  setuju_bank_oleh bigint REFERENCES pengguna (id),
  setuju_bank_pada timestamptz,
  CHECK (dijelaskan_oleh <> setuju_laz_oleh AND dijelaskan_oleh <> setuju_bank_oleh AND setuju_laz_oleh <> setuju_bank_oleh)
);

CREATE TABLE rekonsiliasi (
  id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  bank_id  smallint NOT NULL REFERENCES lembaga (id),
  oleh     bigint NOT NULL REFERENCES pengguna (id),
  pada     timestamptz NOT NULL DEFAULT now(),
  diperiksa integer NOT NULL,
  janggal  jsonb NOT NULL -- nomor DAM atau transfer beserta sebabnya
);

-- Target SLA. Angka yang dasarnya "usulan" boleh diubah dari aplikasi; target baru hanya berlaku untuk pekerjaan baru.
CREATE TABLE sla_target (
  kode   text PRIMARY KEY,
  urut   smallint NOT NULL,
  nama   text NOT NULL,
  satuan text NOT NULL CHECK (satuan IN ('HARI_KERJA', 'JAM_ESOK', 'JADWAL')),
  nilai  integer,
  penanggung text NOT NULL,
  dasar  text NOT NULL,
  CHECK ((satuan = 'JADWAL') = (nilai IS NULL))
);
INSERT INTO sla_target VALUES
  ('TRANSFER',     1, 'Transfer dana ke LAZ',      'JADWAL',     NULL, 'pejabat_otorisasi_bank', 'Jadwal resmi, publikasi Kemenhaj Batam'),
  ('TERIMA_DANA',  2, 'Konfirmasi dana diterima',  'HARI_KERJA', 1,    'keuangan_laz',           'Usulan'),
  ('REKONSILIASI', 3, 'Rekonsiliasi harian',       'JAM_ESOK',   10,   'petugas_rekonsiliasi',   'Usulan'),
  ('SELISIH',      4, 'Penjelasan selisih',        'HARI_KERJA', 2,    'petugas_rekonsiliasi',   'Usulan');

CREATE TABLE sla_jam (
  id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kode   text NOT NULL REFERENCES sla_target (kode),
  objek  text NOT NULL,
  lembaga_id smallint NOT NULL REFERENCES lembaga (id), -- penanggung jawab
  laz_id smallint REFERENCES laz (id),
  mulai  timestamptz NOT NULL,
  batas  timestamptz NOT NULL, -- melekat sejak mulai
  selesai timestamptz,
  UNIQUE (kode, objek)
);
CREATE INDEX sla_berjalan ON sla_jam (batas) WHERE selesai IS NULL;
