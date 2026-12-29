const H = require("./h.cjs");
const { check, q, fs } = H;
const axeSrc = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
(async () => {
  const b = await H.launch();
  for (const [mode, palette] of [["dark", "azul"], ["dark", "morado"], ["light", "morado"]]) {
    await q(`update users set theme_mode='${mode}', theme_palette='${palette}' where email='lucia@bufete.local'`);
    for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 800 }]) {
      const c = await H.ctxFor(b, { viewport: vp }); const p = await H.login(c, "lucia@bufete.local", "demo-bufete-2026");
      for (const url of ["/", "/hoy", "/expedientes/1", "/expedientes", "/expedientes?vista=tarjetas", "/expedientes?q=zzzzz"]) {
        await p.goto(url); await p.waitForTimeout(1400);
        await p.addScriptTag({ content: axeSrc });
        const r = await p.evaluate(async () => (await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } })).violations.map((v) => `${v.id}:${v.nodes.length}:${(v.nodes[0].target || []).join(" ").slice(0, 70)}`));
        const over = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
        check(`${mode}/${palette} ${vp.width}px ${url}: sin errores de accesibilidad ni desborde`, r.length === 0 && !over, r.join(" | ") + (over ? " DESBORDE" : ""));
      }
      await c.close();
    }
  }
  await q("update users set theme_mode=null, theme_palette=null where email='lucia@bufete.local'");
  H.finish();
})().catch((e) => { console.error(e); process.exit(1); });
