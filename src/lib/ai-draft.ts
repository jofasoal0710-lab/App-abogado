/**
 * «Mejorar con IA»: toma las ideas base de los hechos (una por línea) y las redacta en lenguaje de demanda sin inventar nada.
 *
 * Es OPCIONAL y viene apagada: solo existe si en el servidor hay una clave de la API (ANTHROPIC_API_KEY) y no se apagó con
 * AI_DRAFT_ENABLED=off. Lo que se envía sale de la app hacia Anthropic, así que ANTES de enviarlo se reemplazan los nombres de las
 * partes, las cédulas, los correos y los teléfonos por marcas («[PARTE_A]») que se vuelven a poner al recibir la respuesta.
 * El resultado siempre es un borrador que la persona revisa y decide usar.
 */

export const AI_MODEL_DEFAULT = "claude-sonnet-5-6";
export const AI_MAX_LINES = 30;
export const AI_MAX_LINE_CHARS = 1500;
export const AI_MAX_INPUT_CHARS = 8000;

export function aiDraftEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return !!env.ANTHROPIC_API_KEY?.trim() && (env.AI_DRAFT_ENABLED ?? "on").trim().toLowerCase() !== "off";
}

/* ---- Seudonimización ---- */

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const PLACEHOLDER = /\[(?:PARTE_[A-Z]|DATO_\d+)\]/g;

export type Masked = { text: string; map: Record<string, string> };

/** Reemplaza nombres de partes (los que se pasan), cédulas, correos y teléfonos por marcas. */
export function maskSensitive(text: string, names: string[]): Masked {
  const map: Record<string, string> = {};
  let out = text;
  const letters = "ABCDEFGHIJ";
  const sorted = [...new Set(names.map((n) => n.trim()).filter((n) => n.length >= 3))].sort((a, b) => b.length - a.length).slice(0, letters.length);
  sorted.forEach((name, i) => {
    const tag = `[PARTE_${letters[i]}]`;
    const re = new RegExp(escapeRe(name).replace(/\s+/g, "\\s+"), "gi");
    if (re.test(out)) {
      map[tag] = name;
      out = out.replace(new RegExp(escapeRe(name).replace(/\s+/g, "\\s+"), "gi"), tag);
    }
    // También por apellidos sueltos no: solo el nombre completo, para no tocar palabras comunes.
  });
  let n = 0;
  const hide = (re: RegExp) => {
    out = out.replace(re, (m) => {
      const existing = Object.entries(map).find(([, v]) => v === m)?.[0];
      if (existing) return existing;
      const tag = `[DATO_${++n}]`;
      map[tag] = m;
      return tag;
    });
  };
  hide(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g); // correos
  hide(/(?:\+?506[\s-]?)?\b\d{4}[\s-]?\d{4}\b/g); // teléfonos de 8 dígitos
  hide(/\b\d-\d{4}-\d{4}\b|\b\d{9,12}\b/g); // cédulas (físicas con guiones, jurídicas, DIMEX)
  return { text: out, map };
}

/** Vuelve a poner lo que se había ocultado. */
export function unmask(text: string, map: Record<string, string>): string {
  return text.replace(PLACEHOLDER, (tag) => map[tag] ?? tag);
}

/* ---- Prompt y respuesta ---- */

export const SYSTEM_PROMPT = `Eres un asistente de redacción para abogados de Costa Rica. Recibes ideas base de los HECHOS de un escrito judicial, una por elemento, y las redactas en lenguaje jurídico formal, claro y en tercera persona, como se redactan los hechos de una demanda costarricense.
Reglas:
- No inventes nada: ni fechas, ni montos, ni nombres, ni lugares, ni hechos que no estén en la idea base. Si falta un dato necesario, deja [COMPLETAR].
- Conserva las marcas entre corchetes (por ejemplo [PARTE_A], [DATO_1]) exactamente como vienen.
- Puedes ampliar la redacción (conectores, precisión, orden), pero cada idea base produce un solo hecho y el orden se mantiene.
- No cites normas ni jurisprudencia.
- No incluyas la numeración (PRIMERO, SEGUNDO…): se agrega después.
- Responde SOLO con un arreglo JSON de cadenas, una por idea, con el mismo número de elementos que recibiste. Nada más.`;

