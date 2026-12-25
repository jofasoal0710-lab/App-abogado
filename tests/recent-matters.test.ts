import { describe, expect, it } from "vitest";
import { cleanRecent, pushRecent, RECENT_MAX } from "../src/lib/recent-matters";

const m = (id: number) => ({ id, number: `EXP-${id}`, title: `Caso ${id}` });

describe("expedientes recientes", () => {
  it("el último abierto va primero y no se repite", () => {
    let l = pushRecent([], m(1));
    l = pushRecent(l, m(2));
    l = pushRecent(l, m(1));
    expect(l.map((x) => x.id)).toEqual([1, 2]);
  });
  it("guarda como mucho 5", () => {
    let l: ReturnType<typeof pushRecent> = [];
    for (let i = 1; i <= 8; i++) l = pushRecent(l, m(i));
    expect(l).toHaveLength(RECENT_MAX);
    expect(l[0].id).toBe(8);
  });
  it("ignora lo que no tiene la forma esperada (almacenamiento manipulado)", () => {
    expect(cleanRecent("x")).toEqual([]);
    expect(cleanRecent([null, 5, { id: "1", number: "a", title: "b" }, { id: 0, number: "a", title: "b" }, { id: 3, number: 7, title: "b" }])).toEqual([]);
    expect(cleanRecent([{ id: 3, number: "EXP-3", title: "T" }, { id: 3, number: "EXP-3", title: "T" }])).toHaveLength(1);
  });
  it("recorta textos largos", () => {
    expect(cleanRecent([{ id: 1, number: "N".repeat(100), title: "T".repeat(500) }])[0].title).toHaveLength(120);
  });
});
