// Alat bersama uji yang memakai database. TEST_DATABASE_URL harus menunjuk database uji; isinya dihapus.
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
export const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pg = createRequire(import.meta.url)("pg");
export const assert = (c, m) => { if (!c) throw new Error("GAGAL: " + m); console.log("  ok  " + m); };
const DB = process.env.TEST_DATABASE_URL;
if (!DB) { console.error("Isi TEST_DATABASE_URL dengan database khusus uji (namanya harus memuat kata uji)."); process.exit(1); }
if (!/uji/.test(new URL(DB).pathname)) { console.error("Nama database uji harus memuat kata uji, supaya data lain tidak terhapus."); process.exit(1); }
export const env = (tambahan) => ({ ...process.env, DATABASE_URL: DB, DATA_KEY: "ab".repeat(32), APP_ENV: "development", MODE_DEMO: "", OTP_SIMULASI: "1", ...tambahan });
export const db = new pg.Pool({ connectionString: DB, max: 2 });
export const kosongkan = () => db.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
export function cli(berkas, args, tambahan) {
  const r = spawnSync(process.execPath, [path.join(root, "bin", berkas), ...args], { env: env(tambahan), encoding: "utf8" });
  return { kode: r.status, teks: r.stdout + r.stderr };
}
export async function server(port, tambahan) {
  const p = spawn(process.execPath, ["server.js"], { cwd: root, env: env({ PORT: String(port), ...tambahan }), stdio: ["ignore", "ignore", "inherit", "ipc"] });
  await new Promise((ok, gagal) => { p.on("message", (m) => m === "ready" && ok()); setTimeout(() => gagal(new Error("server tidak siap")), 5000).unref(); });
  return { url: `http://127.0.0.1:${port}`, tutup: () => new Promise((ok) => { p.on("exit", ok); p.kill("SIGTERM"); }) };
}
export function klien(url) {
  let cookie = "";
  return async (jalur, body, kepala = {}) => {
    const r = await fetch(url + "/api/app" + jalur, { method: body === undefined ? "GET" : "POST", headers: { ...(body !== undefined && { "Content-Type": "application/json" }), cookie, ...kepala }, body: body === undefined ? undefined : JSON.stringify(body) });
    const c = r.headers.get("set-cookie"); if (c) cookie = c.split(";")[0];
    return { s: r.status, d: await r.json(), c };
  };
}
