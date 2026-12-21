import { describe, expect, it } from "vitest";
import { callMinutes, callWindow, confirmationLabel, connectionQuality, inviteText, reminderText, startsSoon, summaryText, untilText, waLink, waPhone, weakConnection } from "../src/lib/video-sched";

const at = new Date("2026-12-22T15:00:00");
const base = { guest: "Ana Pérez", lawyer: "Lucía Fernández", firm: "Despacho Ejemplo", startsAt: at, minutes: 30, link: "https://x.test/cita/entrar?t=abc" };

describe("duración y ventana", () => {
  it("duración: vacío=30, 5..240", () => {
    expect(callMinutes("")).toBe(30);
    expect(callMinutes("45")).toBe(45);
    for (const bad of ["4", "241", "1.5", "abc", "-5"]) expect(callMinutes(bad)).toBeNull();
  });
  it("el enlace abre 15 min antes y caduca 30 min después del final", () => {
    const w = callWindow(at, 30);
    expect(at.getTime() - w.opensAt.getTime()).toBe(15 * 60_000);
    expect(w.expiresAt.getTime() - at.getTime()).toBe(60 * 60_000);
  });
});

describe("mensajes", () => {
  it("la invitación trae saludo, día, enlace y no inventa nada", () => {
    const t = inviteText(base);
    expect(t).toContain("Hola Ana Pérez,");
    expect(t).toContain("Lucía Fernández");
    expect(t).toContain("22 de diciembre");
    expect(t).toContain("https://x.test/cita/entrar?t=abc");
    expect(t).toContain("15 minutos antes");
  });
  it("sin fecha, la invitación es la de siempre y sin nombre saluda a secas", () => {
    const t = inviteText({ ...base, guest: null, startsAt: null });
    expect(t.startsWith("Hola, le escribe")).toBe(true);
    expect(t).not.toContain("minutos antes");
  });
  it("recordatorios: día antes y una hora antes", () => {
    expect(reminderText("dia", base)).toContain("mañana");
    expect(reminderText("hora", base)).toContain("dentro de una hora");
    expect(reminderText("hora", base)).toContain(base.link);
  });
  it("teléfono para WhatsApp", () => {
    expect(waPhone("8888-1234")).toBe("50688881234");
    expect(waPhone("+506 8888 1234")).toBe("50688881234");
    expect(waPhone("123")).toBeNull();
    expect(waPhone(null)).toBeNull();
    expect(waLink("hola mundo", "88881234")).toBe("https://wa.me/50688881234?text=hola%20mundo");
    expect(waLink("hola")).toBe("https://wa.me/?text=hola");
  });
  it("resumen: una viñeta por línea y sin viñetas repetidas", () => {
    const t = summaryText({ guest: "Ana", lawyer: "Lucía", firm: "D", when: at, notes: "- Enviar cédula\n\n* Firmar poder\n  Pagar timbres" });
    expect(t).toContain("• Enviar cédula");
    expect(t).toContain("• Firmar poder");
    expect(t).toContain("• Pagar timbres");
    expect(t).not.toContain("• •");
    expect(summaryText({ guest: null, lawyer: "L", firm: "D", when: at, notes: "  " })).toContain("Quedo atento");
  });
});

describe("momento de la cita", () => {
  const room = { scheduledAt: at, durationMinutes: 30, status: "abierta" };
  it("próxima, en curso y pasada", () => {
    expect(startsSoon(room, new Date("2026-12-22T14:00:00"))).toBe(true);
    expect(startsSoon(room, new Date("2026-12-22T15:10:00"))).toBe(true);
    expect(startsSoon(room, new Date("2026-12-22T16:10:00"))).toBe(false);
    expect(startsSoon(room, new Date("2026-12-19T15:00:00"))).toBe(false);
    expect(startsSoon({ ...room, status: "finalizada" }, new Date("2026-12-22T14:00:00"))).toBe(false);
    expect(startsSoon({ ...room, scheduledAt: null }, new Date("2026-12-22T14:00:00"))).toBe(false);
  });
  it("cuánto falta", () => {
    expect(untilText(at, new Date("2026-12-22T14:48:00"))).toBe("en 12 min");
    expect(untilText(at, new Date("2026-12-22T15:00:00"))).toBe("ahora");
    expect(untilText(at, new Date("2026-12-22T15:20:00"))).toBe("en curso");
    expect(untilText(at, new Date("2026-12-22T12:00:00"))).toBe("en 3 h");
    expect(untilText(at, new Date("2026-12-21T10:00:00"))).toBe("mañana");
  });
  it("etiquetas de confirmación", () => {
    expect(confirmationLabel("confirmada")).toBe("Confirmó");
    expect(confirmationLabel("otra_hora")).toBe("Pidió otra hora");
    expect(confirmationLabel("pendiente")).toBe("Sin confirmar");
  });
});

describe("calidad de la conexión", () => {
  it("umbrales", () => {
    expect(connectionQuality({ lossPct: 0, rttMs: 80, jitterMs: 10 })).toBe("buena");
    expect(connectionQuality({ lossPct: 4, rttMs: 80, jitterMs: 10 })).toBe("regular");
    expect(connectionQuality({ lossPct: 10, rttMs: 80, jitterMs: 10 })).toBe("debil");
    expect(connectionQuality({ lossPct: 0, rttMs: 800, jitterMs: null })).toBe("debil");
    expect(connectionQuality({ lossPct: 0, rttMs: null, jitterMs: null })).toBe("buena");
  });
  it("solo avisa con dos muestras débiles seguidas", () => {
    expect(weakConnection(["debil"])).toBe(false);
    expect(weakConnection(["buena", "debil"])).toBe(false);
    expect(weakConnection(["buena", "debil", "debil"])).toBe(true);
  });
});
