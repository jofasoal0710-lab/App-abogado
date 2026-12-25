import { describe, expect, it } from "vitest";
import { averageRating, cleanComment, cleanRating, feedbackMessage, feedbackStatus, looksLikeFeedbackToken, stars } from "../src/lib/feedback-core";

describe("opinión del cliente", () => {
  it("solo vale de 1 a 5 estrellas enteras", () => {
    for (const ok of [1, 2, 3, 4, 5, "1", "5"]) expect(cleanRating(ok)).toBe(Number(ok));
    for (const bad of [0, 6, -1, 2.5, "", "abc", "10", null, undefined, NaN, "3.5"]) expect(cleanRating(bad)).toBeNull();
  });
  it("limpia y acota el comentario", () => {
    expect(cleanComment("  muy   bien \n\n\n\n gracias ")).toBe("muy bien \n\n gracias");
    expect(cleanComment("   ")).toBeNull();
    expect(cleanComment("a".repeat(5000))).toHaveLength(1000);
    expect(cleanComment("hola\u0000mundo")).toBe("holamundo");
  });
  it("reconoce la forma del token", () => {
    expect(looksLikeFeedbackToken("A".repeat(43))).toBe(true);
    expect(looksLikeFeedbackToken("A".repeat(42))).toBe(false);
    expect(looksLikeFeedbackToken("../etc/passwd")).toBe(false);
    expect(looksLikeFeedbackToken(undefined)).toBe(false);
  });
  it("el estado depende de si contestó y de la caducidad", () => {
    const now = new Date("2026-12-24T12:00:00Z");
    expect(feedbackStatus({ answeredAt: null, expiresAt: new Date("2027-01-10") }, now)).toBe("pendiente");
    expect(feedbackStatus({ answeredAt: null, expiresAt: new Date("2026-12-24T11:00:00Z") }, now)).toBe("caducada");
    expect(feedbackStatus({ answeredAt: new Date("2026-12-20"), expiresAt: new Date("2026-12-01") }, now)).toBe("contestada");
  });
  it("el mensaje saluda solo si hay nombre y lleva el enlace", () => {
    expect(feedbackMessage({ guest: "Ana", firm: "Despacho Ejemplo", link: "https://x.test/opinion?t=1" })).toContain("Hola Ana, gracias por confiar en Despacho Ejemplo.");
    expect(feedbackMessage({ guest: null, firm: "D", link: "https://x.test/opinion?t=1" })).toMatch(/^Hola, gracias/);
    expect(feedbackMessage({ guest: null, firm: "D", link: "https://x.test/opinion?t=1" })).toContain("https://x.test/opinion?t=1");
  });
  it("promedio con un decimal e ignora lo inválido", () => {
    expect(averageRating([5, 4, 4])).toBe(4.3);
    expect(averageRating([])).toBeNull();
    expect(averageRating([0, 9, 3])).toBe(3);
    expect(stars(4)).toBe("★★★★☆");
    expect(stars(9)).toBe("★★★★★");
  });
});
