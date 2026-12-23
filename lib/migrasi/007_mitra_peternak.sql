-- Pendaftaran mitra peternak, penugasan pesanan hewan menurut kapasitas dan domisili jemaah, dan jalur pembayaran DAM.
-- Hanya menambah: data jemaah, pendaftaran, dana, hewan, bukti, paket, dan jejak audit yang sudah ada tidak diubah.

-- Jemaah membayar bersamaan dengan pelunasan biaya haji, atau lewat kanal LAZ (bank yang ditunjuk menampung dananya).
-- Pembayaran yang sudah ada semuanya lewat bank penampung, jadi tercatat sebagai kanal LAZ.
ALTER TABLE pembayaran ADD COLUMN jalur text NOT NULL DEFAULT 'LAZ' CHECK (jalur IN ('LAZ', 'PELUNASAN'));

-- Kode OTP tanpa jemaah adalah milik calon mitra peternak.
ALTER TABLE otp ALTER COLUMN jemaah_id DROP NOT NULL;

CREATE TABLE mitra (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nomor       text GENERATED ALWAYS AS ('MTR-' || CASE WHEN id < 100000 THEN lpad(id::text, 5, '0') ELSE id::text END) STORED UNIQUE,
  status      text NOT NULL DEFAULT 'DRAF' CHECK (status IN ('DRAF', 'DIAJUKAN', 'DOKUMEN_SAH', 'LAYAK', 'AKTIF', 'DIKEMBALIKAN', 'DITOLAK', 'DIBEKUKAN')),
  contoh      boolean NOT NULL DEFAULT false, -- dibuat tombol Lanjutkan simulasi
  -- Usaha dan penanggung jawab. Data sensitif terenkripsi, sama seperti data jemaah.
  jenis       text NOT NULL CHECK (jenis IN ('PERORANGAN', 'KELOMPOK', 'KOPERASI', 'BADAN_USAHA')),
  nama_usaha  text NOT NULL,
  nib         text CHECK (nib ~ '^[0-9]{13}$'),
  nama_pj     text NOT NULL,
  nik_enc     text NOT NULL,
  nik_indeks  text, -- kosong di mode demo, karena NIK contoh boleh berulang
  nik_samar   text NOT NULL,
  hp_enc      text NOT NULL,
  hp_indeks   text NOT NULL,
  hp_samar    text NOT NULL,
  bank        text NOT NULL,
  rekening_enc text NOT NULL,
  rekening_samar text NOT NULL,
  nama_rekening text NOT NULL,
  -- Lokasi kandang. kab_kota ditulis sama seperti di daftar jemaah, supaya domisilinya bisa dicocokkan.
  provinsi    text NOT NULL,
  kab_kota    text NOT NULL,
  kecamatan   text NOT NULL,
  desa        text NOT NULL,
  alamat      text NOT NULL,
  lat         double precision,
  lng         double precision,
  akses_truk  boolean NOT NULL,
  -- Kapasitas. siap di mitra_ternak adalah pernyataan peternak; kapasitas_disetujui adalah hasil survei dokter hewan.
  kapasitas_kandang integer NOT NULL CHECK (kapasitas_kandang > 0),
  kirim_per_minggu  integer NOT NULL CHECK (kirim_per_minggu > 0),
  siap_mulai  date NOT NULL,
  kapasitas_disetujui integer CHECK (kapasitas_disetujui > 0),
  dokter_hewan text,
  vaksin_pmk  boolean NOT NULL,
  penyakit_menular boolean NOT NULL,
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  dikirim_pada timestamptz,
  diperiksa_oleh bigint REFERENCES pengguna (id),
  diperiksa_pada timestamptz,
  disurvei_oleh bigint REFERENCES pengguna (id),
  disurvei_pada timestamptz,
  ditetapkan_oleh bigint REFERENCES pengguna (id),
  ditetapkan_pada timestamptz,
  catatan     text, -- alasan pengembalian, penolakan, atau pembekuan yang terakhir
  CONSTRAINT mitra_pemeriksa_bukan_penetap CHECK (diperiksa_oleh <> ditetapkan_oleh AND disurvei_oleh <> ditetapkan_oleh AND diperiksa_oleh <> disurvei_oleh),
  CHECK ((lat IS NULL) = (lng IS NULL)),
  CHECK (status NOT IN ('AKTIF', 'DIBEKUKAN') OR (kapasitas_disetujui IS NOT NULL AND diperiksa_oleh IS NOT NULL AND disurvei_oleh IS NOT NULL AND ditetapkan_oleh IS NOT NULL))
);
-- Satu nomor HP dan satu NIK hanya boleh punya satu pendaftaran yang berlaku.
CREATE UNIQUE INDEX mitra_satu_per_hp ON mitra (hp_indeks) WHERE status <> 'DITOLAK';
CREATE UNIQUE INDEX mitra_satu_per_nik ON mitra (nik_indeks) WHERE status <> 'DITOLAK';
CREATE INDEX mitra_daerah ON mitra (kab_kota) WHERE status = 'AKTIF';

