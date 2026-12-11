import { describe, expect, it } from "vitest";
import { postponeTarget } from "../src/lib/deadlines";

describe("posponer", () => {
  const at = new Date(2026, 11, 11, 17, 0);
  it("tareas y reuniones: un día más, misma hora", () => {
    const r = postponeTarget("tarea", at, null)!;
    expect(r.startsAt.getDate()).toBe(12);
    expect(r.startsAt.getHours()).toBe(17);
    expect(r.endsAt).toBeNull();
    const m = postponeTarget("reunion", at, new Date(2026, 11, 11, 18, 0))!;
    expect(m.endsAt!.getDate()).toBe(12);
  });
  it("plazos y audiencias no se posponen", () => {
    expect(postponeTarget("plazo", at, null)).toBeNull();
    expect(postponeTarget("audiencia", at, null)).toBeNull();
    expect(postponeTarget("tarea", at, null, 0)).toBeNull();
  });
});
