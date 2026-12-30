import { describe, expect, it } from "vitest";
import { addDays, conflictIds, mondayOf, monthFrom, weekStartFrom } from "../src/lib/team-calendar";

const at = (s: string) => new Date(`${s}:00`);

describe("calendario del equipo", () => {
  it("lleva cualquier día a su lunes", () => {
    expect(mondayOf("2026-12-22")).toBe("2026-12-21"); // martes
    expect(mondayOf("2026-12-21")).toBe("2026-12-21");
    expect(mondayOf("2026-12-27")).toBe("2026-12-21"); // domingo
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
  });
  it("detecta choques de la misma persona y no los de personas distintas", () => {
    const list = [
      { id: 1, startsAt: at("2026-12-22T09:00"), endsAt: at("2026-12-22T10:30"), assignedId: 3 },
      { id: 2, startsAt: at("2026-12-22T10:00"), endsAt: null, assignedId: 3 },
      { id: 3, startsAt: at("2026-12-22T10:00"), endsAt: null, assignedId: 4 },
      { id: 4, startsAt: at("2026-12-22T11:00"), endsAt: null, assignedId: 3 },
    ];
    expect([...conflictIds(list)].sort()).toEqual([1, 2]);
  });
  it("una cita que empieza justo al terminar otra no choca", () => {
    const list = [
      { id: 1, startsAt: at("2026-12-22T09:00"), endsAt: at("2026-12-22T10:00"), assignedId: 3 },
      { id: 2, startsAt: at("2026-12-22T10:00"), endsAt: null, assignedId: 3 },
    ];
    expect(conflictIds(list).size).toBe(0);
  });
  it("sin responsable no hay choque", () => {
    const list = [
      { id: 1, startsAt: at("2026-12-22T09:00"), endsAt: null, assignedId: null },
      { id: 2, startsAt: at("2026-12-22T09:00"), endsAt: null, assignedId: null },
    ];
    expect(conflictIds(list).size).toBe(0);
  });
  it("semana inválida cae en la de hoy", () => {
    expect(weekStartFrom("basura", "2026-12-22")).toBe("2026-12-21");
    expect(weekStartFrom("2026-12-30", "2026-12-22")).toBe("2026-12-28");
  });
});

describe("parámetros de fecha de la agenda", () => {
  it("una semana imposible o fuera de rango cae en la de hoy", () => {
    for (const p of ["2026-99-99", "9999-12-31", "0000-01-01", "2026-02-31"]) expect(weekStartFrom(p, "2026-12-22"), p).toBe("2026-12-21");
  });
  it("un mes fuera de 1900-2100 o mal escrito cae en el de hoy", () => {
    for (const p of ["9999-12", "0000-01", "2026-13", "x", undefined]) expect(monthFrom(p, "2026-12-22"), String(p)).toBe("2026-12");
    expect(monthFrom("2027-03", "2026-12-22")).toBe("2027-03");
  });
});
