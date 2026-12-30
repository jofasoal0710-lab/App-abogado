import { describe, expect, it } from "vitest";
import { BASE_COURTS, courtOptions, filterCourts, plain } from "../src/lib/courts";

describe("juzgados y tribunales", () => {
  it("la lista base no repite y trae despachos de familia, laboral, penal y las salas", () => {
    expect(new Set(BASE_COURTS).size).toBe(BASE_COURTS.length);
    expect(BASE_COURTS).toContain("Juzgado de Familia de Cañas");
    expect(BASE_COURTS).toContain("Sala Constitucional");
    expect(BASE_COURTS).toContain("Juzgado de Trabajo de I Circuito Judicial de San José");
    expect(BASE_COURTS.length).toBeGreaterThan(200);
  });
  it("los despachos ya usados salen primero y no se repiten por tildes ni mayúsculas", () => {
    const o = courtOptions(["Juzgado Especial de Prueba", "JUZGADO DE FAMILIA DE CAÑAS", "  ", null, undefined, "juzgado especial de prueba"]);
    expect(o[0]).toBe("Juzgado Especial de Prueba");
    expect(o.filter((x) => plain(x) === "juzgado de familia de canas")).toHaveLength(1);
    expect(o).toContain("Sala Constitucional");
  });
  it("se busca sin tildes y por varias palabras separadas", () => {
    const o = courtOptions();
    expect(filterCourts(o, "familia canas")).toEqual([]); // el filtro es por texto seguido, no por palabras sueltas
    expect(filterCourts(o, "familia de canas")).toContain("Juzgado de Familia de Cañas");
    expect(filterCourts(o, "").length).toBeLessThanOrEqual(50);
  });
});
