-- Lembaga untuk dasbor contoh operator, RPH, dan logistik, sesuai materi presentasi.
INSERT INTO lembaga (id, jenis, kode, nama) VALUES
  (105, 'OPERATOR', 'OPERATORSIM', 'Operator hadyu (simulasi)'),
  (106, 'RPH',      'RPHSIM',      'RPH (simulasi)'),
  (107, 'LOGISTIK', 'LOGISTIKSIM', 'Armada dan distribusi (simulasi)');
-- Di server yang akun demonya sudah disiapkan, akun baru memakai kata sandi demo yang sama.
INSERT INTO pengguna (username, nama, peran, lembaga_id, sandi, demo)
  SELECT v.username, v.nama, v.peran, v.lembaga_id, p.sandi, true
  FROM (VALUES ('demo.operator', 'Pimpinan operator (demo)', 'pimpinan_operator', 105),
               ('demo.rph', 'Petugas produksi RPH (demo)', 'petugas_rph', 106),
               ('demo.logistik', 'Petugas pengiriman (demo)', 'petugas_pengiriman', 107)) v (username, nama, peran, lembaga_id)
  JOIN pengguna p ON p.username = 'demo.platform' AND p.demo
  ON CONFLICT (username) DO NOTHING;
