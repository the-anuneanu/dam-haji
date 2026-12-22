#!/usr/bin/env bash
# Perbarui satu lingkungan ke commit terbaru branch-nya, lalu reload PM2.
# Pakai (dari folder deploy): bash deploy/update.sh main   -> produksi
#                             bash deploy/update.sh dev    -> dev
# Dipanggil otomatis oleh .github/workflows/deploy.yml.
set -euo pipefail
BRANCH="${1:?Sebutkan branch: main atau dev}"
cd "$(dirname "$0")/.."

[ -f .env ] || { echo "GAGAL: .env tidak ada di $(pwd). Salin dari .env.production.example atau .env.development.example."; exit 1; }
PORT="$(grep -E '^PORT=' .env | cut -d= -f2)"
APP_NAME="$(grep -E '^APP_NAME=' .env | cut -d= -f2)"

echo "==> $APP_NAME: ambil versi terbaru branch $BRANCH"
git fetch --prune origin "$BRANCH"
git checkout -q "$BRANCH"
git merge --ff-only "origin/$BRANCH"
echo "    commit $(git rev-parse --short HEAD): $(git log -1 --pretty=%s)"

echo "==> Pasang dependensi"
npm ci --omit=dev --no-audit --no-fund

mkdir -p logs
echo "==> Reload PM2 ($APP_NAME)"
pm2 startOrReload ecosystem.config.js --update-env
pm2 save >/dev/null

echo "==> Cek kesehatan di port $PORT"
for i in 1 2 3 4 5; do
  if curl -fsS "http://127.0.0.1:$PORT/healthz"; then echo; exit 0; fi
  sleep 2
done
echo "GAGAL: /healthz tidak menjawab. Lihat: pm2 logs $APP_NAME --lines 50"
exit 1
