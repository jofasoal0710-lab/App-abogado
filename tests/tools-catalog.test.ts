import { describe, expect, it } from "vitest";
import { cleanToolIds, filterTools, getTool, pushRecent, toggleFavorite, toolFromParams, TOOLS } from "../src/lib/tools-catalog";

describe("catálogo de herramientas", () => {
  it("ids únicos", () => {
    expect(new Set(TOOLS.map((t) => t.id)).size).toBe(TOOLS.length);
  });

  it("elige la herramienta por ?h= o por el formulario enviado", () => {
    expect(toolFromParams({ h: "familia" })?.id).toBe("familia");
    expect(toolFromParams({ calc: "pena" })?.id).toBe("prescripcion");
    expect(toolFromParams({ calc: "mercantil" })?.id).toBe("comercial");
    expect(toolFromParams({ calc: "reajuste" })?.id).toBe("alquileres");
    expect(toolFromParams({ calc: "amparo" })?.id).toBe("civil");
    expect(toolFromParams({ h: "nada" })).toBeUndefined();
    expect(toolFromParams({})).toBeUndefined();
  });

  it("busca sin tildes y por palabras clave, y filtra por materia", () => {
    expect(filterTools("cesantia").map((t) => t.id)).toEqual(["liquidacion"]);
    expect(filterTools("pensión").map((t) => t.id)).toContain("familia");
    expect(filterTools("boleta tránsito").map((t) => t.id)).toEqual(["administrativo"]);
    expect(filterTools("", "penal").map((t) => t.id)).toEqual(["prescripcion"]);
    expect(filterTools("prescripción", "comercial").map((t) => t.id)).toEqual(["comercial", "tributario"]);
    expect(filterTools("")).toHaveLength(TOOLS.length);
  });

  it("favoritas: alterna, ignora ids desconocidos y no repite", () => {
    expect(toggleFavorite([], "plazo")).toEqual(["plazo"]);
    expect(toggleFavorite(["plazo", "liquidacion"], "plazo")).toEqual(["liquidacion"]);
    expect(toggleFavorite(["plazo"], "inventada")).toEqual(["plazo"]);
    expect(cleanToolIds(["plazo", "plazo", "x", "familia"])).toEqual(["plazo", "familia"]);
  });

  it("recientes: la última primero, máximo 3", () => {
    expect(pushRecent(["plazo", "familia", "civil"], "liquidacion")).toEqual(["liquidacion", "plazo", "familia"]);
    expect(pushRecent(["plazo", "familia"], "familia")).toEqual(["familia", "plazo"]);
    expect(pushRecent(["plazo"], "x")).toEqual(["plazo"]);
    expect(getTool("tributario")?.title).toMatch(/tributaria/);
  });
});
