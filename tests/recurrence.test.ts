import { describe, expect, it } from "vitest";
import { expandSeries, isRepeatRule, MAX_OCCURRENCES } from "../src/lib/recurrence";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const at = (s: string) => new Date(`${s}T09:30:00`);

describe("expandSeries", () => {
  it("semanal: una por semana, misma hora", () => {
    const { dates, truncated } = expandSeries(at("2027-01-04"), "semanal", { count: 4 });
    expect(dates.map(iso)).toEqual(["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"]);
    expect(dates.every((d) => d.getHours() === 9 && d.getMinutes() === 30)).toBe(true);
    expect(truncated).toBe(false);
  });
  it("quincenal", () => {
    expect(expandSeries(at("2027-01-04"), "quincenal", { count: 3 }).dates.map(iso)).toEqual(["2027-01-04", "2027-01-18", "2027-02-01"]);
  });
  it("mensual: el día 31 usa el último día de los meses cortos y vuelve al 31", () => {
    const r = expandSeries(at("2027-01-31"), "mensual", { count: 5 }).dates.map(iso);
    expect(r).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31"]);
  });
  it("mensual: año bisiesto", () => {
    expect(expandSeries(at("2027-12-31"), "mensual", { count: 3 }).dates.map(iso)).toEqual(["2027-12-31", "2028-01-31", "2028-02-29"]);
  });
  it("anual: 29 de febrero cae el 28 en años no bisiestos", () => {
    expect(expandSeries(at("2028-02-29"), "anual", { count: 3 }).dates.map(iso)).toEqual(["2028-02-29", "2029-02-28", "2030-02-28"]);
  });
  it("hábiles: salta fines de semana y feriados de Costa Rica", () => {
    // Pascua 2027 es el 28 de marzo: Jueves y Viernes Santo (25 y 26) son feriados.
    const r = expandSeries(at("2027-03-24"), "habiles", { count: 4 }).dates.map(iso);
    expect(r).toEqual(["2027-03-24", "2027-03-29", "2027-03-30", "2027-03-31"]);
    // Un viernes normal salta el fin de semana.
    expect(expandSeries(at("2027-05-07"), "habiles", { count: 3 }).dates.map(iso)).toEqual(["2027-05-07", "2027-05-10", "2027-05-11"]);
  });
  it("diaria", () => {
    expect(expandSeries(at("2027-01-30"), "diaria", { count: 3 }).dates.map(iso)).toEqual(["2027-01-30", "2027-01-31", "2027-02-01"]);
  });
  it("termina por fecha (inclusive)", () => {
    const { dates } = expandSeries(at("2027-01-04"), "semanal", { until: "2027-01-18" });
    expect(dates.map(iso)).toEqual(["2027-01-04", "2027-01-11", "2027-01-18"]);
  });
  it("lo que ocurra primero: la cantidad gana si es menor", () => {
    expect(expandSeries(at("2027-01-04"), "semanal", { count: 2, until: "2027-12-31" }).dates).toHaveLength(2);
  });
  it("tope de ocurrencias y aviso de que se cortó", () => {
    const r = expandSeries(at("2027-01-04"), "diaria", { count: 500 });
    expect(r.dates).toHaveLength(MAX_OCCURRENCES);
    expect(r.truncated).toBe(true);
  });
  it("tope de años: una serie diaria hasta 2100 se corta", () => {
    const r = expandSeries(at("2027-01-04"), "semanal", { until: "2100-01-01" });
    expect(r.dates.length).toBeLessThanOrEqual(MAX_OCCURRENCES);
    expect(r.truncated).toBe(true);
  });
  it("una fecha inválida no genera nada", () => {
    expect(expandSeries(new Date(NaN), "semanal", { count: 3 }).dates).toEqual([]);
  });
  it("reconoce solo reglas válidas", () => {
    expect(isRepeatRule("semanal")).toBe(true);
    expect(isRepeatRule("toString")).toBe(false);
    expect(isRepeatRule("")).toBe(false);
  });
});
