import { describe, expect, it } from "vitest";
import { TEMPLATES, fillTemplate, placeholdersIn, sampleVars, unknownPlaceholders } from "../src/lib/message-templates-core";
import { buildClientMessage } from "../src/lib/client-message";
import { buildCollectionMessage } from "../src/lib/collections";
import { inviteText, reminderText } from "../src/lib/video-sched";

describe("plantillas de mensajes", () => {
  it("llena los campos y quita la línea que quedó vacía", () => {
    expect(fillTemplate("Hola {nombre}\n{portal}\nChao", { nombre: "Ana", portal: "" })).toBe("Hola Ana\nChao");
    expect(fillTemplate("Hola {nombre}", { nombre: "Ana" })).toBe("Hola Ana");
  });
  it("no quita líneas vacías que el despacho puso a propósito", () => {
    expect(fillTemplate("A\n\nB", {})).toBe("A\n\nB");
    expect(fillTemplate("A\n\n\n\n\nB", {})).toBe("A\n\nB");
  });
  it("un campo que no existe se deja a la vista (no se inventa)", () => {
    expect(fillTemplate("Hola {nombr}", { nombre: "Ana" })).toBe("Hola {nombr}");
  });
  it("detecta campos desconocidos al guardar", () => {
    const t = TEMPLATES[0].key;
    expect(unknownPlaceholders(t, "Hola {nombre}, {nombr} {foo_bar}")).toEqual(["nombr", "foo_bar"]);
    expect(placeholdersIn("{a} {a} {b}")).toEqual(["a", "b"]);
  });
  it("todos los textos originales usan solo campos que existen", () => {
    for (const t of TEMPLATES) expect(unknownPlaceholders(t.key, t.defaultText), t.key).toEqual([]);
  });
  it("el texto original de cada plantilla da lo mismo que el mensaje de siempre", () => {
    const norm = (s: string) => s.replace(/\s+/g, " ").trim();
    const input = { clientName: "Ana Mora", matterNumber: "EXP-1", matterTitle: "Reclamo", statusLabel: "En curso", nextHearing: null, portalShared: false, firmName: "Despacho", senderName: "Lucía" };
    const estado = fillTemplate(TEMPLATES.find((t) => t.key === "estado_caso")!.defaultText, { nombre: "Ana", asunto: "Reclamo", expediente: "EXP-1", estado: "en curso", audiencia: "Por ahora no hay audiencias programadas.", portal: "", abogada: "Lucía", despacho: "Despacho" });
    expect(norm(estado)).toBe(norm(buildClientMessage(input)));
    const when = new Date(2026, 11, 22, 15, 0);
    const o = { guest: "Ana", lawyer: "Lucía", firm: "Despacho", startsAt: when, minutes: 30, link: "https://x/y" };
    expect(unknownPlaceholders("cita_recordatorio_dia", "{saludo} {cuando} {enlace}")).toEqual([]);
    expect(norm(reminderText("dia", o))).toContain("Entre desde este enlace: https://x/y");
    expect(norm(inviteText(o))).toContain("Enlace de la cita: https://x/y");
    const inv = [{ number: "FAC-1", dueDate: "2026-12-01", outstandingCents: 15000000 }];
    const cobro = buildCollectionMessage({ tone: "firme", clientName: "Ana Mora", invoices: inv, firmName: "Despacho", senderName: "Lucía" });
    const v = sampleVars("cobro_firme");
    expect(cobro).toContain("Total adeudado");
    expect(fillTemplate(TEMPLATES.find((t) => t.key === "cobro_firme")!.defaultText, v)).toContain("Total adeudado");
  });
});
