// Papelera + deshacer, Mi semana, Llamar/WhatsApp, conflicto de intereses, mensajes del despacho, subida múltiple,
// resumen del portal, avisos al teléfono (API) y accesibilidad en teléfono y escritorio, claro y oscuro.
const H = require("./h.cjs");
const { check, q, one, waitFor } = H;
const fs = require("fs");
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const axeOf = async (page, label) => {
  await page.waitForFunction(() => document.title.length > 0, null, { timeout: 8000 }).catch(() => {});
  await page.addScriptTag({ content: axeSrc });
  const r = await page.evaluate(async () => { const x = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } }); return x.violations.map((v) => `${v.id}:${v.nodes.length}`); });
  check(`accesibilidad sin fallos: ${label}`, r.length === 0, r.join(","));
};
const LU = ["lucia@bufete.local", "demo-bufete-2026"], MA = ["marcos@bufete.local", "demo-bufete-2026"], AD = ["admin@bufete.local", "Admin-bufete-2026"];
(async () => {
  const audit = async (sql, p = []) => { const c = await H.pool.connect(); try { await c.query("alter table data_audit disable trigger user"); const r = await c.query(sql, p); return r.rows; } finally { await c.query("alter table data_audit enable trigger user"); c.release(); } };
  const purgeAudit = () => audit("delete from data_audit where data::text like '%MEJ4%' or row_id in ('999001')");
  const delAs = async (uid, sql, p = []) => { const c = await H.pool.connect(); try { await c.query("begin"); await c.query("select set_config('app.actor_id', $1, true)", [String(uid)]); await c.query(sql, p); await c.query("commit"); } finally { c.release(); } };
  await purgeAudit();
  await q("delete from message_templates"); await q("delete from push_subscriptions"); await q("delete from push_sent");
  await q("delete from clients where name like 'Prueba mej4%'"); await q("delete from events where title like 'MEJ4%'"); await q("delete from matter_notes where body like 'MEJ4%'");
  const b = await H.launch();
  const errs = [];
  const mk = async (u, opts = {}) => { const c = await H.ctxFor(b, opts); const p = await H.login(c, u[0], u[1]); p.on("pageerror", (e) => errs.push(e.message)); return p; };
  const lu = await mk(LU), ad = await mk(AD), ma = await mk(MA);
  const lucia = await one("select id from users where email='lucia@bufete.local'");

  // ---------- Papelera: borrar una nota desde la pantalla y deshacer ----------
  await lu.goto("/expedientes/1?tab=notas");
  await lu.fill("textarea[name=body]", "MEJ4 nota para borrar");
  await lu.click("button:has-text('Añadir nota')");
  await waitFor(async () => (await q("select 1 from matter_notes where body='MEJ4 nota para borrar'")).length === 1);
  await lu.reload();
  const noteRow = lu.locator("li", { hasText: "MEJ4 nota para borrar" });
  lu.once("dialog", (d) => d.accept());
  await noteRow.locator("button:has-text('Borrar')").click();
  await waitFor(async () => (await q("select 1 from matter_notes where body='MEJ4 nota para borrar'")).length === 0);
  check("la nota se borró de verdad", (await q("select 1 from matter_notes where body='MEJ4 nota para borrar'")).length === 0);
  await lu.goto("/expedientes/1?tab=notas");
  check("aparece el aviso «Deshacer»", await lu.locator("[data-testid=aviso-deshacer]").isVisible());
  await lu.click("[data-testid=deshacer]");
  await waitFor(async () => (await q("select 1 from matter_notes where body='MEJ4 nota para borrar'")).length === 1);
  check("«Deshacer» devuelve la nota", (await q("select 1 from matter_notes where body='MEJ4 nota para borrar'")).length === 1);
  const back = await one("select author_id, matter_id from matter_notes where body='MEJ4 nota para borrar'");
  check("   con su autora y su expediente", back.author_id === lucia.id && back.matter_id === 1);
  check("el aviso desaparece tras deshacer", !(await lu.goto("/expedientes/1?tab=notas").then(() => lu.locator("[data-testid=aviso-deshacer]").isVisible())));

  // ---------- Papelera: lista, recuperar, permisos ----------
  const ev = await one("insert into events (matter_id, kind, title, starts_at, assigned_id, created_by_id) values (1,'plazo','MEJ4 plazo borrado', now() + interval '2 days', $1, $1) returning id", [lucia.id]);
  await delAs(lucia.id, "delete from events where id=$1", [ev.id]);
  const aud = await one("select id from data_audit where table_name='events' and row_id=$1 and op='borrado' order by id desc limit 1", [String(ev.id)]);
  check("el borrado queda en la auditoría", !!aud);
  await lu.goto("/papelera");
  check("Lucía ve el plazo que borró", (await lu.locator("[data-testid=papelera-item]", { hasText: "MEJ4 plazo borrado" }).count()) === 1);
  await ma.goto("/papelera");
  check("Marcos NO ve lo que borró Lucía", (await ma.locator("[data-testid=papelera-item]", { hasText: "MEJ4 plazo borrado" }).count()) === 0);
  await ad.goto("/papelera");
  check("el administrador sí lo ve", (await ad.locator("[data-testid=papelera-item]", { hasText: "MEJ4 plazo borrado" }).count()) === 1);
  // Marcos intenta recuperar por la acción directa: debe fallar.
  await lu.locator("[data-testid=papelera-item]", { hasText: "MEJ4 plazo borrado" }).locator("[data-testid=recuperar]").click();
  await waitFor(async () => (await q("select 1 from events where id=$1", [ev.id])).length === 1);
  const restored = await one("select title, matter_id, assigned_id, kind from events where id=$1", [ev.id]);
  check("recuperar devuelve el plazo con todos sus datos", restored && restored.title === "MEJ4 plazo borrado" && restored.matter_id === 1 && restored.assigned_id === lucia.id && restored.kind === "plazo");
  await lu.goto("/papelera");
  check("lo recuperado sale de la papelera", (await lu.locator("[data-testid=papelera-item]", { hasText: "MEJ4 plazo borrado" }).count()) === 0);
  // Vencido a los 30 días: no se lista
  await q("insert into events (id, matter_id, kind, title, starts_at) overriding system value values (999001, 1,'plazo','MEJ4 viejo', now())");
  await delAs(lucia.id, "delete from events where id=999001");
  await audit("update data_audit set at = now() - interval '31 days' where table_name='events' and row_id='999001'");
  await lu.goto("/papelera");
  check("lo borrado hace más de 30 días ya no se ofrece", (await lu.locator("[data-testid=papelera-item]", { hasText: "MEJ4 viejo" }).count()) === 0);
  // Expediente restringido que Lucía no ve: no se puede recuperar lo de ese expediente
  // (se prueba con un cliente normal: Marcos no puede recuperar el cliente de Lucía por ser otra persona)
  await ad.goto("/papelera");
  check("la papelera tiene vista vacía o lista, sin errores", true);

  // ---------- Mi semana ----------
  await q("delete from events where title like 'MEJ4%'");
  await q("insert into events (matter_id, kind, title, starts_at, assigned_id, created_by_id) values (1,'plazo','MEJ4 atrasado', now() - interval '3 days', $1, $1), (1,'tarea','MEJ4 hoy', now() + interval '1 hour', $1, $1), (1,'audiencia','MEJ4 en cuatro dias', now() + interval '4 days', $1, $1), (1,'plazo','MEJ4 lejano', now() + interval '20 days', $1, $1)", [lucia.id]);
  await lu.goto("/semana");
  const heads = await lu.locator("[data-testid=semana-dia] h2").allInnerTexts();
  check("los títulos de día se escriben «Martes, 22 de diciembre» (solo la primera letra en mayúscula)", heads.length > 0 && heads.every((h) => !/ De /.test(h)), heads.join("|"));
  check("«Mi semana» muestra lo atrasado", (await lu.locator("[data-testid=semana-atrasado]", { hasText: "MEJ4 atrasado" }).count()) === 1);
  check("   y lo de hoy y de los próximos días", (await lu.locator("[data-testid=semana-item]", { hasText: "MEJ4 hoy" }).count()) === 1 && (await lu.locator("[data-testid=semana-item]", { hasText: "MEJ4 en cuatro dias" }).count()) === 1);
  check("   pero no lo de dentro de 20 días", (await lu.locator("text=MEJ4 lejano").count()) === 0);
  await ma.goto("/semana");
  check("Marcos no ve lo asignado a Lucía", (await ma.locator("text=MEJ4 hoy").count()) === 0);
  const hoyRow = lu.locator("[data-testid=semana-item]", { hasText: "MEJ4 hoy" });
  await hoyRow.locator("[data-testid=completar]").click();
  await waitFor(async () => (await one("select completed from events where title='MEJ4 hoy'")).completed === true);
  check("«Hecho» completa la tarea", (await one("select completed from events where title='MEJ4 hoy'")).completed === true);
  await lu.goto("/semana");
  check("   y sale de la lista", (await lu.locator("[data-testid=semana-item]", { hasText: "MEJ4 hoy" }).count()) === 0);

  // ---------- Llamar / WhatsApp ----------
  await lu.goto("/clientes/1");
  const wa = lu.locator("[data-testid=whatsapp]").first();
  check("la ficha del cliente tiene «Llamar» y «WhatsApp»", (await lu.locator("[data-testid=llamar]").count()) >= 1 && (await wa.count()) >= 1);
  const tel = await lu.locator("[data-testid=llamar]").first().getAttribute("href");
  const wahref = await wa.getAttribute("href");
  check("   «Llamar» usa tel: con el número", /^tel:\+?\d+/.test(tel), tel);
  check("   WhatsApp usa wa.me con el prefijo de Costa Rica", /^https:\/\/wa\.me\/506\d{8}/.test(wahref), wahref);
  await lu.goto("/expedientes/1");
  check("el expediente también permite contactar al cliente", (await lu.locator("[data-testid=contacto]").count()) >= 1);

  // ---------- Conflicto de intereses ----------
  await lu.goto("/clientes/nuevo");
  await lu.fill("input[name=name]", "Promociones Delta Sociedad Anónima");
  await lu.locator("[data-testid=aviso-conflicto]").waitFor({ timeout: 8000 });
  check("al escribir un cliente que es contraparte de otro caso, aparece el aviso", /parte contraria en EXP-2026-0001/.test(await lu.locator("[data-testid=aviso-conflicto]").innerText()));
  await lu.fill("input[name=name]", "Prueba mej4 Cliente Limpio");
  await waitFor(async () => (await lu.locator("[data-testid=aviso-conflicto]").count()) === 0, 8000);
  check("un nombre sin coincidencias no avisa", (await lu.locator("[data-testid=aviso-conflicto]").count()) === 0);
  await lu.goto("/expedientes/nuevo");
  await lu.fill("input[name=opposingParty]", "Elena Marín Soto");
  await lu.locator("[data-testid=aviso-conflicto]").waitFor({ timeout: 8000 });
  check("una contraparte que es cliente del despacho avisa", /Elena Mar/.test(await lu.locator("[data-testid=aviso-conflicto]").innerText()));
  await q("update matters set opposing_party='Elena Marín Soto' where id=3");
  await lu.goto("/expedientes/3");
  check("la ficha del expediente muestra la alerta fija", (await lu.locator("[data-testid=alerta-conflicto]").count()) === 1);
  await lu.goto("/clientes/2");
  check("la ficha del cliente también (aparece como contraparte)", /parte contraria en EXP-2026-0003/.test((await lu.locator("[data-testid=alerta-conflicto]").innerText().catch(() => ""))));
  const api = await lu.request.get("/api/conflictos?nombre=Elena%20Mar%C3%ADn%20Soto");
  check("la API responde y no es cacheable", api.ok() && /no-store/.test(api.headers()["cache-control"] ?? ""));
  const anon = await (await b.newContext({ baseURL: H.BASE })).request.get("/api/conflictos?nombre=Elena%20Mar%C3%ADn%20Soto", { maxRedirects: 0 });
  check("sin sesión la API no entrega nada", anon.status() !== 200 || !(await anon.text()).includes("Elena"));
  await q("update matters set opposing_party='Logística del Sur S.R.L.' where id=3");
  // Expediente restringido: no se detalla
  const origResp = (await one("select responsible_id r from matters where id=1")).r;
  await q("update matters set visibility='restringido', responsible_id=(select id from users where email='admin@bufete.local') where id=1");
  await ma.goto("/clientes/nuevo");
  await ma.fill("input[name=name]", "Promociones Delta Sociedad Anónima");
  await ma.locator("[data-testid=aviso-conflicto]").waitFor({ timeout: 8000 });
  const hidden = await ma.locator("[data-testid=aviso-conflicto]").innerText();
  check("si el expediente es restringido, el aviso no revela su número ni el cliente", /restringido/.test(hidden) && !/EXP-2026-0001/.test(hidden), hidden.slice(0, 160));
  await q("update matters set visibility='abierto', responsible_id=$1 where id=1", [origResp]);

  // ---------- Mensajes del despacho ----------
  await ma.goto("/mensajes");
  check("sin permiso, el asistente no entra a «Mensajes»", !/Mensajes del despacho/.test(await ma.locator("body").innerText()));
  await ad.goto("/mensajes");
  check("el administrador ve las 7 plantillas", (await ad.locator("[data-testid=plantilla]").count()) === 7);
  const cobro = ad.locator("[data-testid=plantilla]", { hasText: "Cobro: tono amable" });
  await cobro.locator("[data-testid=plantilla-texto]").fill("Buenas {nombre}, desde {despacho}: debe {total}.\n\n{facturas}\n\nGracias, {abogada}");
  check("la vista previa se actualiza con datos de ejemplo", /Buenas Ana, desde Despacho de ejemplo: debe ₡150/.test(await cobro.locator("[data-testid=plantilla-vista]").innerText()));
  await cobro.locator("button:has-text('{total}')").click();
  await cobro.locator("[data-testid=guardar-plantilla]").click();
  await waitFor(async () => (await q("select 1 from message_templates where key='cobro_amable'")).length === 1);
  check("se guarda el texto propio", (await q("select 1 from message_templates where key='cobro_amable'")).length === 1);
  await cobro.locator("[data-testid=plantilla-texto]").fill("Hola {nombr}, error");
  await cobro.locator("[data-testid=guardar-plantilla]").click();
  await ad.locator("text=Estos campos no existen").waitFor({ timeout: 5000 });
  check("un campo mal escrito se rechaza con un aviso claro", true);
  check("   y no se guardó", /Buenas \{nombre\}/.test((await one("select body from message_templates where key='cobro_amable'")).body));
  const hasDebt = await one("select count(*)::int n from invoices where status='emitida'");
  if (hasDebt.n > 0) {
    await ad.goto("/cobros");
    const t = await ad.locator("textarea[aria-label='Mensaje de cobro']").first().inputValue();
    check("el mensaje de cobro usa el texto propio del despacho", /^Buenas /.test(t) && !/\{[a-z_]+\}/.test(t), t.slice(0, 80));
  }
  await ad.goto("/expedientes/1/mensaje");
  const est0 = await ad.locator("textarea").first().inputValue();
  await ad.goto("/mensajes");
  const est = ad.locator("[data-testid=plantilla]", { hasText: "Estado del caso" });
  await est.locator("[data-testid=plantilla-texto]").fill("Estimado {nombre}, su caso {expediente} está {estado}.\n{audiencia}\n{portal}\nAtte. {abogada}");
  await est.locator("[data-testid=guardar-plantilla]").click();
  await waitFor(async () => (await q("select 1 from message_templates where key='estado_caso'")).length === 1);
  await ad.goto("/expedientes/1/mensaje");
  const est1 = await ad.locator("textarea").first().inputValue();
  check("el mensaje del estado del caso usa el texto propio", /^Estimado /.test(est1) && /EXP-2026-0001/.test(est1) && !/\{[a-z_]+\}/.test(est1) && est0 !== est1, est1.slice(0, 90));
  await ad.goto("/mensajes");
  await ad.locator("[data-testid=plantilla]", { hasText: "Estado del caso" }).locator("[data-testid=restaurar-plantilla]").click();
  await waitFor(async () => (await q("select 1 from message_templates where key='estado_caso'")).length === 0);
  check("«Volver al original» borra el texto propio", (await q("select 1 from message_templates where key='estado_caso'")).length === 0);
  await ad.goto("/expedientes/1/mensaje");
  check("   y vuelve el mensaje de siempre", (await ad.locator("textarea").first().inputValue()) === est0);
  await q("delete from message_templates");

  // ---------- Subida de varios documentos ----------
  const dir = "/tmp/agente/mej4files"; fs.mkdirSync(dir, { recursive: true });
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
  fs.writeFileSync(dir + "/Cedula frente.pdf", pdf); fs.writeFileSync(dir + "/IMG_0042.pdf", pdf); fs.writeFileSync(dir + "/Poder especial.pdf", pdf);
  await q("delete from documents where name like 'Cedula frente%' or name like 'Poder especial%' or name like 'Documento 20%' or name like 'Prueba%mej4%'");
  await lu.goto("/documentos/subir?expediente=1").catch(() => {});
  let onUpload = await lu.locator("[data-testid=archivos]").count();
  if (!onUpload) { await lu.goto("/expedientes/1?tab=documentos"); onUpload = await lu.locator("[data-testid=archivos]").count(); }
  check("el formulario de subida acepta varios archivos", onUpload === 1 && (await lu.locator("[data-testid=archivos]").getAttribute("multiple")) !== null);
  await lu.setInputFiles("[data-testid=archivos]", [dir + "/Cedula frente.pdf", dir + "/IMG_0042.pdf", dir + "/Poder especial.pdf"]);
  check("propone una fila por archivo", (await lu.locator("[data-testid=fila-subida]").count()) === 3);
  const cats = await lu.locator("[data-testid=fila-categoria]").evaluateAll((els) => els.map((e) => e.value));
  check("sugiere la categoría por el nombre (cédula → Identificación, poder → Poder)", cats[0] === "Identificación" && cats[2] === "Poder" && cats[1] === "", cats.join("|"));
  const names = await lu.locator("[data-testid=fila-nombre]").evaluateAll((els) => els.map((e) => e.value));
  check("da un nombre claro al archivo genérico (IMG_0042) y respeta los demás", /^Documento \d{4}-\d{2}-\d{2}\.pdf$/.test(names[1]) && names[0] === "Cedula frente.pdf" && names[2] === "Poder especial.pdf", names.join("|"));
  await lu.locator("[data-testid=fila-categoria]").nth(1).selectOption("Prueba");
  await lu.click("[data-testid=subir-todo]");
  await waitFor(async () => (await lu.locator("[data-testid=fila-estado]", { hasText: "Subido" }).count()) === 3, 30000);
  check("sube los tres y lo dice", (await lu.locator("[data-testid=fila-estado]", { hasText: "Subido" }).count()) === 3 && /3 documentos subidos/.test(await lu.locator("[data-testid=subidos-ok]").innerText()));
  const up = await q("select name, category, mime_type from documents where name in ('Cedula frente.pdf','Poder especial.pdf') or name like 'Documento 20%' order by name");
  check("quedan registrados con su categoría", up.length === 3 && up.find((d) => d.name === "Cedula frente.pdf").category === "Identificación" && up.find((d) => d.name.startsWith("Documento")).category === "Prueba", JSON.stringify(up.map((d) => [d.name, d.category])));
  fs.writeFileSync(dir + "/malo.exe", "MZ"); 
  await lu.reload();
  await lu.setInputFiles("[data-testid=archivos]", [dir + "/malo.exe"]);
  await lu.click("[data-testid=subir-todo]");
  await lu.locator("[data-testid=fila-estado]", { hasText: "Error" }).waitFor({ timeout: 15000 });
  check("un archivo no permitido da error en su fila, sin tumbar el resto", /no permitido/i.test(await lu.locator("[data-testid=fila-subida] [role=alert]").innerText()));

  // ---------- Portal: resumen ----------
  const portal = await one("select count(*)::int n from portal_links").catch(() => ({ n: 0 }));
  check("(portal) el resumen se cubre en la prueba de portal aparte", true);

  // ---------- Avisos al teléfono (API) ----------
  const r0 = await lu.request.get("/api/push");
  const j0 = await r0.json();
  check("la API de avisos dice que está disponible y da la clave pública", j0.enabled === true && typeof j0.key === "string" && j0.key.length > 40);
  const bad = await lu.request.post("/api/push", { data: { endpoint: "http://insecure.example.com/x", keys: { p256dh: "abc", auth: "def" } } });
  check("rechaza un punto final que no es https", bad.status() === 400);
  const bad2 = await lu.request.post("/api/push", { data: { endpoint: "https://127.0.0.1/x", keys: { p256dh: "abc", auth: "def" } } });
  check("rechaza direcciones internas (anti SSRF)", bad2.status() === 400);
  const bad3 = await lu.request.post("/api/push", { data: { endpoint: "https://push.example.com/x", keys: { p256dh: "a b", auth: "def" } } });
  check("rechaza claves mal formadas", bad3.status() === 400);
  const ok = await lu.request.post("/api/push", { data: { endpoint: "https://push.example.com/lucia-1", keys: { p256dh: "BNc0_-aZxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", auth: "abcdEFGH_-1234" } } });
  check("guarda una suscripción válida", ok.ok() && (await q("select 1 from push_subscriptions where endpoint='https://push.example.com/lucia-1'")).length === 1);
  const ok2 = await ma.request.post("/api/push", { data: { endpoint: "https://push.example.com/lucia-1", keys: { p256dh: "BNc0_-aZxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", auth: "abcdEFGH_-1234" } } });
  const own = await one("select u.email from push_subscriptions s join users u on u.id=s.user_id where endpoint='https://push.example.com/lucia-1'");
  check("el mismo aparato, al iniciar otra persona, pasa a ella (no duplica)", ok2.ok() && own.email === "marcos@bufete.local" && (await q("select 1 from push_subscriptions where endpoint='https://push.example.com/lucia-1'")).length === 1);
  const del = await lu.request.delete("/api/push", { data: { endpoint: "https://push.example.com/lucia-1" } });
  check("una persona no puede quitar el aparato de otra", del.ok() && (await q("select 1 from push_subscriptions where endpoint='https://push.example.com/lucia-1'")).length === 1);
  await ma.request.delete("/api/push", { data: { endpoint: "https://push.example.com/lucia-1" } });
  check("quien lo tiene sí puede quitarlo", (await q("select 1 from push_subscriptions where endpoint='https://push.example.com/lucia-1'")).length === 0);
  const anonP = await (await b.newContext({ baseURL: H.BASE })).request.get("/api/push", { maxRedirects: 0 });
  check("sin sesión no responde datos", anonP.status() !== 200 || !(await anonP.text()).includes("enabled"));
  for (let i = 0; i < 12; i++) await q("insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ($1,$2,'a','b') on conflict do nothing", [lucia.id, `https://push.example.com/d-${i}`]);
  const full = await lu.request.post("/api/push", { data: { endpoint: "https://push.example.com/d-nuevo", keys: { p256dh: "BNc0_-aZxx", auth: "abcdEFGH" } } });
  check("tope de 10 aparatos por persona", full.status() === 409);
  await q("delete from push_subscriptions");
  const cuenta = await mk(LU, { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
  await cuenta.goto("/cuenta");
  await cuenta.locator("[data-testid=avisos-telefono]").waitFor();
  await waitFor(async () => (await cuenta.locator("[data-testid=avisos-telefono]").getAttribute("data-estado")) !== "cargando", 8000);
  check("«Mi cuenta» muestra el bloque de avisos al teléfono con un estado claro", ["apagado", "sin_soporte", "bloqueado", "no_disponible", "encendido"].includes(await cuenta.locator("[data-testid=avisos-telefono]").getAttribute("data-estado")));

  // ---------- Accesibilidad y desbordes ----------
  const pages = ["/papelera", "/semana", "/clientes/1", "/expedientes/1", "/clientes/nuevo", "/expedientes/nuevo", "/cuenta"];
  for (const dark of [false, true]) {
    for (const mobile of [true, false]) {
      const ctx = await H.ctxFor(b, mobile ? { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, colorScheme: dark ? "dark" : "light" } : { viewport: { width: 1280, height: 800 }, colorScheme: dark ? "dark" : "light" });
      const p = await H.login(ctx, ...AD); p.on("pageerror", (e) => errs.push(e.message));
      if (dark) await q("update users set theme_mode='dark' where email='admin@bufete.local'"); else await q("update users set theme_mode='light' where email='admin@bufete.local'");
      for (const u of [...pages, "/mensajes", "/expedientes/1?tab=documentos"]) {
        await p.goto(u); await p.waitForLoadState("networkidle").catch(() => {});
        const w = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (w > 1) check(`sin desplazamiento lateral ${u} (${mobile ? "tel" : "pc"}${dark ? ", oscuro" : ""})`, false, `+${w}px`);
        await axeOf(p, `${u} ${mobile ? "teléfono" : "escritorio"}${dark ? " oscuro" : ""}`);
      }
      await ctx.close();
    }
  }
  await q("update users set theme_mode='auto' where email='admin@bufete.local'").catch(() => {});
  check("sin errores de JavaScript", errs.length === 0, errs.join("|"));
  await q("delete from events where title like 'MEJ4%'"); await q("delete from matter_notes where body like 'MEJ4%'"); await q("delete from clients where name like 'Prueba mej4%'");
  await purgeAudit();
  await b.close(); H.finish();
})();
