#!/usr/bin/env bash
# Siapkan PostgreSQL dan .env untuk aplikasi pendaftaran. Cukup sekali per lingkungan; aman diulang.
# Pakai (dari folder deploy): sudo bash deploy/siapkan-db.sh
set -euo pipefail
cd "$(dirname "$0")/.."
[ "$(id -u)" = 0 ] || { echo "GAGAL: jalankan dengan sudo."; exit 1; }
[ -f .env ] || { echo "GAGAL: .env belum ada di $(pwd)."; exit 1; }
nilai() { grep -E "^$1=" .env | tail -1 | cut -d= -f2- || true; }

APP_NAME="$(nilai APP_NAME)"
DB="$(printf '%s' "$APP_NAME" | tr -c 'a-z0-9' '_')"   # sidam-dev -> sidam_dev
[[ "$DB" =~ ^[a-z][a-z0-9_]*$ ]] || { echo "GAGAL: APP_NAME di .env kosong atau tidak sah."; exit 1; }

if ! command -v psql >/dev/null || ! command -v pdftotext >/dev/null; then
  echo "==> Pasang PostgreSQL dan poppler-utils"
  apt-get update -q && apt-get install -y -q postgresql poppler-utils
fi
# Baris terakhir .env mungkin belum diakhiri baris baru.
[ -z "$(tail -c1 .env)" ] || echo >> .env

if [ -z "$(nilai DATABASE_URL)" ]; then
  echo "==> Buat database $DB"
  SANDI="$(openssl rand -hex 24)"
  cd /tmp
  runuser -u postgres -- psql -qtAc "SELECT 1 FROM pg_roles WHERE rolname='$DB'" | grep -q 1 || runuser -u postgres -- psql -qc "CREATE ROLE $DB LOGIN"
  printf "ALTER ROLE %s PASSWORD '%s';\n" "$DB" "$SANDI" | runuser -u postgres -- psql -q
  runuser -u postgres -- psql -qtAc "SELECT 1 FROM pg_database WHERE datname='$DB'" | grep -q 1 || runuser -u postgres -- psql -qc "CREATE DATABASE $DB OWNER $DB"
  PORT_DB="$(runuser -u postgres -- psql -qtAc 'SHOW port')"
  cd - >/dev/null
  echo "DATABASE_URL=postgres://$DB:$SANDI@127.0.0.1:$PORT_DB/$DB" >> .env
fi
[ -n "$(nilai DATA_KEY)" ] || echo "DATA_KEY=$(openssl rand -hex 32)" >> .env
if [ "$(nilai APP_ENV)" = development ]; then
  for k in MODE_DEMO OTP_SIMULASI; do [ -n "$(nilai $k)" ] || echo "$k=1" >> .env; done
fi
chmod 600 .env
echo "Selesai. Lanjutkan sebagai pengguna aplikasi (bukan sudo): bash deploy/update.sh dev"
