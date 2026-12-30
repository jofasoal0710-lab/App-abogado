import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { answerReview, analyzeDemand, answerValues, defensesFor, detectFiledOn, detectParties, factsRef, findPossibleCitations, petitoria, detectProcess, emptyAnswers, findAmounts, findCitations, findDates, headingOf, observations, PROCESSES, parseMoney, sameParty, sanitizeAnswers, splitItems } from "../src/lib/demand-analysis";

const laboral = readFileSync(new URL("./fixtures/demanda-laboral.txt", import.meta.url), "utf8");

describe("demanda laboral de ejemplo", () => {
  const a = analyzeDemand(laboral);
  it("reconoce el proceso, el juzgado y el expediente judicial", () => {
    expect(a.process).toBe("laboral");
    expect(a.court).toMatch(/JUZGADO DE TRABAJO DEL PRIMER CIRCUITO/);
    expect(a.caseNumber).toBe("26-001234-0166-LA");
  });
  it("identifica a las partes", () => {
    expect(a.plaintiffs).toEqual(["María Fernanda Solano Rojas"]);
    expect(a.defendants[0]).toBe("Inversiones Gastronómicas del Valle S.A.");
  });
  it("separa los cinco hechos, cuatro pretensiones y tres pruebas", () => {
    expect(a.facts.map((f) => f.n)).toEqual([1, 2, 3, 4, 5]);
    expect(a.facts[0].text).toMatch(/^Ingresé a laborar/);
    expect(a.facts[3].text).toMatch(/despedida verbalmente/);
    expect(a.claims).toHaveLength(4);
    expect(a.evidence.map((e) => e.kind)).toEqual(["documental", "testimonial", "declaracion_parte"]);
  });
  it("montos, estimación y fechas", () => {
    expect(a.estimate?.value).toBe(2_550_000);
    expect(a.claimAmounts.map((x) => x.value)).toEqual([450_000, 2_100_000]);
    expect(a.dates).toEqual(["2019-02-03", "2025-08-15"]);
  });
  it("leyes citadas, agrupadas por ley", () => {
    const ct = a.citations.find((c) => c.normKey === "ley-2");
    expect(ct?.articles).toEqual(["28", "29", "30", "153", "9999"]);
    expect(a.citations.find((c) => c.normKey === "constitucion")?.articles).toEqual(["56"]);
  });
  it("observaciones: plazo, hecho compuesto, despido, prescripción y cita inexistente", () => {
    const obs = observations(a, { clientName: "Inversiones Gastronómicas del Valle, Sociedad Anónima", today: "2026-11-25", missingArticles: [{ law: "Código de Trabajo", articles: ["9999"] }] });
    const all = obs.map((o) => o.text).join("\n");
    expect(all).toMatch(/10 días hábiles/);
    expect(obs.find((o) => o.ref === "Código de Trabajo art. 497")).toBeTruthy();
    expect(all).toMatch(/carta de despido/);
    expect(all).toMatch(/hace 7 años/);
    expect(all).toMatch(/art\. 9999 del Código de Trabajo/);
    expect(all).not.toMatch(/aparece como parte ACTORA/);
  });
  it("avisa si nuestro cliente es el actor", () => {
    const obs = observations(a, { clientName: "María Solano Rojas", today: "2026-11-25" });
    expect(obs[0].level === "info" && obs.some((o) => /parte ACTORA/.test(o.text))).toBe(true);
  });
  it("genera los valores de la contestación en el orden de los hechos", () => {
    const ans = sanitizeAnswers(
      {
        facts: { "1": { a: "variantes", why: "Ingresó el 3 de marzo de 2019, no en febrero" }, "3": { a: "admito" }, "4": { a: "rechazo", why: "Renunció voluntariamente, según su carta del 14 de agosto" }, "99": { a: "admito" } },
        claims: { "4": { allanamiento: false, why: "No procede la condena en costas" } },
        defenses: { prescripcion: { on: true, why: "Ha transcurrido el plazo" }, inventada: { on: true } },
        ownEvidence: "Carta de renuncia",
        process: "laboral",
      },
      a,
    );
    expect(Object.keys(ans.facts)).toEqual(["1", "3", "4"]);
    const v = answerValues(a, ans);
    const hechos = v.hechos.split("\n");
    expect(hechos).toHaveLength(5);
    expect(hechos[0]).toBe("Lo admito con variantes o rectificaciones: Ingresó el 3 de marzo de 2019, no en febrero.");
    expect(hechos[1]).toMatch(/PENDIENTE/);
    expect(hechos[2]).toBe("Lo admito como cierto.");
    expect(hechos[3]).toMatch(/^Lo rechazo por inexacto: Renunció/);
    expect(v.excepciones).toBe("Excepción de prescripción (CT art. 504): Ha transcurrido el plazo.");
    expect(v.pretensiones.split("\n")[3]).toBe("Me opongo a la pretensión 4: No procede la condena en costas.");
    expect(v.tipoProceso).toBe("Ordinario laboral");
  });
});

