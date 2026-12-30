// Análisis de demandas y contestación (pantalla «Contestar demanda»): pega demandas ficticias de distintos tipos,
// comprueba lo que se reconoce, lo que se avisa y que se puede generar el escrito. Es la base de las pruebas del agente de derecho.
const H = require("./h.cjs");
const { check, q, one, waitFor } = H;
const LU = ["admin@bufete.local", "Admin-bufete-2026"]; // el expediente 3 lo lleva la administradora
const DEMANDAS = {
  laboral: `JUZGADO DE TRABAJO DEL SEGUNDO CIRCUITO JUDICIAL DE SAN JOSÉ
Proceso ordinario laboral. Actora: María Solís Vega. Demandada: INDUSTRIAS BETA S.A.
HECHOS
PRIMERO: La actora laboró del 1 de marzo de 2019 al 15 de febrero de 2026 con un salario mensual de ₡650.000.
SEGUNDO: Fue despedida sin responsabilidad patronal y sin que mediara causa alguna.
PRETENSIONES
1. Que se condene a la demandada al pago de preaviso, cesantía, vacaciones y aguinaldo.
2. Que se condene a la demandada al pago de ambas costas.
FUNDAMENTO
Código de Trabajo, artículos 28, 29 y 153.
PRUEBA
Testimonial: Juan Pérez Mora. Documental: planillas de la Caja.
ESTIMACIÓN: ₡12.000.000.
San José, 5 de mayo de 2026.`,
  monitorio: `JUZGADO CIVIL DE MENOR CUANTÍA DE SAN JOSÉ
Expediente 26-001234-0180-CI
PROCESO MONITORIO DINERARIO
ACTOR: COMERCIAL ALFA S.A., cédula jurídica 3-101-111111. DEMANDADO: Pedro Mora Rojas, cédula 1-1111-1111.
HECHOS
1. El demandado firmó una letra de cambio por ₡2.500.000 el 10 de enero de 2026 con vencimiento el 10 de abril de 2026.
2. A la fecha no ha pagado.
PRETENSIONES
1. Que se condene al demandado a pagar ₡2.500.000 de principal.
2. Intereses legales y ambas costas.
FUNDAMENTO DE DERECHO
Artículos 111.1 y 111.2 del Código Procesal Civil.
PRUEBA
Documental: letra de cambio original.
ESTIMACIÓN: ₡2.500.000.
San José, 5 de mayo de 2026.`,
  desordenada: `Señor Juez. Yo, Ana Quesada, mayor, vecina de Cartago, demando a Carlos Jiménez porque en el año 2024 firmamos un contrato de venta de una finca, yo pagué ochenta mil dólares de prima y él nunca me entregó la propiedad ni me devolvió el dinero, así que pido que se declare resuelto el contrato y se le condene a devolverme lo pagado más los daños y perjuicios. Mi prueba es el contrato y dos testigos.`,
};
(async () => {
  const b = await H.launch();
  const errs = []; const watch = (p) => p.on("pageerror", (e) => errs.push(e.message));
  const ctx = await H.ctxFor(b, { viewport: { width: 1280, height: 900 } });
  const p = await H.login(ctx, LU[0], LU[1]); watch(p);
  await q("delete from demand_analyses where matter_id=3").catch(() => {});

  const analizar = async (texto) => {
    await p.goto("/expedientes/3/contestar"); await p.waitForLoadState("networkidle").catch(() => {});
    const det = p.locator("details summary").first(); if (await det.count()) await det.click().catch(() => {});
    await p.fill("textarea[name=text]", texto);
    await p.locator("button:has-text('Analizar')").first().click();
    await p.waitForURL(/\/contestar\/\d+/, { timeout: 30000 }).catch(() => {});
    await p.waitForLoadState("networkidle").catch(() => {});
    return p.url();
  };

  console.log("-- demanda laboral");
  const u1 = await analizar(DEMANDAS.laboral);
  check("se abre el análisis de la demanda", /\/contestar\/\d+/.test(u1), u1);
  let body = await p.locator("body").innerText();
  check("reconoce el proceso laboral y el plazo para contestar", /laboral/i.test(body) && /10\s*d[ií]as|diez d[ií]as/i.test(body), body.slice(0, 80));
  check("muestra a las dos partes", /Mar[ií]a Sol[ií]s Vega/.test(body) && /INDUSTRIAS BETA/i.test(body));
  check("lista los hechos numerados", (await p.locator("[id^=hecho-]").count()) === 2, String(await p.locator("[id^=hecho-]").count()));
  check("lista las pretensiones", (await p.locator("[data-testid^=pretension-]").count()) === 2);
  check("cita el Código de Trabajo", /C[oó]digo de Trabajo/.test(body));

  console.log("-- demanda monitoria");
  const u2 = await analizar(DEMANDAS.monitorio);
  body = await p.locator("body").innerText();
  check("reconoce el proceso monitorio", /monitorio/i.test(body));
  check("detecta el número de expediente", /26-001234-0180-CI/.test(body));
  check("detecta a las partes con su identificación", /COMERCIAL ALFA/i.test(body) && /Pedro Mora Rojas/.test(body));

  console.log("-- demanda mal formada");
  const u3 = await analizar(DEMANDAS.desordenada);
  body = await p.locator("body").innerText();
  check("con un escrito sin estructura, la pantalla lo dice y no inventa hechos", /\/contestar\/\d+/.test(u3) && (await p.locator("[id^=hecho-]").count()) <= 1 && /No encontr[eé]|revis|no se (reconoci|encontr)|sin (hechos|estructura)/i.test(body), `${u3} · ${await p.locator("[id^=hecho-]").count()} hechos · ${body.replace(/\s+/g, " ").slice(100, 400)}`);

  console.log("-- pensión alimentaria");
  await analizar("JUZGADO DE PENSIONES ALIMENTARIAS DE CARTAGO\nDEMANDA DE PENSIÓN ALIMENTARIA\nHECHOS\n1. Nació nuestro hijo el 5 de enero de 2019.\n2. El demandado no aporta lo suficiente para los gastos de alimentación, vestido, escuela y salud del menor desde enero de 2025.\nPRETENSIONES\n1. Que se fije una pensión alimentaria de ₡250.000 mensuales, más aguinaldo y salario escolar.\nPRUEBA\nCertificación de nacimiento del menor.");
  body = await p.locator("body").innerText();
  check("pensión alimentaria: 5 días desde la sentencia anticipada (CPF art. 271)", /CPF art\. 271/.test(body) && /notificaci[oó]n de la sentencia anticipada/i.test(body) && !/CPF art\. 223/.test(body));

  check("sin errores de JavaScript", errs.length === 0, errs.slice(0, 3).join(" | "));
  await b.close(); H.finish();
})().catch((e) => { console.error(e); process.exit(1); });
