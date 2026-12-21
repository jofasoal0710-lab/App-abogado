import { describe, expect, it } from "vitest";
import { cleanShareLabel, formatSharePassword, looksLikeShareToken, normalizeSharePassword, PASSWORD_ALPHABET, shareDays, shareStatus } from "../src/lib/video-share-core";

describe("enlace para ver una grabación", () => {
  it("días de validez: entero de 1 a 30", () => {
    for (const ok of [1, 7, 30, "7", " 15 "]) expect(shareDays(ok)).not.toBeNull();
    for (const bad of [0, 31, -1, 1.5, "", "abc", "7 días", null, undefined, NaN, Infinity]) expect(shareDays(bad as never)).toBeNull();
  });
  it("el token tiene 43 caracteres seguros", () => {
    expect(looksLikeShareToken("a".repeat(43))).toBe(true);
    for (const bad of ["", "a".repeat(42), "a".repeat(44), "a".repeat(42) + "/", "a".repeat(42) + " "]) expect(looksLikeShareToken(bad)).toBe(false);
  });
  it("estado: revocado gana sobre caducado; vence justo en la hora", () => {
    const now = new Date("2026-12-21T12:00:00Z");
    expect(shareStatus({ revokedAt: null, expiresAt: new Date("2026-12-22T00:00:00Z") }, now)).toBe("activo");
    expect(shareStatus({ revokedAt: null, expiresAt: now }, now)).toBe("caducado");
    expect(shareStatus({ revokedAt: new Date(), expiresAt: new Date("2030-01-01") }, now)).toBe("revocado");
    expect(shareStatus({ revokedAt: new Date(), expiresAt: new Date("2020-01-01") }, now)).toBe("revocado");
  });
  it("etiqueta: sin saltos ni marcado, entre 2 y 60", () => {
    expect(cleanShareLabel("  Keila\nSolano  ")).toBe("Keila Solano");
    expect(cleanShareLabel("<b>x</b>y")).toBe("bx/by");
    expect(cleanShareLabel("a")).toBeNull();
    expect(cleanShareLabel("   ")).toBeNull();
    expect(cleanShareLabel("x".repeat(100))).toHaveLength(60);
  });
  it("contraseña: alfabeto sin letras que se confunden y entrada tolerante", () => {
    for (const c of "0O1lI") expect(PASSWORD_ALPHABET).not.toContain(c);
    expect(formatSharePassword("abcdefghjk")).toBe("abcde-fghjk");
    expect(normalizeSharePassword(" ABCDE-fghjk ")).toBe("abcdefghjk");
    expect(normalizeSharePassword(formatSharePassword("abcdefghjk"))).toBe("abcdefghjk");
  });
});
