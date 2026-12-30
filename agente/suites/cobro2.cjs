// Cobro, segunda ronda: fecha futura en un cobro, facturas recurrentes de un expediente cerrado,
// numeración de facturas al pasar de 9 999 y total de la factura electrónica de más de 21 millones.
const H = require("./h.cjs");
const { check, q, one, waitFor } = H;
(async () => {
  const b = await H.launch();
  const ad = await H.login(await H.ctxFor(b), "admin@bufete.local", "Admin-bufete-2026");
  const year = new Date().getFullYear();
  const client = await one("select id from clients order by id limit 1");
  const matter = await one("select id from matters order by id limit 1");
  const iso = (d) => d.toISOString().slice(0, 10);

  // 1. Cobro con fecha futura
  const inv = await one("select id, number from invoices where status='emitida' and kind='factura' order by id limit 1");
  await ad.goto(`/facturas/${inv.id}`);
  const before = (await q("select 1 from payments where invoice_id=$1", [inv.id])).length;
  // «Hoy» es el de la app (hora de Costa Rica), que puede ir un día por detrás del UTC del servidor de pruebas.
  const hoyApp = await ad.locator("input[name=paidAt]").first().inputValue();
  const tomorrow = iso(new Date(Date.parse(hoyApp) + 2 * 86400000));
  await ad.locator("input[name=amount]").first().fill("100");
  await ad.locator("input[name=paidAt]").first().fill(tomorrow);
  await ad.getByRole("button", { name: /Registrar cobro/ }).click();
  await ad.waitForTimeout(1500);
  check("un cobro con fecha futura se rechaza con un aviso", /no puede ser futura/i.test(await ad.locator("body").innerText()));
  check("no se guardó ningún cobro", (await q("select 1 from payments where invoice_id=$1", [inv.id])).length === before);
  await ad.locator("input[name=paidAt]").first().fill(hoyApp);
  await ad.getByRole("button", { name: /Registrar cobro/ }).click();
  await waitFor(async () => (await q("select 1 from payments where invoice_id=$1", [inv.id])).length === before + 1, 8000);
  check("con fecha de hoy el cobro sí se registra", (await q("select 1 from payments where invoice_id=$1", [inv.id])).length === before + 1);

  // 2. Factura recurrente de un expediente cerrado
  await q("update matters set status='cerrado' where id=$1", [matter.id]);
  await q("delete from recurring_invoices where description like 'COBRO2%'");
  const day = Math.max(1, new Date().getDate());
  const rule = await one("insert into recurring_invoices (client_id, matter_id, description, amount_cents, day_of_month, active) values ($1,$2,'COBRO2 iguala',5000000,$3,true) returning id", [client.id, matter.id, day]);
  const drafts = async () => (await q("select 1 from invoices where status='borrador' and matter_id=$1 and notes like 'Preparada autom%'", [matter.id])).length;
  const d0 = await drafts();
  await ad.goto("/facturas/recurrentes");
  await ad.getByTestId("generar-ahora").click();
  await ad.waitForTimeout(2500);
  check("el expediente cerrado no recibe borrador", (await drafts()) === d0);
  check("el mes no se «reclama» (se podrá preparar si se reabre)", (await one("select last_month from recurring_invoices where id=$1", [rule.id])).last_month === null);
  await q("update matters set status='abierto' where id=$1", [matter.id]);
  await ad.goto("/facturas/recurrentes");
  await ad.getByTestId("generar-ahora").click();
  await waitFor(async () => (await drafts()) === d0 + 1, 8000);
  check("al reabrirlo sí se prepara el borrador", (await drafts()) === d0 + 1);
  await q("delete from invoice_items where invoice_id in (select id from invoices where status='borrador' and notes like 'Preparada autom%')");
  await q("delete from invoices where status='borrador' and notes like 'Preparada autom%'");
  await q("delete from recurring_invoices where id=$1", [rule.id]);

  // 3. Numeración al pasar de 9 999
  await q("delete from invoices where number in ($1,$2)", [`FAC-${year}-9999`, `FAC-${year}-10000`]);
  await q("insert into invoices (number, client_id, matter_id, status, issue_date, tax_rate) values ($1,$2,$3,'emitida',$4,13), ($5,$2,$3,'emitida',$4,13)", [`FAC-${year}-9999`, client.id, matter.id, iso(new Date()), `FAC-${year}-10000`]);
  const draft = await one("insert into invoices (client_id, matter_id, status, issue_date, tax_rate) values ($1,$2,'borrador',$3,13) returning id", [client.id, matter.id, iso(new Date())]);
  await q("insert into invoice_items (invoice_id, description, unit, quantity, unit_price_cents) values ($1,'COBRO2 servicio','unidades',100,100000)", [draft.id]);
  await ad.goto(`/facturas/${draft.id}`);
  ad.once("dialog", (d) => d.accept());
  await ad.getByRole("button", { name: /Emitir factura/ }).click();
  await waitFor(async () => (await one("select status from invoices where id=$1", [draft.id])).status === "emitida", 10000);
  const emitted = await one("select number, status from invoices where id=$1", [draft.id]);
  check("tras 9 999 y 10 000 la siguiente es 10 001, no un número repetido", emitted.status === "emitida" && emitted.number === `FAC-${year}-10001`, JSON.stringify(emitted));
  await q("delete from invoice_items where invoice_id in (select id from invoices where number in ($1,$2,$3))", [`FAC-${year}-9999`, `FAC-${year}-10000`, `FAC-${year}-10001`]);
  await q("delete from invoices where number in ($1,$2,$3)", [`FAC-${year}-9999`, `FAC-${year}-10000`, `FAC-${year}-10001`]);

  // 4. Total de la factura electrónica de más de ₡21 474 836,47
  const col = await one("select data_type from information_schema.columns where table_name='einvoices' and column_name='total_cents'");
  check("el total de la factura electrónica ya es de 64 bits", col.data_type === "bigint", col.data_type);
  await b.close();
  await H.finish();
})();
