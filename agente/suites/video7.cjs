// Presentar un documento del expediente durante la cita: solo ese documento, solo mientras la abogada siga en la sala.
const H = require("./h.cjs");
const { check, q, one, waitFor, sleep, STORE, fs, BASE } = H;
const crypto = require("crypto");
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const axeOf = async (page, label) => {
  await page.waitForFunction(() => document.title.length > 0, null, { timeout: 8000 }).catch(() => {});
  await page.addScriptTag({ content: axeSrc });
  const r = await page.evaluate(async () => { const x = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } }); return x.violations.map((v) => `${v.id}:${v.nodes.length}:${(v.nodes[0]?.html ?? "").slice(0, 90)}`); });
  check(`accesibilidad: ${label}`, r.length === 0, r.join(" | "));
};
const attr = (p, sel, a) => p.locator(sel).first().getAttribute(a).catch(() => null);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R 4 0 R 5 0 R]/Count 3>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\n4 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\n5 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

async function addDoc(matterId, name, category, data) {
  const key = crypto.randomUUID() + (name.includes(".") ? "." + name.split(".").pop() : "");
  fs.mkdirSync(STORE, { recursive: true });
  fs.writeFileSync(`${STORE}/${key}`, data);
  const mime = name.endsWith(".pdf") ? "application/pdf" : name.endsWith(".png") ? "image/png" : "application/octet-stream";
  return (await one("insert into documents (matter_id, name, category, mime_type, size_bytes, storage_key, uploaded_by_id) values ($1,$2,$3,$4,$5,$6,3) returning id", [matterId, name, category, mime, data.length, key])).id;
}

