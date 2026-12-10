import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import {
  matchesSignature,
  oldWordToText,
  viewKind,
} from "../src/lib/doc-viewer";

describe("visor: Word antiguo (.doc) y RTF", () => {
  it("reconoce .doc y .rtf como texto visible", () => {
    expect(viewKind("demanda.doc")).toBe("oldword");
    expect(viewKind("escrito.RTF")).toBe("oldword");
    expect(viewKind("hoja.xls")).toBeNull();
  });

  it("acepta .doc real (OLE) y .doc que en realidad es RTF; rechaza lo demás", () => {
    const ole = readFileSync("tests/fixtures/demanda-divorcio.doc");
    expect(matchesSignature("oldword", "a.doc", ole)).toBe(true);
    expect(
      matchesSignature("oldword", "a.doc", Buffer.from("{\\rtf1 hola}")),
    ).toBe(true);
    expect(
      matchesSignature("oldword", "a.doc", Buffer.from("<html>no</html>")),
    ).toBe(false);
  });

  it("extrae el texto de un .doc y de un RTF", async () => {
    const doc = await oldWordToText(
      readFileSync("tests/fixtures/demanda-divorcio.doc"),
    );
    expect(doc.length).toBeGreaterThan(200);
    expect(doc).toMatch(/divorcio/i);
    const rtf = await oldWordToText(
      Buffer.from("{\\rtf1\\ansi {\\b Se\\'f1or} Juez}"),
    );
    expect(rtf).toContain("Señor");
    expect(rtf).toContain("Juez");
  });
});