describe("piezas", () => {
  it("títulos de sección con distintos formatos", () => {
    expect(headingOf("III.- HECHOS:")).toBe("hechos");
    expect(headingOf("Hechos:")).toBe("hechos");
    expect(headingOf("RELACIÓN DE HECHOS")).toBe("hechos");
    expect(headingOf("PETITORIA")).toBe("pretensiones");
    expect(headingOf("FUNDAMENTOS DE DERECHO")).toBe("fundamentos");
    expect(headingOf("OFRECIMIENTO DE PRUEBA")).toBe("prueba");
    expect(headingOf("Los hechos ocurrieron así y por eso demando")).toBeNull();
  });
  it("enumeraciones: 1.-, Hecho segundo:, a), y párrafos sin numerar", () => {
    expect(splitItems("1.- Uno es esto.\n2.- Dos es aquello\nque sigue.\n3) Tres.")).toEqual(["Uno es esto.", "Dos es aquello que sigue.", "Tres."]);
    expect(splitItems("Hecho primero: El contrato se firmó.\nHecho segundo: No pagó.")).toEqual(["El contrato se firmó.", "No pagó."]);
    expect(splitItems("Un párrafo largo de hechos sin número.\n\nOtro párrafo distinto con más texto.")).toHaveLength(2);
  });
  it("un número decimal o un año al inicio no es una marca", () => {
    expect(splitItems("1. Primero.\n2024 fue el año en que pasó.\n2. Segundo.")).toEqual(["Primero. 2024 fue el año en que pasó.", "Segundo."]);
  });
  it("montos en formato costarricense y en dólares", () => {
    expect(parseMoney("₡1.250.000,00")).toBe(1_250_000);
    expect(parseMoney("₡ 350 000")).toBe(350_000);
    expect(parseMoney("$3,500.50")).toBe(3500.5);
    expect(findAmounts("pagar ₡450.000,00 y US$1,200.00").map((x) => x.currency)).toEqual(["CRC", "USD"]);
  });
  it("fechas en letras y numéricas", () => {
    expect(findDates("el 5 de setiembre de 2024 y el 01/02/2023")).toEqual(["2023-02-01", "2024-09-05"]);
  });
  it("citas: abreviaturas, rangos y leyes por número", () => {
    expect(findCitations("art. 35 del CPC")[0]).toMatchObject({ normKey: "ley-9342", articles: ["35"] });
    expect(findCitations("artículos 31 al 33 de la Ley N.º 7527")[0]).toMatchObject({ normKey: "ley-7527", articles: ["31", "32", "33"] });
    expect(findCitations("numeral 1045 del Código Civil")[0]).toMatchObject({ normKey: "ley-63", articles: ["1045"] });
  });
  it("tipo de proceso", () => {
    expect(detectProcess("PROCESO MONITORIO DINERARIO").kind).toBe("monitorio");
    expect(detectProcess("Demanda de divorcio por causal").kind).toBe("familia");
    expect(detectProcess("Proceso sumario de desahucio").kind).toBe("sumario_civil");
    expect(detectProcess("Proceso ordinario civil de daños").kind).toBe("ordinario_civil");
  });
  it("excepciones procesales civiles: solo las cinco del art. 37.3 CPC", () => {
    expect(defensesFor("ordinario_civil").filter((d) => d.kind === "procesal")).toHaveLength(5);
    expect(defensesFor("laboral").filter((d) => d.kind === "procesal").map((d) => d.ref)).toEqual(["CT art. 437", "CT art. 440"]);
  });
  it("misma parte con o sin «S.A.» y tildes", () => {
    expect(sameParty("Inversiones del Valle S.A.", "INVERSIONES DEL VALLE SOCIEDAD ANONIMA")).toBe(true);
    expect(sameParty("Ana Mora", "Juan Mora")).toBe(false);
  });
  it("respuestas vacías: todo pendiente", () => {
    const a = analyzeDemand(laboral);
    expect(answerValues(a, emptyAnswers()).hechos.split("\n").every((l) => /PENDIENTE/.test(l))).toBe(true);
  });
});

