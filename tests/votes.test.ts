import { describe, expect, it } from "vitest";
import { findVotes } from "../src/lib/votes";

const today = new Date("2026-12-30");
describe("votos y sentencias citados", () => {
  it("lee número-año y año-número", () => {
    const v = findVotes("Según el voto 1234-2020 de la Sala Segunda y la resolución N.º 2019-004567 de la Sala Constitucional.", today);
    expect(v.map((x) => x.id)).toEqual(["1234-2020", "2019-004567"]);
    expect(v[0].court).toBe("Sala Segunda");
    expect(v.every((x) => x.problem === null)).toBe(true);
  });
  it("avisa de un año imposible o de un voto sin número", () => {
    expect(findVotes("sentencia 55-2090", today)[0].problem).toMatch(/año 2090/);
    const sin = findVotes("Como dijo el voto de la Sala Primera, el contrato obliga.", today);
    expect(sin[0].id).toBeNull();
    expect(sin[0].problem).toMatch(/sin su número/);
  });
  it("no repite el mismo voto ni inventa citas en texto común", () => {
    expect(findVotes("voto 10-2021 ... y de nuevo el voto 10-2021", today)).toHaveLength(1);
    expect(findVotes("Ingresé a laborar el 2020-03-01 con el contrato 12-2020.", today)).toEqual([]);
  });
});
