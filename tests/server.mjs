// Uji asap server.js (yang dijalankan PM2 di VPS). Tanpa dependensi.
// Jalankan: npm run test:server
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 3999;
const base = `http://127.0.0.1:${PORT}`;
const assert = (c, m) => { if (!c) throw new Error("GAGAL: " + m); console.log("  ok  " + m); };

const srv = spawn(process.execPath, ["server.js"], { cwd: root, env: { ...process.env, PORT: String(PORT), NODE_ENV: "production", APP_ENV: "production" }, stdio: ["ignore", "inherit", "inherit", "ipc"] });
await new Promise((resolve, reject) => { srv.on("message", (m) => m === "ready" && resolve()); srv.on("exit", (c) => reject(new Error("server berhenti: " + c))); setTimeout(() => reject(new Error("server tidak siap")), 5000); });

try {
  let r = await fetch(base + "/");
  assert(r.status === 200 && (await r.text()).includes("SiDAM"), "halaman utama dilayani");
  assert(r.headers.get("x-content-type-options") === "nosniff", "header keamanan terpasang");
  r = await fetch(base + "/healthz");
  const h = await r.json();
  assert(r.status === 200 && h.status === "ok" && h.env === "production", "/healthz sehat dan menyebut lingkungan");
  assert(!(await (await fetch(base + "/")).text()).includes("LINGKUNGAN"), "produksi tanpa pita penanda");
  r = await fetch(base + "/api/openapi.yaml");
  assert(r.status === 200 && (await r.text()).startsWith("openapi"), "kontrak API dilayani");
  for (const [p, tipe] of [["/app/manifest.webmanifest", "application/manifest+json"], ["/app/sw.js", "text/javascript"], ["/app/ikon-192.png", "image/png"], ["/app/ikon-512.png", "image/png"]]) {
    r = await fetch(base + p, { redirect: "manual" });
    assert(r.status === 200 && r.headers.get("content-type").startsWith(tipe), `berkas PWA dilayani: ${p}`);
  }
  for (const p of ["/.git/config", "/.env", "/package.json", "/server.js", "/ecosystem.config.js", "/../etc/passwd", "/tests/e2e.mjs"]) {
    r = await fetch(base + p);
    assert(r.status === 404, `berkas internal tertutup: ${p}`);
  }
  r = await fetch(base + "/", { method: "POST" });
  assert(r.status === 405, "metode selain GET/HEAD ditolak");
} finally {
  srv.kill("SIGTERM");
}

// Lingkungan dev: pita penanda tampil.
const DEV_PORT = PORT + 1;
const dev = spawn(process.execPath, ["server.js"], { cwd: root, env: { ...process.env, PORT: String(DEV_PORT), APP_ENV: "development" }, stdio: ["ignore", "inherit", "inherit", "ipc"] });
await new Promise((resolve, reject) => { dev.on("message", (m) => m === "ready" && resolve()); setTimeout(() => reject(new Error("server dev tidak siap")), 5000); });
try {
  const html = await (await fetch(`http://127.0.0.1:${DEV_PORT}/`)).text();
  assert(html.includes("LINGKUNGAN DEVELOPMENT"), "dev menampilkan pita penanda");
  console.log("Semua uji server lulus.");
} finally {
  dev.kill("SIGTERM");
}
