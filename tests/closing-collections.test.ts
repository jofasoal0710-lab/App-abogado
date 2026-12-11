import { describe, it, expect } from "vitest";
import { closingChecks, closingWarnings, buildClosingLetter, hoursLabel } from "../src/lib/matter-closing";
import { agingBucket, daysOverdue, suggestedTone, buildCollectionMessage, agingTotals } from "../src/lib/collections";
import { diffWords, diffStats } from "../src/lib/word-diff";

const clean = { pendingEvents: 0, overdueEvents: 0, unbilledMinutes: 0, unbilledCents: 0, openInvoices: [], draftInvoices: 0, fundBalanceCents: 0, openRequests: 0 };

describe("cierre de expediente", () => {
  it("sin pendientes no hay avisos", () => {
    expect(closingWarnings(closingChecks(clean))).toEqual([]);
  });
  it("detecta cada pendiente", () => {
    const w = closingWarnings(
      closingChecks({ ...clean, pendingEvents: 1, overdueEvents: 1, unbilledMinutes: 90, unbilledCents: 4500000, openInvoices: [{ number: "F-1", outstandingCents: 100 }], draftInvoices: 2, fundBalanceCents: 500, openRequests: 1 }),
    );
    expect(w.map((c) => c.key)).toEqual(["plazos", "horas", "facturas", "borradores", "fondos", "pedidos"]);
    expect(w[0].detail).toContain("2 pendientes");
    expect(w[0].detail).toContain("1 ya vencido");
    expect(w[1].detail).toContain("1 h 30 min");
  });
  it("fondos negativos también avisan", () => {
    const f = closingChecks({ ...clean, fundBalanceCents: -100 }).find((c) => c.key === "fondos")!;
    expect(f.ok).toBe(false);
    expect(f.detail).toContain("negativo");
  });
  it("formato de horas", () => {
    expect(hoursLabel(45)).toBe("45 min");
    expect(hoursLabel(120)).toBe("2 h");
  });
  it("carta de cierre con saldo y fondos", () => {
    const t = buildClosingLetter({ clientName: "Ana Prueba Ficticia", matterTitle: "Cobro", matterNumber: "EXP-1", firmName: "Despacho", senderName: "Lic. X", date: "11/12/2026", outcome: "Sentencia favorable", fundBalanceCents: 1000, outstandingCents: 2000, place: "San José" });
    expect(t).toMatch(/^San José, 11\/12\/2026/);
    expect(t).toContain("EXP-1");
    expect(t).toContain("Resultado: Sentencia favorable");
    expect(t).toContain("saldo pendiente");
    expect(t).toContain("Conservamos");
    expect(t).toContain("Ana");
  });
  it("carta sin saldo", () => {
    const t = buildClosingLetter({ clientName: "Ana", matterTitle: "C", matterNumber: "E", firmName: "D", senderName: "S", date: "d", fundBalanceCents: 0, outstandingCents: 0 });
    expect(t).toContain("No queda ningún saldo");
    expect(t).not.toContain("Conservamos");
    expect(t).not.toContain("Resultado:");
  });
});

describe("cobros", () => {
  it("días de atraso y tramos", () => {
    expect(daysOverdue("2026-12-01", "2026-12-11")).toBe(10);
    expect(daysOverdue("2026-12-20", "2026-12-11")).toBe(-9);
    expect(daysOverdue(null, "2026-12-11")).toBe(0);
    expect([0, 1, 30, 31, 60, 61, 90, 91].map(agingBucket)).toEqual(["al_dia", "1_30", "1_30", "31_60", "31_60", "61_90", "61_90", "90_mas"]);
  });
  it("tono sugerido", () => {
    expect(suggestedTone(10)).toBe("amable");
    expect(suggestedTone(45)).toBe("firme");
    expect(suggestedTone(95)).toBe("ultimo");
  });
  it("mensajes en tres tonos", () => {
    const base = { clientName: "Luis Muestra Ficticio", invoices: [{ number: "F-7", dueDate: "2026-11-01", outstandingCents: 1500000 }], firmName: "Despacho", senderName: "Lic. Y" };
    const a = buildCollectionMessage({ ...base, tone: "amable" });
    const f = buildCollectionMessage({ ...base, tone: "firme" });
    const u = buildCollectionMessage({ ...base, tone: "ultimo" });
    expect(a).toContain("Hola Luis");
    expect(a).toContain("F-7");
    expect(f).toContain("8 días");
    expect(u).toContain("ÚLTIMO AVISO");
    for (const m of [a, f, u]) expect(m).toContain("Lic. Y");
  });
  it("totales por tramo", () => {
    const t = agingTotals([{ clientId: 1, clientName: "x", phone: null, email: null, totalCents: 0, overdueCents: 0, maxDaysOverdue: 0, invoices: [{ id: 1, number: "1", dueDate: null, outstandingCents: 5, daysOverdue: 0 }, { id: 2, number: "2", dueDate: null, outstandingCents: 7, daysOverdue: 95 }] }]);
    expect(t.al_dia).toBe(5);
    expect(t["90_mas"]).toBe(7);
  });
});

describe("comparación de versiones", () => {
  it("textos iguales", () => {
    expect(diffWords("hola mundo", "hola mundo")).toEqual([{ type: "same", text: "hola mundo" }]);
  });
  it("marca lo agregado y lo quitado", () => {
    const d = diffWords("el plazo es de tres días", "el plazo es de cinco días hábiles");
    expect(d.filter((p) => p.type === "del").map((p) => p.text.trim())).toContain("tres");
    expect(d.filter((p) => p.type === "add").map((p) => p.text).join("")).toContain("cinco");
    expect(d.filter((p) => p.type === "add").map((p) => p.text).join("")).toContain("hábiles");
    const rebuiltAfter = d.filter((p) => p.type !== "del").map((p) => p.text).join("");
    const rebuiltBefore = d.filter((p) => p.type !== "add").map((p) => p.text).join("");
    expect(rebuiltAfter).toBe("el plazo es de cinco días hábiles");
    expect(rebuiltBefore).toBe("el plazo es de tres días");
    expect(diffStats(d)).toEqual({ added: 2, removed: 1 });
  });
  it("desde vacío", () => {
    expect(diffWords("", "nuevo texto")).toEqual([{ type: "add", text: "nuevo texto" }]);
  });
  it("texto muy largo no se cuelga y reconstruye ambos lados", () => {
    const a = Array.from({ length: 6000 }, (_, i) => `palabra${i}`).join(" ");
    const b = a.replace("palabra10 ", "cambio ").replace("palabra5000", "otra");
    const t0 = Date.now();
    const d = diffWords(a, b);
    expect(Date.now() - t0).toBeLessThan(5000);
    expect(d.filter((p) => p.type !== "del").map((p) => p.text).join("")).toBe(b);
    expect(d.filter((p) => p.type !== "add").map((p) => p.text).join("")).toBe(a);
  });
});

describe("buildSimplePdf", () => {
  it("acepta saltos de línea en celdas, encabezado y párrafos", async () => {
    const { buildSimplePdf } = await import("../src/lib/simple-pdf");
    const pdf = await buildSimplePdf({
      title: "Prueba\ncon salto",
      header: ["Línea 1\nLínea 2"],
      blocks: [
        { kind: "heading", text: "Título\r\ncon salto" },
        { kind: "paragraph", text: "Uno\nDos" },
        { kind: "table", columns: [{ label: "Detalle", width: 300 }], rows: [["Celda\ncon salto"]] },
      ],
      footer: "Pie\nde página",
    });
    expect(pdf.byteLength).toBeGreaterThan(500);
  });
});
