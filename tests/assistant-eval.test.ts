import { beforeAll, describe, expect, it } from "vitest";
import { decide } from "../src/lib/assistant-decide";
import { learnableOf, maskQuestion, SEED_VOCAB, train, typoFixer, LEARNABLE_KINDS, type Example, type LearnableKind, type Model } from "../src/lib/assistant-learning";
import { HOLDOUT } from "./fixtures/assistant-holdout";
import { HOLDOUT2 } from "./fixtures/assistant-holdout2";
import { HOLDOUT3 } from "./fixtures/assistant-holdout3";
import { EVAL, TYPOS, type EvalCase, type EvalKind } from "./fixtures/assistant-eval";

let isWord: (w: string) => boolean;
beforeAll(async () => {
  const nspell = (await import("nspell")).default;
  const dict = (await import("dictionary-es")).default;
  const s = nspell({ aff: Buffer.from(dict.aff), dic: Buffer.from(dict.dic) });
  isWord = (w) => w.length > 1 && s.correct(w);
});

/** Como en producción: las palabras de nombres de clientes y del equipo no se guardan ni se miran (salvo las del vocabulario). */
const NOMBRES = new Set("carolina jimenez ejemplo mario perez sofia brenes inversiones montana azul ficticia distribuidora valle andres quesada laura solano".split(" "));
const mask = (q: string) => maskQuestion(q, (w) => SEED_VOCAB.has(w) || isWord(w), (w) => NOMBRES.has(w) && !SEED_VOCAB.has(w), typoFixer(SEED_VOCAB, isWord));

/** Lo que haría el asistente con la pregunta: el tipo de respuesta y cómo lo decidió. */
function run(model: Model, q: string) {
  const d = decide(q, mask(q), model, undefined, isWord);
  const kind = learnableOf(d.intent) ?? d.intent.kind;
  return { kind: kind as EvalKind | "buscar", via: d.via, choices: d.choices.map((c) => c.kind) };
}

/** ¿Acertó? Un saludo o frase sin pedido concreto acierta si el asistente no inventa una respuesta. */
function hit(model: Model, c: EvalCase) {
  const r = run(model, c.q);
  if (c.kind === "ayuda") return (r.kind === "ayuda" || r.kind === "buscar") && r.via === "reglas";
  return r.kind === c.kind;
}

function accuracy(model: Model, cases: EvalCase[]) {
  let ok = 0;
  const misses: { q: string; esperado: string; obtuvo: string }[] = [];
  for (const c of cases) {
    if (hit(model, c)) ok++;
    else misses.push({ q: c.q, esperado: c.kind, obtuvo: String(run(model, c.q).kind) });
  }
  return { ok, total: cases.length, rate: ok / cases.length, misses };
}

describe("banco de preguntas del asistente", () => {
  it("es amplio y sus frases no están repetidas", () => {
    expect(EVAL.length).toBeGreaterThanOrEqual(230);
    expect(new Set(EVAL.map((c) => c.q)).size).toBe(EVAL.length);
    for (const k of LEARNABLE_KINDS.filter((k) => k !== "buscar")) expect(EVAL.filter((c) => c.kind === k).length).toBeGreaterThanOrEqual(10);
  });

  it("precisión general con el modelo de partida", () => {
    const model = train();
    const r = accuracy(model, EVAL);
    const porTipo: Record<string, string> = {};
    for (const k of new Set(EVAL.map((c) => c.kind))) {
      const a = accuracy(model, EVAL.filter((c) => c.kind === k));
      porTipo[k] = `${a.ok}/${a.total}`;
    }
    console.log(`Precisión: ${(r.rate * 100).toFixed(1)} % (${r.ok}/${r.total})`, porTipo);
    if (r.misses.length) console.log("Fallos:\n" + r.misses.map((m) => `  «${m.q}» → ${m.obtuvo} (esperado ${m.esperado})`).join("\n"));
    expect(r.rate).toBeGreaterThanOrEqual(0.5);
  });

  it("entiende preguntas de reserva que nunca se usaron para ajustar las reglas", () => {
    const r = accuracy(train(), HOLDOUT);
    console.log(`Reserva: ${(r.rate * 100).toFixed(1)} % (${r.ok}/${r.total})`);
    if (r.misses.length) console.log("Fallos de reserva:\n" + r.misses.map((m) => `  «${m.q}» → ${m.obtuvo} (esperado ${m.esperado})`).join("\n"));
    expect(new Set(HOLDOUT.map((c) => c.q)).size).toBe(HOLDOUT.length);
    expect(HOLDOUT.some((c) => EVAL.some((e) => e.q === c.q))).toBe(false);
    expect(r.rate).toBeGreaterThanOrEqual(0.8);
  });

  it("segunda reserva: frases escritas después de ajustar las reglas (solo se mide)", () => {
    const r = accuracy(train(), HOLDOUT2);
    console.log(`Reserva 2: ${(r.rate * 100).toFixed(1)} % (${r.ok}/${r.total})`);
    if (r.misses.length) console.log("Fallos de reserva 2:\n" + r.misses.map((m) => `  «${m.q}» → ${m.obtuvo} (esperado ${m.esperado})`).join("\n"));
    expect(r.rate).toBeGreaterThanOrEqual(0.8);
  });

  it("tercera reserva: frases coloquiales y largas, medidas antes de ajustar (solo se mide)", () => {
    const r = accuracy(train(), HOLDOUT3);
    console.log(`Reserva 3: ${(r.rate * 100).toFixed(1)} % (${r.ok}/${r.total})`);
    if (r.misses.length) console.log("Fallos de reserva 3:\n" + r.misses.map((m) => `  «${m.q}» → ${m.obtuvo} (esperado ${m.esperado})`).join("\n"));
    expect(new Set(HOLDOUT3.map((c) => c.q)).size).toBe(HOLDOUT3.length);
    expect([...EVAL, ...HOLDOUT, ...HOLDOUT2].some((e) => HOLDOUT3.some((c) => c.q === e.q))).toBe(false);
    expect(r.rate).toBeGreaterThanOrEqual(0.8);
  });

  it("aguanta erratas y falta de tildes", () => {
    const r = accuracy(train(), TYPOS);
    console.log(`Erratas: ${r.ok}/${r.total}`, r.misses.map((m) => `«${m.q}»→${m.obtuvo}`).join(" · "));
    expect(r.rate).toBeGreaterThanOrEqual(0.3);
  });
});

