// Red lenta: la oferta y la respuesta tardan más que los candidatos ICE en llegar al servidor.
const H = require("./h.cjs");
const { check, q, one, waitFor, sleep } = H;
const DELAY = Number(process.env.DELAY ?? 1500);
const attr = (p, sel, a) => p.locator(sel).first().getAttribute(a).catch(() => null);
(async () => {
  await q("delete from video_rooms");
  const b = await H.launch();
  const hc = await H.ctxFor(b), gc = await H.ctxFor(b);
  const host = await H.login(hc, "lucia@bufete.local", "demo-bufete-2026");
  await host.goto("/expedientes/3/video");
  await host.fill("[data-testid=nueva-cita] input[name=title]", "Red lenta");
  await host.click("[data-testid=nueva-cita] button");
  const link = await host.locator("[data-testid=enlace-cita-url]").inputValue();
  const id = (await one("select id from video_rooms order by id desc limit 1")).id;
  // Retrasa solo las peticiones que llevan una oferta o una respuesta (los candidatos pasan rápido).
  for (const ctx of [hc, gc]) await ctx.route(/\/api\/video\/\d+\/senal$/, async (route) => {
    const req = route.request();
    if (req.method() === "POST" && /"kind":"(offer|answer)"/.test(req.postData() ?? "")) await sleep(DELAY);
    await route.continue();
  });
  const guest = await gc.newPage(); await guest.goto(link); await guest.waitForURL(/\/cita$/);
  await host.goto(`/video/${id}`); await host.click("[data-testid=entrar-sala]"); await host.locator("[data-testid=cita-sala]").waitFor();
  await guest.fill("[data-testid=nombre-cliente]", "Cliente Lento"); await guest.click("[data-testid=entrar-sala]");
  const ok = await waitFor(async () => (await attr(host, "[data-testid=cita-sala]", "data-conn")) === "connected" && (await attr(guest, "[data-testid=cita-sala]", "data-conn")) === "connected", 40000);
  check(`conectan aunque la oferta y la respuesta tarden ${DELAY} ms más que los candidatos`, ok, `${await attr(host, "[data-testid=cita-sala]", "data-conn")}/${await attr(guest, "[data-testid=cita-sala]", "data-conn")}`);
  const sg = await q("select side, kind, count(*)::int c from video_signals where room_id=$1 group by 1,2 order by 1,2", [id]); console.log("señales en la base:", JSON.stringify(sg)); const n = (side) => sg.filter((x) => x.side === side && x.kind === "ice").reduce((a, x) => a + x.c, 0); check("los candidatos de red de los dos lados llegaron al servidor (no los borró la oferta tardía)", n("host") > 0 && n("guest") > 0, `abogada ${n("host")}, cliente ${n("guest")}`); await b.close(); await H.finish();
})().catch(async (e) => { console.error(e); H.check("terminó sin excepciones", false, e.message); await H.finish(1); });
