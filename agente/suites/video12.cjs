// Presentación a pantalla completa en el teléfono del cliente, y cámara vertical sin zoom.
const H = require("./h.cjs");
const { check, q, one, waitFor, sleep, STORE, fs, BASE } = H;
const crypto = require("crypto");
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const axeOf = async (page, label) => {
  await page.waitForFunction(() => document.title.length > 0, null, { timeout: 8000 }).catch(() => {});
  await page.addScriptTag({ content: axeSrc });
  const r = await page.evaluate(async () => { const x = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } }); return x.violations.map((v) => `${v.id}:${v.nodes.length}`); });
  check(`accesibilidad: ${label}`, r.length === 0, r.join(" | "));
};
const attr = (p, sel, a) => p.locator(sel).first().getAttribute(a).catch(() => null);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R 4 0 R 5 0 R]/Count 3>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\n4 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\n5 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
const S0 = "/tmp/agente";
const box = (p, sel) => p.locator(sel).first().boundingBox();

// Una «cámara» vertical (360×640) para el teléfono del cliente, y registro de lo que se le pide al navegador.
const portraitCamera = () => {
  window.__gum = [];
  const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (c) => {
    window.__gum.push(JSON.stringify(c));
    if (!c || !c.video) return orig(c);
    const audio = c.audio ? (await orig({ audio: true })).getAudioTracks() : [];
    const cv = document.createElement("canvas"); cv.width = 360; cv.height = 640;
    const g = cv.getContext("2d"); let n = 0;
    setInterval(() => { n++; g.fillStyle = "#245"; g.fillRect(0, 0, 360, 640); g.fillStyle = "#fc4"; g.beginPath(); g.arc(180, 220 + (n % 20), 90, 0, 7); g.fill(); g.fillRect(100, 330, 160, 240); }, 66);
    const s = cv.captureStream(15);
    return new MediaStream([...s.getVideoTracks(), ...audio]);
  };
};

