import { describe, expect, it } from "vitest";
import { buildClientMessage, firstName, whatsappLink } from "../src/lib/client-message";

const base = { clientName: "Ana Ficticia Mora", matterNumber: "EXP-2026-0003", matterTitle: "Reclamo laboral", statusLabel: "Abierto", portalShared: false, firmName: "Despacho Ejemplo", senderName: "Lucía Prueba" };

describe("mensaje al cliente", () => {
  it("saluda por el nombre y da el estado", () => {
    const t = buildClientMessage(base);
    expect(t.startsWith("Hola, Ana:")).toBe(true);
    expect(t).toContain("EXP-2026-0003");
    expect(t).toContain("Estado actual: abierto.");
    expect(t).toContain("no hay audiencias");
    expect(t).not.toContain("portal");
  });
  it("incluye la próxima audiencia y el portal si está compartido", () => {
    const t = buildClientMessage({ ...base, portalShared: true, nextHearing: { when: "15/01/2027 a las 09:00", place: "Juzgado de Trabajo de Ejemplo", mode: "Presencial" } });
    expect(t).toContain("Próxima audiencia: 15/01/2027 a las 09:00 (Presencial, Juzgado de Trabajo de Ejemplo)");
    expect(t).toContain("portal de cliente");
  });
  it("empresas: nombre completo", () => {
    expect(firstName("Sociedad Ejemplo S.A.")).toBe("Sociedad Ejemplo S.A.");
    expect(firstName("Inversiones Montaña Azul Ficticia S.A.")).toBe("Inversiones Montaña Azul Ficticia S.A.");
    expect(firstName("Distribuidora del Valle Ejemplo Ltda.")).toBe("Distribuidora del Valle Ejemplo Ltda.");
    expect(firstName("Montaña Azul Ejemplo S.A.")).toBe("Montaña Azul Ejemplo S.A.");
    expect(firstName("Carolina Jiménez Ejemplo")).toBe("Carolina");
    expect(firstName("Sara Ejemplo")).toBe("Sara");
  });
  it("WhatsApp con prefijo de Costa Rica", () => {
    expect(whatsappLink("8888-0000", "hola")).toBe("https://wa.me/50688880000?text=hola");
    expect(whatsappLink(null, "a b")).toBe("https://wa.me/?text=a%20b");
  });
});

import { buildWeeklySummary } from "../src/lib/client-message";

describe("resumen de la semana", () => {
  const base = { clientName: "Elena Marín Soto", matterNumber: "EXP-1", matterTitle: "Pensión alimentaria", statusLabel: "En trámite", done: [], notifications: [], upcoming: [], portalShared: false, firmName: "Despacho Ejemplo", senderName: "Lucía Fernández" };
  it("sin novedades lo dice con claridad", () => {
    const t = buildWeeklySummary(base);
    expect(t).toContain("Hola, Elena:");
    expect(t).toContain("Sin novedades");
    expect(t).toContain("no hay audiencias ni reuniones programadas");
  });
  it("lista lo ocurrido y lo que viene, sin datos internos", () => {
    const t = buildWeeklySummary({ ...base, done: [{ kind: "Audiencia", when: "15/12/2026, 9:00 a. m." }], notifications: [{ label: "Sentencia", on: "16/12/2026" }], upcoming: [{ kind: "Reunión", when: "28/12/2026, 2:00 p. m.", place: "Oficina" }], portalShared: true });
    expect(t).toContain("• Audiencia: 15/12/2026, 9:00 a. m.")
    expect(t).not.toContain("m..");
    expect(t).toContain("notificación del juzgado (sentencia)");
    expect(t).toContain("• Reunión: 28/12/2026, 2:00 p. m., Oficina.");
    expect(t).toContain("portal de cliente");
    expect(t).not.toMatch(/plazo|nota interna/i);
  });
  it("una empresa se nombra completa", () => {
    expect(buildWeeklySummary({ ...base, clientName: "Construcciones Ribera S.A." })).toContain("Hola, Construcciones Ribera S.A.:");
  });
});
