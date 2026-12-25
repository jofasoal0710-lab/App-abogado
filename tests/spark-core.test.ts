import { describe, expect, it } from "vitest";
import { dailySeries, forwardSeries, linePoints, normalize } from "../src/lib/spark-core";

describe("mini gráficas", () => {
  const end = new Date(2026, 11, 25);
  it("rellena con ceros los días sin datos, del más antiguo al más reciente", () => {
    const s = dailySeries([{ day: "2026-12-25", n: 3 }, { day: "2026-12-23", n: 1 }], 4, end);
    expect(s).toEqual([0, 1, 0, 3]);
  });
  it("hacia adelante cuenta desde el día de inicio", () => {
    expect(forwardSeries([{ day: "2026-12-26", n: 2 }], 3, end)).toEqual([0, 2, 0]);
  });
  it("cruza el cambio de mes y de año", () => {
    expect(dailySeries([{ day: "2026-12-31", n: 4 }], 3, new Date(2027, 0, 1))).toEqual([0, 4, 0]);
  });
  it("normaliza a 0..1 y una serie en cero queda plana", () => {
    expect(normalize([0, 5, 10])).toEqual([0, 0.5, 1]);
    expect(normalize([0, 0])).toEqual([0, 0]);
    expect(normalize([-3, 4])).toEqual([0, 1]);
  });
  it("la línea va de izquierda a derecha con y=0 arriba", () => {
    const p = linePoints([0, 10]);
    expect(p[0]).toEqual({ x: 0, y: 1 });
    expect(p[1]).toEqual({ x: 1, y: 0 });
    expect(linePoints([5])[0].x).toBe(0.5);
    expect(linePoints([])).toEqual([]);
  });
});