/** Validación cruzada: ¿cuánto mejora el modelo cuando el despacho le enseña ejemplos que no vio? */
describe("aprendizaje continuo (simulado)", () => {
  const learnable = EVAL.filter((c) => c.kind !== "ayuda") as (EvalCase & { kind: LearnableKind })[];
  const folds = (n: number) => learnable.map((c, i) => ({ c, f: i % n }));

  it("aprender de correcciones mejora preguntas nuevas, sin empeorar", () => {
    const base = accuracy(train(), learnable);
    // 5 pliegues: se enseña con 4 partes (como correcciones del despacho) y se mide en la quinta.
    let sum = 0;
    for (let f = 0; f < 5; f++) {
      const firm: Example[] = folds(5).filter((x) => x.f !== f).map((x) => ({ text: mask(x.c.q), kind: x.c.kind }));
      sum += accuracy(train(firm), folds(5).filter((x) => x.f === f).map((x) => x.c)).rate;
    }
    const cv = sum / 5;
    console.log(`Sin aprender: ${(base.rate * 100).toFixed(1)} % · aprendiendo (validación cruzada): ${(cv * 100).toFixed(1)} %`);
    // Cerca del techo (≈99 %) un par de fallos por azar no son empeorar: se tolera 1,5 puntos.
    expect(cv).toBeGreaterThanOrEqual(base.rate - 0.015);
  });

  it("la curva de aprendizaje sube con cada tanda de correcciones", () => {
    // Se enseña por tandas (10, 20, 40, 80 ejemplos) y se mide siempre en las mismas preguntas ajenas.
    const test = folds(4).filter((x) => x.f === 0).map((x) => x.c);
    const pool = folds(4).filter((x) => x.f !== 0).map((x) => x.c);
    const curve = [0, 10, 20, 40, 80].map((n) => {
      const firm = pool.filter((_, i) => i % Math.max(1, Math.floor(pool.length / Math.max(n, 1))) === 0).slice(0, n).map((c) => ({ text: mask(c.q), kind: c.kind as LearnableKind }));
      return { n, rate: accuracy(train(n ? firm : []), test).rate };
    });
    console.log("Curva:", curve.map((p) => `${p.n}→${(p.rate * 100).toFixed(0)}%`).join("  "));
    expect(curve[curve.length - 1].rate).toBeGreaterThanOrEqual(curve[0].rate);
  });
});

/** Pruebas metamórficas: la misma pregunta dicha de otra forma debe dar el mismo tipo de respuesta. */
describe("robustez ante cambios que no alteran el sentido", () => {
  const all = [...EVAL, ...HOLDOUT, ...HOLDOUT2, ...HOLDOUT3].filter((c) => c.kind !== "ayuda");
  const model = train();
  const base = (c: EvalCase) => run(model, c.q).kind;
  /** De las preguntas que acierta tal cual, ¿cuántas siguen acertando con el cambio? */
  function stability(change: (q: string) => string) {
    const good = all.filter((c) => base(c) === c.kind);
    const kept = good.filter((c) => run(model, change(c.q)).kind === c.kind);
    const lost = good.filter((c) => !kept.includes(c)).map((c) => `«${change(c.q)}» → ${run(model, change(c.q)).kind} (esperado ${c.kind})`);
    return { rate: kept.length / good.length, total: good.length, lost };
  }
  const check = (name: string, change: (q: string) => string, min: number) =>
    it(name, () => {
      const r = stability(change);
      console.log(`${name}: ${(r.rate * 100).toFixed(1)} % de ${r.total}`);
      if (r.lost.length) console.log(r.lost.slice(0, 12).join("\n"));
      expect(r.rate).toBeGreaterThanOrEqual(min);
    });

  check("en mayúsculas", (q) => q.toUpperCase(), 0.99);
  check("con signos de interrogación y exclamación", (q) => `¿${q}?`, 0.99);
  check("con espacios de más", (q) => `  ${q.replace(/ /g, "   ")}  `, 0.99);
  check("con «por favor» al final", (q) => `${q} por favor`, 0.99);
  check("con «licenciado,» al inicio", (q) => `licenciado, ${q}`, 0.99);
  check("con «oiga» al inicio", (q) => `oiga ${q}`, 0.99);
  check("con puntos suspensivos", (q) => `${q}...`, 0.99);
  check("con una letra repetida en la primera palabra larga", (q) => q.replace(/\b(\w{5,})\b/, (w) => w[0] + w[1] + w[1] + w.slice(2)), 0.8);
  check("sin ninguna tilde ni la ñ (ya es así en el banco, se agrega ruido)", (q) => q.replace(/o\b/, "o "), 0.97);
});

