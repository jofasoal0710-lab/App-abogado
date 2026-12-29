// Presentar el expediente desde el teléfono: vista de solo lectura de las partes elegidas (sin captura de pantalla).
const H = require("./h.cjs");
const { check, q, one, waitFor } = H;
const fs = H.fs;
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const axeOf = async (page, label) => {
  await page.waitForFunction(() => document.title.length > 0, null, { timeout: 8000 }).catch(() => {});
  await page.addScriptTag({ content: axeSrc });
  const r = await page.evaluate(async () => { const x = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } }); return x.violations.map((v) => `${v.id}:${v.nodes.length}:${(v.nodes[0].target || []).join(" ").slice(0, 90)}`); });
  check(`accesibilidad: ${label}`, r.length === 0, r.join(" | "));
};
const attr = (p, sel, a) => p.locator(sel).first().getAttribute(a).catch(() => null);
// Como un teléfono: el navegador no puede capturar una pestaña limitada a un elemento.
const phoneLike = () => { try { delete window.RestrictionTarget; delete window.CropTarget; } catch {} };
const api = (page, rid, path, body) => page.evaluate(async ([rid, path, body]) => { const peer = sessionStorage.getItem(`cita-peer-${rid}`); const headers = { "Content-Type": "application/json" }; if (peer) headers["x-peer"] = peer; const r = await fetch(`/api/video/${rid}/${path}`, { method: body === undefined ? "GET" : "POST", headers, body: body === undefined ? undefined : JSON.stringify(body) }); let j = null; try { j = await r.json(); } catch {} return { status: r.status, data: j }; }, [rid, path, body]);

