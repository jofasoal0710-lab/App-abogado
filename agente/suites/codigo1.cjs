// Acciones del servidor: aviso de pago enviado dos veces a la vez, fechas que no existen
// (31 de febrero) y escrituras con folios o números imposibles.
const H = require("./h.cjs");
const { check, q, one, sleep, waitFor } = H;
const crypto = require("crypto");

const broke = async (p) => /Application error|server error|Algo salió mal|Internal Server Error/i.test(await p.locator("body").innerText());

/**
 * El calendario del navegador no deja elegir el 31 de febrero, pero una petición hecha a mano sí puede llevarlo:
 * se escribe una fecha válida y se cambia en camino.
 */
async function sendImpossibleDate(page, valid, impossible) {
  let changed = false;
  await page.route("**/*", async (route) => {
    const body = route.request().method() === "POST" ? route.request().postData() : null;
    if (!body || !body.includes(valid)) return route.continue();
    changed = true;
    await route.continue({ postData: body.replaceAll(valid, impossible) });
  });
  return () => changed;
}

(async () => {
  const b = await H.launch();

  // 1. Aviso de pago enviado a la vez desde dos dispositivos
  const inv = await one("select id, client_id from invoices where status='emitida' and kind='factura' order by id limit 1");
  const shared = await one("select m.id, m.portal_shared from matters m join invoices i on i.matter_id=m.id where i.id=$1", [inv.id]);
  await q("update matters set portal_shared=true where id=(select matter_id from invoices where id=$1)", [inv.id]);
  await q("delete from payment_notices where invoice_id=$1", [inv.id]);
  const token = crypto.randomBytes(32).toString("base64url");
  await q("delete from portal_links where label='CODIGO1'");
  await q("insert into portal_links (client_id, token_hash, label, expires_at) values ($1,$2,'CODIGO1', now() + interval '1 day')", [inv.client_id, crypto.createHash("sha256").update(token).digest("hex")]);
  const pages = [];
  for (let i = 0; i < 2; i++) {
    const ctx = await H.ctxFor(b);
    await ctx.addCookies([{ name: "portal_s", value: token, url: H.BASE }]);
    const p = await ctx.newPage();
    await p.goto("/portal");
    const box = p.getByTestId(`ya-pague-${inv.id}`);
    await box.locator("summary").click();
    await box.locator("input[name=amount]").fill("100");
    await box.locator("input[name=reference]").fill("SINPE CODIGO1");
    pages.push(box);
  }
  // Se frena la escritura de avisos (no la lectura): así los dos envíos están «a la vez» de verdad y no por suerte.
  const lock = await H.pool.connect();
  await lock.query("begin");
  await lock.query("lock table payment_notices in exclusive mode");
  for (const box of pages) await box.locator("button").click();
  await sleep(2500);
  await lock.query("commit");
  lock.release();
  await sleep(2500);
  const notices = await q("select 1 from payment_notices where invoice_id=$1 and status='pendiente'", [inv.id]);
  check("dos envíos a la vez dejan UN solo aviso de pago", notices.length === 1, `${notices.length} avisos`);
  await q("delete from payment_notices where invoice_id=$1", [inv.id]);
  await q("delete from portal_links where label='CODIGO1'");
  await q("update matters set portal_shared=$2 where id=$1", [shared.id, shared.portal_shared]);

  // 2. Fechas que no existen
  const ad = await H.login(await H.ctxFor(b), "admin@bufete.local", "Admin-bufete-2026");
  await ad.goto(`/facturas/${inv.id}`);
  const paidBefore = (await q("select 1 from payments where invoice_id=$1", [inv.id])).length;
  await ad.locator("input[name=amount]").first().fill("100");
  await ad.locator("input[name=paidAt]").first().fill("2026-01-31");
  let sent = await sendImpossibleDate(ad, "2026-01-31", "2026-02-31");
  await ad.getByRole("button", { name: /Registrar cobro/ }).click();
  await ad.waitForTimeout(2000);
  check("un cobro del 31 de febrero se rechaza con un aviso (sin error del servidor)", /fecha no es válida/i.test(await ad.locator("body").innerText()) && !(await broke(ad)));
  check("   (la fecha imposible sí llegó al servidor)", sent());
  await ad.unroute("**/*");
  check("   y no se guardó", (await q("select 1 from payments where invoice_id=$1", [inv.id])).length === paidBefore);

  const matter = await one("select id from matters order by id limit 1");
  await ad.goto(`/expedientes/${matter.id}`);
  const data = ad.getByTestId("datos-caso");
  if (!(await data.getAttribute("open").then((v) => v !== null))) await data.locator("summary").click();
  await data.locator("input[name=ingreso]").fill("2025-01-31");
  sent = await sendImpossibleDate(ad, "2025-01-31", "2025-02-31");
  await data.getByRole("button", { name: "Guardar datos" }).click();
  await ad.waitForTimeout(2000);
  check("una fecha de ingreso imposible se rechaza con un aviso", /Revisa las fechas/i.test(await ad.locator("body").innerText()) && !(await broke(ad)));

  check("   (la fecha imposible sí llegó al servidor)", sent());
  await q("update matters set work_started_on=null where id=$1", [matter.id]);

  // 3. Escrituras: folios al revés y números que no caben
  const lu = await H.login(await H.ctxFor(b), "lucia@bufete.local", "demo-bufete-2026");
  const lucia = await one("select id from users where email='lucia@bufete.local'");
  const created = await q("insert into notary_profiles (user_id, full_name) values ($1,'Notaría de prueba') on conflict (user_id) do nothing returning user_id", [lucia.id]);
  await q("delete from deeds where act like 'CODIGO1%'");
  const deed = await one("insert into deeds (notary_id, number, granted_on, act, folio_start, folio_end) values ($1, 7001, current_date, 'CODIGO1 compraventa', 10, 12) returning id", [lucia.id]);
  const save = async (field, value) => {
    await lu.goto(`/notaria/escrituras/${deed.id}`);
    await lu.locator(`input[name=${field}]`).first().fill(value);
    await lu.getByRole("button", { name: "Guardar cambios" }).click();
    await lu.waitForTimeout(2000);
    return lu.locator("body").innerText();
  };
  const t1 = await save("folioEnd", "3");
  check("al editar, un folio final menor que el inicial se rechaza", /folio final no puede ser menor/i.test(t1));
  check("   y la escritura conserva su folio final", (await one("select folio_end from deeds where id=$1", [deed.id])).folio_end === 12);
  const t2 = await save("number", "3000000000");
  check("un número de escritura enorme da un aviso, no un error del servidor", /Número de escritura no válido/i.test(t2) && !(await broke(lu)));
  const t3 = await save("folioStart", "3000000000");
  check("un folio enorme da un aviso, no un error del servidor", /folio no puede pasar/i.test(t3) && !(await broke(lu)));
  await save("folioEnd", "15");
  await waitFor(async () => (await one("select folio_end from deeds where id=$1", [deed.id])).folio_end === 15, 5000);
  check("una edición correcta sí se guarda", (await one("select folio_end from deeds where id=$1", [deed.id])).folio_end === 15);
  await q("delete from deeds where id=$1", [deed.id]);
  if (created.length) await q("delete from notary_profiles where user_id=$1", [lucia.id]);

  await b.close();
  await H.finish();
})();
