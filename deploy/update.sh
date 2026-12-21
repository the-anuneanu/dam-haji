#!/usr/bin/env bash
# Perbarui prototipe di VPS ke versi terbaru branch main, lalu reload PM2 tanpa downtime berarti.
# Pakai: bash deploy/update.sh   (dijalankan dari folder repositori)
set -euo pipefail
cd "$(dirname "$0")/.."

echo "==> Ambil versi terbaru"
git checkout main
git pull --ff-only origin main

mkdir -p logs

echo "==> Reload PM2"
if pm2 describe sidam-haji >/dev/null 2>&1; then
  pm2 reload ecosystem.config.js --env production --update-env
else
  pm2 start ecosystem.config.js --env production
fi
pm2 save

echo "==> Cek kesehatan"
sleep 1
curl -fsS http://127.0.0.1:3000/healthz && echo
