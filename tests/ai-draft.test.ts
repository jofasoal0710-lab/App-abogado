import { describe, expect, it } from "vitest";
import { aiDraftEnabled, aiRateLimited, draftFacts, maskSensitive, parseAiLines, unmask } from "../src/lib/ai-draft";

const ENV = { ANTHROPIC_API_KEY: "sk-test-123" };
const resp = (body: unknown, ok = true, status = 200) => async () => ({ ok, status, json: async () => body });

describe("IA opcional: activación", () => {
  it("apagada sin clave y encendida con clave; se apaga con AI_DRAFT_ENABLED=off", () => {
    expect(aiDraftEnabled({})).toBe(false);
    expect(aiDraftEnabled({ ANTHROPIC_API_KEY: "  " })).toBe(false);
    expect(aiDraftEnabled(ENV)).toBe(true);
    expect(aiDraftEnabled({ ...ENV, AI_DRAFT_ENABLED: "off" })).toBe(false);
  });
});

describe("IA opcional: lo que se envía no lleva datos personales", () => {
  const text = "Ana Patricia Carrillo Miranda se casó con Luis Ramón Sibaja; su cédula es 6-0186-0192 y su correo ana@correo.cr, tel. 8888-7777.";
  it("oculta nombres de las partes, cédulas, correos y teléfonos", () => {
    const m = maskSensitive(text, ["Ana Patricia Carrillo Miranda", "Luis Ramón Sibaja"]);
    expect(m.text).not.toMatch(/Ana|Carrillo|Sibaja|6-0186|ana@|8888/);
    expect(m.text).toContain("[PARTE_A]");
    expect(m.text).toContain("[PARTE_B]");
  });
  it("al volver la respuesta se restauran las marcas", () => {
    const m = maskSensitive(text, ["Ana Patricia Carrillo Miranda"]);
    expect(unmask(m.text, m.map)).toBe(text);
  });
  it("no toca palabras comunes ni nombres demasiado cortos", () => {
    expect(maskSensitive("Se casaron en Cañas", ["Ca"]).text).toBe("Se casaron en Cañas");
  });
  it("el mismo nombre con otra separación de espacios también se oculta", () => {
    expect(maskSensitive("Luis   Ramón Sibaja llegó", ["Luis Ramón Sibaja"]).text).toBe("[PARTE_A] llegó");
  });
});

describe("IA opcional: respuesta del modelo", () => {
  it("lee un arreglo JSON del largo esperado, aunque venga con texto alrededor", () => {
    expect(parseAiLines('Aquí va: ["Uno.", "Dos."] listo', 2)).toEqual(["Uno.", "Dos."]);
  });
  it("rechaza largo distinto, no-cadenas y basura", () => {
    expect(parseAiLines('["Uno."]', 2)).toBeNull();
    expect(parseAiLines("[1,2]", 2)).toBeNull();
    expect(parseAiLines("nada", 1)).toBeNull();
    expect(parseAiLines("[]", 0)).toBeNull();
    expect(parseAiLines('["", "x"]', 2)).toBeNull();
  });
});

describe("IA opcional: llamada completa (con la API simulada)", () => {
  it("redacta, no envía los nombres y los restaura en la respuesta", async () => {
    let sent = "";
    const r = await draftFacts(
      { kind: "hechos", context: "Demanda de divorcio", text: "1. Ana Carrillo y Luis Sibaja se casaron en 1979\n- Se separaron en 2009", names: ["Ana Carrillo", "Luis Sibaja"] },
      { env: ENV, fetchImpl: async (_u, init) => { sent = init.body; return { ok: true, status: 200, json: async () => ({ content: [{ type: "text", text: '["[PARTE_A] y [PARTE_B] contrajeron matrimonio en el año 1979.", "Las partes se separaron de hecho en el año 2009."]' }] }) }; } },
    );
    expect(sent).not.toMatch(/Carrillo|Sibaja/);
    expect(sent).toContain("[PARTE_A]");
    expect(r).toEqual({ ok: true, lines: ["Ana Carrillo y Luis Sibaja contrajeron matrimonio en el año 1979.", "Las partes se separaron de hecho en el año 2009."] });
  });
  it("manda la clave en el encabezado y no en el cuerpo", async () => {
    let h: Record<string, string> = {}; let body = "";
    await draftFacts({ kind: "hechos", context: "", text: "Un hecho", names: [] }, { env: ENV, fetchImpl: async (_u, init) => { h = init.headers; body = init.body; return { ok: true, status: 200, json: async () => ({ content: [{ type: "text", text: '["Un hecho."]' }] }) }; } });
    expect(h["x-api-key"]).toBe("sk-test-123");
    expect(body).not.toContain("sk-test-123");
  });
  it("sin clave no llama a nadie", async () => {
    let called = false;
    const r = await draftFacts({ kind: "hechos", context: "", text: "x", names: [] }, { env: {}, fetchImpl: async () => { called = true; return { ok: true, status: 200, json: async () => ({}) }; } });
    expect(called).toBe(false);
    expect(r.ok).toBe(false);
  });
  it("errores de la API se explican en español sin filtrar detalles", async () => {
    const e = async (s: number) => draftFacts({ kind: "hechos", context: "", text: "x", names: [] }, { env: ENV, fetchImpl: resp({}, false, s) });
    expect(JSON.stringify(await e(401))).toMatch(/clave/);
    expect(JSON.stringify(await e(429))).toMatch(/ocupada/);
    expect(JSON.stringify(await e(500))).toMatch(/no respondió/);
  });
  it("valida la entrada: vacía, demasiadas líneas o líneas enormes", async () => {
    const f = resp({});
    expect((await draftFacts({ kind: "h", context: "", text: "  \n ", names: [] }, { env: ENV, fetchImpl: f })).ok).toBe(false);
    expect((await draftFacts({ kind: "h", context: "", text: Array(31).fill("x").join("\n"), names: [] }, { env: ENV, fetchImpl: f })).ok).toBe(false);
    expect((await draftFacts({ kind: "h", context: "", text: "x".repeat(1600), names: [] }, { env: ENV, fetchImpl: f })).ok).toBe(false);
  });
  it("una respuesta con otro número de hechos se descarta", async () => {
    const r = await draftFacts({ kind: "h", context: "", text: "a\nb", names: [] }, { env: ENV, fetchImpl: resp({ content: [{ type: "text", text: '["solo uno"]' }] }) });
    expect(r.ok).toBe(false);
  });
});

describe("IA opcional: límite de uso", () => {
  it("15 usos cada 10 minutos por persona", () => {
    const t = 1_000_000;
    for (let i = 0; i < 15; i++) expect(aiRateLimited(77, 15, t + i)).toBe(false);
    expect(aiRateLimited(77, 15, t + 20)).toBe(true);
    expect(aiRateLimited(78, 15, t + 20)).toBe(false);
    expect(aiRateLimited(77, 15, t + 601_000)).toBe(false);
  });
});
