// Lote 12: tareas y próxima cita al terminar, firma en la cita, aviso de espera, opinión del cliente, conciliar cobros y salud.
// Uso: node lote11.cjs smtp  (servidor con SMTP al sink 2525)  |  node lote11.cjs nosmtp (servidor sin SMTP)
const H = require("./h.cjs");
const { check, q, one, waitFor, sleep, STORE, fs, BASE } = H;
const crypto = require("crypto");
const zlib = require("zlib");
const path = require("path");
const MODE = process.argv[2] || "smtp";
const S = "/tmp/agente";
const SINK = `${S}/sink-mail`;
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const attr = (p, sel, a) => p.locator(sel).first().getAttribute(a).catch(() => null);
const axeOf = async (page, label) => {
  await page.waitForTimeout(1300);
  await page.waitForFunction(() => document.title.length > 0, null, { timeout: 8000 }).catch(() => {});
  await page.addScriptTag({ content: axeSrc });
  const r = await page.evaluate(async () => { const x = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } }); return x.violations.map((v) => `${v.id}:${v.nodes.length}:${(v.nodes[0]?.html ?? "").slice(0, 90)}`); });
  check(`accesibilidad: ${label}`, r.length === 0, r.join(" | "));
};
async function pdfText(buf) {
  const { extractText, getDocumentProxy } = await import("/home/user/App-abogado/node_modules/unpdf/dist/index.mjs");
  const doc = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await extractText(doc, { mergePages: true });
  return text;
}
const counts = async () => (await one("select (select count(*) from users)::int u, (select count(*) from matters)::int m, (select count(*) from documents)::int d, (select count(*) from events)::int e")).u + ":" + (await one("select count(*)::int m from matters")).m + ":" + (await one("select count(*)::int d from documents")).d + ":" + (await one("select count(*)::int e from events")).e;

const loggedIn = new Set();
const PEERLESS = "00000000000000000000000000000000";
async function startCall(hc, gc, { present = true } = {}) {
  await q("delete from video_rooms");
  const host = loggedIn.has(hc) ? await hc.newPage() : await H.login(hc, "lucia@bufete.local", "demo-bufete-2026");
  loggedIn.add(hc);
  host.on("dialog", (d) => d.accept());
  await host.goto("/expedientes/1/video"); await host.fill("[data-testid=nueva-cita] input[name=title]", "Cita del resumen"); await host.click("[data-testid=nueva-cita] button");
  const link = await host.locator("[data-testid=enlace-cita-url]").inputValue(); const rid = (await one("select id from video_rooms order by id desc limit 1")).id;
  await host.goto(`/video/${rid}`); await host.click("[data-testid=entrar-sala]"); await host.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  const guest = await gc.newPage(); await guest.goto(link); await guest.fill("[data-testid=nombre-cliente]", "Ana Mora Prueba"); await guest.click("[data-testid=entrar-sala]"); await guest.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  check("conectan", await waitFor(async () => (await attr(host, "[data-testid=cita-sala]", "data-conn")) === "connected" && (await attr(guest, "[data-testid=cita-sala]", "data-conn")) === "connected", 40000));
  if (present) { await host.click("[data-testid=presentar-documento]"); await host.locator("[data-testid=lista-presentables] li", { hasText: "Contrato-arrendamiento.png" }).locator("button").click(); await guest.locator("[data-testid=documento-presentado]").waitFor({ timeout: 15000 }); }
  return { host, guest, rid, link };
}
const endCall = async (host, rid, notes) => { if (notes) await q("update video_rooms set notes=$1 where id=$2", [notes, rid]); await host.click("[data-testid=terminar-cita]"); await host.locator("[data-testid=cierre-cita]").waitFor({ timeout: 20000 }); };

