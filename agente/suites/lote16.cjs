// Lote 16 · analizador de demandas recibidas desde afuera (PDF y Word sin expediente), revisión, cliente y expediente,
// contrademanda opcional, mensajes para el cliente y cuestionario por hecho en el portal.
const H = require("./h.cjs");
const crypto = require("crypto");
const path = require("path");
const { check, q, one, sleep, fs, waitFor } = H;
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const LU = ["lucia@bufete.local", "demo-bufete-2026"], MA = ["marcos@bufete.local", "demo-bufete-2026"];
const FIX = path.join(__dirname, "..", "fixtures", "demandas");
const PDF = path.join(FIX, "demanda-ejemplo.pdf"), DOCX = path.join(FIX, "demanda-ejemplo.docx");
const CASE = "26-000321-0504-CI", CASE2 = "26-000999-0504-CI";
const axeOf = async (page, label) => {
  await page.waitForTimeout(1200);
  await page.waitForFunction(() => document.title.length > 0, null, { timeout: 8000 }).catch(() => {});
  await page.addScriptTag({ content: axeSrc });
  const r = await page.evaluate(async () => { const x = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } }); return x.violations.map((v) => `${v.id}:${v.nodes.length}`); });
  check(`accesibilidad: ${label}`, r.length === 0, r.join(" | "));
};
const idle = (p) => p.waitForLoadState("networkidle").catch(() => {});
async function upload(page, file) {
  await page.goto("/expedientes/analizar-demanda"); await idle(page);
  await page.setInputFiles("[data-testid=demanda-archivo]", file);
  await Promise.all([page.waitForURL(/analizar-demanda\/\d+$/, { timeout: 30000 }), page.getByRole("button", { name: "Leer la demanda" }).click()]);
  await idle(page);
}
async function clean() {
  await q("delete from demand_intakes");
  // Solo los números exactos de esta suite: el expediente de ejemplo 1 tiene otro número y no se toca.
  const ms = await q("select id from matters where court_case_number in ($1,$2) or title like 'L16 %'", [CASE, CASE2]);
  for (const m of ms) { await q("delete from portal_messages where matter_id=$1", [m.id]); await q("delete from matters where id=$1", [m.id]); }
  await q("delete from clients where name like 'L16 %' or tax_id in ('3101445566','109870654','3101999888')");
  await q("delete from portal_links where label='LOT16'");
}

