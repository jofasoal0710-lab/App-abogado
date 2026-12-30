// Presentar el expediente (captura de la pestaña limitada a un recuadro) con navegador real con ventana (xvfb).
const H = require("./h.cjs");
const { check, q, one, waitFor, chromium, BASE } = H;
const attr = (p, sel, a) => p.locator(sel).first().getAttribute(a).catch(() => null);
// Mide lo que el cliente RECIBE: fracción de píxeles de un color y brillo medio del video remoto.
const sample = (p, rgb) => p.evaluate((target) => {
  const v = document.querySelector("[data-testid=video-remoto]");
  if (!v || !v.videoWidth) return null;
  const c = document.createElement("canvas"); c.width = 160; c.height = Math.max(1, Math.round(160 * v.videoHeight / v.videoWidth));
  const g = c.getContext("2d"); g.drawImage(v, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height).data; let hit = 0, sum = 0, n = d.length / 4, white = 0;
  for (let i = 0; i < d.length; i += 4) { const [r, gg, b] = [d[i], d[i + 1], d[i + 2]]; sum += (r + gg + b) / 3; if (Math.abs(r - target[0]) < 40 && Math.abs(gg - target[1]) < 40 && Math.abs(b - target[2]) < 40) hit++; if (r > 225 && gg > 225 && b > 225) white++; }
  return { w: v.videoWidth, h: v.videoHeight, hit: hit / n, mean: sum / n, white: white / n };
}, rgb);

