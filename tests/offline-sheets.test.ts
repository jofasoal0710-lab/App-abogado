import { describe, expect, it } from "vitest";
import { isSheetPath, OFFLINE_MAX_SHEETS, overflowSheets } from "../src/lib/offline-sheets";

describe("hojas de audiencia sin conexión", () => {
  it("solo reconoce la ruta de la hoja de una audiencia", () => {
    expect(isSheetPath("/agenda/12/hoja")).toBe(true);
    expect(isSheetPath("/agenda/12/hoja/")).toBe(true);
    expect(isSheetPath("/agenda/12")).toBe(false);
    expect(isSheetPath("/agenda/abc/hoja")).toBe(false);
    expect(isSheetPath("/clientes/1")).toBe(false);
    expect(isSheetPath("/agenda/12/hoja/../../clientes")).toBe(false);
  });
  it("quita las más antiguas cuando se pasa del tope", () => {
    const saved = Array.from({ length: OFFLINE_MAX_SHEETS + 3 }, (_, i) => `/agenda/${i}/hoja`);
    expect(overflowSheets(saved)).toEqual(["/agenda/0/hoja", "/agenda/1/hoja", "/agenda/2/hoja"]);
    expect(overflowSheets(saved.slice(0, OFFLINE_MAX_SHEETS))).toEqual([]);
    expect(overflowSheets([])).toEqual([]);
  });
});
