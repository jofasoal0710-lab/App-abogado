// Toma capturas de las pantallas principales con los tres roles, en escritorio y teléfono, claro y oscuro,
// para que el agente de mejoras las MIRE. Salida: /tmp/agente/capturas/<rol>-<vista>-<tema>/<pantalla>.png
// Uso: node capturas.cjs [rol=admin] [tema=claro|oscuro|ambos]
const H = require("./h.cjs");
const { fs } = H;
const rol = process.argv[2] || "admin";
const temas = process.argv[3] === "oscuro" ? ["oscuro"] : process.argv[3] === "claro" ? ["claro"] : ["claro", "oscuro"];
const CRED = { admin: ["admin@bufete.local", "Admin-bufete-2026"], abogada: ["lucia@bufete.local", "demo-bufete-2026"], asistente: ["marcos@bufete.local", "demo-bufete-2026"] }[rol];
const PANTALLAS = [["panel", "/"], ["mi-dia", "/hoy"], ["semana", "/semana"], ["expedientes", "/expedientes"], ["expediente", "/expedientes/1"], ["expediente-agenda", "/expedientes/1?tab=agenda"], ["agenda", "/agenda"], ["clientes", "/clientes"], ["cliente", "/clientes/1"], ["horas", "/horas"], ["facturas", "/facturas"], ["factura", "/facturas/2"], ["documentos", "/documentos"], ["herramientas", "/herramientas"], ["normativa", "/normativa"], ["citas-video", "/expedientes/1/video"], ["ayuda", "/ayuda"]];
(async () => {
  const b = await H.launch();
  for (const [vista, vp] of [["escritorio", { width: 1366, height: 820 }], ["telefono", { width: 390, height: 800 }]]) {
    for (const tema of temas) {
      const ctx = await H.ctxFor(b, { viewport: vp, deviceScaleFactor: 1, colorScheme: tema === "oscuro" ? "dark" : "light" });
      const p = await H.login(ctx, CRED[0], CRED[1]);
      if (tema === "oscuro") await H.q("update users set theme_mode='dark' where email=$1", [CRED[0]]).catch(() => {});
      const dir = `/tmp/agente/capturas/${rol}-${vista}-${tema}`;
      fs.mkdirSync(dir, { recursive: true });
      for (const [nombre, url] of PANTALLAS) {
        try { await p.goto(url, { timeout: 20000 }); await p.waitForTimeout(900); await p.screenshot({ path: `${dir}/${nombre}.png`, fullPage: false }); } catch (e) { console.log("no se pudo", url, e.message.slice(0, 80)); }
      }
      await ctx.close();
    }
  }
  await b.close();
  console.log("Capturas en /tmp/agente/capturas/");
  await H.pool.end();
})();
