import { describe, expect, it } from "vitest";
import { effectiveRateCents, realizationPct, rollUpByClient, type ProfitRow } from "../src/lib/report-calc";

const row = (o: Partial<ProfitRow> & { clientId: number; clientName: string }): ProfitRow & { clientId: number; clientName: string } => ({
  key: "m1", label: "EXP-1", detail: "", href: "/x", minutes: 0, billableMinutes: 0, hoursValueCents: 0, invoicedCents: 0, paidCents: 0, budgetCents: null, ...o,
});

describe("rentabilidad", () => {
  it("la tarifa efectiva es lo facturado entre las horas facturables", () => {
    expect(effectiveRateCents(9_500_000, 120)).toBe(4_750_000); // ₡95 000 en 2 h → ₡47 500/h
    expect(effectiveRateCents(100, 0)).toBeNull();
  });
  it("la realización es facturado ÷ valor de las horas", () => {
    expect(realizationPct(5000, 10000)).toBe(50);
    expect(realizationPct(12000, 10000)).toBe(120);
    expect(realizationPct(100, 0)).toBeNull();
  });
  it("no se desborda con tarifas altas y muchas horas", () => {
    expect(effectiveRateCents(9_500_000 * 40, 40 * 60)).toBe(9_500_000);
  });
  it("suma los expedientes de cada cliente y solo da presupuesto si todos lo tienen", () => {
    const rows = [
      row({ key: "m1", clientId: 1, clientName: "A", minutes: 60, billableMinutes: 60, hoursValueCents: 100, invoicedCents: 80, paidCents: 40, budgetCents: 500 }),
      row({ key: "m2", clientId: 1, clientName: "A", minutes: 30, billableMinutes: 0, hoursValueCents: 0, invoicedCents: 10, paidCents: 10, budgetCents: 300 }),
      row({ key: "m3", clientId: 2, clientName: "B", invoicedCents: 500, budgetCents: null }),
      row({ key: "m4", clientId: 2, clientName: "B", invoicedCents: 5, budgetCents: 100 }),
    ];
    const out = rollUpByClient(rows);
    expect(out.map((r) => r.label)).toEqual(["B", "A"]); // B factura más
    const a = out.find((r) => r.label === "A")!;
    expect(a).toMatchObject({ minutes: 90, hoursValueCents: 100, invoicedCents: 90, paidCents: 50, budgetCents: 800, detail: "2 expedientes" });
    expect(out.find((r) => r.label === "B")!.budgetCents).toBeNull();
  });
});
