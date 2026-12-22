import { describe, expect, it } from "vitest";
import { appendDictation } from "../src/lib/dictation-core";

describe("appendDictation", () => {
  it("empieza con mayúscula cuando el campo está vacío", () => expect(appendDictation("", "llamé al juzgado")).toBe("Llamé al juzgado"));
  it("separa con un espacio y no duplica espacios", () => expect(appendDictation("Se llamó al cliente  ", "  y confirmó la cita ")).toBe("Se llamó al cliente y confirmó la cita"));
  it("pone mayúscula después de un punto", () => expect(appendDictation("Listo.", "siguiente paso")).toBe("Listo. Siguiente paso"));
  it("lo dictado vacío no cambia nada", () => expect(appendDictation("Hola", "   ")).toBe("Hola"));
});
