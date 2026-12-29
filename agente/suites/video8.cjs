// Sala de la cita: iconos, elegir qué ver (cliente / ambos / yo) y el enlace durante la llamada.
const H = require("./h.cjs");
const { check, q, one, waitFor, fs } = H;
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const axeOf = async (page, label) => {
  await page.waitForFunction(() => document.title.length > 0, null, { timeout: 8000 }).catch(() => {});
  await page.addScriptTag({ content: axeSrc });
  const r = await page.evaluate(async () => { const x = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } }); return x.violations.map((v) => `${v.id}:${v.nodes.length}`); });
  check(`${label}: sin errores de accesibilidad`, r.length === 0, r.join(","));
};
const attr = (p, sel, a) => p.locator(sel).first().getAttribute(a).catch(() => null);
const w = (p, sel) => p.locator(sel).evaluate((e) => Math.round(e.getBoundingClientRect().width)).catch(() => 0);

(async () => {
  await q("delete from video_rooms");
  const b = await H.launch();
  const hostCtx = await H.ctxFor(b), guestCtx = await H.ctxFor(b);
  const host = await H.login(hostCtx, "lucia@bufete.local", "demo-bufete-2026");
  const jserrors = []; host.on("pageerror", (e) => jserrors.push(e.message));
  host.on("dialog", (d) => d.accept());
  await host.goto("/expedientes/1/video");
  await host.fill("[data-testid=nueva-cita] input[name=title]", "Prueba del enlace");
  await host.click("[data-testid=nueva-cita] button");
  const link = await host.locator("[data-testid=enlace-cita-url]").inputValue();
  const room = await one("select * from video_rooms order by id desc limit 1");
  check("el token se guarda cifrado: no aparece en claro en la fila", !!room.token_enc && !JSON.stringify(room).includes(link.split("t=")[1]));

  await host.goto(`/video/${room.id}`);
  await host.click("[data-testid=entrar-sala]");
  await host.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });

  /* iconos */
  for (const t of ["alternar-microfono", "alternar-camara", "pedir-permiso", "presentar-documento", "ver-enlace", "terminar-cita"]) {
    check(`el botón ${t} lleva icono`, (await host.locator(`[data-testid=${t}] svg[aria-hidden=true]`).count()) === 1);
  }
  const wasText = await host.locator("[data-testid=alternar-microfono]").innerText();
  await host.click("[data-testid=alternar-microfono]");
  check("silenciar cambia texto e icono (sigue lleno de sentido)", /Activar micrófono/.test(await host.locator("[data-testid=alternar-microfono]").innerText()) && /Silenciar/.test(wasText));
  await host.click("[data-testid=alternar-microfono]");

  /* el enlace durante la llamada */
  check("el panel del enlace está cerrado al entrar", (await host.locator("[data-testid=panel-enlace]").count()) === 0);
  await host.click("[data-testid=ver-enlace]");
  await host.locator("[data-testid=enlace-en-llamada]").waitFor({ timeout: 10000 });
  check("el enlace de la llamada es el mismo que se creó", (await host.locator("[data-testid=enlace-en-llamada]").inputValue()) === link);
  check("   y el botón de WhatsApp lleva ese enlace", decodeURIComponent((await host.locator("[data-testid=panel-enlace] a:has-text('WhatsApp')").getAttribute("href")) ?? "").includes(link));
  await host.context().grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  await host.click("[data-testid=copiar-enlace-llamada]");
  check("«Copiar enlace» confirma «Copiado»", await waitFor(async () => /Copiado/.test(await host.locator("[data-testid=copiar-enlace-llamada]").innerText()), 4000));
  check("ver el enlace queda en el registro de seguridad", (await one("select count(*)::int c from security_events where kind='video_enlace_visto'")).c >= 1);
  await axeOf(host, "sala con el panel del enlace");

  /* el cliente usa ese mismo enlace */
  const guest = await guestCtx.newPage();
  await guest.goto(link);
  await guest.fill("[data-testid=nombre-cliente]", "Ana Mora Prueba");
  await guest.click("[data-testid=entrar-sala]");
  await guest.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  check("el cliente entra con el enlace que se volvió a ver", await waitFor(async () => (await attr(host, "[data-testid=cita-sala]", "data-conn")) === "connected", 40000));
  check("la sala del cliente NO tiene botón de enlace ni de presentar", (await guest.locator("[data-testid=ver-enlace]").count()) === 0 && (await guest.locator("[data-testid=presentar-documento]").count()) === 0);
  check("el cliente tiene su selector de vista y los iconos", (await guest.locator("[data-testid=ver-yo]").count()) === 1 && (await guest.locator("[data-testid=salir-cita] svg").count()) === 1);

  /* qué ver */
  const bigLocal = async () => (await w(host, "[data-testid=video-local]")) > (await w(host, "[data-testid=video-remoto]"));
  check("por defecto (Ambos): el cliente grande y mi cámara pequeña", (await w(host, "[data-testid=video-remoto]")) > 400 && (await w(host, "[data-testid=video-local]")) < 200);
  await host.click("[data-testid=ver-yo]");
  check("«Yo»: mi cámara grande y la del cliente pequeña", await bigLocal() && (await attr(host, "[data-testid=ver-yo]", "aria-pressed")) === "true");
  check("   y el video del cliente sigue recibiendo imagen", await host.evaluate(() => { const v = document.querySelector("[data-testid=video-remoto]"); return v.videoWidth > 0; }));
  await host.click("[data-testid=ver-cliente]");
  check("«Cliente»: mi cámara se oculta y el cliente ocupa todo", (await host.locator("[data-testid=video-local]").isHidden()) && (await w(host, "[data-testid=video-remoto]")) > 400);
  check("   mi cámara sigue encendida para el cliente (solo se oculta mi vista)", await waitFor(() => guest.evaluate(() => { const v = document.querySelector("[data-testid=video-remoto]"); return !!v && v.videoWidth > 0; }), 10000));
  await host.click("[data-testid=ver-ambos]");
  check("«Ambos» vuelve a la vista inicial", !(await bigLocal()));
  await axeOf(host, "sala con selector de vista");

  /* generar uno nuevo con el cliente conectado */
  await host.click("[data-testid=ver-enlace]").catch(() => {});
  if (!(await host.locator("[data-testid=panel-enlace]").count())) await host.click("[data-testid=ver-enlace]");
  await host.locator("[data-testid=enlace-en-llamada]").waitFor();
  await host.click("text=Generar enlace nuevo");
  await host.waitForTimeout(800);
  const link2 = await host.locator("[data-testid=enlace-en-llamada]").inputValue();
  check("«Generar enlace nuevo» da un enlace distinto", link2 !== link && /\/cita\/entrar\?t=[A-Za-z0-9_-]{43}$/.test(link2));
  const old = await guestCtx.newPage();
  await old.goto(link);
  check("el enlace anterior ya no sirve", /no es válido|venció|no existe|ya no|inválido/i.test(await old.locator("body").innerText()));

  /* teléfono */
  const mCtx = await H.ctxFor(b, { viewport: { width: 375, height: 740 }, isMobile: true, hasTouch: true });
  const m = await H.login(mCtx, "lucia@bufete.local", "demo-bufete-2026");
  await m.goto(`/video/${room.id}`);
  await m.click("[data-testid=entrar-sala]");
  await m.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  await m.click("[data-testid=ver-enlace]");
  await m.locator("[data-testid=enlace-en-llamada]").waitFor();
  check("teléfono: sin desplazamiento horizontal", await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  const small = await m.evaluate(() => [...document.querySelectorAll("[data-testid=cita-sala] button, [data-testid=panel-enlace] button, [data-testid=panel-enlace] a")].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 36).map((e) => e.textContent.trim().slice(0, 20)));
  check("teléfono: botones de al menos 36 px de alto", small.length === 0, small.join("|"));
  await axeOf(m, "teléfono con el enlace");
  await m.emulateMedia({ colorScheme: "dark" });
  await axeOf(m, "teléfono, oscuro");

  /* al terminar, el enlace desaparece de la base */
  await host.click("[data-testid=terminar-cita]");
  await waitFor(async () => (await one("select status from video_rooms where id=$1", [room.id])).status !== "abierta", 15000);
  check("al terminar la cita se borra el token cifrado", (await one("select token_enc from video_rooms where id=$1", [room.id])).token_enc === null);
  check("sin errores de JavaScript", jserrors.length === 0, jserrors.join("|"));
  await q("update matters set visibility='abierto'");
  await b.close(); await H.finish();
})().catch(async (e) => { console.error(e); H.check("terminó sin excepciones", false, e.message); await H.finish(1); });
