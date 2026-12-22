-- Hewan, SKSH, alokasi ke nomor DAM, dan bukti penyembelihan.
-- Hanya menambah: data jemaah, pendaftaran, dana, dan jejak audit yang sudah ada tidak diubah.

INSERT INTO lembaga (id, jenis, kode, nama) VALUES (108, 'DOKTER_HEWAN', 'DOKTERSIM', 'Dokter hewan (simulasi)');

-- Satu batch = hewan untuk satu LAZ yang disembelih di satu RPH pada satu jadwal.
CREATE TABLE batch (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nomor     text NOT NULL UNIQUE,
  operator_id smallint NOT NULL REFERENCES lembaga (id),
  rph_id    smallint NOT NULL REFERENCES lembaga (id),
  laz_id    smallint NOT NULL REFERENCES laz (id),
  jadwal    date NOT NULL,
  jumlah    integer NOT NULL CHECK (jumlah > 0),
  status    text NOT NULL DEFAULT 'DIAJUKAN' CHECK (status IN ('DIAJUKAN', 'DITOLAK', 'DISETUJUI')),
  disusun_oleh bigint NOT NULL REFERENCES pengguna (id),
  disusun_pada timestamptz NOT NULL DEFAULT now(),
  diputus_oleh bigint REFERENCES pengguna (id),
  diputus_pada timestamptz,
  alasan_tolak text,
  CONSTRAINT batch_penyusun_bukan_pemutus CHECK (disusun_oleh <> diputus_oleh),
  CHECK ((status = 'DIAJUKAN') = (diputus_oleh IS NULL))
);
CREATE INDEX batch_rph ON batch (rph_id, jadwal);

CREATE TABLE hewan (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  eartag      text NOT NULL UNIQUE CHECK (eartag ~ '^[A-Z0-9][A-Z0-9-]{3,19}$'),
  operator_id smallint NOT NULL REFERENCES lembaga (id),
  jenis       text NOT NULL CHECK (jenis IN ('DOMBA', 'KAMBING')),
  umur_bulan  smallint NOT NULL CHECK (umur_bulan BETWEEN 1 AND 180),
  bobot_awal  numeric(4,1) NOT NULL CHECK (bobot_awal > 0),
  -- Asal ternak secukupnya, sampai pendaftaran mitra peternak dibangun.
  asal_nama   text NOT NULL,
  asal_daerah text NOT NULL,
  status      text NOT NULL DEFAULT 'TERDAFTAR'
              CHECK (status IN ('TERDAFTAR', 'TIDAK_SEHAT', 'SEHAT', 'DIAJUKAN', 'DIALOKASIKAN', 'DITERIMA', 'LAYAK', 'DITOLAK_RPH', 'DISEMBELIH')),
  dicatat_oleh bigint NOT NULL REFERENCES pengguna (id),
  dicatat_pada timestamptz NOT NULL DEFAULT now(),
  sksh_nomor  text,
  sksh_oleh   bigint REFERENCES pengguna (id),
  sksh_pada   timestamptz,
  batch_id    bigint REFERENCES batch (id),
  dam_id      bigint REFERENCES dam (id), -- tetap terisi pada hewan yang ditolak RPH, sebagai riwayat
  bobot_terima numeric(4,1) CHECK (bobot_terima > 0),
  diterima_oleh bigint REFERENCES pengguna (id),
  diterima_pada timestamptz,
  antemortem_oleh bigint REFERENCES pengguna (id),
  antemortem_pada timestamptz,
  alasan_tolak text,
  karkas_kg   numeric(4,1) CHECK (karkas_kg > 0),
  karkas_oleh bigint REFERENCES pengguna (id),
  karkas_pada timestamptz,
  CONSTRAINT hewan_pencatat_bukan_pemeriksa CHECK (dicatat_oleh <> sksh_oleh),
  CHECK ((batch_id IS NULL) = (dam_id IS NULL)),
  CHECK (status IN ('TERDAFTAR', 'TIDAK_SEHAT') OR sksh_nomor IS NOT NULL),
  CHECK (status IN ('TERDAFTAR', 'TIDAK_SEHAT', 'SEHAT') OR dam_id IS NOT NULL)
);
-- Satu nomor DAM hanya boleh punya satu hewan yang berlaku.
CREATE UNIQUE INDEX hewan_satu_per_dam ON hewan (dam_id) WHERE status <> 'DITOLAK_RPH';
CREATE INDEX hewan_batch ON hewan (batch_id);
CREATE INDEX hewan_status ON hewan (status, id);

