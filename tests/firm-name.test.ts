import { describe, expect, it } from "vitest";
import { shortFirmName } from "../src/lib/config";

describe("shortFirmName (barra superior del móvil)", () => {
  it("quita la palabra genérica y se queda con los apellidos", () => {
    expect(shortFirmName("Despacho Ejemplo Solano & Quesada")).toBe("Solano & Quesada");
    expect(shortFirmName("Bufete Mora")).toBe("Mora");
    expect(shortFirmName("Bufete Jurídico Vargas y Asociados")).toBe("Vargas y Asociados");
  });
  it("deja intactos los nombres ya cortos o sin palabra genérica", () => {
    expect(shortFirmName("Bufete")).toBe("Bufete");
    expect(shortFirmName("Mora Legal")).toBe("Mora Legal");
    expect(shortFirmName("  Solano   Abogados ")).toBe("Solano Abogados");
  });
});