(async () => {
  await q("delete from video_rooms");
  await q("delete from documents where name like 'PRES-%'");
  const pdfId = await addDoc(1, "PRES-contrato-prueba.pdf", "Contrato", PDF);
  const pngId = await addDoc(1, "PRES-foto-prueba.png", "Prueba", PNG);
  const docxId = await addDoc(1, "PRES-escrito.docx", "Escrito", Buffer.from("PK\x03\x04"));
  const txtId = await addDoc(1, "PRES-notas.txt", "Notas", Buffer.from("hola"));
  const fakePdfId = await addDoc(1, "PRES-falso.pdf", "Contrato", Buffer.from("<html>no soy un pdf</html>"));
  const otherId = await addDoc(2, "PRES-otro-expediente.pdf", "Contrato", PDF);

  const browser = await H.launch();
  const hc = await H.ctxFor(browser), gc = await H.ctxFor(browser), mc = await H.ctxFor(browser), anon = await browser.newContext({ baseURL: BASE });
  const host = await H.login(hc, "lucia@bufete.local", "demo-bufete-2026");
  const marcos = await H.login(mc, "marcos@bufete.local", "demo-bufete-2026");
  host.on("dialog", (d) => d.accept());
  if (process.env.DBG) { host.on("request", (r) => /presentar/.test(r.url()) && console.log("REQ", Date.now() % 100000, r.method(), r.postData())); host.on("response", (r) => /presentar/.test(r.url()) && console.log("RES", Date.now() % 100000, r.status())); }
  const jserrors = [];
  host.on("pageerror", (e) => jserrors.push("host: " + e.message));

  // sala y enlace
  await host.goto("/expedientes/1/video");
  await host.fill("[data-testid=nueva-cita] input[name=title]", "Presentar documento");
  await host.click("[data-testid=nueva-cita] button");
  const link = await host.locator("[data-testid=enlace-cita-url]").inputValue();
  const room = await one("select * from video_rooms order by id desc limit 1");
  const rid = room.id;
  const guest = await gc.newPage();
  guest.on("pageerror", (e) => jserrors.push("guest: " + e.message));
  await guest.goto(link); await guest.waitForURL(/\/cita$/);
  await host.goto(`/video/${rid}`);
  await host.click("[data-testid=entrar-sala]");
  await host.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  await guest.fill("[data-testid=nombre-cliente]", "Ana Mora Prueba");
  await guest.click("[data-testid=entrar-sala]");
  await guest.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  check("los dos entran a la sala", await waitFor(async () => (await attr(host, "[data-testid=cita-sala]", "data-other")) === "si", 20000));

  const peer = await guest.evaluate((k) => sessionStorage.getItem(k), `cita-peer-${rid}`);
  const api = (ctx, path, opts) => ctx.request.fetch(`/api/video/${rid}/${path}`, opts);
  const post = (ctx, body, headers = {}) => api(ctx, "presentar", { method: "POST", data: body, headers: { "Content-Type": "application/json", ...headers } });

  /* ---- quién puede ---- */
  check("la abogada ve «Presentar documento»; el cliente no tiene ese botón", (await host.locator("[data-testid=presentar-documento]").count()) === 1 && (await guest.locator("[data-testid=presentar-documento]").count()) === 0);
  check("el cliente no puede ver la lista de documentos del expediente", (await api(gc, "documentos", { headers: { "x-peer": peer } })).status() === 403);
  check("el cliente no puede empezar a presentar nada", (await post(gc, { documentId: pdfId }, { "x-peer": peer })).status() === 403);
  check("y la base sigue sin presentación", (await one("select presenting_document_id d from video_rooms where id=$1", [rid])).d === null);
  check("la asistente (sin acceso a la sala) no puede ni consultar la lista", (await api(mc, "documentos")).status() === 404);
  check("sin sesión ni enlace, nada", (await api(anon, "documentos")).status() === 404 && (await post(anon, { documentId: pdfId })).status() === 404);
  check("la petición debe ser JSON (no sirve un formulario de otro sitio)", (await api(hc, "presentar", { method: "POST", form: { documentId: String(pdfId) } })).status() === 400);

  /* ---- reglas de documentos ---- */
  check("un documento de otro expediente se rechaza (404)", (await post(hc, { documentId: otherId })).status() === 404);
  check("un Word no se puede presentar (415)", (await post(hc, { documentId: docxId })).status() === 415);
  check("un texto no se puede presentar (415)", (await post(hc, { documentId: txtId })).status() === 415);
  check("un documento que no existe (404)", (await post(hc, { documentId: 99999999 })).status() === 404);
  for (const bad of ["abc", 1.5, {}, [1]]) check(`documentId «${JSON.stringify(bad)}» no válido (400)`, (await post(hc, { documentId: bad })).status() === 400);
  check("página 0 o 10000 no válidas (400)", (await post(hc, { documentId: pdfId, page: 0 })).status() === 400 && (await post(hc, { documentId: pdfId, page: 10000 })).status() === 400);
  check("nada de eso dejó una presentación", (await one("select presenting_document_id d from video_rooms where id=$1", [rid])).d === null);
  check("cambiar de página sin presentar nada: 400", (await post(hc, { page: 2 })).status() === 400);
  check("dejar de presentar cuando no hay nada es inofensivo", (await post(hc, { documentId: null })).status() === 200);

  /* ---- el selector ---- */
  await host.click("[data-testid=presentar-documento]");
  await host.locator("[data-testid=selector-presentar]").waitFor({ timeout: 8000 });
  const listTxt = await host.locator("[data-testid=lista-presentables]").innerText();
  check("el selector lista los PDF e imágenes del expediente", /PRES-contrato-prueba\.pdf/.test(listTxt) && /PRES-foto-prueba\.png/.test(listTxt));
  check("   y no los Word, textos ni grabaciones", !/docx|\.txt|\.webm/.test(listTxt));
  check("   ni los de otro expediente", !/otro-expediente/.test(listTxt));
  await axeOf(host, "selector de documentos (escritorio)");

  /* ---- presentar un PDF ---- */
  await host.locator("[data-testid=lista-presentables] li", { hasText: "PRES-contrato-prueba.pdf" }).locator("button").click();
  await host.locator("[data-testid=documento-presentado]").waitFor({ timeout: 8000 });
  const st = await one("select presenting_document_id d, presenting_page p, presenting_since s from video_rooms where id=$1", [rid]);
  check("queda presentando ese documento, página 1", st.d === pdfId && st.p === 1 && !!st.s);
  check("la abogada ve el documento con sus controles", (await host.locator("[data-testid=marco-presentado]").count()) === 1 && (await host.locator("[data-testid=dejar-de-presentar]").count()) === 1);
  check("la cita sigue siendo visible (el video se reduce, no desaparece)", (await host.locator("[data-testid=video-remoto]").count()) === 1);
  check("el cliente ve el documento en pocos segundos", await waitFor(async () => (await guest.locator("[data-testid=documento-presentado]").count()) === 1, 8000));
  const gsrc = await attr(guest, "[data-testid=marco-presentado]", "src");
  check("el marco del cliente apunta al documento presentado, con su identificador de visita", new RegExp(`presentacion\\?d=${pdfId}&s=\\d+&p=${peer}`).test(gsrc ?? ""), gsrc);
  check("el cliente NO tiene controles de presentación", (await guest.locator("[data-testid=dejar-de-presentar]").count()) === 0 && (await guest.locator("[data-testid=pagina-presentada]").count()) === 0);
  check("el aviso del cliente dice que solo ve ese documento", /Solo ves el documento/.test(await guest.locator("[data-testid=documento-presentado]").innerText()));
  check("el nombre del documento se muestra a los dos", /PRES-contrato-prueba\.pdf/.test(await guest.locator("[data-testid=documento-presentado]").innerText()));

  /* ---- lo que el cliente puede y no puede pedir ---- */
  const asGuest = (path, headers) => gc.request.get(path, { headers, maxRedirects: 0 });
  const okRes = await asGuest(`/api/video/${rid}/presentacion?d=${pdfId}&p=${peer}`);
  check("el cliente descarga el documento presentado (PDF)", okRes.status() === 200 && /application\/pdf/.test(okRes.headers()["content-type"]) && (await okRes.body()).subarray(0, 5).toString() === "%PDF-");
  check("la respuesta solo se puede enmarcar en la propia app y no se guarda en caché", okRes.headers()["x-frame-options"] === "SAMEORIGIN" && okRes.headers()["cache-control"] === "private, no-store" && okRes.headers()["x-content-type-options"] === "nosniff");
  check("otro documento del MISMO expediente: no encontrado", (await asGuest(`/api/video/${rid}/presentacion?d=${pngId}&p=${peer}`)).status() === 404);
  check("un documento de otro expediente: no encontrado", (await asGuest(`/api/video/${rid}/presentacion?d=${otherId}&p=${peer}`)).status() === 404);
  check("sin su identificador de visita: no encontrado", (await asGuest(`/api/video/${rid}/presentacion?d=${pdfId}`)).status() === 404);
  check("con un identificador ajeno: no encontrado", (await asGuest(`/api/video/${rid}/presentacion?d=${pdfId}&p=${"0".repeat(32)}`)).status() === 404);
  check("sin su enlace (otro navegador): no encontrado", (await anon.request.get(`/api/video/${rid}/presentacion?d=${pdfId}&p=${peer}`)).status() === 404);
  check("el cliente sigue sin acceso a las rutas normales de documentos", [(await gc.request.get(`/api/documentos/${pdfId}`, { maxRedirects: 0 })).status(), (await gc.request.get(`/api/documentos/${pdfId}/ver`, { maxRedirects: 0 })).status()].every((s) => s === 401 || (s >= 300 && s < 400) || s === 404));
  check("la asistente (otra persona) no recibe el documento presentado", (await mc.request.get(`/api/video/${rid}/presentacion?d=${pdfId}`)).status() === 404);
  check("la abogada también lo recibe sin identificador de visita", (await hc.request.get(`/api/video/${rid}/presentacion?d=${pdfId}`)).status() === 200);
  check("el cliente tampoco puede abrir /documentos ni el expediente", (await gc.request.get(`/documentos/${pdfId}`, { maxRedirects: 0 })).status() >= 300 && (await gc.request.get(`/expedientes/1`, { maxRedirects: 0 })).status() >= 300);

  /* ---- cambiar de página ---- */
  await host.fill("[data-testid=pagina-presentada]", "3");
  await host.press("[data-testid=pagina-presentada]", "Enter");
  check("la página queda guardada (3)", await waitFor(async () => (await one("select presenting_page p from video_rooms where id=$1", [rid])).p === 3, 6000));
  check("el cliente va a la página 3", await waitFor(async () => /#page=3(&|$)/.test((await attr(guest, "[data-testid=marco-presentado]", "src")) ?? ""), 8000));
  check("el cliente NO recargó el documento al cambiar de página (misma carga)", (await attr(guest, "[data-testid=documento-presentado]", "data-doc")) === String(pdfId));
  await host.click("button[aria-label='Página siguiente']");
  check("«›» avanza a la 4", await waitFor(async () => (await one("select presenting_page p from video_rooms where id=$1", [rid])).p === 4, 6000));
  await host.click("button[aria-label='Página anterior']");
  check("«‹» regresa a la 3", await waitFor(async () => (await one("select presenting_page p from video_rooms where id=$1", [rid])).p === 3, 6000));
  check("un número inválido en la caja no cambia nada", (await post(hc, { page: "x" })).status() === 400);

  /* ---- ajustes de pantalla: móvil y oscuro, claro y escritorio ---- */
  await axeOf(host, "abogada presentando (escritorio)");
  await axeOf(guest, "cliente viendo el documento (escritorio)");
  check("sin desplazamiento horizontal (escritorio)", await guest.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));

  /* ---- detener ---- */
  await host.click("[data-testid=dejar-de-presentar]");
  check("al dejar de presentar, la base queda limpia", await waitFor(async () => (await one("select presenting_document_id d, presenting_page p from video_rooms where id=$1", [rid])).d === null, 6000));
  check("el cliente deja de ver el documento", await waitFor(async () => (await guest.locator("[data-testid=documento-presentado]").count()) === 0, 8000));
  check("y ya no puede pedirlo", (await asGuest(`/api/video/${rid}/presentacion?d=${pdfId}&p=${peer}`)).status() === 404);
  check("la página vuelve a 1 para la próxima", (await one("select presenting_page p from video_rooms where id=$1", [rid])).p === 1);

  /* ---- presentar una imagen ---- */
  await host.click("[data-testid=presentar-documento]");
  await host.locator("[data-testid=lista-presentables] li", { hasText: "PRES-foto-prueba.png" }).locator("button").click();
  await host.locator("[data-testid=imagen-presentada]").waitFor({ timeout: 8000 });
  check("una imagen se presenta sin controles de página", (await host.locator("[data-testid=pagina-presentada]").count()) === 0);
  await guest.locator("[data-testid=imagen-presentada]").waitFor({ timeout: 8000 });
  check("el cliente la ve cargada", await waitFor(() => guest.evaluate(() => { const i = document.querySelector("[data-testid=imagen-presentada]"); return !!i && i.complete && i.naturalWidth > 0; }), 8000));
  const imgRes = await asGuest(`/api/video/${rid}/presentacion?d=${pngId}&p=${peer}`);
  check("la imagen sale con su tipo y una política que bloquea todo lo demás", imgRes.status() === 200 && /image\/png/.test(imgRes.headers()["content-type"]) && /default-src 'none'/.test(imgRes.headers()["content-security-policy"] ?? ""));
  await host.click("[data-testid=dejar-de-presentar]");

  /* ---- un archivo que dice ser PDF pero no lo es ---- */
  check("un «PDF» falso se acepta para elegirlo pero no se entrega (415)", (await post(hc, { documentId: fakePdfId })).status() === 200 && (await asGuest(`/api/video/${rid}/presentacion?d=${fakePdfId}&p=${peer}`)).status() === 415);
  await post(hc, { documentId: null });

  /* ---- si la abogada se sale de la pantalla de la cita, se deja de presentar ---- */
  const present = async () => { const r = await post(hc, { documentId: pdfId }); await sleep(1800); return r.status() === 200; };
  const guestSees = (n) => waitFor(async () => (await guest.locator("[data-testid=documento-presentado]").count()) === n, 16000);
  check("(preparación) presentar de nuevo", await present() && await guestSees(1));
  await host.locator("a[href='/clientes']").first().click();
  const colgar = host.getByRole("button", { name: "Colgar y salir" });
  check("al salir de la cita se pregunta antes de colgar", await waitFor(async () => colgar.isVisible(), 8000));
  await colgar.click();
  await host.waitForURL(/\/clientes/);
  check("la abogada entra a Clientes: se deja de presentar", await waitFor(async () => (await one("select presenting_document_id d from video_rooms where id=$1", [rid])).d === null, 14000));
  check("   y el cliente deja de ver el documento", await guestSees(0));
  check("   y no puede pedirlo", (await asGuest(`/api/video/${rid}/presentacion?d=${pdfId}&p=${peer}`)).status() === 404);

  await host.goto(`/video/${rid}`);
  await host.click("[data-testid=entrar-sala]");
  await host.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  check("al volver a la sala no se retoma la presentación sola", (await host.locator("[data-testid=documento-presentado]").count()) === 0 && (await guest.locator("[data-testid=documento-presentado]").count()) === 0);

  check("(preparación) presentar otra vez", await present() && await guestSees(1));
  await host.goto("/facturas");
  check("la abogada entra a Facturas (página completa): se deja de presentar", await waitFor(async () => (await one("select presenting_document_id d from video_rooms where id=$1", [rid])).d === null, 14000));
  check("   y el cliente deja de ver el documento", await guestSees(0));

  await host.goto(`/video/${rid}`);
  await host.click("[data-testid=entrar-sala]");
  await host.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  check("(preparación) presentar para la prueba de cierre brusco", await present() && await guestSees(1));
  // Cierre brusco: el navegador no avisa. El servidor deja de presentar solo cuando ella deja de consultar.
  await hc.setOffline(true); // el navegador de la abogada se queda sin conexión: ni consulta ni avisa
  await sleep(2500);
  await q("update video_rooms set host_seen_at = now() - interval '2 minutes' where id=$1", [rid]);
  check("con la abogada ausente, el servidor ya no entrega el documento", (await asGuest(`/api/video/${rid}/presentacion?d=${pdfId}&p=${peer}`)).status() === 404);
  check("   y el cliente deja de verlo", await guestSees(0));
  check("   y la base queda limpia", await waitFor(async () => (await one("select presenting_document_id d from video_rooms where id=$1", [rid])).d === null, 6000));

  /* ---- fin de la cita y enlace ---- */
  await hc.setOffline(false);
  await host.reload();
  await host.click("[data-testid=entrar-sala]");
  await host.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  check("(preparación) presentar antes de terminar", await present() && await guestSees(1));
  await q("update video_rooms set link_expires_at = now() - interval '1 minute' where id=$1", [rid]);
  check("si el enlace del cliente vence, deja de recibir el documento", (await asGuest(`/api/video/${rid}/presentacion?d=${pdfId}&p=${peer}`)).status() === 404);
  await q("update video_rooms set link_expires_at = now() + interval '2 hours' where id=$1", [rid]);
  await host.click("[data-testid=terminar-cita]");
  check("al terminar la cita se borra la presentación", await waitFor(async () => { const r = await one("select presenting_document_id d, status from video_rooms where id=$1", [rid]); return r.d === null && r.status === "finalizada"; }, 8000));
  check("   y el documento ya no se entrega", [404, 410].includes((await asGuest(`/api/video/${rid}/presentacion?d=${pdfId}&p=${peer}`)).status()));

  /* ---- registro ---- */
  check("queda anotado quién presentó qué", (await one("select count(*)::int c from security_events where kind='video_presentacion_iniciada' and detail like '%PRES-contrato-prueba.pdf%'")).c >= 2);
  check("y cada vez que se dejó de presentar", (await one("select count(*)::int c from security_events where kind='video_presentacion_detenida'")).c >= 2);

  /* ---- teléfono, claro y oscuro (otra cita) ---- */
  for (const [label, scheme] of [["móvil claro", "light"], ["móvil oscuro", "dark"]]) {
    await q("update matters set visibility='abierto'");
    const hc2 = await browser.newContext({ baseURL: BASE, viewport: { width: 375, height: 760 }, colorScheme: scheme, permissions: ["camera", "microphone"] });
    const gc2 = await browser.newContext({ baseURL: BASE, viewport: { width: 375, height: 760 }, colorScheme: scheme, permissions: ["camera", "microphone"] });
    const h2 = await H.login(hc2, "lucia@bufete.local", "demo-bufete-2026");
    await h2.goto("/expedientes/1/video");
    await h2.fill("[data-testid=nueva-cita] input[name=title]", `Móvil ${label}`);
    await h2.click("[data-testid=nueva-cita] button");
    const l2 = await h2.locator("[data-testid=enlace-cita-url]").inputValue();
    const r2 = (await one("select id from video_rooms order by id desc limit 1")).id;
    const g2 = await gc2.newPage();
    await g2.goto(l2); await g2.waitForURL(/\/cita$/);
    await h2.goto(`/video/${r2}`); await h2.click("[data-testid=entrar-sala]"); await h2.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
    await g2.fill("[data-testid=nombre-cliente]", "Ana Mora Prueba"); await g2.click("[data-testid=entrar-sala]"); await g2.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
    await waitFor(async () => (await attr(h2, "[data-testid=cita-sala]", "data-other")) === "si", 20000);
    await h2.click("[data-testid=presentar-documento]");
    await h2.locator("[data-testid=lista-presentables]").waitFor({ timeout: 8000 });
    await axeOf(h2, `selector (${label})`);
    check(`el selector no desborda (${label})`, await h2.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await h2.locator("[data-testid=lista-presentables] li", { hasText: "PRES-contrato-prueba.pdf" }).locator("button").click();
    await h2.locator("[data-testid=documento-presentado]").waitFor({ timeout: 8000 });
    await g2.locator("[data-testid=documento-presentado]").waitFor({ timeout: 10000 });
    await axeOf(h2, `abogada presentando (${label})`);
    await axeOf(g2, `cliente viendo (${label})`);
    check(`sin desplazamiento horizontal con el documento (${label})`, (await h2.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)) && (await g2.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)));
    const small = await h2.evaluate(() => [...document.querySelectorAll("[data-testid=documento-presentado] button")].filter((b) => b.getBoundingClientRect().height < 40).map((b) => b.textContent));
    check(`botones táctiles de 40 px o más (${label})`, small.length === 0, small.join(","));
    await hc2.close(); await gc2.close();
  }

  check("sin errores de JavaScript en las pantallas", jserrors.length === 0, jserrors.join(" | "));
  await q("delete from video_rooms");
  await q("update matters set visibility='abierto'");
  await browser.close();
  await H.finish();
})().catch(async (e) => { console.error("ERROR", e); await H.finish(1); });
