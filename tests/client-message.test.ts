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
