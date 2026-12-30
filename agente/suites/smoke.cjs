const H = require("./h.cjs");
const { check } = H;
(async () => {
  const b = await H.launch();
  for (const [em, pw] of [["admin@bufete.local", "Admin-bufete-2026"], ["lucia@bufete.local", "demo-bufete-2026"], ["marcos@bufete.local", "demo-bufete-2026"]]) {
    const p = await H.login(await H.ctxFor(b), em, pw);
    const errs = []; p.on("pageerror", (e) => errs.push(e.message));
    for (const r of ["/", "/expedientes", "/expedientes/1", "/expedientes/2", "/expedientes/2/video", "/expedientes/2?tab=agenda", "/agenda", "/clientes", "/horas", "/facturas", "/herramientas", "/normativa", "/documentos", "/ayuda", "/hoy", "/pendientes", "/equipo", "/seguridad"]) {
      const res = await p.goto(r);
      const st = res?.status() ?? 0;
      check(`${em.split("@")[0]} ${r} responde sin error`, st < 400 && !/Application error|Internal Server Error/.test(await p.locator("body").innerText().catch(() => "")), String(st));
    }
    check(`${em.split("@")[0]}: sin errores de JavaScript`, errs.length === 0, errs.join("|"));
  }
  await b.close(); H.finish();
})();
