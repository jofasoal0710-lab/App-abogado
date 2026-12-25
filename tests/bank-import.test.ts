import { describe, expect, it } from "vitest";
import { matchPayments, parseBankCsv, parseBankDate, splitCsvLine, type BankRow, type OpenInvoice } from "../src/lib/bank-import-core";

describe("estado de cuenta (CSV)", () => {
  it("fechas del banco", () => {
    expect(parseBankDate("15/12/2026")).toBe("2026-12-15");
    expect(parseBankDate("5-1-26")).toBe("2026-01-05");
    expect(parseBankDate("2026-12-15")).toBe("2026-12-15");
    expect(parseBankDate("31/02/2026")).toBeNull();
    expect(parseBankDate("hola")).toBeNull();
    expect(parseBankDate("15/12/1999")).toBeNull();
  });
  it("campos con comillas y separador dentro", () => {
    expect(splitCsvLine('a;"b;c";d', ";")).toEqual(["a", "b;c", "d"]);
    expect(splitCsvLine('1,"Pago ""parcial""",x', ",")).toEqual(["1", 'Pago "parcial"', "x"]);
  });
  it("lee un CSV con punto y coma, créditos y débitos, y filas de encabezado extra", () => {
    const csv = ["Banco Ejemplo", "Cuenta 000-000", "Fecha;Descripción;Referencia;Débito;Crédito", "15/12/2026;SINPE Ana Mora Prueba;889900;;250.000,00", "16/12/2026;Pago de luz;1234;12.500,00;", "17/12/2026;Depósito F-2026-0007;445566;;1.130,50", "texto raro"].join("\n");
    const r = parseBankCsv(csv);
    expect(r.error).toBeUndefined();
    expect(r.rows.map((x) => [x.date, x.amountCents])).toEqual([["2026-12-15", 25_000_000], ["2026-12-17", 113_050]]);
    expect(r.debitsSkipped).toBe(1);
    expect(r.invalid).toBe(1);
  });
  it("lee un CSV con comas y una sola columna de monto con signo", () => {
    const csv = "\uFEFFFecha,Detalle,Monto\n2026-12-15,Transferencia,\"150,000.00\"\n2026-12-16,Comisión,-1500.00\n";
    const r = parseBankCsv(csv);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].amountCents).toBe(15_000_000);
    expect(r.debitsSkipped).toBe(1);
  });
  it("avisa cuando no reconoce las columnas o el archivo está vacío", () => {
    expect(parseBankCsv("a,b,c\n1,2,3").error).toMatch(/columnas/);
    expect(parseBankCsv("   \n").error).toMatch(/vacío/);
  });
});

const row = (line: number, amountCents: number, description = "", reference = ""): BankRow => ({ line, date: "2026-12-15", description, reference, amountCents });
const inv = (id: number, number: string, clientName: string, outstandingCents: number): OpenInvoice => ({ id, number, clientName, outstandingCents });

describe("conciliación de depósitos", () => {
  const invoices = [inv(1, "F-2026-0007", "Ana Mora Prueba", 100_000), inv(2, "F-2026-0008", "Comercial Ribera S.A.", 100_000), inv(3, "F-2026-0009", "Luis Vargas Ejemplo", 55_000)];
  it("alta confianza por número de factura", () => {
    const p = matchPayments([row(2, 100_000, "Pago factura 2026-0008")], invoices);
    expect(p[0]).toMatchObject({ invoiceId: 2, confidence: "alta" });
  });
  it("alta confianza por nombre del cliente", () => {
    const p = matchPayments([row(2, 100_000, "SINPE Ana Mora")], invoices);
    expect(p[0]).toMatchObject({ invoiceId: 1, confidence: "alta" });
  });
  it("media si el monto es único y no hay más pistas", () => {
    expect(matchPayments([row(2, 55_000, "Depósito")], invoices)[0]).toMatchObject({ invoiceId: 3, confidence: "media" });
  });
  it("no propone nada si varias facturas tienen ese saldo y no hay pista", () => {
    const p = matchPayments([row(2, 100_000, "Depósito")], invoices)[0];
    expect(p.invoiceId).toBeNull();
    expect(p.reason).toMatch(/Varias/);
  });
  it("sin factura con ese saldo no propone nada", () => {
    expect(matchPayments([row(2, 99_999, "Ana Mora")], invoices)[0]).toMatchObject({ invoiceId: null, confidence: "ninguna" });
  });
  it("una factura no se asigna a dos depósitos", () => {
    const p = matchPayments([row(2, 55_000, "A"), row(3, 55_000, "B")], invoices);
    expect(p.filter((x) => x.invoiceId === 3)).toHaveLength(1);
    expect(p.filter((x) => x.invoiceId === null)).toHaveLength(1);
  });
  it("un nombre muy corto o genérico no basta", () => {
    expect(matchPayments([row(2, 100_000, "Sociedad Anonima del Sol")], invoices)[0].invoiceId).toBeNull();
  });
});