(async () => {
  await q("delete from video_rooms");
  await q("delete from documents where name like 'PANT-%'");
  const key = crypto.randomUUID() + ".pdf";
  fs.mkdirSync(STORE, { recursive: true }); fs.writeFileSync(`${STORE}/${key}`, PDF);
  const pdfId = (await one("insert into documents (matter_id, name, category, mime_type, size_bytes, storage_key, uploaded_by_id) values (1,'PANT-contrato.pdf','Contrato','application/pdf',$1,$2,3) returning id", [PDF.length, key])).id;

  const b = await H.launch();
  const hc = await H.ctxFor(b, { viewport: { width: 1200, height: 800 } });
  const gc = await H.ctxFor(b, { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const host = await H.login(hc, "lucia@bufete.local", "demo-bufete-2026");
  host.on("dialog", (d) => d.accept());
  const jserrors = [];
  host.on("pageerror", (e) => jserrors.push("host: " + e.message));
  await host.goto("/expedientes/1/video");
  await host.fill("[data-testid=nueva-cita] input[name=title]", "Pantalla completa");
  await host.click("[data-testid=nueva-cita] button");
  const link = await host.locator("[data-testid=enlace-cita-url]").inputValue();
  const rid = (await one("select id from video_rooms order by id desc limit 1")).id;
  const guest = await gc.newPage();
  guest.on("pageerror", (e) => jserrors.push("guest: " + e.message));
  await guest.addInitScript(portraitCamera);
  await guest.goto(link); await guest.waitForURL(/\/cita$/);

  /* ---- cámara vertical: sin zoom ---- */
  await guest.locator("[data-testid=vista-previa]").waitFor();
  await waitFor(() => guest.evaluate(() => { const v = document.querySelector("[data-testid=vista-previa]"); return !!v && v.videoWidth > 0; }), 15000);
  const asked = await guest.evaluate(() => window.__gum.find((x) => x.includes("video")) || "");
  check("en un teléfono vertical se pide una imagen vertical a la cámara (720×1280, no 16:9)", /"width":\{"ideal":720\}/.test(asked) && /"height":\{"ideal":1280\}/.test(asked), asked);
  const hostAsked = await host.evaluate(() => 1); // el escritorio sigue pidiendo horizontal (se comprueba abajo con el controlador)
  const pv = await guest.evaluate(() => { const v = document.querySelector("[data-testid=vista-previa]"); const r = v.getBoundingClientRect(); return { fit: getComputedStyle(v).objectFit, w: r.width, h: r.height, vw: v.videoWidth, vh: v.videoHeight }; });
  check("la vista previa muestra la imagen completa (sin recortar): ajuste «contain»", pv.fit === "contain", JSON.stringify(pv));
  check("   y su recuadro es vertical, como la imagen", pv.h > pv.w, JSON.stringify(pv));
  await axeOf(guest, "vista previa vertical (teléfono)");

  await host.goto(`/video/${rid}`);
  await host.click("[data-testid=entrar-sala]");
  await host.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  await guest.fill("[data-testid=nombre-cliente]", "Ana Mora Prueba");
  await guest.click("[data-testid=entrar-sala]");
  await guest.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  check("se conectan", await waitFor(async () => (await attr(host, "[data-testid=cita-sala]", "data-conn")) === "connected", 40000));
  check("la abogada detecta que la imagen del cliente es vertical y adapta el recuadro", await waitFor(async () => (await attr(host, "[data-testid=escena-video]", "data-forma")) === "vertical", 15000));
  const st = await host.evaluate(() => { const e = document.querySelector("[data-testid=escena-video]").getBoundingClientRect(); const v = document.querySelector("[data-testid=video-remoto]"); return { w: e.width, h: e.height, fit: getComputedStyle(v).objectFit, vw: v.videoWidth, vh: v.videoHeight }; });
  check("el recuadro de la abogada es vertical (3:4) y no recorta la imagen", st.h > st.w && Math.abs(st.w / st.h - 0.75) < 0.03 && st.fit === "contain", JSON.stringify(st));
  await axeOf(host, "sala con el cliente en vertical (escritorio)");
  if (process.env.SHOTS) { await host.screenshot({ path: `${process.env.SHOTS}/110-anfitriona-vertical.jpg`, type: "jpeg", quality: 82 }); await guest.screenshot({ path: `${process.env.SHOTS}/111-cliente-sala.jpg`, type: "jpeg", quality: 82 }); }

  /* ---- presentar un documento: el cliente lo ve a pantalla completa ---- */
  await host.click("[data-testid=presentar-documento]");
  await host.locator("[data-testid=lista-presentables] li", { hasText: "PANT-contrato.pdf" }).locator("button").click();
  await host.locator("[data-testid=documento-presentado]").waitFor({ timeout: 8000 });
  check("el cliente ve el documento en pocos segundos", await waitFor(async () => (await guest.locator("[data-testid=documento-presentado]").count()) === 1, 10000));
  check("en el teléfono se abre solo a pantalla completa", (await attr(guest, "[data-testid=documento-presentado]", "data-full")) === "si");
  const gb = await box(guest, "[data-testid=documento-presentado]");
  check("   y ocupa toda la pantalla del teléfono (390×780)", gb && gb.x === 0 && gb.y === 0 && gb.width >= 389 && gb.height >= 779, JSON.stringify(gb));
  const fb = await box(guest, "[data-testid=marco-presentado]");
  check("   el documento mide más de 600 px de alto (antes cabía en unos 400)", fb && fb.height > 600, JSON.stringify(fb));
  check("la abogada lo ve en su tamaño normal, no a pantalla completa", (await attr(host, "[data-testid=documento-presentado]", "data-full")) === "no");
  await axeOf(guest, "presentación a pantalla completa (teléfono)");
  if (process.env.SHOTS) { await guest.screenshot({ path: `${process.env.SHOTS}/112-cliente-pantalla-completa.jpg`, type: "jpeg", quality: 82 }); await host.screenshot({ path: `${process.env.SHOTS}/113-anfitriona-presenta.jpg`, type: "jpeg", quality: 82 }); }

  await guest.click("[data-testid=presentacion-pantalla-completa]");
  if (process.env.SHOTS) await guest.screenshot({ path: `${process.env.SHOTS}/114-cliente-sale.jpg`, type: "jpeg", quality: 82 });
  check("el cliente puede salir de la pantalla completa", await waitFor(async () => (await attr(guest, "[data-testid=documento-presentado]", "data-full")) === "no", 4000));
  check("   y entonces ve también los botones de la sala", (await guest.locator("[data-testid=alternar-microfono]").isVisible()));
  await guest.click("[data-testid=presentacion-pantalla-completa]");
  check("   y puede volver a ponerlo a pantalla completa", await waitFor(async () => (await attr(guest, "[data-testid=documento-presentado]", "data-full")) === "si", 4000));
  check("al cambiar de página la abogada, el cliente sigue a pantalla completa", await (async () => { await host.fill("[data-testid=pagina-presentada]", "2"); await host.press("[data-testid=pagina-presentada]", "Enter"); await sleep(2500); return (await attr(guest, "[data-testid=documento-presentado]", "data-full")) === "si"; })());

  await host.click("#pres-page", { trial: true }).catch(() => {});
  await host.click("[data-testid=presentacion-pantalla-completa]");
  check("la abogada también puede ampliar el documento en su pantalla", (await attr(host, "[data-testid=documento-presentado]", "data-full")) === "si");
  const hb = await box(host, "[data-testid=documento-presentado]");
  check("   y ocupa toda su ventana", hb && hb.width >= 1199 && hb.height >= 799, JSON.stringify(hb));
  await host.click("[data-testid=presentacion-pantalla-completa]");

  await host.click("[data-testid=dejar-de-presentar]");
  check("al dejar de presentar, el cliente vuelve a la sala", await waitFor(async () => (await guest.locator("[data-testid=documento-presentado]").count()) === 0, 8000));

  if (process.env.SHOTS) {
    const png = fs.readFileSync(S0 + "/contrato-ficticio.png");
    const k2 = crypto.randomUUID() + ".png"; fs.writeFileSync(`${STORE}/${k2}`, png);
    await q("insert into documents (matter_id, name, category, mime_type, size_bytes, storage_key, uploaded_by_id) values (1,'PANT-contrato-ficticio.png','Contrato','image/png',$1,$2,3)", [png.length, k2]);
    await host.click("[data-testid=presentar-documento]");
    await host.locator("[data-testid=lista-presentables] li", { hasText: "PANT-contrato-ficticio.png" }).locator("button").click();
    await guest.locator("[data-testid=imagen-presentada]").waitFor({ timeout: 10000 }); await sleep(1500);
    await guest.screenshot({ path: `${process.env.SHOTS}/115-cliente-documento.jpg`, type: "jpeg", quality: 85 });
    await host.click("[data-testid=dejar-de-presentar]"); await sleep(800);
  }

  /* ---- escritorio: sigue pidiendo imagen horizontal ---- */
  const dctx = await H.ctxFor(b, { viewport: { width: 1200, height: 800 } });
  const d = await dctx.newPage();
  await d.addInitScript(() => { window.__gum = []; const o = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = (c) => { window.__gum.push(JSON.stringify(c)); return o(c); }; });
  await q("update video_rooms set status='abierta' where id=$1", [rid]);
  await d.goto(link); await d.waitForURL(/\/cita$/);
  await waitFor(() => d.evaluate(() => window.__gum.length > 0), 10000);
  const dAsked = await d.evaluate(() => window.__gum.find((x) => x.includes("video")) || "");
  check("en una computadora se sigue pidiendo imagen horizontal (1280×720)", /"width":\{"ideal":1280\}/.test(dAsked) && /"height":\{"ideal":720\}/.test(dAsked), dAsked);

  check("sin errores de JavaScript", jserrors.length === 0, jserrors.join(" | "));
  await q("delete from documents where name like 'PANT-%'");
  await b.close(); H.finish();
})();
