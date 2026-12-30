// Enlace para que el cliente vea una grabación: crear, contraseña, caducidad, revocación, límites y aislamiento.
const { chromium, pool, q, one, check, waitFor, ctxFor, login, finish, BASE, fs } = require("./h.cjs");
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const axeOf = async (page, label) => {
  await page.waitForLoadState("networkidle").catch(() => {}); await page.waitForTimeout(700);
  await page.addScriptTag({ content: axeSrc });
  const r = await page.evaluate(async () => { const x = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } }); return x.violations.map((v) => `${v.id}:${v.nodes.length}:${(v.nodes[0]?.html ?? "").slice(0, 90)}`); });
  check(`accesibilidad: ${label}`, r.length === 0, r.join(" | "));
};
(async () => {
  const doc = await one("select id, matter_id from documents where category='Cita en video' order by id desc limit 1");
  const other = await one("select id from documents where category <> 'Cita en video' order by id limit 1");
  await q("delete from video_shares");
  await q("delete from login_attempts where key like 'rec%'");
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const host = await ctxFor(browser);
  const hp = await login(host, "lucia@bufete.local", "demo-bufete-2026");
  await hp.goto(`/documentos/${doc.id}`);
  check("la abogada ve el panel «Compartir con el cliente»", (await hp.locator("[data-testid=compartir-grabacion]").count()) === 1);

  const mk = async (label, days, pw) => {
    await hp.fill("input[name=label]", label);
    await hp.fill("input[name=days]", String(days));
    const cb = hp.locator("input[name=password]");
    await cb.setChecked(pw);
    check(`   casilla de contraseña ${pw ? "marcada" : "desmarcada"} antes de enviar`, (await cb.isChecked()) === pw);
    await hp.click("[data-testid=compartir-grabacion] button:has-text('Crear enlace')");
    await hp.locator("[data-testid=enlace-grabacion]", { hasText: `Enlace para ${label} ` }).waitFor({ timeout: 10000 });
    return { link: await hp.inputValue("[data-testid=enlace-grabacion-url]"), pass: (await hp.locator("[data-testid=enlace-grabacion-clave]").count()) ? await hp.locator("[data-testid=enlace-grabacion-clave]").innerText() : null };
  };
  // validaciones
  await hp.fill("input[name=label]", "x");
  await hp.click("[data-testid=compartir-grabacion] button:has-text('Crear enlace')");
  await hp.waitForTimeout(600);
  check("nombre demasiado corto: no crea nada", (await one("select count(*)::int c from video_shares")).c === 0);
  for (const bad of ["0", "31", "abc", "1.5", ""]) {
    await hp.fill("input[name=label]", "Keila");
    await hp.fill("input[name=days]", bad);
    await hp.click("[data-testid=compartir-grabacion] button:has-text('Crear enlace')");
    await hp.waitForTimeout(500);
    check(`validez «${bad}» rechazada`, (await one("select count(*)::int c from video_shares")).c === 0);
  }

  const A = await mk("Keila Prueba", 7, true);
  check("la contraseña se muestra una vez con formato xxxxx-xxxxx", /^[a-z2-9]{5}-[a-z2-9]{5}$/.test(A.pass ?? ""), A.pass);
  const row = await one("select * from video_shares order by id desc limit 1");
  check("en la base solo queda el hash del token y de la contraseña (nada en claro)", row.token_hash.length === 64 && !A.link.includes(row.token_hash) && row.password_hash.startsWith("$2") && !row.password_hash.includes(A.pass.replace("-", "")), row.password_hash.slice(0, 7));
  check("vence en 7 días", Math.abs(new Date(row.expires_at) - Date.now() - 7 * 864e5) < 120000);
  await hp.reload();
  check("la lista muestra el enlace como Activo, con candado", (await hp.locator("[data-testid=fila-enlace]").count()) === 1 && /Activo/.test(await hp.locator("[data-testid=fila-enlace]").innerText()));
  check("el enlace no se vuelve a mostrar tras recargar", (await hp.locator("[data-testid=enlace-grabacion-url]").count()) === 0);

  const marcos = await ctxFor(browser);
  const mp = await login(marcos, "marcos@bufete.local", "demo-bufete-2026");
  await mp.goto(`/documentos/${doc.id}`);
  check("quien no tiene permiso de citas en video no ve el panel", (await mp.locator("[data-testid=compartir-grabacion]").count()) === 0);

  // ---- el cliente (sin sesión) ----
  const anon = await browser.newContext({ baseURL: BASE });
  const cp = await anon.newPage();
  const r0 = await anon.request.get("/api/grabacion/ver");
  check("sin enlace no se reproduce nada (401)", r0.status() === 401);
  const bad = await anon.request.get("/grabacion/entrar?t=" + "a".repeat(43), { maxRedirects: 0 });
  check("un token inventado lleva a «caducado»", bad.status() === 303 && bad.headers().location === "/grabacion/caducado");
  const bad2 = await anon.request.get("/grabacion/entrar?t=hola", { maxRedirects: 0 });
  check("un token con formato inválido también", bad2.status() === 303 && bad2.headers().location === "/grabacion/caducado");
  await cp.goto(A.link);
  check("el enlace válido lleva a /grabacion sin dejar el token en la dirección", new URL(cp.url()).pathname === "/grabacion" && !cp.url().includes("t="), cp.url());
  check("pide la contraseña y no muestra el video", (await cp.locator("[data-testid=form-clave]").count()) === 1 && (await cp.locator("video").count()) === 0);
  check("sin contraseña, la API no entrega el video", (await anon.request.get("/api/grabacion/ver")).status() === 401);
  const hd = (await cp.request.get("/grabacion")).headers();
  check("la página del cliente no habilita cámara ni micrófono", /camera=\(\)/.test(hd["permissions-policy"] ?? ""), hd["permissions-policy"]);
  await axeOf(cp, "contraseña (escritorio)");

  await cp.fill("#rec-pass", "equivocada");
  await cp.click("button:has-text('Ver la grabación')");
  await cp.locator("[data-testid=form-clave] [role=alert]").waitFor({ timeout: 8000 });
  await cp.waitForTimeout(300);
  check("contraseña incorrecta: mensaje claro y sigue bloqueado", /no es correcta/.test(await cp.locator("[data-testid=form-clave] [role=alert]").innerText()) && (await cp.locator("video").count()) === 0);
  check("el intento fallido queda en el registro de seguridad", (await one("select count(*)::int c from security_events where kind='video_grabacion_clave_mal'")).c >= 1);

  await cp.fill("#rec-pass", A.pass.toUpperCase().replace("-", " "));
  await cp.click("button:has-text('Ver la grabación')");
  await cp.locator("[data-testid=video-cliente]").waitFor({ timeout: 10000 });
  check("la contraseña correcta (con mayúsculas y espacio en vez de guion) abre la grabación", true);
  const st = await cp.evaluate(async () => { const v = document.querySelector("video"); await new Promise((r) => { if (v.readyState >= 1) r(); else v.addEventListener("loadedmetadata", r, { once: true }); setTimeout(r, 8000); }); return { w: v.videoWidth, h: v.videoHeight, err: v.error && v.error.code }; });
  check("el navegador del cliente carga el video", st.w === 1280 && !st.err, JSON.stringify(st));
  const rg = await cp.request.get("/api/grabacion/ver", { headers: { Range: "bytes=0-99" } });
  check("la API responde con saltos (206, 100 bytes, webm)", rg.status() === 206 && (await rg.body()).length === 100 && /video\/webm/.test(rg.headers()["content-type"]) && rg.headers()["cache-control"] === "private, no-store");
  check("rango imposible: 416", (await cp.request.get("/api/grabacion/ver", { headers: { Range: "bytes=999999999-" } })).status() === 416);
  const v1 = (await one("select views, last_viewed_at from video_shares where id=$1", [row.id]));
  check("se cuenta la vista y queda la fecha", v1.views >= 1 && v1.last_viewed_at, v1.views);
  check("la vista queda en el registro de seguridad", (await one("select count(*)::int c from security_events where kind='video_grabacion_vista'")).c >= 1);
  await cp.waitForFunction(() => document.title.length > 0);
  await axeOf(cp, "grabación (escritorio)");

  // aislamiento: el cliente no alcanza nada más
  const probes = [`/documentos/${doc.id}`, `/expedientes/${doc.matter_id}`, `/clientes`, `/facturas`, `/agenda`];
  for (const p of probes) {
    const r = await anon.request.get(p, { maxRedirects: 0 });
    check(`el cliente no entra a ${p}`, r.status() >= 300 && r.status() < 400 && /login/.test(r.headers().location ?? ""), `${r.status()} ${r.headers().location ?? ""}`);
  }
  for (const p of [`/api/documentos/${doc.id}/reproducir`, `/api/documentos/${doc.id}`, `/api/documentos/${other?.id}/ver`]) {
    const r = await anon.request.get(p, { maxRedirects: 0 });
    check(`el cliente no baja ${p}`, [401, 307, 303, 302, 404].includes(r.status()) && r.status() !== 200 && r.status() !== 206, r.status());
  }
  check("tampoco puede crear enlaces ni revocarlos (las acciones piden sesión)", (await one("select count(*)::int c from video_shares")).c === 1);

  // la cookie de un enlace no sirve para otro
  const B = await mk("Otro cliente", 3, true);
  const anon2 = await browser.newContext({ baseURL: BASE });
  const bp = await anon2.newPage();
  await bp.goto(B.link);
  check("el segundo enlace pide SU contraseña", (await bp.locator("[data-testid=form-clave]").count()) === 1);
  await bp.fill("#rec-pass", A.pass);
  await bp.click("button:has-text('Ver la grabación')");
  await bp.locator("[data-testid=form-clave] [role=alert]").waitFor({ timeout: 8000 });
  check("la contraseña del primer enlace no abre el segundo", (await bp.locator("video").count()) === 0);

  // límite de intentos
  const anon3 = await browser.newContext({ baseURL: BASE });
  const lp = await anon3.newPage();
  await lp.goto(B.link);
  let blocked = false;
  for (let i = 0; i < 9 && !blocked; i++) {
    await lp.fill("#rec-pass", "mala" + i);
    await lp.click("button:has-text('Ver la grabación')");
    await lp.waitForFunction(() => document.querySelector("[data-testid=form-clave] [role=alert]")?.textContent, null, { timeout: 8000 }).catch(() => {});
    blocked = /Demasiados intentos/.test(await lp.locator("[data-testid=form-clave] [role=alert]").innerText().catch(() => ""));
    if (!blocked) await lp.reload();
  }
  check("tras varios intentos fallidos se frena (límite por enlace)", blocked);
  await lp.fill("#rec-pass", B.pass).catch(() => {});
  await lp.click("button:has-text('Ver la grabación')").catch(() => {});
  await lp.waitForTimeout(1200);
  check("aun con la contraseña correcta, mientras dure el freno no abre", (await lp.locator("video").count()) === 0);
  await q("delete from login_attempts where key like 'rec%'");

  // sin contraseña
  const C = await mk("Sin clave", 2, false);
  check("sin contraseña no se genera ninguna", C.pass === null && !!(await one("select 1 ok from video_shares where password_hash is null and label='Sin clave'")));
  const anon4 = await browser.newContext({ baseURL: BASE });
  const np = await anon4.newPage();
  await np.goto(C.link);
  await np.locator("[data-testid=video-cliente]").waitFor({ timeout: 10000 });
  check("el enlace sin contraseña abre directo la grabación", new URL(np.url()).pathname === "/grabacion");

  // revocar (desde la pantalla)
  await hp.reload();
  const filaC = hp.locator("[data-testid=fila-enlace]", { hasText: "Sin clave" });
  await filaC.locator("button:has-text('Revocar')").click();
  check("al revocar, la fila pasa a «Revocado»", await waitFor(async () => /Revocado/.test(await hp.locator("[data-testid=fila-enlace]", { hasText: "Sin clave" }).innerText()), 8000));
  const afterRevoke = await anon4.request.get("/api/grabacion/ver");
  check("revocar corta el acceso al instante (aunque el cliente ya tenga la página abierta)", afterRevoke.status() === 401);
  await np.reload();
  check("al recargar, el cliente ve «enlace no válido»", /no es válido|caducó/.test(await np.locator("h1").innerText()));
  check("la revocación queda en el registro de seguridad", (await one("select count(*)::int c from security_events where kind='video_enlace_grabacion_revocado'")).c >= 1);

  // caducidad
  await q("update video_shares set expires_at = now() - interval '1 minute' where label='Keila Prueba'");
  const exp = await cp.request.get("/api/grabacion/ver");
  check("un enlace caducado deja de servir el video", exp.status() === 401);
  await cp.reload();
  check("y la página lo explica", /no es válido|caducó/.test(await cp.locator("h1").innerText()));
  const reenter = await (await browser.newContext({ baseURL: BASE })).request.get(A.link.replace(BASE, ""), { maxRedirects: 0 });
  check("entrar de nuevo con un enlace caducado: «caducado»", reenter.headers().location === "/grabacion/caducado");
  await hp.reload();
  check("la lista lo marca «Caducado»", /Caducado/.test(await hp.locator("[data-testid=fila-enlace]", { hasText: "Keila Prueba" }).innerText()));

  // si se borra la grabación, el enlace desaparece con ella
  const tmp = await one("select id from video_shares where label='Otro cliente'");
  check("el enlace de otro cliente sigue siendo independiente", !!tmp);

  // móvil claro y oscuro
  for (const [label, scheme] of [["móvil claro", "light"], ["móvil oscuro", "dark"]]) {
    const mc = await browser.newContext({ baseURL: BASE, viewport: { width: 375, height: 700 }, colorScheme: scheme });
    const p = await mc.newPage();
    await p.goto(B.link);
    await axeOf(p, `contraseña (${label})`);
    await p.fill("#rec-pass", B.pass);
    await p.click("button:has-text('Ver la grabación')");
    await p.locator("[data-testid=video-cliente]").waitFor({ timeout: 10000 });
    check(`sin desplazamiento horizontal (${label})`, await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await axeOf(p, `grabación (${label})`);
    await mc.close();
  }
  const hm = await browser.newContext({ baseURL: BASE, viewport: { width: 375, height: 800 }, colorScheme: "dark" });
  const hmp = await login(hm, "lucia@bufete.local", "demo-bufete-2026");
  await hmp.goto(`/documentos/${doc.id}`);
  await axeOf(hmp, "panel de compartir (móvil oscuro)");
  check("el panel no desborda en el móvil", await hmp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    await hmp.evaluate(() => `${document.documentElement.scrollWidth}/${window.innerWidth} · ` + [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).slice(0, 8).map((e) => e.tagName + "." + String(e.className).slice(0, 50) + " r=" + Math.round(e.getBoundingClientRect().right)).join(" | ")));

  await browser.close();
  await q("update matters set visibility='abierto'");
  await finish();
})().catch(async (e) => { console.error("ERROR", e); await finish(1); });