describe("demandas con formato menos habitual (revisión jurídica)", () => {
  const laboral = `JUZGADO DE TRABAJO DEL SEGUNDO CIRCUITO JUDICIAL DE SAN JOSÉ
Proceso ordinario laboral. Actora: María Solís Vega. Demandada: INDUSTRIAS BETA S.A.
HECHOS
PRIMERO: La actora laboró del 1 de marzo de 2019 al 15 de febrero de 2026.
PRETENSIONES
Se condene a la demandada al pago de preaviso, cesantía y vacaciones, y ambas costas.
FUNDAMENTO
Código de Trabajo, artículos 28, 29 y 153.
PRUEBA
Testimonial: Juan Pérez. Documental: planillas.
Estimo la demanda en ₡12.000.000.`;
  it("separa actora y demandada aunque estén en la misma línea", () => {
    const a = analyzeDemand(laboral);
    expect(a.plaintiffs).toEqual(["María Solís Vega"]);
    expect(a.defendants).toEqual(["INDUSTRIAS BETA S.A."]);
  });
  it("reconoce «FUNDAMENTO» solo como título y no lo mezcla con las pretensiones", () => {
    const a = analyzeDemand(laboral);
    expect(a.sections).toContain("fundamentos");
    expect(a.claims).toHaveLength(1);
  });
  it("lee la ley antes del artículo: «Código de Trabajo, artículos 28, 29 y 153»", () => {
    const a = analyzeDemand(laboral);
    expect(a.citations.find((c) => c.normKey === "ley-2")?.articles).toEqual(["28", "29", "153"]);
  });
  it("la estimación con puntos de miles no se corta y «Testimonial» no cuenta como «Estimo»", () => {
    const a = analyzeDemand(laboral);
    expect(a.estimate?.value).toBe(12000000);
  });
});

describe("pensión alimentaria: oposición a la sentencia anticipada, no contestación en 8 días (CPF arts. 269-271)", () => {
  it("la demanda de pensión tiene su propio proceso, con 5 días", () => {
    const a = analyzeDemand("JUZGADO DE PENSIONES ALIMENTARIAS DE CARTAGO\nDEMANDA DE PENSIÓN ALIMENTARIA\n\nHECHOS:\n1. Nació nuestro hijo.\n2. El demandado no aporta lo suficiente.");
    expect(a.process).toBe("alimentos");
    expect(PROCESSES.alimentos).toMatchObject({ days: 5, ref: "CPF art. 271" });
    expect(observations(a, { today: "2026-12-30" })[0].text).toMatch(/5 días hábiles para oponerse a la sentencia anticipada/);
  });
  it("un divorcio que además pide pensión sigue siendo resolutivo familiar", () => {
    expect(detectProcess("JUZGADO DE FAMILIA\nDemanda de divorcio. Se pide fijar la pensión alimentaria.").kind).toBe("familia");
  });
});

describe("monitorio: solo las causales de oposición que admite la ley (CPC arts. 111.4 y 112.3)", () => {
  it("no ofrece falta de derecho, legitimación, caducidad ni las demás del ordinario", () => {
    const keys = defensesFor("monitorio").filter((d) => d.kind === "material").map((d) => d.key);
    expect(keys).toEqual(["falsedad_documento", "falta_exigibilidad", "inexistencia_renta", "falta_vencimiento", "pago", "prescripcion"]);
    expect(defensesFor("monitorio").filter((d) => d.kind === "procesal")).toHaveLength(5);
    expect(defensesFor("ordinario_civil").map((d) => d.key)).toContain("falta_derecho");
  });
});

