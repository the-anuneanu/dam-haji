// Konfigurasi PM2 untuk prototipe SiDAM Haji.
// Jalankan: pm2 start ecosystem.config.js --env production
module.exports = {
  apps: [
    {
      name: 'sidam-haji',
      script: 'server.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_restarts: 10,
      restart_delay: 2000,
      max_memory_restart: '200M',
      wait_ready: true,
      listen_timeout: 8000,
      kill_timeout: 5000,
      time: true,
      out_file: './logs/out.log',
      error_file: './logs/error.log',
      merge_logs: true,
      env: {
        NODE_ENV: 'development',
        HOST: '127.0.0.1',
        PORT: 3000,
      },
      env_production: {
        NODE_ENV: 'production',
        HOST: '127.0.0.1', // hanya bisa diakses lewat Nginx
        PORT: 3000,
      },
    },
  ],
};
