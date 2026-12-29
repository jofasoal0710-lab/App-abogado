// Lote 10: comentarios del cliente durante la cita, plantillas nuevas y aviso de almacenamiento.
const H = require("./h.cjs");
const { check, q, one, waitFor, sleep, STORE, fs, BASE } = H;
const crypto = require("crypto");
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const attr = (p, sel, a) => p.locator(sel).first().getAttribute(a).catch(() => null);
const axeOf = async (page, label) => {
  await page.waitForTimeout(1300);
  await page.waitForFunction(() => document.title.length > 0, null, { timeout: 8000 }).catch(() => {});
  await page.addScriptTag({ content: axeSrc });
  const r = await page.evaluate(async () => { const x = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } }); return x.violations.map((v) => `${v.id}:${v.nodes.length}:${(v.nodes[0]?.html ?? "").slice(0, 90)}`); });
  check(`accesibilidad: ${label}`, r.length === 0, r.join(" | "));
};
async function addDoc(matterId, name, data) {
  const key = crypto.randomUUID() + ".pdf";
  fs.mkdirSync(STORE, { recursive: true });
  fs.writeFileSync(`${STORE}/${key}`, data);
  return (await one("insert into documents (matter_id, name, category, mime_type, size_bytes, storage_key, uploaded_by_id) values ($1,$2,'Oficio','application/pdf',$3,$4,3) returning id", [matterId, name, data.length, key])).id;
}
(async () => {
  await q("delete from video_rooms");
  await q("delete from documents where name like 'CMT-%'");
  await addDoc(1, "CMT-contrato.pdf", fs.readFileSync("/tmp/agente/ocr/escaneado2.pdf"));
  const b = await H.launch();
  const hc = await H.ctxFor(b), gc = await H.ctxFor(b), mc = await H.ctxFor(b), ac = await H.ctxFor(b);
  const host = await H.login(hc, "lucia@bufete.local", "demo-bufete-2026");
  const jserrors = []; host.on("pageerror", (e) => jserrors.push("host: " + e.message));
  host.on("dialog", (d) => d.accept());

  /* ---- plantillas nuevas ---- */
  await host.goto("/formularios");
  const list = await host.locator("main").innerText();
  check("el listado de formularios trae las cuatro plantillas nuevas", ["Contrato de servicios profesionales", "Poder especial judicial", "Contrato de arrendamiento de vivienda", "Carta de cierre del expediente"].every((t) => list.includes(t)), list.slice(0, 120));
  await host.goto("/formularios/contrato-servicios-profesionales?expediente=1");
  const ftxt = await host.locator("main").innerText();
  check("el contrato de honorarios abre con sus campos", /Servicio que se encarga/.test(ftxt) && /Honorarios pactados/.test(ftxt) && /Forma y fechas de pago/.test(ftxt));
  check("   y rellena solo el nombre del cliente con los datos del expediente", (await host.locator("input").evaluateAll((els) => els.some((e) => /Construcciones Ribera/.test(e.value)))));
  await axeOf(host, "formulario del contrato de honorarios");
  await host.fill("textarea >> nth=1", "₡300 000 fijos, pagaderos en dos tractos").catch(() => {});
  const hon = host.locator("label:has-text('Honorarios pactados') >> xpath=following::textarea[1]");
  if (await hon.count()) await hon.first().fill("₡300 000 fijos, pagaderos en dos tractos");
  await host.click("button:has-text('Generar escrito')");
  await host.waitForURL(/\/escritos\/\d+/, { timeout: 15000 }).catch(() => {});
  const wr = await one("select id, template_key, values from writings order by id desc limit 1");
  check("«Generar escrito» crea el contrato en el expediente con lo escrito", !!wr && wr.template_key === "contrato-servicios-profesionales" && /300 000 fijos/.test(wr.values.honorarios ?? "") && /Construcciones Ribera/.test(wr.values.cliente ?? ""), wr && JSON.stringify(wr.values).slice(0, 160));
  await host.goto(`/escritos/${wr.id}`);
  check("el escrito generado muestra el contrato redactado", /CONTRATO DE SERVICIOS PROFESIONALES DE ABOGACÍA/i.test(await host.locator("main").innerText()) && /300 000 fijos/.test(await host.locator("main").innerText()));
  for (const k of ["poder-especial-judicial", "contrato-arrendamiento-vivienda", "carta-cierre-expediente"]) {
    const r = await hc.request.get(`/formularios/${k}`);
    check(`la plantilla ${k} abre (200)`, r.status() === 200, r.status());
  }

  /* ---- aviso de almacenamiento ---- */
  const adm = await H.login(ac, "admin@bufete.local", "Admin-bufete-2026");
  await adm.goto("/");
  check("el administrador ve el aviso de que los archivos se pierden con el disco del servidor", (await adm.locator("[data-testid=aviso-almacenamiento]").count()) === 1 && /se pierden/.test(await adm.locator("[data-testid=aviso-almacenamiento]").innerText()));
  await axeOf(adm, "panel del administrador con el aviso");
  await host.goto("/");
  check("la abogada (sin permiso de seguridad) no lo ve", (await host.locator("[data-testid=aviso-almacenamiento]").count()) === 0);

  /* ---- comentarios del cliente ---- */
  await host.goto("/expedientes/1/video");
  await host.fill("[data-testid=nueva-cita] input[name=title]", "Comentarios");
  await host.click("[data-testid=nueva-cita] button");
  const link = await host.locator("[data-testid=enlace-cita-url]").inputValue();
  const rid = (await one("select id from video_rooms order by id desc limit 1")).id;
  await host.goto(`/video/${rid}`);
  await host.click("[data-testid=entrar-sala]");
  await host.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  const guest = await gc.newPage();
  guest.on("pageerror", (e) => jserrors.push("guest: " + e.message));
  await guest.goto(link); await guest.waitForURL(/\/cita$/);
  await guest.fill("[data-testid=nombre-cliente]", "Ana Mora Prueba");
  await guest.click("[data-testid=entrar-sala]");
  await guest.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  check("los dos conectados", await waitFor(async () => (await attr(host, "[data-testid=cita-sala]", "data-conn")) === "connected" && (await attr(guest, "[data-testid=cita-sala]", "data-conn")) === "connected", 40000));
  check("sin presentar nada, el cliente no ve el cuadro de comentarios", (await guest.locator("[data-testid=comentario-form]").count()) === 0);
  check("y la abogada no ve la lista de comentarios todavía", (await host.locator("[data-testid=comentarios-cliente]").count()) === 0);

  await host.click("[data-testid=presentar-documento]");
  await host.locator("[data-testid=lista-presentables] li", { hasText: "CMT-contrato.pdf" }).locator("button").click();
  await host.locator("[data-testid=documento-presentado]").waitFor({ timeout: 8000 });
  check("al presentar, el cliente ve el cuadro de comentarios", await waitFor(async () => (await guest.locator("[data-testid=comentario-form]").count()) === 1, 10000));
  check("   el botón «Enviar» está apagado mientras no escribe nada", await guest.locator("[data-testid=comentario-enviar]").isDisabled());
  check("   y el cuadro tiene etiqueta (accesible)", (await guest.locator("label[for=comentario-cliente]").count()) === 1);
  await guest.fill("[data-testid=comentario-texto]", "¿Por qué dice tres meses de renta?");
  await guest.click("[data-testid=comentario-enviar]");
  check("el cliente ve «Enviado»", await guest.locator("[data-testid=comentario-enviado]").waitFor({ timeout: 8000 }).then(() => true).catch(() => false));
  check("   y el cuadro queda vacío", (await guest.locator("[data-testid=comentario-texto]").inputValue()) === "");
  const c1 = await one("select * from video_comments where room_id=$1 order by id limit 1", [rid]);
  check("queda guardado con el documento y la página que se mostraban", c1 && c1.doc_name === "CMT-contrato.pdf" && c1.page === 1 && c1.body === "¿Por qué dice tres meses de renta?", JSON.stringify(c1));
  check("la abogada lo ve en la sala, con a qué se refería", await waitFor(async () => /tres meses de renta/.test(await host.locator("[data-testid=comentarios-cliente]").innerText().catch(() => "")), 10000) && /CMT-contrato\.pdf/.test(await host.locator("[data-testid=comentarios-cliente]").innerText()));
  // página 2
  await host.click("button[aria-label='Página siguiente']");
  await waitFor(async () => (await one("select presenting_page p from video_rooms where id=$1", [rid])).p === 2, 8000);
  await guest.fill("[data-testid=comentario-texto]", "<img src=x onerror=alert(1)> ¿y esta página?");
  await guest.click("[data-testid=comentario-enviar]");
  await guest.locator("[data-testid=comentario-enviado]").waitFor({ timeout: 8000 });
  const c2 = await one("select * from video_comments where room_id=$1 order by id desc limit 1", [rid]);
  check("el segundo comentario lleva la página 2", c2.page === 2, c2.page);
  const html = await host.locator("[data-testid=comentarios-cliente]").innerHTML();
  check("un comentario con HTML se muestra como texto, no se ejecuta", await waitFor(async () => (await host.locator("[data-testid=comentarios-cliente]").innerHTML()).includes("&lt;img"), 8000) && (await host.locator("[data-testid=comentarios-cliente] img").count()) === 0, html.slice(0, 80));
  await axeOf(host, "sala de la abogada con comentarios");
  await axeOf(guest, "pantalla del cliente con el cuadro de comentarios");

  /* ---- límites y permisos ---- */
  const peer = await guest.evaluate((k) => sessionStorage.getItem(k), `cita-peer-${rid}`);
  const post = (ctx, data, headers = {}) => ctx.request.post(`/api/video/${rid}/comentario`, { data, headers: { ...(peer ? { "x-peer": peer } : {}), ...headers } });
  const long = await post(gc, { text: "a".repeat(301) });
  check("un comentario de más de 300 caracteres se rechaza (400)", long.status() === 400, long.status());
  const empty = await post(gc, { text: "   " });
  check("uno vacío se rechaza (400)", empty.status() === 400, empty.status());
  const asHost = await hc.request.post(`/api/video/${rid}/comentario`, { data: { text: "hola" } });
  check("la abogada no puede comentar «como cliente»", [400, 401, 403, 404].includes(asHost.status()) && asHost.status() !== 200, asHost.status());
  const anon = await (await b.newContext({ baseURL: BASE })).request.post(`/api/video/${rid}/comentario`, { data: { text: "hola" } });
  check("sin sesión ni enlace no se puede comentar", [401, 403, 404].includes(anon.status()), anon.status());
  const noJson = await gc.request.post(`/api/video/${rid}/comentario`, { data: "text=hola", headers: { "Content-Type": "text/plain" } });
  check("un POST que no es JSON se rechaza", [400, 403, 415].includes(noJson.status()), noJson.status());
  const marcos = await H.login(mc, "marcos@bufete.local", "demo-bufete-2026");
  const view = await mc.request.get(`/api/video/${rid}/vista`);
  check("otra persona del despacho sin acceso a este expediente no ve la sala ni los comentarios", view.status() !== 200 || !(await view.text()).includes("tres meses"), view.status());
  const peerView = await gc.request.get(`/api/video/${rid}/vista`, { headers: peer ? { "x-peer": peer } : {} });
  const pv = peerView.status() === 200 ? await peerView.text() : "";
  check("el cliente no recibe la lista de comentarios en lo que le manda el servidor", !pv.includes("\"comments\"") && !pv.includes("tres meses"), peerView.status());
  // tope por cita
  await q("insert into video_comments (room_id, body) select $1, 'relleno' from generate_series(1, 40)", [rid]);
  const over = await post(gc, { text: "uno más" });
  check("pasado el tope de comentarios por cita se rechaza (429)", over.status() === 429, over.status());
  await q("delete from video_comments where body='relleno'");

  /* ---- la nota de cierre ---- */
  await host.click("[data-testid=terminar-cita]");
  await host.locator("[data-testid=cita-terminada]").waitFor({ timeout: 20000 });
  const note = await one("select body from matter_notes where matter_id=1 order by id desc limit 1");
  console.log(note.body);
  check("la nota del expediente trae los comentarios del cliente con su contexto", /Comentarios del cliente durante la cita:/.test(note.body) && /CMT-contrato\.pdf: «¿Por qué dice tres meses de renta\?»/.test(note.body) && /CMT-contrato\.pdf, pág\. 2: «<img/.test(note.body));
  check("sin errores de JavaScript", jserrors.length === 0, jserrors.join(" | "));
  await b.close();
  await H.finish();
})().catch(async (e) => { console.error(e); H.check("terminó sin excepciones", false, e.message); await H.finish(1); });
