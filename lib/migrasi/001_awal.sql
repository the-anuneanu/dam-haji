-- Fondasi: lembaga, pengguna, sesi, daftar kuota jemaah, pendaftaran DAM, dan jejak audit berantai.

CREATE TABLE laz (
  id    smallint PRIMARY KEY,
  kode  text NOT NULL UNIQUE,
  nama  text NOT NULL
);
INSERT INTO laz (id, kode, nama) VALUES
  (1,  'BAZNAS',      'Badan Amil Zakat Nasional (BAZNAS)'),
  (2,  'LAZISKU',     'LAZISKU KB PII'),
  (3,  'IKADI',       'LAZNAS IKADI'),
  (4,  'ALWASHLIYAH', 'LAZNAS Al-Washliyah'),
  (5,  'LAZISMU',     'LAZIS Muhammadiyah (LAZISMU)'),
  (6,  'ALIRSYAD',    'LAZNAS Al-Irsyad'),
  (7,  'BMH',         'LAZNAS Baitul Maal Hidayatullah (BMH)'),
  (8,  'DDII',        'LAZNAS Dewan Dakwah Islamiyah Indonesia'),
  (9,  'WIZ',         'LAZNAS Wadah Inspirasi Zakat'),
  (10, 'SI',          'LAZNAS Syarikat Islam'),
  (11, 'NURULHAYAT',  'LAZ Nurul Hayat');

CREATE TABLE pengguna (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username    text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9._-]{3,40}$'),
  nama        text NOT NULL,
  peran       text NOT NULL CHECK (peran IN ('admin', 'amil', 'pengawas')),
  laz_id      smallint REFERENCES laz (id),
  sandi       text NOT NULL,
  aktif       boolean NOT NULL DEFAULT true,
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  -- Amil selalu terikat ke satu lembaga; peran lain tidak.
  CHECK ((peran = 'amil') = (laz_id IS NOT NULL))
);

CREATE TABLE sesi (
  token_hash  text PRIMARY KEY,
  pengguna_id bigint NOT NULL REFERENCES pengguna (id) ON DELETE CASCADE,
  berlaku_sampai timestamptz NOT NULL
);

CREATE TABLE musim (
  tahun_h        smallint PRIMARY KEY,
  tahun_m        smallint NOT NULL,
  awalan         text NOT NULL UNIQUE,
  nominal        integer NOT NULL,
  nomor_terakhir integer NOT NULL DEFAULT 0,
  aktif          boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX musim_satu_aktif ON musim (aktif) WHERE aktif;
INSERT INTO musim (tahun_h, tahun_m, awalan, nominal, aktif) VALUES (1448, 2027, 'DAM48', 3500000, true);

CREATE TABLE impor (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  label       text NOT NULL,
  tahun_h     smallint NOT NULL,
  provinsi    text,
  sha256      text NOT NULL,
  baris       integer NOT NULL,
  tiruan      boolean NOT NULL,
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE jemaah (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  porsi      text NOT NULL UNIQUE CHECK (porsi ~ '^[0-9]{10}$'),
  nama       text NOT NULL,
  tgl_lahir  date NOT NULL, -- tanpa akun, tanggal lengkap dan alamat hanya dikirim setelah OTP benar
  alamat     text NOT NULL,
  kab_kota   text NOT NULL,
  prioritas_lansia boolean NOT NULL,
  impor_id   bigint NOT NULL REFERENCES impor (id)
);
CREATE INDEX jemaah_kab ON jemaah (kab_kota);

-- Kode OTP: berlaku singkat, disimpan sebagai sidik berkunci, dan dihapus setelah dipakai.
CREATE TABLE otp (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  jemaah_id  bigint NOT NULL REFERENCES jemaah (id) ON DELETE CASCADE,
  hp_enc     text NOT NULL,
  kode_hash  text NOT NULL,
  percobaan  smallint NOT NULL DEFAULT 0,
  berlaku_sampai timestamptz NOT NULL
);

CREATE TABLE dam (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nomor        text NOT NULL UNIQUE,
  tahun_h      smallint NOT NULL REFERENCES musim (tahun_h),
  jemaah_id    bigint NOT NULL REFERENCES jemaah (id),
  laz_id       smallint NOT NULL REFERENCES laz (id),
  nominal      integer NOT NULL,
  status       text NOT NULL DEFAULT 'MENUNGGU_PEMBAYARAN'
               CHECK (status IN ('MENUNGGU_PEMBAYARAN', 'LUNAS', 'DANA_DITERUSKAN', 'HEWAN_DIALOKASIKAN',
                                 'DISEMBELIH', 'DAGING_DISALURKAN', 'DIBATALKAN')),
  -- Data sensitif disimpan terenkripsi (AES-256-GCM); hanya bentuk tersamar yang ditampilkan.
  nik_enc      text NOT NULL,
  nik_indeks   text, -- kosong di mode demo, karena NIK contoh boleh berulang
  nik_samar    text NOT NULL,
  hp_enc       text NOT NULL,
  hp_samar     text NOT NULL,
  kantor_daerah text, -- kab/kota kantor LAZ terdekat; kosong jika belum terdata
  kantor_alamat text,
  kanal        text NOT NULL CHECK (kanal IN ('jemaah', 'amil')),
  didaftarkan_oleh bigint REFERENCES pengguna (id), -- kosong di mode demo
  didaftarkan_pada timestamptz NOT NULL,
  alasan_batal text,
  dibatalkan_pada timestamptz
);
-- Satu jemaah dan satu NIK hanya boleh punya satu DAM yang berlaku per musim.
CREATE UNIQUE INDEX dam_satu_per_jemaah ON dam (tahun_h, jemaah_id) WHERE status <> 'DIBATALKAN';
CREATE UNIQUE INDEX dam_satu_per_nik ON dam (tahun_h, nik_indeks) WHERE status <> 'DIBATALKAN';
CREATE INDEX dam_laz ON dam (laz_id, id DESC);

-- hash = sha256(hash_sebelum || '\n' || isi). isi adalah JSON persis seperti yang di-hash.
CREATE TABLE audit (
  no           bigint PRIMARY KEY,
  isi          text NOT NULL,
  hash_sebelum text NOT NULL,
  hash         text NOT NULL UNIQUE,
  laz_id       smallint REFERENCES laz (id),
  dam_nomor    text
);
CREATE INDEX audit_dam ON audit (dam_nomor);

CREATE FUNCTION audit_tolak_ubah() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Jejak audit tidak boleh diubah atau dihapus';
END $$;
CREATE TRIGGER audit_kunci BEFORE UPDATE OR DELETE ON audit FOR EACH ROW EXECUTE FUNCTION audit_tolak_ubah();
CREATE TRIGGER audit_kunci_truncate BEFORE TRUNCATE ON audit FOR EACH STATEMENT EXECUTE FUNCTION audit_tolak_ubah();
