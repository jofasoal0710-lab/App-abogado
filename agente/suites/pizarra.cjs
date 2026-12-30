// Propuestas cerradas de la pizarra: segundo paso caducado (P-1), testimonios a la vez (C-1), cambio de cliente con facturas (C-2),
// fecha de cierre al archivar (C-3), formulario de eventos (V-10), identificadores sin partir (V-11), «Mi semana» vacía (V-12).
const H = require("./h.cjs");
const { check, q, one, sleep, waitFor } = H;
const AD = ["admin@bufete.local", "Admin-bufete-2026"], LU = ["lucia@bufete.local", "demo-bufete-2026"], MA = ["marcos@bufete.local", "demo-bufete-2026"];
(async () => {
  const b = await H.launch();
  const mk = async (u, opts = {}) => { const c = await H.ctxFor(b, opts); return { c, p: await H.login(c, u[0], u[1]) }; };

  // P-1: sin la cookie del segundo paso (caducó), el inicio de sesión lo explica.
  const anon = await H.ctxFor(b);
  const a = await anon.newPage();
  await a.goto("/login/verificacion");
  check("P-1: el segundo paso caducado vuelve al inicio de sesión", /\/login\?aviso=caducado/.test(a.url()), a.url());
  check("P-1: explica por qué volvió", /caducó/.test(await a.locator("body").innerText()));
  await anon.close();

  // C-1: dos testimonios a la vez reciben números distintos.
  const { p: ad } = await mk(AD);
  const admin = await one("select id from users where email='admin@bufete.local'");
  await q("insert into notary_profiles (user_id, full_name) values ($1,'Notario de Prueba') on conflict do nothing", [admin.id]);
  const num = (await one("select coalesce(max(number),0)+1 n from deeds where notary_id=$1", [admin.id])).n;
  const deed = await one("insert into deeds (notary_id, number, granted_on, act) values ($1,$2,current_date,'PIZ compraventa') returning id", [admin.id, num]);
  const { p: ad2 } = await mk(AD);
  for (const p of [ad, ad2]) { await p.goto(`/notaria/escrituras/${deed.id}`); await p.fill("input[name=issuedTo]", "PIZ " + Math.random()); }
  await Promise.all([ad, ad2].map((p) => p.locator("form:has(input[name=issuedTo]) button[type=submit]").click()));
  await waitFor(async () => (await q("select 1 from testimonies where deed_id=$1", [deed.id])).length === 2, 10000);
  const ord = (await q("select ordinal from testimonies where deed_id=$1 order by ordinal", [deed.id])).map((r) => r.ordinal);
  check("C-1: dos testimonios a la vez son el primero y el segundo", JSON.stringify(ord) === "[1,2]", JSON.stringify(ord));
  await q("delete from testimonies where deed_id=$1", [deed.id]); await q("delete from deeds where id=$1", [deed.id]);

  // C-2: un expediente con facturas emitidas no cambia de cliente.
  const m1 = await one("select m.id, m.client_id from matters m where (select count(*) from invoices i where i.matter_id=m.id and i.status in ('emitida','pagada'))>0 order by m.id limit 1");
  await ad.goto(`/expedientes/${m1.id}/editar`);
  const otro = await one("select id from clients where id<>$1 order by id limit 1", [m1.client_id]);
  await ad.selectOption("select[name=clientId]", String(otro.id));
  await ad.click("button:has-text('Guardar')");
  await sleep(1500);
  check("C-2: avisa que tiene facturas emitidas", /facturas? emitidas?/.test(await ad.locator("body").innerText()));
  check("C-2: el cliente no cambió", (await one("select client_id from matters where id=$1", [m1.id])).client_id === m1.client_id);

  // C-3: archivar un expediente cerrado conserva la fecha de cierre.
  const m2 = await one("insert into matters (number, title, client_id, area, status, opened_at, closed_at, responsible_id) values ('PIZ-2026-0001','PIZ expediente cerrado',1,'otros','cerrado',current_date,'2026-01-15',$1) returning id", [admin.id]);
  await ad.goto(`/expedientes/${m2.id}`);
  await ad.waitForLoadState("networkidle").catch(() => {});
  await ad.locator("summary[aria-label^='Estado:']").click();
  await ad.locator("button[name=status][value=archivado]").click();
  await waitFor(async () => (await one("select status from matters where id=$1", [m2.id])).status === "archivado", 8000);
  const closed = await one("select status, to_char(closed_at,'YYYY-MM-DD') d from matters where id=$1", [m2.id]);
  check("C-3: archivó el expediente", closed.status === "archivado", closed.status);
  check("C-3: conserva la fecha de cierre original", closed.d === "2026-01-15", closed.d);
  await q("delete from matters where id=$1", [m2.id]);

  // V-10: datos de la audiencia solo con ese tipo; «Repetir» plegado.
  await ad.goto("/agenda/nuevo");
  check("V-10: sin tipo Audiencia no se ven los datos de la audiencia", !(await ad.locator("[data-hearing-fields]").isVisible()));
  await ad.selectOption("select[name=kind]", "audiencia");
  check("V-10: con tipo Audiencia aparecen", await ad.locator("[data-hearing-fields]").isVisible());
  await ad.selectOption("select[name=kind]", "plazo");
  check("V-10: «Repetir» viene plegado", !(await ad.locator("[data-testid=repetir] select[name=repeat]").isVisible()));
  await ad.click("[data-testid=repetir] summary");
  check("V-10: al abrirlo se ve", await ad.locator("[data-testid=repetir] select[name=repeat]").isVisible());
  // editar una audiencia no pierde sus datos aunque estén ocultos al cambiar de tipo
  const ev = await one("insert into events (kind,title,starts_at,matter_id,assigned_id,created_by_id,hearing_type) values ('audiencia','PIZ audiencia', now()+interval '3 days',1,$1,$1,'Audiencia preliminar') returning id", [admin.id]);
  await ad.goto(`/agenda/${ev.id}/editar`);
  check("V-10: al editar una audiencia los datos se ven", await ad.locator("[data-hearing-fields]").isVisible());
  await ad.click("button:has-text('Guardar')"); await sleep(1500);
  check("V-10: guardar conserva el tipo de audiencia", (await one("select hearing_type from events where id=$1", [ev.id])).hearing_type === "Audiencia preliminar");
  await q("delete from events where id=$1", [ev.id]);

  // V-11: el número del expediente no se parte por el guion en el teléfono.
  const { c: tc, p: tel } = await mk(LU, { viewport: { width: 360, height: 800 } });
  for (const url of ["/expedientes", "/facturas", "/semana", "/hoy"]) {
    await tel.goto(url);
    const partidos = await tel.evaluate(() => [...document.querySelectorAll("main .whitespace-nowrap")].filter((e) => /^[A-Z]{2,4}-\d{4}-\d+/.test(e.textContent.trim())).filter((e) => new Set([...e.getClientRects()].map((r) => Math.round(r.top))).size > 1).map((e) => e.textContent.trim()));
    check(`V-11: ${url}: los identificadores quedan en una línea`, partidos.length === 0, partidos.join(" | "));
  }
  await tc.close();

  // V-12: «Mi semana» vacía no repite «Nada para hoy».
  let vacias = 0;
  for (const u of [AD, LU, MA]) {
    const { c, p } = await mk(u);
    await p.goto("/semana");
    if (await p.locator("[data-testid=semana-vacia]").count()) {
      vacias++;
      check(`V-12: ${u[0]}: vacía sin la tarjeta repetida`, (await p.locator("[data-testid=semana-dia]").count()) === 0);
    }
    await c.close();
  }
  if (!vacias) console.log("(V-12: ninguna de las tres cuentas tiene la semana vacía en esta base)");

  await b.close();
  await H.finish();
})().catch(async (err) => { console.error(err); await H.finish(1); });
