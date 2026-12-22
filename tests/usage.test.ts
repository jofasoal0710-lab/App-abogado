import { describe, expect, it } from "vitest";
import { errorRate, normalizePath, problemScreens } from "../src/lib/usage";

describe("informe de uso", () => {
  it("reemplaza números y códigos por :id", () => {
    expect(normalizePath("/expedientes/12")).toBe("/expedientes/:id");
    expect(normalizePath("/expedientes/12/video?x=1#a")).toBe("/expedientes/:id/video");
    expect(normalizePath("/video/3f9a1c2e")).toBe("/video/:id");
    expect(normalizePath("/")).toBe("/");
  });
  it("descarta rutas raras o demasiado largas", () => {
    expect(normalizePath("https://x.com/a")).toBeNull();
    expect(normalizePath("/a/b/c/d/e/f")).toBeNull();
    expect(normalizePath("/Ñandú")).toBeNull();
    expect(normalizePath("/a_b")).toBeNull();
    expect(normalizePath("/" + "a".repeat(30))).toBe("/:id");
    expect(normalizePath(42)).toBeNull();
    expect(normalizePath("/" + "abc/".repeat(20))).toBeNull();
  });
  it("no deja pasar nombres de personas con dígitos ni tokens", () => {
    expect(normalizePath("/firmar/aB3dE9")).toBe("/firmar/:id");
  });
  it("ordena las pantallas con errores y calcula la tasa", () => {
    const rows = [
      { path: "/a", views: 100, errors: 0, users: 3 },
      { path: "/b", views: 10, errors: 5, users: 2 },
      { path: "/c", views: 50, errors: 5, users: 2 },
    ];
    expect(problemScreens(rows).map((r) => r.path)).toEqual(["/c", "/b"]);
    expect(errorRate({ views: 10, errors: 5 })).toBe(33);
    expect(errorRate({ views: 0, errors: 0 })).toBe(0);
  });
});
