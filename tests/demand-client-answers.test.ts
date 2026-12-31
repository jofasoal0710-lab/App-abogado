import { describe, expect, it } from "vitest";
import { answeredCount, mergeClientAnswers, NOTE_MAX, sanitizeClientAnswers, STANCE_TO_ANSWER } from "../src/lib/demand-client-answers";
import type { DemandAnalysis } from "../src/lib/demand-analysis";

const analysis = { facts: [{ n: 1, text: "a" }, { n: 2, text: "b" }, { n: 3, text: "c" }] } as unknown as DemandAnalysis;
const NOW = new Date("2027-01-05T12:00:00Z");

describe("sanitizeClientAnswers", () => {
  it("acepta posiciones válidas de hechos que existen", () => {
    const r = sanitizeClientAnswers({ "1": { stance: "cierto", note: "ok" }, "3": { stance: "nose", note: "" } }, analysis, NOW);
    expect(Object.keys(r)).toEqual(["1", "3"]);
    expect(r["1"]).toEqual({ stance: "cierto", note: "ok", at: NOW.toISOString() });
  });
  it("descarta hechos inexistentes, posiciones inventadas y valores raros", () => {
    const r = sanitizeClientAnswers({ "9": { stance: "cierto" }, "1": { stance: "tal vez" }, "2": "x", "3": null }, analysis, NOW);
    expect(r).toEqual({});
  });
  it("limpia marcas, controles y espacios y recorta la nota", () => {
    const r = sanitizeClientAnswers({ "1": { stance: "falso", note: "  <b>hola</b>\u0000\n\n mundo  " + "x".repeat(NOTE_MAX * 2) } }, analysis, NOW);
    expect(r["1"].note).not.toMatch(/[<>\u0000\n]/);
    expect(r["1"].note.startsWith("b hola /b mundo")).toBe(true);
    expect(r["1"].note.length).toBeLessThanOrEqual(NOTE_MAX);
  });
  it("tolera basura completa", () => {
    for (const raw of [null, undefined, 5, "x", [], [1]]) expect(sanitizeClientAnswers(raw, analysis, NOW)).toEqual({});
  });
});

describe("mergeClientAnswers", () => {
  it("conserva lo que el cliente no tocó y su fecha original si no cambió", () => {
    const before = sanitizeClientAnswers({ "1": { stance: "cierto", note: "a" }, "2": { stance: "falso", note: "" } }, analysis, new Date("2027-01-01T00:00:00Z"));
    const incoming = sanitizeClientAnswers({ "1": { stance: "cierto", note: "a" }, "3": { stance: "parcial", note: "b" } }, analysis, NOW);
    const m = mergeClientAnswers(before, incoming);
    expect(Object.keys(m).sort()).toEqual(["1", "2", "3"]);
    expect(m["1"].at).toBe("2027-01-01T00:00:00.000Z");
    expect(m["3"].at).toBe(NOW.toISOString());
  });
  it("una respuesta cambiada toma la fecha nueva", () => {
    const before = sanitizeClientAnswers({ "1": { stance: "cierto", note: "" } }, analysis, new Date("2027-01-01T00:00:00Z"));
    const m = mergeClientAnswers(before, sanitizeClientAnswers({ "1": { stance: "falso", note: "" } }, analysis, NOW));
    expect(m["1"].stance).toBe("falso");
    expect(m["1"].at).toBe(NOW.toISOString());
  });
  it("lo previo corrupto no rompe", () => {
    expect(mergeClientAnswers("x", {})).toEqual({});
    expect(mergeClientAnswers(null, {})).toEqual({});
  });
});

describe("answeredCount y traducción", () => {
  it("cuenta solo hechos de la demanda", () => {
    expect(answeredCount({ "1": { stance: "cierto", note: "", at: "" }, "9": { stance: "cierto", note: "", at: "" } }, analysis)).toBe(1);
    expect(answeredCount(null, analysis)).toBe(0);
  });
  it("cada posición del cliente tiene su respuesta formal", () => {
    expect(STANCE_TO_ANSWER).toEqual({ cierto: "admito", falso: "rechazo", parcial: "variantes", nose: "desconozco" });
  });
});
