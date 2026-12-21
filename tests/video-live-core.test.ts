import { describe, expect, it } from "vitest";
import { notePreview, parseLiveSpec } from "../src/lib/video-live-core";

describe("vista del expediente en vivo: validación", () => {
  it("acepta secciones conocidas y las ordena sin repetir", () => {
    expect(parseLiveSpec({ sections: ["plazos", "resumen", "plazos"], noteIds: [] })).toEqual({ sections: ["resumen", "plazos"], noteIds: [] });
  });
  it("descarta secciones desconocidas", () => {
    expect(parseLiveSpec({ sections: ["resumen", "facturas", "clientes", 7], noteIds: [] })).toEqual({ sections: ["resumen"], noteIds: [] });
  });
  it("sin nada que mostrar devuelve null", () => {
    expect(parseLiveSpec({ sections: [] })).toBeNull();
    expect(parseLiveSpec({ sections: ["facturas"] })).toBeNull();
    expect(parseLiveSpec(null)).toBeNull();
    expect(parseLiveSpec("resumen")).toBeNull();
    expect(parseLiveSpec({})).toBeNull();
  });
  it("«notas» solo cuenta si se marcó alguna nota", () => {
    expect(parseLiveSpec({ sections: ["notas"], noteIds: [] })).toBeNull();
    expect(parseLiveSpec({ sections: ["resumen", "notas"], noteIds: [] })).toEqual({ sections: ["resumen"], noteIds: [] });
    expect(parseLiveSpec({ sections: ["notas"], noteIds: [3] })).toEqual({ sections: ["notas"], noteIds: [3] });
  });
  it("las notas marcadas sin la sección no se guardan", () => {
    expect(parseLiveSpec({ sections: ["resumen"], noteIds: [1, 2] })).toEqual({ sections: ["resumen"], noteIds: [] });
  });
  it("solo identificadores enteros positivos, sin repetir y con tope", () => {
    expect(parseLiveSpec({ sections: ["notas"], noteIds: [1, 1, "2", -3, 0, 2.5, null, 4] })).toEqual({ sections: ["notas"], noteIds: [1, 4] });
    const many = Array.from({ length: 40 }, (_, i) => i + 1);
    expect(parseLiveSpec({ sections: ["notas"], noteIds: many })?.noteIds).toHaveLength(12);
  });
  it("recorta la vista previa de una nota sin cortar palabras", () => {
    expect(notePreview("Hola   mundo")).toBe("Hola mundo");
    const p = notePreview("palabra ".repeat(30), 40);
    expect(p.endsWith("…")).toBe(true);
    expect(p.length).toBeLessThanOrEqual(41);
    expect(p).not.toMatch(/palab…$/);
  });
});
