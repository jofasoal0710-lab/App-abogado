// Lote 14: accesos a lo confidencial (administrador), votos citados en la pestaña Normativa, repaso antes de redactar la contestación.
const H = require("./h.cjs");
const { check, q, one, sleep, waitFor } = H;
const AD = ["admin@bufete.local", "Admin-bufete-2026"], MA = ["marcos@bufete.local", "demo-bufete-2026"];
const DEMANDA = `JUZGADO DE TRABAJO DEL SEGUNDO CIRCUITO JUDICIAL DE SAN JOSÉ
Proceso ordinario laboral. Actora: Ana Prueba Solís. Demandada: INDUSTRIAS GAMMA S.A.
HECHOS
PRIMERO: La actora laboró del 1 de marzo de 2019 al 15 de febrero de 2026 con un salario mensual de ₡650.000.
SEGUNDO: Fue despedida sin responsabilidad patronal y sin que mediara causa alguna.
PRETENSIONES
1. Que se condene a la demandada al pago de preaviso, cesantía, vacaciones y aguinaldo.
FUNDAMENTO
Código de Trabajo, artículos 28, 29 y 153.
ESTIMACIÓN: ₡12.000.000.
San José, 5 de mayo de 2026.`;
(async () => {
  const b = await H.launch();
  const errs = []; const watch = (p) => p.on("pageerror", (e) => errs.push(e.message));
  const adC = await H.ctxFor(b, { viewport: { width: 1280, height: 900 } });
  const ad = await H.login(adC, AD[0], AD[1]); watch(ad);

  // Accesos a lo confidencial: abrir un expediente confidencial deja rastro y el administrador lo ve.
  // El EXP-2026-0003 lo lleva la administración en esta suite (un expediente confidencial ajeno no lo abre ni la administración).
  await q("update matters set responsible_id=(select id from users where email='admin@bufete.local') where id=3");
  const before = await one("select visibility v from matters where id=3");
  await q("update matters set visibility='confidencial' where id=3");
  await q("delete from read_audit where matter_id=3");
  await ad.goto("/expedientes/3"); await ad.waitForLoadState("networkidle").catch(() => {});
  await waitFor(async () => (await q("select 1 from read_audit where matter_id=3")).length > 0, 8000);
  check("abrir un expediente confidencial deja un registro de lectura", (await q("select 1 from read_audit where matter_id=3")).length > 0);
  await ad.goto("/seguridad"); 
  check("«Seguridad» enlaza a «Accesos a lo confidencial»", await ad.locator("[data-testid=ver-accesos]").count() === 1);
  await ad.goto("/seguridad/accesos"); await ad.waitForLoadState("networkidle").catch(() => {});
  let body = await ad.locator("body").innerText();
  check("la pantalla de accesos muestra el expediente y quién lo abrió", /EXP-2026-0003/.test(body) && /Administrador|Admin/i.test(body), body.slice(0, 120));
  check("muestra el resumen «Por persona»", /Por persona/.test(body));
  await ad.goto("/seguridad/accesos?dias=7");
  check("filtra por 7 días", /Abrió/.test(await ad.locator("body").innerText()));
  await ad.goto("/seguridad/accesos?persona=999999");
  check("una persona sin accesos muestra el mensaje vacío", /Nadie abrió nada confidencial/.test(await ad.locator("body").innerText()));
  await q("update matters set visibility=$1 where id=3", [before.v]); await q("delete from read_audit where matter_id=3");

  // Quien no administra no entra.
  const maC = await H.ctxFor(b, { viewport: { width: 1280, height: 900 } });
  const ma = await H.login(maC, MA[0], MA[1]);
  await ma.goto("/seguridad/accesos"); await ma.waitForLoadState("networkidle").catch(() => {});
  check("un usuario sin permiso no ve los accesos", !/Accesos a lo confidencial/.test(await ma.locator("h1").allInnerTexts().then((t) => t.join(" "))), ma.url());
  await maC.close();

  // Votos citados: salen de las notas del expediente.
  await q("delete from matter_notes where matter_id=1 and body like 'LOTE14%'");
  await q("insert into matter_notes (matter_id, body) values (1,'LOTE14 Ver el voto 1234-2020 de la Sala Segunda sobre el preaviso.')");
  await q("insert into matter_notes (matter_id, body) values (1,'LOTE14 También la sentencia 55-2090 y el voto de la Sala Primera, sin número.')");
  await ad.goto("/expedientes/1?tab=normativa"); await ad.waitForLoadState("networkidle").catch(() => {});
  const votos = ad.locator("[data-testid=votos-citados]");
  check("la pestaña Normativa lista los votos citados", await votos.count() === 1);
  const vt = await votos.innerText();
  check("lee 1234-2020 con su sala", /1234-2020/.test(vt) && /Sala Segunda/.test(vt), vt.slice(0, 160));
  check("avisa del año imposible", /2090/.test(vt) && /plausible/.test(vt));
  check("avisa del voto sin número", /sin su número/.test(vt));
  check("ofrece buscarlo en Nexus PJ", /Buscar en Nexus PJ/.test(vt));
  await q("delete from matter_notes where matter_id=1 and body like 'LOTE14%'");
  await ad.goto("/expedientes/1?tab=normativa"); await ad.waitForLoadState("networkidle").catch(() => {});
  check("sin votos citados, la sección no aparece", await ad.locator("[data-testid=votos-citados]").count() === 0);

  // Repaso antes de redactar.
  await q("delete from demand_analyses where matter_id=3").catch(() => {});
  await ad.goto("/expedientes/3/contestar"); await ad.waitForLoadState("networkidle").catch(() => {});
  const det = ad.locator("details summary").first(); if (await det.count()) await det.click().catch(() => {});
  await ad.fill("textarea[name=text]", DEMANDA);
  await ad.locator("button:has-text('Analizar')").first().click();
  await ad.waitForURL(/\/contestar\/\d+/, { timeout: 30000 }).catch(() => {});
  await ad.waitForLoadState("networkidle").catch(() => {});
  const rep = ad.locator("[data-testid=repaso]");
  check("el banco de contestación muestra «Repaso antes de redactar»", await rep.count() === 1, ad.url());
  let rt = await rep.innerText();
  check("avisa de los hechos sin responder", /Sin responder los hechos 1 y 2/.test(rt), rt.slice(0, 200));
  check("avisa de lo que conviene revisar", /prueba propia|fundamento|notificaron|estima su cuantía/.test(rt));
  // Responder los dos hechos con razón actualiza el repaso.
  for (const n of [1, 2]) await ad.locator(`input[name=fact-${n}][value=admito]`).evaluate((el) => el.click());
  await sleep(600);
  rt = await rep.innerText();
  check("al responder los hechos, desaparece «Sin responder»", !/Sin responder/.test(rt), rt.slice(0, 200));

  // Explorador: números separados por espacios y sin repetir lo ya citado.
  await q("delete from matter_citations where matter_id=3"); await q("delete from citation_tray_items");
  const citar = async (query, esperar) => {
    await ad.goto("/expedientes/3?tab=normativa"); await ad.waitForLoadState("networkidle").catch(() => {});
    await ad.getByRole("button", { name: /Buscar y agregar normas/ }).first().click(); await sleep(900);
    // El explorador recuerda dónde se quedó (la lista de normas o una ley): según el caso el buscador tiene uno u otro texto de ayuda.
    await ad.locator("input[placeholder*='pensión'], input[placeholder*='Palabras, artículo']").first().fill(query); await ad.keyboard.press("Enter"); await sleep(1500);
    const t = await ad.locator("body").innerText();
    const adds = ad.locator("button:has-text('+ Agregar')");
    while (await adds.count()) { await adds.first().click(); await sleep(400); }
    await ad.getByRole("button", { name: /Ver bandeja y terminar/ }).click(); await sleep(800);
    await ad.getByRole("button", { name: /Citar en el expediente/ }).click(); await sleep(1500);
    return t;
  };
  const t1 = await citar("28 29 código de trabajo");
  check("«28 29 código de trabajo» encuentra los artículos 28 y 29 del Código de Trabajo", /Artículo 28/.test(t1) && /Artículo 29/.test(t1) && /Código de Trabajo/.test(t1), t1.slice(0, 80));
  const c1 = await q("select articles from matter_citations where matter_id=3 order by id");
  check("la primera cita guarda «28 y 29»", c1.length === 1 && /28/.test(c1[0].articles) && /29/.test(c1[0].articles), JSON.stringify(c1));
  await citar("28 y 29 código de trabajo");
  const c2 = await q("select articles from matter_citations where matter_id=3 order by id");
  check("citar de nuevo lo mismo no repite nada", c2.length === 1, JSON.stringify(c2));
  await citar("30 código de trabajo");
  const c3 = await q("select articles from matter_citations where matter_id=3 order by id");
  check("un artículo nuevo sí se agrega", c3.length === 2 && /30/.test(c3[1].articles), JSON.stringify(c3));
  await q("delete from matter_citations where matter_id=3");

  await q("update matters set responsible_id=(select id from users where email='lucia@bufete.local') where id=3");
  check("sin errores de JavaScript en la página", errs.length === 0, errs.join(" | "));
  await b.close();
  await H.finish();
})().catch(async (err) => { console.error(err); await H.finish(1); });