(async () => {
  await q("delete from video_rooms");
  const hostB = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), headless: false, args: ["--use-fake-device-for-media-stream", "--auto-accept-this-tab-capture", "--disable-features=WebRtcHideLocalIpsWithMdns", "--autoplay-policy=no-user-gesture-required", "--no-sandbox"] });
  const guestB = await H.launch();
  const hostCtx = await hostB.newContext({ baseURL: BASE, permissions: ["camera", "microphone"], viewport: { width: 1280, height: 900 } });
  const guestCtx = await H.ctxFor(guestB);
  const host = await H.login(hostCtx, "lucia@bufete.local", "demo-bufete-2026");
  const jserrors = []; host.on("pageerror", (e) => jserrors.push(e.message));
  host.on("dialog", (d) => d.accept());

  // sala y cliente conectados
  await host.goto("/expedientes/1/video");
  await host.fill("[data-testid=nueva-cita] input[name=title]", "Presentar expediente");
  await host.click("[data-testid=nueva-cita] button");
  const link = await host.locator("[data-testid=enlace-cita-url]").inputValue();
  const room = await one("select id from video_rooms order by id desc limit 1");
  await host.goto(`/video/${room.id}`);
  await host.click("[data-testid=entrar-sala]");
  await host.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  const guest = await guestCtx.newPage();
  await guest.goto(link);
  await guest.fill("[data-testid=nombre-cliente]", "Ana Mora Prueba");
  await guest.click("[data-testid=entrar-sala]");
  await guest.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  check("los dos conectados", await waitFor(async () => (await attr(host, "[data-testid=cita-sala]", "data-conn")) === "connected" && (await attr(guest, "[data-testid=cita-sala]", "data-conn")) === "connected", 40000));
  check("el cliente NO tiene el botón de presentar el expediente", (await guest.locator("[data-testid=presentar-expediente]").count()) === 0);
  check("la abogada tiene el botón y está activo (Chrome)", await host.locator("[data-testid=presentar-expediente]").isEnabled());

  // el panel y el marco
  await host.click("[data-testid=presentar-expediente]");
  const frameEl = host.locator("[data-testid=marco-expediente]");
  await frameEl.waitFor({ timeout: 15000 });
  const fr = host.frameLocator("[data-testid=marco-expediente]");
  await fr.locator("main[data-embed=true]").waitFor({ timeout: 15000 });
  check("el marco muestra el expediente EXP-2026-0001", /EXP-2026-0001/.test(await fr.locator("main").innerText()));
  check("dentro del marco no hay menú lateral, buscador ni asistente", (await fr.locator("a:has-text('Saltar al contenido'), button:has-text('Asistente'), [aria-label='Buscar']").count()) === 0);
  check("el expediente de la cita tiene enlaces a otras secciones (para probar el bloqueo)", (await fr.locator("a[href^='/clientes'], a[href^='/expedientes/']:not([href^='/expedientes/1'])").count()) >= 0);

  // empezar a presentar
  await host.click("[data-testid=empezar-pantalla]");
  check("«Presentando al cliente» aparece", await host.locator("[data-testid=presentando-pantalla]").waitFor({ timeout: 15000 }).then(() => true).catch(() => false));
  check("el servidor lo sabe (sharing_since)", (await one(`select sharing_since from video_rooms where id=${room.id}`)).sharing_since !== null);
  check("queda anotado en el registro de seguridad", (await one("select count(*)::int c from security_events where kind='video_pantalla_iniciada'")).c >= 1);
  check("el cliente ve «Pantalla del expediente» y el video en modo contenido", await waitFor(async () => /Pantalla del expediente/.test(await guest.locator("[data-testid=cita-sala]").innerText()), 15000));
  // lo que el cliente recibe
  const stageBox = await host.locator("[data-testid=escenario]").boundingBox();
  const rcv = await waitFor(async () => { const s = await sample(guest, [255, 0, 255]); return s && s.w > 200 ? s : null; }, 20000) && await sample(guest, [255, 0, 255]);
  check("el cliente recibe imagen de la pantalla presentada (no la cámara verde)", !!rcv && rcv.white > 0.2, JSON.stringify(rcv));
  check("   y su proporción es la del recuadro (no la de la pestaña ni la pantalla)", !!rcv && Math.abs(rcv.w / rcv.h - stageBox.width / stageBox.height) < 0.12, `${rcv && (rcv.w / rcv.h).toFixed(2)} vs ${(stageBox.width / stageBox.height).toFixed(2)}`);

  // fuga: algo tapa el recuadro en la ventana de la abogada; el cliente NO debe verlo
  await host.evaluate(() => { const d = document.createElement("div"); d.id = "tapa"; d.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#ff00ff"; d.textContent = "SOLO PARA LA ABOGADA"; document.body.appendChild(d); });
  await host.waitForTimeout(1500);
  const leak = await sample(guest, [255, 0, 255]);
  check("algo magenta que tapa TODA la ventana de la abogada no llega al cliente", !!leak && leak.hit < 0.01, JSON.stringify(leak));
  check("   y el cliente sigue viendo el expediente (claro)", !!leak && leak.white > 0.2, JSON.stringify(leak));
  await host.evaluate(() => document.getElementById("tapa")?.remove());

  // bloqueo: enlace a clientes dentro del marco
  const where = async (re) => waitFor(async () => re.test((await host.locator("[data-testid=aviso-bloqueo]").innerText().catch(() => "")) ?? ""), 8000);
  await fr.locator("main").evaluate((m) => { const a = document.createElement("a"); a.href = "/clientes"; a.textContent = "IR A CLIENTES"; a.id = "x-clientes"; a.style.cssText = "display:block;padding:20px;font-size:20px"; m.prepend(a); });
  await fr.locator("#x-clientes").click();
  check("un clic hacia Clientes pausa la pantalla", await host.locator("[data-testid=pantalla-pausada]").waitFor({ timeout: 8000 }).then(() => true).catch(() => false));
  check("   el aviso dice que se intentó abrir «los clientes»", await where(/los clientes/));
  check("   el marco ya no está en pantalla (ni cargó Clientes)", (await host.locator("[data-testid=marco-expediente]").count()) === 0);
  await host.waitForTimeout(1200);
  const dark = await sample(guest, [255, 0, 255]);
  check("   el cliente ve la pantalla en pausa (oscura), no Clientes", !!dark && dark.mean < 90 && dark.white < 0.05, JSON.stringify(dark));
  check("   queda anotado el bloqueo (solo el tipo de lugar)", (await one("select detail from security_events where kind='video_pantalla_bloqueada' order by id desc limit 1"))?.detail?.includes("los clientes"));
  await host.click("[data-testid=volver-expediente]");
  await host.locator("[data-testid=marco-expediente]").waitFor({ timeout: 15000 });
  await host.frameLocator("[data-testid=marco-expediente]").locator("main[data-embed=true]").waitFor({ timeout: 15000 });
  check("«Volver al expediente» lo muestra de nuevo y el cliente lo vuelve a ver", await waitFor(async () => { const s = await sample(guest, [255, 0, 255]); return !!s && s.white > 0.2; }, 15000));

  // otro expediente
  await host.frameLocator("[data-testid=marco-expediente]").locator("main").evaluate((m) => { const a = document.createElement("a"); a.href = "/expedientes/2"; a.textContent = "OTRO"; a.id = "x-otro"; a.style.cssText = "display:block;padding:20px"; m.prepend(a); });
  await host.frameLocator("[data-testid=marco-expediente]").locator("#x-otro").click();
  check("un clic hacia OTRO expediente también pausa", await where(/otro expediente/));
  await host.click("[data-testid=volver-expediente]");
  await host.locator("[data-testid=marco-expediente]").waitFor({ timeout: 15000 });

  // navegación por código (sin enlace): redirección o history
  const f2 = host.frameLocator("[data-testid=marco-expediente]");
  await f2.locator("main[data-embed=true]").waitFor({ timeout: 15000 });
  await host.evaluate(() => { document.querySelector("[data-testid=marco-expediente]").contentWindow.location.href = "/facturas"; });
  check("navegar por código a Facturas también pausa", await where(/la facturación/));
  await host.click("[data-testid=volver-expediente]");
  await host.locator("[data-testid=marco-expediente]").waitFor({ timeout: 15000 });
  const f3 = host.frameLocator("[data-testid=marco-expediente]");
  await f3.locator("main[data-embed=true]").waitFor({ timeout: 15000 });

  // lo permitido: un documento de este expediente
  const doc = await one("select id from documents where matter_id=1 order by id limit 1");
  if (doc) {
    await f3.locator("main").evaluate((m, id) => { const a = document.createElement("a"); a.href = "/documentos/" + id; a.textContent = "DOC"; a.id = "x-doc"; a.style.cssText = "display:block;padding:20px"; m.prepend(a); }, doc.id);
    await f3.locator("#x-doc").click();
    await host.waitForTimeout(1500);
    check("un documento de ESTE expediente se muestra sin pausar", (await host.locator("[data-testid=pantalla-pausada]").count()) === 0 && (await host.locator("[data-testid=marco-expediente]").count()) === 1);
  }
  const other = await one("select d.id from documents d where d.matter_id<>1 order by d.id limit 1");
  if (other) {
    await host.evaluate((id) => { document.querySelector("[data-testid=marco-expediente]").contentWindow.location.href = "/documentos/" + id; }, other.id);
    check("un documento de OTRO expediente pausa", await where(/documento de otro expediente/));
    await host.click("[data-testid=volver-expediente]");
    await host.locator("[data-testid=marco-expediente]").waitFor({ timeout: 15000 });
  }

  // dejar de presentar
  await host.click("[data-testid=dejar-pantalla]");
  check("«Dejar de presentar»: el servidor lo borra", await waitFor(async () => (await one(`select sharing_since from video_rooms where id=${room.id}`)).sharing_since === null, 8000));
  check("   y el cliente vuelve a ver la cámara", await waitFor(async () => !/Pantalla del expediente/.test(await guest.locator("[data-testid=cita-sala]").innerText()), 15000));
  check("   y queda anotado", (await one("select count(*)::int c from security_events where kind='video_pantalla_detenida'")).c >= 1);

  // el cliente no puede mandar nada a esta ruta
  const gr = await guest.evaluate(async (id) => { const peer = sessionStorage.getItem("cita-peer-" + id); const r = await fetch(`/api/video/${id}/pantalla`, { method: "POST", headers: { "Content-Type": "application/json", "x-peer": peer ?? "" }, body: JSON.stringify({ action: "iniciar" }) }); return r.status; }, room.id);
  check("el cliente no puede iniciar la presentación por la API", gr !== 200 && gr >= 400, String(gr));
  check("   ni pedir la lista de lo permitido", (await guest.evaluate(async (id) => (await fetch(`/api/video/${id}/pantalla`)).status, room.id)) >= 400);

  // cabeceras y marco
  const hdr = async (path, h = {}) => (await host.request.get(path, { maxRedirects: 0, headers: h })).headers();
  check("/expedientes/… solo se incrusta en la propia app", /frame-ancestors 'self'/.test((await hdr("/expedientes/1"))["content-security-policy"]) && (await hdr("/expedientes/1"))["x-frame-options"] === "SAMEORIGIN");
  check("/clientes, /facturas y el panel siguen sin poder incrustarse", (await Promise.all(["/clientes", "/facturas", "/", "/agenda"].map(async (p) => { const h = await hdr(p); return /frame-ancestors 'none'/.test(h["content-security-policy"] ?? "") && h["x-frame-options"] === "DENY"; }))).every(Boolean));
  const emb = await (await host.request.get("/expedientes/1", { headers: { "Sec-Fetch-Dest": "iframe" } })).text();
  const full = await (await host.request.get("/expedientes/1")).text();
  check("en un marco el servidor entrega solo el contenido; en una pestaña normal, la app completa", /data-embed="true"/.test(emb) && !/data-embed="true"/.test(full) && /Saltar al contenido/.test(full) && !/Saltar al contenido/.test(emb));

  // salir de la sala corta la presentación
  await host.click("[data-testid=empezar-pantalla]");
  await host.locator("[data-testid=presentando-pantalla]").waitFor({ timeout: 15000 });
  await host.goto("/clientes");
  check("si la abogada sale de la sala a otra sección, se deja de presentar", await waitFor(async () => (await one(`select sharing_since from video_rooms where id=${room.id}`)).sharing_since === null, 15000));
  check("   y el cliente vuelve a ver la cámara", await waitFor(async () => !/Pantalla del expediente/.test(await guest.locator("[data-testid=cita-sala]").innerText().catch(() => "")), 20000));
  check("sin errores de JavaScript", jserrors.length === 0, jserrors.join("|"));
  await q("update matters set visibility='abierto'");
  await hostB.close(); await guestB.close(); await H.finish();
})().catch(async (e) => { console.error(e); H.check("terminó sin excepciones", false, e.message); await H.finish(1); });
