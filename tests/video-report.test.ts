import { describe, expect, it } from "vitest";
import { roomReportFilename, roomReportInput, type RoomReportData } from "../src/lib/video-report-core";
import { buildSimplePdf } from "../src/lib/simple-pdf";

const base: RoomReportData = {
  firmName: "Despacho Ejemplo",
  firmLines: ["3-101-000000", "San José"],
  title: "Revisión del contrato",
  matterNumber: "EXP-2026-0001",
  matterTitle: "Cobro de certificaciones",
  lawyer: "Lucía Fernández",
  guest: "Ana Mora Prueba",
  startedAt: new Date("2026-12-22T15:00:00Z"),
  minutes: 1,
  recorded: false,
  shown: ["10:02 a. m. · documento «Contrato.pdf»"],
  comments: [{ id: 1, at: "2026-12-22T15:05:00Z", docName: "Contrato.pdf", page: 2, body: "¿Y si no firmo?" }],
  summary: "Hola Ana.\n\nEsto conversamos:\n• Revisar\n",
};

describe("resumen de la cita en PDF", () => {
  it("lleva datos, resumen, lo mostrado y los comentarios", () => {
    const input = roomReportInput(base);
    const text = JSON.stringify(input);
    expect(input.header[0]).toBe("Despacho Ejemplo");
    expect(text).toContain("EXP-2026-0001");
    expect(text).toContain("1 minuto");
    expect(text).not.toContain("..");
    expect(text).toContain("La cita no se grabó.");
    expect(text).toContain("Contrato.pdf, pág. 2");
    expect(text).toContain("¿Y si no firmo?");
    expect(input.blocks.filter((b) => b.kind === "paragraph" && /Revisar|Hola Ana/.test(b.text))).toHaveLength(2);
  });
  it("sin comentarios ni presentación no agrega esas secciones", () => {
    const text = JSON.stringify(roomReportInput({ ...base, shown: [], comments: [], recorded: true, minutes: 12 }));
    expect(text).not.toContain("Sus comentarios");
    expect(text).not.toContain("Lo que se le mostró");
    expect(text).toContain("12 minutos");
    expect(text).toContain("se grabó con el consentimiento");
  });
  it("limita el resumen a 60 líneas", () => {
    const summary = Array.from({ length: 200 }, (_, i) => `línea ${i}`).join("\n");
    const lines = roomReportInput({ ...base, summary }).blocks.filter((b) => b.kind === "paragraph" && b.text.startsWith("línea"));
    expect(lines).toHaveLength(60);
  });
  it("el PDF se genera de verdad", async () => {
    const bytes = await buildSimplePdf(roomReportInput(base));
    expect(Buffer.from(bytes.subarray(0, 4)).toString()).toBe("%PDF");
    expect(bytes.length).toBeGreaterThan(800);
  });
  it("el nombre de archivo es seguro", () => {
    expect(roomReportFilename("EXP-2026-0001", new Date("2026-12-22T15:00:00Z"))).toBe("resumen-cita-EXP-2026-0001-2026-12-22.pdf");
    expect(roomReportFilename("../../etc/passwd", new Date("2026-01-02T00:00:00Z"))).toBe("resumen-cita-etc-passwd-2026-01-02.pdf");
    expect(roomReportFilename("", new Date("2026-01-02T00:00:00Z"))).toBe("resumen-cita-expediente-2026-01-02.pdf");
  });
});
