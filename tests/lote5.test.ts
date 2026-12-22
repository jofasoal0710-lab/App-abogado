import { describe, expect, it } from "vitest";
import { verifyDump, BACKUP_FORMAT, type BackupDump } from "../src/lib/backup-core";
import { MATTER_CHILD_TABLES, TRASH_TABLES } from "../src/lib/trash-core";
import { cleanIdLast4, cleanSignerName, cleanSignTitle, parseSignaturePng, signDays, signStatus } from "../src/lib/signature-core";
import { cleanMessage, cleanReference, MESSAGE_MAX, paymentInstructions } from "../src/lib/portal-extra-core";
import { GO_KEYS, NEW_KEYS, isTypingTarget } from "../src/lib/shortcuts-core";
import { STAGES, isStage, stageLabel } from "../src/lib/stages";

const good = (over: Partial<BackupDump> = {}): BackupDump => {
  const tables: Record<string, Record<string, unknown>[]> = { users: [{ id: 1 }], clients: [{ id: 1 }], matters: [{ id: 1 }, { id: 2 }], documents: [], events: [], invoices: [] };
  return { format: BACKUP_FORMAT, version: 1, createdAt: "2026-12-20T10:00:00Z", migration: { hash: "abc", created_at: "1" }, rows: 4, tables, ...over };
};

describe("verificación de copias", () => {
  it("acepta una copia completa y del mismo esquema", () => {
    const r = verifyDump(good(), { migrationHash: "abc" });
    expect(r.ok).toBe(true);
    expect(r.rows).toBe(4);
  });
  it("detecta una copia cortada (el recuento declarado no coincide)", () => {
    expect(verifyDump(good({ rows: 99 }), { migrationHash: "abc" }).ok).toBe(false);
  });
  it("detecta tablas esenciales ausentes", () => {
    const g = good();
    delete g.tables.invoices;
    g.rows = 4;
    const r = verifyDump(g, { migrationHash: "abc" });
    expect(r.ok).toBe(false);
    expect(r.checks.find((c) => c.label === "Tablas esenciales")?.detail).toContain("invoices");
  });
  it("detecta una copia sin usuarios y otra de otro esquema", () => {
    const g = good();
    g.tables.users = [];
    g.rows = 3;
    expect(verifyDump(g, { migrationHash: "abc" }).ok).toBe(false);
    expect(verifyDump(good(), { migrationHash: "zzz" }).checks.find((c) => c.label === "Esquema")?.ok).toBe(false);
  });
  it.each([null, undefined, 5, "x", {}, { format: "otra", version: 1, tables: {} }, { format: BACKUP_FORMAT, version: 2, tables: {} }])("rechaza %j", (x) => {
    expect(verifyDump(x, { migrationHash: null }).ok).toBe(false);
  });
});

describe("papelera de expedientes", () => {
  it("el expediente es recuperable y sus dependientes están listados", () => {
    expect(TRASH_TABLES.matters.kind).toBe("Expediente");
    for (const t of ["matter_notes", "events", "documents", "writings", "time_entries"]) expect(MATTER_CHILD_TABLES).toContain(t);
    expect(new Set(MATTER_CHILD_TABLES).size).toBe(MATTER_CHILD_TABLES.length);
  });
});

