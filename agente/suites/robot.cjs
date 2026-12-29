// Robot que se comporta como una persona usuaria: entra con cada rol, recorre todos los enlaces internos que encuentra,
// pulsa botones inofensivos, llena formularios con textos raros (muy largos, con <script>, emojis, comillas, fechas absurdas)
// y los envía. Anota lo que ve mal: errores 5xx, errores de JavaScript, páginas sin título o vacías, desplazamiento lateral,
// fallos de accesibilidad (WCAG 2 A/AA) y trazas de error visibles. Solo datos ficticios; solo contra la base de prueba.
// Uso: node robot.cjs [minutos=10]   (BASE_URL, ROBOT_SEED opcionales). Salida: /tmp/agente/out/robot.jsonl y resumen en pantalla.
const H = require("./h.cjs");
const { fs } = H;
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const MIN = Number(process.argv[2] || 10);
const END = Date.now() + MIN * 60_000;
let seed = Number(process.env.ROBOT_SEED || Date.now() % 100000);
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const OUT = "/tmp/agente/out/robot.jsonl";
fs.mkdirSync("/tmp/agente/out", { recursive: true });
fs.writeFileSync(OUT, "");
const found = new Map();
const note = (sev, kind, where, detail) => {
  const key = `${kind}|${where}|${String(detail).slice(0, 80)}`;
  if (found.has(key)) return;
  found.set(key, 1);
  fs.appendFileSync(OUT, JSON.stringify({ sev, kind, where, detail: String(detail).slice(0, 400), seed }) + "\n");
};
const ROLES = [["admin@bufete.local", "Admin-bufete-2026", "admin"], ["lucia@bufete.local", "demo-bufete-2026", "abogada"], ["marcos@bufete.local", "demo-bufete-2026", "asistente"]];
const VIEWPORTS = [["escritorio", { width: 1280, height: 800 }], ["telefono", { width: 390, height: 800 }]];
// Nunca se pulsa nada que cierre la sesión, borre, anule o dañe el entorno de prueba.
const PELIGRO = /elimin|borrar|archivar|anular|vaciar|restaurar|cerrar sesi|salir|colgar|terminar|finalizar|cancelar la cita|desactivar|revocar|quitar|retirar/i;
const SKIP_URL = /^\/(api|_next|salir|logout|cerrar)|\.(zip|pdf|csv|ics|docx|xlsx)(\?|$)|\/descargar|\/exportar|\/sala\b|\/video\/[^/]+\/(entrar|sala)/;
const HOSTILE = ["", " ", "a".repeat(5000), "<script>alert(1)</script>", "'; drop table matters; --", "𝕳𝖊𝖑𝖑𝖔 🧑‍⚖️ ñandú", "\u0000null", "-1", "0", "99999999999999999999", "2999-12-31", "1900-01-01", "../../etc/passwd", "{{7*7}}", "%s%s%s%n"];
const ERR_TEXT = /Application error|Internal Server Error|Unhandled Runtime Error|at Object\.|TypeError:|ReferenceError:|digest:/;

async function auditPage(p, where, vp) {
  const title = await p.title().catch(() => "");
  if (!title.trim()) note("media", "sin-titulo", where, "la página no tiene título");
  const body = (await p.locator("body").innerText().catch(() => "")).trim();
  if (body.length < 20) note("media", "pagina-vacia", where, `solo ${body.length} caracteres`);
  if (ERR_TEXT.test(body)) note("alta", "traza-visible", where, body.match(ERR_TEXT)[0]);
  if (await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1).catch(() => false)) note("media", "desborde-horizontal", `${where} [${vp}]`, "la página se desplaza de lado");
  try {
    await p.addScriptTag({ content: axeSrc });
    const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } })).violations.map((x) => `${x.id}:${x.nodes.length}:${(x.nodes[0].target || []).join(" ").slice(0, 70)}`));
    for (const x of v) note("media", "accesibilidad", `${where} [${vp}]`, x);
  } catch {}
}