describe("familia: excepciones del Código Procesal de Familia, no del civil", () => {
  it("prescripción, caducidad, transacción y cosa juzgada son procesales (CPF art. 224)", () => {
    const list = defensesFor("familia");
    for (const k of ["prescripcion", "caducidad", "transaccion", "cosa_juzgada", "falta_capacidad"]) expect(list.find((d) => d.key === k)).toMatchObject({ kind: "procesal", ref: "CPF art. 224" });
    expect(new Set(list.map((d) => d.key)).size).toBe(list.length);
    expect([...list, ...defensesFor("alimentos")].some((d) => /\bCPC\b/.test(d.ref))).toBe(false);
  });
});

describe("contencioso: defensas previas del CPCA art. 66.1", () => {
  it("ofrece las once defensas previas y ninguna cita el Código Procesal Civil", () => {
    const list = defensesFor("contencioso");
    const prev = list.filter((d) => d.kind === "procesal");
    expect(prev).toHaveLength(11);
    expect(prev.every((d) => d.ref === "CPCA art. 66.1")).toBe(true);
    expect(prev.map((d) => d.key)).toEqual(expect.arrayContaining(["falta_agotamiento_via", "acto_no_impugnable", "demanda_defectuosa", "prescripcion_caducidad_evidente"]));
    expect(list.some((d) => /\bCPC\b/.test(d.ref))).toBe(false);
    expect(new Set(list.map((d) => d.key)).size).toBe(list.length);
  });
  it("avisa de que «lo desconozco» sin razonar puede tenerse por admitido (art. 64.3)", () => {
    const a = analyzeDemand("TRIBUNAL CONTENCIOSO ADMINISTRATIVO\nDEMANDA\nHECHOS:\n1. El acto se dictó en 2025.\nPRETENSIONES:\n1. Que se anule el acto.");
    expect(a.process).toBe("contencioso");
    expect(observations(a, { today: "2026-12-30" }).some((o) => /64\.3/.test(o.text))).toBe(true);
  });
});

describe("cada proceso cita su propia norma al exigir contestar hecho por hecho", () => {
  it("laboral, familia y contencioso no citan el Código Procesal Civil", () => {
    expect(factsRef("laboral")).toMatch(/Código de Trabajo/);
    expect(factsRef("familia")).toMatch(/CPF/);
    expect(factsRef("contencioso")).toBe("CPCA art. 64");
    expect(factsRef("ordinario_civil")).toBe("CPC art. 37.1");
    const a = analyzeDemand("JUZGADO DE TRABAJO\nDEMANDA ORDINARIA LABORAL\nHECHOS:\n1. Trabajé desde 2020 y fui despedida y no me pagaron.");
    expect(observations(a, { today: "2026-12-30" }).filter((o) => o.ref).every((o) => !/CPC/.test(o.ref!))).toBe(true);
  });
});

describe("oposición, no contestación, en el monitorio y en los alimentos", () => {
  const demand = "JUZGADO DE COBRO\nDEMANDA MONITORIA\nHECHOS:\n1. Me debe dinero.\nPRETENSIONES:\n1. Que pague.";
  it("el escrito se nombra «oposición» y la petitoria lo dice", () => {
    const a = analyzeDemand(demand);
    expect(a.process).toBe("monitorio");
    const v = answerValues(a, emptyAnswers());
    expect(v.actuacion).toMatch(/^oposición a la resolución intimatoria/);
    expect(v.petitoria).toMatch(/oposición/);
    expect(v.petitoria).not.toMatch(/contestada|sin lugar la demanda/);
    expect(petitoria(a, emptyAnswers(), false, true)[0]).toMatch(/oposición/);
  });
  it("en alimentos se opone a la sentencia anticipada; en un ordinario sigue siendo una contestación", () => {
    const al = answerValues(analyzeDemand("JUZGADO DE PENSIONES ALIMENTARIAS\nDEMANDA DE PENSIÓN ALIMENTARIA\nHECHOS:\n1. Nació mi hijo."), emptyAnswers());
    expect(al.actuacion).toMatch(/sentencia anticipada \(CPF art\. 271\)/);
    const ord = answerValues(analyzeDemand("JUZGADO CIVIL\nPROCESO ORDINARIO\nHECHOS:\n1. Firmamos un contrato.\nPRETENSIONES:\n1. Que se declare el incumplimiento."), emptyAnswers());
    expect(ord.actuacion).toBe("");
    expect(ord.petitoria).toMatch(/contestada/);
  });
});

