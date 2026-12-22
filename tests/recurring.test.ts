import { describe, expect, it } from "vitest";
import { clampDay, isDue, lineDescription, monthOf } from "../src/lib/recurring";

describe("facturas recurrentes", () => {
  it("clampDay acota a 1–28", () => {
    expect(clampDay(0)).toBe(1);
    expect(clampDay(31)).toBe(28);
    expect(clampDay(15.9)).toBe(15);
    expect(clampDay(Number.NaN)).toBe(1);
  });
  it("no toca antes de su día ni si está inactiva", () => {
    expect(isDue({ active: true, dayOfMonth: 5, lastMonth: null }, "2026-12-04")).toBe(false);
    expect(isDue({ active: false, dayOfMonth: 5, lastMonth: null }, "2026-12-10")).toBe(false);
  });
  it("toca desde su día y una sola vez por mes", () => {
    expect(isDue({ active: true, dayOfMonth: 5, lastMonth: null }, "2026-12-05")).toBe(true);
    expect(isDue({ active: true, dayOfMonth: 5, lastMonth: "2026-11" }, "2026-12-20")).toBe(true);
    expect(isDue({ active: true, dayOfMonth: 5, lastMonth: "2026-12" }, "2026-12-20")).toBe(false);
  });
  it("un día 31 se trata como 28", () => {
    expect(isDue({ active: true, dayOfMonth: 31, lastMonth: null }, "2027-02-28")).toBe(true);
  });
  it("si faltaron meses, solo cuenta el actual", () => {
    expect(isDue({ active: true, dayOfMonth: 1, lastMonth: "2026-08" }, "2026-12-02")).toBe(true);
    expect(monthOf("2026-12-02")).toBe("2026-12");
  });
  it("la descripción lleva el mes", () => {
    expect(lineDescription(" Iguala mensual ", "2026-12-02")).toBe("Iguala mensual — diciembre de 2026");
  });
});