export function buildUserMessage(kind: string, lines: string[], context: string): string {
  return `Tipo de escrito: ${context || "escrito judicial"}\nElemento: ${kind}\nIdeas base (${lines.length}):\n${JSON.stringify(lines)}`;
}

/** Interpreta la respuesta del modelo: un arreglo JSON de cadenas del mismo largo que la entrada. */
export function parseAiLines(raw: string, expected: number): string[] | null {
  const m = /\[[\s\S]*\]/.exec(raw);
  if (!m) return null;
  let arr: unknown;
  try {
    arr = JSON.parse(m[0]);
  } catch {
    return null;
  }
  if (!Array.isArray(arr) || arr.length !== expected || arr.length === 0 || arr.length > AI_MAX_LINES) return null;
  const out: string[] = [];
  for (const x of arr) {
    if (typeof x !== "string") return null;
    const t = x.replace(/\s+/g, " ").trim();
    if (!t || t.length > AI_MAX_LINE_CHARS * 2) return null;
    out.push(t);
  }
  return out;
}

export type AiResult = { ok: true; lines: string[] } | { ok: false; error: string };
type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/**
 * Pide la redacción. `names` son los nombres de las partes que se deben ocultar. `fetchImpl` y `env` se inyectan en las pruebas.
 */
export async function draftFacts(
  input: { kind: string; context: string; text: string; names: string[] },
  deps: { fetchImpl?: FetchLike; env?: Record<string, string | undefined> } = {},
): Promise<AiResult> {
  const env = deps.env ?? process.env;
  if (!aiDraftEnabled(env)) return { ok: false, error: "La redacción con IA no está activada en este despacho." };
  const lines = input.text.split(/\r?\n/).map((l) => l.replace(/^\s*(\d+[.)-]|[-•*])\s*/, "").trim()).filter(Boolean);
  if (lines.length === 0) return { ok: false, error: "Escribe primero las ideas base, una por línea." };
  if (lines.length > AI_MAX_LINES) return { ok: false, error: `Son demasiadas líneas (máximo ${AI_MAX_LINES}).` };
  if (lines.some((l) => l.length > AI_MAX_LINE_CHARS) || input.text.length > AI_MAX_INPUT_CHARS) return { ok: false, error: "Alguna línea es demasiado larga. Divídela en hechos más cortos." };

  const masked = maskSensitive(JSON.stringify(lines), input.names);
  const maskedLines = JSON.parse(masked.text) as string[];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30_000);
  try {
    const res = await (deps.fetchImpl ?? (fetch as unknown as FetchLike))(env.ANTHROPIC_API_URL?.trim() || "https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY!.trim(), "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: env.AI_MODEL?.trim() || AI_MODEL_DEFAULT, max_tokens: 3000, temperature: 0.2, system: SYSTEM_PROMPT, messages: [{ role: "user", content: buildUserMessage(input.kind, maskedLines, input.context) }] }),
      signal: ctrl.signal,
    });
    if (!res.ok) return { ok: false, error: res.status === 401 || res.status === 403 ? "La clave de la IA no es válida. Avisa a quien administra la app." : res.status === 429 ? "La IA está ocupada. Inténtalo en un minuto." : "La IA no respondió bien. Inténtalo de nuevo." };
    const data = (await res.json()) as { content?: { type: string; text?: string }[] };
    const raw = (data.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("");
    const parsed = parseAiLines(raw, lines.length);
    if (!parsed) return { ok: false, error: "La IA devolvió algo que no se pudo leer. Inténtalo de nuevo." };
    return { ok: true, lines: parsed.map((l) => unmask(l, masked.map)) };
  } catch {
    return { ok: false, error: "No se pudo conectar con la IA. Inténtalo de nuevo." };
  } finally {
    clearTimeout(timer);
  }
}

/** Límite sencillo por persona: `max` usos cada 10 minutos. */
const usage = new Map<number, number[]>();
export function aiRateLimited(userId: number, max = 15, now = Date.now()): boolean {
  const mine = (usage.get(userId) ?? []).filter((t) => now - t < 600_000);
  if (mine.length >= max) {
    usage.set(userId, mine);
    return true;
  }
  usage.set(userId, [...mine, now]);
  return false;
}
