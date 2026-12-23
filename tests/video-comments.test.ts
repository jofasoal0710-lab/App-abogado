import { describe, expect, it } from "vitest";
import { MAX_COMMENT_CHARS, cleanComment, commentContext, commentLines } from "../src/lib/video-comments-core";

describe("comentarios del cliente en la cita", () => {
  it("limpia espacios y saltos, y rechaza lo vacío o demasiado largo", () => {
    expect(cleanComment("  ¿Por   qué\n3 meses?  ")).toBe("¿Por qué 3 meses?");
    expect(cleanComment("   ")).toBeNull();
    expect(cleanComment("")).toBeNull();
    expect(cleanComment("a".repeat(MAX_COMMENT_CHARS))).toHaveLength(MAX_COMMENT_CHARS);
    expect(cleanComment("a".repeat(MAX_COMMENT_CHARS + 1))).toBeNull();
    expect(cleanComment(42)).toBeNull();
    expect(cleanComment(null)).toBeNull();
  });
  it("quita caracteres de control", () => {
    expect(cleanComment("hola\u0000\u0007 mundo")).toBe("hola mundo");
  });
  it("dice a qué se refería", () => {
    expect(commentContext({ docName: "Poder.pdf", page: 2 })).toBe("Poder.pdf, pág. 2");
    expect(commentContext({ docName: "Foto.png", page: 1 })).toBe("Foto.png");
    expect(commentContext({ docName: null, page: null })).toBe("sin documento a la vista");
  });
  it("las líneas de la nota llevan hora, documento y texto", () => {
    const out = commentLines([{ id: 1, at: "2026-12-22T15:05:00Z", docName: "Poder.pdf", page: 3, body: "¿Y si no firmo?" }], (d) => `${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, "0")}`);
    expect(out).toEqual(["15:05 · Poder.pdf, pág. 3: «¿Y si no firmo?»"]);
  });
});
