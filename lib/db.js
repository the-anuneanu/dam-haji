// Koneksi PostgreSQL, transaksi, dan migrasi skema.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

let pool = null;
const dikonfigurasi = () => Boolean(process.env.DATABASE_URL);

function getPool() {
  if (!pool) {
    // Dimuat di sini supaya prototipe tetap jalan di server yang belum memasang dependensi.
    const { Pool, types } = require('pg');
    types.setTypeParser(1082, (v) => v); // date tetap 'YYYY-MM-DD', tanpa geser zona waktu
    types.setTypeParser(20, Number); // bigint/count
    pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 8, connectionTimeoutMillis: 5000 });
    pool.on('error', (e) => console.error('Koneksi database:', e.message));
  }
  return pool;
}
const query = (sql, params) => getPool().query(sql, params);

async function transaksi(fn) {
  const c = await getPool().connect();
  let rusak;
  try {
    await c.query('BEGIN');
    const hasil = await fn(c);
    await c.query('COMMIT');
    return hasil;
  } catch (e) {
    await c.query('ROLLBACK').catch((err) => { rusak = err; });
    throw e;
  } finally {
    c.release(rusak);
  }
}

async function migrasi() {
  const dir = path.join(__dirname, 'migrasi');
  await transaksi(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(481448)');
    await c.query('CREATE TABLE IF NOT EXISTS migrasi (nama text PRIMARY KEY, pada timestamptz NOT NULL DEFAULT now())');
    const sudah = new Set((await c.query('SELECT nama FROM migrasi')).rows.map((r) => r.nama));
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
      if (sudah.has(f)) continue;
      await c.query(fs.readFileSync(path.join(dir, f), 'utf8'));
      await c.query('INSERT INTO migrasi (nama) VALUES ($1)', [f]);
      console.log('Migrasi diterapkan:', f);
    }
  });
}

async function tutup() { if (pool) { await pool.end(); pool = null; } }

module.exports = { dikonfigurasi, query, transaksi, migrasi, tutup };
