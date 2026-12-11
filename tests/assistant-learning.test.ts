import { describe, expect, it } from "vitest";
import { classify, CONFIDENT, features, fixTypos, findConflicts, intentFromKind, learnableOf, maskQuestion, recall, SOURCE_WEIGHT, train, typoFixer, weightOf, worthReviewing, type LearnableKind } from "../src/lib/assistant-learning";
import { isGreeting, parseIntent } from "../src/lib/assistant-intent";

const DICT = new Set("cuanto nos debe el cliente quien que falta por cobrar como va despacho tengo pendiente esta semana hola telefono de la".split(" "));
const keep = (w: string) => DICT.has(w);

describe("maskQuestion", () => {
  it("quita números, expedientes, correos y palabras que no son del diccionario", () => {
    const m = maskQuestion("¿Cuánto nos debe el cliente Rosa Jiménez (cédula 1-1234-0567) del EXP-2026-0003? ana@x.com", keep);
    expect(m).not.toMatch(/rosa|jimenez|1234|0567|2026|ana|@/);
    expect(m).toContain("cuanto nos debe el cliente");
    expect(m).toContain("num");
    expect(m).toContain("expref");
  });
  it("quita también las palabras marcadas como nombres aunque estén en el diccionario", () => {
    expect(maskQuestion("teléfono de la cliente", keep, (w) => w === "cliente")).toBe("telefono de la");
  });
});

describe("clasificador", () => {
  const model = train();
  const top = (q: string) => classify(model, maskQuestion(q, () => true))[0];

  it("reconoce formas de preguntar que las reglas no conocen", () => {
    expect(parseIntent("¿quién no ha pagado?").kind).not.toBe("facturas_pendientes");
    expect(top("¿quién no ha pagado todavía?").kind).toBe("facturas_pendientes");
    expect(top("dame un panorama del despacho").kind).toBe("resumen");
    expect(top("¿qué se me vence pronto?").kind).toBe("plazos");
    expect(top("clientes morosos").kind).toBe("facturas_vencidas");
  });
  it("con palabras desconocidas no adivina", () => {
    expect(classify(model, "zzz qqq")).toEqual([]);
  });
  it("las probabilidades suman 1", () => {
    const g = classify(model, "cuanto nos deben");
    expect(g.reduce((a, b) => a + b.p, 0)).toBeCloseTo(1, 6);
  });
});

describe("aprendizaje de correcciones", () => {
  it("una corrección cambia la decisión para esa frase y las parecidas", () => {
    const frase = "reporte de la quincena";
    const before = train();
    expect(recall(before, frase)).toBeNull();
    const after = train([{ text: frase, kind: "notaria" }]);
    expect(recall(after, frase)).toBe("notaria");
    expect(recall(after, "el reporte de la quincena")).toBe("notaria");
    expect(recall(after, "reporte de horas")).toBeNull();
  });
  it("al comparar no cuentan los números (una cédula no impide reconocer la frase)", () => {
    const m = train([{ text: maskQuestion("qué novedades hay hoy con 1-2345-0678", () => true), kind: "resumen" }]);
    expect(maskQuestion("hoy 1-2345-0678", () => true)).toBe("hoy num");
    expect(recall(m, "que novedades hay hoy")).toBe("resumen");
  });
  it("los ejemplos del despacho pesan en el clasificador", () => {
    const base = train();
    const learned = train(Array.from({ length: 3 }, () => ({ text: "como andan los numeros", kind: "facturas_pendientes" as const })));
    const p = (m: ReturnType<typeof train>) => classify(m, "como andan los numeros").find((g) => g.kind === "facturas_pendientes")?.p ?? 0;
    expect(p(learned)).toBeGreaterThan(p(base));
    expect(p(learned)).toBeGreaterThanOrEqual(CONFIDENT);
  });
  it("features usa palabras y pares, sin palabras vacías", () => {
    expect(features("plazos de la semana")).toEqual(["plazo", "seman", "plazo_seman"]);
  });
});

describe("intentFromKind", () => {
  it("saca los datos de la frase", () => {
    expect(intentFromKind("plazos", "qué tengo para hoy")).toEqual({ kind: "plazos", days: 1 });
    expect(intentFromKind("expediente", "cómo va el EXP-2026-0003")).toEqual({ kind: "expediente", ref: "EXP-2026-0003" });
    expect(intentFromKind("normativa", "qué dice el artículo 29 del código de trabajo")).toMatchObject({ kind: "normativa", article: "29" });
    expect(intentFromKind("facturas_pendientes", "quién nos debe")).toEqual({ kind: "facturas_pendientes", client: null });
    expect(intentFromKind("notaria", "número de la siguiente escritura")).toEqual({ kind: "notaria", what: "proxima" });
  });
  it("learnableOf agrupa los escritos con formularios", () => {
    expect(learnableOf({ kind: "generar", template: null, ref: null })).toBe("formularios");
    expect(learnableOf({ kind: "accion", verb: "crear", entity: "cliente", target: "" })).toBeNull();
  });
});

