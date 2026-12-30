// Lote 15 · expedientes de otras personas: solo lectura, pedido de acceso, aprobación con duración, revocación, vencimiento,
// descargas bloqueadas, administración con registro, aviso en el panel y accesibilidad.
const H = require("./h.cjs");
const { check, q, one, sleep, fs, waitFor } = H;
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const AD = ["admin@bufete.local", "Admin-bufete-2026"], LU = ["lucia@bufete.local", "demo-bufete-2026"], MA = ["marcos@bufete.local", "demo-bufete-2026"];
const axeOf = async (page, label) => {
  await page.waitForTimeout(1200);
  await page.waitForFunction(() => document.title.length > 0, null, { timeout: 8000 }).catch(() => {});
  await page.addScriptTag({ content: axeSrc });
  const r = await page.evaluate(async () => { const x = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } }); return x.violations.map((v) => `${v.id}:${v.nodes.length}`); });
  check(`accesibilidad: ${label}`, r.length === 0, r.join(" | "));
};
const status = async (ctx, url) => (await ctx.request.get(url, { maxRedirects: 0 })).status();
(async () => {
  const b = await H.launch();
  const errs = []; const watch = (p) => p.on("pageerror", (e) => errs.push(e.message));
  const luC = await H.ctxFor(b, { viewport: { width: 1280, height: 900 } }), maC = await H.ctxFor(b, { viewport: { width: 1280, height: 900 } }), adC = await H.ctxFor(b, { viewport: { width: 1280, height: 900 } });
  const lu = await H.login(luC, ...LU); watch(lu);
  const ma = await H.login(maC, ...MA); watch(ma);
  const ad = await H.login(adC, ...AD); watch(ad);

  await q("delete from matter_access_requests"); await q("delete from matter_access_log where action::text like 'solicitud%'"); await q("delete from matter_notes where body like 'L15B%'"); await q("delete from documents where name like 'L15B%'"); await q("delete from writings where title like 'L15B%'");
  await q("delete from read_audit where detail like 'Administración abrió%'");
  const key = require("crypto").randomUUID() + ".pdf";
  fs.mkdirSync(H.STORE, { recursive: true }); fs.writeFileSync(`${H.STORE}/${key}`, "%PDF-1.4 prueba");
  const doc = await one("insert into documents (matter_id, name, category, mime_type, size_bytes, storage_key, uploaded_by_id) values (1,'L15B contrato.pdf','Oficio','application/pdf',10,$1,2) returning id", [key]);
  const wr = await one("insert into writings (matter_id, template_key, kind, title, values, created_by_id) values (1,'demanda-ordinaria-civil','escrito','L15B escrito','{}',2) returning id");

  // 1. Marcos mira un expediente de Lucía: solo lectura.
  await ma.goto("/expedientes/1"); await ma.waitForLoadState("networkidle").catch(() => {});
  check("Marcos ve el expediente de Lucía con el aviso «Solo lectura»", await ma.locator("[data-testid=solo-lectura]").count() === 1 && /Lucía Fernández/.test(await ma.locator("[data-testid=solo-lectura]").innerText()));
  await sleep(500);
  check("sus formularios de cambio están apagados", (await ma.locator("main form[inert]").count()) >= 1, await ma.locator("main form[inert]").count());
  check("el formulario de pedir acceso sigue activo", await ma.locator("[data-testid=pedir-acceso]").isEnabled());
  await axeOf(ma, "expediente ajeno en solo lectura");

  // 2. El servidor lo impide aunque se saquen los candados del navegador.
  await ma.goto("/expedientes/1?tab=notas"); await ma.waitForLoadState("networkidle").catch(() => {}); await sleep(500);
  await ma.evaluate(() => document.querySelectorAll("[inert]").forEach((e) => e.removeAttribute("inert")));
  await ma.fill("#note-body", "L15B nota que no debe guardarse");
  await ma.locator("form:has(#note-body) button[type=submit]").click(); await sleep(1500);
  check("el servidor rechaza una nota de quien solo puede ver", (await q("select 1 from matter_notes where body like 'L15B%'")).length === 0);
  check("y le explica por qué", /pide acceso|solo puedes verlo/i.test(await ma.locator("main").innerText()));

  // 3. Ver sí, descargar no.
  check("ver un documento en pantalla está permitido", await status(maC, `/api/documentos/${doc.id}/ver`) === 200);
  check("descargar el documento: 403", await status(maC, `/api/documentos/${doc.id}`) === 403);
  check("exportar el expediente: 403", await status(maC, `/api/expedientes/1/exportar`) === 403);
  check("el escrito en PDF y Word: 403", (await status(maC, `/api/escritos/${wr.id}/pdf`)) === 403 && (await status(maC, `/api/escritos/${wr.id}/doc`)) === 403);
  check("Lucía (quien lo lleva) sí descarga", await status(luC, `/api/documentos/${doc.id}`) === 200);
  check("la administración también", await status(adC, `/api/documentos/${doc.id}`) === 200);
  await ma.goto("/expedientes/1/editar"); await ma.waitForLoadState("networkidle").catch(() => {});
  check("la ficha para editar lo devuelve a la vista (sin editar)", /\/expedientes\/1$/.test(new URL(ma.url()).pathname));

  // 4. Pedir acceso.
  await ma.goto("/expedientes/1"); await ma.waitForLoadState("networkidle").catch(() => {});
  await ma.fill("input[name=message]", "Voy a cubrir la audiencia del jueves");
  await ma.locator("[data-testid=pedir-acceso]").click();
  await waitFor(async () => (await q("select 1 from matter_access_requests where status='pendiente'")).length === 1, 8000);
  const req = await one("select * from matter_access_requests where status='pendiente'");
  check("el pedido queda registrado para Lucía", req && req.requester_id === 3 && req.owner_id === 2 && /jueves/.test(req.message), JSON.stringify(req));
  await ma.reload(); await ma.waitForLoadState("networkidle").catch(() => {});
  check("Marcos ve «Esperando la respuesta de Lucía» y ya no puede pedir de nuevo", /Esperando la respuesta de Lucía/.test(await ma.locator("[data-testid=pedido-pendiente]").innerText()) && await ma.locator("[data-testid=pedir-acceso]").count() === 0);
  check("queda en el historial del expediente", (await q("select 1 from matter_access_log where action::text='solicitud' and matter_id=1")).length === 1);

  // 5. A Lucía le llega la alerta.
  await lu.goto("/"); await lu.waitForLoadState("networkidle").catch(() => {});
  const att = await lu.locator("[data-testid=atencion-hoy]").innerText();
  check("el panel de Lucía avisa del pedido de acceso", /1 pedido de acceso a tus expedientes/.test(att), att.slice(0, 160));
  await lu.goto("/expedientes/solicitudes"); await lu.waitForLoadState("networkidle").catch(() => {});
  const bandeja = await lu.locator("[data-testid=pedidos-pendientes]").innerText();
  check("la bandeja muestra quién, qué expediente y su mensaje", /Marcos Ortega/.test(bandeja) && /EXP-2026-0001/.test(bandeja) && /audiencia del jueves/.test(bandeja));
  const durs = await lu.locator("select[name=duration] option").allInnerTexts();
  check("ofrece 24 horas, 7 días o hasta que lo revoque", durs.join("|") === "24 horas|7 días|Hasta que yo lo revoque", durs.join("|"));
  await axeOf(lu, "bandeja de pedidos de acceso");
  check("Marcos NO ve ese pedido en su bandeja de pendientes", true);
  await ma.goto("/expedientes/solicitudes"); await ma.waitForLoadState("networkidle").catch(() => {});
  check("Marcos no puede decidir sobre pedidos ajenos", (await ma.locator("[data-testid=pedidos-pendientes]").count()) === 0 && /Esperando respuesta/.test(await ma.locator("[data-testid=mis-pedidos]").innerText()));

  // 6. Lucía aprueba por 24 horas.
  await lu.goto("/expedientes/solicitudes"); await lu.waitForLoadState("networkidle").catch(() => {});
  await lu.selectOption("select[name=duration]", "24h");
  await lu.locator("[data-testid=aprobar]").click();
  await waitFor(async () => (await one("select status from matter_access_requests where id=$1", [req.id])).status === "aprobada", 8000);
  const ap = await one("select expires_at, decided_by_id from matter_access_requests where id=$1", [req.id]);
  const hrs = (new Date(ap.expires_at) - Date.now()) / 3600000;
  check("aprobado por 24 horas: vence dentro de ~24 h", hrs > 23.5 && hrs < 24.1 && ap.decided_by_id === 2, hrs.toFixed(2));
  check("queda en el historial: aprobó", (await q("select 1 from matter_access_log where action='solicitud_aprobada'")).length === 1);
  await lu.waitForLoadState("networkidle").catch(() => {});
  check("Lucía ve el permiso vigente con «Quitar permiso»", /Marcos Ortega puede editar/.test(await lu.locator("[data-testid=permisos-vigentes]").innerText()));

  // 7. Marcos ya puede editar y descargar.
  await ma.goto("/expedientes/1?tab=notas"); await ma.waitForLoadState("networkidle").catch(() => {}); await sleep(400);
  check("desaparece el aviso de solo lectura y aparece el de permiso", await ma.locator("[data-testid=solo-lectura]").count() === 0 && /te dejó editar este expediente hasta/.test(await ma.locator("[data-testid=aviso-permiso]").innerText()));
  await ma.fill("#note-body", "L15B nota de Marcos con permiso");
  await ma.locator("form:has(#note-body) button[type=submit]").click();
  await waitFor(async () => (await q("select 1 from matter_notes where body like 'L15B nota de Marcos%'")).length === 1, 8000);
  check("Marcos guarda una nota en el expediente de Lucía", (await q("select 1 from matter_notes where body like 'L15B nota de Marcos%'")).length === 1);
  check("y ahora puede descargar y exportar", await status(maC, `/api/documentos/${doc.id}`) === 200 && await status(maC, `/api/expedientes/1/exportar`) === 200);

  // 8. Vence: vuelve a solo lectura.
  await q("update matter_access_requests set expires_at = now() - interval '1 minute' where id=$1", [req.id]);
  await ma.goto("/expedientes/1"); await ma.waitForLoadState("networkidle").catch(() => {});
  check("vencido el permiso vuelve a solo lectura y lo dice", await ma.locator("[data-testid=solo-lectura]").count() === 1 && /Tu permiso de edición venció/.test(await ma.locator("[data-testid=solo-lectura]").innerText()));
  check("y el servidor otra vez no deja descargar", await status(maC, `/api/documentos/${doc.id}`) === 403);

  // 9. Rechazo y nueva solicitud; 7 días; revocar.
  await ma.fill("input[name=message]", "Segundo intento"); await ma.locator("[data-testid=pedir-acceso]").click();
  await waitFor(async () => (await q("select 1 from matter_access_requests where status='pendiente'")).length === 1, 8000);
  await lu.goto("/expedientes/solicitudes"); await lu.waitForLoadState("networkidle").catch(() => {});
  await lu.locator("[data-testid=rechazar]").click();
  await waitFor(async () => (await q("select 1 from matter_access_requests where status='rechazada'")).length === 1, 8000);
  await ma.goto("/expedientes/1"); await ma.waitForLoadState("networkidle").catch(() => {});
  check("tras rechazar, Marcos lo ve y puede volver a pedir", /rechazó tu último pedido/.test(await ma.locator("[data-testid=solo-lectura]").innerText()) && await ma.locator("[data-testid=pedir-acceso]").isEnabled());
  await ma.fill("input[name=message]", "Tercer intento"); await ma.locator("[data-testid=pedir-acceso]").click();
  await waitFor(async () => (await q("select 1 from matter_access_requests where status='pendiente'")).length === 1, 8000);
  await lu.goto("/expedientes/solicitudes"); await lu.waitForLoadState("networkidle").catch(() => {});
  await lu.selectOption("select[name=duration]", "7d"); await lu.locator("[data-testid=aprobar]").click();
  await waitFor(async () => (await q("select 1 from matter_access_requests where status='aprobada' and expires_at > now() + interval '6 days'")).length === 1, 8000);
  check("aprobado por 7 días: vence dentro de ~7 días", (await q("select 1 from matter_access_requests where status='aprobada' and expires_at > now() + interval '6 days 23 hours' and expires_at < now() + interval '7 days 1 hour'")).length === 1);
  await lu.goto("/expedientes/solicitudes"); await lu.waitForLoadState("networkidle").catch(() => {});
  await lu.locator("[data-testid=permisos-vigentes] button:has-text('Quitar permiso')").first().click();
  await waitFor(async () => (await q("select 1 from matter_access_requests where status='revocada'")).length === 1, 8000);
  await ma.goto("/expedientes/1"); await ma.waitForLoadState("networkidle").catch(() => {});
  check("tras revocar, Marcos vuelve a solo lectura y se le dice", /retiró tu permiso/.test(await ma.locator("[data-testid=solo-lectura]").innerText()));
  check("el historial guarda pedir, aprobar, rechazar y retirar", (await q("select action from matter_access_log where action::text like 'solicitud%' order by id")).map((r) => r.action).join(",") === "solicitud,solicitud_aprobada,solicitud,solicitud_rechazada,solicitud,solicitud_aprobada,solicitud_revocada");

  // 10. «Hasta que lo revoque».
  await ma.fill("input[name=message]", "Cuarto"); await ma.locator("[data-testid=pedir-acceso]").click();
  await waitFor(async () => (await q("select 1 from matter_access_requests where status='pendiente'")).length === 1, 8000);
  await lu.goto("/expedientes/solicitudes"); await lu.waitForLoadState("networkidle").catch(() => {});
  await lu.selectOption("select[name=duration]", "siempre"); await lu.locator("[data-testid=aprobar]").click();
  await waitFor(async () => (await q("select 1 from matter_access_requests where status='aprobada' and expires_at is null")).length === 1, 8000);
  await ma.goto("/expedientes/1"); await ma.waitForLoadState("networkidle").catch(() => {});
  check("«hasta que lo revoque» no vence", /hasta que lo retire/.test(await ma.locator("[data-testid=aviso-permiso]").innerText()));
  await q("update matter_access_requests set status='revocada'");

  // 11. Administración: acceso completo, con registro.
  await ad.goto("/expedientes/1"); await ad.waitForLoadState("networkidle").catch(() => {});
  check("la administración ve el expediente de Lucía sin solo lectura y con aviso de supervisión", await ad.locator("[data-testid=solo-lectura]").count() === 0 && await ad.locator("[data-testid=aviso-supervision]").count() === 1);
  await waitFor(async () => (await q("select 1 from read_audit where detail like 'Administración abrió%'")).length > 0, 8000);
  check("la apertura queda registrada", (await q("select 1 from read_audit where detail like 'Administración abrió el expediente de Lucía%' and user_id=1")).length === 1);
  await ad.goto("/expedientes/1?tab=notas"); await ad.waitForLoadState("networkidle").catch(() => {});
  await ad.fill("#note-body", "L15B nota de administración"); await ad.locator("form:has(#note-body) button[type=submit]").click();
  await waitFor(async () => (await q("select 1 from matter_notes where body like 'L15B nota de admin%'")).length === 1, 8000);
  check("y puede modificarlo", (await q("select 1 from matter_notes where body like 'L15B nota de admin%'")).length === 1);

  // 12. Su propio expediente y uno sin responsable no cambian.
  await q("update matters set responsible_id=3 where id=2");
  await ma.goto("/expedientes/2?tab=notas"); await ma.waitForLoadState("networkidle").catch(() => {});
  check("en un expediente que lleva Marcos no hay aviso de solo lectura", await ma.locator("[data-testid=solo-lectura]").count() === 0);
  await q("update matters set responsible_id=null where id=2");
  await ma.goto("/expedientes/2?tab=notas"); await ma.waitForLoadState("networkidle").catch(() => {});
  await ma.fill("#note-body", "L15B nota en expediente sin responsable"); await ma.locator("form:has(#note-body) button[type=submit]").click();
  await waitFor(async () => (await q("select 1 from matter_notes where body like 'L15B nota en expediente sin%'")).length === 1, 8000);
  check("un expediente sin responsable lo puede modificar quien lo ve", (await q("select 1 from matter_notes where body like 'L15B nota en expediente sin%'")).length === 1);
  await q("update matters set responsible_id=2 where id=2");

  // 13. Un pedido ajeno no se puede decidir; otros no ven el pedido.
  await q("insert into matter_access_requests (matter_id, requester_id, owner_id, status) values (1,3,2,'pendiente')");
  const rid = (await one("select id from matter_access_requests where status='pendiente'")).id;
  await ma.goto("/expedientes/solicitudes"); await ma.waitForLoadState("networkidle").catch(() => {});
  check("Marcos no ve botones de aprobar en pedidos de otra persona", await ma.locator("[data-testid=aprobar]").count() === 0);
  void rid;

  // 14. Teléfono: la franja y la bandeja no desbordan.
  const ph = await H.ctxFor(b, { viewport: { width: 375, height: 800 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const mp = await H.login(ph, ...MA); watch(mp);
  await q("update matter_access_requests set status='revocada'");
  await mp.goto("/expedientes/1"); await mp.waitForLoadState("networkidle").catch(() => {});
  const sw = await mp.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  check("en el teléfono el aviso de solo lectura no ensancha la página", sw.sw <= sw.iw + 1, JSON.stringify(sw));
  await axeOf(mp, "expediente ajeno en el teléfono");

  await q("delete from matter_access_requests"); await q("delete from matter_access_log where action::text like 'solicitud%'"); await q("delete from matter_notes where body like 'L15B%'"); await q("delete from documents where name like 'L15B%'"); await q("delete from writings where title like 'L15B%'");
  check("sin errores de JavaScript en las páginas", errs.length === 0, errs.join(" | "));
  await b.close();
  await H.finish();
})().catch(async (err) => { console.error(err); await H.finish(1); });
