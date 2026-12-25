import { describe, expect, it } from "vitest";
import { densityLabel, normalizeDensity, toggleDensity } from "../src/lib/density";

describe("densidad de la interfaz", () => {
  it("cualquier valor raro queda en cómoda", () => {
    expect(normalizeDensity(undefined)).toBe("comoda");
    expect(normalizeDensity("<script>")).toBe("comoda");
    expect(normalizeDensity("compacta")).toBe("compacta");
  });
  it("alterna entre las dos y el texto dice a qué pasa", () => {
    expect(toggleDensity("comoda")).toBe("compacta");
    expect(toggleDensity("compacta")).toBe("comoda");
    expect(densityLabel("comoda")).toMatch(/compacta/);
    expect(densityLabel("compacta")).toMatch(/cómoda/);
  });
});
