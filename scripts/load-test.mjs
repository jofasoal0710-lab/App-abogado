#!/usr/bin/env node
/**
 * Prueba de carga sencilla de la app, para saber cuántas personas aguanta a la vez.
 *   BASE=http://localhost:3100 EMAIL=... PASSWORD=... node scripts/load-test.mjs [usuarios] [segundos]
 * Cada «usuario» entra una vez y recorre las pantallas principales en bucle. Mide tiempos (p50/p95/máx.),
 * errores y la memoria del servidor si se pasa PID. Úsala solo contra un entorno de PRUEBA con datos ficticios.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const BASE = process.env.BASE ?? "http://localhost:3100";
const EMAIL = process.env.EMAIL;
const PASSWORD = process.env.PASSWORD;
const USERS = Number(process.argv[2] ?? 10);
const SECONDS = Number(process.argv[3] ?? 20);
const PID = process.env.PID_SERVIDOR ? Number(process.env.PID_SERVIDOR) : null;
const PAGES = ["/", "/expedientes", "/clientes", "/agenda", "/pendientes", "/documentos", "/facturas", "/horas", "/herramientas", "/expedientes/1", "/agenda/equipo"];

if (!EMAIL || !PASSWORD) {
  console.error("Define EMAIL y PASSWORD de una cuenta de prueba.");
  process.exit(2);
}
if (/onrender\.com|\.com\.?$/i.test(new URL(BASE).hostname) && !process.env.PERMITIR_REMOTO) {
  console.error("Por seguridad, solo se permite contra localhost. Para otro entorno de prueba define PERMITIR_REMOTO=1.");
  process.exit(2);
}

async function login() {
  const page = await fetch(`${BASE}/login`, { redirect: "manual" });
  const jar = (page.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]);
  // El login es un formulario de Next (Server Action): se usa el navegador sin interfaz una sola vez para obtener la cookie.
  const { chromium } = createRequire(import.meta.url)("playwright"); // con NODE_PATH apuntando a donde esté instalado
  const b = await chromium.launch();
  const ctx = await b.newContext();
  const p = await ctx.newPage();
  await p.goto(`${BASE}/login`);
  await p.fill("input[name=email]", EMAIL);
  await p.fill("input[name=password]", PASSWORD);
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 }), p.click("button[type=submit]")]);
  const cookies = (await ctx.cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
  await b.close();
  void jar;
  return cookies;
}

const pct = (a, p) => (a.length ? a[Math.min(a.length - 1, Math.floor((a.length * p) / 100))] : 0);
const rss = () => {
  if (!PID) return null;
  try {
    return Math.round(Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${PID}/status`, "utf8"))?.[1] ?? 0) / 1024);
  } catch {
    return null;
  }
};

const cookie = await login();
const times = new Map();
let errors = 0;
let total = 0;
const end = Date.now() + SECONDS * 1000;
let peak = rss() ?? 0;
const mem = setInterval(() => (peak = Math.max(peak, rss() ?? 0)), 500);

async function worker(n) {
  let i = n;
  while (Date.now() < end) {
    const path = PAGES[i++ % PAGES.length];
    const t0 = performance.now();
    try {
      const r = await fetch(BASE + path, { headers: { cookie }, redirect: "manual" });
      await r.arrayBuffer();
      const ms = performance.now() - t0;
      total++;
      if (r.status >= 500) errors++;
      (times.get(path) ?? times.set(path, []).get(path)).push(ms);
    } catch {
      errors++;
      total++;
    }
  }
}

console.log(`Probando ${BASE} con ${USERS} usuarios durante ${SECONDS} s…`);
await Promise.all(Array.from({ length: USERS }, (_, n) => worker(n)));
clearInterval(mem);

const all = [...times.values()].flat().sort((a, b) => a - b);
console.log(`\nPeticiones: ${total} (${(total / SECONDS).toFixed(1)}/s) · errores 5xx o de red: ${errors}`);
console.log(`Tiempo de respuesta: p50 ${pct(all, 50).toFixed(0)} ms · p95 ${pct(all, 95).toFixed(0)} ms · máx. ${(all.at(-1) ?? 0).toFixed(0)} ms`);
if (PID) console.log(`Memoria del servidor (pico): ${peak} MB`);
console.log("\nPor pantalla (p95):");
for (const [path, arr] of times) {
  arr.sort((a, b) => a - b);
  console.log(`  ${path.padEnd(18)} ${String(arr.length).padStart(4)} peticiones · p95 ${pct(arr, 95).toFixed(0)} ms`);
}
process.exit(errors > 0 ? 1 : 0);
