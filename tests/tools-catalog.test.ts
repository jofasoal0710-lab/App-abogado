import { describe, expect, it } from "vitest";
import { cleanToolIds, filterTools, getTool, pushRecent, resultNote, toggleFavorite, toolForArea, toolFromParams, TOOLS, withCasePrefill } from "../src/lib/tools-catalog";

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

describe("conexión con el expediente", () => {
  it("sugiere la calculadora según la materia, y plazos si no hay una propia", () => {
    expect(toolForArea("laboral").id).toBe("liquidacion");
    expect(toolForArea("fiscal").id).toBe("tributario");
    expect(toolForArea("inmobiliario").id).toBe("alquileres");
    expect(toolForArea("otros").id).toBe("plazo");
    expect(toolForArea("inventada").id).toBe("plazo");
  });
  it("arma la nota con encabezado y sin espacios de más", () => {
    const n = resultNote("Vencimiento de un plazo procesal", "10/12/2026", "Vence el  15/12/2026\n\n\n\nCPC art. 30.5  \n");
    expect(n).toBe("Cálculo «Vencimiento de un plazo procesal» (10/12/2026), orientativo: revisar en cada caso.\n\nVence el 15/12/2026\n\nCPC art. 30.5");
    expect(resultNote("x", "y", "a".repeat(20000)).length).toBe(10000);
  });
});

describe("datos del caso en las calculadoras", () => {
  const data = { workStartedOn: "2020-02-01", workEndedOn: "2026-11-30", monthlySalaryCents: 45000050, alimonyCents: 12500000, lastNotified: "2026-12-07" };
  it("rellena lo que falta antes del primer cálculo", () => {
    expect(withCasePrefill({ h: "liquidacion" }, data)).toMatchObject({ ingreso: "2020-02-01", salida: "2026-11-30", salario: "450000.50", cuota: "125000", notificado: "2026-12-07" });
  });
  it("lo escrito por el usuario manda y tras calcular no se toca", () => {
    expect(withCasePrefill({ salario: "1" }, data).salario).toBe("1");
    expect(withCasePrefill({ calc: "liquidacion" }, data)).toEqual({ calc: "liquidacion" });
    expect(withCasePrefill({ h: "plazo" }, null)).toEqual({ h: "plazo" });
  });
});
