// Lote 7: pantalla Hoy, hoja de audiencia sin conexión, rentabilidad, resumen semanal, OCR de PDF escaneado, CI.
const H = require("./h.cjs");
const { check, q, one, waitFor } = H;
const fs = require("fs"), crypto = require("crypto");
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const axeOf = async (page, label) => {
  await page.waitForLoadState("networkidle").catch(() => {}); await page.waitForTimeout(700);
  await page.waitForFunction(() => document.title.length > 0, null, { timeout: 8000 }).catch(() => {});
  await page.addScriptTag({ content: axeSrc });
  const r = await page.evaluate(async () => { const x = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } }); return x.violations.map((v) => `${v.id}:${v.nodes.length}`); });
  check(`accesibilidad: ${label}`, r.length === 0, r.join(" | "));
};
const LU = ["lucia@bufete.local", "demo-bufete-2026"], MA = ["marcos@bufete.local", "demo-bufete-2026"], AD = ["admin@bufete.local", "Admin-bufete-2026"];
const PDF = process.env.OCR_PDF;
const { execSync } = require("child_process");
// «Sin conexión» de verdad: se apaga el servidor (la emulación de red de Playwright no alcanza al service worker).
const stopServer = async () => { try { execSync("pkill -f next-server"); } catch {} await new Promise((r) => setTimeout(r, 1500)); };
const startServer = async () => { execSync(process.env.START_CMD, { stdio: "ignore", shell: "/bin/bash" }); await waitFor(async () => (await fetch(H.BASE + "/login")).ok, 90000, 500); };
const digits = (s) => String(s).replace(/\D/g, "");

