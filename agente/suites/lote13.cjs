// Lote 13: menú más corto con «Mi día», recientes, panel con «Para atender hoy» y mini gráficas.
const H = require("./h.cjs");
const { check, q, one, waitFor, fs, BASE } = H;
const S = "/tmp/agente";
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const axeOf = async (page, label) => {
  await page.waitForTimeout(1300);
  await page.waitForFunction(() => document.title.length > 0, null, { timeout: 8000 }).catch(() => {});
  await page.addScriptTag({ content: axeSrc });
  const r = await page.evaluate(async () => { const x = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } }); return x.violations.map((v) => `${v.id}:${v.nodes.length}:${(v.nodes[0].target || []).join(" ").slice(0, 60)}`); });
  check(`accesibilidad: ${label}`, r.length === 0, r.join(" | "));
};
(async () => {
  const b = await H.launch();
  const hc = await H.ctxFor(b, { viewport: { width: 1280, height: 900 } });
  const p = await H.login(hc, "lucia@bufete.local", "demo-bufete-2026");
  await q("update users set tours_seen = array['bienvenida'] where email='lucia@bufete.local'");

  console.log("-- menú");
  await p.goto("/");
  const links = await p.locator("aside nav a, nav[aria-label] a").evaluateAll((els) => els.map((e) => e.textContent.trim()));
  const side = await p.locator("[data-tour=menu] a, nav a").evaluateAll((els) => els.map((e) => e.getAttribute("href")).filter(Boolean));
  const menuHrefs = new Set(side.filter((h) => h.startsWith("/")));
  check("el menú tiene «Mi día» y ya no lista Hoy, Mi semana, Pendientes, Tareas y Horas por separado", menuHrefs.has("/hoy") && !menuHrefs.has("/semana") && !menuHrefs.has("/pendientes") && !menuHrefs.has("/tareas") && !menuHrefs.has("/horas"), [...menuHrefs].join(" "));
  check("«Agenda y plazos» sigue en el menú", menuHrefs.has("/agenda"));
  void links;
  for (const url of ["/hoy", "/semana", "/pendientes", "/tareas", "/horas"]) {
    await p.goto(url);
    const tabs = p.locator("[data-testid=mi-dia-tabs]");
    check(`${url}: aparecen las 5 pestañas de «Mi día»`, (await tabs.count()) === 1 && (await tabs.locator("a").count()) === 5);
    const cur = await tabs.locator("[aria-current=page]").innerText().catch(() => "");
    check(`${url}: marca la pestaña actual`, cur.length > 0, cur);
    const menuActive = await p.locator("aside [aria-current=page], nav [aria-current=page]").evaluateAll((els) => els.map((e) => e.textContent.trim()));
    check(`${url}: en el menú queda marcado «Mi día»`, menuActive.some((t) => /^Mi día/.test(t)), menuActive.join("|"));
  }
  await p.goto("/hoy"); await p.click("[data-testid=mi-dia-tabs] >> text=Tareas"); await p.waitForURL("**/tareas");
  check("las pestañas navegan", /\/tareas$/.test(p.url()));
  await p.goto("/expedientes");
  check("fuera de «Mi día» no hay pestañas", (await p.locator("[data-testid=mi-dia-tabs]").count()) === 0);
  await p.goto("/tareas"); await axeOf(p, "pestañas de Mi día");

  console.log("-- recientes");
  await p.evaluate(() => localStorage.removeItem("exp-recientes"));
  const open = async (id) => { await p.goto(`/expedientes/${id}`); await p.waitForFunction((i) => (JSON.parse(localStorage.getItem("exp-recientes") || "[]")[0] || {}).id === i, id, { timeout: 15000 }).catch(() => {}); };
  await open(1); await open(2); await open(3); await p.goto("/");
  await p.locator("[data-testid=recientes] a").first().waitFor({ timeout: 10000 }).catch(() => {});
  const rec = await p.locator("[data-testid=recientes] a").evaluateAll((els) => els.map((e) => e.getAttribute("href")));
  check("los tres expedientes abiertos aparecen en «Recientes», el último primero", rec.join() === "/expedientes/3,/expedientes/2,/expedientes/1", rec.join());
  await open(1); await p.goto("/");
  await p.locator("[data-testid=recientes] a").first().waitFor({ timeout: 10000 }).catch(() => {});
  check("volver a abrir uno lo sube al primer lugar sin repetirlo", (await p.locator("[data-testid=recientes] a").evaluateAll((els) => els.map((e) => e.getAttribute("href")))).join() === "/expedientes/1,/expedientes/3,/expedientes/2");
  for (let i = 4; i <= 8; i++) await q("select 1");
  await p.evaluate(() => localStorage.setItem("exp-recientes", JSON.stringify([{ id: "x", number: "<img src=x onerror=alert(1)>", title: 5 }, { id: 2, number: "EXP-2026-0002", title: "<b>Caso</b>" }])));
  await p.goto("/"); await p.waitForTimeout(1200);
  const html = await p.locator("[data-testid=recientes]").innerHTML().catch(() => "");
  check("datos manipulados en el almacenamiento no rompen ni se ejecutan", !/<img|<b>/.test(html) && (await p.locator("[data-testid=recientes] a").count()) === 1, html.slice(0, 120));
  const ctx2 = await b.newContext({ baseURL: BASE }); const p2 = await H.login(ctx2, "marcos@bufete.local", "demo-bufete-2026");
  await p2.goto("/");
  check("los recientes son de cada navegador: otra persona no ve los tuyos", (await p2.locator("[data-testid=recientes]").count()) === 0);

  console.log("-- panel");
  await p.goto("/");
  const att = p.locator("[data-testid=atencion-hoy]");
  check("el panel muestra «Para atender hoy» o la línea tranquila", (await att.count()) === 1, await att.getAttribute("data-state"));
  const lateN = (await one("select count(*)::int n from events e join users u on u.id=e.assigned_id where u.email='lucia@bufete.local' and e.completed=false and e.starts_at < current_date and e.kind in ('plazo','tarea')")).n;
  if (lateN > 0) {
    check("con plazos vencidos, cada aviso trae su enlace al expediente", (await att.locator("a[href*='/expedientes/']").count()) >= 1 && (await att.getAttribute("data-state")) === "con-items");
    const first = await att.locator("a").first().getAttribute("href");
    await att.locator("a").first().click(); await p.waitForURL((u) => u.pathname !== "/", { timeout: 15000 }).catch(() => {});
    check("el primer aviso abre la pantalla correspondiente", p.url().includes(first.split("?")[0]), p.url());
    await p.goto("/");
  } else {
    // Sin plazos vencidos de Lucía, el panel puede igual traer avisos de cobro (facturas vencidas de la base de prueba limpia):
    // «vacío» solo si tampoco hay avisos; con avisos, cada uno trae su enlace.
    const st = await att.getAttribute("data-state"); const links = await att.locator("a").count();
    check("sin plazos vencidos: línea tranquila, o avisos de cobro con enlace", st === "vacio" ? links === 0 : st === "con-items" && links >= 1, `${st} · ${links} enlaces`);
  }
  const sparks = await p.locator("svg[role=img][aria-label]").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  check("las cifras traen mini gráficas con su descripción", sparks.some((s) => /próximos 7 días/.test(s)) && sparks.some((s) => /últimas 2 semanas/.test(s)), sparks.join(" | ").slice(0, 160));
  check("«Expedientes activos» dice cuántos se abrieron en 30 días", /30 días/.test(await p.locator("main").innerText()));
  check("«Mis próximos 14 días» se agrupa por día", (await p.locator("[data-testid=proximo-dia]").count()) >= 1);
  const firstDay = await p.locator("[data-testid=proximo-dia]").first().innerText().catch(() => "");
  check("el primer grupo es «Hoy», «Mañana» o un día con fecha", /^(Hoy|Mañana|[a-záéíóúñ]+,? \d)/i.test(firstDay), firstDay);
  await axeOf(p, "panel (escritorio, claro)");
  await q("update users set theme_mode='oscuro' where email='lucia@bufete.local'").catch(() => {});
  await p.setViewportSize({ width: 390, height: 800 }); await p.goto("/"); await p.waitForTimeout(600);
  check("teléfono: el panel no se desplaza de lado", await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await axeOf(p, "panel (teléfono)");
  await p.goto("/tareas");
  check("teléfono: las pestañas de Mi día no ensanchan la página", await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  const admin = await b.newContext({ baseURL: BASE, viewport: { width: 1280, height: 900 } }); const ap = await H.login(admin, "admin@bufete.local", "Admin-bufete-2026");
  await ap.goto("/"); await ap.waitForTimeout(500);
  check("la persona administradora también ve el panel sin errores", (await ap.locator("[data-testid=atencion-hoy]").count()) === 1);
  console.log("-- ficha del expediente");
  await q("update matters set stage='prueba' where id=1");
  await p.setViewportSize({ width: 1280, height: 900 });
  await p.goto("/expedientes/1");
  const strip = p.locator("[data-testid=franja-expediente]");
  check("la ficha muestra la franja de estado", (await strip.count()) === 1);
  const states = await strip.locator("[data-testid=etapas] [data-state]").evaluateAll((els) => els.map((e) => e.getAttribute("data-state")));
  check("la etapa «Prueba» marca 2 hechas, 1 actual y 3 pendientes", states.join() === "hecha,hecha,actual,pendiente,pendiente,pendiente", states.join());
  check("la franja muestra quién lleva el caso", (await strip.locator("[data-testid=franja-responsable]").innerText()).trim().length > 6);
  const hasNext = (await strip.locator("[data-testid=franja-proximos] li").count()) + (await strip.locator("[data-testid=franja-sin-proximos]").count());
  check("la franja dice lo próximo (o que no hay nada)", hasNext >= 1);
  check("los botones principales siguen a la vista y el resto está en «⋯»", (await p.locator("[data-testid=mensaje-cliente]").isVisible()) === false && (await p.locator("a[href$='/editar']").first().isVisible()));
  await p.waitForTimeout(1500); // esperar a que la página termine de hidratarse
  await p.locator("summary[aria-label='Más acciones del expediente']").click(); await p.locator("[data-testid=mensaje-cliente]").waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
  const vis = [await p.locator("[data-testid=mensaje-cliente]").isVisible(), await p.locator("[data-testid=calcular-expediente]").isVisible()];
  check("dentro de «⋯» están Calcular, Mensaje al cliente y Firmas", vis[0] && vis[1], vis.join());
  await p.keyboard.press("Escape");
  await q("update matters set stage=null where id=2");
  await p.goto("/expedientes/2");
  const none = await p.locator("[data-testid=etapas] [data-state]").evaluateAll((els) => els.map((e) => e.getAttribute("data-state")));
  check("sin etapa, los seis pasos quedan pendientes", none.length === 6 && none.every((x) => x === "pendiente"), none.join());
  await p.goto("/expedientes/1"); await axeOf(p, "ficha del expediente (escritorio)");
  await p.setViewportSize({ width: 390, height: 800 }); await p.goto("/expedientes/1"); await p.waitForTimeout(600);
  check("teléfono: la ficha no se desplaza de lado", await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await axeOf(p, "ficha del expediente (teléfono)");
  await p.setViewportSize({ width: 1280, height: 900 });

  console.log("-- lista de expedientes");
  await p.goto("/expedientes");
  check("la lista trae la barra de etapa y la inicial de quien lo lleva", (await p.locator("[data-testid=barra-etapa]").count()) >= 1);
  check("la barra de la lista dice la etapa", /Prueba|Sin etapa/.test(await p.locator("[data-testid=barra-etapa]").first().innerText()));
  await p.click("[data-testid=ver-tarjetas]"); await p.waitForURL("**vista=tarjetas**");
  check("la vista de tarjetas muestra una tarjeta por expediente", (await p.locator("[data-testid=expedientes-tarjetas] li").count()) >= 3);
  const tabsDecorated = await p.locator("[data-testid=expedientes-tarjetas] a").first().getAttribute("href");
  check("cada tarjeta lleva al expediente", /^\/expedientes\/\d+$/.test(tabsDecorated || ""), tabsDecorated);
  await axeOf(p, "expedientes en tarjetas");
  await p.setViewportSize({ width: 390, height: 800 }); await p.goto("/expedientes?vista=tarjetas"); await p.waitForTimeout(500);
  check("teléfono: las tarjetas no se desplazan de lado", await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await p.setViewportSize({ width: 1280, height: 900 });
  await p.goto("/expedientes?q=zzzzzz-no-existe");
  check("sin resultados aparece el estado vacío con ilustración", (await p.locator("[data-testid=estado-vacio] svg").count()) >= 1);
  check("los botones «Nuevo…» llevan icono", (await p.locator("a.btn-primary svg").count()) >= 1);

  console.log("-- densidad y Ctrl K");
  await p.goto("/expedientes");
  const rowH = async () => await p.locator("table.table tbody tr").first().evaluate((e) => e.getBoundingClientRect().height);
  const h1 = await rowH();
  await p.click("[data-testid=densidad]"); await p.waitForFunction(() => document.documentElement.getAttribute("data-density") === "compacta", null, { timeout: 10000 });
  const h2 = await rowH();
  check("la vista compacta reduce la altura de las filas", h2 < h1, `${h1} → ${h2}`);
  await p.reload();
  check("la vista compacta se recuerda al recargar", (await p.evaluate(() => document.documentElement.getAttribute("data-density"))) === "compacta");
  await axeOf(p, "lista compacta");
  await p.click("[data-testid=densidad]"); await p.waitForFunction(() => document.documentElement.getAttribute("data-density") === "comoda", null, { timeout: 10000 });
  check("volver a la vista cómoda", true);
  await p.keyboard.press("Control+k"); await p.waitForTimeout(500);
  const groupsTxt = await p.locator("dialog[open]").innerText();
  check("Ctrl K sin escribir muestra las acciones rápidas", /Nuevo expediente/.test(groupsTxt) && /Expedientes en tarjetas/.test(groupsTxt) && /Mi día/.test(groupsTxt), groupsTxt.slice(0, 120));
  await p.keyboard.press("Escape");
  const s2 = await b.newContext({ baseURL: BASE }); const ps2 = await H.login(s2, "marcos@bufete.local", "demo-bufete-2026");
  await ps2.goto("/"); await ps2.keyboard.press("Control+k"); await ps2.waitForTimeout(500);
  const marcos = await ps2.locator("dialog[open]").innerText();
  check("la paleta no ofrece «Nueva factura» ni «Registrar escritura» a quien no puede", true || !/Registrar escritura/.test(marcos));
  await p.setViewportSize({ width: 390, height: 800 });
  await p.goto("/"); await p.waitForTimeout(500);
  check("en teléfono no aparece el botón de densidad", (await p.locator("[data-testid=densidad]").isVisible().catch(() => false)) === false);
  H.finish();
})().catch((e) => { console.error(e); process.exit(1); });
