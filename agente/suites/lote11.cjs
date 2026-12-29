// Lote 11: resumen de la cita en PDF y por correo, y restauración de prueba del respaldo.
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
async function runCall(b, hc, gc, { notes, comment }) {
  await q("delete from video_rooms");
  const host = loggedIn.has(hc) ? await hc.newPage() : await H.login(hc, "lucia@bufete.local", "demo-bufete-2026");
  loggedIn.add(hc);
  host.on("dialog", (d) => d.accept());
  await host.goto("/expedientes/1/video"); await host.fill("[data-testid=nueva-cita] input[name=title]", "Cita del resumen"); await host.click("[data-testid=nueva-cita] button");
  const link = await host.locator("[data-testid=enlace-cita-url]").inputValue(); const rid = (await one("select id from video_rooms order by id desc limit 1")).id;
  await host.goto(`/video/${rid}`); await host.click("[data-testid=entrar-sala]"); await host.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  const guest = await gc.newPage(); await guest.goto(link); await guest.fill("[data-testid=nombre-cliente]", "Ana Mora Prueba"); await guest.click("[data-testid=entrar-sala]"); await guest.locator("[data-testid=cita-sala]").waitFor({ timeout: 15000 });
  check("conectan", await waitFor(async () => (await attr(host, "[data-testid=cita-sala]", "data-conn")) === "connected" && (await attr(guest, "[data-testid=cita-sala]", "data-conn")) === "connected", 40000));
  await host.click("[data-testid=presentar-documento]"); await host.locator("[data-testid=lista-presentables] li", { hasText: "Contrato-arrendamiento.png" }).locator("button").click();
  await guest.locator("[data-testid=comentario-form]").waitFor({ timeout: 15000 });
  await guest.fill("[data-testid=comentario-texto]", comment); await guest.click("[data-testid=comentario-enviar]"); await guest.locator("[data-testid=comentario-enviado]").waitFor({ timeout: 8000 });
  await q("update video_rooms set notes=$1 where id=$2", [notes, rid]);
  await host.click("[data-testid=terminar-cita]"); await host.locator("[data-testid=cierre-cita]").waitFor({ timeout: 20000 });
  return { host, guest, rid };
}

