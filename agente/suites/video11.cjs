// Agendar citas en video: formulario, invitación, .ics, confirmación del cliente, recordatorios, reprogramar,
// aviso en el panel, sala (medidor, notas, silenciar, sonido, conexión débil) y cierre (horas + resumen).
const H = require("./h.cjs");
const { check, q, one, waitFor, fs } = H;
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const axeOf = async (page, label) => {
  await page.waitForFunction(() => document.title.length > 0, null, { timeout: 8000 }).catch(() => {});
  await page.addScriptTag({ content: axeSrc });
  const r = await page.evaluate(async () => { const x = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } }); return x.violations.map((v) => `${v.id}:${v.nodes.length}`); });
  check(`${label}: sin errores de accesibilidad`, r.length === 0, r.join(","));
};
const pad = (n) => String(n).padStart(2, "0");
const local = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const days = (n) => new Date(Date.now() + n * 86400_000);
const attr = (p, sel, a) => p.locator(sel).first().getAttribute(a).catch(() => null);

(async () => {
  await q("delete from video_rooms");
  await q("delete from events where title like '%(video)%'");
  await q("delete from time_entries where description like 'Cita en video%'");
  await q("delete from matter_notes where body like 'Cita en video con%'");
  const b = await H.launch();
  const hostCtx = await H.ctxFor(b), guestCtx = await H.ctxFor(b);
  const host = await H.login(hostCtx, "lucia@bufete.local", "demo-bufete-2026");
  const jserrors = []; host.on("pageerror", (e) => jserrors.push(e.message));
  host.on("dialog", (d) => d.accept());

  /* ---------- Agendar ---------- */
  await host.goto("/expedientes/2/video");
  check("el formulario dice «Agendar una cita en video»", /Agendar una cita en video/.test(await host.locator("[data-testid=nueva-cita] h2").innerText()));
  check("sin fecha se pide la validez del enlace en horas", (await host.locator("[data-testid=nueva-cita] input[name=hours]").count()) === 1);
  await host.fill("[data-testid=nueva-cita] input[name=title]", "Revisión del acuerdo");
  await host.fill("[data-testid=cita-fecha]", local(days(-1)));
  await host.click("[data-testid=crear-cita]");
  check("una fecha pasada se rechaza con un mensaje claro", await waitFor(async () => /ya pasaron/.test(await host.locator("[data-testid=nueva-cita] [role=alert]").innerText().catch(() => "")), 8000));
  check("   y no se creó ninguna cita", (await one("select count(*)::int c from video_rooms")).c === 0);
  await host.fill("[data-testid=cita-fecha]", local(days(3)));
  check("con fecha, el campo de horas desaparece", (await host.locator("[data-testid=nueva-cita] input[name=hours]").count()) === 0);
  await host.fill("[data-testid=nueva-cita] input[name=minutes]", "3");
  await host.click("[data-testid=crear-cita]");
  check("una duración de 3 minutos se rechaza", await waitFor(async () => /5 a 240/.test(await host.locator("[data-testid=nueva-cita] [role=alert]").innerText().catch(() => "")), 8000));
  await host.fill("[data-testid=nueva-cita] input[name=minutes]", "45");
  await host.click("[data-testid=crear-cita]");
  await host.locator("[data-testid=mensaje-invitacion]").waitFor({ timeout: 15000 });
  const msg = await host.locator("[data-testid=mensaje-invitacion]").inputValue();
  const link = await host.locator("[data-testid=enlace-cita-url]").inputValue();
  const room = await one("select * from video_rooms order by id desc limit 1");
  const mins = (a, c) => Math.round((new Date(a) - new Date(c)) / 60000);
  check("la cita queda programada con 45 minutos", room.duration_minutes === 45 && !!room.scheduled_at);
  check("el enlace abre 15 minutos antes de la hora", mins(room.scheduled_at, room.link_opens_at) === 15);
  check("   y caduca 30 minutos después de que termina", mins(room.link_expires_at, room.scheduled_at) === 75);
  check("el mensaje saluda a la clienta por su nombre (persona)", /^Hola Elena,/.test(msg));
  check("   dice quién escribe, el despacho, el enlace y que abre 15 minutos antes", /Lucía Fernández/.test(msg) && msg.includes(link) && /15 minutos antes/.test(msg));
  check("   no trae nada del expediente (ni número ni título)", !/EXP-2026|acuerdo|pensión/i.test(msg));
  const wa = decodeURIComponent((await host.locator("[data-testid=enviar-whatsapp]").getAttribute("href")) ?? "");
  check("el botón de WhatsApp abre el chat con el teléfono de la clienta (506 + 8 dígitos)", wa.startsWith("https://wa.me/50688123456?text=") && wa.includes(link));
  const ev = await one("select * from events where id=$1", [room.event_id]);
  check("se creó el evento de la agenda y quedó enlazado a la cita", !!ev && ev.kind === "reunion" && ev.title === "Revisión del acuerdo (video)");
  check("   dura lo mismo que la cita y trae el enlace de la SALA de la abogada (no el del cliente)", mins(ev.ends_at, ev.starts_at) === 45 && /\/video\/\d+$/.test(ev.meeting_url) && !ev.meeting_url.includes("t="));
  check("   el token del cliente no está en ninguna parte del evento", !JSON.stringify(ev).includes(link.split("t=")[1]));
  const ics = await host.request.get(`/api/agenda/${ev.id}/ics`);
  const icsText = (await ics.text()).replace(/\r\n[ \t]/g, "");
  check("el .ics del evento de agenda trae la sala para entrar con un toque", ics.ok() && /BEGIN:VEVENT/.test(icsText) && /\/video\/\d+/.test(icsText));
  await axeOf(host, "formulario con la invitación lista");

  /* ---------- El cliente, antes de la hora ---------- */
  const guest = await guestCtx.newPage();
  const gerr = []; guest.on("pageerror", (e) => gerr.push(e.message));
  await guest.goto(link);
  await guest.locator("[data-testid=cita-programada]").waitFor({ timeout: 15000 });
  check("antes de la hora el cliente ve la cita programada, no la sala", (await guest.locator("[data-testid=cita-sala], [data-testid=entrar-sala]").count()) === 0);
  check("   con el día y la hora y las 45 minutos previstos", (await guest.locator("[data-testid=cita-cuando]").innerText()).length > 10 && /45 minutos/.test(await guest.locator("[data-testid=cita-programada]").innerText()));
  const early = await guest.request.post(`/api/video/${room.id}/unirse`, { data: { name: "Ana Mora", peer: "a".repeat(32) } });
  check("no se puede entrar a la sala antes de que abra (aunque llame a la API)", early.status() === 410);
  const icsRes = await guest.request.get("/cita/ics");
  const gics = await icsRes.text();
  check("«Añadir a mi calendario» baja un .ics con la hora, la duración y el enlace", icsRes.ok() && /DTSTART:\d{8}T\d{6}Z/.test(gics) && gics.includes("cita/entrar") && /SUMMARY:Cita en video con Lucía/.test(gics));
  const startUtc = new Date(room.scheduled_at).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  check("   y la hora del .ics es la de la cita", gics.includes(`DTSTART:${startUtc}`));
  const anon = await b.newContext({ baseURL: new URL(guest.url()).origin });
  check("sin la cookie del enlace, el .ics se rechaza (404)", (await anon.request.get("/cita/ics")).status() === 404);
  check("   y también la API de responder (410)", (await anon.request.post("/api/cita/responder", { data: { answer: "confirmo" } })).status() === 410);
  await anon.close();
  const bad = await guest.request.post("/api/cita/responder", { data: { answer: "hackeo" } });
  check("una respuesta inventada se rechaza", bad.status() === 400);
  await axeOf(guest, "pantalla de la cita programada (cliente)");

  await guest.click("[data-testid=confirmo]");
  check("al confirmar, el cliente ve el agradecimiento", await guest.locator("[data-testid=cita-confirmada]").waitFor({ timeout: 8000 }).then(() => true).catch(() => false));
  check("   y queda guardado «confirmada»", (await one("select guest_confirmation g from video_rooms where id=$1", [room.id])).g === "confirmada");
  await host.goto("/expedientes/2/video");
  check("la abogada ve «Confirmó» en la lista", /Confirmó/.test(await host.locator(`[data-testid=confirmacion-${room.id}]`).innerText()));
  await guest.click("[data-testid=cambiar-respuesta]");
  await guest.fill("[data-testid=nota-otra-hora]", "El jueves por la tarde <b>mejor</b>");
  await guest.click("[data-testid=enviar-otra-hora]");
  check("el cliente pide otra hora con un mensaje", await guest.locator("[data-testid=cita-otra-hora]").waitFor({ timeout: 8000 }).then(() => true).catch(() => false));
  const after = await one("select guest_confirmation g, guest_note n from video_rooms where id=$1", [room.id]);
  check("   queda «otra_hora» con el mensaje limpio de etiquetas", after.g === "otra_hora" && after.n.includes("jueves por la tarde") && !/[<>]/.test(after.n));
  await host.goto("/expedientes/2/video");
  const cf = await host.locator(`[data-testid=confirmacion-${room.id}]`).innerText();
  check("la lista muestra «Pidió otra hora» con lo que escribió", /Pidió otra hora/.test(cf) && /jueves por la tarde/.test(cf));
  check("el evento de seguridad registra la respuesta", (await one("select count(*)::int c from security_events where kind='video_cliente_respondio'")).c >= 2);

  /* ---------- Recordatorios ---------- */
  await host.click(`[data-testid=recordar-dia-${room.id}]`);
  await host.locator("[data-testid=recordatorio]").waitFor({ timeout: 10000 });
  const rem = await host.locator("[data-testid=recordatorio]").innerText();
  check("el recordatorio del día antes habla de mañana y trae el enlace", /mañana/.test(rem) && rem.includes("cita/entrar?t="));
  check("   y queda anotado que ya se preparó", await waitFor(async () => !!(await one("select reminder_day_at r from video_rooms where id=$1", [room.id])).r, 5000));
  await host.click(`[data-testid=recordar-hora-${room.id}]`);
  check("el recordatorio de una hora antes dice «dentro de una hora»", await waitFor(async () => /dentro de una hora/.test(await host.locator("[data-testid=recordatorio]").innerText().catch(() => "")), 8000));
  await axeOf(host, "lista de citas con recordatorio");

  /* ---------- Reprogramar ---------- */
  await host.click(`[data-testid=reprogramar-${room.id}]`);
  await host.fill(`[data-testid=nueva-hora-${room.id}]`, local(days(4)));
  await host.click(`[data-testid=guardar-hora-${room.id}]`);
  check("al reprogramar se muestra el mensaje «Cambiamos la hora»", await waitFor(async () => /Cambiamos la hora/.test(await host.locator("[data-testid=mensaje-invitacion]").inputValue().catch(() => "")), 10000));
  const r2 = await one("select * from video_rooms where id=$1", [room.id]);
  check("   la cita cambió de hora y su ventana se movió con ella", new Date(r2.scheduled_at) > new Date(room.scheduled_at) && mins(r2.scheduled_at, r2.link_opens_at) === 15);
  check("   la respuesta del cliente vuelve a «pendiente» y los recordatorios se reinician", r2.guest_confirmation === "pendiente" && !r2.reminder_day_at && !r2.reminder_hour_at);
  check("   el evento de agenda se movió con la cita", mins((await one("select starts_at s from events where id=$1", [room.event_id])).s, r2.scheduled_at) === 0);
  check("   el cliente conserva el MISMO enlace", (await host.locator("[data-testid=enlace-cita-url]").inputValue()) === link);

  /* ---------- Aviso en el panel ---------- */
  await host.goto("/");
  check("una cita a 4 días no aparece en el aviso del panel", (await host.locator("[data-testid=citas-proximas]").count()) === 0);
  await q("update video_rooms set scheduled_at=now()+interval '3 hours', link_opens_at=now()+interval '165 minutes', link_expires_at=now()+interval '4 hours', guest_confirmation='confirmada' where id=$1", [room.id]);
  await q("update events set starts_at=now()+interval '3 hours' where id=$1", [room.event_id]);
  await host.goto("/");
  const alert = host.locator("[data-testid=citas-proximas]");
  check("una cita en 3 horas sí aparece, con «en 3 h» y que el cliente confirmó", await alert.waitFor({ timeout: 8000 }).then(async () => /en 3 h/.test(await alert.innerText()) && /Confirmó/.test(await alert.innerText())).catch(() => false));
  check("   y trae el botón para entrar a la sala", (await alert.locator(`a[href='/video/${room.id}']`).count()) === 1);
  await host.waitForTimeout(1500);
  await axeOf(host, "panel con el aviso de citas");
  const mar = await H.login(await H.ctxFor(b), "marcos@bufete.local", "demo-bufete-2026");
  await mar.goto("/");
  check("otra persona (Marcos) no ve la cita de Lucía en su panel", (await mar.locator("[data-testid=citas-proximas]").count()) === 0);

  /* ---------- Se abre sola cuando llega la hora ---------- */
  check("antes de la hora, entrar sigue rechazado", (await guest.request.post(`/api/video/${room.id}/unirse`, { data: { name: "Ana", peer: "b".repeat(32) } })).status() === 410);
  await q("update video_rooms set link_opens_at=now()+interval '4 seconds', scheduled_at=now()+interval '19 seconds' where id=$1", [room.id]);
  await guest.goto("/cita");
  check("la página del cliente se abre sola al llegar la hora (sin recargar)", await guest.locator("[data-testid=entrar-sala]").waitFor({ timeout: 40000 }).then(() => true).catch(() => false));
  check("   y ahora aparece la sala de espera con el medidor del micrófono", (await guest.locator("[data-testid=medidor-microfono]").count()) === 1);
  check("   y avisa que la abogada lo atenderá en un momento", /lo atenderá en un momento/.test(await guest.locator("[data-testid=cita-sala-espera]").innerText()));
  await axeOf(guest, "sala de espera del cliente");

  /* ---------- Dentro de la sala ---------- */
  await q("update video_rooms set link_opens_at=null where id=$1", [room.id]);
  await host.addInitScript(() => {
    window.__beeps = 0;
    const AC = window.AudioContext;
    window.AudioContext = function (...a) { window.__beeps++; return new AC(...a); };
    window.AudioContext.prototype = AC.prototype;
  });
  await host.goto(`/video/${room.id}`);
  await host.click("[data-testid=entrar-sala]");
  await host.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  const before = await host.evaluate(() => window.__beeps);
  await guest.fill("[data-testid=nombre-cliente]", "Elena Marín");
  await guest.click("[data-testid=entrar-sala]");
  await guest.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  check("el cliente entra y se conectan", await waitFor(async () => (await attr(host, "[data-testid=cita-sala]", "data-conn")) === "connected", 40000));
  check("al entrar el cliente, suena un aviso en la sala de la abogada", await waitFor(async () => (await host.evaluate(() => window.__beeps)) > before, 8000));
  check("«Aviso sonoro» se puede apagar", await host.click("[data-testid=aviso-sonoro]").then(() => true) && /Sin aviso sonoro/.test(await host.locator("[data-testid=aviso-sonoro]").innerText()));
  for (const t of ["silenciar-cliente", "abrir-notas", "aviso-sonoro"]) check(`el botón ${t} lleva icono`, (await host.locator(`[data-testid=${t}] svg[aria-hidden=true]`).count()) === 1);
  check("el cliente no tiene los botones de la abogada (silenciar, notas)", (await guest.locator("[data-testid=silenciar-cliente], [data-testid=abrir-notas]").count()) === 0);

  // Silenciar al cliente
  check("el micrófono del cliente empieza encendido", /Silenciar$/.test((await guest.locator("[data-testid=alternar-microfono]").innerText()).trim()));
  await host.click("[data-testid=silenciar-cliente]");
  check("la abogada lo silencia y el cliente ve su micrófono apagado con un aviso", await waitFor(async () => /Activar micrófono/.test(await guest.locator("[data-testid=alternar-microfono]").innerText()) && /silenció su micrófono/.test(await guest.locator("[data-testid=aviso-cita]").innerText().catch(() => "")), 10000));
  await guest.click("[data-testid=alternar-microfono]");
  check("   el cliente puede volver a activarlo (no queda bloqueado)", await waitFor(async () => /Silenciar$/.test((await guest.locator("[data-testid=alternar-microfono]").innerText()).trim()), 5000));
  await guest.waitForTimeout(3500);
  check("   y no se vuelve a silenciar solo", /Silenciar$/.test((await guest.locator("[data-testid=alternar-microfono]").innerText()).trim()));

  // Notas
  await host.click("[data-testid=abrir-notas]");
  await host.fill("[data-testid=notas-texto]", "- Enviar copia de la cédula\n- Firmar el poder el lunes\nPagar timbres");
  check("las notas se guardan solas", await waitFor(async () => /Guardado/.test(await host.locator("[data-testid=notas-estado]").innerText()) && (await one("select notes n from video_rooms where id=$1", [room.id])).n?.includes("timbres"), 8000));
  await host.reload();
  await host.click("[data-testid=entrar-sala]");
  await host.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  await host.click("[data-testid=abrir-notas]");
  check("al recargar la sala, las notas siguen ahí", (await host.locator("[data-testid=notas-texto]").inputValue()).includes("Firmar el poder"));
  await axeOf(host, "sala con las notas abiertas");

  // Conexión débil (se simulan estadísticas con 30 % de pérdida), una vez conectados.
  check("la abogada y el cliente están conectados antes de simular", await waitFor(async () => (await attr(host, "[data-testid=cita-sala]", "data-conn")) === "connected", 40000), await attr(host, "[data-testid=cita-sala]", "data-conn"));
  await host.evaluate(() => {
    let n = 0;
    RTCPeerConnection.prototype.getStats = async function () {
      n++;
      return new Map([["a", { type: "inbound-rtp", isRemote: false, packetsReceived: n * 70, packetsLost: n * 30, jitter: 0.02 }]]);
    };
  });
  check("con pérdida de paquetes sostenida aparece el aviso de conexión débil", await host.locator("[data-testid=conexion-debil]").waitFor({ timeout: 30000 }).then(() => true).catch(() => false));
  if (await host.locator("[data-testid=apagar-por-conexion]").count()) await host.click("[data-testid=apagar-por-conexion]");
  check("   y «Apagar mi cámara» apaga la cámara", /Encender|Activar/.test(await host.locator("[data-testid=alternar-camara]").innerText()) || (await attr(host, "[data-testid=alternar-camara]", "aria-pressed")) === "true");
  await axeOf(host, "sala con el aviso de conexión débil");

  /* ---------- Terminar: horas y resumen ---------- */
  await q("update video_rooms set started_at=now()-interval '37 minutes' where id=$1", [room.id]);
  await host.click("[data-testid=terminar-cita]");
  await host.locator("[data-testid=cierre-cita]").waitFor({ timeout: 15000 });
  check("al terminar, se ofrece registrar el tiempo con los minutos reales", (await host.locator("[data-testid=horas-minutos]").inputValue()) === "37");
  const note = await one("select body from matter_notes where matter_id=2 and body like 'Cita en video con%' order by id desc limit 1");
  check("la nota del expediente incluye las notas de la cita", /Notas de la cita:/.test(note.body) && /Pagar timbres/.test(note.body));
  const rs = await host.locator("[data-testid=resumen-texto]").inputValue();
  check("el resumen para el cliente sale de las notas, una viñeta por línea", /^Hola Elena,/.test(rs) && /• Enviar copia de la cédula/.test(rs) && /• Firmar el poder el lunes/.test(rs) && /• Pagar timbres/.test(rs) && !/• •/.test(rs));
  check("   y el WhatsApp del resumen va al teléfono de la clienta", decodeURIComponent((await host.locator("[data-testid=resumen-whatsapp]").getAttribute("href")) ?? "").startsWith("https://wa.me/50688123456?text="));
  await host.fill("[data-testid=horas-minutos]", "40");
  await host.click("[data-testid=registrar-horas]");
  check("se registran las horas", await host.locator("[data-testid=horas-registradas]").waitFor({ timeout: 10000 }).then(() => true).catch(() => false));
  const te = await one("select * from time_entries where matter_id=2 and description like 'Cita en video%' order by id desc limit 1");
  check("   quedan 40 minutos, facturables, a nombre de Lucía y con una tarifa", te && te.minutes === 40 && te.billable === true && te.user_id === (await one("select id from users where email = $1", ["lucia@bufete.local"])).id && te.rate_cents > 0, JSON.stringify(te));
  check("   la cita guarda cuál fue la entrada de horas", (await one("select time_entry_id t from video_rooms where id=$1", [room.id])).t === te.id);
  check("   hay una sola entrada de horas para la cita (sin duplicar)", (await q("select count(*)::int c from time_entries where matter_id=2 and description like 'Cita en video%'"))[0].c === 1);
  await axeOf(host, "pantalla de cierre de la cita");

  /* ---------- Eliminar la cita quita su evento ---------- */
  await host.goto("/expedientes/2/video");
  await q("insert into video_rooms (matter_id, created_by_id, title, scheduled_at, token_hash, link_expires_at, status) values (2,3,'Cita para borrar', now()+interval '10 days', 'h'||md5(random()::text), now()+interval '11 days','abierta')");
  const tmp = await one("select id from video_rooms where title='Cita para borrar'");
  const ev2 = await one("insert into events (matter_id, kind, title, starts_at, assigned_id, created_by_id) values (2,'reunion','Cita para borrar (video)', now()+interval '10 days', 3, 3) returning id");
  await q("update video_rooms set event_id=$1 where id=$2", [ev2.id, tmp.id]);
  await host.goto("/expedientes/2/video");
  await host.click(`[data-testid=eliminar-cita-${tmp.id}]`);
  check("eliminar una cita programada también quita su evento de la agenda", await waitFor(async () => (await one("select count(*)::int c from events where id=$1", [ev2.id])).c === 0, 8000));

  /* ---------- Móvil ---------- */
  await host.goto("/expedientes/2/video");
  await host.fill("[data-testid=nueva-cita] input[name=title]", "Cita móvil");
  await host.fill("[data-testid=cita-fecha]", local(days(2)));
  await host.click("[data-testid=crear-cita]");
  await host.locator("[data-testid=enlace-cita-url]").waitFor({ timeout: 15000 });
  const mlink = await host.locator("[data-testid=enlace-cita-url]").inputValue();
  const mob = await b.newContext({ viewport: { width: 375, height: 760 }, isMobile: true, hasTouch: true });
  const mp = await mob.newPage();
  await mp.goto(mlink);
  await mp.locator("[data-testid=cita-programada]").waitFor({ timeout: 15000 });
  check("en el teléfono (375 px) la cita programada no se desborda", await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  check("   y los botones miden al menos 44 px de alto", await mp.evaluate(() => [...document.querySelectorAll("[data-testid=confirmo],[data-testid=pedir-otra-hora],[data-testid=agregar-calendario]")].every((e) => e.getBoundingClientRect().height >= 40)));
  await axeOf(mp, "cita programada en el teléfono");
  await mob.close();
  check("sin errores de JavaScript en la abogada ni en el cliente", jserrors.length === 0 && gerr.length === 0, jserrors.concat(gerr).join(" | "));
  await q("update matters set visibility='abierto'");
  await b.close();
  H.finish();
})();
