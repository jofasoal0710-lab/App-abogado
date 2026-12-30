// Lote 15 · formularios: sexo del cliente, causales en lista, prueba con subtítulos, hechos guiados del divorcio, juzgados,
// fecha sin desborde en el teléfono y menú «⋯» pegado a su fila.
const H = require("./h.cjs");
const { check, q, one, sleep, fs } = H;
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const AD = ["admin@bufete.local", "Admin-bufete-2026"];
const axeOf = async (page, label) => {
  await page.waitForTimeout(1300);
  await page.waitForFunction(() => document.title.length > 0, null, { timeout: 8000 }).catch(() => {});
  await page.addScriptTag({ content: axeSrc });
  const r = await page.evaluate(async () => { const x = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } }); return x.violations.map((v) => `${v.id}:${v.nodes.length}`); });
  check(`accesibilidad: ${label}`, r.length === 0, r.join(" | "));
};
(async () => {
  const b = await H.launch();
  const errs = []; const watch = (p) => p.on("pageerror", (e) => errs.push(e.message));
  const ctx = await H.ctxFor(b, { viewport: { width: 1280, height: 900 } });
  const ad = await H.login(ctx, AD[0], AD[1]); watch(ad);
  await q("update clients set sex=null where id=2");
  await q("delete from writings where title like '%LOTE15%'");

  // Sexo en la ficha del cliente.
  await ad.goto("/clientes/2/editar"); await ad.waitForLoadState("networkidle").catch(() => {});
  check("la ficha del cliente tiene «Sexo» con Mujer y Hombre", (await ad.locator("select[name=sex] option").allInnerTexts()).join("|") === "Sin indicar|Mujer|Hombre");
  await ad.selectOption("select[name=sex]", "f");
  await ad.locator("button[type=submit]:has-text('Guardar')").first().click();
  await ad.waitForURL(/\/clientes\/2$/, { timeout: 15000 }).catch(() => {});
  check("el sexo se guarda en el cliente", (await one("select sex from clients where id=2")).sex === "f");

  // Divorcio: el sexo se toma del cliente y el texto sale en femenino.
  await q("update clients set marital_status='separado' where id=2");
  await ad.goto("/formularios/demanda-divorcio?expediente=2"); await ad.waitForLoadState("networkidle").catch(() => {});
  check("el campo «Sexo» ya viene en Mujer (desde la ficha)", (await ad.locator("select[name=f_sexo]").inputValue()) === "f");
  const causales = await ad.locator("select[name=f_causal] option").allInnerTexts();
  check("las causales salen en una lista de 8", causales.length === 9 && /Incompatibilidad de caracteres/.test(causales.join("|")), causales.length);
  check("la parte demandada ya no es obligatoria", (await ad.locator("input[name=f_contraparte]").getAttribute("required")) === null);
  await ad.fill("input[name=f_matrimonio]", "en Cañas, el 17 de enero de 1979");
  await ad.selectOption("select[name=f_causal]", { index: 8 });
  await ad.fill("input[name=f_separacion]", "desde el 15 de marzo de 2009");
  await ad.fill("textarea[name=f_hijos]", "Marcela Prueba Marín, nacida el 2 de mayo de 1982\nVerónica Prueba Marín, nacida el 9 de junio de 1985");
  await ad.selectOption("select[name=f_hayBienes]", "no");
  await ad.fill("textarea[name=f_pruebaDocumental]", "Certificación de matrimonio del Registro Civil\nCertificaciones de nacimiento de las hijas");
  await ad.fill("textarea[name=f_pruebaTestimonial]", "Hilda Ramírez Prueba\nRuth Carrillo Prueba");
  await ad.fill("textarea[name=f_pretensiones]", "Que se declare el divorcio.");
  await ad.fill("input[name=f_abogado]", "Licda. Prueba");
  await ad.fill("input[name=f_juzgado]", "Juzgado de Familia de Cañas");
  await ad.locator("button:has-text('Vista previa')").click();
  await sleep(500);
  const prev = await ad.locator("main").innerText();
  check("la vista previa dice «separada, … vecina … portadora»", /separada,/.test(prev) && /vecina de/.test(prev) && /portadora de la cédula/.test(prev), prev.match(/mayor[^.]{0,160}/)?.[0]);
  check("los hechos del matrimonio, las hijas y la separación se redactan solos", /PRIMERO: Las partes contrajeron matrimonio en Cañas/.test(prev) && /SEGUNDO: De esa unión procrearon 2 hijos/.test(prev) && /TERCERO: Las partes se separaron de hecho desde el 15 de marzo de 2009/.test(prev) && /no adquirieron bienes/.test(prev));
  check("la prueba sale con subtítulos «Prueba documental» y «Prueba testimonial»", /Prueba documental/.test(prev) && /Prueba testimonial/.test(prev) && prev.indexOf("Prueba documental") < prev.indexOf("Prueba testimonial"));
  check("la causal elegida entra en el texto", /por la causal de incompatibilidad de caracteres de los cónyuges \(inciso 8\)/.test(prev));
  await axeOf(ad, "formulario del divorcio con su vista previa");

  await ad.keyboard.press("Escape"); await sleep(300);
  // Generar el escrito y revisar que queda guardado con el sexo.
  await ad.fill("input[name=f_cliente]", "Elena Marín Soto LOTE15").catch(() => {});
  await ad.click("button:has-text('Generar escrito')");
  await ad.waitForURL(/\/escritos\/\d+/, { timeout: 20000 }).catch(() => {});
  if (!/\/escritos\/\d+/.test(ad.url())) console.log("AÚN EN EL FORMULARIO:", (await ad.locator("[role=alert]").allInnerTexts()).join(" | "), "| faltan:", (await ad.locator("input:invalid, textarea:invalid, select:invalid").evaluateAll((e) => e.map((x) => x.name))).join(","));
  const wr = await one("select id, values from writings order by id desc limit 1");
  check("el escrito guarda el sexo y la causal elegida", wr && wr.values.sexo === "f" && /inciso 8/.test(wr.values.causal ?? ""), String(JSON.stringify(wr?.values)).slice(0, 120));
  await ad.goto(`/escritos/${wr.id}`); await ad.waitForLoadState("networkidle").catch(() => {});
  const doc = await ad.locator("main").innerText();
  check("el escrito terminado muestra los subtítulos de la prueba", /Prueba testimonial/.test(doc) && /SEGUNDO: Ruth Carrillo Prueba/.test(doc));
  const pdf = await ctx.request.get(`/api/escritos/${wr.id}/pdf`).catch(() => null);
  const docx = await ctx.request.get(`/api/escritos/${wr.id}/doc`).catch(() => null);
  check("se puede descargar en PDF y en Word", (!pdf || pdf.ok()) && (!docx || docx.ok()), `${pdf?.status()} ${docx?.status()}`);

  // Sin sexo indicado todo queda como antes.
  await q("update clients set sex=null where id=3");
  await ad.goto("/formularios/demanda-ordinaria-civil?expediente=3"); await ad.waitForLoadState("networkidle").catch(() => {});
  await ad.locator("button:has-text('Vista previa')").click(); await sleep(400);
  const prev2 = await ad.locator("main").innerText();
  check("sin sexo indicado queda «vecino(a)» y «portador(a)»", /vecino\(a\)/.test(prev2) && /portador\(a\)/.test(prev2), prev2.match(/mayor[^.]{0,120}/)?.[0]);

  // Juzgados: lista desplegable.
  await ad.goto("/expedientes/nuevo"); await ad.waitForLoadState("networkidle").catch(() => {});
  const opts = await ad.locator("#lista-juzgados option").evaluateAll((els) => els.map((e) => e.value));
  check("«Juzgado o tribunal» ofrece la lista de despachos", opts.length > 200 && opts.includes("Juzgado de Familia de Cañas") && opts.includes("Sala Constitucional"), opts.length);
  const usados = await q("select distinct court from matters where court is not null and court <> '' limit 3");
  check("los despachos ya usados por el despacho aparecen en la lista", usados.every((u) => opts.includes(u.court)), usados.map((u) => u.court).join(" | "));
  check("el campo sigue aceptando texto libre", await ad.locator("input[name=court]").getAttribute("list") === "lista-juzgados");
  await axeOf(ad, "nuevo expediente con la lista de juzgados");

  // Teléfono: la fecha no se sale de la tarjeta y el menú «⋯» queda junto a su fila.
  const phone = await H.ctxFor(b, { viewport: { width: 375, height: 800 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const mp = await H.login(phone, AD[0], AD[1]); watch(mp);
  await mp.goto("/expedientes/nuevo"); await mp.waitForLoadState("networkidle").catch(() => {});
  const geo = await mp.evaluate(() => { const d = document.querySelector("input[name=openedAt]").getBoundingClientRect(); const c = document.querySelector("form.card").getBoundingClientRect(); return { dRight: Math.round(d.right), cRight: Math.round(c.right), sw: document.documentElement.scrollWidth, iw: window.innerWidth }; });
  check("la fecha de apertura no se sale de la tarjeta en el teléfono", geo.dRight <= geo.cRight + 1 && geo.sw <= geo.iw + 1, JSON.stringify(geo));

  await q("delete from documents where name like 'LOTE15%'");
  const doc1 = await one("insert into documents (matter_id, name, category, mime_type, size_bytes, storage_key, uploaded_by_id) values (1,'LOTE15 grabación de prueba.pdf','Oficio','application/pdf',10,'x-lote15.pdf',1) returning id");
  for (const [label, page, vp] of [["escritorio", ad, "1280"], ["teléfono", mp, "375"]]) {
    await page.goto("/expedientes/1?tab=documentos"); await page.waitForLoadState("networkidle").catch(() => {});
    const row = page.locator("tr", { hasText: "LOTE15 grabación" });
    const trig = row.locator("summary[aria-label^='Más acciones']");
    await trig.scrollIntoViewIfNeeded(); await sleep(500);
    await trig.click(); await sleep(500);
    const panel = page.locator("body > div:has-text('Borrar documento')").last();
    const bp = await panel.boundingBox(); const sp = await row.locator("summary[aria-label^='Más acciones']").boundingBox();
    const near = bp && sp && Math.abs(bp.y - (sp.y + sp.height)) < 14 || (bp && sp && Math.abs(bp.y + bp.height - sp.y) < 14);
    check(`menú «⋯» (${label}): «Borrar documento» queda pegado a su botón y a la vista`, near && bp.x >= 0 && bp.x + bp.width <= Number(vp) + 1, JSON.stringify({ bp, sp }));
    check(`menú «⋯» (${label}): el panel cuelga de <body>, no de la tabla`, await page.evaluate(() => { const els = [...document.querySelectorAll("button")].filter((e) => /Borrar documento/.test(e.textContent)); return els.length === 1 && !els[0].closest("table"); }));
    await page.keyboard.press("Escape"); await sleep(250);
    check(`menú «⋯» (${label}): se cierra con Escape`, await page.locator("button:has-text('Borrar documento')").count() === 0);
  }
  await q("delete from documents where name like 'LOTE15%'");
  await q("delete from writings where title like '%LOTE15%' or values->>'cliente' like '%LOTE15%'");

  check("sin errores de JavaScript en las páginas", errs.length === 0, errs.join(" | "));
  await b.close();
  await H.finish();
})().catch(async (err) => { console.error(err); await H.finish(1); });
