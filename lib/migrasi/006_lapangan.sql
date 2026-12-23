-- Kiriman dari ponsel tanpa sinyal, lampiran, laporan kendala, koreksi, dan pimpinan RPH, logistik, serta dokter hewan.
-- Hanya menambah: data jemaah, pendaftaran, dana, hewan, bukti, paket, dan jejak audit yang sudah ada tidak diubah.

-- Satu baris untuk setiap kiriman yang sudah diterima. Ponsel yang tidak sempat menerima jawaban akan mengirim ulang,
-- dan nomor yang sama tidak diproses dua kali. Ditulis di transaksi yang sama dengan datanya.
CREATE TABLE kiriman (
  id          uuid PRIMARY KEY,
  pengguna_id bigint NOT NULL REFERENCES pengguna (id),
  tujuan      text NOT NULL,
  pada        timestamptz NOT NULL DEFAULT now()
);

-- luring: direkam saat tidak ada sinyal, jadi waktu kejadiannya dari jam ponsel, bukan jam server.
ALTER TABLE bukti ADD COLUMN luring boolean NOT NULL DEFAULT false;
ALTER TABLE penyembelihan ADD COLUMN luring boolean NOT NULL DEFAULT false;
ALTER TABLE serah_terima ADD COLUMN luring boolean NOT NULL DEFAULT false;

-- Foto dan dokumen pendukung. Berkasnya ada di BUKTI_DIR dengan nama sidiknya.
CREATE TABLE kendala (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nomor      text NOT NULL UNIQUE,
  lembaga_id smallint NOT NULL REFERENCES lembaga (id),
  jenis      text NOT NULL,
  mendesak   boolean NOT NULL,
  objek      text, -- eartag, nomor paket, atau surat jalan yang ditulis pelapor
  uraian     text NOT NULL,
  waktu      timestamptz NOT NULL DEFAULT now(),
  luring     boolean NOT NULL DEFAULT false,
  status     text NOT NULL DEFAULT 'BARU' CHECK (status IN ('BARU', 'DITANGANI', 'SELESAI')),
  dilaporkan_oleh bigint NOT NULL REFERENCES pengguna (id),
  dilaporkan_pada timestamptz NOT NULL DEFAULT now(),
  ditangani_oleh  bigint REFERENCES pengguna (id),
  ditangani_pada  timestamptz,
  tindak_lanjut   text,
  CONSTRAINT kendala_pelapor_bukan_penangan CHECK (dilaporkan_oleh <> ditangani_oleh),
  CHECK ((status = 'BARU') = (ditangani_oleh IS NULL)),
  CHECK (status = 'BARU' OR tindak_lanjut IS NOT NULL)
);
CREATE INDEX kendala_lembaga ON kendala (lembaga_id, id DESC);

CREATE TABLE lampiran (
  id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  jenis  text NOT NULL,
  hewan_id    bigint REFERENCES hewan (id),
  paket_id    bigint REFERENCES paket (id),
  transfer_id bigint REFERENCES transfer (id),
  kendala_id  bigint REFERENCES kendala (id),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  tipe   text NOT NULL CHECK (tipe IN ('image/jpeg', 'application/pdf')),
  ukuran integer NOT NULL,
  oleh   bigint NOT NULL REFERENCES pengguna (id),
  pada   timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(hewan_id, paket_id, transfer_id, kendala_id) = 1)
);
CREATE INDEX lampiran_hewan ON lampiran (hewan_id) WHERE hewan_id IS NOT NULL;
CREATE INDEX lampiran_paket ON lampiran (paket_id) WHERE paket_id IS NOT NULL;
CREATE INDEX lampiran_transfer ON lampiran (transfer_id) WHERE transfer_id IS NOT NULL;
CREATE INDEX lampiran_kendala ON lampiran (kendala_id) WHERE kendala_id IS NOT NULL;
-- Satu surat SKSH boleh mencakup banyak hewan. Selain itu, berkas yang sama tidak bisa dipakai dua kali.
CREATE UNIQUE INDEX lampiran_sekali ON lampiran (sha256) WHERE jenis <> 'SKSH';
CREATE UNIQUE INDEX lampiran_sksh_sekali ON lampiran (hewan_id, sha256) WHERE jenis = 'SKSH';
CREATE TRIGGER lampiran_kunci BEFORE UPDATE OR DELETE ON lampiran FOR EACH ROW EXECUTE FUNCTION bukti_tolak_ubah();
CREATE TRIGGER lampiran_kunci_truncate BEFORE TRUNCATE ON lampiran FOR EACH STATEMENT EXECUTE FUNCTION bukti_tolak_ubah();

-- Perbaikan salah tulis. Nilai lama dan baru tetap tersimpan di sini; datanya baru berubah setelah disetujui.
CREATE TABLE koreksi (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  bidang     text NOT NULL,
  lembaga_id smallint NOT NULL REFERENCES lembaga (id),
  objek_id   bigint NOT NULL, -- id hewan, paket, atau mustahik, sesuai bidangnya
  objek      text NOT NULL,
  lama       text NOT NULL, -- terenkripsi untuk nama dan alamat mustahik
  baru       text NOT NULL,
  alasan     text NOT NULL,
  status     text NOT NULL DEFAULT 'DIAJUKAN' CHECK (status IN ('DIAJUKAN', 'DISETUJUI', 'DITOLAK')),
  diajukan_oleh bigint NOT NULL REFERENCES pengguna (id),
  diajukan_pada timestamptz NOT NULL DEFAULT now(),
  diputus_oleh  bigint REFERENCES pengguna (id),
  diputus_pada  timestamptz,
  alasan_tolak  text,
  CONSTRAINT koreksi_pengaju_bukan_pemutus CHECK (diajukan_oleh <> diputus_oleh),
  CHECK ((status = 'DIAJUKAN') = (diputus_oleh IS NULL))
);
CREATE UNIQUE INDEX koreksi_satu_menunggu ON koreksi (bidang, objek_id) WHERE status = 'DIAJUKAN';
CREATE INDEX koreksi_lembaga ON koreksi (lembaga_id, id DESC);

INSERT INTO sla_target VALUES ('KENDALA', 9, 'Penanganan laporan kendala', 'JAM', 24, 'pimpinan_lembaga', 'Usulan, sejak laporan diterima');

-- Di server yang akun demonya sudah disiapkan, akun baru memakai kata sandi demo yang sama.
INSERT INTO pengguna (username, nama, peran, lembaga_id, sandi, demo)
  SELECT v.username, v.nama, v.peran, v.lembaga_id, p.sandi, true
  FROM (VALUES ('demo.pimpinan-rph', 'Pimpinan RPH (demo)', 'pimpinan_rph', 106),
               ('demo.admin-rph', 'Admin lembaga (demo)', 'admin_lembaga', 106),
               ('demo.pimpinan-logistik', 'Pimpinan logistik (demo)', 'pimpinan_logistik', 107),
               ('demo.admin-logistik', 'Admin lembaga (demo)', 'admin_lembaga', 107),
               ('demo.pimpinan-dokter', 'Pimpinan dokter hewan (demo)', 'pimpinan_dokter_hewan', 108),
               ('demo.admin-dokter', 'Admin lembaga (demo)', 'admin_lembaga', 108)) v (username, nama, peran, lembaga_id)
  JOIN pengguna p ON p.username = 'demo.platform' AND p.demo
  ON CONFLICT (username) DO NOTHING;
