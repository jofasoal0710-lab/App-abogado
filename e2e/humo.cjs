// Prueba de humo en navegador: lo que más duele si se rompe. Corre contra una app con datos de demostración.
//   npm run build && npm start   (con la base migrada y sembrada: npm run db:seed -- --demo)
//   BASE_URL=http://localhost:3000 E2E_ADMIN_PASSWORD=… E2E_DEMO_PASSWORD=… npm run e2e
const H = require("./helpers.cjs");
const { check, finish } = H;

const ADMIN = { email: process.env.E2E_ADMIN_EMAIL || "admin@bufete.local", password: process.env.E2E_ADMIN_PASSWORD };
const LUCIA = { email: "lucia@bufete.local", password: process.env.E2E_DEMO_PASSWORD };
const MARCOS = { email: "marcos@bufete.local", password: process.env.E2E_DEMO_PASSWORD };

const PAGES = ["/", "/hoy", "/expedientes", "/expedientes/1", "/clientes", "/agenda", "/tareas", "/horas", "/facturas", "/facturas/conciliar", "/documentos", "/normativa", "/herramientas", "/ayuda", "/equipo", "/equipo/uso", "/seguridad", "/seguridad/salud"];
const A11Y_PAGES = ["/", "/hoy", "/expedientes", "/expedientes/1", "/facturas", "/herramientas", "/seguridad/salud"];

async function visit(page, url) {
  const errors = [];
  const onErr = (e) => errors.push(String(e.message ?? e).slice(0, 120));
  page.on("pageerror", onErr);
  const res = await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("load").catch(() => {});
  page.off("pageerror", onErr);
  return { status: res ? res.status() : 0, errors };
}

(async () => {
  if (!ADMIN.password || !LUCIA.password) {
    console.error("Faltan E2E_ADMIN_PASSWORD y E2E_DEMO_PASSWORD.");
    process.exit(2);
  }
  const b = await H.launch();

  /* ---------- sin sesión ---------- */
  {
    const ctx = await H.newContext(b);
    const r = await ctx.request.get("/expedientes", { maxRedirects: 0 });
    check("sin sesión, /expedientes redirige al inicio de sesión", r.status() >= 300 && r.status() < 400, r.status());
    const sig = await ctx.request.get("/firmar", { maxRedirects: 0 });
    check("sin enlace, /firmar no abre nada", sig.status() !== 500, sig.status());
    const p = await ctx.newPage();
    await p.goto("/opinion?t=" + "A".repeat(43));
    check("un enlace de opinión inventado no abre nada", (await p.locator("[data-testid=opinion-no-disponible]").count()) === 1);
    const h = await ctx.request.get("/login");
    check("la pantalla de ingreso trae cabeceras de seguridad", /DENY|SAMEORIGIN/.test(h.headers()["x-frame-options"] ?? "") && !!h.headers()["x-content-type-options"]);
    await ctx.close();
  }

  /* ---------- administrador: todas las pantallas ---------- */
  {
    const ctx = await H.newContext(b);
    const p = await H.login(ctx, ADMIN.email, ADMIN.password);
    for (const url of PAGES) {
      const { status, errors } = await visit(p, url);
      check(`admin abre ${url} sin error`, status > 0 && status < 400 && errors.length === 0, `${status} ${errors.join("; ")}`);
    }
    for (const url of A11Y_PAGES) {
      await visit(p, url);
      const v = await H.axeViolations(p);
      check(`accesibilidad (escritorio, ${url})`, v.length === 0, v.join(" | "));
    }
    await ctx.close();
  }

  /* ---------- teléfono: sin desplazamiento lateral ---------- */
  {
    const ctx = await H.newContext(b, { viewport: { width: 390, height: 800 } });
    const p = await H.login(ctx, LUCIA.email, LUCIA.password);
    for (const url of ["/", "/hoy", "/expedientes", "/expedientes/1", "/agenda", "/tareas", "/facturas", "/herramientas"]) {
      await visit(p, url);
      await p.waitForTimeout(500);
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      check(`teléfono: ${url} no se desplaza de lado`, wide <= 1, `sobran ${wide}px`);
    }
    await ctx.close();
  }

  /* ---------- permisos ---------- */
  {
    const ctx = await H.newContext(b);
    const p = await H.login(ctx, MARCOS.email, MARCOS.password);
    await p.goto("/seguridad");
    check("la persona asistente no entra a Seguridad", !(await p.url()).endsWith("/seguridad") || (await p.locator("[data-testid=ver-salud]").count()) === 0);
    await p.goto("/equipo/uso");
    check("ni al informe de uso", (await p.locator("[data-testid=opiniones-clientes]").count()) === 0);
    await ctx.close();
  }

  /* ---------- un flujo: agendar una cita en video ---------- */
  {
    const ctx = await H.newContext(b);
    const p = await H.login(ctx, LUCIA.email, LUCIA.password);
    await p.goto("/expedientes/1/video");
    await p.fill("[data-testid=nueva-cita] input[name=title]", "Cita de humo");
    await p.click("[data-testid=nueva-cita] button");
    const ok = await H.waitFor(async () => /\/cita\/entrar\?t=/.test(await p.locator("[data-testid=enlace-cita-url]").inputValue()), 15000);
    check("se crea una cita y aparece el enlace del cliente", ok);
    await ctx.close();
  }

  await b.close();
  finish();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
