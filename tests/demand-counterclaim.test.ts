import { describe, expect, it } from "vitest";
import { analyzeDemand } from "../src/lib/demand-analysis";
import { clientMessages, whatsappLink } from "../src/lib/demand-client-messages";
import { counterclaimValues, counterclaimWarnings, EMPTY_COUNTERCLAIM, sanitizeCounterclaim } from "../src/lib/demand-counterclaim";
import { getTemplate } from "../src/lib/forms/templates";

const cc = { enabled: true, facts: "La actora retuvo el equipo\n\nNunca lo devolvió", claims: "Que se condene a devolverlo", estimate: "₡1.500.000", evidence: "Factura de compra" };

describe("contrademanda", () => {
  it("sanea lo que llega y recorta líneas vacías", () => {
    expect(sanitizeCounterclaim(null)).toEqual(EMPTY_COUNTERCLAIM);
    expect(sanitizeCounterclaim({ enabled: "sí", facts: 5 }).enabled).toBe(false);
    expect(counterclaimValues(cc).reconvencionHechos).toBe("La actora retuvo el equipo\nNunca lo devolvió");
    expect(counterclaimValues({ ...cc, enabled: false })).toEqual({});
  });
  it("advierte cuando no es un proceso ordinario y cita el artículo", () => {
    const w = counterclaimWarnings("sumario_civil", cc);
    expect(w[0].level).toBe("alerta");
    expect(w[0].text).toMatch(/CPC art\. 38\.1/);
    expect(counterclaimWarnings("ordinario_civil", cc).some((x) => x.level === "alerta")).toBe(false);
  });
  it("pide lo que falta con su inciso", () => {
    const text = counterclaimWarnings("ordinario_civil", { ...cc, estimate: "", evidence: "" }).map((x) => x.text).join(" ");
    expect(text).toMatch(/inciso 8/);
    expect(text).toMatch(/inciso 6/);
  });
  it("el escrito de contestación incluye la sección solo si se activa", () => {
    const tpl = getTemplate("contestacion-demanda")!;
    const base = { hechos: "Lo admito", contraparte: "Ana", cliente: "Luis" } as Record<string, string>;
    const sin = JSON.stringify(tpl.render(base));
    const con = JSON.stringify(tpl.render({ ...base, ...counterclaimValues(cc) }));
    expect(sin).not.toMatch(/CONTRADEMANDA/);
    expect(con).toMatch(/CONTRADEMANDA \(RECONVENCIÓN\)/);
    expect(con).toMatch(/artículo 38\.1/);
    expect(con).toMatch(/PRUEBA DE LA CONTRADEMANDA/);
    expect(con).toMatch(/se acoja la contrademanda/);
  });
});

describe("mensajes para el cliente", () => {
  const a = analyzeDemand("JUZGADO CIVIL DE HEREDIA. Expediente 21-000123-0164-CI\nProceso: Ordinario civil\nQuien suscribe, María Solís Vega, interpongo DEMANDA ORDINARIA contra Luis Mora Rojas.\nHECHOS\n1) Firmaron un contrato el 3 de marzo.\nPRETENSIONES\n1) Que pague ₡500.000.");
  const base = { clientName: "Luis Mora Rojas", firmName: "Despacho Ejemplo", analysis: a };
  it("incluye el plazo de la norma o la fecha límite si ya existe", () => {
    expect(clientMessages(base)[0].text).toMatch(/30 días hábiles \(CPC art\. 102\.1\)/);
    expect(clientMessages({ ...base, deadlineISO: "2027-02-05" })[0].text).toContain("vence el 05/02/2027");
  });
  it("trae aviso, documentos y testigos, y el cuestionario solo si está publicado", () => {
    expect(clientMessages(base).map((m) => m.key)).toEqual(["aviso", "documentos", "testigos"]);
    expect(clientMessages({ ...base, questionnaireShared: true }).map((m) => m.key)).toContain("cuestionario");
  });
  it("el enlace de WhatsApp acepta teléfonos de 8 dígitos y rechaza los que no sirven", () => {
    expect(whatsappLink("8888-1111", "Hola")).toBe("https://wa.me/50688881111?text=Hola");
    expect(whatsappLink("506 8888 1111", "x")).toContain("wa.me/50688881111");
    expect(whatsappLink("123", "x")).toBeNull();
    expect(whatsappLink(null, "x")).toBeNull();
  });
});