CREATE TABLE mitra_ternak (
  mitra_id bigint NOT NULL REFERENCES mitra (id) ON DELETE CASCADE,
  jenis    text NOT NULL CHECK (jenis IN ('DOMBA', 'KAMBING')),
  populasi integer NOT NULL CHECK (populasi > 0),
  siap     integer NOT NULL CHECK (siap >= 0 AND siap <= populasi), -- cukup umur dan bobotnya saat musim haji
  PRIMARY KEY (mitra_id, jenis)
);

-- Dokumen yang diganti tetap tersimpan; yang berlaku adalah yang terakhir untuk setiap jenis.
CREATE TABLE mitra_dokumen (
  id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  mitra_id bigint NOT NULL REFERENCES mitra (id) ON DELETE CASCADE,
  jenis    text NOT NULL CHECK (jenis IN ('KTP', 'NIB', 'REKENING', 'FOTO_KANDANG', 'VAKSIN', 'SURAT_DESA')),
  sha256   text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  tipe     text NOT NULL CHECK (tipe IN ('image/jpeg', 'application/pdf')),
  ukuran   integer NOT NULL,
  pada     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX mitra_dokumen_mitra ON mitra_dokumen (mitra_id, id DESC);

ALTER TABLE musim ADD COLUMN penugasan_terakhir integer NOT NULL DEFAULT 0;

-- Satu penugasan = pesanan hewan dari satu LAZ untuk satu peternak.
-- Operator menyusun, Kementerian menetapkan, peternak menyanggupi. Yang ditolak mengembalikan nomor DAM-nya ke antrean.
CREATE TABLE penugasan (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nomor     text NOT NULL UNIQUE,
  mitra_id  bigint NOT NULL REFERENCES mitra (id),
  laz_id    smallint NOT NULL REFERENCES laz (id),
  operator_id smallint NOT NULL REFERENCES lembaga (id),
  jumlah    integer NOT NULL CHECK (jumlah > 0),
  status    text NOT NULL DEFAULT 'DIUSULKAN' CHECK (status IN ('DIUSULKAN', 'DITETAPKAN', 'DITOLAK', 'DISANGGUPI', 'DITOLAK_MITRA')),
  disusun_oleh bigint NOT NULL REFERENCES pengguna (id),
  disusun_pada timestamptz NOT NULL DEFAULT now(),
  diputus_oleh bigint REFERENCES pengguna (id),
  diputus_pada timestamptz,
  dijawab_pada timestamptz,
  alasan_tolak text,
  CONSTRAINT penugasan_penyusun_bukan_penetap CHECK (disusun_oleh <> diputus_oleh),
  CHECK ((status = 'DIUSULKAN') = (diputus_oleh IS NULL)),
  CHECK ((status IN ('DISANGGUPI', 'DITOLAK_MITRA')) = (dijawab_pada IS NOT NULL))
);
CREATE INDEX penugasan_mitra ON penugasan (mitra_id, id DESC);
CREATE TABLE penugasan_dam (
  penugasan_id bigint NOT NULL REFERENCES penugasan (id),
  dam_id    bigint NOT NULL REFERENCES dam (id),
  kecocokan text NOT NULL CHECK (kecocokan IN ('KAB', 'PROVINSI', 'LINTAS')),
  jarak_km  integer,
  aktif     boolean NOT NULL DEFAULT true, -- false setelah penugasannya ditolak atau peternaknya dibekukan
  PRIMARY KEY (penugasan_id, dam_id)
);
CREATE UNIQUE INDEX penugasan_satu_per_dam ON penugasan_dam (dam_id) WHERE aktif;

-- Hewan yang tercatat sebelum ini tidak punya mitra. Bisa ditautkan lewat Koreksi Data.
ALTER TABLE hewan ADD COLUMN mitra_id bigint REFERENCES mitra (id);
CREATE INDEX hewan_mitra ON hewan (mitra_id, status);