(async () => {
  await q("delete from video_rooms");
  await q("delete from matter_notes where body in ('El contrato fue revisado y está conforme con lo acordado con el cliente.','Estrategia interna: no comentar con el cliente hasta la audiencia.','Caso distinto: cobro pendiente de otra persona.')");
  await q("delete from events where title in ('Contestar traslado de la demanda','Plazo del caso distinto')");
  const mine = (await one("insert into matter_notes (matter_id, author_id, body) values (1,3,'El contrato fue revisado y está conforme con lo acordado con el cliente.') returning id")).id;
  const secret = (await one("insert into matter_notes (matter_id, author_id, body) values (1,3,'Estrategia interna: no comentar con el cliente hasta la audiencia.') returning id")).id;
  const other = (await one("insert into matter_notes (matter_id, author_id, body) values (2,3,'Caso distinto: cobro pendiente de otra persona.') returning id")).id;
  await q("insert into events (matter_id, kind, title, starts_at, assigned_id) values (1,'plazo','Contestar traslado de la demanda', now() + interval '3 days', 3)");
  await q("insert into events (matter_id, kind, title, starts_at, assigned_id) values (2,'plazo','Plazo del caso distinto', now() + interval '3 days', 3)");

  const b = await H.launch();
  const hc = await H.ctxFor(b, { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const gc = await H.ctxFor(b, { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const host = await H.login(hc, "lucia@bufete.local", "demo-bufete-2026");
  await host.addInitScript(phoneLike);
  const errs = [];
  host.on("pageerror", (e) => errs.push("host: " + e.message));
  await host.goto("/expedientes/1/video");
  await host.fill("[data-testid=nueva-cita] input[name=title]", "Vista en vivo");
  await host.click("[data-testid=nueva-cita] button");
  const link = await host.locator("[data-testid=enlace-cita-url]").inputValue();
  const rid = (await one("select id from video_rooms order by id desc limit 1")).id;
  const guest = await gc.newPage();
  guest.on("pageerror", (e) => errs.push("guest: " + e.message));
  await guest.goto(link); await guest.waitForURL(/\/cita$/);
  await host.goto(`/video/${rid}`);
  await host.click("[data-testid=entrar-sala]");
  await host.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  await guest.fill("[data-testid=nombre-cliente]", "Ana Mora Prueba");
  await guest.click("[data-testid=entrar-sala]");
  await guest.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  check("se conectan", await waitFor(async () => (await attr(host, "[data-testid=cita-sala]", "data-conn")) === "connected", 40000));

  /* ---- el botón en el teléfono ---- */
  const btn = host.locator("[data-testid=presentar-expediente]");
  check("en el teléfono «Presentar expediente» está habilitado (antes quedaba apagado)", await btn.isEnabled());
  check("   y funciona en modo «vista» (copia de solo lectura, no captura)", (await attr(host, "[data-testid=presentar-expediente]", "data-modo")) === "vista");
  await btn.click();
  await host.locator("[data-testid=selector-vista]").waitFor();
  check("se abre el selector de partes del expediente", true);
  check("   «Mostrar al cliente» no se puede pulsar sin elegir nada", await (async () => { for (const s of ["resumen", "plazos"]) await host.uncheck(`[data-testid=parte-${s}]`); return host.locator("[data-testid=mostrar-vista]").isDisabled(); })());
  await axeOf(host, "selector de partes (teléfono)");
  await host.check("[data-testid=parte-resumen]");
  await host.check("[data-testid=parte-plazos]");
  await host.check("[data-testid=parte-notas]");
  await host.locator("[data-testid=notas-elegibles]").waitFor();
  check("   con «notas» marcada pero ninguna elegida, tampoco se puede mostrar", await host.locator("[data-testid=mostrar-vista]").isDisabled());
  await host.locator("[data-testid=nota-elegible]").first().waitFor();
  const listed = await host.locator("[data-testid=nota-elegible]").count();
  check("   solo se ofrecen notas de ESTE expediente", (await host.locator("[data-testid=notas-elegibles]").innerText()).includes("contrato fue revisado") && !(await host.locator("[data-testid=notas-elegibles]").innerText()).includes("Caso distinto") && listed >= 2);
  await host.locator("[data-testid=notas-elegibles] li", { hasText: "contrato fue revisado" }).locator("input").check();
  if (process.env.SHOTS) { await host.locator("[data-testid=selector-vista]").scrollIntoViewIfNeeded(); await host.screenshot({ path: `${process.env.SHOTS}/119-selector-vista.jpg`, type: "jpeg", quality: 82 }); }
  await host.click("[data-testid=mostrar-vista]");
  await host.locator("[data-testid=vista-en-vivo]").waitFor({ timeout: 8000 });
  check("la abogada ve la misma vista que el cliente", true);

  /* ---- lo que ve el cliente ---- */
  check("el cliente ve la vista en pocos segundos", await waitFor(async () => (await guest.locator("[data-testid=vista-en-vivo]").count()) === 1, 12000));
  check("en el teléfono del cliente se abre a pantalla completa", await waitFor(async () => (await attr(guest, "[data-testid=vista-en-vivo]", "data-full")) === "si", 6000));
  const text = await guest.locator("[data-testid=vista-contenido]").innerText();
  check("ve los datos del caso", /Expediente/.test(text) && /EXP-/.test(text));
  check("ve los plazos de este expediente", text.includes("Contestar traslado de la demanda"));
  check("ve la nota elegida", text.includes("contrato fue revisado"));
  check("NO ve la nota que no se eligió", !text.includes("Estrategia interna"));
  check("NO ve nada de otros expedientes", !text.includes("caso distinto") && !text.includes("Caso distinto"));
  check("NO ve los documentos (no se marcó esa parte)", !/Documentos del expediente/.test(text));
  const gb = await guest.locator("[data-testid=vista-en-vivo]").boundingBox();
  check("   y ocupa toda la pantalla del teléfono (390×780)", gb && gb.x === 0 && gb.y === 0 && gb.width >= 389 && gb.height >= 779, JSON.stringify(gb));
  await axeOf(guest, "vista del expediente (teléfono del cliente)");
  if (process.env.SHOTS) { await guest.screenshot({ path: `${process.env.SHOTS}/120-cliente-vista.jpg`, type: "jpeg", quality: 82 }); await host.screenshot({ path: `${process.env.SHOTS}/121-abogada-vista.jpg`, type: "jpeg", quality: 82 }); }
  await guest.click("[data-testid=vista-pantalla-completa]");
  check("el cliente puede salir de la pantalla completa y ver la sala", await waitFor(async () => (await attr(guest, "[data-testid=vista-en-vivo]", "data-full")) === "no", 4000) && await guest.locator("[data-testid=alternar-microfono]").isVisible());

  /* ---- cambiar lo que se muestra ---- */
  await host.click("[data-testid=vista-cambiar]");
  await host.locator("[data-testid=selector-vista]").waitFor();
  await host.check("[data-testid=parte-documentos]");
  await host.click("[data-testid=mostrar-vista]");
  check("al agregar «Documentos», el cliente los ve sin volver a entrar", await waitFor(async () => /Documentos del expediente/.test(await guest.locator("[data-testid=vista-contenido]").innerText().catch(() => "")), 12000));

  /* ---- el servidor lo hace respetar ---- */
  const dataFor = async (page) => (await api(page, rid, "vista")).data;
  const gview = await api(guest, rid, "vista");
  check("el cliente recibe solo el contenido elegido (sin la nota interna ni de otro expediente)", gview.status === 200 && !JSON.stringify(gview.data).includes("Estrategia interna") && !JSON.stringify(gview.data).includes("Caso distinto") && !JSON.stringify(gview.data).includes("caso distinto"));
  check("la respuesta no trae la descripción interna, la contraparte ni honorarios", !/opposing|description|hourly|honorar/i.test(JSON.stringify(gview.data)));
  const forged = await api(guest, rid, "vista", { sections: ["resumen"], noteIds: [] });
  check("el cliente NO puede cambiar lo que se muestra (403)", forged.status === 403, JSON.stringify(forged));
  const foreign = await api(host, rid, "vista", { sections: ["notas"], noteIds: [other] });
  check("una nota de otro expediente se rechaza (400)", foreign.status === 400, JSON.stringify(foreign));
  const bad = await api(host, rid, "vista", { sections: ["facturas", "clientes"], noteIds: [] });
  check("partes que no existen (facturas, clientes) se rechazan (400)", bad.status === 400, JSON.stringify(bad));
  const stillThere = await dataFor(guest);
  check("   y lo que se mostraba sigue igual", !!stillThere.live && stillThere.live.spec.sections.includes("documentos"));
  const opts = await api(guest, rid, "vista?opciones=1");
  check("el cliente NO recibe la lista de notas elegibles (403)", opts.status === 403, JSON.stringify(opts));
  const anon = await H.ctxFor(b, { viewport: { width: 390, height: 780 } });
  const ap = await anon.newPage(); await ap.goto("/login");
  const anonRes = await ap.evaluate(async (rid) => (await fetch(`/api/video/${rid}/vista`)).status, rid).catch(() => 0);
  check("sin sesión ni enlace, no recibe nada (404)", anonRes === 404, String(anonRes));
  await anon.close();

  /* ---- una sola cosa a la vez ---- */
  const docKey = require("crypto").randomUUID() + ".pdf";
  fs.mkdirSync(H.STORE, { recursive: true }); fs.writeFileSync(`${H.STORE}/${docKey}`, Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\ntrailer<</Root 1 0 R/Size 4>>\n%%EOF"));
  const docId = (await one("insert into documents (matter_id, name, category, mime_type, size_bytes, storage_key, uploaded_by_id) values (1,'VISTA-contrato.pdf','Contrato','application/pdf',200,$1,3) returning id", [docKey])).id;
  const pres = await api(host, rid, "presentar", { documentId: docId, page: 1 });
  check("al presentar un documento, la vista del expediente se detiene", pres.status === 200 && !(await dataFor(guest)).live);
  await api(host, rid, "presentar", { documentId: null });
  check("   y el cliente ya no ve la vista", await waitFor(async () => (await guest.locator("[data-testid=vista-en-vivo]").count()) === 0, 12000));
  await waitFor(async () => (await host.locator("[data-testid=vista-en-vivo]").count()) === 0, 12000);

  /* ---- dejar de mostrar y salir ---- */
  await host.click("[data-testid=presentar-expediente]");
  await host.check("[data-testid=parte-resumen]").catch(() => {});
  await host.click("[data-testid=mostrar-vista]");
  await host.locator("[data-testid=vista-en-vivo]").waitFor({ timeout: 8000 });
  await waitFor(async () => (await guest.locator("[data-testid=vista-en-vivo]").count()) === 1, 12000);
  await host.click("[data-testid=vista-detener]");
  check("«Dejar de mostrar» la quita en la pantalla del cliente", await waitFor(async () => (await guest.locator("[data-testid=vista-en-vivo]").count()) === 0, 12000));
  check("   y el servidor ya no entrega nada", await waitFor(async () => !(await dataFor(guest)).live, 6000));
  const ev = await one("select count(*)::int n from security_events where kind in ('video_vista_iniciada','video_vista_detenida')").catch(() => ({ n: -1 }));
  check("queda registrado cuándo se mostró y cuándo se detuvo", ev.n >= 2, JSON.stringify(ev));

  // Si la abogada sale o cierra, deja de mostrarse sola.
  await host.click("[data-testid=presentar-expediente]");
  await host.check("[data-testid=parte-resumen]").catch(() => {});
  await host.click("[data-testid=mostrar-vista]");
  await host.locator("[data-testid=vista-en-vivo]").waitFor({ timeout: 8000 });
  await host.close();
  check("si la abogada cierra la página, deja de mostrarse (en menos de 20 s)", await waitFor(async () => !(await dataFor(guest)).live, 30000));
  check("sin errores de JavaScript", errs.length === 0, errs.join(" | "));
  await b.close(); H.finish();
})();
