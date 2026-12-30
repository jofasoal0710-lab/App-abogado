// Un carácter nulo pegado en el texto de un mensaje del despacho no puede dar error 500 (PostgreSQL no lo admite).
const h = require("./h.cjs");
(async () => {
  const b = await h.launch();
  const c = await h.ctxFor(b);
  const p = await h.login(c, "admin@bufete.local", "Admin-bufete-2026");
  await p.goto("/mensajes");
  const area = p.locator("textarea[name=body]").first();
  const form = p.locator("form").filter({ has: p.locator("textarea[name=body]") }).first();
  const original = await area.inputValue();
  await area.evaluate((el, v) => { el.value = v; }, original + " marca\u0000nula");
  const [res] = await Promise.all([p.waitForResponse((r) => r.request().method() === "POST"), form.getByRole("button", { name: /^Guardar/ }).click()]);
  h.check("guardar no da error 500", res.status() < 500, res.status());
  h.check("se guarda sin el carácter nulo", !!(await h.waitFor(() => h.one("select 1 from message_templates where body like '%marcanula'"), 8000)));
  await h.q("delete from message_templates where body like '%marcanula'");
  await b.close();
  await h.finish();
})();