describe("demandas de redacción menos habitual", () => {
  it("detecta al demandado en «Yo, …, demando a NOMBRE»", () => {
    const p = detectParties("Yo, Laura Mora Vega, mayor, vecina de Cartago, demando a Carlos Rojas Pérez, para que me pase pensión alimentaria.");
    expect(p.plaintiffs).toEqual(["Laura Mora Vega"]);
    expect(p.defendants).toEqual(["Carlos Rojas Pérez"]);
  });
  it("la fecha de la demanda es la del lugar y fecha junto a la firma, no la de un hecho", () => {
    expect(detectFiledOn("HECHOS:\n1. El 3 de marzo de 2020 nació mi hijo.\nPRETENSIONES:\n1. Pensión.")).toBeNull();
    expect(detectFiledOn("HECHOS:\n1. El 3 de marzo de 2020 nació mi hijo.\n\nCartago, 09 de setiembre de 2026.\nLaura Mora")).toBe("2026-09-09");
  });
  it("lee una demanda cuyos títulos vienen en el mismo párrafo", () => {
    const a = analyzeDemand("JUZGADO DE TRABAJO. DEMANDA ORDINARIA LABORAL. HECHOS. 1) Ingresé a laborar el 1 de marzo de 2020. 2) Me despidieron sin pagarme. PRETENSIONES. 1) Que se condene al pago de preaviso. 2) Que se condene al pago de cesantía.");
    expect(a.facts.length).toBe(2);
    expect(a.claims.length).toBe(2);
    expect(a.inlineHeadings).toBe(true);
    expect(observations(a, { today: "2026-12-30" }).some((o) => /mismo párrafo/.test(o.text))).toBe(true);
  });
  it("una demanda con títulos propios no se toca", () => {
    expect(analyzeDemand("HECHOS:\n1. Uno.\nPRETENSIONES:\n1. Una.").inlineHeadings).toBeUndefined();
  });
  it("señala como «posible cita» un número seguido de «del Código…» sin la palabra artículo", () => {
    expect(findPossibleCitations("Según el 801 del Código de Comercio, la mora corre.")).toMatchObject([{ articles: ["801"], law: "Código de Comercio" }]);
    expect(findPossibleCitations("Según el artículo 801 del Código de Comercio, la mora corre.")).toEqual([]);
  });
});

describe("repaso antes de redactar la contestación", () => {
  const a = analyzeDemand("JUZGADO DE TRABAJO\nDEMANDA ORDINARIA LABORAL\nHECHOS:\n1. Trabajé desde 2020.\n2. Me despidieron.\nPRETENSIONES:\n1. Preaviso.\nESTIMACIÓN: ₡5.000.000");
  it("lista lo que falta y lo que conviene revisar", () => {
    const r = answerReview(a, emptyAnswers());
    expect(r[0]).toMatchObject({ level: "falta" });
    expect(r[0].text).toMatch(/hechos 1 y 2/);
    expect(r.map((x) => x.text).join(" ")).toMatch(/estima su cuantía|prueba propia|fundamento|notificaron/);
  });
  it("sin nada pendiente no devuelve avisos", () => {
    const ans = emptyAnswers();
    ans.facts = { "1": { a: "admito" }, "2": { a: "rechazo", why: "Fue por mutuo acuerdo." } };
    ans.estimatePosition = "Se acepta.";
    ans.ownEvidence = "Planillas.";
    ans.legalGrounds = "CT art. 28.";
    ans.notifiedOn = "2026-12-01";
    expect(answerReview(a, ans)).toEqual([]);
  });
});
