// Eliminar citas en video que no funcionaron.
const H = require("./h.cjs");
const { check, q, one } = H;
const fs = H.fs;
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
(async () => {
  await q("delete from video_rooms");
  await q("delete from events where title like 'Prueba eliminar%'");
  const lucia = await one("select id from users where email='lucia@bufete.local'");
  const doc = await one("select id from documents order by id limit 1");
  const mk = async (title, status, extra = "") => (await one(`insert into video_rooms (matter_id, created_by_id, title, token_hash, link_expires_at, status ${extra.split("|")[0]}) values (1, ${lucia.id}, '${title}', md5(random()::text)||md5(random()::text), now() + interval '1 day', '${status}' ${extra.split("|")[1] ?? ""}) returning id`)).id;
  const a = await mk("Prueba eliminar A", "finalizada");
  const b = await mk("Prueba eliminar B", "cancelada");
  const c = await mk("Prueba eliminar C (con grabación)", "finalizada", ", guest_name, started_at|, 'Ana', now()");
  await q(`insert into video_recordings (room_id, matter_id, status, ext, document_id) values (${c}, 1, 'completa', 'mp4', ${doc.id})`);
  const d = await mk("Prueba eliminar D (en uso)", "abierta", ", host_seen_at|, now()");
  const e = await mk("Prueba eliminar E (abierta abandonada)", "abierta");
  const f = await mk("Prueba eliminar F (cliente entró)", "finalizada", ", guest_name, started_at|, 'Luis', now()");
  const when = "2026-12-24 10:00:00-06";
  const g = (await one(`insert into video_rooms (matter_id, created_by_id, title, scheduled_at, token_hash, link_expires_at, status) values (1, ${lucia.id}, 'Prueba eliminar G', '${when}', md5(random()::text)||md5(random()::text), now(), 'cancelada') returning id`)).id;
  await q(`insert into events (matter_id, kind, title, starts_at, assigned_id, created_by_id) values (1, 'reunion', 'Prueba eliminar G (video)', '${when}', ${lucia.id}, ${lucia.id})`);

  const b0 = await H.launch();
  const ctx = await H.ctxFor(b0), mctx = await H.ctxFor(b0);
  const host = await H.login(ctx, "lucia@bufete.local", "demo-bufete-2026");
  const marcos = await H.login(mctx, "marcos@bufete.local", "demo-bufete-2026");
  host.on("dialog", (dl) => dl.accept());
  const errs = []; host.on("pageerror", (x) => errs.push(x.message));
  await host.goto("/expedientes/1/video");
  const has = (id) => host.locator(`[data-testid=eliminar-cita-${id}]`).count();
  check("terminada sin grabación: tiene «Eliminar»", (await has(a)) === 1);
  check("cancelada: tiene «Eliminar»", (await has(b)) === 1);
  check("con grabación guardada: NO se puede eliminar", (await has(c)) === 0);
  check("abierta y en uso ahora: NO se puede eliminar", (await has(d)) === 0);
  check("abierta y abandonada: sí", (await has(e)) === 1);
  check("terminada con cliente pero sin grabación: sí", (await has(f)) === 1);
  const unusedBtn = host.locator("[data-testid=quitar-no-hechas]");
  check("«Quitar las N que no se hicieron» cuenta A, B y G (no E, que sigue abierta, ni F, que sí tuvo cliente)", /Quitar las 3 que no se hicieron/.test(await unusedBtn.innerText()), await unusedBtn.innerText());
  await host.addScriptTag({ content: axeSrc });
  const ax = await host.evaluate(async () => (await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } })).violations.map((v) => v.id + ":" + v.nodes.length));
  check("la lista: sin errores de accesibilidad", ax.length === 0, ax.join(","));

  // eliminar una a mano
  await host.click(`[data-testid=eliminar-cita-${a}]`);
  await H.waitFor(async () => (await one(`select count(*)::int c from video_rooms where id=${a}`)).c === 0, 10000);
  await host.waitForTimeout(800);
  check("«Eliminar» quita la cita A", (await one(`select count(*)::int c from video_rooms where id=${a}`)).c === 0 && (await has(a)) === 0);
  check("   y queda anotado en el registro de seguridad", (await one("select count(*)::int c from security_events where kind='video_cita_eliminada'")).c >= 1);

  // el asistente (sin permiso) no puede eliminar aunque llame a la acción: la página ni siquiera abre
  await marcos.goto("/expedientes/1/video");
  check("el asistente sin permiso no ve la lista de citas", new URL(marcos.url()).pathname === "/");

  // limpiar las que no se hicieron
  await host.click("[data-testid=quitar-no-hechas]");
  await H.waitFor(async () => (await one("select count(*)::int c from video_rooms")).c <= 4, 10000);
  const left = (await q("select id from video_rooms order by id")).map((r) => r.id);
  check("«Quitar las que no se hicieron» deja C (grabación), D (en uso), E (abierta) y F (tuvo cliente)", JSON.stringify(left) === JSON.stringify([c, d, e, f]), left.join(","));
  check("la cita programada que no se hizo también se quita de la agenda", (await one("select count(*)::int c from events where title='Prueba eliminar G (video)'")).c === 0);
  check("la grabación de C sigue intacta", (await one(`select count(*)::int c from video_recordings where room_id=${c} and document_id is not null`)).c === 1);
  await host.reload();
  check("ya no aparece el botón de limpiar", (await unusedBtn.count()) === 0);
  // teléfono
  const m = await (await H.ctxFor(b0, { viewport: { width: 375, height: 740 }, isMobile: true, hasTouch: true })).newPage();
  await m.goto("/login"); await m.fill("input[name=email]", "lucia@bufete.local"); await m.fill("input[name=password]", "demo-bufete-2026"); await Promise.all([m.waitForURL((u) => !u.pathname.startsWith("/login")), m.click("button[type=submit]")]);
  await m.goto("/expedientes/1/video");
  check("teléfono: sin desplazamiento horizontal de la página", await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  check("sin errores de JavaScript", errs.length === 0, errs.join("|"));
  await q("delete from video_rooms"); await q("delete from events where title like 'Prueba eliminar%'");
  await b0.close(); await H.finish();
})().catch(async (e) => { console.error(e); H.check("terminó sin excepciones", false, e.message); await H.finish(1); });
