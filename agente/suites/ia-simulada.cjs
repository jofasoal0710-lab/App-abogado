// «Mejorar con IA»: se prueba contra una API SIMULADA (nunca se llama a la real). Comprueba que el botón solo existe si la IA está activada,
// que lo enviado no lleva nombres de las partes, que la propuesta es un borrador aparte y que se puede reemplazar, agregar o descartar.
const http = require("http");
const H = require("./h.cjs");
const { check, q, one, sleep, waitFor } = H;
const LU = ["lucia@bufete.local", "demo-bufete-2026"];
(async () => {
  const received = [];
  const fake = http.createServer((req, res) => {
    let body = ""; req.on("data", (c) => (body += c));
    req.on("end", () => {
      received.push({ headers: req.headers, body });
      let lines = [];
      try { lines = JSON.parse(JSON.parse(body).messages[0].content.split("\n").slice(3).join("\n").replace(/^Ideas base \(\d+\):\n?/, "") || "[]"); } catch { /* ver abajo */ }
      const m = /Ideas base \((\d+)\):\n(\[[\s\S]*\])/.exec(JSON.parse(body).messages[0].content);
      const ideas = m ? JSON.parse(m[2]) : lines;
      const out = ideas.map((x, i) => `Por su parte, ${x.replace(/\.$/, "")}, hecho que consta en el expediente (redacción ${i + 1}).`);
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(out) }] }));
    });
  });
  await new Promise((r) => fake.listen(8444, r));
  const b = await H.launch();
  const ctx = await H.ctxFor(b, { viewport: { width: 1280, height: 900 } });
  const p = await H.login(ctx, ...LU);
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  if (!process.env.IA_SIMULADA) {
    await p.goto("/formularios/demanda-divorcio?expediente=1"); await p.waitForLoadState("networkidle").catch(() => {});
    check("con la IA apagada no aparece el botón «Mejorar con IA»", (await p.locator("[data-testid=ia-hechos]").count()) === 0 && !/Mejorar con IA/.test(await p.locator("main").innerText()));
    check("ni se llama a ninguna API", received.length === 0);
    fake.close(); await b.close(); await H.finish(); return;
  }
  await p.close();

  const p2 = await ctx.newPage(); p2.on("pageerror", (e) => errs.push(e.message));
  await p2.goto("/formularios/demanda-divorcio?expediente=1"); await p2.waitForLoadState("networkidle").catch(() => {});
  check("con la IA activada aparece en los hechos", (await p2.locator("[data-testid=ia-hechos] button").count()) === 1);
  check("y explica que los nombres no salen de la app", /nombres de las partes no salen/i.test(await p2.locator("[data-testid=ia-hechos]").innerText()));
  await p2.fill("textarea[name=f_hechos]", "Ana Patricia Carrillo Miranda trabajó para la empresa desde 2015\nsu cédula 6-0186-0192 y su correo ana@correo.cr constan en la oficina");
  await p2.locator("[data-testid=ia-hechos] button").click();
  await p2.locator("[data-testid=ia-propuesta]").waitFor({ timeout: 15000 });
  const prop = await p2.locator("[data-testid=ia-propuesta]").innerText();
  check("muestra una propuesta como borrador con una redacción por idea", /borrador/i.test(prop) && (await p2.locator("[data-testid=ia-propuesta] li").count()) === 2, prop.slice(0, 120));
  check("lo que se envió NO lleva la cédula ni el correo", received.length === 1 && !/6-0186|ana@correo/.test(received[0].body), received[0] && received[0].body.slice(0, 200));
  check("la clave viaja en el encabezado y no en el texto", received[0].headers["x-api-key"] === "sk-prueba-simulada" && !received[0].body.includes("sk-prueba"));
  check("la propuesta trae los datos restaurados (sin marcas)", !/\[(PARTE|DATO)_/.test(prop) && /6-0186-0192/.test(prop));
  check("el texto original sigue intacto hasta decidir", /trabajó para la empresa desde 2015/.test(await p2.inputValue("textarea[name=f_hechos]")) && !/redacción 1/.test(await p2.inputValue("textarea[name=f_hechos]")));
  await p2.locator("[data-testid=ia-propuesta] button:has-text('Agregar al final')").click();
  const v1 = await p2.inputValue("textarea[name=f_hechos]");
  check("«Agregar al final» conserva lo escrito y suma la propuesta", /trabajó para la empresa desde 2015/.test(v1) && /redacción 2/.test(v1) && (await p2.locator("[data-testid=ia-propuesta]").count()) === 0, v1.slice(0, 80));
  await p2.fill("textarea[name=f_hechos]", "Se casaron en 1979\nSe separaron en 2009");
  await p2.locator("[data-testid=ia-hechos] button").click();
  await p2.locator("[data-testid=ia-propuesta]").waitFor({ timeout: 15000 });
  await p2.locator("[data-testid=ia-propuesta] button:has-text('Reemplazar mi texto')").click();
  const v2 = await p2.inputValue("textarea[name=f_hechos]");
  check("«Reemplazar mi texto» cambia todo por la propuesta", /redacción 1/.test(v2) && !/^Se casaron en 1979$/m.test(v2));
  await p2.fill("textarea[name=f_hechos]", "Una idea");
  await p2.locator("[data-testid=ia-hechos] button").click();
  await p2.locator("[data-testid=ia-propuesta]").waitFor({ timeout: 15000 });
  await p2.locator("[data-testid=ia-propuesta] button:has-text('Descartar')").click();
  check("«Descartar» no toca el texto", (await p2.inputValue("textarea[name=f_hechos]")) === "Una idea");
  await p2.fill("textarea[name=f_hechos]", "   ");
  await p2.locator("[data-testid=ia-hechos] button").click();
  await p2.locator("[data-testid=ia-hechos] [role=alert]").waitFor({ timeout: 8000 });
  check("sin ideas escritas explica qué hacer y no llama a la IA", /Escribe primero las ideas/.test(await p2.locator("[data-testid=ia-hechos] [role=alert]").innerText()) && received.length === 3, String(received.length));
  check("el campo de testigos no ofrece IA (lleva nombres y cédulas)", (await p2.locator("[data-testid=ia-pruebaTestimonial]").count()) === 0);
  check("sin errores de JavaScript", errs.length === 0, errs.join("|"));
  fake.close(); await b.close(); await H.finish();
})().catch(async (e) => { console.error(e); await H.finish(1); });
