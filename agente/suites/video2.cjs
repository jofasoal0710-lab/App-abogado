// Citas en video: límites del servidor, cortes abruptos, enlaces vencidos/renovados/cancelados, móvil y modo oscuro.
const H = require("./h.cjs");
const { check, q, one, sleep, waitFor, fs } = H;
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const attr = (p, sel, a) => p.locator(sel).first().getAttribute(a).catch(() => null);

async function newRoom(host, hours = 2) {
  await host.goto("/expedientes/2/video");
  await host.fill("[data-testid=nueva-cita] input[name=hours]", String(hours));
  await host.fill("[data-testid=nueva-cita] input[name=title]", "Prueba de límites");
  await host.click("[data-testid=nueva-cita] button");
  const link = await host.locator("[data-testid=enlace-cita-url]").inputValue({ timeout: 15000 });
  const room = await one("select * from video_rooms order by id desc limit 1");
  return { link, id: room.id };
}
async function enter(guestCtx, host, link, id, name = "Cliente Prueba") {
  const guest = await guestCtx.newPage();
  await guest.goto(link); await guest.waitForURL(/\/cita$/);
  await host.goto(`/video/${id}`);
  await host.click("[data-testid=entrar-sala]");
  await host.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  await guest.fill("[data-testid=nombre-cliente]", name);
  await guest.click("[data-testid=entrar-sala]");
  await guest.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  await waitFor(async () => (await attr(host, "[data-testid=cita-sala]", "data-conn")) === "connected" && (await attr(guest, "[data-testid=cita-sala]", "data-conn")) === "connected", 40000);
  return guest;
}
async function consentAndRecord(host, guest) {
  await host.click("[data-testid=pedir-permiso]");
  await guest.locator("[data-testid=aceptar-grabacion]").waitFor({ timeout: 10000 });
  await guest.click("[data-testid=aceptar-grabacion]");
  return waitFor(async () => (await attr(host, "[data-testid=cita-sala]", "data-recording")) === "si", 25000);
}
async function axeOf(page, label) {
  await page.waitForFunction(() => document.title.length > 0, null, { timeout: 8000 }).catch(() => {});
  await page.addScriptTag({ content: axeSrc });
  const r = await page.evaluate(async () => { const x = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } }); return x.violations.map((v) => `${v.id}:${v.nodes.length}:${(v.nodes[0]?.html ?? "").slice(0, 90)}`); });
  check(`sin errores de accesibilidad/contraste: ${label}`, r.length === 0, r.join(" | "));
}

