import { describe, expect, it } from "vitest";
import { parseCommand } from "../src/lib/assistant-commands";
import { isWord } from "./helpers/speller";

const T = "2026-11-25"; // miércoles
const P = (s: string) => parseCommand(s, T, { isWord });

describe("asistente: reprogramar", () => {
  it.each([
    ["mueve la audiencia del EXP-2026-0001 para el viernes a las 9", "2026-11-27", "09:00"],
    ["reprograma la reunión con el cliente para mañana a las 2 pm", "2026-11-26", "14:00"],
    ["pospon el plazo de contestar la demanda para el lunes", "2026-11-30", null],
    ["pasa la tarea de revisar el contrato al viernes", "2026-11-27", null],
  ])("«%s»", (txt, date, time) => {
    const c = P(txt);
    expect(c?.type).toBe("reprogramar");
    if (c?.type === "reprogramar") {
      expect(c.date).toBe(date);
      expect(c.time).toBe(time);
    }
  });
  it("no confunde con cambiar el estado ni con marcar como hecha", () => {
    expect(P("pasa el expediente EXP-2026-0001 a en espera")?.type).toBe("estado");
    expect(P("marca como hecha la tarea revisar contrato")?.type).toBe("completar");
  });
  it("sin fecha ni hora no es una orden de reprogramar", () => {
    expect(P("mueve la audiencia")?.type).not.toBe("reprogramar");
  });
});

describe("asistente: mensaje al cliente", () => {
  it.each(["prepara un mensaje para el cliente del EXP-2026-0001", "redacta un whatsapp al cliente del exp 2026-0003", "necesito un mensaje para la clienta del EXP-2026-0002"])("«%s»", (txt) => {
    const c = P(txt);
    expect(c?.type).toBe("mensaje_cliente");
    if (c?.type === "mensaje_cliente") expect(c.matter?.kind).toBe("numero");
  });
});
