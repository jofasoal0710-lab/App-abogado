import { describe, expect, it } from "vitest";
import { cleanTaskLine, followupDueDefault, followupLines, MAX_FOLLOWUP, nextCallDefault, nextCallTitle, validDueDate } from "../src/lib/video-followup-core";

describe("tareas de seguimiento de la cita", () => {
  it("limpia viñetas y espacios", () => {
    expect(cleanTaskLine("  • Enviar   el comprobante ")).toBe("Enviar el comprobante");
    expect(cleanTaskLine("2) Firmar el viernes")).toBe("Firmar el viernes");
    expect(cleanTaskLine("ab")).toBeNull();
    expect(cleanTaskLine("x".repeat(251))).toBeNull();
    expect(cleanTaskLine("")).toBeNull();
  });
  it("una tarea por línea no vacía, sin repetidas y con tope", () => {
    expect(followupLines("Revisar la cláusula\n\n- revisar la cláusula\nFirmar el contrato\r\n• Enviar depósito")).toEqual(["Revisar la cláusula", "Firmar el contrato", "Enviar depósito"]);
    expect(followupLines(null)).toEqual([]);
    const many = Array.from({ length: 40 }, (_, i) => `Tarea número ${i}`).join("\n");
    expect(followupLines(many)).toHaveLength(MAX_FOLLOWUP);
  });
  it("la fecha sugerida es de tres días hábiles después", () => {
    expect(followupDueDefault(new Date("2026-12-21T10:00"))).toBe("2026-12-24"); // lunes → jueves
    expect(followupDueDefault(new Date("2026-12-23T10:00"))).toBe("2026-12-29"); // salta feriado del 25 y el fin de semana
  });
  it("valida la fecha límite", () => {
    const today = new Date("2026-12-23T10:00");
    expect(validDueDate("2026-12-23", today)).toBe(true);
    expect(validDueDate("2026-12-22", today)).toBe(false);
    expect(validDueDate("2027-12-24", today)).toBe(true);
    expect(validDueDate("2028-01-30", today)).toBe(false);
    expect(validDueDate("2026-02-30", today)).toBe(false);
    expect(validDueDate("mañana", today)).toBe(false);
  });
  it("la próxima cita cae una semana después, en día hábil, a la misma hora", () => {
    expect(nextCallDefault(new Date("2026-12-23T16:30"))).toBe("2026-12-30T16:30");
    // 18 dic + 7 = 25 dic (feriado) → pasa al siguiente día hábil
    expect(nextCallDefault(new Date("2026-12-18T09:05"))).toBe("2026-12-28T09:05");
  });
  it("el asunto de seguimiento no se acumula", () => {
    expect(nextCallTitle("Revisión del contrato")).toBe("Seguimiento: Revisión del contrato");
    expect(nextCallTitle("Seguimiento: Revisión del contrato")).toBe("Seguimiento: Revisión del contrato");
    expect(nextCallTitle("  ")).toBe("Seguimiento: Cita en video");
    expect(nextCallTitle("x".repeat(300)).length).toBe(120);
  });
});
