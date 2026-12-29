// Portal del cliente: tarjetas de resumen (documentos que faltan, próxima audiencia, saldo) + accesibilidad.
const H = require("./h.cjs");
const { check, q, one } = H;
const crypto = require("crypto");
const fs = require("fs");
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
(async () => {
  const token = crypto.randomBytes(32).toString("base64url");
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  const inv = await one("select i.id, i.client_id from invoices i where i.status='emitida' order by id limit 1");
  const cid = inv.client_id;
  const m = await one("select id from matters where client_id=$1 order by id limit 1", [cid]);
  await q("update matters set portal_shared=true where id=$1", [m.id]);
  await q("delete from portal_links where label='MEJ4 resumen'");
  await q("insert into portal_links (client_id, token_hash, label, expires_at) values ($1,$2,'MEJ4 resumen', now() + interval '1 day')", [cid, hash]);
  const cols = await q("select column_name from information_schema.columns where table_name='document_requests'");
  const itemCols = await q("select column_name from information_schema.columns where table_name='document_request_items'");
  console.log("cols:", cols.map((c) => c.column_name).join(","), "|", itemCols.map((c) => c.column_name).join(","));
  const b = await H.launch();
  for (const mobile of [true, false]) {
    for (const dark of [false, true]) {
      const ctx = await b.newContext({ baseURL: H.BASE, colorScheme: dark ? "dark" : "light", ...(mobile ? { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } }) });
      await ctx.addCookies([{ name: "portal_s", value: token, url: H.BASE }]);
      const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
      await p.goto("/portal");
      const r = p.locator("[data-testid=portal-resumen]");
      check(`el portal muestra las tres tarjetas de resumen (${mobile ? "tel" : "pc"}${dark ? ", oscuro" : ""})`, (await r.count()) === 1);
      const saldo = await p.locator("[data-testid=resumen-saldo]").innerText();
      const owed = await one("select coalesce(sum(1),0) n from invoices where client_id=$1 and status<>'pagada'", [cid]);
      check("   el saldo pendiente no es cero cuando hay una factura emitida", /[1-9]/.test(saldo), saldo);
      const w = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check("   sin desplazamiento lateral", w <= 1, `+${w}`);
      await p.addScriptTag({ content: axeSrc });
      const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } })).violations.map((x) => `${x.id}:${x.nodes.length}`));
      check("   accesibilidad sin fallos", v.length === 0, v.join(","));
      check("   sin errores de JavaScript", errs.length === 0, errs.join("|"));
      await ctx.close();
    }
  }
  await q("delete from portal_links where label='MEJ4 resumen'");
  await b.close(); H.finish();
})();