CREATE TABLE penyembelihan (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  hewan_id  bigint NOT NULL UNIQUE REFERENCES hewan (id),
  dam_id    bigint NOT NULL UNIQUE REFERENCES dam (id),
  rph_id    smallint NOT NULL REFERENCES lembaga (id),
  juleha_id bigint NOT NULL REFERENCES pengguna (id),
  waktu     timestamptz NOT NULL DEFAULT now(), -- waktu server
  status    text NOT NULL CHECK (status IN ('DITAHAN', 'MENUNGGU', 'DIKEMBALIKAN', 'SAH')),
  kurang    text[] NOT NULL, -- isi bukti yang belum ada: FOTO, GPS
  diperiksa_oleh bigint REFERENCES pengguna (id),
  diperiksa_pada timestamptz,
  catatan   text, -- alasan terakhir bukti dikembalikan
  CONSTRAINT penyembelihan_juleha_bukan_pengesah CHECK (juleha_id <> diperiksa_oleh),
  CHECK (status = 'DIKEMBALIKAN' OR (status = 'DITAHAN') = (cardinality(kurang) > 0)),
  CHECK (status <> 'SAH' OR diperiksa_oleh IS NOT NULL)
);
CREATE INDEX penyembelihan_rph ON penyembelihan (rph_id, waktu DESC);
CREATE INDEX penyembelihan_periksa ON penyembelihan (status) WHERE status <> 'SAH';

-- Setiap kiriman bukti disimpan apa adanya. Kiriman susulan menambah baris, tidak mengganti yang lama.
-- Berkas fotonya ada di folder BUKTI_DIR dengan nama sidik SHA-256-nya.
CREATE TABLE bukti (
  id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  penyembelihan_id bigint NOT NULL REFERENCES penyembelihan (id),
  sha256 text UNIQUE CHECK (sha256 ~ '^[0-9a-f]{64}$'), -- foto yang sama tidak bisa dipakai dua kali
  ukuran integer,
  lat    double precision CHECK (lat BETWEEN -90 AND 90),
  lng    double precision CHECK (lng BETWEEN -180 AND 180),
  akurasi_m integer,
  waktu_perangkat timestamptz,
  pada   timestamptz NOT NULL DEFAULT now(),
  oleh   bigint NOT NULL REFERENCES pengguna (id),
  contoh boolean NOT NULL DEFAULT false, -- foto atau lokasi buatan untuk demo
  CHECK ((sha256 IS NULL) = (ukuran IS NULL)),
  CHECK ((lat IS NULL) = (lng IS NULL) AND (lat IS NULL) = (akurasi_m IS NULL))
);
CREATE INDEX bukti_penyembelihan ON bukti (penyembelihan_id, id);
CREATE FUNCTION bukti_tolak_ubah() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Bukti penyembelihan tidak boleh diubah atau dihapus';
END $$;
CREATE TRIGGER bukti_kunci BEFORE UPDATE OR DELETE ON bukti FOR EACH ROW EXECUTE FUNCTION bukti_tolak_ubah();
CREATE TRIGGER bukti_kunci_truncate BEFORE TRUNCATE ON bukti FOR EACH STATEMENT EXECUTE FUNCTION bukti_tolak_ubah();

ALTER TABLE sla_target DROP CONSTRAINT sla_target_satuan_check,
  ADD CONSTRAINT sla_target_satuan_check CHECK (satuan IN ('HARI_KERJA', 'JAM_ESOK', 'JADWAL', 'JAM'));
INSERT INTO sla_target VALUES
  ('SKSH',             5, 'Pemeriksaan dan SKSH',     'JAM', 24, 'dokter_hewan',      'Usulan'),
  ('PENGESAHAN_BUKTI', 6, 'Pengesahan bukti sembelih', 'JAM', 8,  'pengawas_mutu_rph', 'Usulan, setara satu shift'),
  ('PERBAIKAN_BUKTI',  7, 'Perbaikan bukti sembelih',  'JAM', 24, 'pengawas_mutu_rph', 'Usulan');

-- Di server yang akun demonya sudah disiapkan, akun baru memakai kata sandi demo yang sama.
INSERT INTO pengguna (username, nama, peran, lembaga_id, sandi, demo)
  SELECT v.username, v.nama, v.peran, v.lembaga_id, p.sandi, true
  FROM (VALUES ('demo.pelaksana-laz', 'Pelaksana program (demo)', 'pelaksana_program', 1),
               ('demo.koordinator', 'Koordinator wilayah (demo)', 'koordinator_wilayah', 105),
               ('demo.perencana', 'Perencana operator (demo)', 'perencana_operator', 105),
               ('demo.dokter-hewan', 'Dokter hewan (demo)', 'dokter_hewan', 108),
               ('demo.juleha', 'Juleha (demo)', 'juleha', 106),
               ('demo.pengawas-mutu', 'Pengawas mutu RPH (demo)', 'pengawas_mutu_rph', 106)) v (username, nama, peran, lembaga_id)
  JOIN pengguna p ON p.username = 'demo.platform' AND p.demo
  ON CONFLICT (username) DO NOTHING;