describe("firma del cliente", () => {
  it("valida nombre, cédula y título", () => {
    expect(cleanSignerName("Ana Mora Solís")).toBe("Ana Mora Solís");
    expect(cleanSignerName("Ana")).toBeNull();
    expect(cleanSignerName("Ana 123 Mora")).toBeNull();
    expect(cleanSignerName("<b>Ana</b> Mora")).toBe("bAna/b Mora");
    expect(cleanIdLast4("1234")).toBe("1234");
    expect(cleanIdLast4("12 34")).toBe("1234");
    expect(cleanIdLast4("123")).toBeNull();
    expect(cleanIdLast4("12a4")).toBeNull();
    expect(cleanSignTitle("  Poder   especial ")).toBe("Poder especial");
    expect(cleanSignTitle("ab")).toBeNull();
  });
  it("días de validez entre 1 y 30", () => {
    expect(signDays("7")).toBe(7);
    expect(signDays(0)).toBeNull();
    expect(signDays(31)).toBeNull();
    expect(signDays("1.5")).toBeNull();
  });
  it("solo acepta un PNG real y de tamaño razonable", () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(400, 1)]);
    expect(parseSignaturePng(`data:image/png;base64,${png.toString("base64")}`)?.bytes).toBe(408);
    const fake = Buffer.alloc(408, 7);
    expect(parseSignaturePng(`data:image/png;base64,${fake.toString("base64")}`)).toBeNull();
    expect(parseSignaturePng(`data:image/jpeg;base64,${png.toString("base64")}`)).toBeNull();
    expect(parseSignaturePng("data:image/png;base64,AAAA")).toBeNull();
    expect(parseSignaturePng(`data:image/png;base64,${Buffer.concat([png, Buffer.alloc(400_000)]).toString("base64")}`)).toBeNull();
    expect(parseSignaturePng("javascript:alert(1)")).toBeNull();
  });
  it("el estado manda la firma sobre la revocación y la caducidad", () => {
    const now = new Date("2026-12-22T12:00:00Z");
    const future = new Date("2026-12-30T00:00:00Z");
    const past = new Date("2026-12-01T00:00:00Z");
    expect(signStatus({ revokedAt: null, expiresAt: future, signedAt: null }, now)).toBe("pendiente");
    expect(signStatus({ revokedAt: null, expiresAt: past, signedAt: null }, now)).toBe("caducada");
    expect(signStatus({ revokedAt: past, expiresAt: future, signedAt: null }, now)).toBe("revocada");
    expect(signStatus({ revokedAt: past, expiresAt: past, signedAt: past }, now)).toBe("firmada");
  });
});

describe("mensajes y avisos de pago del portal", () => {
  it("limpia y limita los mensajes", () => {
    expect(cleanMessage("  Hola\r\n\r\n\r\n\r\nqué tal\u0000  ")).toBe("Hola\n\nqué tal");
    expect(cleanMessage("   ")).toBeNull();
    expect(cleanMessage("a".repeat(MESSAGE_MAX))?.length).toBe(MESSAGE_MAX);
    expect(cleanMessage("a".repeat(MESSAGE_MAX + 1))).toBeNull();
  });
  it("valida el comprobante", () => {
    expect(cleanReference(" SINPE 20261212 ")).toBe("SINPE 20261212");
    expect(cleanReference("ab")).toBeNull();
    expect(cleanReference("x".repeat(41))).toBeNull();
    expect(cleanReference("<script>")).toBe("script");
  });
  it("arma las instrucciones de pago solo con lo configurado", () => {
    expect(paymentInstructions({ sinpe: "", iban: "" })).toEqual([]);
    expect(paymentInstructions({ sinpe: "8888-0000", iban: "" })).toEqual(["SINPE Móvil: 8888-0000"]);
    expect(paymentInstructions({ sinpe: "8888-0000", iban: "CR05 0000" })).toHaveLength(2);
  });
});

describe("atajos y etapas", () => {
  it("no hay teclas repetidas", () => {
    expect(new Set(Object.keys(GO_KEYS)).size).toBe(Object.keys(GO_KEYS).length);
    expect(new Set(Object.keys(NEW_KEYS)).size).toBe(Object.keys(NEW_KEYS).length);
  });
  it("no se activan al escribir", () => {
    expect(isTypingTarget({ tagName: "INPUT" } as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget({ tagName: "TEXTAREA" } as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget({ tagName: "DIV", isContentEditable: true } as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget({ tagName: "BODY" } as unknown as EventTarget)).toBe(false);
  });
  it("las etapas son un conjunto cerrado", () => {
    expect(STAGES.length).toBeGreaterThanOrEqual(6);
    expect(isStage("prueba")).toBe(true);
    expect(isStage("inventada")).toBe(false);
    expect(stageLabel("sentencia")).toBeTruthy();
  });
});
