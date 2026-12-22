import { describe, expect, it } from "vitest";
import { isGenericName, suggestCategory, suggestName } from "../src/lib/upload-suggest";

describe("subida de varios documentos: sugerencias", () => {
  it("sugiere la categoría por el nombre, sin tildes ni mayúsculas", () => {
    expect(suggestCategory("Cédula frente.jpg")).toBe("Identificación");
    expect(suggestCategory("PODER_ESPECIAL_firmado.pdf")).toBe("Poder");
    expect(suggestCategory("Sentencia 123-2026.pdf")).toBe("Sentencia / resolución");
    expect(suggestCategory("contestacion de demanda.docx")).toBe("Demanda / escrito");
    expect(suggestCategory("Contrato-arrendamiento.pdf")).toBe("Contrato");
    expect(suggestCategory("comprobante transferencia.png")).toBe("Prueba");
    expect(suggestCategory("carta al juzgado.pdf")).toBe("Correspondencia");
  });
  it("no inventa una categoría cuando el nombre no dice nada", () => {
    expect(suggestCategory("IMG_0042.jpg")).toBeNull();
    expect(suggestCategory("archivo final v3.pdf")).toBeNull();
  });
  it("reconoce los nombres que pone el teléfono o el escáner", () => {
    for (const n of ["IMG_20261221_1032.jpg", "PXL_20261221_142233.jpg", "WhatsApp Image 2026-12-21 at 10.32.11.jpeg", "Screenshot_2026-12-21.png", "scan0042.pdf", "123456.pdf", "DSC00012.JPG"]) expect(isGenericName(n), n).toBe(true);
    for (const n of ["Contrato de arrendamiento.pdf", "Cédula Ana.jpg", "demanda.pdf"]) expect(isGenericName(n), n).toBe(false);
  });
  it("da un nombre claro solo a los genéricos, conservando la extensión", () => {
    expect(suggestName("IMG_0042.JPG", "Identificación", "2026-12-21", 1)).toBe("Identificación 2026-12-21.jpg");
    expect(suggestName("IMG_0043.JPG", "Identificación", "2026-12-21", 2)).toBe("Identificación 2026-12-21 (2).jpg");
    expect(suggestName("IMG_0044.png", null, "2026-12-21", 1)).toBe("Documento 2026-12-21.png");
    expect(suggestName("Sentencia 12.pdf", "Sentencia / resolución", "2026-12-21", 1)).toBe("Sentencia 12.pdf");
  });
  it("la categoría con barra queda en su primera palabra", () => {
    expect(suggestName("scan1.pdf", "Sentencia / resolución", "2026-12-21", 1)).toBe("Sentencia 2026-12-21.pdf");
  });
});