describe("preguntas nuevas (no están en los ejemplos)", () => {
const H: [string, LearnableKind][] = [
    ["¿qué tengo que entregar estos días?", "plazos"], ["¿hay algo que se venza el viernes?", "plazos"], ["mis compromisos de la semana", "plazos"], ["¿cuándo me toca ir al juzgado?", "plazos"],
    ["¿cómo anda la oficina?", "resumen"], ["ponme al tanto", "resumen"], ["¿qué novedades tenemos hoy?", "resumen"],
    ["¿cuántos casos llevo?", "expedientes_activos"], ["procesos en trámite", "expedientes_activos"], ["¿qué asuntos tengo abiertos?", "expedientes_activos"],
    ["¿quién nos debe plata?", "facturas_pendientes"], ["¿qué nos falta cobrar?", "facturas_pendientes"], ["saldo por cobrar", "facturas_pendientes"], ["¿quién no ha pagado?", "facturas_pendientes"],
    ["¿quiénes están atrasados en el pago?", "facturas_vencidas"], ["cuentas morosas", "facturas_vencidas"],
    ["¿puedo apelar una resolución de un juez de familia?", "consulta"], ["¿en cuánto prescribe un cheque?", "consulta"], ["¿qué pasa si el demandado no contesta?", "consulta"],
    ["texto del código de comercio", "normativa"], ["¿qué norma regula los alquileres?", "normativa"],
    ["¿cuánto le corresponde a un trabajador despedido con 4 años?", "liquidacion"], ["calcular el preaviso y la cesantía", "liquidacion"],
    ["¿cuánto debería cobrar por un divorcio?", "tarifa"], ["precio de una escritura de compraventa", "tarifa"],
    ["¿tienen machote de poder especial?", "formularios"], ["modelos de recursos", "formularios"],
    ["¿en qué folio del protocolo voy?", "notaria"], ["índice de la quincena", "notaria"],
  ];
  it("con el modelo se entiende al menos lo que entienden las reglas, y más", () => {
    const m = train();
    let rules = 0;
    let both = 0;
    for (const [q, k] of H) {
      const i = parseIntent(q);
      const rk = learnableOf(i);
      if (rk === k) rules++;
      let fk = rk;
      if (i.kind === "buscar" || i.kind === "ayuda") {
        const g = classify(m, maskQuestion(q, () => true))[0];
        if (g && g.p >= CONFIDENT && g.kind !== "buscar") fk = learnableOf(intentFromKind(g.kind, q));
      }
      if (fk === k) both++;
    }
    // Las reglas ya entienden la mayoría; el modelo suma lo que se les escapa.
    expect(both).toBeGreaterThanOrEqual(rules);
    expect(both).toBeGreaterThanOrEqual(Math.ceil(H.length * 0.75));
  });
});

describe("aprendizaje continuo", () => {
  it("lo que una persona etiqueta pesa más que un 👍 sin corrección", () => {
    expect(weightOf("etiquetado")).toBeGreaterThan(weightOf("correccion"));
    expect(weightOf("correccion")).toBeGreaterThan(weightOf("confirmado"));
    expect(weightOf("desconocido")).toBe(SOURCE_WEIGHT.correccion);
  });

  it("detecta frases casi iguales con tipos distintos y no marca las que coinciden", () => {
    const c = findConflicts([
      { text: "cuanto nos deben los clientes", kind: "facturas_pendientes" },
      { text: "cuanto nos deben los clientes ya", kind: "facturas_vencidas" },
      { text: "resumen del dia", kind: "resumen" },
      { text: "cuanto nos deben los clientes hoy", kind: "facturas_pendientes" },
    ]);
    expect(c.length).toBeGreaterThanOrEqual(1);
    expect(c.every((x) => x.a.kind !== x.b.kind)).toBe(true);
    expect(findConflicts([{ text: "resumen del dia", kind: "resumen" }, { text: "plazos de hoy", kind: "plazos" }])).toEqual([]);
  });

  it("solo anota preguntas que dicen algo", () => {
    expect(worthReviewing("num expref")).toBe(false);
    expect(worthReviewing("")).toBe(false);
    expect(worthReviewing("plazos de hoy")).toBe(true);
  });

  it("corrige erratas solo cuando la palabra es desconocida y hay una única candidata cercana", () => {
    const isWord = (w: string) => ["tengo", "hoy", "cuantos"].includes(w);
    expect(fixTypos("cuantos expedeintes tengo", isWord)).toBe("cuantos expedientes tengo");
    expect(fixTypos("plzaos de hoy", isWord)).toContain("plazos");
    // Una palabra correcta o muy corta no se toca.
    expect(fixTypos("tengo hoy", isWord)).toBe("tengo hoy");
    expect(typoFixer()("xyzq")).toBeNull();
  });

  it("un saludo con petición se entiende por la petición, y un saludo solo es ayuda", () => {
    expect(parseIntent("hola").kind).toBe("ayuda");
    expect(parseIntent("buenos dias, que hay de nuevo").kind).toBe("resumen");
    expect(parseIntent("hola, que audiencias tengo hoy").kind).toBe("plazos");
    expect(isGreeting("buen dia como amanece")).toBe(true);
    expect(isGreeting("buenos dias, que tengo hoy")).toBe(false);
  });
});