async function fillAndSubmit(p, where, vp) {
  const forms = p.locator("main form");
  const n = await forms.count();
  for (let i = 0; i < Math.min(n, 3); i++) {
    const f = forms.nth(i);
    const label = ((await f.innerText().catch(() => "")) + (await f.getAttribute("action").catch(() => ""))).slice(0, 200);
    if (PELIGRO.test(label) || /login|contrase|clave|password/i.test(label)) continue;
    const inputs = f.locator("input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=submit]), textarea");
    const c = await inputs.count();
    for (let k = 0; k < Math.min(c, 12); k++) {
      const el = inputs.nth(k);
      const t = (await el.getAttribute("type")) || "text";
      let v = pick(HOSTILE);
      if (t === "date" || t === "datetime-local" || t === "time") v = pick(["2999-12-31", "1900-01-01", "2026-02-30", ""]).slice(0, t === "time" ? 0 : 99);
      if (t === "number") v = pick(["-1", "0", "99999999999999999999", "1e308", "0.001"]);
      if (t === "email") v = pick(["a@b", "x".repeat(300) + "@ejemplo.test", "ñ@ejemplo.test", "no es correo"]);
      await el.fill(v, { timeout: 1500 }).catch(() => {});
    }
    const btn = f.locator("button[type=submit], button:not([type])").first();
    if ((await btn.count()) && !PELIGRO.test((await btn.innerText().catch(() => "")) || "")) {
      await btn.click({ timeout: 2500 }).catch(() => {});
      await p.waitForLoadState("domcontentloaded", { timeout: 6000 }).catch(() => {});
      await p.waitForTimeout(400);
    }
  }
}

async function recorrer(b, [email, pw, rol], [vpName, vp], deadline) {
  const ctx = await H.ctxFor(b, { viewport: vp, permissions: [] });
  const p = await H.login(ctx, email, pw);
  const tag = `${rol}/${vpName}`;
  p.on("pageerror", (e) => note("alta", "error-js", `${tag} ${p.url().replace(H.BASE, "")}`, e.message));
  p.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    if (/Failed to load resource|net::ERR|ICE|stun|turn|WebSocket|favicon|ERR_BLOCKED|ERR_PROXY/i.test(t)) return;
    note("baja", "consola", `${tag} ${p.url().replace(H.BASE, "")}`, t);
  });
  p.on("response", (r) => {
    const u = r.url();
    if (!u.startsWith(H.BASE)) return;
    if (r.status() >= 500) note("alta", "http-5xx", `${tag} ${r.request().method()} ${u.replace(H.BASE, "")}`, r.status());
  });
  const visited = new Set();
  const queue = ["/"];
  let pages = 0;
  while (queue.length && Date.now() < deadline && pages < 160) {
    const url = queue.shift();
    if (visited.has(url)) continue;
    visited.add(url);
    const res = await p.goto(url, { timeout: 20000 }).catch((e) => { note("media", "navegacion", `${tag} ${url}`, e.message); return null; });
    if (!res) continue;
    pages++;
    const where = `${tag} ${url}`;
    if (res.status() >= 400 && !/forbidden|login/.test(p.url())) note(res.status() >= 500 ? "alta" : "media", `http-${res.status()}`, where, "respuesta de error al seguir un enlace interno");
    if (p.url().includes("/login")) continue;
    await p.waitForTimeout(500);
    await auditPage(p, url, vpName);
    // nuevos enlaces
    const hrefs = await p.locator("a[href]").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    for (const h of hrefs) {
      if (!h || !h.startsWith("/") || h.startsWith("//") || SKIP_URL.test(h)) continue;
      const clean = h.split("#")[0];
      if (clean && !visited.has(clean) && !queue.includes(clean) && queue.length < 400) queue.push(clean);
    }
    // botones inofensivos (menús, pestañas, filtros): se pulsan unos pocos al azar
    const btns = p.locator("main button:not([type=submit]):visible");
    const nb = await btns.count();
    for (let i = 0; i < Math.min(2, nb); i++) {
      const bt = btns.nth(Math.floor(rnd() * nb));
      const txt = ((await bt.innerText().catch(() => "")) + (await bt.getAttribute("aria-label").catch(() => ""))) || "";
      if (PELIGRO.test(txt)) continue;
      await bt.click({ timeout: 1500 }).catch(() => {});
      await p.waitForTimeout(250);
    }
    await p.keyboard.press("Escape").catch(() => {});
    if (rnd() < 0.5) await fillAndSubmit(p, where, vpName);
  }
  console.log(`${tag}: ${pages} páginas recorridas`);
  await ctx.close();
}

(async () => {
  const b = await H.launch();
  const turnos = ROLES.flatMap((r) => VIEWPORTS.map((v) => [r, v]));
  const share = (END - Date.now()) / turnos.length;
  for (const [r, v] of turnos) {
    try { await recorrer(b, r, v, Date.now() + share); } catch (e) { note("media", "robot", `${r[2]}/${v[0]}`, e.message); }
  }
  await b.close();
  const rows = fs.readFileSync(OUT, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const by = {}; for (const x of rows) by[x.kind] = (by[x.kind] || 0) + 1;
  console.log(`\nHallazgos del robot (semilla ${seed}): ${rows.length}`, JSON.stringify(by));
  for (const x of rows.filter((r) => r.sev === "alta")) console.log(`ALTA  ${x.kind}  ${x.where}  → ${x.detail}`);
  await H.pool.end();
  process.exit(0);
})();