(async () => {
  const audit = async (sql, p = []) => { const c = await H.pool.connect(); try { await c.query("alter table data_audit disable trigger user"); const r = await c.query(sql, p); return r.rows; } finally { c.release(); } };
  const purge = async () => {
    await q("delete from events where title like 'LOT7%'");
    await q("delete from time_entries where description like 'LOT7%'");
    await q("delete from matter_notes where body like 'LOT7%'");
    await q("delete from matter_notifications where detail like 'LOT7%'");
    await q("delete from documents where name like 'LOT7%'");
    await q("delete from document_requests where message like 'LOT7%'");
    await q("delete from portal_links where label like 'LOT7%'");
    await audit("delete from data_audit where data::text like '%LOT7%'");
  };
  await purge();
  await q("delete from login_attempts where key like 'portal-%'");
  const b = await H.launch();
  const errs = [];
  const mk = async (u, opts = {}) => { const c = await H.ctxFor(b, opts); const p = await H.login(c, u[0], u[1]); p.on("pageerror", (e) => errs.push(e.message)); return p; };
  const lucia = await one("select id from users where email='lucia@bufete.local'");
  const admin = await one("select id from users where email='admin@bufete.local'");
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };

  // ---------- Hoy ----------
  const ins = (title, kind, whenSql, matter = 1, extra = "") => one(`insert into events (kind,title,starts_at,matter_id,assigned_id,created_by_id${extra ? ",location" : ""}) values ($1,$2,${whenSql},$3,$4,$4${extra ? ",$5" : ""}) returning id`, extra ? [kind, title, matter, lucia.id, extra] : [kind, title, matter, lucia.id]);
  const aud = await ins("LOT7 audiencia de hoy", "audiencia", "date_trunc('day', now()) + interval '10 hours'", 1, "Juzgado de prueba");
  const plz = await ins("LOT7 plazo de hoy", "plazo", "date_trunc('day', now()) + interval '15 hours'");
  const late = await ins("LOT7 tarea atrasada", "tarea", "date_trunc('day', now()) - interval '1 day' + interval '9 hours'");
  await ins("LOT7 mañana no sale", "tarea", "date_trunc('day', now()) + interval '1 day' + interval '9 hours'");
  const lu = await mk(LU, { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
  await lu.goto("/hoy"); await lu.waitForLoadState("networkidle");
  const t = await lu.locator("body").innerText();
  check("Hoy muestra la audiencia, el plazo y lo atrasado", t.includes("LOT7 audiencia de hoy") && t.includes("LOT7 plazo de hoy") && t.includes("LOT7 tarea atrasada"));
  check("lo de mañana no aparece en Hoy", !t.includes("LOT7 mañana no sale"));
  check("lo atrasado va aparte, arriba", (await lu.locator("[data-testid=hoy-atrasado]").count()) === 1 && t.indexOf("LOT7 tarea atrasada") < t.indexOf("LOT7 audiencia de hoy"));
  const cards = lu.locator("[data-testid=hoy-item]");
  const aCard = cards.filter({ hasText: "LOT7 audiencia de hoy" });
  check("la audiencia ofrece su hoja", (await aCard.locator("[data-testid=hoy-hoja]").getAttribute("href")) === `/agenda/${aud.id}/hoja`);
  check("«Llamar» usa el teléfono del cliente", (await aCard.locator("[data-testid=hoy-llamar]").getAttribute("href")) === "tel:22220111", await aCard.locator("[data-testid=hoy-llamar]").getAttribute("href"));
  check("hay botón de WhatsApp", (await aCard.locator("[data-testid=hoy-whatsapp]").getAttribute("href"))?.startsWith("https://wa.me/506"));
  check("«Abrir expediente» lleva al expediente", (await aCard.locator("[data-testid=hoy-expediente]").getAttribute("href")) === "/expedientes/1");
  const bs = await lu.locator("[data-testid=hoy-item] .btn-primary, [data-testid=hoy-item] .btn-secondary").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  check("todos los botones de las tarjetas miden al menos 44 px", bs.length > 0 && bs.every((h) => h >= 44), Math.min(...bs));
  check("sin desplazamiento lateral en el teléfono", await lu.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await axeOf(lu, "/hoy teléfono");
  await cards.filter({ hasText: "LOT7 plazo de hoy" }).locator("[data-testid=hoy-hecho]").click();
  await waitFor(async () => (await q("select completed from events where id=$1", [plz.id]))[0]?.completed === true, 8000);
  check("«Hecho» completa el plazo", (await q("select completed from events where id=$1", [plz.id]))[0]?.completed === true);
  check("después de «Hecho» pregunta cuánto tiempo llevó", await lu.locator("[data-testid=preguntar-tiempo]").waitFor({ timeout: 6000 }).then(() => true).catch(() => false));
  const ma = await mk(MA);
  await ma.goto("/hoy");
  check("quien no tiene nada ve el mensaje de vacío", (await ma.locator("[data-testid=hoy-vacio]").count()) === 1);
  await ma.keyboard.press("g"); await ma.keyboard.press("o");
  check("el atajo g + o abre Hoy", /\/hoy$/.test(ma.url()));
  const nav = await ma.goto("/");
  check("Hoy está en el menú", (await ma.locator("aside a[href='/hoy']").count()) >= 1);

  // ---------- Hoja de audiencia sin conexión ----------
  const octx = await H.ctxFor(b, { viewport: { width: 1100, height: 800 } });
  const op = await H.login(octx, ...LU); op.on("pageerror", (e) => errs.push(e.message));
  await op.goto("/hoy"); await op.evaluate(() => navigator.serviceWorker.ready); await op.reload(); await op.waitForLoadState("networkidle");
  await op.goto(`/agenda/${aud.id}/hoja`); await op.waitForLoadState("networkidle");
  check("la hoja ofrece guardarla sin conexión", (await op.locator("[data-testid=guardar-offline]").count()) === 1);
  check("la hoja dice a qué hora son los datos", /Datos al/.test(await op.locator("[data-testid=hoja-datos-al]").innerText()));
  await op.locator("[data-testid=guardar-offline]").click();
  await op.locator("[data-testid=offline-guardada]").waitFor({ timeout: 10000 });
  check("queda guardada", (await op.evaluate(async () => (await caches.keys()).includes("bufete-hojas-v1"))));
  await stopServer();
  const off = await octx.newPage();
  await off.goto(`/agenda/${aud.id}/hoja`).catch((e) => errs.push("offline goto: " + e.message));
  await off.waitForSelector("#sin-conexion", { timeout: 8000 }).catch(() => {});
  const offText = await off.locator("body").innerText().catch(() => "");
  const banner = await off.locator("#sin-conexion").innerText().catch(() => "");
  check("sin conexión se abre la copia guardada, con aviso de solo lectura", /Sin conexión: estás viendo la copia guardada/.test(banner) && /Hoja/i.test(offText), `${banner} | ${offText.slice(0, 80)}`);
  check("el aviso sigue ahí tras unos segundos (la hidratación no lo borra)", await (async () => { await off.waitForTimeout(2500); return (await off.locator("#sin-conexion").count()) === 1; })());
  check("la copia trae los datos de la audiencia", offText.includes("LOT7 audiencia de hoy") || offText.includes("Juzgado de prueba"));
  await off.goto("/clientes").catch(() => {});
  check("otra pantalla sin conexión muestra la página «sin conexión»", /sin conexi[oó]n/i.test(await off.title().catch(() => "")), await off.title().catch(() => ""));
  await off.close(); await startServer();
  await op.reload(); await op.waitForLoadState("networkidle");
  await op.locator("[data-testid=quitar-offline]").click();
  await waitFor(async () => !(await op.evaluate(async () => { const c = await caches.open("bufete-hojas-v1"); return (await c.keys()).length > 0; })), 5000);
  await stopServer();
  const off2 = await octx.newPage(); await off2.goto(`/agenda/${aud.id}/hoja`).catch(() => {});
  check("tras «Quitar del teléfono» ya no se abre sin conexión", !/copia guardada/.test(await off2.locator("body").innerText().catch(() => "")));
  await off2.close(); await startServer();
  await op.reload(); await op.waitForLoadState("networkidle");
  await op.locator("[data-testid=guardar-offline]").click(); await op.locator("[data-testid=offline-guardada]").waitFor({ timeout: 10000 });
  await op.locator('button[title="Cerrar sesión"]:visible').first().click();
  await op.waitForURL(/\/login/, { timeout: 15000 });
  check("al cerrar sesión se borran las copias del teléfono", await waitFor(async () => !(await op.evaluate(async () => (await caches.keys()).includes("bufete-hojas-v1"))), 6000));
  check("y no queda el recuerdo de la hora guardada", await op.evaluate(() => !Object.keys(localStorage).some((k) => k.startsWith("hoja-offline:"))));
  await octx.close();

  // ---------- Rentabilidad ----------
  const ad = await mk(AD);
  await q("insert into time_entries (matter_id, user_id, worked_on, minutes, description, rate_cents, billable) values (3, $1, current_date - 1, 480, 'LOT7 tarifa alta', 9500000, true)", [admin.id]);
  const rr = await ad.goto("/reportes/rentabilidad?periodo=anio");
  check("la rentabilidad carga (también con tarifa alta)", rr.status() === 200 && (await ad.locator("[data-testid=rentabilidad-kpis]").count()) === 1);
  const exp = await one("select coalesce(sum(round(t.minutes::bigint * t.rate_cents / 60.0)),0)::bigint as v from time_entries t join matters m on m.id=t.matter_id where t.billable and t.worked_on between $1 and $2", [`${new Date().getFullYear()}-01-01`, `${new Date().getFullYear()}-12-31`]);
  const kpi = await ad.locator("[data-testid=rentabilidad-kpis] .card").first().innerText();
  check("«Valor de las horas» coincide con la suma en la base de datos", digits(kpi).includes(String(exp.v).slice(0, -2) || "0") && Number(exp.v) > 0, `${kpi.replace(/\s+/g, " ")} vs ${exp.v}`);
  check("hay una fila por cliente y por expediente", (await ad.locator("[data-testid=rentabilidad-clientes] [data-testid=rentabilidad-fila]").count()) >= 1 && (await ad.locator("[data-testid=rentabilidad-expedientes] [data-testid=rentabilidad-fila]").count()) >= 1);
  const m3 = ad.locator("[data-testid=rentabilidad-expedientes] [data-testid=rentabilidad-fila]").filter({ hasText: (await one("select number from matters where id=3")).number });
  const h3 = await one("select (sum(minutes)/60.0)::numeric(10,1) as h from time_entries where matter_id=3 and worked_on between $1 and $2", [`${new Date().getFullYear()}-01-01`, `${new Date().getFullYear()}-12-31`]);
  check("el expediente con la tarifa alta muestra sus horas (incluidas las 8 nuevas)", (await m3.innerText()).includes(String(h3.h).replace(".", ",")) && Number(h3.h) >= 8, `${h3.h} en ${(await m3.innerText()).replace(/\s+/g, " ").slice(0, 120)}`);
  check("el enlace desde Reportes existe", (await ad.goto("/reportes"), (await ad.locator("[data-testid=ver-rentabilidad]").count()) === 1));
  const ma2 = await mk(MA);
  await ma2.goto("/reportes/rentabilidad");
  check("quien no puede ver reportes no entra a la rentabilidad", /error=forbidden/.test(ma2.url()) || !/rentabilidad/.test(ma2.url()), ma2.url());

  // ---------- Resumen semanal ----------
  await q("insert into events (kind,title,starts_at,matter_id,assigned_id,created_by_id,completed) values ('audiencia','LOT7 audiencia pasada', date_trunc('day', now()) - interval '1 day' + interval '9 hours', 1, $1, $1, true)", [lucia.id]);
  await q("insert into events (kind,title,starts_at,matter_id,assigned_id,created_by_id,location) values ('reunion','LOT7 reunión próxima', date_trunc('day', now()) + interval '3 days' + interval '14 hours', 1, $1, $1, 'Oficina del despacho')", [lucia.id]);
  await q("insert into events (kind,title,starts_at,matter_id,assigned_id,created_by_id) values ('plazo','LOT7 plazo interno confidencial', date_trunc('day', now()) + interval '2 days' + interval '14 hours', 1, $1, $1)", [lucia.id]);
  await q("insert into matter_notes (matter_id, author_id, body) values (1, $1, 'LOT7 nota interna secreta')", [lucia.id]);
  await q("insert into matter_notifications (matter_id, notified_on, kind, detail, created_by_id) values (1, current_date - 2, 'cpc.auto', 'LOT7 detalle reservado', $1)", [lucia.id]);
  await ad.goto("/expedientes/1/mensaje?tipo=semanal"); await ad.waitForLoadState("networkidle");
  const wk = await ad.locator("[data-testid=mensaje-texto]").inputValue();
  check("el resumen cuenta la audiencia de ayer", /Audiencia: .*/.test(wk) && /Lo que pasó esta semana/.test(wk));
  check("incluye la notificación del juzgado, solo por su tipo", /notificación del juzgado \(auto o resolución\)/i.test(wk), wk.slice(0, 300));
  check("incluye la reunión de los próximos días con su lugar", /Reunión: .*Oficina del despacho/.test(wk));
  check("NO incluye notas internas, detalle de notificaciones ni plazos del despacho", !/secreta|reservado|interno|confidencial/i.test(wk), wk.slice(0, 400));
  check("la pestaña vuelve al estado del caso", (await ad.locator("[data-testid=mensaje-estado]").click(), await ad.waitForURL(/mensaje$/), (await ad.locator("[data-testid=mensaje-texto]").inputValue()).includes("Estado actual")));
  check("el enlace de WhatsApp lleva el resumen", (await (await ad.goto("/expedientes/1/mensaje?tipo=semanal"), ad.locator("[data-testid=mensaje-whatsapp]").getAttribute("href"))).includes("Lo%20que%20pas"));

  // ---------- OCR de PDF escaneado ----------
  const token = crypto.randomBytes(32).toString("base64url");
  await q("insert into portal_links (client_id, token_hash, label, expires_at, created_by_id) values (1, $1, 'LOT7 enlace', now() + interval '7 days', $2)", [crypto.createHash("sha256").update(token).digest("hex"), admin.id]);
  await q("update matters set portal_shared=true where id=1");
  const reqRow = await one("insert into document_requests (matter_id, message, created_by_id) values (1, 'LOT7 pedido', $1) returning id", [admin.id]);
  await q("insert into document_request_items (request_id, label) values ($1, 'LOT7 Contrato escaneado')", [reqRow.id]);
  const pctx = await H.ctxFor(b, { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
  const pp = await pctx.newPage(); pp.on("pageerror", (e) => errs.push(e.message));
  await pp.goto(`/portal/entrar?t=${token}`); await pp.waitForURL(/\/portal$/);
  await pp.locator("input[type=file]").first().setInputFiles({ name: "LOT7-escaneado.pdf", mimeType: "application/pdf", buffer: fs.readFileSync(PDF) });
  await pp.locator("[data-testid=enviar-doc]").first().click();
  await waitFor(async () => (await q("select 1 from documents where name like 'LOT7-escaneado%'")).length === 1, 10000);
  await ad.goto("/documentos"); await ad.waitForLoadState("networkidle");
  await waitFor(async () => (await q("select text_status from documents where name like 'LOT7-escaneado%'"))[0]?.text_status != null, 90000, 1000);
  const od = await one("select text_status, content_text from documents where name like 'LOT7-escaneado%'");
  check("un PDF escaneado se lee con el OCR (en un proceso aparte)", od.text_status === "leido" && /arrendamiento/i.test(od.content_text || "") && /123456/.test(od.content_text || ""), JSON.stringify(od).slice(0, 200));
  await ad.goto("/documentos?q=cl%C3%A1usula+penal");
  check("la búsqueda encuentra el PDF escaneado por su texto", (await ad.locator("text=LOT7-escaneado").count()) >= 1);
  await pctx.close();

  // ---------- CI ----------
  const ci = fs.readFileSync("/home/user/App-abogado/.github/workflows/ci.yml", "utf8");
  check("el flujo de CI corre tipos, ESLint, pruebas y compilación", ["npm run typecheck", "npm run lint", "npm test", "npm run build"].every((c) => ci.includes(c)));

  // ---------- Barrido de accesibilidad y desborde ----------
  for (const dark of [false, true]) {
    for (const mobile of [true, false]) {
      const opts = mobile ? { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, colorScheme: dark ? "dark" : "light" } : { viewport: { width: 1280, height: 800 }, colorScheme: dark ? "dark" : "light" };
      await q(`update users set theme_mode='${dark ? "dark" : "light"}' where email in ('lucia@bufete.local','admin@bufete.local')`);
      const lp = await mk(LU, opts), ap = await mk(AD, opts);
      const set = [[lp, "/hoy"], [lp, `/agenda/${aud.id}/hoja`], [ap, "/reportes/rentabilidad?periodo=anio"], [ap, "/expedientes/1/mensaje?tipo=semanal"]];
      for (const [p, u] of set) {
        await p.goto(u); await p.waitForLoadState("networkidle").catch(() => {});
        const w = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        check(`sin desplazamiento lateral: ${u} ${mobile ? "teléfono" : "escritorio"}${dark ? " oscuro" : ""}`, w <= 1, w);
        await axeOf(p, `${u} ${mobile ? "teléfono" : "escritorio"}${dark ? " oscuro" : ""}`);
      }
      await lp.context().close(); await ap.context().close();
    }
  }
  await q("update users set theme_mode=null where email='lucia@bufete.local'");
  await q("update users set theme_mode='auto' where email='admin@bufete.local'");
  check("sin errores de JavaScript", errs.filter((e) => !/offline goto/.test(e)).length === 0, errs.slice(0, 3).join(" | "));
  await purge();
  await q("update matters set portal_shared=false where id=1 and false");
  await b.close();
  H.finish();
})().catch((e) => { console.error(e); process.exit(1); });