(async () => {
  await q("delete from video_rooms");
  await q("delete from documents where category='Cita en video'");
  const browser = await H.launch();
  const hostCtx = await H.ctxFor(browser);
  const host = await H.login(hostCtx, "lucia@bufete.local", "demo-bufete-2026");
  host.on("dialog", (d) => d.accept());
  const jserr = []; host.on("pageerror", (e) => jserr.push(e.message));

  /* ---- límites del servidor, con una grabación real en curso ---- */
  let { link, id } = await newRoom(host);
  let gctx = await H.ctxFor(browser);
  let guest = await enter(gctx, host, link, id);
  check("la grabación arranca (sala 2)", await consentAndRecord(host, guest));
  const rec = await one("select * from video_recordings where room_id=$1", [id]);
  const put = (seq, buf, extra = {}) => hostCtx.request.put(`/api/video/${id}/grabacion/${rec.id}`, { data: buf, headers: { "Content-Type": "application/octet-stream", "x-seq": String(seq), ...extra } });
  const cur = (await one("select next_seq, size_bytes from video_recordings where id=$1", [rec.id]));
  const gap = await put(cur.next_seq + 5, Buffer.from("x".repeat(100)));
  check("un trozo con número fuera de orden se rechaza (409)", gap.status() === 409, gap.status());
  const big = await put(cur.next_seq, Buffer.alloc(9 * 1024 * 1024, 1));
  check("un trozo mayor de 8 MB se rechaza (413)", big.status() === 413, big.status());
  check("   y la grabación en curso no se corta por eso", (await one("select status from video_recordings where id=$1", [rec.id])).status === "grabando" || (await one("select status from video_recordings where id=$1", [rec.id])).status === "completa");
  const noSeq = await put("abc", Buffer.from("xx"));
  check("un número de trozo inválido se rechaza", [400, 409].includes(noSeq.status()), noSeq.status());
  const noJson = await hostCtx.request.post(`/api/video/${id}/consentimiento`, { data: "accion=solicitar", headers: { "Content-Type": "text/plain" } });
  check("un POST que no es JSON (posible CSRF) se rechaza", [400, 403, 415].includes(noJson.status()), noJson.status());
  const hostAsGuest = await hostCtx.request.post(`/api/video/${id}/consentimiento`, { data: { action: "aceptar" } });
  check("la abogada no puede «aceptar» por el cliente", [400, 403, 409].includes(hostAsGuest.status()), hostAsGuest.status());
  const guestStart = await gctx.request.post(`/api/video/${id}/grabacion`, { data: { ext: "webm" } });
  check("el cliente no puede iniciar una grabación", [401, 403, 404].includes(guestStart.status()), guestStart.status());
  const guestNoPeer = await gctx.request.get(`/api/video/${id}/senal`);
  check("el cliente sin su identificador de sesión no puede leer señales", [401, 403, 404, 409].includes(guestNoPeer.status()), guestNoPeer.status());

  /* ---- el cliente cierra la pestaña de golpe mientras se graba ---- */
  await guest.close();
  const t0 = Date.now();
  const autoStop = await waitFor(async () => (await one("select status from video_recordings where id=$1", [rec.id])).status !== "grabando", 70000, 1000);
  check("si el cliente desaparece, la grabación se detiene sola (≈25 s)", autoStop, `${Math.round((Date.now() - t0) / 1000)} s`);
  const r2 = await one("select status, document_id from video_recordings where id=$1", [rec.id]);
  check("   y lo grabado hasta ese momento se conserva como documento", r2.status === "completa" && !!r2.document_id, JSON.stringify(r2));
  check("   el permiso vuelve a empezar (sin permiso vigente)", ["ninguno", "revocado"].includes((await one("select consent_state from video_rooms where id=$1", [id])).consent_state));
  await host.goto(`/expedientes/2/video`);
  await host.locator("[data-testid=lista-citas]").waitFor();

  /* ---- la abogada se desconecta y no vuelve: se cierra al abrir la lista ---- */
  ({ link, id } = await newRoom(host));
  const gctx2 = await H.ctxFor(browser);
  guest = await enter(gctx2, host, link, id);
  check("segunda grabación en marcha", await consentAndRecord(host, guest));
  const rec2 = await one("select * from video_recordings where room_id=$1", [id]);
  await sleep(7000);
  await host.goto("about:blank"); // la abogada se va sin terminar
  await q("update video_rooms set host_seen_at = now() - interval '10 minutes', guest_seen_at = now() - interval '10 minutes' where id=$1", [id]);
  const host2 = await hostCtx.newPage();
  await host2.goto("/expedientes/2/video");
  const closed = await waitFor(async () => (await one("select status from video_recordings where id=$1", [rec2.id])).status !== "grabando", 20000, 500);
  check("una grabación abandonada por la abogada se cierra al volver a abrir la lista", closed);
  const r3 = await one("select status, document_id from video_recordings where id=$1", [rec2.id]);
  check("   queda guardada (completa o marcada incompleta) y con documento", ["completa", "incompleta"].includes(r3.status) && !!r3.document_id, JSON.stringify(r3));
  await guest.close();

  /* ---- enlaces vencidos, renovados y cancelados ---- */
  ({ link, id } = await newRoom(host, 1));
  await q("update video_rooms set link_expires_at = now() - interval '1 minute' where id=$1", [id]);
  const g3 = await (await H.ctxFor(browser)).newPage();
  await g3.goto(link);
  check("un enlace vencido no deja entrar", new URL(g3.url()).pathname === "/cita/caducado", g3.url());
  check("   y la pantalla explica qué hacer (pedir un enlace nuevo)", /nuevo enlace|enlace nuevo|despacho/i.test(await g3.locator("body").innerText()));
  await host.goto("/expedientes/2/video");
  const row = host.locator("[data-testid=lista-citas] tr", { hasText: "Prueba de límites" }).first();
  check("la lista muestra «Enlace caducado» y «Nuevo enlace»", /caducad|vencid/i.test(await row.innerText()) && (await row.locator("button:has-text('Nuevo enlace')").count()) === 1, (await row.innerText()).replace(/\s+/g, " ").slice(0, 100));
  await row.locator("button:has-text('Nuevo enlace')").click();
  const link2 = await host.locator("[data-testid=enlace-cita-url]").last().inputValue({ timeout: 15000 });
  check("renovar da un enlace distinto", link2 !== link && /\/cita\/entrar\?t=/.test(link2));
  await g3.goto(link);
  check("el enlace viejo ya no sirve aunque se renueve", new URL(g3.url()).pathname === "/cita/caducado");
  await g3.goto(link2);
  check("el enlace nuevo sí entra", new URL(g3.url()).pathname === "/cita");
  await host.goto("/expedientes/2/video");
  const row2 = host.locator("[data-testid=lista-citas] tr", { hasText: "Prueba de límites" }).first();
  await row2.locator("button:has-text('Cancelar')").click();
  check("cancelar la cita la marca «Cancelada»", await waitFor(async () => /Cancelada/.test(await host.locator("[data-testid=lista-citas]").innerText()), 8000));
  check("   y el cliente que ya estaba dentro es expulsado", await waitFor(async () => { await g3.reload(); return new URL(g3.url()).pathname === "/cita/caducado" || (await g3.locator("[data-testid=cita-terminada]").count()) === 1; }, 12000, 800));
  await g3.goto(link2);
  check("el enlace de una cita cancelada no entra", new URL(g3.url()).pathname === "/cita/caducado");
  const fuera = await hostCtx.request.get(`/api/video/${id}/senal`);
  const fj = await fuera.json().catch(() => ({}));
  check("una sala cancelada solo informa que terminó, sin señales", fuera.status() === 200 && fj.state?.status === "cancelada" && (fj.signals ?? []).length === 0, JSON.stringify(fj).slice(0, 100));
  const postClosed = await hostCtx.request.post(`/api/video/${id}/senal`, { data: { kind: "hello", payload: {} } });
  check("   y ya no acepta señales nuevas (410)", postClosed.status() === 410, postClosed.status());

  /* ---- móvil y modo oscuro ---- */
  for (const [label, scheme, vw] of [["móvil claro", "light", { width: 375, height: 700 }], ["móvil oscuro", "dark", { width: 375, height: 700 }], ["escritorio oscuro", "dark", { width: 1200, height: 800 }]]) {
    const hc = await H.ctxFor(browser, { colorScheme: scheme, viewport: vw });
    const hp = await H.login(hc, "lucia@bufete.local", "demo-bufete-2026");
    ({ link, id } = await newRoom(hp, 2));
    check(`lista de citas sin desplazamiento horizontal (${label})`, await hp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await axeOf(hp, `lista de citas (${label})`);
    const gc = await H.ctxFor(browser, { colorScheme: scheme, viewport: vw });
    const gp = await gc.newPage();
    await gp.goto(link); await gp.waitForURL(/\/cita$/);
    await waitFor(() => gp.evaluate(() => { const v = document.querySelector("[data-testid=vista-previa]"); return !!v && v.videoWidth > 0; }), 15000);
    check(`sala de espera del cliente sin desplazamiento horizontal (${label})`, await gp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    const small = await gp.evaluate(() => [...document.querySelectorAll("button,a,select,input")].filter((e) => e.offsetParent && (e.getBoundingClientRect().height < 40 && e.type !== "hidden")).map((e) => `${e.tagName}:${(e.innerText || e.getAttribute("aria-label") || "").slice(0, 20)}:${Math.round(e.getBoundingClientRect().height)}`));
    if (vw.width < 500) check(`objetivos táctiles del cliente ≥ 40 px (${label})`, small.length === 0, small.join(", "));
    await axeOf(gp, `sala de espera del cliente (${label})`);
    await hp.goto(`/video/${id}`);
    await hp.click("[data-testid=entrar-sala]");
    await hp.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
    await gp.fill("[data-testid=nombre-cliente]", "Cliente Prueba");
    await gp.click("[data-testid=entrar-sala]");
    await gp.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
    await waitFor(async () => (await attr(hp, "[data-testid=cita-sala]", "data-conn")) === "connected", 40000);
    await hp.click("[data-testid=pedir-permiso]");
    await gp.locator("[data-testid=consentimiento]").waitFor({ timeout: 10000 });
    check(`ventana de consentimiento sin desplazamiento horizontal (${label})`, await gp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    check(`   y sus dos botones se ven completos en pantalla (${label})`, await gp.evaluate(() => ["aceptar-grabacion", "rechazar-grabacion"].every((t) => { const r = document.querySelector(`[data-testid=${t}]`)?.getBoundingClientRect(); return r && r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth; })));
    await axeOf(gp, `ventana de consentimiento (${label})`);
    await gp.screenshot({ path: `${__dirname}/../shots-video-consent-${label.replace(/ /g, "-")}.png` });
    await gp.click("[data-testid=aceptar-grabacion]");
    await waitFor(async () => (await attr(hp, "[data-testid=cita-sala]", "data-recording")) === "si", 25000);
    check(`sala con grabación sin desplazamiento horizontal (${label})`, await gp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1) && await hp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await axeOf(gp, `sala del cliente grabando (${label})`);
    await axeOf(hp, `sala de la abogada grabando (${label})`);
    await hp.screenshot({ path: `${__dirname}/../shots-video-host-${label.replace(/ /g, "-")}.png` });
    await hp.click("[data-testid=terminar-cita]");
    await sleep(1500);
    await hc.close(); await gc.close();
  }
  check("sin errores de JavaScript en la página de la abogada", jserr.length === 0, jserr.join(" | "));
  await browser.close();
  await H.finish();
})().catch(async (e) => { console.error(e); H.check("la prueba terminó sin excepciones", false, e.message); await H.finish(1); });