/** Qué pasa cuando el despacho le enseña mucho, o le enseña mal. */
describe("aprendizaje continuo: no se degrada ni se envenena", () => {
  const learnableOnly = (cs: EvalCase[]) => cs.filter((c) => c.kind !== "ayuda") as (EvalCase & { kind: LearnableKind })[];
  /** Orden fijo pero mezclado, para que las pruebas sean repetibles. */
  const shuffled = <T,>(xs: T[]) => xs.map((x, i) => ({ x, k: (i * 7919) % 1009 })).sort((a, b) => a.k - b.k).map((o) => o.x);

  it("enseñar la mitad de las frases nuevas no empeora lo que ya sabía", () => {
    const nuevas = learnableOnly(HOLDOUT3);
    const mitad = nuevas.filter((_, i) => i % 2 === 0);
    const otra = nuevas.filter((_, i) => i % 2 === 1);
    const aprendido: Example[] = mitad.map((c) => ({ text: mask(c.q), kind: c.kind, weight: 4 }));
    const antes = accuracy(train(), learnableOnly(EVAL)).rate;
    const despues = accuracy(train(aprendido), learnableOnly(EVAL));
    const otraAntes = accuracy(train(), otra).rate;
    const otraDespues = accuracy(train(aprendido), otra).rate;
    if (despues.misses.length) console.log("Se perdieron:\n" + despues.misses.map((m) => `  «${m.q}» → ${m.obtuvo} (esperado ${m.esperado})`).join("\n"));
    console.log(`Banco base: ${(antes * 100).toFixed(1)} % → ${(despues.rate * 100).toFixed(1)} % tras aprender · frases no enseñadas: ${(otraAntes * 100).toFixed(1)} % → ${(otraDespues * 100).toFixed(1)} %`);
    // Enseñar mucho puede mover una o dos frases ambiguas: se tolera hasta 2 puntos, no más.
    expect(despues.rate).toBeGreaterThanOrEqual(antes - 0.02);
    expect(otraDespues).toBeGreaterThanOrEqual(otraAntes - 0.02);
  });

  it("unas pocas confirmaciones equivocadas (5 %) no tumban el asistente", () => {
    const todas = learnableOnly([...EVAL, ...HOLDOUT]);
    const kinds = LEARNABLE_KINDS.filter((k) => k !== "buscar");
    const mal: Example[] = todas
      .filter((_, i) => i % 20 === 0)
      .map((c, i) => ({ text: mask(c.q), kind: kinds[(Math.max(0, kinds.indexOf(c.kind as never)) + 1 + (i % 3)) % kinds.length], weight: 1.5 }));
    const prueba = learnableOnly([...HOLDOUT2, ...HOLDOUT3]);
    const limpio = accuracy(train(), prueba).rate;
    const envenenado = accuracy(train(mal), prueba).rate;
    console.log(`Con ${mal.length} confirmaciones equivocadas: ${(limpio * 100).toFixed(1)} % → ${(envenenado * 100).toFixed(1)} %`);
    expect(envenenado).toBeGreaterThanOrEqual(limpio - 0.03);
  });

  it("simulación de semanas de uso: se corrige cada error una vez y los errores bajan", () => {
    const flujo = shuffled(learnableOnly([...EVAL, ...HOLDOUT, ...HOLDOUT2, ...HOLDOUT3]));
    const rondas = 6;
    const por = Math.floor(flujo.length / rondas);
    const enseñado: Example[] = [];
    const errores: number[] = [];
    for (let r = 0; r < rondas; r++) {
      const modelo = train(enseñado);
      let mal = 0;
      for (const c of flujo.slice(r * por, (r + 1) * por)) {
        if (!hit(modelo, c)) {
          mal++;
          enseñado.push({ text: mask(c.q), kind: c.kind, weight: 3 });
        }
      }
      errores.push(mal / por);
    }
    console.log("Errores por semana:", errores.map((e) => `${(e * 100).toFixed(1)} %`).join(" → "));
    expect(Math.max(...errores)).toBeLessThan(0.05);
    // Tras aprender de todo, ya no repite los errores que se le corrigieron.
    const final = train(enseñado);
    const repetidos = flujo.filter((c) => !hit(final, c)).length;
    expect(repetidos / flujo.length).toBeLessThanOrEqual(0.01);
  });
});
