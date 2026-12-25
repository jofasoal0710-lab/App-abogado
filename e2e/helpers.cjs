// Utilidades de las pruebas de navegador: abrir el navegador, entrar con una cuenta y contar las comprobaciones.
// Solo datos de demostración (npm run db:seed -- --demo). Nada de datos reales.
const { chromium } = require("playwright");
const fs = require("fs");

const BASE = process.env.BASE_URL || "http://localhost:3000";
const results = [];

function check(name, ok, detail = "") {
  results.push(!!ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail !== "" && detail !== undefined ? "  → " + String(detail).slice(0, 220) : ""}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, ms = 15000, step = 250) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if (await fn()) return true;
    } catch {
      /* se reintenta */
    }
    await sleep(step);
  }
  return false;
}

// CHROMIUM_PATH sirve para usar un Chrome ya instalado en vez del que descarga Playwright.
const launch = () => chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const newContext = (browser, opts = {}) => browser.newContext({ baseURL: BASE, ...opts });

async function login(ctx, email, password) {
  const p = await ctx.newPage();
  await p.goto("/login");
  await p.fill("input[name=email]", email);
  await p.fill("input[name=password]", password);
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 }), p.click("button[type=submit]")]);
  return p;
}

const axeSource = () => fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

/** Accesibilidad (WCAG 2 A y AA) de la página abierta. Espera a que termine la animación de entrada para no medir colores a medias. */
async function axeViolations(page) {
  await page.waitForTimeout(1300);
  await page.waitForFunction(() => document.title.length > 0, null, { timeout: 8000 }).catch(() => {});
  await page.addScriptTag({ content: axeSource() });
  return page.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } });
    return r.violations.map((v) => `${v.id}:${v.nodes.length}`);
  });
}

function finish() {
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} comprobaciones correctas`);
  process.exit(pass === results.length ? 0 : 1);
}

module.exports = { BASE, check, sleep, waitFor, launch, newContext, login, axeViolations, finish };
