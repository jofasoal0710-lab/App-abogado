import { describe, expect, it } from "vitest";
import { canPresentName, MAX_PAGE, pageNumber, presentationSrc, presentKind } from "../src/lib/video-present-core";

describe("presentar un documento en la cita", () => {
  it("solo PDF e imágenes", () => {
    for (const ok of ["a.pdf", "A.PDF", "foto.png", "x.JPG", "x.jpeg", "x.gif", "x.webp", "a.b.pdf"]) expect(canPresentName(ok), ok).toBe(true);
    for (const bad of ["a.docx", "a.doc", "a.txt", "a.html", "a.svg", "a.exe", "a.webm", "a", "pdf", "a.pdf.exe", "", ".pdf", "a."]) expect(canPresentName(bad), bad).toBe(false);
  });
  it("tipo según la extensión", () => {
    expect(presentKind("a.PDF")).toBe("pdf");
    expect(presentKind("a.png")).toBe("image");
  });
  it("página: entero de 1 a 9999, número o texto numérico", () => {
    for (const ok of [1, 5, MAX_PAGE, "7", " 12 "]) expect(pageNumber(ok), String(ok)).not.toBeNull();
    for (const bad of [0, -1, MAX_PAGE + 1, 1.5, "", "x", "3a", null, undefined, NaN, Infinity, [3], { a: 1 }, true]) expect(pageNumber(bad as never), String(bad)).toBeNull();
  });
  it("la dirección del documento lleva identificador, momento de inicio y, si es PDF, la página", () => {
    const p = { documentId: 7, name: "a.pdf", kind: "pdf" as const, page: 3, since: "2026-12-21T10:00:00.000Z" };
    const u = presentationSrc(5, p, "abc123");
    expect(u).toBe(`/api/video/5/presentacion?d=7&s=${new Date(p.since).getTime()}&p=abc123#page=3&toolbar=0&navpanes=0`);
    expect(presentationSrc(5, p, null)).not.toContain("p=");
    expect(presentationSrc(5, { ...p, kind: "image", name: "a.png" }, null)).not.toContain("#");
  });
});
