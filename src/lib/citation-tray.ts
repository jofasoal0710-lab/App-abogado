/**
 * Bandeja de citas («carrito»): reglas puras para agrupar lo elegido y convertirlo en citas.
 * Se usa en el servidor (citar en un expediente) y en el navegador (insertar en un escrito, copiar).
 */
import { articleNumbersFrom, joinArticleNumbers } from "./law-parser";
import { citationText, normLabel } from "./normativa";

export type TrayItem = {
  id: number;
  normKey: string | null;
  normName: string;
  normNumber: string | null;
  article: string | null;
  note: string | null;
};

/** Máximo de elementos en la bandeja de una persona. */
export const TRAY_MAX = 200;

export type TrayGroup = { key: string; normKey: string | null; normName: string; normNumber: string | null; label: string; items: TrayItem[] };

/** Agrupa por norma, en el orden en que se agregó la primera de cada una. */
export function groupTray(items: TrayItem[]): TrayGroup[] {
  const groups = new Map<string, TrayGroup>();
  for (const it of items) {
    const key = it.normKey ?? `manual:${it.normName.trim().toLowerCase()}|${(it.normNumber ?? "").trim()}`;
    let g = groups.get(key);
    if (!g) {
      g = { key, normKey: it.normKey, normName: it.normName, normNumber: it.normNumber, label: normLabel({ name: it.normName, number: it.normNumber }), items: [] };
      groups.set(key, g);
    }
    g.items.push(it);
  }
  return [...groups.values()];
}

export type TrayCitation = { normKey: string | null; normName: string; normNumber: string | null; articles: string | null; note: string | null };

/**
 * Citas finales: los artículos sin nota de una misma ley se juntan en una sola cita
 * («Artículos 35, 48 y 51 del Código de Familia»); los que llevan nota van aparte, con su nota.
 */
export function trayCitations(items: TrayItem[]): TrayCitation[] {
  const out: TrayCitation[] = [];
  for (const g of groupTray(items)) {
    const base = { normKey: g.normKey, normName: g.normName, normNumber: g.normNumber };
    const plain = g.items.filter((i) => !i.note?.trim());
    const singles = plain.filter((i) => i.article && isSingleArticle(i.article)).map((i) => i.article!.trim());
    const others = plain.filter((i) => !(i.article && isSingleArticle(i.article)));
    if (singles.length) out.push({ ...base, articles: joinArticleNumbers(singles), note: null });
    // Texto libre («31 al 35») o la norma entera (sin artículo): cada uno tal cual, sin repetir.
    const seen = new Set<string>();
    for (const i of others) {
      const a = i.article?.trim() || null;
      if (seen.has(a ?? "")) continue;
      seen.add(a ?? "");
      // La norma entera no hace falta si ya se citan artículos suyos.
      if (!a && (singles.length || others.some((o) => o.article?.trim()))) continue;
      out.push({ ...base, articles: a, note: null });
    }
    for (const i of g.items.filter((x) => x.note?.trim())) out.push({ ...base, articles: i.article?.trim() || null, note: i.note!.trim() });
  }
  return out;
}

/** «29», «97 bis», «66-C», «Único», «IV»: un artículo concreto (no una lista ni un rango). */
export function isSingleArticle(a: string): boolean {
  return /^(\d+(\s+(bis|ter|quater|quinquies|sexies))?|\d+-[A-Z]{1,2}|Único|[IVXLCDM]+)$/.test(a.trim());
}

/** Fundamento de derecho a partir de la bandeja: una cita por línea. */
export function trayBasisText(items: TrayItem[]): string {
  return trayCitations(items).map(citationText).join("\n");
}

/**
 * Lo mismo, pero con el texto de cada artículo (si la ley está cargada): una entrada por artículo,
 * «Artículo 29 del Código de Trabajo (Ley N.° 2). Dice así: «…»». Lo que no tiene texto va como cita.
 */
export function trayTextWithArticles(items: TrayItem[], bodies: Map<number, string>): string {
  const lines: string[] = [];
  for (const g of groupTray(items)) {
    for (const i of g.items) {
      const cite = citationText({ normName: i.normName, normNumber: i.normNumber, articles: i.article, note: i.note });
      const body = bodies.get(i.id);
      lines.push(body ? `${cite} Dice así: «${body.replace(/\s*\n+\s*/g, " ").trim()}»` : cite);
    }
  }
  return lines.join("\n");
}

/** «5 artículos de 2 normas», «1 artículo». */
export function traySummary(items: TrayItem[]): string {
  const n = items.length;
  const laws = groupTray(items).length;
  const what = `${n} ${n === 1 ? "artículo" : "artículos"}`;
  return laws > 1 ? `${what} de ${laws} normas` : what;
}

type Existing = { normKey: string | null; normName: string; normNumber?: string | null; articles: string | null; note?: string | null };

/**
 * Quita de lo que se va a citar lo que el expediente ya cita: los mismos artículos de la misma norma no se repiten
 * (se citan solo los que faltan) ni la misma cita manual. Las citas con nota siempre se conservan: la nota es nueva.
 */
export function onlyNewCitations(existing: Existing[], incoming: TrayCitation[]): TrayCitation[] {
  const had = new Map<string, Set<string>>();
  const hadText = new Set<string>();
  for (const e of existing) {
    const k = e.normKey ?? "";
    if (k) {
      const set = had.get(k) ?? new Set<string>();
      if (!e.articles?.trim()) set.add("*");
      for (const n of articleNumbersFrom(e.articles)) set.add(n);
      had.set(k, set);
    }
    hadText.add(`${e.normName}|${(e.articles ?? "").trim()}`.toLowerCase());
  }
  const out: TrayCitation[] = [];
  for (const c of incoming) {
    if (c.note?.trim()) { out.push(c); continue; }
    const k = c.normKey ?? "";
    const set = k ? had.get(k) : undefined;
    if (set) {
      if (set.has("*") && !c.articles?.trim()) continue;
      const nums = articleNumbersFrom(c.articles);
      if (nums.length) {
        const fresh = nums.filter((n) => !set.has(n));
        if (!fresh.length) continue;
        out.push(fresh.length === nums.length ? c : { ...c, articles: joinArticleNumbers(fresh) });
        for (const n of fresh) set.add(n);
        continue;
      }
    }
    const t = `${c.normName}|${(c.articles ?? "").trim()}`.toLowerCase();
    if (!k && hadText.has(t)) continue;
    out.push(c);
  }
  return out;
}
