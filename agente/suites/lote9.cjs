// Lote 9: no colgar la llamada sin querer, volver al expediente desde la hoja, y que lo presentado quede en la grabación.
const H = require("./h.cjs");
const { chromium } = require("playwright");
const { check, q, one, waitFor, sleep, STORE, fs, BASE } = H;
const crypto = require("crypto");
const { execSync } = require("child_process");
const S = "/tmp/agente";
const attr = (p, sel, a) => p.locator(sel).first().getAttribute(a).catch(() => null);

async function addDoc(matterId, name, category, data) {
  const key = crypto.randomUUID() + "." + name.split(".").pop();
  fs.mkdirSync(STORE, { recursive: true });
  fs.writeFileSync(`${STORE}/${key}`, data);
  const mime = name.endsWith(".pdf") ? "application/pdf" : "image/png";
  return (await one("insert into documents (matter_id, name, category, mime_type, size_bytes, storage_key, uploaded_by_id) values ($1,$2,$3,$4,$5,$6,3) returning id", [matterId, name, category, mime, data.length, key])).id;
}

(async () => {
  await q("delete from video_rooms");
  await q("delete from documents where name like 'REC-%' or category='Cita en video'");
  const pdfId = await addDoc(1, "REC-oficio.pdf", "Oficio", fs.readFileSync(`${S}/ocr/escaneado2.pdf`));
  await addDoc(1, "REC-foto.png", "Prueba", fs.readFileSync(`${S}/ocr/foto.png`));

  const hostB = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), headless: false, args: ["--use-fake-device-for-media-stream", "--auto-accept-this-tab-capture", "--disable-features=WebRtcHideLocalIpsWithMdns", "--autoplay-policy=no-user-gesture-required", "--no-sandbox"] });
  const guestB = await H.launch();
  const hostCtx = await hostB.newContext({ baseURL: BASE, permissions: ["camera", "microphone"], viewport: { width: 1280, height: 900 } });
  const guestCtx = await H.ctxFor(guestB);
  const host = await H.login(hostCtx, "lucia@bufete.local", "demo-bufete-2026");
  const jserrors = [];
  host.on("pageerror", (e) => jserrors.push("host: " + e.message));
  const dialogs = [];
  host.on("dialog", (d) => { dialogs.push(d.type()); if (d.type() === "beforeunload") void d.dismiss(); else void d.accept(); });

  await host.goto("/expedientes/1/video");
  await host.fill("[data-testid=nueva-cita] input[name=title]", "Colgar y grabar");
  await host.click("[data-testid=nueva-cita] button");
  const link = await host.locator("[data-testid=enlace-cita-url]").inputValue();
  const rid = (await one("select id from video_rooms order by id desc limit 1")).id;
  await host.goto(`/video/${rid}`);
  await host.click("[data-testid=entrar-sala]");
  await host.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  const guest = await guestCtx.newPage();
  guest.on("pageerror", (e) => jserrors.push("guest: " + e.message));
  await guest.goto(link); await guest.waitForURL(/\/cita$/);
  await guest.fill("[data-testid=nombre-cliente]", "Ana Mora Prueba");
  await guest.click("[data-testid=entrar-sala]");
  await guest.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  const connected = () => waitFor(async () => (await attr(host, "[data-testid=cita-sala]", "data-conn")) === "connected" && (await attr(guest, "[data-testid=cita-sala]", "data-conn")) === "connected", 40000);
  check("los dos conectados", await connected());
  const dlg = host.locator("[data-testid=confirmar-colgar]");

  /* ---- A. No colgar sin querer ---- */
  check("la sala marca la página «en llamada»", (await host.evaluate(() => document.documentElement.dataset.inCall)) === "1");
  await host.goBack().catch(() => {});
  check("la tecla «atrás» NO sale de la sala: pregunta si quiere colgar", await dlg.waitFor({ timeout: 5000 }).then(() => true).catch(() => false) && /\/video\/\d+/.test(host.url()), host.url());
  check("   la pregunta explica que la llamada se desconecta", /se desconecta/.test(await dlg.innerText()));
  check("   y la llamada sigue conectada mientras tanto", (await attr(host, "[data-testid=cita-sala]", "data-conn")) === "connected" && (await attr(guest, "[data-testid=cita-sala]", "data-conn")) === "connected");
  check("   el foco queda en «Seguir en la llamada»", await host.evaluate(() => document.activeElement?.getAttribute("data-testid")) === "seguir-llamada");
  await host.click("[data-testid=seguir-llamada]");
  check("«Seguir en la llamada» cierra la pregunta y todo sigue igual", await waitFor(async () => !(await dlg.isVisible()), 3000) && /\/video\/\d+/.test(host.url()));
  await host.goBack().catch(() => {}); await dlg.waitFor({ timeout: 5000 });
  await host.keyboard.press("Escape");
  check("Escape también la cierra", await waitFor(async () => !(await dlg.isVisible()), 3000));
  // atrás varias veces seguidas: sigue protegida
  for (let i = 0; i < 3; i++) { await host.goBack().catch(() => {}); await sleep(250); }
  check("pulsar «atrás» varias veces seguidas tampoco la saca", /\/video\/\d+/.test(host.url()) && await dlg.isVisible());
  await host.click("[data-testid=seguir-llamada]");
  // un enlace del menú
  await host.locator("a[href='/clientes']").first().click();
  check("un enlace del menú (Clientes) pregunta antes de salir", await dlg.waitFor({ timeout: 5000 }).then(() => true).catch(() => false) && /\/video\//.test(host.url()));
  check("   y ofrece abrirlo en otra pestaña", (await host.locator("[data-testid=abrir-otra-pestana]").count()) === 1);
  const [popup] = await Promise.all([hostCtx.waitForEvent("page", { timeout: 8000 }).catch(() => null), host.click("[data-testid=abrir-otra-pestana]")]);
  check("«Abrir en otra pestaña» abre Clientes sin tocar la llamada", !!popup && await waitFor(async () => /\/clientes/.test(popup.url()), 8000) && (await attr(host, "[data-testid=cita-sala]", "data-conn")) === "connected", popup?.url());
  await popup?.close();
  // atajo de teclado g + c
  await host.locator("body").click({ position: { x: 5, y: 300 } });
  await host.keyboard.press("g"); await host.keyboard.press("c");
  check("el atajo de teclado «g c» pregunta en lugar de salir", await dlg.waitFor({ timeout: 5000 }).then(() => true).catch(() => false) && /\/video\//.test(host.url()));
  await host.click("[data-testid=seguir-llamada]");
  // buscador Ctrl+K
  await host.keyboard.press("Control+k");
  await host.keyboard.type("clientes");
  await sleep(700);
  await host.keyboard.press("Enter");
  await sleep(1200);
  check("el buscador (Ctrl+K) tampoco la saca sin preguntar", /\/video\//.test(host.url()));
  if (await dlg.isVisible()) await host.click("[data-testid=seguir-llamada]");
  // recargar / cerrar la pestaña
  dialogs.length = 0;
  await host.reload({ timeout: 4000 }).catch(() => {});
  check("recargar o cerrar la pestaña muestra el aviso del navegador", dialogs.includes("beforeunload") && /\/video\//.test(host.url()), dialogs.join(","));
  // el cliente
  await guest.goBack().catch(() => {});
  check("el cliente también: «atrás» pregunta y no lo saca", await guest.locator("[data-testid=confirmar-colgar]").waitFor({ timeout: 5000 }).then(() => true).catch(() => false));
  check("   y le dice que la abogada dejará de verlo", /Lucía|abogad|deja de verle/i.test(await guest.locator("[data-testid=confirmar-colgar]").innerText()));
  await guest.click("[data-testid=seguir-llamada]");
  check("   la llamada del cliente sigue conectada", (await attr(guest, "[data-testid=cita-sala]", "data-conn")) === "connected" && (await attr(host, "[data-testid=cita-sala]", "data-other")) === "si");

  /* ---- B. Volver al expediente ---- */
  const open = host.locator("[data-testid=abrir-expediente]");
  check("la sala tiene «Abrir el expediente» (otra pestaña, la llamada sigue)", (await open.count()) === 1 && (await open.getAttribute("target")) === "_blank" && /\/expedientes\/1$/.test((await open.getAttribute("href")) ?? ""));
  await host.click("[data-testid=presentar-expediente]");
  const frameEl = host.locator("[data-testid=marco-expediente]");
  await frameEl.waitFor({ timeout: 15000 });
  const fr = host.frameLocator("[data-testid=marco-expediente]");
  await fr.locator("main[data-embed=true]").waitFor({ timeout: 15000 });
  const frameUrl = async () => (await (await frameEl.elementHandle()).contentFrame()).url();
  check("la hoja tiene «Atrás» y «Volver al expediente»", (await host.locator("[data-testid=expediente-atras]").count()) === 1 && (await host.locator("[data-testid=expediente-inicio]").count()) === 1);
  const tab = fr.locator("a[href*='tab=documentos']").first();
  const u0 = await frameUrl();
  if (await tab.count()) {
    await tab.click();
    await waitFor(async () => (await frameUrl()) !== u0, 8000);
    const u1 = await frameUrl();
    await host.click("[data-testid=expediente-atras]");
    check("«Atrás» regresa a la pantalla anterior del expediente", await waitFor(async () => (await frameUrl()) === u0, 8000), `${u1} → ${await frameUrl()}`);
    await tab.click(); await waitFor(async () => (await frameUrl()) !== u0, 8000);
    await host.click("[data-testid=expediente-inicio]");
    check("«Volver al expediente» vuelve al inicio del expediente", await waitFor(async () => /\/expedientes\/1\?embed=1$/.test(await frameUrl()), 8000), await frameUrl());
  } else check("el marco tiene la pestaña Documentos", false);
  check("mientras tanto la llamada y la hoja siguen en su sitio", (await attr(host, "[data-testid=cita-sala]", "data-conn")) === "connected" && /\/video\//.test(host.url()));
  // Las pantallas que se abrieron dentro del marco también cuentan en el historial del navegador: «atrás» puede tener que pulsarse más de una vez.
  let askedAfter = 0;
  for (let i = 1; i <= 4 && !(await dlg.isVisible()); i++) { await host.goBack().catch(() => {}); await sleep(600); askedAfter = i; }
  check("con la hoja abierta, «atrás» pregunta y la llamada sigue", (await dlg.isVisible()) && /\/video\//.test(host.url()) && (await attr(host, "[data-testid=cita-sala]", "data-conn")) === "connected", `pulsaciones: ${askedAfter}`);
  check("con la hoja abierta, «atrás» también pregunta (la pregunta queda por encima de la hoja)", await host.evaluate(() => { const r = document.querySelector("[data-testid=confirmar-colgar] > div")?.getBoundingClientRect(); if (!r) return false; const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!el?.closest("[data-testid=confirmar-colgar]"); }));
  await host.click("[data-testid=seguir-llamada]");
  await host.click("[data-testid=cerrar-pantalla]");

  /* ---- C. Lo presentado queda en la grabación ---- */
  await host.click("[data-testid=pedir-permiso]");
  await guest.locator("[data-testid=aceptar-grabacion]").waitFor({ timeout: 10000 });
  await guest.click("[data-testid=aceptar-grabacion]");
  check("la grabación arranca", await waitFor(async () => (await attr(host, "[data-testid=cita-sala]", "data-recording")) === "si", 25000));
  const t0 = Date.now();
  const mark = {};
  await sleep(4000); mark.cams = [Date.now() - t0];
  const present = async (name) => { await host.click("[data-testid=presentar-documento]"); await host.locator("[data-testid=selector-presentar]").waitFor({ timeout: 8000 }); await host.locator("[data-testid=lista-presentables] li", { hasText: name }).locator("button").click(); await host.locator("[data-testid=documento-presentado]").waitFor({ timeout: 8000 }); };
  mark.pdf = [Date.now() - t0]; await present("REC-oficio.pdf"); await sleep(6000); mark.pdf.push(Date.now() - t0);
  await host.click("[data-testid=dejar-de-presentar]");
  await sleep(3000); mark.cams2 = [Date.now() - t0 - 2500, Date.now() - t0];
  mark.png = [Date.now() - t0]; await present("REC-foto.png"); await sleep(5000); mark.png.push(Date.now() - t0);
  await host.click("[data-testid=dejar-de-presentar]");
  await sleep(2500);
  mark.exp = [Date.now() - t0];
  await host.click("[data-testid=presentar-expediente]");
  await frameEl.waitFor({ timeout: 15000 });
  await fr.locator("main[data-embed=true]").waitFor({ timeout: 15000 });
  await host.click("[data-testid=empezar-pantalla]");
  await host.locator("[data-testid=presentando-pantalla]").waitFor({ timeout: 15000 });
  await sleep(6000); mark.exp.push(Date.now() - t0);
  await host.click("[data-testid=dejar-pantalla]");
  await host.click("[data-testid=cerrar-pantalla]");
  await sleep(3000); mark.end = Date.now() - t0;
  console.log("líneas de tiempo (ms desde el inicio de la grabación):", JSON.stringify(mark));

  /* ---- Colgar de verdad ---- */
  for (let i = 1; i <= 4 && !(await dlg.isVisible()); i++) { await host.goBack().catch(() => {}); await sleep(600); }
  await dlg.waitFor({ timeout: 5000 });
  await host.click("[data-testid=colgar-y-salir]");
  check("«Colgar y salir» sale de la sala y vuelve a la página anterior", await waitFor(async () => /\/expedientes\/1\/video/.test(host.url()), 15000), host.url());
  const rm = await one("select status, host_seen_at from video_rooms where id=$1", [rid]);
  check("la cita queda abierta (solo colgó ella; puede volver a entrar)", rm.status === "abierta");
  const got = await waitFor(async () => (await one("select status, document_id from video_recordings where room_id=$1 order by id desc limit 1", [rid]))?.document_id ? true : false, 40000, 1000);
  check("la grabación quedó guardada como documento del expediente", got);
  const rec = await one("select d.storage_key, d.name from video_recordings r join documents d on d.id=r.document_id where r.room_id=$1 order by r.id desc limit 1", [rid]);
  const file = `${STORE}/${rec.storage_key}`;
  const probe = JSON.parse(execSync(`ffprobe -v error -show_streams -show_format -of json "${file}"`).toString());
  const vs = probe.streams.find((s) => s.codec_type === "video");
  check("el video de la grabación mide 1280×720", vs && vs.width === 1280 && vs.height === 720, vs && `${vs.width}x${vs.height}`);
  fs.rmSync(`${S}/rec-frames`, { recursive: true, force: true }); fs.mkdirSync(`${S}/rec-frames`);
  execSync(`ffmpeg -v error -i "${file}" -vf fps=1 "${S}/rec-frames/f%03d.png"`);
  const metrics = JSON.parse(execSync(`python3 -I -c "
import sys,json,glob
from PIL import Image
out=[]
for f in sorted(glob.glob('${S}/rec-frames/f*.png')):
    im=Image.open(f).convert('RGB'); W,H=im.size
    px=im.load()
    def white(x0,x1):
        n=0;t=0
        for y in range(0,H,6):
            for x in range(x0,x1,6):
                r,g,b=px[x,y]; t+=1
                if r>225 and g>225 and b>225: n+=1
        return n/t
    def bright(x0,x1):
        s=0;t=0
        for y in range(0,H,10):
            for x in range(x0,x1,10):
                s+=sum(px[x,y]);t+=3
        return s/t
    out.append({'f':f[-7:-4],'wl':round(white(0,int(W*0.75)),3),'bc':round(bright(int(W*0.75),W),1),'bl':round(bright(0,int(W*0.75)),1)})
print(json.dumps(out))"`).toString());
  console.log("fotogramas (1 por segundo): ", metrics.map((m) => `${m.f}:${m.wl}`).join(" "));
  const sec = (ms) => Math.floor(ms / 1000);
  const rangeIn = (a, b) => metrics.filter((m) => Number(m.f) >= a && Number(m.f) <= b);
  // La grabación puede empezar un poco antes o después de t0: se busca dónde empieza el bloque blanco.
  const whiteFrames = metrics.filter((m) => m.wl > 0.35);
  check("hay fotogramas con un documento a la vista (zona principal casi blanca)", whiteFrames.length >= 8, `${whiteFrames.length} de ${metrics.length}`);
  check("   y también fotogramas solo con las cámaras (sin documento)", metrics.filter((m) => m.wl < 0.12).length >= 3);
  // pasa de cámaras → documento → cámaras → documento → cámaras → pantalla → cámaras
  const flags = metrics.map((m) => (m.wl > 0.35 ? "D" : m.wl < 0.12 ? "c" : "?")).join("");
  const blocks = flags.replace(/\?/g, "").replace(/(.)\1+/g, "$1");
  check("la secuencia de la grabación es cámaras → presentación → cámaras → …", /^c?D+c?D+c?D?c?$|^c?(Dc?){2,3}$/.test(blocks) || (blocks.match(/D/g) || []).length >= 2, `${flags}  (${blocks})`);
  check("durante la presentación las dos cámaras siguen a la vista (columna derecha con imagen)", whiteFrames.every((m) => m.bc > 20), whiteFrames.map((m) => m.bc).join(","));
  fs.copyFileSync(`${S}/rec-frames/f${String(metrics.find((m) => m.wl > 0.35)?.f ?? "001")}.png`, `${S}/rec-pdf-frame.png`);

  /* ---- Volver a entrar y terminar: la nota dice qué se presentó ---- */
  await host.goto(`/video/${rid}`);
  await host.click("[data-testid=entrar-sala]");
  await host.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  await host.click("[data-testid=terminar-cita]");
  await host.locator("[data-testid=cita-terminada]").waitFor({ timeout: 20000 });
  const note = await one("select body from matter_notes where matter_id=1 order by id desc limit 1");
  console.log(note.body);
  check("la nota del expediente dice qué se le presentó al cliente", /Se le presentó al cliente:/.test(note.body) && /documento «REC-oficio\.pdf»/.test(note.body) && /documento «REC-foto\.png»/.test(note.body) && /el expediente \(pantalla\)/.test(note.body));
  check("sin errores de JavaScript en las páginas", jserrors.length === 0, jserrors.join(" | "));
  await hostB.close(); await guestB.close();
  await H.finish();
})().catch(async (e) => { console.error(e); H.check("terminó sin excepciones", false, e.message); await H.finish(1); });
