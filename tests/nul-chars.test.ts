import { describe, expect, it } from "vitest";
import { likePattern } from "../src/lib/search";

describe("caracteres nulos en las búsquedas", () => {
  it("se quitan del patrón: PostgreSQL no los admite y la página daba error 500", () => {
    expect(likePattern("\u0000null")).toBe("%null%");
    expect(likePattern("a\u0000b\u0000")).toBe("%ab%");
  });
  it("sigue escapando los comodines", () => {
    expect(likePattern("100%_")).toBe("%100\\%\\_%");
  });
});