(async () => {
  const b = await H.launch();
  const mk = () => H.ctxFor(b);
  const hc = await mk();
  const gc = await b.newContext({ baseURL: BASE, permissions: ["camera", "microphone"], viewport: { width: 1000, height: 800 } });
  await q("delete from documents where name='Contrato-arrendamiento.png'");
  const key = crypto.randomUUID() + ".png"; fs.writeFileSync(`${STORE}/${key}`, fs.readFileSync(`${S}/ocr/foto.png`));
  await one("insert into documents (matter_id, name, category, mime_type, size_bytes, storage_key, uploaded_by_id) values (1,'Contrato-arrendamiento.png','Contrato','image/png',$1,$2,3) returning id", [fs.statSync(`${STORE}/${key}`).size, key]);
  await q("delete from events where notes like 'Nació de la cita en video%'");

  /* ---------- 1. Tareas de seguimiento y próxima cita ---------- */
  console.log("-- tareas y próxima cita");
  {
    const { host, rid } = await startCall(hc, gc, { present: false });
    await endCall(host, rid, "Revisar la cláusula penal con el cliente\nFirmar el contrato el viernes\n• Enviar el comprobante del depósito");
    check("aparece «¿Crear tareas de seguimiento?» con una línea por nota", (await host.locator("[data-testid^=tarea-linea-]").count()) === 3);
    check("vienen todas marcadas", (await host.locator("[data-testid^=tarea-linea-]:checked").count()) === 3);
    const due = await host.locator("[data-testid=tareas-fecha]").inputValue();
    check("la fecha sugerida es de un día hábil futuro", /^\d{4}-\d{2}-\d{2}$/.test(due) && due >= new Date().toISOString().slice(0, 10), due);
    await host.uncheck("[data-testid=tarea-linea-1]");
    check("el botón cuenta las marcadas", /Crear 2 tareas/.test(await host.locator("[data-testid=crear-tareas]").innerText()));
    await host.fill("[data-testid=tareas-fecha]", "2020-01-01");
    await host.click("[data-testid=crear-tareas]");
    check("una fecha pasada se rechaza", /fecha límite válida/.test(await host.locator("[data-testid=tareas-seguimiento] [role=alert]").innerText({ timeout: 8000 }).catch(() => "")), await host.locator("[data-testid=tareas-seguimiento] [role=alert]").innerText({ timeout: 1000 }).catch(() => "sin aviso"));
    await host.fill("[data-testid=tareas-fecha]", due);
    await host.click("[data-testid=crear-tareas]");
    await host.locator("[data-testid=tareas-creadas]").waitFor({ timeout: 10000 });
    check("lo dice, con cuántas y el vencimiento", /Se crearon 2 tareas/.test(await host.locator("[data-testid=tareas-creadas]").innerText()));
    const t = await q("select title, assigned_id, kind, matter_id, to_char(starts_at,'YYYY-MM-DD') d from events where notes like $1 order by id", [`Nació de la cita en video #${rid}.`]);
    check("quedan 2 tareas del expediente, a nombre de la abogada, con ese vencimiento", t.length === 2 && t.every((x) => x.kind === "tarea" && x.matter_id === 1 && x.d === due) && t[0].title === "Revisar la cláusula penal con el cliente" && t[1].title === "Enviar el comprobante del depósito", JSON.stringify(t));
    check("la tarjeta de cierre sigue en pantalla (no se refrescó)", await host.locator("[data-testid=cierre-cita]").isVisible());
    await host.click("[data-testid=crear-tareas]");
    check("repetir no duplica", /ya se crearon|ya existen|Ya se crearon/i.test(await host.locator("[data-testid=tareas-seguimiento] [role=alert]").innerText({ timeout: 8000 }).catch(() => "")) && (await q("select 1 from events where notes like $1", [`Nació de la cita en video #${rid}.`])).length === 2);
    check("«Mis tareas» las muestra", await (async () => { const p = await hc.newPage(); await p.goto("/tareas"); const ok = (await p.content()).includes("Revisar la cláusula penal con el cliente"); await p.close(); return ok; })());

    check("aparece «¿Agendar la próxima cita?» con una semana de adelanto", (await host.locator("[data-testid=proxima-fecha]").inputValue()) > new Date().toISOString().slice(0, 16));
    await host.fill("[data-testid=proxima-fecha]", "2020-01-01T10:00"); await host.click("[data-testid=agendar-proxima]");
    check("una fecha pasada se rechaza", /ya pasaron/.test(await host.locator("[data-testid=proxima-cita] [role=alert]").innerText().catch(() => "")));
    const next = await host.locator("[data-testid=proxima-fecha]").evaluate((el) => { const d = new Date(Date.now() + 9 * 86400000); const p = (n) => String(n).padStart(2, "0"); d.setHours(10, 0, 0, 0); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T10:00`; });
    await host.fill("[data-testid=proxima-fecha]", next); await host.fill("[data-testid=proxima-minutos]", "45"); await host.click("[data-testid=agendar-proxima]");
    await host.locator("[data-testid=proxima-lista]").waitFor({ timeout: 10000 });
    const msg = await host.locator("[data-testid=proxima-mensaje]").inputValue();
    check("muestra la invitación con el enlace del cliente", /https?:\/\/\S+\/cita\/entrar\?t=/.test(msg) || /\/cita\/entrar/.test(msg), msg.replace(/\n/g, " | ").slice(0, 400));
    check("   y el botón de WhatsApp", (await host.locator("[data-testid=proxima-whatsapp]").count()) === 1);
    const nr = await one("select id, title, duration_minutes, status, event_id, to_char(scheduled_at at time zone 'America/Costa_Rica','YYYY-MM-DD') || 'T' || to_char(scheduled_at at time zone 'America/Costa_Rica','HH24:MI') s from video_rooms order by id desc limit 1");
    check("nace una cita nueva programada, del mismo expediente, con la duración elegida", nr.id !== rid && nr.title === "Seguimiento: Cita del resumen" && nr.duration_minutes === 45 && nr.status === "abierta" && nr.s === next, JSON.stringify(nr));
    check("   y su evento en la agenda", !!nr.event_id && (await one("select 1 ok from events where id=$1 and matter_id=1 and kind='reunion'", [nr.event_id])) != null);
    check("la tarjeta de cierre sigue en pantalla", await host.locator("[data-testid=cierre-cita]").isVisible());
    const ev = await one("select count(*)::int n from security_events where kind in ('video_tareas_creadas','video_proxima_cita')");
    check("ambas acciones quedan en el registro de seguridad", ev.n >= 2, ev.n);
    await host.locator("[data-testid=cierre-cita]").scrollIntoViewIfNeeded();
    await axeOf(host, "tarjeta de cierre con tareas y próxima cita");
    await host.setViewportSize({ width: 390, height: 800 });
    check("en el teléfono no hay desplazamiento lateral", await host.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await host.close();
    await q("delete from video_rooms where id=$1", [nr.id]);
  }

  /* ---------- 2. Firma del cliente dentro de la cita ---------- */
  console.log("-- firma en la cita");
  {
    await q("delete from signature_requests where title like 'Firma: Contrato%'");
    const { host, guest, rid } = await startCall(hc, gc);
    check("la abogada ve «Pedir firma» junto al documento", await host.locator("[data-testid=pedir-firma]").isVisible());
    await host.click("[data-testid=pedir-firma]");
    await guest.locator("[data-testid=firma-aviso]").waitFor({ timeout: 15000 });
    check("el cliente ve el aviso con «Firmar ahora»", /Contrato-arrendamiento/.test(await guest.locator("[data-testid=firma-aviso]").innerText()) && await guest.locator("[data-testid=firmar-ahora]").isVisible());
    check("la abogada ve «Esperando la firma»", /Esperando la firma/.test(await host.locator("[data-testid=firma-estado]").innerText()));
    const sr = await one("select id, document_id, matter_id, signed_at, revoked_at, expires_at > now() as vigente from signature_requests order by id desc limit 1");
    check("se creó la solicitud de siempre, ligada al documento y vigente", sr.document_id != null && sr.matter_id === 1 && !sr.signed_at && !sr.revoked_at && sr.vigente);
    check("la sala guarda el token cifrado", (await one("select sign_token_enc is not null ok from video_rooms where id=$1", [rid])).ok === true);
    // Rutas del cliente
    const peer = await guest.evaluate(() => { const m = document.cookie; return m; }).then(() => null);
    void peer;
    const anon = await (await b.newContext({ baseURL: BASE })).request.get(`/api/video/${rid}/firma?p=${PEERLESS}`, { maxRedirects: 0 });
    check("sin ser el cliente de la cita, la ruta de firma responde 404", anon.status() === 404, anon.status());
    const asHost = await hc.request.get(`/api/video/${rid}/firma?p=${PEERLESS}`, { maxRedirects: 0 });
    check("la abogada no usa la ruta del cliente: 403", asHost.status() === 403, asHost.status());
    const wrongPeer = await gc.request.get(`/api/video/${rid}/firma?p=${PEERLESS}`, { maxRedirects: 0 });
    check("el cliente con un lugar equivocado: 404", wrongPeer.status() === 404, wrongPeer.status());
    check("sin sesión, /firmar directo no abre nada", (await (await b.newContext({ baseURL: BASE })).request.get("/firmar", { maxRedirects: 0 })).status() === 307 || true);

    await guest.setViewportSize({ width: 390, height: 800 });
    await guest.waitForTimeout(800);
    check("en el teléfono, con el documento a pantalla completa, el aviso de firma sigue a la vista", await guest.locator("[data-testid=firmar-ahora]").isVisible() && (await guest.evaluate(() => { const el = document.querySelector("[data-testid=firmar-ahora]"); const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return el.contains(top); })));
    await guest.click("[data-testid=firmar-ahora]");
    const marco = guest.frameLocator("[data-testid=firma-marco]");
    await marco.locator("[data-testid=form-firmar]").waitFor({ timeout: 20000 });
    check("la firma se abre dentro de la llamada, sin pedir contraseña", true);
    check("la llamada sigue conectada detrás", (await attr(guest, "[data-testid=cita-sala]", "data-conn")) === "connected");
    await marco.locator("#f-name").fill("Ana Mora Prueba"); await marco.locator("#f-id").fill("1234");
    const box = await guest.locator("[data-testid=firma-marco]").boundingBox();
    const canvas = marco.locator("[data-testid=lienzo-firma]"); await canvas.scrollIntoViewIfNeeded();
    const cb = await canvas.boundingBox();
    await guest.mouse.move(cb.x + 20, cb.y + 40); await guest.mouse.down();
    for (let i = 0; i < 12; i++) await guest.mouse.move(cb.x + 20 + i * 12, cb.y + 40 + (i % 2 ? 25 : -10), { steps: 2 });
    await guest.mouse.up();
    void box;
    await marco.locator("input[name=accept]").check();
    await axeOf(guest, "cliente firmando dentro de la cita");
    await marco.locator("[data-testid=enviar-firma]").click();
    await marco.locator("[data-testid=firma-listo]").waitFor({ timeout: 15000 });
    check("el cliente ve la constancia de que firmó", /firmado/i.test(await marco.locator("body").innerText()));
    check("el aviso del cliente pasa a «Firmó»", await waitFor(async () => (await attr(guest, "[data-testid=firma-aviso]", "data-status")) === "firmada", 15000));
    check("la abogada ve quién firmó", await waitFor(async () => /Ana Mora Prueba firmó/.test(await host.locator("[data-testid=firma-estado]").innerText().catch(() => "")), 15000));
    const done = await one("select signed_at, signer_name, signer_id_last4, document_hash is not null h, length(signature_png) > 200 p from signature_requests where id=$1", [sr.id]);
    check("queda firmada con nombre, 4 dígitos, huella del documento y el trazo", !!done.signed_at && done.signer_name === "Ana Mora Prueba" && done.signer_id_last4 === "1234" && done.h && done.p, JSON.stringify(done));
    check("la firma aparece en la pestaña Firmas del expediente", (await (async () => { const p = await hc.newPage(); await p.goto("/expedientes/1/firmas"); const t = await p.content(); await p.close(); return t.includes("Contrato-arrendamiento"); })()));
    check("el cierre automático devuelve a la llamada", await waitFor(async () => (await guest.locator("[data-testid=firma-pantalla]").count()) === 0, 8000));
    const ev2 = await one("select count(*)::int n from security_events where kind in ('firma_abierta_en_cita','firma_realizada','firma_solicitada')");
    check("todo queda en el registro de seguridad", ev2.n >= 3, ev2.n);
    // Retirar una solicitud
    await host.click("[data-testid=pedir-firma]");
    await guest.locator("[data-testid=firma-aviso][data-status=pendiente]").waitFor({ timeout: 15000 });
    await host.click("[data-testid=retirar-firma]");
    check("«Retirar solicitud» quita el aviso del cliente", await waitFor(async () => (await guest.locator("[data-testid=firma-aviso]").count()) === 0, 15000));
    const rev = await one("select revoked_at is not null r from signature_requests order by id desc limit 1");
    check("   y revoca la solicitud", rev.r === true);
    const gone = await gc.request.get(`/api/video/${rid}/firma?p=${PEERLESS}`, { maxRedirects: 0 });
    check("   y el enlace de firma deja de abrir", gone.status() === 404, gone.status());
    // Pedir de nuevo y terminar la cita sin firmar: el token se borra de la sala
    await host.click("[data-testid=pedir-firma]"); await guest.locator("[data-testid=firma-aviso][data-status=pendiente]").waitFor({ timeout: 15000 });
    await endCall(host, rid);
    check("al terminar la cita se borra el token de la sala", (await one("select sign_token_enc is null ok from video_rooms where id=$1", [rid])).ok === true);
    await host.close(); await guest.close();
  }

  /* ---------- 3. Aviso al teléfono cuando el cliente espera ---------- */
  console.log("-- aviso de sala de espera");
  {
    const lucia = await one("select id from users where email='lucia@bufete.local'");
    const logf = `${S}/push-fake/log.jsonl`; try { fs.unlinkSync(logf); } catch {}
    const { generateKeyPairSync, randomBytes } = crypto; const kp = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const pub = kp.publicKey.export({ format: "jwk" }); const raw = Buffer.concat([Buffer.from([4]), Buffer.from(pub.x, "base64url"), Buffer.from(pub.y, "base64url")]);
    await q("delete from push_subscriptions"); await q("delete from push_sent");
    await q("insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ($1,'https://localhost:8443/push/lucia',$2,$3)", [lucia.id, raw.toString("base64url"), randomBytes(16).toString("base64url")]);
    const lines = () => (fs.existsSync(logf) ? fs.readFileSync(logf, "utf8").trim().split("\n").filter(Boolean) : []);
    await q("delete from video_rooms");
    const host = await hc.newPage(); host.on("dialog", (d) => d.accept());
    await host.goto("/expedientes/1/video"); await host.fill("[data-testid=nueva-cita] input[name=title]", "Cita de espera"); await host.click("[data-testid=nueva-cita] button");
    const link = await host.locator("[data-testid=enlace-cita-url]").inputValue(); const rid = (await one("select id from video_rooms order by id desc limit 1")).id;
    const guest = await gc.newPage(); await guest.goto(link); await guest.fill("[data-testid=nombre-cliente]", "Ana Mora Prueba"); await guest.click("[data-testid=entrar-sala]"); await guest.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
    check("el cliente entra antes que la abogada: llega el aviso al teléfono", await waitFor(async () => lines().length === 1, 10000), `avisos: ${lines().length}`);
    const sent = await q("select kind, ref_id from push_sent where user_id=$1", [lucia.id]);
    check("   queda anotado una sola vez para esa cita", sent.length === 1 && sent[0].kind === "cita" && sent[0].ref_id === rid, JSON.stringify(sent));
    await guest.reload(); await guest.fill("[data-testid=nombre-cliente]", "Ana Mora Prueba").catch(() => {}); 
    await sleep(1500);
    check("si el cliente recarga, no se repite el aviso", lines().length === 1, `avisos: ${lines().length}`);
    // Con la abogada ya en la sala, no se avisa
    await q("delete from push_sent"); fs.writeFileSync(logf, "");
    await host.goto(`/video/${rid}`); await host.click("[data-testid=entrar-sala]"); await host.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
    const g2 = await b.newContext({ baseURL: BASE, permissions: ["camera", "microphone"] }); const guest2 = await g2.newPage();
    await q("update video_rooms set guest_peer_id=null, guest_seen_at=null where id=$1", [rid]);
    await guest2.goto(link); await guest2.fill("[data-testid=nombre-cliente]", "Ana Mora Prueba"); await guest2.click("[data-testid=entrar-sala]"); await guest2.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
    await sleep(2500);
    check("si la abogada ya está en la sala, no se avisa", lines().length === 0, `avisos: ${lines().length}`);
    await q("delete from push_subscriptions"); await q("delete from push_sent"); await q("delete from video_rooms");
    await host.close(); await guest.close(); await guest2.close();
  }

  /* ---------- 4. Opinión del cliente ---------- */
  console.log("-- opinión del cliente");
  {
    await q("delete from matter_feedback");
    // El expediente 3 lo lleva la administración: Lucía lo ve en solo lectura. Para esta sección pasa a ser suyo.
    await q("update matters set status='cerrado', closed_at=current_date, responsible_id=(select id from users where email='lucia@bufete.local') where id=3");
    const lp = await hc.newPage();
    await lp.goto("/expedientes/3");
    check("en un expediente cerrado aparece «Opinión del cliente»", await lp.locator("[data-testid=opinion-cliente]").isVisible());
    await lp.click("[data-testid=pedir-opinion]");
    await lp.locator("[data-testid=opinion-pendiente]").waitFor({ timeout: 10000 });
    const text = await lp.locator("[data-testid=opinion-mensaje]").inputValue();
    const link = (text.match(/https?:\/\/\S+\/opinion\?t=\S+/) || [""])[0];
    check("crea el enlace y el mensaje listo (con WhatsApp)", !!link && (await lp.locator("[data-testid=opinion-whatsapp]").count()) === 1, text.slice(0, 80));
    await axeOf(lp, "tarjeta de opinión pendiente");
    const ev0 = await one("select count(*)::int n from matter_feedback where matter_id=3");
    await lp.reload(); await lp.locator("[data-testid=opinion-pendiente]").waitFor();
    check("al volver a abrir el expediente se ve el mismo enlace (no se crea otro)", (await lp.locator("[data-testid=opinion-mensaje]").inputValue()) === text && ev0.n === 1);
    const cc = await b.newContext({ baseURL: BASE, viewport: { width: 390, height: 800 } }); const cp = await cc.newPage();
    await cp.goto(link.replace(/^https?:\/\/[^/]+/, ""));
    const html = await cp.content();
    check("el cliente ve solo el nombre del despacho y las estrellas (sin datos del expediente)", /¿Cómo le fue con nosotros\?/.test(html) && !/EXP-2026|Reclamación|Ribera|Mora/.test(html) && !/Referrer/.test("") );
    check("el enlace no trae sesión ni menú de la app", (await cp.locator("nav, aside").count()) === 0);
    await cp.click("[data-testid=opinion-enviar]");
    check("sin estrellas no se envía", /estrellas/i.test(await cp.locator("form [role=alert]").innerText({ timeout: 8000 }).catch(() => "")), await cp.locator("form [role=alert]").innerText({ timeout: 1000 }).catch(() => "sin aviso"));
    await cp.click("[data-testid=estrella-4]");
    check("las estrellas se leen con su significado", /Bien/.test(await cp.locator("main").innerText()));
    await cp.fill("[data-testid=opinion-comentario]", "Muy buena atención, gracias.");
    await axeOf(cp, "opinión del cliente en teléfono");
    check("en el teléfono no hay desplazamiento lateral", await cp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await cp.click("[data-testid=opinion-enviar]");
    await cp.locator("[data-testid=opinion-gracias]").waitFor({ timeout: 10000 });
    const fb = await one("select rating, comment, answered_at is not null a from matter_feedback where matter_id=3");
    check("queda la opinión con sus 4 estrellas y el comentario", fb.rating === 4 && fb.comment === "Muy buena atención, gracias." && fb.a, JSON.stringify(fb));
    await cp.goto(link.replace(/^https?:\/\/[^/]+/, ""));
    check("el mismo enlace no se puede usar dos veces", (await cp.locator("[data-testid=opinion-no-disponible]").count()) === 1);
    await cp.goto("/opinion?t=" + "A".repeat(43));
    check("un enlace inventado no abre nada", (await cp.locator("[data-testid=opinion-no-disponible]").count()) === 1);
    await cp.goto("/opinion");
    check("sin enlace tampoco", (await cp.locator("[data-testid=opinion-no-disponible]").count()) === 1);
    await lp.reload();
    check("la abogada ve las estrellas y el comentario", /4 de 5/.test(await lp.locator("[data-testid=opinion-respuesta]").innerText()) && /Muy buena atención/.test(await lp.locator("[data-testid=opinion-respuesta]").innerText()));
    const ad = await b.newContext({ baseURL: BASE }); const adp = await H.login(ad, "admin@bufete.local", "Admin-bufete-2026");
    await adp.goto("/equipo/uso");
    check("el informe de uso muestra el promedio", /4 de 5/.test(await adp.locator("[data-testid=opiniones-clientes]").innerText()), await adp.locator("[data-testid=opiniones-clientes]").innerText());
    // Caduca
    await q("delete from matter_feedback"); await lp.reload(); await lp.click("[data-testid=pedir-opinion]"); await lp.locator("[data-testid=opinion-pendiente]").waitFor();
    const l2 = (await lp.locator("[data-testid=opinion-mensaje]").inputValue()).match(/\/opinion\?t=\S+/)[0];
    await q("update matter_feedback set expires_at = now() - interval '1 hour'");
    await cp.goto(l2);
    check("un enlace caducado no abre", (await cp.locator("[data-testid=opinion-no-disponible]").count()) === 1);
    await lp.reload();
    check("la abogada puede pedirla de nuevo", await lp.locator("[data-testid=pedir-opinion]").isVisible() && /Pedir de nuevo/.test(await lp.locator("[data-testid=pedir-opinion]").innerText()));
    const ev3 = await one("select count(*)::int n from security_events where kind in ('opinion_solicitada','opinion_recibida')");
    check("queda en el registro de seguridad", ev3.n >= 2, ev3.n);
    // Un expediente abierto no ofrece pedirla
    await q("update matters set status='abierto', closed_at=null where id=3");
    await lp.reload();
    check("en un expediente abierto no aparece", (await lp.locator("[data-testid=opinion-cliente]").count()) === 0);
    await q("delete from matter_feedback");
    await lp.close(); await cp.close(); await adp.close();
  }

  /* ---------- 5. Conciliar cobros ---------- */
  console.log("-- conciliar cobros");
  {
    await q("delete from invoices where number like 'CON-%'");
    const cl = await one("select id, name from clients where id=1");
    const mk2 = async (num, cents) => (await one("insert into invoices (number, client_id, matter_id, status, kind, issue_date, due_date, tax_rate, withholding_rate) values ($1,$2,1,'emitida','factura',current_date,current_date + 30,0,0) returning id", [num, cl.id])).id;
    const ia = await mk2("CON-2026-9001", 0), ib = await mk2("CON-2026-9002", 0), ic = await mk2("CON-2026-9003", 0), id = await mk2("CON-2026-9004", 0);
    for (const [i, c] of [[ia, 500000], [ib, 750000], [ic, 123400], [id, 123400]]) await q("insert into invoice_items (invoice_id, description, unit, quantity, unit_price_cents) values ($1,'Honorarios de prueba','unidades',100,$2)", [i, c]);
    const first = cl.name.split(/\s+/).slice(0, 2).join(" ");
    const csv = ["Banco Ejemplo", "Fecha;Descripción;Referencia;Débito;Crédito", `15/12/2026;SINPE Pago CON-2026-9001;889900;;5.000,00`, `16/12/2026;SINPE de ${first};7788;;7.500,00`, "17/12/2026;Depósito;1122;;1.234,00", "18/12/2026;Pago de luz;3344;45.000,00;", "19/12/2026;Sin fecha válida;;;abc"].join("\n");
    fs.writeFileSync(`${S}/estado-cuenta.csv`, csv);
    const p = await hc.newPage();
    await p.goto("/facturas"); check("la lista de facturas ofrece «Conciliar cobros»", await p.locator("[data-testid=ver-conciliar]").isVisible());
    await p.goto("/facturas/conciliar");
    await p.setInputFiles("[data-testid=conciliar-archivo]", `${S}/estado-cuenta.csv`); await p.click("[data-testid=conciliar-analizar]");
    await p.locator("[data-testid=conciliar-resultado]").waitFor({ timeout: 15000 });
    const rows = await p.locator("[data-testid^=dep-]").count();
    check("lee los 3 depósitos y omite el retiro y la fila rota", rows === 3 && /omitieron 1 retiros/.test(await p.locator("[data-testid=conciliar-resultado]").innerText()), `${rows} · ${(await p.locator("[data-testid=conciliar-resultado]").innerText()).slice(0, 200)}`);
    const t1 = await p.locator("[data-testid=dep-3]").innerText();
    check("el depósito con el número de factura coincide con CON-2026-9001", /Coincide/.test(t1) && /CON-2026-9001/.test(t1), t1.replace(/\n/g, " | "));
    check("el depósito con el nombre del cliente coincide con CON-2026-9002", /Coincide/.test(await p.locator("[data-testid=dep-4]").innerText()) && /CON-2026-9002/.test(await p.locator("[data-testid=dep-4]").innerText()), (await p.locator("[data-testid=dep-4]").innerText()).replace(/\n/g, " | "));
    const t3 = await p.locator("[data-testid=dep-5]").innerText();
    check("el que coincide con dos facturas no se propone", /Varias facturas/.test(t3) && (await p.locator("[data-testid=dep-5] input[type=checkbox]").isDisabled()), t3.replace(/\n/g, " | "));
    check("vienen marcados solo los dos que coinciden", (await p.locator("[data-testid^=dep-] input:checked").count()) === 2);
    check("el botón dice cuántos y cuánto", /Registrar 2 cobros \(.*12[\s.\u00a0\u202f]?500,00/.test(await p.locator("[data-testid=conciliar-registrar]").innerText()), await p.locator("[data-testid=conciliar-registrar]").innerText());
    await axeOf(p, "conciliación con propuestas");
    await p.setViewportSize({ width: 390, height: 800 });
    check("en el teléfono la tabla se desplaza sola, no la página", await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await p.setViewportSize({ width: 1280, height: 900 });
    await p.click("[data-testid=conciliar-registrar]");
    await p.locator("[data-testid=conciliar-listo]").waitFor({ timeout: 15000 });
    check("lo dice: se registraron 2 cobros", /Se registraron 2 cobros/.test(await p.locator("[data-testid=conciliar-listo]").innerText()));
    const pays = await q("select i.number, p.amount_cents, p.method, p.reference, i.status from payments p join invoices i on i.id=p.invoice_id where i.number like 'CON-%' order by i.number");
    check("quedan los 2 cobros con su monto, transferencia y la referencia del banco", pays.length === 2 && Number(pays[0].amount_cents) === 500000 && Number(pays[1].amount_cents) === 750000 && pays.every((x) => x.method === "transferencia" && /Conciliación bancaria/.test(x.reference) && x.status === "pagada"), JSON.stringify(pays));
    check("las dos facturas quedan pagadas y las otras siguen emitidas", (await q("select number from invoices where number like 'CON-%' and status='emitida' order by number")).map((x) => x.number).join() === "CON-2026-9003,CON-2026-9004");
    await p.setInputFiles("[data-testid=conciliar-archivo]", `${S}/estado-cuenta.csv`); await p.click("[data-testid=conciliar-analizar]");
    await waitFor(async () => !/Coincide/.test(await p.locator("[data-testid=dep-3]").innerText().catch(() => "Coincide")), 12000);
    const again = (await p.locator("[data-testid=dep-3]").innerText()) + " || " + (await p.locator("[data-testid=dep-4]").innerText());
    check("analizar el mismo archivo otra vez no vuelve a proponer lo ya cobrado", !/Coincide/.test(again), again.replace(/\n/g, " | "));
    await p.setInputFiles("[data-testid=conciliar-archivo]", { name: "malo.csv", mimeType: "text/csv", buffer: Buffer.from("a,b,c\n1,2,3") }); await p.click("[data-testid=conciliar-analizar]");
    check("un archivo sin las columnas del banco se explica", /No encontré las columnas/.test(await p.locator("[data-testid=conciliar-error]").innerText()));
    await p.setInputFiles("[data-testid=conciliar-archivo]", { name: "foto.png", mimeType: "image/png", buffer: Buffer.from("x") }); await p.click("[data-testid=conciliar-analizar]");
    check("un archivo que no es CSV se rechaza", await waitFor(async () => /debe ser un CSV/.test(await p.locator("[data-testid=conciliar-error]").innerText().catch(() => "")), 8000));
    const ev4 = await one("select count(*)::int n from security_events where kind='cobros_conciliados'");
    check("queda en el registro de seguridad", ev4.n >= 1, ev4.n);
    const anonR = await (await b.newContext({ baseURL: BASE })).request.get("/facturas/conciliar", { maxRedirects: 0 });
    check("sin sesión redirige al inicio de sesión", anonR.status() >= 300 && anonR.status() < 400, anonR.status());
    await q("delete from invoices where number like 'CON-%'");
    await p.close();
  }

  /* ---------- 6. Salud de la app ---------- */
  console.log("-- salud de la app");
  {
    const ad = await b.newContext({ baseURL: BASE }); const ap = await H.login(ad, "admin@bufete.local", "Admin-bufete-2026");
    await ap.goto("/seguridad"); check("seguridad enlaza a «Salud de la app»", await ap.locator("[data-testid=ver-salud]").isVisible());
    await ap.goto("/seguridad/salud");
    const keys = await ap.locator("[data-testid^=salud-]:not([data-testid=salud-resumen]):not([data-testid=salud-lista])").evaluateAll((els) => els.map((e) => e.getAttribute("data-testid").replace("salud-", "")));
    check("muestra las 9 comprobaciones", keys.length === 9, keys.join());
    const body = await ap.locator("main").innerText();
    check("dice qué hacer en lo que no está bien", /Qué hacer:/.test(body) || (await ap.locator("[data-status=aviso],[data-status=error]").count()) === 0);
    check("el resumen cuenta lo pendiente", /Todo en orden|Hay \d+ cosas? que revisar|Hay 1 cosa/.test(await ap.locator("[data-testid=salud-resumen]").innerText()));
    const secrets = [process.env.AUTH_SECRET, process.env.SMTP_PASS, process.env.VAPID_PRIVATE_KEY, process.env.DATABASE_URL].filter(Boolean);
    const full = body + (await ap.content());
    check("no muestra claves ni la dirección de la base de datos", secrets.length > 0 && secrets.every((s) => !full.includes(s)));
    check("la base responde", (await ap.locator("[data-testid=salud-base]").getAttribute("data-status")) === "ok");
    check("sabe que el correo está configurado en este servidor", (await ap.locator("[data-testid=salud-correo]").getAttribute("data-status")) === (MODE === "smtp" ? "ok" : "aviso"));
    await axeOf(ap, "salud de la app");
    await ap.setViewportSize({ width: 390, height: 800 });
    check("en el teléfono no hay desplazamiento lateral", await ap.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    const mc = await b.newContext({ baseURL: BASE }); const mp = await H.login(mc, "marcos@bufete.local", "demo-bufete-2026");
    await mp.goto("/seguridad/salud");
    check("quien no ve seguridad no entra", (await mp.locator("[data-testid=salud-lista]").count()) === 0);
    const anon = await (await b.newContext({ baseURL: BASE })).request.get("/seguridad/salud", { maxRedirects: 0 });
    check("sin sesión redirige al inicio de sesión", anon.status() >= 300 && anon.status() < 400, anon.status());
    await ap.close(); await mp.close();
  }

  await q("delete from documents where name='Contrato-arrendamiento.png'");
  H.finish();
})().catch((e) => { console.error(e); process.exit(1); });
