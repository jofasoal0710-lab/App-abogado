import { describe, expect, it } from "vitest";
import { codeForArea, getNotificationKind, judicialClosure, NOTIFICATION_KINDS, proposeDeadlines } from "../src/lib/notification-deadlines";

describe("plazos por notificación", () => {
  it("cada tipo tiene plazos con días y artículo", () => {
    expect(new Set(NOTIFICATION_KINDS.map((k) => k.id)).size).toBe(NOTIFICATION_KINDS.length);
    for (const k of NOTIFICATION_KINDS) {
      expect(k.deadlines.length).toBeGreaterThan(0);
      for (const d of k.deadlines) {
        expect(d.days).toBeGreaterThan(0);
        expect(d.article).toMatch(/art/);
      }
    }
  });

  it("código según la materia", () => {
    expect(codeForArea("penal")).toBe("cpp");
    expect(codeForArea("familia")).toBe("cpf");
    expect(codeForArea("civil")).toBe("cpc");
    expect(codeForArea("laboral")).toBe("cpc");
  });

  it("apelación de sentencia CPC: 5 días hábiles desde el día siguiente", () => {
    // Viernes 11/12/2026: corre desde el lunes 14; vence el viernes 18.
    const [d] = proposeDeadlines("cpc.sentencia", "2026-12-11");
    expect(d.due).toBe("2026-12-18");
    expect(d.title).toContain("CPC art. 67");
  });

  it("auto CPC propone revocatoria y apelación (3 días)", () => {
    const r = proposeDeadlines("cpc.auto", "2026-12-11");
    expect(r.map((d) => d.key)).toEqual(["revocatoria", "apelacion"]);
    expect(r.every((d) => d.due === "2026-12-16")).toBe(true);
  });

  it("salta feriados nacionales", () => {
    // Martes 14/04/2026 → 3 días: 15, 16 y 17 (el 11 de abril es sábado; no afecta). Con el Jueves Santo 02/04/2026:
    const [d] = proposeDeadlines("cpp.resolucion", "2026-03-31");
    // 01/04 miércoles, 02 y 03 feriados (Jueves y Viernes Santo), 06/04 lunes, 07/04 martes.
    expect(d.due).toBe("2026-04-07");
  });

  it("el cierre colectivo alarga el plazo", () => {
    const sin = proposeDeadlines("cpc.sumario", "2026-12-18")[0].due;
    const con = proposeDeadlines("cpc.sumario", "2026-12-18", { closure: true })[0].due;
    expect(sin < con).toBe(true);
    expect(judicialClosure("2026-12-18")).toContain("2026-12-29");
    expect(judicialClosure("2026-12-18")).not.toContain(con);
  });

  it("rechaza tipo o fecha no válidos", () => {
    expect(proposeDeadlines("nada", "2026-12-11")).toEqual([]);
    expect(proposeDeadlines("cpc.auto", "11/12/2026")).toEqual([]);
    expect(getNotificationKind(undefined)).toBeUndefined();
  });
});
