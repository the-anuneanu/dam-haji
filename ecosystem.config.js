// Konfigurasi PM2 untuk SiDAM Haji. Satu berkas untuk kedua lingkungan:
// setiap folder deploy punya .env sendiri, dan nama aplikasi PM2 diambil dari APP_NAME di .env itu.
//
//   /var/www/sidam-prod  (branch main) -> .env: APP_NAME=sidam-prod, PORT=3000
//   /var/www/sidam-dev   (branch dev)  -> .env: APP_NAME=sidam-dev,  PORT=3001
//
// Jalankan dari folder deploy: pm2 startOrReload ecosystem.config.js --update-env
const fs = require('node:fs');
const path = require('node:path');

const env = {};
const file = path.join(__dirname, '.env');
if (fs.existsSync(file)) {
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith('#')) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
const isProd = env.APP_ENV === 'production';

module.exports = {
  apps: [
    {
      name: env.APP_NAME || 'sidam-local',
      script: 'server.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_restarts: 10,
      restart_delay: 2000,
      max_memory_restart: isProd ? '300M' : '200M',
      wait_ready: true,
      listen_timeout: 8000,
      kill_timeout: 5000,
      time: true,
      out_file: './logs/out.log',
      error_file: './logs/error.log',
      merge_logs: true,
      env: {
        NODE_ENV: isProd ? 'production' : 'development',
        ...env,
      },
    },
  ],
};
