// Lote 17 · demanda laboral inventada con una sociedad como parte: PDF, Word y .doc; cédulas sin mezclar, cliente/expediente/documento,
// título según la parte elegida, contestación de una sociedad (apoderado en blanco) y el caso inverso (nuestro cliente es el actor).
const H = require("./h.cjs");
const path = require("path");
const { check, q, one } = H;
const FIX = path.join(__dirname, "..", "fixtures", "demandas");
const CASE = "26-000456-0166-LA", ACTOR_ID = "206540321", EMPRESA_ID = "3101845612";
const idle = (p) => p.waitForLoadState("networkidle").catch(() => {});
async function clean() {
  await q("delete from demand_intakes");
  const ms = await q("select id from matters where court_case_number=$1", [CASE]);
  for (const m of ms) { await q("delete from portal_messages where matter_id=$1", [m.id]); await q("delete from matters where id=$1", [m.id]); }
  await q("delete from clients where tax_id in ($1,$2)", [ACTOR_ID, EMPRESA_ID]);
}
async function upload(page, file) {
  await page.goto("/expedientes/analizar-demanda"); await idle(page);
  await page.setInputFiles("[data-testid=demanda-archivo]", file);
  await Promise.all([page.waitForURL(/analizar-demanda\/\d+$/, { timeout: 30000 }), page.getByRole("button", { name: "Leer la demanda" }).click()]);
  await idle(page);
}
(async () => {
  const b = await H.launch(); const errs = [];
  const ctx = await H.ctxFor(b, { viewport: { width: 1280, height: 900 } });
  const lu = await H.login(ctx, "lucia@bufete.local", "demo-bufete-2026"); lu.on("pageerror", (e) => errs.push(e.message));
  await clean();

  for (const ext of ["pdf", "docx", "doc"]) {
    await upload(lu, path.join(FIX, `demanda-laboral-sociedad.${ext}`));
    const v = (n) => lu.locator(`input[name=${n}]`).inputValue();
    check(`.${ext}: lee al actor y a la sociedad con su propia cédula`, (await v("name_0")) === "DIEGO ALONSO VARGAS CHAVES" && (await v("id_0")) === "2-0654-0321" && /AGROPECUARIA LA CEIBA/.test(await v("name_1")) && (await v("id_1")) === "3-101-845612", `${await v("id_0")} / ${await v("id_1")}`);
    check(`.${ext}: lee juzgado y número judicial`, /JUZGADO DE TRABAJO DEL SEGUNDO CIRCUITO/.test(await v("court")) && (await v("courtCaseNumber")) === CASE);
    check(`.${ext}: propone a la demandada como nuestro cliente`, (await lu.locator("input[name=ours]:checked").getAttribute("value")) === "1");
  }

  /* Cliente = la sociedad (parte demandada) */
  await clean(); await upload(lu, path.join(FIX, "demanda-laboral-sociedad.pdf"));
  await lu.getByRole("button", { name: "Confirmar y continuar" }).click();
  await lu.waitForURL(/\/expedientes\/\d+\/contestar\/\d+/, { timeout: 30000 }); await idle(lu);
  const emp = await one("select id, type, id_type from clients where tax_id=$1", [EMPRESA_ID]);
  check("crea a la sociedad como cliente (empresa, cédula jurídica) y no al actor", !!emp && emp.type === "empresa" && emp.id_type === "cedula_juridica" && Number((await one("select count(*)::int c from clients where tax_id=$1", [ACTOR_ID])).c) === 0);
  const m = await one("select id, client_id, area, title from matters where court_case_number=$1", [CASE]);
  check("crea el expediente laboral del cliente y adjunta la demanda", !!m && m.client_id === emp.id && m.area === "laboral" && Number((await one("select count(*)::int c from documents where matter_id=$1", [m.id])).c) === 1);
  check("el título lo pone como demandado", /\(demandado\/a\)/.test(m.title), m.title);
  const an = await one("select id from demand_analyses where matter_id=$1", [m.id]);
  await lu.locator("[data-testid=contrademanda-activar]").check();
  await lu.fill("[data-testid=contra-hechos]", "El actor devolvió dañada una herramienta");
  await lu.fill("[data-testid=contra-pretensiones]", "Que se condene al actor a pagar la reparación");
  await lu.waitForTimeout(1500);
  await lu.getByRole("button", { name: /Redactar la contestación/ }).first().click();
  await lu.waitForURL(/\/escritos\/\d+/, { timeout: 30000 }); await idle(lu);
  const body = await lu.locator("main").innerText();
  check("la contestación de la sociedad no dice «mayor» de la empresa y deja al apoderado en blanco", /apoderado\(a\) ________ de AGROPECUARIA LA CEIBA DEL NORTE SOCIEDAD ANÓNIMA, cédula jurídica número 3-101-845612/.test(body) && !/SOCIEDAD ANÓNIMA, mayor/.test(body));
  check("usa «en su contra» en lugar de «en mi contra»", /en su contra sigue DIEGO ALONSO VARGAS CHAVES/.test(body) && !/en mi condición de parte demandada/.test(body));
  check("incluye la contrademanda", /CONTRADEMANDA \(RECONVENCIÓN\)/.test(body));

  /* Cliente = el actor: el título ya no dice «demandado/a» y no se abre la contestación */
  await clean(); await upload(lu, path.join(FIX, "demanda-laboral-sociedad.docx"));
  await lu.locator("input[name=ours][value='0']").check();
  await lu.getByRole("button", { name: "Confirmar y continuar" }).click();
  await lu.waitForURL((u) => !/analizar-demanda/.test(u.pathname), { timeout: 30000 }); await idle(lu);
  const m2 = await one("select id, client_id, title from matters where court_case_number=$1", [CASE]);
  const act = await one("select id from clients where tax_id=$1", [ACTOR_ID]);
  check("crea al actor como cliente y no a la sociedad", !!act && Number((await one("select count(*)::int c from clients where tax_id=$1", [EMPRESA_ID])).c) === 0 && m2.client_id === act.id);
  check("el título nombra al actor contra la sociedad", /^Ordinario laboral: DIEGO ALONSO VARGAS CHAVES contra AGROPECUARIA/.test(m2.title), m2.title);
  check("no abre la mesa de contestación y adjunta el Word", !/contestar/.test(lu.url()) && Number((await one("select count(*)::int c from documents where matter_id=$1", [m2.id])).c) === 1, lu.url());

  await clean();
  check("sin errores de JavaScript en la página", errs.length === 0, errs.join(" | "));
  await b.close(); await H.finish();
})().catch(async (e) => { console.error("ERROR", e); await H.finish(1); });
