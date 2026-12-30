// Mejoras de uso del agente visual: tablas sin palabras partidas, primer plazo tras crear el expediente
// y atajo para crear el cliente desde «Nuevo expediente». Uso: node ux.cjs
const H = require("./h.cjs");
const { check } = H;
// Palabras (o montos) de las celdas que quedan repartidas en dos líneas.
const partidas = () => {
  const malas = [];
  for (const cell of document.querySelectorAll("main .table td, main .table th")) {
    const w = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      for (const m of n.textContent.matchAll(/[A-Za-zÁÉÍÓÚÑáéíóúñ0-9₡$.,]+/g)) {
        const r = document.createRange();
        r.setStart(n, m.index);
        r.setEnd(n, m.index + m[0].length);
        if (new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1) malas.push(m[0]);
      }
    }
  }
  return malas;
};
(async () => {
  const b = await H.launch();
  const tel = await H.ctxFor(b, { viewport: { width: 390, height: 800 } });
  const p = await H.login(tel, "lucia@bufete.local", "demo-bufete-2026");
  for (const url of ["/clientes", "/expedientes", "/facturas", "/horas"]) {
    await p.goto(url);
    const malas = await p.evaluate(partidas);
    check(`teléfono ${url}: ninguna palabra partida en la tabla`, malas.length === 0, malas.slice(0, 5).join(" | "));
    check(`teléfono ${url}: la página no se desplaza de lado`, await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  }
  await tel.close();

  const esc = await H.ctxFor(b, { viewport: { width: 1366, height: 820 } });
  const e = await H.login(esc, "lucia@bufete.local", "demo-bufete-2026");
  await e.goto("/horas");
  const h = await e.evaluate(partidas);
  check("escritorio /horas: el total no se parte en dos líneas", !h.some((x) => x.includes("₡")), h.join(" | "));

  await e.goto("/expedientes/nuevo");
  check("nuevo expediente: enlace para crear el cliente", (await e.getAttribute("[data-testid=crear-cliente]", "href")) === "/clientes/nuevo");
  const titulo = "Prueba UX primer plazo";
  await e.fill("input[name=title]", titulo);
  await e.selectOption("select[name=clientId]", { index: 1 });
  await e.click("text=Guardar expediente");
  await e.waitForURL(/nuevo=1/);
  const id = e.url().match(/expedientes\/(\d+)/)[1];
  await e.click("[data-testid=primer-plazo]");
  await e.waitForURL(/agenda\/nuevo/);
  check("primer plazo: el expediente llega elegido", (await e.inputValue("select[name=matterId]")) === id);
  await H.q("delete from matters where id=$1 and title=$2", [id, titulo]).catch(() => {});
  await b.close();
  await H.finish();
})().catch(async (err) => { console.error(err); await H.finish(1); });
