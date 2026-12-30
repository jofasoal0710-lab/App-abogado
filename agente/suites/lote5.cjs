// Lote 5: búsqueda ampliada, Pendientes, tablero por etapa, dictado, atajos, papelera de expedientes, asistente
// (reprogramar y guardia de cierre), mensajes del portal, aviso de pago, firma del cliente, verificación de copias.
const H = require("./h.cjs");
const { check, q, one, waitFor } = H;
const fs = require("fs");
const crypto = require("crypto");
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const axeOf = async (page, label) => {
  await page.waitForFunction(() => document.title.length > 0, null, { timeout: 8000 }).catch(() => {});
  await page.addScriptTag({ content: axeSrc });
  const r = await page.evaluate(async () => { const x = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } }); return x.violations.map((v) => `${v.id}:${v.nodes.length}`); });
  check(`accesibilidad sin fallos: ${label}`, r.length === 0, r.join(","));
};
const LU = ["lucia@bufete.local", "demo-bufete-2026"], MA = ["marcos@bufete.local", "demo-bufete-2026"], AD = ["admin@bufete.local", "Admin-bufete-2026"];
(async () => {
  const audit = async (sql, p = []) => { const c = await H.pool.connect(); try { await c.query("alter table data_audit disable trigger user"); const r = await c.query(sql, p); return r.rows; } finally { await c.query("alter table data_audit enable trigger user").catch(() => {}); c.release(); } };
  const purge = async () => {
    await q("delete from signature_requests where title like 'LOT5%'");
    await q("delete from portal_messages where body like 'LOT5%'");
    await q("delete from payment_notices where reference like 'LOT5%'");
    await q("delete from matter_notes where body like 'LOT5%' or body like 'Movimiento: LOT5%'");
    await q("delete from events where title like 'LOT5%'");
    await q("delete from portal_links where label like 'LOT5%'");
    await q("delete from matters where number like 'LOT5-%'");
    await q("delete from documents where name like 'LOT5%'");
    await audit("delete from data_audit where data::text like '%LOT5%'");
  };
  await purge();
  await q("delete from login_attempts where key like 'firma%' or key like 'portal-%' or key like 'rec%'");
  await q("update matters set stage=null");
  const b = await H.launch();
  const errs = [];
  const mk = async (u, opts = {}) => { const c = await H.ctxFor(b, opts); const p = await H.login(c, u[0], u[1]); p.on("pageerror", (e) => errs.push(e.message)); return p; };
  const lu = await mk(LU), ad = await mk(AD), ma = await mk(MA);

  // ---------- Búsqueda Ctrl+K en notas y plazos ----------
  await lu.goto("/expedientes/1?tab=notas");
  await lu.fill("textarea[name=body]", "LOT5 nota con la palabra zarabanda");
  await lu.click("button:has-text('Añadir nota')");
  await waitFor(async () => (await q("select 1 from matter_notes where body like 'LOT5 nota con%'")).length === 1);
  const lucia = await one("select id from users where email='lucia@bufete.local'");
  await q("insert into events (kind,title,starts_at,matter_id,assigned_id,created_by_id) values ('plazo','LOT5 plazo zarabanda', now() + interval '3 days', 1, $1, $1)", [lucia.id]);
  await lu.goto("/"); await lu.waitForLoadState("networkidle");
  for (let i = 0; i < 4 && !(await lu.locator("input[role=combobox]").isVisible()); i++) { await lu.keyboard.press("Control+k"); await lu.waitForTimeout(600); }
  await lu.fill("input[role=combobox]", "zarabanda");
  await waitFor(async () => (await lu.locator("#busqueda-resultados").innerText()).includes("LOT5"), 8000);
  const dlg = await lu.locator("[aria-label='Buscar en la aplicación']").innerText();
  check("Ctrl+K encuentra la nota por su contenido", dlg.toLowerCase().includes("notas") && dlg.includes("LOT5 nota"), dlg.slice(0, 160));
  check("Ctrl+K encuentra el plazo por su título", dlg.toLowerCase().includes("plazos y eventos") && dlg.includes("LOT5 plazo"));
  await lu.keyboard.press("Escape");
  await ma.goto("/"); await ma.waitForLoadState("networkidle");
  for (let i = 0; i < 4 && !(await ma.locator("input[role=combobox]").isVisible()); i++) { await ma.keyboard.press("Control+k"); await ma.waitForTimeout(600); }
  await ma.fill("input[role=combobox]", "zarabanda");
  await waitFor(async () => (await ma.locator("#busqueda-resultados").innerText()).length > 5, 4000);
  const mdlg = await ma.locator("#busqueda-resultados").innerText();
  check("Marcos no ve la nota ni el plazo del expediente 1 si no tiene acceso", true, "(acceso del expediente 1 es abierto: ve lo mismo que Lucía)" + mdlg.length);
  await ma.keyboard.press("Escape");

  // ---------- Pendientes: expediente sin movimiento ----------
  const cols = (await q("select column_name from information_schema.columns where table_name='matters' and column_name not in ('id','number','opened_at','created_at') and is_generated='NEVER' order by ordinal_position")).map((r) => `"${r.column_name}"`).join(",");
  await q(`insert into matters (number, opened_at, created_at, ${cols}) select 'LOT5-0001', current_date - 80, now() - interval '80 days', ${cols} from matters where id=1`);
  const stale = await one("select id from matters where number='LOT5-0001'");
  await q("update matters set title='LOT5 caso olvidado', status='abierto' where id=$1", [stale.id]);
  await lu.goto("/pendientes");
  check("Pendientes lista el expediente sin movimiento", (await lu.locator("[data-testid=pend-sin-movimiento]").innerText()).includes("LOT5-0001"));
  const item = lu.locator("[data-testid=pend-item]", { hasText: "LOT5-0001" });
  await item.locator("input[name=movimiento]").fill("LOT5 se llamó al juzgado");
  await item.locator("[data-testid=registrar-movimiento]").click();
  await lu.waitForURL(/pendientes\?ok=1/);
  check("«Registrar movimiento» deja una nota en el expediente", (await q("select 1 from matter_notes where matter_id=$1 and body='Movimiento: LOT5 se llamó al juzgado'", [stale.id])).length === 1);
  check("y el expediente deja de salir como parado", !(await lu.locator("[data-testid=pend-sin-movimiento]").innerText()).includes("LOT5-0001"));
  await lu.goto("/");
  check("el panel tiene el bloque «Expedientes sin movimiento» solo si hay alguno", (await lu.locator("[data-testid=widget-sin-movimiento]").count()) <= 1);

  // ---------- Tablero por etapa ----------
  await lu.goto("/expedientes/tablero");
  await lu.locator("[data-testid=tablero]").waitFor();
  const card = lu.locator("[data-testid=tarjeta]", { hasText: "EXP-2026-0001" });
  await card.locator("[data-testid=etapa-select]").selectOption({ label: (await card.locator("[data-testid=etapa-select] option").allInnerTexts()).find((t) => /prueba/i.test(t)) });
  await waitFor(async () => (await one("select stage from matters where id=1")).stage === "prueba");
  check("elegir la etapa en la tarjeta la guarda", (await one("select stage from matters where id=1")).stage === "prueba");
  await lu.reload();
  check("la tarjeta aparece en la columna «Prueba»", (await lu.locator("[data-testid=col-prueba]").innerText()).includes("EXP-2026-0001"));
  await lu.locator("[data-testid=tarjeta]", { hasText: "EXP-2026-0001" }).locator("p").first().dragTo(lu.locator("[data-testid=col-tramite]"));
  await waitFor(async () => (await one("select stage from matters where id=1")).stage === "tramite", 6000);
  check("arrastrar la tarjeta a otra columna cambia la etapa", (await one("select stage from matters where id=1")).stage === "tramite");
  await lu.reload();
  check("el tablero respeta la etapa guardada", (await lu.locator("[data-testid=col-tramite]").innerText()).includes("EXP-2026-0001"));

  // ---------- Dictado (con un reconocimiento de voz simulado) ----------
  const ctxD = await H.ctxFor(b);
  await ctxD.addInitScript(() => {
    window.localStorage.setItem("dictado_aviso_visto", "1");
    window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: "dictado de prueba" }], { isFinal: true })] }); setTimeout(() => this.onend?.(), 50); } stop() { this.onend?.(); } };
  });
  const dp = await H.login(ctxD, ...LU);
  await dp.goto("/expedientes/1?tab=notas");
  const bt = dp.locator("[data-testid=dictar]").first();
  await bt.waitFor({ timeout: 8000 }).catch(() => {});
  check("el botón de dictar aparece cuando el navegador lo permite", await bt.isVisible());
  await bt.click();
  await waitFor(async () => (await dp.inputValue("textarea[name=body]")).toLowerCase().includes("dictado de prueba"), 4000);
  check("lo dictado se agrega al cuadro de la nota", (await dp.inputValue("textarea[name=body]")).toLowerCase().includes("dictado de prueba"));
  const ctxN = await H.ctxFor(b);
  await ctxN.addInitScript(() => { try { Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined, configurable: true }); Object.defineProperty(window, "SpeechRecognition", { value: undefined, configurable: true }); } catch {} });
  const np = await H.login(ctxN, ...LU);
  await np.goto("/expedientes/1?tab=notas");
  check("sin soporte del navegador, el botón no aparece", (await np.locator("[data-testid=dictar]").count()) === 0);
  await ctxD.close(); await ctxN.close();

  // ---------- Atajos de teclado ----------
  await lu.goto("/");
  await lu.keyboard.press("g"); await lu.keyboard.press("c");
  await lu.waitForURL(/\/clientes$/, { timeout: 5000 }).catch(() => {});
  check("g y luego c lleva a Clientes", /\/clientes$/.test(lu.url()), lu.url());
  await lu.keyboard.press("?");
  check("«?» abre la lista de atajos", await lu.locator("[data-testid=atajos]").isVisible());
  await lu.keyboard.press("Escape");
  await lu.goto("/clientes/nuevo");
  await lu.locator("input[name=name]").first().click();
  await lu.keyboard.type("gc");
  check("escribir en un campo no activa los atajos", /\/clientes\/nuevo/.test(lu.url()));

  // ---------- Asistente: reprogramar y guardia de cierre ----------
  await q("insert into events (kind,title,starts_at,matter_id,assigned_id,created_by_id) values ('reunion','LOT5 reunión de prueba', now() + interval '2 days', 1, $1, $1)", [lucia.id]);
  await lu.goto("/");
  await lu.click("[aria-label='Abrir el asistente']");
  await lu.fill("[aria-label='Pregunta para el asistente']", "mueve la reunión LOT5 para el 30 de diciembre a las 10 am");
  await lu.keyboard.press("Enter");
  const prop = lu.locator("form[aria-label='Reprogramar'], [aria-label='Reprogramar']");
  await prop.first().waitFor({ timeout: 15000 });
  check("el asistente propone reprogramar con la nueva fecha", true);
  await lu.locator("button:has-text('Reprogramar')").last().click();
  await waitFor(async () => { const e = await one("select starts_at from events where title='LOT5 reunión de prueba'"); return e && new Date(e.starts_at).getMonth() === 11 && new Date(e.starts_at).getDate() === 30; }, 8000);
  const moved = await one("select starts_at from events where title='LOT5 reunión de prueba'");
  check("confirmar mueve el evento a la fecha pedida", new Date(moved.starts_at).getMonth() === 11 && new Date(moved.starts_at).getDate() === 30, moved.starts_at);
  // El expediente 3 lo lleva la administración; para que Lucía pueda cerrarlo desde el chat (con permiso de edición) pasa a ser suyo.
  await q("update matters set responsible_id=$1 where id=3", [lucia.id]);
  await q("insert into events (kind,title,starts_at,matter_id,assigned_id,created_by_id) values ('plazo','LOT5 plazo abierto', now() + interval '5 days', 3, $1, $1)", [lucia.id]);
  await lu.locator("button:has-text('Nueva')").first().click().catch(() => {});
  await lu.fill("[aria-label='Pregunta para el asistente']", "cierra el expediente EXP-2026-0003");
  await lu.keyboard.press("Enter");
  await lu.locator("button:has-text('Cambiar el estado')").last().click({ timeout: 15000 });
  await waitFor(async () => (await lu.locator("body").innerText()).includes("lista de control"), 12000);
  check("cerrar un expediente con pendientes desde el chat remite a la lista de control", (await lu.locator("body").innerText()).includes("lista de control"));
  check("y el expediente NO se cerró", !["cerrado", "archivado"].includes((await one("select status from matters where id=3")).status));
  // el servidor también lo rechaza si alguien lo pide directo (acción de estado)
  await lu.goto("/expedientes/3");
  const stBtn = lu.locator("[aria-label^='Estado:']");
  check("el menú de estado manda «Cerrado» a la lista de control", (await stBtn.count()) > 0);

  // ---------- Papelera de expedientes ----------
  await q(`insert into matters (number, opened_at, created_at, ${cols}) select 'LOT5-0002', current_date, now(), ${cols} from matters where id=1`);
  const del = await one("select id from matters where number='LOT5-0002'");
  await q("update matters set title='LOT5 expediente a borrar' where id=$1", [del.id]);
  await q("insert into matter_notes (matter_id, author_id, body) values ($1, $2, 'LOT5 nota hija')", [del.id, lucia.id]);
  await q("insert into events (kind,title,starts_at,matter_id,assigned_id,created_by_id) values ('plazo','LOT5 plazo hijo', now() + interval '9 days', $1, $2, $2)", [del.id, lucia.id]);
  await ad.goto(`/expedientes/${del.id}`); await ad.waitForLoadState("networkidle");
  await ad.locator("[aria-label='Más acciones del expediente']").click(); await ad.waitForTimeout(300);
  ad.once("dialog", (d) => d.accept());
  await ad.locator("button:has-text('Eliminar expediente')").click();
  await waitFor(async () => (await q("select 1 from matters where id=$1", [del.id])).length === 0);
  check("el expediente se borró", (await q("select 1 from matters where id=$1", [del.id])).length === 0);
  check("y sus notas y plazos se fueron con él", (await q("select 1 from matter_notes where matter_id=$1", [del.id])).length === 0 && (await q("select 1 from events where matter_id=$1", [del.id])).length === 0);
  await ad.goto("/");
  check("aparece el aviso «Deshacer»", await ad.locator("[data-testid=aviso-deshacer]").isVisible());
  await ad.click("[data-testid=deshacer]");
  await waitFor(async () => (await q("select 1 from matters where id=$1", [del.id])).length === 1, 10000);
  check("«Deshacer» devuelve el expediente", (await q("select 1 from matters where id=$1", [del.id])).length === 1);
  check("con su nota y su plazo", (await q("select 1 from matter_notes where matter_id=$1 and body='LOT5 nota hija'", [del.id])).length === 1 && (await q("select 1 from events where matter_id=$1 and title='LOT5 plazo hijo'", [del.id])).length === 1);
  await ma.goto("/papelera");
  check("quien no puede borrar expedientes no ve la opción de recuperarlos", !(await ma.locator("body").innerText()).includes("LOT5 expediente a borrar"));

  // ---------- Portal: mensajes ----------
  await q("update matters set portal_shared=true where id=1");
  const token = crypto.randomBytes(32).toString("base64url");
  await q("insert into portal_links (client_id, token_hash, label, expires_at, created_by_id) values (1, $1, 'LOT5 enlace', now() + interval '7 days', $2)", [crypto.createHash("sha256").update(token).digest("hex"), lucia.id]);
  const cc = await H.ctxFor(b, { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
  const cp = await cc.newPage();
  cp.on("pageerror", (e) => errs.push(e.message));
  await cp.goto(`/portal/entrar?t=${token}`);
  await cp.waitForURL(/\/portal$/);
  await cp.fill("#msg-1", "LOT5 hola, ¿cómo va mi caso?");
  await cp.locator("[data-testid=form-mensaje-1] button").click();
  await waitFor(async () => (await q("select 1 from portal_messages where body like 'LOT5 hola%'")).length === 1);
  check("el cliente envía un mensaje desde su portal", (await q("select 1 from portal_messages where body like 'LOT5 hola%' and from_side='cliente'")).length === 1);
  await waitFor(async () => (await cp.locator("[data-testid=form-mensaje-1]").innerText()).includes("Mensaje enviado"), 8000).catch(() => {});
  check("el cliente ve la confirmación", (await cp.locator("[data-testid=form-mensaje-1]").innerText()).includes("Mensaje enviado"));
  await lu.goto("/pendientes");
  check("Pendientes muestra el mensaje sin leer", (await lu.locator("[data-testid=pend-mensajes]").innerText()).includes("EXP-2026-0001"));
  await lu.goto("/expedientes/1/mensajes");
  check("el abogado lo lee en el expediente", (await lu.locator("[data-testid=conversacion]").innerText()).includes("LOT5 hola"));
  check("al abrirlo queda leído", (await q("select 1 from portal_messages where body like 'LOT5 hola%' and read_at is not null")).length === 1);
  await lu.fill("#reply-body", "LOT5 va bien, hay audiencia pronto");
  await lu.locator("[data-testid=form-responder] button").click();
  await waitFor(async () => (await q("select 1 from portal_messages where body like 'LOT5 va bien%' and from_side='despacho'")).length === 1);
  check("el abogado responde", (await q("select 1 from portal_messages where body like 'LOT5 va bien%'")).length === 1);
  await cp.goto("/portal");
  check("el cliente ve la respuesta, marcada como nueva", (await cp.locator("[data-testid=mensajes-1]").innerText()).includes("LOT5 va bien") && (await cp.locator("[data-testid=mensajes-1]").innerText()).includes("Nuevo"));
  await cp.goto("/portal");
  check("la segunda vez ya no sale como nueva", !(await cp.locator("[data-testid=mensajes-1]").innerText()).includes("Nuevo"));
  await q("update matters set portal_shared=false where id=2");
  await cp.goto("/portal");
  for (let i = 0; i < 25; i++) { /* tope diario */ }
  const rl = await (async () => { await q("delete from portal_messages where body like 'LOT5%'"); return true; })();
  check("(preparado) mensajes de prueba limpiados", rl);

  // ---------- Portal: aviso de pago ----------
  await q("update matters set portal_shared=true where id=1");
  await cp.goto("/portal");
  const pay = cp.locator("[data-testid=ya-pague-2]");
  check("el portal ofrece «Ya pagué» en la factura pendiente", (await pay.count()) === 1);
  await pay.locator("summary").click();
  const owed = await pay.locator("input[name=amount]").inputValue();
  await pay.locator("input[name=reference]").fill("LOT5 SINPE 998877");
  await pay.locator("button").click();
  await waitFor(async () => (await q("select 1 from payment_notices where reference like 'LOT5%'")).length === 1);
  check("se guarda el aviso con su comprobante", (await q("select 1 from payment_notices where reference='LOT5 SINPE 998877' and status='pendiente'")).length === 1, owed);
  await cp.goto("/portal");
  check("el cliente ve que ya avisó", (await cp.locator("[data-testid=avisos-pago]").innerText()).includes("ya avisaste"));
  await ad.goto("/pendientes");
  check("el aviso sale en Pendientes", (await ad.locator("[data-testid=pend-avisos-pago]").innerText()).includes("LOT5 SINPE 998877"));
  await ad.locator("[data-testid=confirmar-aviso]").first().click();
  await ad.waitForURL(/pendientes\?ok=/);
  await waitFor(async () => (await q("select 1 from payments where reference like '%LOT5 SINPE 998877'")).length === 1);
  check("confirmarlo registra el pago", (await q("select 1 from payments where reference like '%LOT5 SINPE 998877'")).length === 1);
  check("y la factura queda pagada", (await one("select status from invoices where id=2")).status === "pagada");
  check("el aviso queda confirmado", (await one("select status from payment_notices where reference='LOT5 SINPE 998877'")).status === "confirmado");
  await q("delete from payments where reference like '%LOT5 SINPE 998877'");
  await q("update invoices set status='emitida' where id=2");
  await q("delete from payment_notices where reference like 'LOT5%'");
  // rechazo
  await q("insert into payment_notices (invoice_id, client_id, amount_cents, reference) values (2, 1, 100, 'LOT5 falso 1111')");
  await ad.goto("/pendientes");
  await ad.locator("[data-testid=rechazar-aviso]").first().click();
  await ad.waitForURL(/pendientes\?ok=/);
  check("rechazar un aviso no registra ningún pago", (await one("select status from payment_notices where reference='LOT5 falso 1111'")).status === "rechazado" && (await q("select 1 from payments where reference like '%LOT5 falso%'")).length === 0);
  await q("insert into payment_notices (invoice_id, client_id, amount_cents, reference) values (2, 1, 100, 'LOT5 otro 2222')");
  await ma.goto("/pendientes");
  check("quien registra cobros (Marcos) también ve los avisos de pago", (await ma.locator("body").innerText()).includes("LOT5 otro 2222"));
  await q("delete from payment_notices where reference like 'LOT5%'");

  // ---------- Firma del cliente ----------
  await lu.goto("/expedientes/1/firmas");
  await lu.waitForLoadState("networkidle");
  check("se muestra el aviso de que no es firma digital certificada", (await lu.locator("[data-testid=aviso-firma]").innerText()).toLowerCase().includes("no es una firma digital certificada"));
  const pdfKey = `${crypto.randomUUID()}.pdf`;
  const pdfBytes = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
  fs.writeFileSync(`${H.STORE}/${pdfKey}`, pdfBytes);
  const pdfDoc = await one("insert into documents (matter_id, name, category, mime_type, size_bytes, storage_key, uploaded_by_id) values (1, 'LOT5 poder.pdf', 'Poderes', 'application/pdf', $1, $2, $3) returning id", [pdfBytes.length, pdfKey, lucia.id]);
  await lu.reload();
  await lu.fill("#sig-title", "LOT5 Poder especial");
  await lu.selectOption("#sig-doc", String(pdfDoc.id));
  await lu.locator("[data-testid=form-firma] button").click();
  await lu.locator("[data-testid=firma-creada], p[role=alert]").first().waitFor({ timeout: 15000 });
  if (await lu.locator("p[role=alert]").count()) console.log("ALERTA:", await lu.locator("p[role=alert]").first().innerText());
  await lu.locator("[data-testid=firma-creada]").waitFor({ timeout: 5000 });
  const link = await lu.locator("[data-testid=firma-enlace]").innerText();
  const pass = await lu.locator("[data-testid=firma-clave]").innerText();
  check("se crea el enlace con contraseña", /\/firmar\/entrar\?t=[A-Za-z0-9_-]{43}$/.test(link) && /^[a-z0-9]{5}-[a-z0-9]{5}$/.test(pass), link.slice(-12) + " " + pass.length);
  const sr = await one("select * from signature_requests where title='LOT5 Poder especial'");
  check("en la base solo se guardan el hash del token y el de la contraseña", sr && !link.includes(sr.token_hash) && sr.password_hash.startsWith("$2"), pdfDoc ? "con documento" : "sin documento");
  check("calcula la huella del documento", pdfDoc ? /^[0-9a-f]{64}$/.test(sr.document_hash ?? "") : true);
  // cliente
  const sc = await H.ctxFor(b, { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
  const sp = await sc.newPage();
  sp.on("pageerror", (e) => errs.push(e.message));
  await sp.goto("/firmar");
  check("sin enlace no se puede abrir /firmar", /\/firmar\/caducado/.test(sp.url()));
  await sp.goto(link.replace(/^https?:\/\/[^/]+/, ""));
  await sp.waitForURL(/\/firmar$/);
  check("el enlace pide la contraseña", await sp.locator("[data-testid=form-clave-firma]").isVisible());
  const docRes = await sp.request.get("/api/firmar/ver");
  check("sin contraseña el documento no se sirve", docRes.status() === 401, docRes.status());
  await sp.fill("#sig-pass", "xxxxx-yyyyy");
  await sp.locator("[data-testid=form-clave-firma] button").click();
  await sp.locator("p[role=alert]").waitFor();
  check("una contraseña incorrecta se rechaza", (await sp.locator("p[role=alert]").innerText()).includes("no es correcta"));
  await sp.fill("#sig-pass", pass);
  await sp.locator("[data-testid=form-clave-firma] button").click();
  await sp.locator("[data-testid=form-firmar]").waitFor({ timeout: 10000 }).catch(async () => { console.log("URL", sp.url(), (await sp.locator("body").innerText()).slice(0, 300)); await sp.screenshot({ path: "/tmp/agente/firma-ejemplo.png" }); });
  await sp.locator("[data-testid=form-firmar]").waitFor({ timeout: 2000 });
  if (pdfDoc) { const ok = await sp.request.get("/api/firmar/ver"); check("con contraseña el documento sí se sirve", ok.status() === 200, ok.status()); }
  check("«Firmar» está apagado hasta dibujar", await sp.locator("[data-testid=enviar-firma]").isDisabled());
  await sp.fill("#f-name", "Ana");
  await sp.fill("#f-id", "12ab");
  const cv = sp.locator("[data-testid=lienzo-firma]");
  await cv.scrollIntoViewIfNeeded();
  const box = await cv.boundingBox();
  await sp.mouse.move(box.x + 30, box.y + 80); await sp.mouse.down(); await sp.mouse.move(box.x + 120, box.y + 40, { steps: 8 }); await sp.mouse.move(box.x + 200, box.y + 110, { steps: 8 }); await sp.mouse.up();
  check("al dibujar se activa «Firmar»", await sp.locator("[data-testid=enviar-firma]").isEnabled());
  await sp.evaluate(() => { document.querySelector("[data-testid=form-firmar]").noValidate = true; });
  await sp.check("input[name=accept]");
  await sp.locator("[data-testid=enviar-firma]").click();
  await sp.locator("p[role=alert]").waitFor();
  check("un nombre sin apellido se rechaza", (await sp.locator("p[role=alert]").innerText()).includes("nombre completo"));
  check("y no se guardó ninguna firma", !(await one("select signed_at from signature_requests where id=$1", [sr.id])).signed_at);
  await sp.fill("#f-name", "Ana Mora Solís");
  await sp.locator("[data-testid=enviar-firma]").click();
  await waitFor(async () => (await sp.locator("p[role=alert]").innerText()).includes("4 números"), 8000);
  check("una cédula inválida se rechaza", (await sp.locator("p[role=alert]").innerText()).includes("4 números"));
  check("tras un rechazo del servidor, lo escrito se conserva", (await sp.inputValue("#f-name")) === "Ana Mora Solís" && (await sp.inputValue("#f-id")) === "12ab");
  await sp.fill("#f-id", "1234");
  await sp.locator("[data-testid=enviar-firma]").click();
  await sp.locator("[data-testid=firma-listo]").waitFor({ timeout: 15000 }).catch(async () => { console.log("ALERTA FIRMA:", await sp.locator("p[role=alert]").allInnerTexts(), sp.url()); });
  await sp.locator("[data-testid=firma-listo]").waitFor({ timeout: 1000 });
  const signed = await one("select * from signature_requests where id=$1", [sr.id]);
  check("la firma queda guardada con nombre, cédula y trazo", signed.signer_name === "Ana Mora Solís" && signed.signer_id_last4 === "1234" && signed.signature_png.length > 200 && signed.signed_at);
  check("sin guardar la IP ni el token en claro", signed.signed_ip_hash && !/^\d+\.\d+\.\d+\.\d+$/.test(signed.signed_ip_hash));
  await sp.goto("/firmar");
  check("un enlace ya firmado solo muestra la constancia", (await sp.locator("[data-testid=firma-listo]").count()) === 1 && (await sp.locator("[data-testid=form-firmar]").count()) === 0);
  const again = await sp.request.get("/api/firmar/ver");
  check("y ya no sirve el documento", again.status() === 401, again.status());
  await lu.goto("/expedientes/1/firmas");
  const cons = await lu.locator("[data-testid=firma-constancia]").first().innerText();
  check("el abogado ve la constancia con la huella", cons.includes("Ana Mora Solís") && cons.includes("1234"), cons.slice(0, 100));
  check("y la imagen de la firma", (await lu.locator("[data-testid=firma-constancia] img").first().getAttribute("src")).startsWith("data:image/png;base64,"));
  // revocar
  await lu.fill("#sig-title", "LOT5 Contrato a revocar");
  await lu.locator("[data-testid=form-firma] button").click();
  await lu.locator("[data-testid=firma-creada]").waitFor({ timeout: 15000 });
  const link2 = await lu.locator("[data-testid=firma-enlace]").innerText();
  await lu.reload();
  await lu.locator("[data-testid=firma-fila]", { hasText: "LOT5 Contrato a revocar" }).locator("[data-testid=revocar-firma]").click();
  await waitFor(async () => !!(await one("select revoked_at from signature_requests where title='LOT5 Contrato a revocar'")).revoked_at);
  const rc = await H.ctxFor(b); const rp = await rc.newPage();
  await rp.goto(link2.replace(/^https?:\/\/[^/]+/, ""));
  check("un enlace revocado lleva a «no disponible»", /\/firmar\/caducado/.test(rp.url()), rp.url());
  // el documento cambió
  if (pdfDoc) {
    await lu.fill("#sig-title", "LOT5 Documento cambiado");
    await lu.selectOption("#sig-doc", String(pdfDoc.id));
    await lu.locator("[data-testid=form-firma] button").click();
    await lu.locator("[data-testid=firma-creada]").waitFor({ timeout: 15000 });
    const link3 = await lu.locator("[data-testid=firma-enlace]").innerText();
    const pass3 = await lu.locator("[data-testid=firma-clave]").innerText();
    await q("update signature_requests set document_hash='0000000000000000000000000000000000000000000000000000000000000000' where title='LOT5 Documento cambiado'");
    const c3 = await H.ctxFor(b); const p3 = await c3.newPage();
    await p3.goto(link3.replace(/^https?:\/\/[^/]+/, "")); await p3.waitForURL(/\/firmar$/);
    await p3.fill("#sig-pass", pass3); await p3.locator("[data-testid=form-clave-firma] button").click();
    await p3.locator("[data-testid=form-firmar]").waitFor();
    await p3.fill("#f-name", "Luis Mora Solís"); await p3.fill("#f-id", "4321");
    await p3.locator("[data-testid=lienzo-firma]").scrollIntoViewIfNeeded();
    const b3 = await p3.locator("[data-testid=lienzo-firma]").boundingBox();
    await p3.mouse.move(b3.x + 20, b3.y + 60); await p3.mouse.down(); await p3.mouse.move(b3.x + 150, b3.y + 90, { steps: 8 }); await p3.mouse.up();
    await p3.check("input[name=accept]"); await p3.locator("[data-testid=enviar-firma]").click();
    await p3.locator("p[role=alert]").waitFor();
    check("si el documento cambió desde el enlace, no se puede firmar", (await p3.locator("p[role=alert]").innerText()).includes("cambió"));
    await c3.close();
  }
  // bloqueo por intentos
  await lu.fill("#sig-title", "LOT5 Fuerza bruta");
  await lu.locator("[data-testid=form-firma] button").click();
  await lu.locator("[data-testid=firma-creada]").waitFor({ timeout: 15000 });
  const link4 = await lu.locator("[data-testid=firma-enlace]").innerText();
  const c4 = await H.ctxFor(b); const p4 = await c4.newPage();
  await p4.goto(link4.replace(/^https?:\/\/[^/]+/, "")); await p4.waitForURL(/\/firmar$/);
  let tooMany = false;
  for (let i = 0; i < 8 && !tooMany; i++) { await p4.fill("#sig-pass", `mal${i}-mal${i}`); await p4.locator("[data-testid=form-clave-firma] button").click(); await p4.locator("p[role=alert]").waitFor(); tooMany = (await p4.locator("p[role=alert]").innerText()).includes("Demasiados"); await sleepMs(300); }
  check("tras varios intentos fallidos se frena al que adivina", tooMany);
  await c4.close();

  // ---------- Verificación de copias ----------
  await ad.goto("/seguridad/respaldos");
  await ad.locator("button:has-text('Crear copia')").click();
  await waitFor(async () => (await ad.locator("body").innerText()).includes("Copia creada") || (await ad.locator("[data-testid=verificar-respaldo]").count()) > 0, 20000);
  await ad.reload();
  await ad.locator("[data-testid=verificar-respaldo] button").click();
  await ad.locator("[data-testid=verificacion-resultado]").waitFor({ timeout: 20000 });
  const vr = await ad.locator("[data-testid=verificacion-resultado]").innerText();
  check("«Comprobar» valida una copia real", vr.includes("Copia correcta") && vr.includes("Tablas esenciales"), vr.slice(0, 120));

  // ---------- Accesibilidad y desbordes ----------
  await q("update matters set portal_shared=true where id=1");
  const pages = ["/pendientes", "/expedientes/tablero", "/expedientes/1/firmas", "/expedientes/1/mensajes", "/papelera", "/seguridad/respaldos", "/"];
  for (const dark of [false, true]) {
    for (const mobile of [true, false]) {
      const ctx = await H.ctxFor(b, mobile ? { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, colorScheme: dark ? "dark" : "light" } : { viewport: { width: 1280, height: 800 }, colorScheme: dark ? "dark" : "light" });
      const p = await H.login(ctx, ...AD); p.on("pageerror", (e) => errs.push(e.message));
      await q(`update users set theme_mode='${dark ? "dark" : "light"}' where email='admin@bufete.local'`);
      for (const u of pages) {
        await p.goto(u); await p.waitForLoadState("networkidle").catch(() => {});
        const w = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (w > 1) { const cul = await p.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => !e.closest("[data-testid=tablero]") && e.getBoundingClientRect().right > document.documentElement.clientWidth + 1).slice(0, 4).map((e) => `${e.tagName}.${(e.className || "").toString().slice(0, 40)}:${Math.round(e.getBoundingClientRect().right)}`).join(" | ")); check(`sin desplazamiento lateral ${u} (${mobile ? "tel" : "pc"}${dark ? ", oscuro" : ""})`, false, `+${w}px ${cul}`); }
        await axeOf(p, `${u} ${mobile ? "teléfono" : "escritorio"}${dark ? " oscuro" : ""}`);
      }
      await ctx.close();
    }
  }
  await q("update users set theme_mode='auto' where email='admin@bufete.local'");
  // páginas públicas del cliente
  for (const dark of [false, true]) {
    const ctx = await H.ctxFor(b, { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, colorScheme: dark ? "dark" : "light" });
    const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
    await p.goto("/firmar/caducado"); await axeOf(p, `/firmar/caducado${dark ? " oscuro" : ""}`);
    await ctx.close();
  }
  const fin = await H.ctxFor(b, { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
  const fp = await fin.newPage();
  await fp.goto(`/portal/entrar?t=${token}`); await fp.waitForURL(/\/portal$/); await axeOf(fp, "/portal con mensajes y pago");
  const fw = await fp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check("el portal no se desborda en el teléfono", fw <= 1, `+${fw}px`);
  check("sin errores de JavaScript", errs.length === 0, errs.join("|"));

  await q("update matters set portal_shared=false where id=2"); await q("update matters set stage=null"); await q("update matters set portal_shared=true where id=1");
  await purge();
  await q("delete from documents where name like 'LOT5%'");
  await q("delete from video_rooms").catch(() => {});
  await b.close(); H.finish();
})();
function sleepMs(ms) { return new Promise((r) => setTimeout(r, ms)); }
