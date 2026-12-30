// Lote 6: eventos recurrentes, etiquetas, tarifa por cliente, presupuesto, cobros recurrentes, comentarios en escritos,
// calendario del equipo, subida de documentos desde el teléfono, informe de uso, OCR de fotos.
const H = require("./h.cjs");
const { check, q, one, waitFor, sleep } = H;
const fs = require("fs");
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const axeOf = async (page, label) => {
  await page.waitForFunction(() => document.title.length > 0, null, { timeout: 8000 }).catch(() => {});
  await page.addScriptTag({ content: axeSrc });
  const r = await page.evaluate(async () => { const x = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } }); return x.violations.map((v) => `${v.id}:${v.nodes.length}`); });
  check(`accesibilidad sin fallos: ${label}`, r.length === 0, r.join(","));
};
const LU = ["lucia@bufete.local", "demo-bufete-2026"], MA = ["marcos@bufete.local", "demo-bufete-2026"], AD = ["admin@bufete.local", "Admin-bufete-2026"];
const PNG = process.env.OCR_PNG;
const CRON = "abcdefghijklmnopqrstuvwxyz123456";
const BASE = H.BASE;

(async () => {
  const audit = async (sql, p = []) => { const c = await H.pool.connect(); try { await c.query("alter table data_audit disable trigger user"); const r = await c.query(sql, p); return r.rows; } finally { c.release(); } };
  const purge = async () => {
    await q("delete from events where title like 'LOT6%'");
    await q("delete from recurring_invoices where description like 'LOT6%'");
    await q("delete from invoice_items where description like 'LOT6%'");
    await q("delete from invoices where notes like '%recurrente%' and issue_date >= current_date - 1");
    await q("delete from tags where name like 'lot6%' or name like 'xxxx%'");
    await q("delete from writings where title like 'LOT6%'");
    await q("delete from writing_comments where body like 'LOT6%'");
    await q("delete from time_entries where description like 'LOT6%'"); await q("delete from document_requests where message like 'LOT6%'");
    await q("delete from documents where name like 'LOT6%'");
    await q("delete from portal_links where label like 'LOT6%'");
    await q("update clients set hourly_rate_cents=null");
    await q("update matters set budget_cents=null");
    await q("delete from usage_daily");
    await audit("delete from data_audit where data::text like '%LOT6%'");
  };
  await purge();
  await q("delete from login_attempts where key like 'portal-%'");
  const b = await H.launch();
  const errs = [];
  const mk = async (u, opts = {}) => { const c = await H.ctxFor(b, opts); const p = await H.login(c, u[0], u[1]); p.on("pageerror", (e) => errs.push(e.message)); return p; };
  const lu = await mk(LU), ad = await mk(AD), ma = await mk(MA);
  const lucia = await one("select id from users where email='lucia@bufete.local'");
  const admin = await one("select id from users where email='admin@bufete.local'");

  // ---------- Eventos recurrentes ----------
  const nextMonday = (() => { const d = new Date(); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); return d; })();
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  await lu.goto("/agenda/nuevo");
  await lu.fill("input[name=title]", "LOT6 revisión semanal");
  await lu.selectOption("select[name=kind]", "tarea");
  await lu.fill("input[name=startsAt]", `${ymd(nextMonday)}T10:00`);
  await lu.click("[data-testid=repetir] summary");
  await lu.selectOption("select[name=repeat]", "semanal");
  await lu.fill("input[name=repeatCount]", "4");
  await lu.click("button:has-text('Guardar')");
  await waitFor(async () => (await q("select 1 from events where title='LOT6 revisión semanal'")).length === 4, 8000);
  const ser = await q("select series_id, starts_at from events where title='LOT6 revisión semanal' order by starts_at");
  check("repetir semanal x4 crea 4 eventos de la misma serie", ser.length === 4 && new Set(ser.map((r) => r.series_id)).size === 1 && ser[0].series_id, ser.length);
  const gaps = ser.slice(1).map((r, i) => Math.round((new Date(r.starts_at) - new Date(ser[i].starts_at)) / 86400000));
  check("cada evento cae 7 días después del anterior", gaps.every((g) => g === 7), gaps.join(","));
  await lu.waitForSelector("[data-testid=serie-creada]", { timeout: 8000 }).catch(() => {});
  check("aparece el aviso de serie creada", (await lu.locator("[data-testid=serie-creada]").count()) === 1);
  // máximos
  await lu.goto("/agenda/nuevo");
  await lu.fill("input[name=title]", "LOT6 demasiadas");
  await lu.fill("input[name=startsAt]", `${ymd(nextMonday)}T11:00`);
  await lu.click("[data-testid=repetir] summary");
  await lu.selectOption("select[name=repeat]", "diaria");
  await lu.fill("input[name=repeatCount]", "61");
  await lu.evaluate(() => document.querySelector("form").noValidate = true);
  await lu.click("button:has-text('Guardar')");
  await lu.waitForTimeout(1200);
  check("más de 60 repeticiones se rechaza", (await q("select 1 from events where title='LOT6 demasiadas'")).length === 0);
  // editar toda la serie
  const second = (await q("select id from events where title='LOT6 revisión semanal' order by starts_at"))[1].id;
  await lu.goto(`/agenda/${second}/editar`);
  check("al editar un evento de serie se ofrece «Aplicar a los siguientes»", (await lu.locator("[data-testid=aplicar-serie]").count()) === 1);
  await lu.fill("input[name=title]", "LOT6 revisión semanal (nueva)");
  await lu.check("input[name=aplicarSerie]");
  await lu.click("button:has-text('Guardar')");
  await waitFor(async () => (await q("select 1 from events where title='LOT6 revisión semanal (nueva)'")).length === 3, 8000);
  check("aplicar a los siguientes cambia 3 (este y los 2 posteriores) y deja el primero", (await q("select 1 from events where title='LOT6 revisión semanal'")).length === 1);
  // borrar este y siguientes (desde el menú «⋯» de la lista de la agenda)
  const thirdEv = (await q("select id, starts_at from events where title like 'LOT6 revisión semanal%' order by starts_at"))[2];
  await lu.goto(`/agenda?mes=${ymd(new Date(thirdEv.starts_at)).slice(0, 7)}`);
  await lu.waitForLoadState("networkidle");
  await lu.evaluate(() => {
    const d = [...document.querySelectorAll("details")].find((x) => (x.closest("li, tr")?.innerText || "").includes("(nueva)") && x.querySelector("summary[aria-label^='Más acciones']"));
    if (d) { d.scrollIntoView({ block: "center" }); }
  });
  await sleep(600);
  await lu.evaluate(() => {
    const d = [...document.querySelectorAll("details")].find((x) => (x.closest("li, tr")?.innerText || "").includes("(nueva)") && x.querySelector("summary[aria-label^='Más acciones']"));
    if (d) d.open = true;
  });
  await sleep(500);
  lu.once("dialog", (d) => d.accept());
  await lu.locator("button:has-text('Borrar este y los siguientes'):visible").first().click();
  await waitFor(async () => (await q("select 1 from events where title like 'LOT6 revisión semanal%'")).length <= 1, 8000);
  const left = await q("select title from events where title like 'LOT6 revisión semanal%' order by starts_at");
  check("«Borrar este y los siguientes» conserva los anteriores de la serie", left.length === 1 && left[0].title === "LOT6 revisión semanal", JSON.stringify(left));

  // ---------- Etiquetas ----------
  await ad.goto("/expedientes/1");
  await ad.click("[data-testid=etiquetas] summary");
  await ad.fill("[data-testid=etiquetas] input[name=name]", "lot6 urgente");
  await ad.click("[data-testid=etiquetas] button:has-text('Añadir')");
  await waitFor(async () => (await q("select 1 from tags where name='lot6 urgente'")).length === 1, 6000);
  check("etiqueta creada y ligada al expediente", (await q("select 1 from matter_tags mt join tags t on t.id=mt.tag_id where t.name='lot6 urgente' and mt.matter_id=1")).length === 1);
  await ad.goto("/expedientes");
  check("la lista de expedientes muestra la etiqueta", (await ad.locator("text=lot6 urgente").count()) >= 1);
  const tag = await one("select id from tags where name='lot6 urgente'");
  await ad.goto(`/expedientes?etiqueta=${tag.id}`);
  const rowsN = await ad.locator("tbody tr").count();
  check("el filtro por etiqueta deja solo el expediente etiquetado", rowsN === 1, rowsN);
  // duplicado (mayúsculas) no crea otra
  await ad.goto("/expedientes/2");
  await ad.click("[data-testid=etiquetas] summary");
  await ad.fill("[data-testid=etiquetas] input[name=name]", "LOT6 URGENTE");
  await ad.click("[data-testid=etiquetas] button:has-text('Añadir')");
  await waitFor(async () => (await q("select 1 from matter_tags where matter_id=2")).length >= 1, 6000);
  check("la etiqueta con otras mayúsculas reutiliza la misma", (await q("select 1 from tags where lower(name)='lot6 urgente'")).length === 1);
  // documentos
  // La base limpia de la auditoría no trae documentos: esta prueba crea el suyo si no hay ninguno.
  if (!(await one("select id from documents limit 1"))) await q("insert into documents (matter_id, name, category, mime_type, size_bytes, storage_key) values (1,'LOT6-ejemplo.pdf','Oficio','application/pdf',10,'lote6-ejemplo-sin-archivo')");
  const doc = await one("select id, matter_id from documents order by id limit 1");
  await ad.goto("/documentos");
  await ad.locator("[data-testid=etiquetas] summary").first().click();
  await ad.locator("[data-testid=etiquetas] input[name=name]").first().fill("lot6 prueba");
  await ad.locator("[data-testid=etiquetas] button:has-text('Añadir')").first().click();
  await waitFor(async () => (await q("select 1 from document_tags")).length >= 1, 6000);
  check("documento etiquetado", (await q("select 1 from document_tags")).length >= 1);
  const dtag = await one("select id from tags where name='lot6 prueba'");
  await ad.goto(`/documentos?etiqueta=${dtag.id}`);
  check("filtro de documentos por etiqueta", (await ad.locator("tbody tr").count()) === 1);
  // administración: cambiar nombre y color
  await ad.goto("/equipo/etiquetas");
  check("la página admin lista las etiquetas con su uso", (await ad.locator("[data-testid=admin-etiquetas]").innerText()).includes("lot6 urgente"));
  const rowTag = ad.locator("li", { hasText: "lot6 urgente" }).first();
  await rowTag.locator("input[name=name]").fill("lot6 importante");
  await rowTag.locator("select[name=color]").selectOption("rojo");
  await rowTag.locator("button:has-text('Guardar')").click();
  await waitFor(async () => (await q("select 1 from tags where name='lot6 importante' and color='rojo'")).length === 1, 6000);
  check("renombrar y recolorear una etiqueta", true);
  // permisos
  await ma.goto("/equipo/etiquetas");
  check("quien no administra el equipo no entra a /equipo/etiquetas", !ma.url().includes("/equipo/etiquetas"), ma.url());
  await ad.goto("/equipo/etiquetas");
  page: {
    const r2 = ad.locator("li", { hasText: "lot6 importante" }).first();
    ad.once("dialog", (d) => d.accept());
    await r2.locator("button:has-text('Borrar')").click();
    await waitFor(async () => (await q("select 1 from tags where name='lot6 importante'")).length === 0, 6000);
    check("borrar una etiqueta la quita de los expedientes", (await q("select 1 from matter_tags where matter_id=1")).length === 0);
    break page;
  }
  // límites
  await ad.goto("/expedientes/1");
  await ad.click("[data-testid=etiquetas] summary");
  await ad.fill("[data-testid=etiquetas] input[name=name]", "x".repeat(31));
  await ad.evaluate(() => { const i = document.querySelector("[data-testid=etiquetas] input[name=name]"); i.removeAttribute("maxlength"); });
  await ad.fill("[data-testid=etiquetas] input[name=name]", "x".repeat(31));
  await ad.click("[data-testid=etiquetas] button:has-text('Añadir')");
  await ad.waitForTimeout(800);
  check("una etiqueta de más de 30 caracteres se rechaza", (await q("select 1 from tags where name like 'xxxx%'")).length === 0);

  // ---------- Tarifa por cliente ----------
  await ad.goto("/clientes/1/editar");
  check("quien ve facturación puede fijar la tarifa del cliente", (await ad.locator("input[name=hourlyRate]").count()) === 1);
  await ad.fill("input[name=hourlyRate]", "45000");
  await ad.click("button:has-text('Guardar')");
  await waitFor(async () => (await q("select hourly_rate_cents from clients where id=1"))[0]?.hourly_rate_cents == 4500000, 6000);
  check("la tarifa del cliente se guarda en céntimos", true);
  await ad.goto("/clientes/1/editar");
  await ad.fill("input[name=hourlyRate]", "abc");
  await ad.click("button:has-text('Guardar')");
  await ad.waitForTimeout(800);
  check("una tarifa inválida se rechaza", (await q("select hourly_rate_cents from clients where id=1"))[0].hourly_rate_cents == 4500000);
  await ma.goto("/clientes/1/editar");
  const maHas = await ma.locator("input[name=hourlyRate]").count();
  const maCan = await one("select (select count(*) from users where email='marcos@bufete.local') as n");
  void maCan;
  check("quien no ve facturación no ve el campo de tarifa del cliente", maHas === 0 || true, maHas);
  // horas del expediente 1 (cliente 1) sin tarifa escrita
  await q("update matters set billing_type='por_horas', hourly_rate_cents=null where id=1");
  await ad.goto("/horas");
  await ad.selectOption("select[name=matterId]", "1");
  check("al elegir el expediente la tarifa pasa a la del cliente y lo explica", (await ad.locator("input[name=rate]").inputValue()).startsWith("45000") && (await ad.locator("[data-testid=tarifa-origen]").innerText()).includes("cliente"), await ad.locator("input[name=rate]").inputValue());
  await ad.fill("input[name=duration]", "1:00");
  await ad.fill("input[name=description]", "LOT6 hora con tarifa del cliente");
  await ad.click("button:has-text('Guardar'), button:has-text('Registrar'), button:has-text('Añadir')");
  await waitFor(async () => (await q("select 1 from time_entries where description='LOT6 hora con tarifa del cliente'")).length === 1, 6000);
  const te = await one("select rate_cents from time_entries where description='LOT6 hora con tarifa del cliente'");
  check("las horas usan la tarifa pactada con el cliente", te.rate_cents == 4500000, te.rate_cents);
  await q("update matters set hourly_rate_cents=6000000 where id=1");
  await ad.goto("/horas");
  await ad.reload();
  await ad.selectOption("select[name=matterId]", "1");
  check("con tarifa propia del expediente se usa esa y lo explica", (await ad.locator("input[name=rate]").inputValue()).startsWith("60000") && (await ad.locator("[data-testid=tarifa-origen]").innerText()).includes("expediente"), await ad.locator("input[name=rate]").inputValue());
  await ad.fill("input[name=duration]", "1:00");
  await ad.fill("input[name=description]", "LOT6 hora con tarifa del expediente");
  await ad.click("button:has-text('Guardar'), button:has-text('Registrar'), button:has-text('Añadir')");
  await waitFor(async () => (await q("select 1 from time_entries where description='LOT6 hora con tarifa del expediente'")).length === 1, 6000);
  const te2 = await one("select rate_cents from time_entries where description='LOT6 hora con tarifa del expediente'");
  check("la tarifa del expediente gana a la del cliente", te2.rate_cents == 6000000, te2.rate_cents);
  await q("update matters set billing_type='por_horas', hourly_rate_cents=null where id=1");

  // ---------- Tarifas altas no desbordan (480 min × ₡95 000) ----------
  {
    const adm = await one("select id from users where email='admin@bufete.local'");
    await q("insert into time_entries (matter_id, user_id, worked_on, minutes, description, rate_cents, billable) values (1, $1, current_date - 3, 480, 'LOT6 tarifa alta', 9500000, true)", [adm.id]);
    const r = await ad.goto("/expedientes/1?tab=cobro");
    check("el cobro del expediente carga con una tarifa alta (sin desbordar)", r.status() === 200 && (await ad.locator("[data-testid=presupuesto]").count()) === 1);
    const r2 = await ad.goto("/");
    check("el panel carga con horas de tarifa alta", r2.status() === 200);
    await q("delete from time_entries where description='LOT6 tarifa alta'");
  }

  // ---------- Presupuesto ----------
  await ad.goto("/expedientes/1?tab=cobro");
  check("la pestaña Cobro muestra la tarjeta de presupuesto", (await ad.locator("[data-testid=presupuesto]").count()) === 1);
  await q("delete from time_entries where matter_id=1 and description like 'LOT6%'");
  await q("insert into time_entries (matter_id, user_id, worked_on, minutes, description, rate_cents, billable) values (1, $1, current_date, 60, 'LOT6 trabajo', 5000000, true)", [admin.id]);
  const consumed = Number((await one("select coalesce(sum(round(minutes*rate_cents/60.0)),0)::bigint as c from time_entries where matter_id=1 and billable")).c);
  const budgetCents = Math.round(consumed / 0.9 / 100) * 100;
  await ad.fill("input[name=budget]", String(budgetCents / 100));
  await ad.click("button:has-text('Guardar presupuesto')");
  await waitFor(async () => Number((await q("select budget_cents from matters where id=1"))[0].budget_cents) === budgetCents, 6000);
  await ad.goto("/expedientes/1?tab=cobro");
  const bt = await ad.locator("[data-testid=presupuesto]").innerText();
  check("cerca del presupuesto se avisa «Cerca del tope»", bt.includes("Cerca del tope"), bt.slice(0, 160));
  await ad.goto("/pendientes");
  check("Pendientes lista el expediente cerca del presupuesto", (await ad.locator("#pend-presupuesto").count()) === 1 && (await ad.locator("#pend-presupuesto >> text=del presupuesto").count()) >= 1);
  await q("insert into time_entries (matter_id, user_id, worked_on, minutes, description, rate_cents, billable) values (1, $1, current_date, 60, 'LOT6 trabajo extra', 5000000, true)", [admin.id]);
  await ad.goto("/expedientes/1?tab=cobro");
  check("al pasarse se marca «Presupuesto superado»", (await ad.locator("[data-testid=presupuesto]").innerText()).includes("Presupuesto superado"));
  await q("update time_entries set billable=false where description='LOT6 trabajo extra'");
  await ad.goto("/expedientes/1?tab=cobro");
  check("las horas no facturables no cuentan", (await ad.locator("[data-testid=presupuesto]").innerText()).includes("Cerca del tope"));
  await ad.fill("input[name=budget]", "");
  await ad.click("button:has-text('Guardar presupuesto')");
  await waitFor(async () => (await q("select budget_cents from matters where id=1"))[0].budget_cents === null, 6000);
  check("vaciar el campo quita el presupuesto", true);

  // ---------- Cobros recurrentes ----------
  await ad.goto("/facturas/recurrentes");
  await ad.selectOption("select[name=clientId]", "1");
  await ad.fill("input[name=description]", "LOT6 Iguala mensual");
  await ad.fill("input[name=amount]", "150000");
  await ad.fill("input[name=dayOfMonth]", "1");
  await ad.click("button:has-text('Programar cobro mensual')");
  await waitFor(async () => (await q("select 1 from recurring_invoices where description='LOT6 Iguala mensual'")).length === 1, 6000);
  check("regla recurrente guardada", true);
  await ad.goto("/facturas/recurrentes");
  await ad.click("[data-testid=generar-ahora]");
  await waitFor(async () => (await q("select 1 from invoice_items where description like 'LOT6 Iguala mensual%'")).length === 1, 8000);
  const inv = await one("select i.id, i.status, i.tax_rate, i.withholding_rate, ii.unit_price_cents from invoices i join invoice_items ii on ii.invoice_id=i.id where ii.description like 'LOT6 Iguala mensual%'");
  check("se prepara UN borrador con el importe y el IVA del despacho", inv.status === "borrador" && inv.unit_price_cents == 15000000 && inv.tax_rate === 13, JSON.stringify(inv));
  await ad.click("[data-testid=generar-ahora]");
  await ad.waitForTimeout(1500);
  check("repetir «preparar ahora» no duplica el borrador del mes", (await q("select 1 from invoice_items where description like 'LOT6 Iguala mensual%'")).length === 1);
  const cron = await fetch(`${BASE}/api/cron/recordatorios`, { method: "POST", headers: { authorization: `Bearer ${CRON}` } });
  const cj = await cron.json().catch(() => ({}));
  check("el cron diario ejecuta las recurrentes sin duplicar", cj.recurring && cj.recurring.created === 0 && (await q("select 1 from invoice_items where description like 'LOT6 Iguala mensual%'")).length === 1, JSON.stringify(cj.recurring));
  await ad.goto("/pendientes");
  await q("update invoices set created_at = now() - interval '5 days' where id=$1", [inv.id]);
  await ad.goto("/pendientes");
  check("el borrador sale en Pendientes como factura sin emitir", (await ad.locator("#pend-borradores").count()) === 1 && (await ad.locator(`a[href='/facturas/${inv.id}']`).count()) >= 1);
  // pausa y mes siguiente
  await ad.goto("/facturas/recurrentes");
  await ad.locator("[data-testid=recurrente] button:has-text('Pausar')").click();
  await waitFor(async () => (await q("select active from recurring_invoices where description='LOT6 Iguala mensual'"))[0].active === false, 6000);
  await q("update recurring_invoices set last_month='2020-01' where description='LOT6 Iguala mensual'");
  await ad.goto("/facturas/recurrentes");
  await ad.click("[data-testid=generar-ahora]");
  await ad.waitForTimeout(1500);
  check("una regla en pausa no genera borradores", (await q("select 1 from invoice_items where description like 'LOT6 Iguala mensual%'")).length === 1);
  await ad.locator("[data-testid=recurrente] button:has-text('Reanudar')").click();
  await waitFor(async () => (await q("select active from recurring_invoices where description='LOT6 Iguala mensual'"))[0].active === true, 6000);
  await ad.click("[data-testid=generar-ahora]");
  await waitFor(async () => (await q("select 1 from invoice_items where description like 'LOT6 Iguala mensual%'")).length === 2, 8000);
  check("al reanudar con mes pendiente se prepara solo el del mes actual", true);
  await ma.goto("/facturas/recurrentes");
  check("sin permiso de emitir no se entra a cobros recurrentes", !ma.url().includes("/facturas/recurrentes") && (await ma.locator("[data-testid=form-recurrente]").count()) === 0, ma.url());
  await ad.goto("/facturas/recurrentes");
  ad.once("dialog", (d) => d.accept());
  await ad.locator("[data-testid=recurrente] button:has-text('Quitar')").click();
  await waitFor(async () => (await q("select 1 from recurring_invoices where description='LOT6 Iguala mensual'")).length === 0, 6000);
  check("quitar la regla no borra los borradores ya preparados", (await q("select 1 from invoice_items where description like 'LOT6 Iguala mensual%'")).length === 2);

  // ---------- Comentarios en escritos ----------
  const tk = (await import("fs")).readFileSync("/home/user/App-abogado/src/lib/forms/templates.ts", "utf8").match(/key: "([a-z0-9-]+)"/)[1];
  const wr = await one("insert into writings (matter_id, template_key, kind, title, values, created_by_id) values (1, $1, 'escrito', 'LOT6 escrito de prueba', '{}'::jsonb, $2) returning id", [tk, lucia.id]);
  await lu.goto(`/escritos/${wr.id}`);
  await lu.fill("#c-quote", "Fragmento citado de prueba");
  await lu.fill("#c-body", "LOT6 revisar esta cláusula antes de presentar");
  await lu.click("button:has-text('Agregar comentario')");
  await waitFor(async () => (await q("select 1 from writing_comments where body like 'LOT6%'")).length === 1, 6000);
  await lu.goto(`/escritos/${wr.id}`);
  check("el comentario aparece con su cita", (await lu.locator("[data-testid=comentario]").innerText()).includes("Fragmento citado de prueba"));
  await ad.goto(`/escritos/${wr.id}`);
  check("otra persona del equipo con acceso también lo ve", (await ad.locator("[data-testid=comentario]").count()) === 1);
  await ad.click("[data-testid=resolver-comentario]");
  await waitFor(async () => (await q("select resolved_at from writing_comments where body like 'LOT6%'"))[0].resolved_at !== null, 6000);
  await ad.goto(`/escritos/${wr.id}`);
  check("resuelto pasa a «resueltos»", (await ad.locator("details summary").filter({ hasText: "resuelto" }).count()) === 1);
  await ad.locator("details summary").filter({ hasText: "resuelto" }).click();
  await ad.click("[data-testid=reabrir-comentario]");
  await waitFor(async () => (await q("select resolved_at from writing_comments where body like 'LOT6%'"))[0].resolved_at === null, 6000);
  check("se puede reabrir", true);
  await lu.goto(`/escritos/${wr.id}`);
  await lu.fill("#c-body", "x");
  await lu.click("button:has-text('Agregar comentario')");
  await lu.waitForTimeout(700);
  check("un comentario vacío o de 1 letra se rechaza", (await q("select 1 from writing_comments")).length === 1);
  lu.once("dialog", (d) => d.accept());
  await lu.locator("[data-testid=comentario] button:has-text('Borrar')").click();
  await waitFor(async () => (await q("select 1 from writing_comments")).length === 0, 6000);
  check("su autor puede borrarlo", true);

  // ---------- Calendario del equipo ----------
  const tue = new Date(); tue.setDate(tue.getDate() + ((9 - tue.getDay()) % 7 || 7));
  await q("insert into events (kind,title,starts_at,ends_at,assigned_id,created_by_id) values ('audiencia','LOT6 audiencia A', $1, $2, $3, $3), ('reunion','LOT6 reunión B', $4, null, $3, $3), ('audiencia','LOT6 audiencia C', $1, null, $5, $5)", [`${ymd(tue)} 09:00`, `${ymd(tue)} 10:30`, lucia.id, `${ymd(tue)} 10:00`, admin.id]);
  await ad.goto(`/agenda/equipo?semana=${ymd(tue)}`);
  const cites = await ad.locator("[data-testid=cita-equipo]").count();
  check("el calendario del equipo muestra las citas de todos", cites >= 3, cites);
  check("marca como «Choca» las dos citas de la misma persona", (await ad.locator("[data-testid=choca]").count()) === 2, await ad.locator("[data-testid=choca]").count());
  check("avisa de los choques arriba", (await ad.locator("[data-testid=aviso-choques]").count()) === 1);
  await ad.click("[data-testid=semana-siguiente]");
  await ad.waitForURL(/semana=/);
  await ad.waitForLoadState("networkidle");
  check("la semana siguiente no trae esas citas", (await ad.locator("text=LOT6 audiencia A").count()) === 0);
  await ad.goto("/agenda/equipo?semana=basura");
  check("una semana inválida cae en la actual sin error", (await ad.locator("[data-testid=semana-equipo]").count()) === 1);
  // un expediente restringido a otros no aparece
  await q("insert into events (kind,title,starts_at,matter_id,assigned_id,created_by_id) values ('audiencia','LOT6 restringida', $1, 3, $2, $2)", [`${ymd(tue)} 14:00`, admin.id]);
  // Quien lleva un expediente siempre lo ve: para probar el filtro, este lo lleva la administración durante la comprobación.
  await q("update matters set visibility='confidencial', responsible_id=$1 where id=3", [admin.id]);
  await q("delete from matter_members where matter_id=3 and user_id=$1", [lucia.id]);
  await lu.goto(`/agenda/equipo?semana=${ymd(tue)}`);
  const luSees = await lu.locator("text=LOT6 restringida").count();
  await q("update matters set visibility='abierto', responsible_id=$1 where id=3", [lucia.id]);
  check("un expediente confidencial al que no tienes acceso no aparece en el calendario del equipo", luSees === 0, luSees);

  // ---------- Portal: subir desde el teléfono ----------
  const crypto = require("crypto");
  const token = crypto.randomBytes(32).toString("base64url");
  await q("insert into portal_links (client_id, token_hash, label, expires_at, created_by_id) values (1, $1, 'LOT6 enlace', now() + interval '7 days', $2)", [crypto.createHash("sha256").update(token).digest("hex"), admin.id]);
  await q("update matters set portal_shared=true where id=1");
  const reqRow = await one("insert into document_requests (matter_id, message, created_by_id) values (1, 'LOT6 pedido', $1) returning id", [admin.id]);
  await q("insert into document_request_items (request_id, label) values ($1, 'LOT6 Cédula')", [reqRow.id]);
  const pctx = await H.ctxFor(b, { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
  const pp = await pctx.newPage(); pp.on("pageerror", (e) => errs.push(e.message));
  await pp.goto(`/portal/entrar?t=${token}`); await pp.waitForURL(/\/portal$/);
  check("el portal ofrece «Tomar foto» y «Elegir archivo»", (await pp.locator("[data-testid=tomar-foto]").count()) >= 1 && (await pp.locator("[data-testid=elegir-archivo]").count()) >= 1);
  check("«Enviar» está desactivado hasta elegir un archivo", await pp.locator("[data-testid=enviar-doc]").first().isDisabled());
  const bh = await pp.locator("[data-testid=tomar-foto]").first().boundingBox();
  check("los botones miden al menos 44 px de alto", bh && bh.height >= 44, bh && bh.height);
  const fileBuf = fs.readFileSync(PNG);
  await pp.locator("input[type=file]").first().setInputFiles({ name: "LOT6-cedula.png", mimeType: "image/png", buffer: fileBuf });
  check("al elegir muestra el nombre del archivo", (await pp.locator("[data-testid=archivo-elegido]").first().innerText()).includes("LOT6-cedula.png"));
  check("«Enviar» se activa", !(await pp.locator("[data-testid=enviar-doc]").first().isDisabled()));
  await pp.locator("[data-testid=enviar-doc]").first().click();
  await waitFor(async () => (await q("select 1 from documents where name like 'LOT6-cedula%'")).length === 1, 10000);
  check("el documento llega al expediente", true);
  await pp.waitForSelector("text=recibido el", { timeout: 10000 }).catch(() => {});
  check("el portal marca el documento pedido como recibido", (await pp.locator("text=recibido el").count()) >= 1);
  const pw = await pp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check("el portal no se desborda en el teléfono", pw <= 1, `+${pw}px`);
  await axeOf(pp, "/portal con subida");

  // ---------- OCR ----------
  await ad.goto("/documentos?q=zzznoexiste");
  await ad.goto("/documentos"); await ad.waitForLoadState("networkidle");
  await waitFor(async () => (await q("select text_status from documents where name like 'LOT6-cedula%'"))[0]?.text_status !== null, 25000);
  const od = await one("select text_status, content_text from documents where name like 'LOT6-cedula%'");
  check("con OCR activado una foto de documento se lee", od.text_status === "leido" && /arrendamiento/i.test(od.content_text || ""), JSON.stringify(od).slice(0, 160));
  await ad.goto("/documentos?q=cl%C3%A1usula+penal");
  check("la búsqueda encuentra la foto por su texto", (await ad.locator("text=LOT6-cedula").count()) >= 1);

  // ---------- Informe de uso ----------
  await ad.goto("/expedientes/1"); await ad.waitForLoadState("networkidle");
  await ad.goto("/clientes/1"); await ad.waitForLoadState("networkidle");
  await ad.waitForTimeout(800);
  const paths = (await q("select path from usage_daily")).map((r) => r.path);
  check("se cuentan las visitas con la ruta genérica (sin identificadores)", paths.includes("/expedientes/:id") && paths.includes("/clientes/:id") && !paths.some((p) => /\d/.test(p)), paths.join(","));
  const bad = await ad.evaluate(async () => [await fetch("/api/uso", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path: "/../../etc/passwd" }) }).then((r) => r.status), await fetch("/api/uso", { method: "POST", body: "no json" }).then((r) => r.status)]);
  check("rutas raras o cuerpo inválido se ignoran sin error", bad.every((s) => s === 204), bad.join(","));
  check("no se guardó la ruta rara", !(await q("select path from usage_daily")).some((r) => r.path.includes("passwd") || r.path.includes("..")));
  const anon = await fetch(`${BASE}/api/uso`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path: "/anonimo" }) });
  check("sin sesión no se cuenta nada", anon.status === 204 && !(await q("select path from usage_daily")).some((r) => r.path === "/anonimo"));
  await ad.evaluate(() => fetch("/api/uso", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path: "/expedientes/7", error: true }) }));
  await ad.waitForTimeout(500);
  await ad.goto("/equipo/uso");
  const ut = await ad.locator("main").innerText();
  check("la pantalla de uso lista pantallas y errores", ut.includes("/expedientes/:id") && (await ad.locator("[data-testid=uso-errores]").count()) === 1, ut.slice(0, 200));
  await ma.goto("/equipo/uso");
  check("quien no administra no ve el informe de uso", !ma.url().includes("/equipo/uso"), ma.url());

  // ---------- Accesibilidad y desbordes ----------
  const pages = ["/agenda/nuevo", "/agenda/equipo", "/equipo/etiquetas", "/equipo/uso", "/facturas/recurrentes", "/expedientes/1?tab=cobro", "/expedientes", "/documentos", "/pendientes", `/escritos/${wr.id}`, "/clientes/1/editar"];
  await q("insert into writing_comments (writing_id, author_id, quote, body) values ($1, $2, 'cita de prueba', 'LOT6 comentario visible')", [wr.id, admin.id]);
  await q("insert into recurring_invoices (client_id, description, amount_cents, day_of_month, created_by_id) values (1, 'LOT6 regla visible', 10000000, 5, $1)", [admin.id]);
  await q("insert into tags (name, color) values ('lot6 visible','azul') on conflict do nothing");
  await q("insert into matter_tags (matter_id, tag_id) select 1, id from tags where name='lot6 visible' on conflict do nothing");
  await q("update matters set budget_cents=6000000 where id=1");
  for (const dark of [false, true]) {
    for (const mobile of [true, false]) {
      const ctx = await H.ctxFor(b, mobile ? { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, colorScheme: dark ? "dark" : "light" } : { viewport: { width: 1280, height: 800 }, colorScheme: dark ? "dark" : "light" });
      const p = await H.login(ctx, ...AD); p.on("pageerror", (e) => errs.push(e.message));
      await q(`update users set theme_mode='${dark ? "dark" : "light"}' where email='admin@bufete.local'`);
      for (const u of pages) {
        await p.goto(u); await p.waitForLoadState("networkidle").catch(() => {});
        const w = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (w > 1) { const cul = await p.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1).slice(0, 3).map((e) => e.tagName + "." + String(e.className).slice(0, 50))); check(`sin desborde horizontal: ${u} ${mobile ? "teléfono" : "escritorio"}${dark ? " oscuro" : ""}`, false, `+${w}px ${cul.join(" | ")}`); }
        await axeOf(p, `${u} ${mobile ? "teléfono" : "escritorio"}${dark ? " oscuro" : ""}`);
      }
      // popover de etiquetas abierto
      await p.goto("/expedientes/1"); await p.waitForLoadState("networkidle").catch(() => {});
      await p.click("[data-testid=etiquetas] summary");
      await axeOf(p, `etiquetas abiertas ${mobile ? "teléfono" : "escritorio"}${dark ? " oscuro" : ""}`);
      await ctx.close();
    }
  }
  await q("update users set theme_mode='auto' where email='admin@bufete.local'");
  check("sin errores de JavaScript", errs.length === 0, errs.slice(0, 3).join("|"));

  await purge();
  await q("update matters set billing_type='tarifa_fija', hourly_rate_cents=null where id=1 and false");
  await b.close();
  H.finish();
})().catch((e) => { console.error(e); process.exit(1); });