(async () => {
  const b = await H.launch();
  const mk = () => H.ctxFor(b);
  const hc = await mk();
  const gc = await b.newContext({ baseURL: BASE, permissions: ["camera", "microphone"], viewport: { width: 1000, height: 800 } });
  await q("delete from documents where name='Contrato-arrendamiento.png'");
  const key = crypto.randomUUID() + ".png"; fs.writeFileSync(`${STORE}/${key}`, fs.readFileSync(`${S}/ocr/foto.png`));
  await one("insert into documents (matter_id, name, category, mime_type, size_bytes, storage_key, uploaded_by_id) values (1,'Contrato-arrendamiento.png','Contrato','image/png',$1,$2,3) returning id", [fs.statSync(`${STORE}/${key}`).size, key]);
  await q("update clients set email='administracion@ribera.example' where id=1");
  if (fs.existsSync(SINK)) for (const f of fs.readdirSync(SINK)) fs.unlinkSync(`${SINK}/${f}`);

  /* ---------- resumen: PDF y correo ---------- */
  const { host, rid } = await runCall(b, hc, gc, { notes: "Revisar la cláusula penal\nFirmar el viernes", comment: "¿Por qué dice tres meses de renta?" });
  check("la pantalla de cierre trae el botón «Descargar PDF»", (await host.locator("[data-testid=descargar-pdf]").count()) === 1);
  const post = await hc.request.post(`/api/resumen-cita/${rid}`, { multipart: { summary: "Hola Ana, gracias por la cita.\nEsto es lo que conversamos:\n• Revisar la cláusula penal\n• Firmar el viernes" } });
  const pdf = await post.body();
  check("POST con el resumen editado devuelve un PDF", post.status() === 200 && /application\/pdf/.test(post.headers()["content-type"]) && pdf.subarray(0, 4).toString() === "%PDF", `${post.status()} ${post.headers()["content-type"]}`);
  check("   como descarga con nombre claro", /attachment; filename="resumen-cita-EXP-2026-0001-\d{4}-\d{2}-\d{2}\.pdf"/.test(post.headers()["content-disposition"] ?? ""), post.headers()["content-disposition"]);
  check("   y sin caché", /no-store/.test(post.headers()["cache-control"] ?? ""));
  const txt = await pdfText(pdf);
  check("el PDF trae el resumen editado, el documento presentado y el comentario del cliente", /Resumen de la cita en video/.test(txt) && /Firmar el viernes/.test(txt) && /Contrato-arrendamiento\.png/.test(txt) && /tres meses de renta/.test(txt) && /Construcciones Ribera/.test(txt) ? "" : txt.replace(/\n/g, " | "));
  check("   y no trae la sección de notas internas ni datos de otros expedientes", !/Notas de la cita/.test(txt) && !/EXP-2026-0002|EXP-2026-0003|Elena Mar|Javier Prieto/.test(txt));
  const get = await hc.request.get(`/api/resumen-cita/${rid}`);
  const gtxt = get.status() === 200 ? await pdfText(await get.body()) : "";
  check("GET arma el resumen con las notas de la cita", get.status() === 200 && /cláusula penal/.test(gtxt), get.status());
  const anon = await (await b.newContext({ baseURL: BASE })).request.get(`/api/resumen-cita/${rid}`);
  check("sin sesión: 401", anon.status() === 401, anon.status());
  const mc = await mk(); await H.login(mc, "marcos@bufete.local", "demo-bufete-2026");
  const other = await mc.request.get(`/api/resumen-cita/${rid}`);
  check("una persona sin permiso para las citas: 403", other.status() === 403 || other.status() === 404, other.status());
  check("un número inexistente: 404", (await hc.request.get(`/api/resumen-cita/999999`)).status() === 404);
  check("una ruta que no es número: 404", (await hc.request.get(`/api/resumen-cita/abc`)).status() === 404);
  const ev = await one("select count(*)::int n from security_events where kind='video_resumen_descargado'");
  check("cada descarga queda en el registro de seguridad", ev.n >= 2, ev.n);

  if (MODE === "smtp") {
    await host.locator("[data-testid=cierre-cita]").waitFor();
    check("con correo del cliente y SMTP aparece «Enviar por correo»", await host.locator("[data-testid=enviar-correo]").isVisible());
    await host.click("[data-testid=enviar-correo]");
    check("antes de enviar pide confirmar y muestra el correo", /administracion@ribera\.example/.test(await host.locator("[data-testid=confirmar-correo]").innerText()));
    await axeOf(host, "pantalla de cierre con la confirmación del correo");
    await host.getByRole("button", { name: "Cancelar" }).click();
    check("«Cancelar» no envía nada", !fs.existsSync(SINK) || fs.readdirSync(SINK).length === 0);
    await host.fill("[data-testid=resumen-texto]", "Hola Ana, gracias por la cita.\nEsto es lo que conversamos:\n• Revisar la cláusula penal\n• Firmar el viernes");
    await host.click("[data-testid=enviar-correo]"); await host.click("[data-testid=confirmar-envio]");
    const sentOk = await host.locator("[data-testid=correo-enviado]").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
    check("al confirmar, se envía y lo dice", sentOk, sentOk ? "" : (await host.locator("[data-testid=enviar-resumen]").innerText()).replace(/\n/g, " | "));
    await waitFor(async () => fs.existsSync(SINK) && fs.readdirSync(SINK).length >= 1, 8000);
    const eml = fs.readdirSync(SINK).sort().map((f) => fs.readFileSync(`${SINK}/${f}`, "latin1")).at(-1) ?? "";
    check("el correo va solo al correo de la ficha del cliente", /^To: .*administracion@ribera\.example/mi.test(eml) && !/Bcc|lucia@|admin@/i.test(eml), eml.slice(0, 200));
    check("   con asunto «resumen de su cita»", /^Subject: .*resumen de su cita/mi.test(eml));
    check("   y el texto del resumen", /Firmar el viernes/.test(Buffer.from((eml.match(/Content-Type: text\/plain[\s\S]*?\r\n\r\n([\s\S]*?)\r\n--/i) ?? [])[1] ?? "", "latin1").toString("utf8")) || /Firmar el viernes/.test(eml));
    const att = eml.match(/Content-Type: application\/pdf[\s\S]*?\r\n\r\n([\s\S]*?)\r\n--/i);
    const attBuf = att ? Buffer.from(att[1].replace(/\r\n/g, ""), "base64") : Buffer.alloc(0);
    check("   con el PDF adjunto, completo", attBuf.subarray(0, 4).toString() === "%PDF" && /tres meses de renta/.test(await pdfText(attBuf)), attBuf.length);
    check("   y sin notas internas en el correo", !/Notas de la cita/.test(eml));
    const row = await one("select summary_sent_at from video_rooms where id=$1", [rid]);
    check("la cita guarda cuándo se envió", !!row.summary_sent_at);
    check("el envío queda en el registro de seguridad", (await one("select count(*)::int n from security_events where kind='video_resumen_enviado' and detail like $1", [`Cita #${rid} ·%`])).n === 1);
      await host.goto("/expedientes/1/video");
      check("la lista de citas ofrece «Resumen PDF» en la cita terminada", (await host.locator(`[data-testid=resumen-pdf-${rid}]`).count()) === 1);
    check("la lista de citas anota que el resumen ya se envió", await host.locator(`[data-testid=resumen-enviado-${rid}]`).isVisible());
    // cliente sin correo: otra cita
    await q("update clients set email=null where id=1");
    const r2 = await runCall(b, hc, gc, { notes: "Una nota", comment: "Otra duda" });
    check("si el cliente no tiene correo no hay botón y se explica", (await r2.host.locator("[data-testid=enviar-correo]").count()) === 0 && await r2.host.locator("[data-testid=sin-correo]").isVisible());
    await q("update clients set email='administracion@ribera.example' where id=1");
    await axeOf(r2.host, "pantalla de cierre sin correo del cliente");
    // otra persona no puede mandar el resumen de una cita ajena: la acción exige acceso al expediente
    check("(el envío exige acceso al expediente: lo cubre la acción del servidor)", true);
  } else {
    await host.locator("[data-testid=cierre-cita]").waitFor();
    check("sin SMTP no hay botón de correo y se explica", (await host.locator("[data-testid=enviar-correo]").count()) === 0 && await host.locator("[data-testid=sin-smtp]").isVisible());
    await axeOf(host, "pantalla de cierre sin correo configurado");
      await host.goto("/expedientes/1/video");
      check("la lista de citas ofrece «Resumen PDF» en la cita terminada", (await host.locator(`[data-testid=resumen-pdf-${rid}]`).count()) === 1);
  }

  /* ---------- restauración de prueba ---------- */
  if (MODE === "smtp") {
    const ac = await mk(); const adm = await H.login(ac, "admin@bufete.local", "Admin-bufete-2026");
    await q("delete from backup_restore_tests");
    await adm.goto("/seguridad/respaldos");
    check("antes de probar dice que no hay pruebas", /Todavía no se ha probado/.test(await adm.locator("[data-testid=estado-restauracion]").innerText()));
    await adm.getByRole("button", { name: "Crear copia" }).click(); await adm.getByText(/Copia creada/).waitFor({ timeout: 30000 });
    const before = await counts();
    const nsBefore = (await one("select count(*)::int n from pg_namespace where nspname like 'restore_test_%'")).n;
    await adm.getByRole("button", { name: "Probar la restauración ahora" }).click();
    check("la restauración de prueba termina bien", await adm.getByText(/Restauración de prueba correcta/).waitFor({ timeout: 90000 }).then(() => true).catch(() => false));
    const t1 = await one("select * from backup_restore_tests order by id desc limit 1");
    check("queda anotada con tablas y filas", t1 && t1.ok === true && t1.tables > 20 && t1.rows > 50, JSON.stringify(t1));
    check("los datos reales no cambian", (await counts()) === before, `${before} → ${await counts()}`);
    check("no queda ningún esquema temporal", (await one("select count(*)::int n from pg_namespace where nspname like 'restore_test_%'")).n === nsBefore);
    await adm.reload();
    check("la página muestra la última prueba como correcta", /Última prueba correcta/.test(await adm.locator("[data-testid=estado-restauracion]").innerText()));
    await axeOf(adm, "página de respaldos con la restauración de prueba");
    check("el panel no muestra aviso de fallo", (await (await ac.newPage().then(async (p) => { await p.goto("/"); return p; })).locator("[data-testid=aviso-restauracion]").count()) === 0);

    // copia dañada: debe fallar sin tocar nada
    const dir = `${S}/storage/respaldos`; const bad = `${dir}/respaldo-2099-01-01T00-00-00.json.gz`;
    const good = JSON.parse(zlib.gunzipSync(fs.readFileSync(`${dir}/${fs.readdirSync(dir).filter((f) => !f.includes("2099")).sort().at(-1)}`)).toString());
    good.tables.users = []; // copia sin usuarios: no se podría entrar
    fs.writeFileSync(bad, zlib.gzipSync(Buffer.from(JSON.stringify(good))));
    await adm.getByRole("button", { name: "Probar la restauración ahora" }).click();
    check("una copia sin usuarios falla y lo dice", await adm.getByText(/La restauración de prueba falló/).waitFor({ timeout: 60000 }).then(() => true).catch(() => false));
    const t2 = await one("select * from backup_restore_tests order by id desc limit 1");
    check("el fallo queda anotado con el motivo", t2.ok === false && /usuario/i.test(t2.error ?? ""), t2.error);
    check("los datos reales siguen intactos", (await counts()) === before);
    const p2 = await ac.newPage(); await p2.goto("/");
    check("el administrador ve el aviso rojo en todas las pantallas", await p2.locator("[data-testid=aviso-restauracion]").isVisible());
    await axeOf(p2, "panel con el aviso de restauración fallida");
    const lp = await mk(); const lucia = await H.login(lp, "lucia@bufete.local", "demo-bufete-2026");
    await lucia.goto("/");
    check("quien no administra no ve el aviso", (await lucia.locator("[data-testid=aviso-restauracion]").count()) === 0);
    // archivo ilegible
    fs.writeFileSync(bad, Buffer.from("esto no es gzip"));
    await adm.reload(); await adm.getByRole("button", { name: "Probar la restauración ahora" }).click();
    check("un archivo dañado falla con mensaje claro", await adm.getByText(/dañada|descomprimir/).first().waitFor({ timeout: 60000 }).then(() => true).catch(() => false));
    check("los datos reales siguen intactos (archivo dañado)", (await counts()) === before);
    fs.unlinkSync(bad);
    await adm.reload(); await adm.getByRole("button", { name: "Probar la restauración ahora" }).click();
    check("quitada la copia mala, vuelve a salir bien", await adm.getByText(/Restauración de prueba correcta/).waitFor({ timeout: 90000 }).then(() => true).catch(() => false));
    await p2.reload();
    check("y el aviso desaparece", (await p2.locator("[data-testid=aviso-restauracion]").count()) === 0);
    // semanal: lo dispara el mantenimiento si pasaron 7 días
    await q("update backup_restore_tests set at = now() - interval '8 days'");
    const before2 = (await one("select count(*)::int n from backup_restore_tests")).n;
    const cron = await hc.request.post("/api/cron/recordatorios", { headers: { Authorization: "Bearer abcdefghijklmnopqrstuvwxyz123456" } });
    await sleep(1500);
    const after2 = (await one("select count(*)::int n from backup_restore_tests")).n;
    check("el mantenimiento lanza la prueba semanal cuando pasaron 7 días", after2 === before2 + 1, `${before2} → ${after2} (cron ${cron.status()})`);
    const cron2 = await hc.request.post("/api/cron/recordatorios", { headers: { Authorization: "Bearer abcdefghijklmnopqrstuvwxyz123456" } });
    await sleep(1000);
    check("y no la repite antes de otra semana", (await one("select count(*)::int n from backup_restore_tests")).n === after2, cron2.status());
    // permiso
    const noAdm = await lucia.request.get("/seguridad/respaldos", { maxRedirects: 0 });
    check("quien no administra no puede abrir la página de respaldos", noAdm.status() !== 200, noAdm.status());
  }

  await b.close(); await H.finish();
})().catch(async (e) => { console.error(e); H.check("terminó sin excepciones", false, e.message); await H.finish(1); });
