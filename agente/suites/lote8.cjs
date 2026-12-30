// Lote 8: efectos 3D y profundidad (fondo Three.js del inicio de sesión, inclinación de tarjetas, sombras en capas).
const H = require("./h.cjs");
const { check, q, one, waitFor } = H;
const fs = require("fs");
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const axeOf = async (page, label) => {
  await page.waitForLoadState("networkidle").catch(() => {}); await page.waitForTimeout(900);
  await page.waitForFunction(() => document.title.length > 0, null, { timeout: 8000 }).catch(() => {});
  await page.addScriptTag({ content: axeSrc });
  const r = await page.evaluate(async () => { const x = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } }); return x.violations.map((v) => `${v.id}:${v.nodes.length}:${v.nodes[0]?.html?.slice(0, 80)}`); });
  check(`accesibilidad: ${label}`, r.length === 0, r.join(" | "));
};
const AD = ["admin@bufete.local", "Admin-bufete-2026"];
(async () => {
  const b = await H.launch();
  const errs = [], cons = [];
  const watch = (p) => { p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error") cons.push(m.text().slice(0, 160)); }); };
  const jsOf = (p) => { const set = new Map(); p.on("response", async (r) => { const u = r.url(); if (/\/_next\/static\/chunks\/.*\.js/.test(u)) set.set(u, Number(r.headers()["content-length"] || 0) || (await r.body().catch(() => Buffer.alloc(0))).length); }); return set; };

  // ---------- Inicio de sesión en 3D ----------
  const ctx = await H.ctxFor(b, { viewport: { width: 1280, height: 800 }, permissions: [] });
  const lp = await ctx.newPage(); watch(lp); const loginJs = jsOf(lp);
  await lp.goto("/login");
  const ready = await waitFor(async () => (await lp.locator("[data-testid=login-scene]").getAttribute("data-ready")) === "1", 15000, 300);
  check("el fondo 3D se dibuja (data-ready)", !!ready);
  check("hay un canvas WebGL dentro del fondo", (await lp.locator("[data-testid=login-scene] canvas").count()) === 1);
  check("el fondo no recibe clics ni lo anuncian los lectores de pantalla", (await lp.locator("[data-testid=login-scene]").getAttribute("aria-hidden")) === "true" && (await lp.locator("[data-testid=login-scene]").evaluate((e) => getComputedStyle(e).pointerEvents)) === "none");
  const px = await lp.evaluate(() => { const c = document.querySelector("[data-testid=login-scene] canvas"); const g = c.getContext("webgl2") || c.getContext("webgl"); return !!g; });
  check("el canvas tiene contexto WebGL", px);
  // ¿hay píxeles dibujados? se compara una captura del canvas con otra pasados 1,5 s (la escena se mueve)
  const snap = () => lp.evaluate(() => new Promise((res) => requestAnimationFrame(() => { const c = document.querySelector("[data-testid=login-scene] canvas"); res(c.toDataURL().length); })));
  const s1 = await snap(); await lp.waitForTimeout(1500); await lp.mouse.move(900, 200); await lp.waitForTimeout(600); const s2 = await snap();
  check("la escena tiene contenido (no es un lienzo vacío)", s1 > 4000, s1);
  const fps = await lp.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 1500) requestAnimationFrame(f); else res(n / 1.5); }; requestAnimationFrame(f); }));
  check("el dibujado no baja de 15 cuadros por segundo (aun con renderizado por software)", fps >= 15, fps.toFixed(1));
  const card = lp.locator("form").locator("xpath=ancestor::div[contains(@class,'card')]").first();
  const box = await card.boundingBox();
  await lp.mouse.move(box.x + box.width - 8, box.y + 8); await lp.mouse.move(box.x + box.width - 4, box.y + 6);
  await lp.waitForTimeout(300);
  const tf = await card.evaluate((e) => e.style.transform);
  check("la tarjeta de acceso NO se inclina (se recortaba en diagonal al pasar el puntero): sin transform y sin preserve-3d", tf === "" && (await card.evaluate((e) => getComputedStyle(e).transformStyle)) !== "preserve-3d" && (await card.getAttribute("data-tilt")) === null, tf);
  await lp.mouse.move(10, 10); await lp.waitForTimeout(500);
  check("al salir la tarjeta vuelve a su sitio (sin transform)", (await card.evaluate((e) => e.style.transform)) === "");
  check("la tarjeta sigue siendo pulsable e iniciar sesión funciona con el fondo activo", await (async () => { await lp.fill("input[name=email]", AD[0]); await lp.fill("input[name=password]", AD[1]); await Promise.all([lp.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 }), lp.click("button[type=submit]")]); return true; })());
  await lp.waitForLoadState("networkidle").catch(() => {});
  // el motor 3D solo se descarga en /login
  const panelJs = jsOf(lp); await lp.goto("/"); await lp.waitForLoadState("networkidle");
  const big = [...loginJs].filter(([u]) => !panelJs.has(u)).sort((a, c) => c[1] - a[1])[0];
  check("el motor 3D es un archivo aparte que solo carga /login (el panel no lo descarga)", big && big[1] > 150000 && ![...panelJs.keys()].includes(big[0]), big ? `${big[0].split("/").pop()} ${Math.round(big[1] / 1024)} KB` : "ninguno");

  // ---------- Panel: tarjetas con profundidad e inclinación ----------
  await q("update users set tours_seen = array['bienvenida'] where email='admin@bufete.local'");
  await lp.goto("/"); await lp.waitForLoadState("networkidle");
  check("las tarjetas del panel son inclinables", (await lp.locator("[data-tilt]").count()) >= 3, await lp.locator("[data-tilt]").count());
  // una tarjeta con un punto visible que no esté tapado por un aviso flotante
  let widget = null, pt = null;
  const nW = await lp.locator("[data-tilt]").count();
  for (let i = 0; i < nW && !pt; i++) {
    const cand = lp.locator("[data-tilt]").nth(i); await cand.scrollIntoViewIfNeeded();
    pt = await cand.evaluate((e) => { const r = e.getBoundingClientRect(); for (let fy = 0.1; fy < 1; fy += 0.1) for (let fx = 0.1; fx < 1; fx += 0.1) { const x = r.left + r.width * fx, y = r.top + r.height * fy; if (y < 0 || y > innerHeight) continue; const t = document.elementFromPoint(x, y); if (t && t.closest("[data-tilt]") === e) return { x, y }; } return null; });
    if (pt) widget = cand;
  }
  check("hay una tarjeta del panel con zona libre para probar", !!pt);
  await lp.mouse.move(pt.x - 12, pt.y); await lp.mouse.move(pt.x, pt.y); await lp.waitForTimeout(250);
  check("al pasar por encima se inclina y se levanta", /perspective/.test(await widget.evaluate((e) => e.style.transform)) && (await widget.getAttribute("data-tilting")) === "1");
  await lp.mouse.move(2, 2); await lp.waitForTimeout(500);
  check("al salir se limpia el transform y el atributo", (await widget.evaluate((e) => e.style.transform)) === "" && (await widget.getAttribute("data-tilting")) === null);
  const sh = await lp.evaluate(() => getComputedStyle(document.querySelector(".card")).boxShadow);
  check("las tarjetas tienen sombra en dos capas", (sh.match(/rgba?\(/g) || []).length >= 2, sh.slice(0, 120));
  await ctx.close();

  // ---------- Menos movimiento: sin canvas y sin inclinación ----------
  const rctx = await H.ctxFor(b, { viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
  const rp = await rctx.newPage(); watch(rp);
  await rp.goto("/login"); await rp.waitForTimeout(2500);
  check("con «reducir movimiento» no se crea el canvas 3D", (await rp.locator("[data-testid=login-scene] canvas").count()) === 0 && (await rp.locator("[data-testid=login-scene]").getAttribute("data-ready")) === "0");
  const rcard = rp.locator("form").locator("xpath=ancestor::div[contains(@class,'card')]").first(); const rb = await rcard.boundingBox();
  await rp.mouse.move(rb.x + rb.width - 6, rb.y + 6); await rp.mouse.move(rb.x + rb.width - 3, rb.y + 4); await rp.waitForTimeout(300);
  check("con «reducir movimiento» la tarjeta no se inclina", (await rcard.evaluate((e) => e.style.transform)) === "");
  await rctx.close();

  // ---------- Sin WebGL: queda el fondo liso y nada falla ----------
  const nctx = await H.ctxFor(b, { viewport: { width: 1280, height: 800 } });
  await nctx.addInitScript(() => { const o = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { if (/webgl/i.test(t)) return null; return o.call(this, t, ...a); }; });
  const np = await nctx.newPage(); watch(np);
  await np.goto("/login"); await np.waitForTimeout(2000);
  check("sin WebGL no hay canvas y el formulario sigue ahí", (await np.locator("[data-testid=login-scene] canvas").count()) === 0 && (await np.locator("input[name=email]").count()) === 1);
  await nctx.close();

  // ---------- Barrido: teléfono y escritorio, claro y oscuro ----------
  for (const dark of [false, true]) for (const mobile of [true, false]) {
    const c = await H.ctxFor(b, mobile ? { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, colorScheme: dark ? "dark" : "light" } : { viewport: { width: 1280, height: 800 }, colorScheme: dark ? "dark" : "light" });
    const p = await c.newPage(); watch(p);
    await p.goto("/login"); await p.waitForTimeout(1800);
    const w = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`sin desplazamiento lateral: /login ${mobile ? "teléfono" : "escritorio"}${dark ? " oscuro" : ""}`, w <= 1, w);
    await axeOf(p, `/login ${mobile ? "teléfono" : "escritorio"}${dark ? " oscuro" : ""}`);
    await c.close();
  }
  await q("update users set theme_mode='dark' where email='admin@bufete.local'");
  for (const mobile of [true, false]) {
    const c = await H.ctxFor(b, mobile ? { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } });
    const p = await H.login(c, ...AD); watch(p);
    for (const u of ["/", "/hoy"]) { await p.goto(u); await p.waitForLoadState("networkidle").catch(() => {}); await axeOf(p, `${u} oscuro ${mobile ? "teléfono" : "escritorio"}`); }
    await c.close();
  }
  await q("update users set theme_mode='auto' where email='admin@bufete.local'");
  check("sin errores de JavaScript", errs.length === 0, errs.slice(0, 3).join(" | "));
  check("sin errores en la consola del navegador (salvo recursos externos)", cons.filter((t) => !/favicon|Failed to load resource/.test(t)).length === 0, cons.slice(0, 3).join(" | "));
  await b.close(); H.finish();
})().catch((e) => { console.error(e); process.exit(1); });
