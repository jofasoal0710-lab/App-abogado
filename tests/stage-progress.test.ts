import { describe, expect, it } from "vitest";
import { initialsOf, stageProgress, stageSteps } from "../src/lib/stage-progress";

describe("avance por etapa", () => {
  it("marca hechas las anteriores, la actual y pendientes las siguientes", () => {
    const s = stageSteps("prueba");
    expect(s.map((x) => x.state)).toEqual(["hecha", "hecha", "actual", "pendiente", "pendiente", "pendiente"]);
  });
  it("sin etapa o con una desconocida, todo pendiente", () => {
    expect(stageSteps(null).every((x) => x.state === "pendiente")).toBe(true);
    expect(stageSteps("inventada").every((x) => x.state === "pendiente")).toBe(true);
  });
  it("el avance crece con la etapa y nunca pasa de 1", () => {
    expect(stageProgress(null)).toBe(0);
    expect(stageProgress("admision")).toBeGreaterThan(0);
    expect(stageProgress("ejecucion")).toBeLessThanOrEqual(1);
    expect(stageProgress("sentencia")).toBeGreaterThan(stageProgress("prueba"));
  });
  it("iniciales", () => {
    expect(initialsOf("Lucía Fernández Mora")).toBe("LF");
    expect(initialsOf("  marcos ")).toBe("M");
    expect(initialsOf(null)).toBe("?");
  });
});
