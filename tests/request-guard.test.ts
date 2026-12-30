import { describe, expect, it } from "vitest";
import { hasOversizedId } from "../src/lib/request-guard";

const check = (url: string) => {
  const u = new URL(url, "http://x");
  return hasOversizedId(u.pathname, u.searchParams);
};

describe("identificadores que no caben en la base de datos", () => {
  it("se rechazan en la ruta y en los parámetros que son un identificador", () => {
    for (const u of ["/clientes/99999999999", "/api/video/2147483648/senal", "/agenda?responsable=99999999999", "/facturas/nueva?cliente=99999999999", "/api/facturas/1/xml?e=99999999999"])
      expect(check(u), u).toBe(true);
  });
  it("no estorban a los identificadores normales ni a las búsquedas por número", () => {
    for (const u of ["/clientes/1", "/clientes/2147483647", "/expedientes?q=155812345678", "/conocimiento?q=99999999999", "/agenda?responsable=abc", "/portal/Abc123_-99999999999x"])
      expect(check(u), u).toBe(false);
  });
});
