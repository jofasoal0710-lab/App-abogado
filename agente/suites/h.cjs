const { chromium } = require("playwright");
const { Pool } = require("pg");
const fs = require("fs");
const BASE = process.env.BASE_URL || "http://localhost:3100";
const DB = process.env.DATABASE_URL || "postgres://abogado:abogado@localhost:5432/abogado";
const STORE = process.env.UPLOAD_DIR || "/tmp/agente/storage";
const pool = new Pool({ connectionString: DB });
const q = async (sql, p = []) => (await pool.query(sql, p)).rows;
const one = async (sql, p = []) => (await q(sql, p))[0];
const results = [];
const check = (name, ok, detail = "") => {
  results.push(!!ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail !== "" && detail !== undefined ? "  → " + String(detail).slice(0, 220) : ""}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms = 20000, step = 250) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try { last = await fn(); if (last) return last; } catch (e) { last = e; }
    await sleep(step);
  }
  return false;
}
async function launch() {
  return chromium.launch({
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--disable-features=WebRtcHideLocalIpsWithMdns", "--autoplay-policy=no-user-gesture-required", "--no-sandbox"],
  });
}
async function ctxFor(browser, opts = {}) {
  const c = await browser.newContext({ baseURL: BASE, permissions: ["camera", "microphone"], ...opts });
  return c;
}
async function login(ctx, email, password) {
  const p = await ctx.newPage();
  await p.goto("/login");
  await p.fill("input[name=email]", email);
  await p.fill("input[name=password]", password);
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 }), p.click("button[type=submit]")]);
  return p;
}
function finish(code) {
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} comprobaciones correctas`);
  return pool.end().then(() => process.exit(pass === results.length && code !== 1 ? 0 : 1));
}
module.exports = { chromium, pool, q, one, check, sleep, waitFor, launch, ctxFor, login, finish, BASE, STORE, fs, results };