(async () => {
  const b = await H.launch();
  const errs = []; const watch = (p) => p.on("pageerror", (e) => errs.push(e.message));
  const luC = await H.ctxFor(b, { viewport: { width: 1280, height: 900 } }), maC = await H.ctxFor(b, { viewport: { width: 1280, height: 900 } });
  const lu = await H.login(luC, ...LU); watch(lu);
  const ma = await H.login(maC, ...MA); watch(ma);
  await clean();
  const luId = (await one("select id from users where email='lucia@bufete.local'")).id;
  // Cliente que ya existe en el despacho (se reconoce por la cédula jurídica, no por el nombre).
  const seeded = await one("insert into clients (type, name, id_type, tax_id, phone, visibility, created_by_id) values ('empresa','L16 Taller Los Olivos','cedula_juridica','3101445566','8888-1111','abierto',$1) returning id", [luId]);

  /* 1. Entrada y lectura */
  await lu.goto("/expedientes"); await idle(lu);
  check("en Expedientes hay un acceso a «Analizar una demanda»", await lu.locator("[data-testid=analizar-demanda-recibida]").count() === 1);
  await lu.goto("/expedientes/analizar-demanda"); await idle(lu);
  await axeOf(lu, "analizar una demanda (entrada)");
  check("no se puede enviar sin archivo ni texto", await (async () => { await lu.getByRole("button", { name: "Leer la demanda" }).click(); await sleep(900); return /Elige el archivo/.test(await lu.locator("main").innerText()); })());
  await lu.setInputFiles("[data-testid=demanda-archivo]", { name: "nota.txt", mimeType: "text/plain", buffer: Buffer.from("hola") });
  await lu.getByRole("button", { name: "Leer la demanda" }).click(); await sleep(1500);
  check("un texto sin forma de demanda se rechaza con un mensaje", /casi no tiene texto|demasiado corto|No se pudo/.test(await lu.locator("main").innerText()));
  await lu.setInputFiles("[data-testid=demanda-archivo]", { name: "virus.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") });
  await lu.getByRole("button", { name: "Leer la demanda" }).click(); await sleep(1200);
  check("un tipo de archivo no permitido se rechaza", /PDF, Word/.test(await lu.locator("main").innerText()));

  /* 2. PDF: el demandado ya es cliente (por cédula) y el expediente no existe */
  await upload(lu, PDF);
  const intakeUrl = new URL(lu.url()).pathname;
  const intakeId = Number(intakeUrl.split("/").pop());
  check("se leyó el juzgado y el número judicial", /JUZGADO CIVIL DE HEREDIA/i.test(await lu.locator("[data-testid=demanda-leida]").innerText()) && (await lu.locator("[data-testid=demanda-leida]").innerText()).includes(CASE));
  check("lee la cuantía y respeta el símbolo ₡ del PDF", /1\.500\.000/.test(await lu.locator("[data-testid=demanda-leida]").innerText()) && !/No se encontró/.test((await lu.locator("[data-testid=demanda-leida]").innerText()).split("Cuantía estimada")[1] || ""), (await lu.locator("[data-testid=demanda-leida]").innerText()).split("Cuantía estimada")[1]);
  check("nada se crea antes de confirmar", Number((await one("select count(*)::int c from matters where court_case_number=$1", [CASE])).c) === 0);
  check("reconoce que la demandada ya es cliente por su cédula", await lu.locator("[data-testid=ya-es-cliente]").count() === 1 && /L16 Taller Los Olivos/.test(await lu.locator("[data-testid=ya-es-cliente]").innerText()));
  check("propone como cliente a la parte demandada", await lu.locator("input[name=ours]:checked").count() === 1 && /demandad/i.test(await lu.locator("[data-testid=parte-1] legend").innerText()) && await lu.locator("[data-testid=parte-1] input[name=ours]").isChecked());
  check("no hay expediente existente con ese número", await lu.locator("[data-testid=expediente-existente]").count() === 0);
  check("el título propuesto nombra a las dos partes", /demandado\/a\) — demanda de Marta Castro/.test(await lu.inputValue("input[name=title]")), await lu.inputValue("input[name=title]"));
  await axeOf(lu, "revisión de la demanda recibida");
  check("otra persona no puede abrir mi demanda en espera", (await ma.goto(intakeUrl)).status() === 404);
  await Promise.all([lu.waitForURL(/\/contestar\/\d+$/, { timeout: 30000 }), lu.getByRole("button", { name: "Confirmar y continuar" }).click()]);
  await idle(lu);
  const m1 = await one("select * from matters where court_case_number=$1", [CASE]);
  check("se creó el expediente con el cliente existente, juzgado y número judicial", m1 && m1.client_id === seeded.id && /HEREDIA/i.test(m1.court || "") && m1.responsible_id === luId, m1 && `${m1.client_id} ${m1.court}`);
  check("la contraparte quedó como la parte actora", /Marta Castro/.test(m1?.opposing_party || ""), m1?.opposing_party);
  const d1 = await q("select * from documents where matter_id=$1", [m1.id]);
  check("la demanda quedó adjunta al expediente, con su archivo", d1.length === 1 && d1[0].category === "Demanda recibida" && fs.existsSync(`${H.STORE}/${d1[0].storage_key}`), d1.map((d) => d.name).join(","));
  check("no se creó un cliente duplicado", Number((await one("select count(*)::int c from clients where tax_id='3101445566'")).c) === 1);
  const a1 = await one("select * from demand_analyses where matter_id=$1", [m1.id]);
  check("el monto del hecho 2 conserva el ₡ en el PDF", /₡\s?800\.000/.test(JSON.stringify(a1.analysis.facts[1])), JSON.stringify(a1.analysis.facts[1]).slice(0, 120));
  check("se abrió el análisis para contestar, con los hechos leídos", a1 && a1.analysis.facts.length === 4 && a1.analysis.claims.length === 3, a1 && a1.analysis.facts.length);
  check("la ficha de espera desapareció pero el archivo se conservó", Number((await one("select count(*)::int c from demand_intakes where id=$1", [intakeId])).c) === 0 && fs.existsSync(`${H.STORE}/${d1[0].storage_key}`));
  check("el análisis se vincula con el documento", a1.document_id === d1[0].id);

  /* 3. Word: ahora el expediente YA existe (mismo número judicial) */
  await upload(lu, DOCX);
  check("detecta el expediente existente por el número judicial", await lu.locator("[data-testid=expediente-existente]").count() === 1 && (await lu.locator("[data-testid=expediente-existente]").innerText()).includes(m1.number));
  check("lo deja marcado por defecto", await lu.locator("input[name=matter][value^='existing:']").isChecked());
  await Promise.all([lu.waitForURL(/\/contestar\/\d+$/, { timeout: 30000 }), lu.getByRole("button", { name: "Confirmar y continuar" }).click()]);
  await idle(lu);
  check("agregó la demanda al mismo expediente (sin duplicarlo)", Number((await one("select count(*)::int c from matters where court_case_number=$1", [CASE])).c) === 1 && Number((await one("select count(*)::int c from documents where matter_id=$1", [m1.id])).c) === 2);
  check("el Word se leyó igual que el PDF", Number((await one("select count(*)::int c from demand_analyses where matter_id=$1", [m1.id])).c) === 2 && (await q("select analysis->'facts' f from demand_analyses where matter_id=$1 order by id desc limit 1", [m1.id]))[0].f.length === 4);

  /* 4. Cédula de la actora que ya existe pero Lucía no puede ver */
  const hidden = await one("insert into clients (type, name, id_type, tax_id, visibility, created_by_id) values ('persona','L16 Cliente reservado','cedula_fisica','109870654','confidencial',(select id from users where email='admin@bufete.local')) returning id");
  await upload(lu, PDF);
  check("avisa que hay un cliente con esa cédula al que no tiene acceso (sin dar su nombre)", /no tienes acceso a su ficha/.test(await lu.locator("[data-testid=parte-0]").innerText()) && !/reservado/i.test(await lu.locator("main").innerText()));
  await lu.locator("[data-testid=parte-0] input[name=ours]").check();
  await lu.locator("input[name=matter][value=new]").check();
  await lu.fill("input[name=courtCaseNumber]", CASE2);
  await lu.getByRole("button", { name: "Confirmar y continuar" }).click(); await sleep(1800);
  check("no deja crear un cliente duplicado con esa cédula", /no tienes acceso a su ficha/.test(await lu.locator("main").innerText()) && Number((await one("select count(*)::int c from clients where tax_id='109870654'")).c) === 1);
  await q("delete from clients where id=$1", [hidden.id]);

  /* 5. Nuestro cliente es la parte actora: cliente nuevo, expediente nuevo, sin contestación */
  await lu.goto(lu.url()); await idle(lu);
  await lu.locator("[data-testid=parte-0] input[name=ours]").check();
  check("la cédula de la actora llega ya escrita", (await lu.inputValue("input[name=id_0]")).replace(/\D/g, "") === "109870654", await lu.inputValue("input[name=id_0]"));
  await lu.locator("input[name=matter][value=new]").check();
  await lu.fill("input[name=title]", "L16 Demanda de Marta contra el taller");
  await lu.fill("input[name=courtCaseNumber]", CASE2);
  await Promise.all([lu.waitForURL(/\/expedientes\/\d+\?tab=documentos/, { timeout: 30000 }), lu.getByRole("button", { name: "Confirmar y continuar" }).click()]);
  await idle(lu);
  const m2 = await one("select * from matters where court_case_number='"+CASE2+"'");
  const cl2 = m2 && await one("select * from clients where id=$1", [m2.client_id]);
  check("creó al cliente nuevo con su cédula y tipo", cl2 && cl2.tax_id === "109870654" && cl2.id_type === "cedula_fisica" && cl2.type === "persona", cl2 && cl2.name);
  check("como es la parte actora no se abrió la contestación", Number((await one("select count(*)::int c from demand_analyses where matter_id=$1", [m2.id])).c) === 0 && Number((await one("select count(*)::int c from documents where matter_id=$1", [m2.id])).c) === 1);

  /* 6. Texto pegado, descartar y limpieza */
  await lu.goto("/expedientes/analizar-demanda"); await idle(lu);
  await lu.locator("summary", { hasText: "pegar el texto" }).click();
  const pasted = "JUZGADO CIVIL DE CARTAGO. Proceso: Ordinario civil. Quien suscribe, Pedro Vargas Solano, interpongo demanda ordinaria contra L16 Comercial Cartago S.A., cédula jurídica 3-101-999888. HECHOS 1) El actor vendió mercadería a la demandada. 2) La demandada no pagó la factura número 125 emitida el 4 de mayo. PRETENSIONES 1) Que se condene a la demandada al pago de ₡350.000. ESTIMACIÓN: ₡350.000. PRUEBA Documental: factura. Testimonial: Rosa Mena. FUNDAMENTO DE DERECHO: artículo 702 del Código Civil. Cartago, 5 de enero de 2027. ".repeat(1);
  await lu.fill("textarea[name=text]", pasted + " ".repeat(5) + "Se ofrece además prueba documental y testimonial adicional para acreditar la entrega de la mercadería y la falta de pago de la factura en el plazo convenido entre las partes.");
  await Promise.all([lu.waitForURL(/analizar-demanda\/\d+$/, { timeout: 30000 }), lu.getByRole("button", { name: "Leer la demanda" }).click()]);
  await idle(lu);
  const pasteId = Number(lu.url().split("/").pop());
  check("el texto pegado también se lee (sin archivo guardado)", (await one("select storage_key from demand_intakes where id=$1", [pasteId])).storage_key === null);
  await lu.goto("/expedientes/analizar-demanda"); await idle(lu);
  check("las demandas en espera aparecen listadas", await lu.locator("[data-testid=demandas-en-espera]").count() === 1);
  await lu.goto(`/expedientes/analizar-demanda/${pasteId}`); await idle(lu);
  lu.once("dialog", (d) => d.accept());
  await Promise.all([lu.waitForURL(/analizar-demanda$/, { timeout: 20000 }), lu.getByRole("button", { name: "Descartar" }).click()]);
  check("descartar borra la ficha sin crear nada", Number((await one("select count(*)::int c from demand_intakes where id=$1", [pasteId])).c) === 0 && Number((await one("select count(*)::int c from clients where name like 'L16 Comercial%'")).c) === 0);
  // Limpieza automática de las que nadie confirmó en 7 días: la ficha y su archivo.
  const key = crypto.randomUUID() + ".pdf"; fs.writeFileSync(`${H.STORE}/${key}`, "%PDF-1.4 vieja");
  const old = await one("insert into demand_intakes (created_by_id, name, mime_type, size_bytes, storage_key, text, analysis, parties, created_at) values ($1,'vieja.pdf','application/pdf',10,$2,'x','{}','[]', now() - interval '8 days') returning id", [luId, key]);
  const run = await fetch(`${H.BASE}/api/cron/recordatorios`, { method: "POST", headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  await sleep(1500);
  check("la limpieza automática borra la ficha vieja y su archivo", run.ok && Number((await one("select count(*)::int c from demand_intakes where id=$1", [old.id])).c) === 0 && !fs.existsSync(`${H.STORE}/${key}`), run.status);

  /* 7. Contrademanda */
  await lu.goto(`/expedientes/${m1.id}/contestar/${a1.id}`); await idle(lu);
  check("la mesa de contestación muestra el panel de contrademanda", await lu.locator("[data-testid=contrademanda]").count() === 1);
  check("los campos de la contrademanda están ocultos hasta activarla", await lu.locator("[data-testid=contra-hechos]").count() === 0);
  await lu.locator("[data-testid=contrademanda-activar]").check();
  await lu.fill("[data-testid=contra-hechos]", "La demandante retuvo la maquinaria de la demandada durante tres semanas\nNunca pagó el costo del traslado");
  await lu.fill("[data-testid=contra-pretensiones]", "Que se condene a la actora a pagar el costo del traslado");
  await lu.fill("[data-testid=contra-estimacion]", "₡250.000 por el traslado");
  await lu.fill("[data-testid=contra-prueba]", "Documental: comprobante del traslado");
  check("se guarda sola", !!(await waitFor(async () => /Guardado/.test(await lu.locator("[data-testid=contrademanda-estado]").innerText()), 8000)));
  const cc = (await one("select counterclaim from demand_analyses where id=$1", [a1.id])).counterclaim;
  check("quedó guardada en la base", cc && cc.enabled === true && /traslado/.test(cc.estimate) && cc.facts.split("\n").length === 2, JSON.stringify(cc).slice(0, 120));
  check("cita el artículo 38.1 en los avisos", /CPC art\. 38\.1/.test(await lu.locator("[data-testid=contra-avisos]").innerText()));
  check("en un proceso ordinario no hay alerta roja", !/⚠/.test(await lu.locator("[data-testid=contra-avisos]").innerText()));
  await q("update demand_analyses set answers = answers || '{\"process\":\"sumario_civil\"}'::jsonb where id=$1", [a1.id]);
  await lu.reload(); await idle(lu);
  check("en un proceso no ordinario sí avisa que la reconvención no es admisible", /solo es admisible en los procesos ordinarios/.test(await lu.locator("[data-testid=contra-avisos]").innerText()));
  await q("update demand_analyses set answers = answers || '{\"process\":\"ordinario_civil\"}'::jsonb where id=$1", [a1.id]);
  await lu.reload(); await idle(lu);
  await axeOf(lu, "mesa de contestación con contrademanda");
  await lu.getByRole("button", { name: /Redactar la contestación/ }).first().click();
  await lu.waitForURL(/\/escritos\/\d+/, { timeout: 30000 }); await idle(lu);
  const body = await lu.locator("main").innerText();
  check("el escrito incluye la contrademanda con su fundamento y la prueba", /CONTRADEMANDA \(RECONVENCIÓN\)/.test(body) && /artículo 38\.1 del Código Procesal Civil/.test(body) && /PRUEBA DE LA CONTRADEMANDA/.test(body) && /costo del traslado/.test(body));
  check("la petitoria pide acoger la contrademanda", /[Qq]ue se acoja la contrademanda/.test(body));
  await lu.goto(`/expedientes/${m1.id}/contestar/${a1.id}`); await idle(lu);
  await lu.locator("[data-testid=contrademanda-activar]").uncheck();
  await waitFor(async () => /Guardado/.test(await lu.locator("[data-testid=contrademanda-estado]").innerText()), 8000);
  await lu.getByRole("button", { name: /Actualizar la contestación/ }).first().click();
  await lu.waitForURL(/\/escritos\/\d+/, { timeout: 30000 }); await idle(lu);
  check("desactivarla la quita del escrito", !/CONTRADEMANDA/.test(await lu.locator("main").innerText()));

  /* 8. Para el cliente: machotes y cuestionario */
  await lu.goto(`/expedientes/${m1.id}/contestar/${a1.id}`); await idle(lu);
  check("hay tres machotes de mensaje", await lu.locator("[data-testid^=machote-]").count() === 3);
  await lu.locator("[data-testid=machote-aviso] summary").click();
  const msg = await lu.locator("[data-testid=machote-aviso] textarea").inputValue();
  check("el aviso nombra al cliente, a la parte actora, el juzgado y el plazo con su norma", /L16 Taller Los Olivos/.test(msg) && /Marta Castro/.test(msg) && /HEREDIA/i.test(msg) && /30 días hábiles \(CPC art\. 102\.1\)/.test(msg), msg.slice(0, 160));
  await lu.fill("[data-testid=machote-aviso] textarea", msg + "\nP. D. Hablemos mañana.");
  check("el mensaje se puede editar y mantiene el cambio", /P\. D\. Hablemos/.test(await lu.locator("[data-testid=machote-aviso] textarea").inputValue()));
  const wa = await lu.locator("[data-testid=machote-aviso] a", { hasText: "WhatsApp" }).getAttribute("href");
  check("el enlace de WhatsApp usa el teléfono del cliente con prefijo 506 y el texto editado", /^https:\/\/wa\.me\/50688881111\?text=/.test(wa) && decodeURIComponent(wa).includes("Hablemos mañana"), wa && wa.slice(0, 60));
  await lu.locator("[data-testid=cuestionario-activar]").click(); await sleep(1500);
  check("sin portal compartido, publicar el cuestionario se rechaza con una explicación", /Primero comparte el expediente/.test(await lu.locator("[data-testid=cuestionario]").innerText()) && !(await one("select share_with_client s from demand_analyses where id=$1", [a1.id])).s);
  await q("update matters set portal_shared=true where id=$1", [m1.id]);
  await lu.reload(); await idle(lu);
  await lu.locator("[data-testid=cuestionario-activar]").click();
  check("compartido el expediente, el cuestionario se publica", !!(await waitFor(async () => (await one("select share_with_client s from demand_analyses where id=$1", [a1.id])).s, 8000)));
  await lu.reload(); await idle(lu);
  check("ahora hay un cuarto machote para invitar al cliente al portal", await lu.locator("[data-testid=machote-cuestionario]").count() === 1);

  /* 9. Portal del cliente */
  const token = crypto.randomBytes(32).toString("base64url");
  await q("insert into portal_links (client_id, token_hash, label, expires_at, created_by_id) values ($1,$2,'LOT16', now() + interval '2 days', $3)", [seeded.id, crypto.createHash("sha256").update(token).digest("hex"), luId]);
  const cpC = await H.ctxFor(b, { viewport: { width: 390, height: 844 } });
  const cp = await cpC.newPage(); watch(cp);
  await cp.goto(`/portal/entrar?t=${token}`); await idle(cp);
  const qsel = `[data-testid=preguntas-demanda-${a1.id}]`;
  check("el cliente ve las preguntas por hecho en su portal", await cp.locator(qsel).count() === 1 && await cp.locator(`${qsel} [data-testid^=hecho-]`).count() === 4);
  check("no se desborda en el teléfono", await cp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await cp.locator(`${qsel} [data-testid=hecho-1] input[value=cierto]`).check();
  await cp.locator(`${qsel} [data-testid=hecho-3] input[value=falso]`).check();
  await cp.locator(`${qsel} [data-testid=hecho-3] textarea`).fill("Sí entregué la maquinaria el 9 de marzo, <b>tengo el recibo</b>");
  await cp.locator(`${qsel} button.btn-primary`).click();
  check("al enviar confirma que se recibieron las respuestas", !!(await waitFor(async () => /Respuestas enviadas/.test(await cp.locator(qsel).innerText()), 8000)));
  const ca = (await one("select client_answers c from demand_analyses where id=$1", [a1.id])).c;
  check("quedaron guardadas por hecho, con la nota limpia de marcas", ca["1"]?.stance === "cierto" && ca["3"]?.stance === "falso" && !/[<>]/.test(ca["3"].note) && /entregué la maquinaria/.test(ca["3"].note) && !ca["2"], JSON.stringify(ca).slice(0, 160));
  check("el despacho recibe un mensaje del portal", Number((await one("select count(*)::int c from portal_messages where matter_id=$1 and from_side='cliente' and body like 'Respondí 2 de 4%'", [m1.id])).c) === 1);
  await cp.reload(); await idle(cp);
  check("al volver, las respuestas siguen marcadas", await cp.locator(`${qsel} [data-testid=hecho-1] input[value=cierto]`).isChecked() && (await cp.locator(`${qsel} [data-testid=respondidos]`).innerText()) === "2");
  await axeOf(cp, "portal con las preguntas de la demanda");
  const otherToken = crypto.randomBytes(32).toString("base64url");
  const other = await one("select id from clients where id <> $1 and visibility='abierto' order by id limit 1", [seeded.id]);
  await q("insert into portal_links (client_id, token_hash, label, expires_at, created_by_id) values ($1,$2,'LOT16', now() + interval '2 days', $3)", [other.id, crypto.createHash("sha256").update(otherToken).digest("hex"), luId]);
  const opC = await H.ctxFor(b, { viewport: { width: 1280, height: 900 } }); const op = await opC.newPage();
  await op.goto(`/portal/entrar?t=${otherToken}`); await idle(op);
  check("otro cliente no ve las preguntas de esa demanda", await op.locator("[data-testid^=preguntas-demanda-]").count() === 0);
  await q("update demand_analyses set share_with_client=false where id=$1", [a1.id]);
  await cp.reload(); await idle(cp);
  check("al retirar el cuestionario desaparece del portal", await cp.locator(qsel).count() === 0);
  await q("update demand_analyses set share_with_client=true where id=$1", [a1.id]);

  /* 10. Las respuestas del cliente llegan a la mesa de trabajo */
  await lu.goto(`/expedientes/${m1.id}/contestar/${a1.id}`); await idle(lu);
  check("la abogada ve cuántos hechos respondió el cliente", /respondió 2 de 4 hechos/.test(await lu.locator("[data-testid=respuestas-cliente]").innerText()));
  check("se ve su respuesta y su explicación", /No es cierto/.test(await lu.locator("[data-testid=respuesta-hecho-3]").innerText()) && /entregué la maquinaria/.test(await lu.locator("[data-testid=respuesta-hecho-3]").innerText()));
  await lu.locator("[data-testid=respuesta-hecho-3] button", { hasText: "Usar en mi respuesta" }).click();
  check("«Usar en mi respuesta» pasa «No es cierto» a «Lo rechazo por inexacto»", !!(await waitFor(async () => { const r = (await one("select answers a from demand_analyses where id=$1", [a1.id])).a; return r.facts?.["3"]?.a === "rechazo" && /entregué/.test(r.facts["3"].why || ""); }, 8000)));
  await axeOf(lu, "para el cliente en la mesa de contestación");

  /* 11. Teléfono: pantallas de la abogada */
  const mC = await H.ctxFor(b, { viewport: { width: 390, height: 844 } });
  const mp = await H.login(mC, ...LU); watch(mp);
  await upload(mp, DOCX);
  check("la revisión no se desborda en teléfono", await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await axeOf(mp, "revisión de la demanda (teléfono)");
  await mp.goto(`/expedientes/${m1.id}/contestar/${a1.id}`); await idle(mp);
  check("la mesa de contestación no se desborda en teléfono", await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  /* 12. Modo oscuro */
  await lu.goto("/expedientes/analizar-demanda"); await idle(lu);
  await lu.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await axeOf(lu, "analizar una demanda (modo oscuro)");

  check("sin errores de JavaScript", errs.length === 0, errs.join(" | ").slice(0, 200));
  await clean();
  await q("delete from clients where name like 'L16 %'");
  await b.close(); await H.finish();
})().catch(async (e) => { console.error("ERROR", e); await H.finish(1); });
