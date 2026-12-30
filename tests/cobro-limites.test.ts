import { describe, expect, it } from "vitest";
import { MAX_MONEY_CENTS, MAX_RATE_CENTS, parseMoneyToCents, parseQuantityToHundredths, parseRateToCents } from "../src/lib/money";
import { bankPaymentReference, isAlreadyRegistered } from "../src/lib/bank-import-core";
import { pickHourlyRate } from "../src/lib/rates";

describe("topes de importes, tarifas y cantidades (antes daban error 500)", () => {
  it("un importe normal sigue funcionando", () => {
    expect(parseMoneyToCents("1.500.000,50")).toBe(150000050);
    expect(parseRateToCents("25.000")).toBe(2500000);
  });
  it("un importe absurdo se rechaza", () => {
    expect(parseMoneyToCents("99999999999999")).toBeNull();
    expect(parseMoneyToCents(String(MAX_MONEY_CENTS / 100 + 1))).toBeNull();
  });
  it("una tarifa por hora que no cabe en 32 bits se rechaza", () => {
    expect(parseRateToCents(String(MAX_RATE_CENTS / 100))).toBe(MAX_RATE_CENTS);
    expect(parseRateToCents(String(MAX_RATE_CENTS / 100 + 1))).toBeNull();
    expect(parseRateToCents("99999999999")).toBeNull();
  });
  it("una cantidad enorme se rechaza", () => {
    expect(parseQuantityToHundredths("2")).toBe(200);
    expect(parseQuantityToHundredths("1000000")).toBe(100_000_000);
    expect(parseQuantityToHundredths("1000001")).toBeNull();
    expect(parseQuantityToHundredths("99999999999")).toBeNull();
  });
});

describe("la tarifa pactada con el cliente también vale para el cronómetro y el asistente", () => {
  it("expediente por horas con tarifa propia > cliente > persona", () => {
    expect(pickHourlyRate({ matterBillingType: "por_horas", matterRateCents: 15000, clientRateCents: 18000, userRateCents: 12000 })).toEqual({ cents: 15000, source: "expediente" });
    expect(pickHourlyRate({ matterBillingType: "por_horas", matterRateCents: null, clientRateCents: 18000, userRateCents: 12000 })).toEqual({ cents: 18000, source: "cliente" });
    expect(pickHourlyRate({ matterBillingType: "fijo", matterRateCents: 15000, clientRateCents: null, userRateCents: 12000 })).toEqual({ cents: 12000, source: "abogado" });
  });
});

describe("no registrar dos veces el mismo depósito del banco", () => {
  const existing = [{ invoiceId: 7, amountCents: 5000000, paidAt: "2026-12-10", reference: bankPaymentReference("SINPE 123456") }];
  it("detecta el mismo depósito", () => {
    expect(isAlreadyRegistered(existing, { invoiceId: 7, amountCents: 5000000, date: "2026-12-10", reference: "SINPE 123456" })).toBe(true);
  });
  it("otro monto, otra fecha, otra referencia u otra factura sí se admiten", () => {
    expect(isAlreadyRegistered(existing, { invoiceId: 7, amountCents: 4000000, date: "2026-12-10", reference: "SINPE 123456" })).toBe(false);
    expect(isAlreadyRegistered(existing, { invoiceId: 7, amountCents: 5000000, date: "2026-12-11", reference: "SINPE 123456" })).toBe(false);
    expect(isAlreadyRegistered(existing, { invoiceId: 7, amountCents: 5000000, date: "2026-12-10", reference: "SINPE 999" })).toBe(false);
    expect(isAlreadyRegistered(existing, { invoiceId: 8, amountCents: 5000000, date: "2026-12-10", reference: "SINPE 123456" })).toBe(false);
  });
  it("sin referencia se compara como «sin referencia»", () => {
    const sin = [{ invoiceId: 1, amountCents: 100, paidAt: "2026-12-01", reference: bankPaymentReference("") }];
    expect(isAlreadyRegistered(sin, { invoiceId: 1, amountCents: 100, date: "2026-12-01", reference: "   " })).toBe(true);
  });
});
