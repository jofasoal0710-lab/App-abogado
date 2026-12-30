"use server";

import { and, asc, desc, eq, inArray, max } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { citationTrayItems, clients, matterCitations, matters } from "@/db/schema";
import { matterAccessSql } from "@/lib/access";
import { getWritableMatter } from "@/lib/matter-write";
import { ACCESS_DENIED } from "@/lib/access-rules";
import { requireUser } from "@/lib/auth";
import { TRAY_MAX, trayBasisText, onlyNewCitations, trayCitations, trayTextWithArticles, type TrayItem } from "@/lib/citation-tray";
import { articleNumbersFrom, spaceSeparatedArticles } from "@/lib/law-parser";
import { articlesByNumber, articlesInRange, getLaw, lawOutline, loadedLaws, searchArticles } from "@/lib/laws";
import { getNorm, NORM_AREAS, NORMS, searchNorms, type NormArea } from "@/lib/normativa";

/* ───────────────────────── Bandeja («carrito») ───────────────────────── */

const cols = {
  id: citationTrayItems.id,
  normKey: citationTrayItems.normKey,
  normName: citationTrayItems.normName,
  normNumber: citationTrayItems.normNumber,
  article: citationTrayItems.article,
  note: citationTrayItems.note,
};

async function trayOf(userId: number): Promise<TrayItem[]> {
  return db.select(cols).from(citationTrayItems).where(eq(citationTrayItems.userId, userId)).orderBy(asc(citationTrayItems.position), asc(citationTrayItems.id));
}

export async function getTrayAction(): Promise<TrayItem[]> {
  const user = await requireUser();
  return trayOf(user.id);
}

export type TrayResult = { tray: TrayItem[]; error?: string; ok?: string };

/** Agrega artículos de una ley del catálogo («29», «97 bis»…). Lo repetido no se duplica. */
export async function addArticlesToTrayAction(normKey: string, articles: string[]): Promise<TrayResult> {
  const user = await requireUser();
  const norm = getNorm(String(normKey ?? ""));
  const current = await trayOf(user.id);
  if (!norm) return { tray: current, error: "Esa norma no está en el catálogo." };
  const wanted = [...new Set((Array.isArray(articles) ? articles : []).map((a) => String(a).trim().slice(0, 20)).filter(Boolean))].slice(0, 60);
  // Si la ley está cargada, solo artículos que existen (con su número tal como está en el texto).
  const law = await getLaw(norm.key);
  const numbers = law && wanted.length ? (await articlesByNumber(law.id, wanted.flatMap((a) => articleNumbersFrom(a)))).map((a) => a.number) : wanted;
  if (wanted.length && numbers.length === 0) return { tray: current, error: "No encontré ese artículo en el texto cargado." };
  const have = new Set(current.filter((i) => i.normKey === norm.key).map((i) => i.article ?? ""));
  const fresh = (numbers.length ? numbers : [""]).filter((n) => !have.has(n));
  if (current.length + fresh.length > TRAY_MAX) return { tray: current, error: `La bandeja admite hasta ${TRAY_MAX} artículos. Úsala o vacíala antes de seguir.` };
  if (fresh.length) {
    const [{ top }] = await db.select({ top: max(citationTrayItems.position) }).from(citationTrayItems).where(eq(citationTrayItems.userId, user.id));
    await db.insert(citationTrayItems).values(
      fresh.map((n, i) => ({ userId: user.id, normKey: norm.key, normName: norm.name, normNumber: norm.number, article: n || null, position: (top ?? 0) + 1 + i })),
    );
  }
  return { tray: await trayOf(user.id) };
}

/** Agrega una norma que no está en la app (reglamento, decreto, voto…), escrita a mano. */
export async function addManualToTrayAction(input: { name: string; number?: string; articles?: string; note?: string }): Promise<TrayResult> {
  const user = await requireUser();
  const current = await trayOf(user.id);
  const name = String(input?.name ?? "").trim().slice(0, 300);
  if (!name) return { tray: current, error: "Escribe el nombre de la norma." };
  if (current.length >= TRAY_MAX) return { tray: current, error: `La bandeja admite hasta ${TRAY_MAX} artículos.` };
  const [{ top }] = await db.select({ top: max(citationTrayItems.position) }).from(citationTrayItems).where(eq(citationTrayItems.userId, user.id));
  await db.insert(citationTrayItems).values({
    userId: user.id,
    normKey: null,
    normName: name,
    normNumber: String(input?.number ?? "").trim().replace(/^ley\s*(n\.?\s*[°º]?\s*)?/i, "").slice(0, 30) || null,
    article: String(input?.articles ?? "").trim().replace(/^art[ií]culos?\s*/i, "").slice(0, 200) || null,
    note: String(input?.note ?? "").trim().slice(0, 1000) || null,
    position: (top ?? 0) + 1,
  });
  return { tray: await trayOf(user.id) };
}

export async function removeFromTrayAction(id: number): Promise<TrayResult> {
  const user = await requireUser();
  await db.delete(citationTrayItems).where(and(eq(citationTrayItems.id, Number(id)), eq(citationTrayItems.userId, user.id)));
  return { tray: await trayOf(user.id) };
}

/** Quita de la bandeja un artículo concreto (el botón «✓ Agregado» al pulsarlo otra vez). */
export async function removeArticleFromTrayAction(normKey: string, article: string): Promise<TrayResult> {
  const user = await requireUser();
  await db.delete(citationTrayItems).where(and(eq(citationTrayItems.userId, user.id), eq(citationTrayItems.normKey, String(normKey)), eq(citationTrayItems.article, String(article))));
  return { tray: await trayOf(user.id) };
}

export async function setTrayNoteAction(id: number, note: string): Promise<TrayResult> {
  const user = await requireUser();
  await db
    .update(citationTrayItems)
    .set({ note: String(note ?? "").trim().slice(0, 1000) || null })
    .where(and(eq(citationTrayItems.id, Number(id)), eq(citationTrayItems.userId, user.id)));
  return { tray: await trayOf(user.id) };
}

/** Sube o baja un elemento (el orden es el de las citas en el escrito). */
export async function moveTrayItemAction(id: number, direction: "up" | "down"): Promise<TrayResult> {
  const user = await requireUser();
  const tray = await trayOf(user.id);
  const i = tray.findIndex((t) => t.id === Number(id));
  const j = direction === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= tray.length) return { tray };
  const order = tray.map((t) => t.id);
  [order[i], order[j]] = [order[j], order[i]];
  await db.transaction(async (tx) => {
    for (let k = 0; k < order.length; k++) await tx.update(citationTrayItems).set({ position: k + 1 }).where(and(eq(citationTrayItems.id, order[k]), eq(citationTrayItems.userId, user.id)));
  });
  return { tray: await trayOf(user.id) };
}

export async function clearTrayAction(): Promise<TrayResult> {
  const user = await requireUser();
  await db.delete(citationTrayItems).where(eq(citationTrayItems.userId, user.id));
  return { tray: [] };
}

/** Expedientes abiertos que la persona puede ver (para «Citar en un expediente» fuera de un expediente). */
export async function trayMattersAction(): Promise<{ id: number; label: string }[]> {
  const user = await requireUser();
  const rows = await db
    .select({ id: matters.id, number: matters.number, title: matters.title, client: clients.name })
    .from(matters)
    .innerJoin(clients, eq(clients.id, matters.clientId))
    .where(and(inArray(matters.status, ["abierto", "en_curso", "en_espera"]), matterAccessSql(user, matters.id)))
    .orderBy(desc(matters.openedAt))
    .limit(300);
  return rows.map((m) => ({ id: m.id, label: `${m.number} · ${m.title} (${m.client})` }));
}

/** Cita todo lo de la bandeja en el expediente (como fundamento de derecho) y la vacía. */
export async function citeTrayInMatterAction(matterId: number): Promise<TrayResult> {
  const user = await requireUser();
  const id = Number(matterId);
  const tray = await trayOf(user.id);
  if (!Number.isInteger(id) || !(await getWritableMatter(user, id))) return { tray, error: ACCESS_DENIED };
  if (tray.length === 0) return { tray, error: "La bandeja está vacía." };
  const already = await db.select({ normKey: matterCitations.normKey, normName: matterCitations.normName, articles: matterCitations.articles }).from(matterCitations).where(eq(matterCitations.matterId, id));
  const citations = onlyNewCitations(already, trayCitations(tray));
  if (citations.length === 0) {
    // Todo lo de la bandeja ya estaba citado: se vacía la bandeja y se avisa, sin repetir nada.
    await db.delete(citationTrayItems).where(and(eq(citationTrayItems.userId, user.id), inArray(citationTrayItems.id, tray.map((t) => t.id))));
    revalidatePath(`/expedientes/${id}`);
    return { tray: [], ok: "Esas normas ya estaban citadas en el expediente: no se repitieron." };
  }
  await db.transaction(async (tx) => {
    await tx.insert(matterCitations).values(citations.map((c) => ({ matterId: id, normKey: c.normKey, normName: c.normName, normNumber: c.normNumber, articles: c.articles, note: c.note, createdById: user.id })));
    await tx.delete(citationTrayItems).where(and(eq(citationTrayItems.userId, user.id), inArray(citationTrayItems.id, tray.map((t) => t.id))));
  });
  revalidatePath(`/expedientes/${id}`);
  return { tray: [], ok: `${citations.length === 1 ? "1 cita añadida" : `${citations.length} citas añadidas`} al expediente.` };
}

/** Texto para insertar en un escrito o copiar: solo las citas, o las citas con el texto de cada artículo. */
export async function trayTextAction(withText: boolean): Promise<string> {
  const user = await requireUser();
  const tray = await trayOf(user.id);
  if (!withText) return trayBasisText(tray);
  const loaded = await loadedLaws();
  const bodies = new Map<number, string>();
  for (const it of tray) {
    const law = it.normKey && it.article ? loaded.get(it.normKey) : undefined;
    if (!law) continue;
    const [a] = await articlesByNumber(law.id, [it.article!]);
    if (a) bodies.set(it.id, a.body);
  }
  return trayTextWithArticles(tray, bodies);
}

/* ───────────────────────── Explorador de leyes ───────────────────────── */

/** Límite sencillo por persona (las búsquedas se lanzan al escribir). */
const recent = new Map<number, number[]>();
function limited(userId: number) {
  const now = Date.now();
  const mine = (recent.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (mine.length >= 120) return true;
  recent.set(userId, [...mine, now]);
  return false;
}

export type ExplorerLaw = { key: string; name: string; number: string | null; loaded: boolean; count: number };
export type ExplorerArea = { area: NormArea; label: string; laws: ExplorerLaw[] };

/** Todas las normas del catálogo, por materia, con cuáles tienen el texto en la app. */
export async function explorerCatalogAction(): Promise<ExplorerArea[]> {
  await requireUser();
  const loaded = await loadedLaws();
  return (Object.keys(NORM_AREAS) as NormArea[])
    .map((area) => ({
      area,
      label: NORM_AREAS[area],
      laws: NORMS.filter((n) => n.area === area).map((n) => ({ key: n.key, name: n.name, number: n.number, loaded: loaded.has(n.key), count: loaded.get(n.key)?.articleCount ?? 0 })),
    }))
    .filter((a) => a.laws.length);
}

export type ExplorerArticle = { normKey: string; lawName: string; number: string; ordinal: number; heading: string | null; body: string | null; snippet: string | null };

/**
 * Búsqueda del explorador: «29 código de trabajo», «art. 168 familia», «pensión provisional» o «7654».
 * Con normKey, busca solo dentro de esa ley («29» o palabras).
 */
export async function explorerSearchAction(raw: string, normKey?: string): Promise<{ laws: ExplorerLaw[]; articles: ExplorerArticle[] }> {
  const user = await requireUser();
  const empty = { laws: [], articles: [] };
  if (limited(user.id)) return empty;
  const q = spaceSeparatedArticles(String(raw ?? "").trim().slice(0, 160));
  if (q.length < 1) return empty;
  const loaded = await loadedLaws();
  const lawInfo = (key: string): ExplorerLaw => {
    const n = getNorm(key)!;
    return { key, name: n.name, number: n.number, loaded: loaded.has(key), count: loaded.get(key)?.articleCount ?? 0 };
  };

  // Dentro de una ley: números («29», «28 y 29») o palabras.
  if (normKey) {
    const law = loaded.get(String(normKey));
    if (!law) return empty;
    const n = getNorm(law.normKey)!;
    if (/^(art[ií]?culos?\.?\s*)?[\d\s,y\-al]+(bis|ter)?$/i.test(q)) {
      const arts = await articlesByNumber(law.id, articleNumbersFrom(q));
      return { laws: [], articles: arts.map((a) => ({ normKey: law.normKey, lawName: n.name, number: a.number, ordinal: a.ordinal, heading: a.heading, body: a.body, snippet: null })) };
    }
    const hits = await searchArticles(q, { lawId: law.id, limit: 40 });
    return { laws: [], articles: hits.map((h) => ({ normKey: h.normKey, lawName: n.name, number: h.number, ordinal: h.ordinal, heading: h.heading, body: null, snippet: h.snippet })) };
  }

  // «29 código de trabajo» / «art. 28 y 29 trabajo»
  const m = /^(?:art(?:[ií]culos?|s?\.)?\s*)?((?:\d+(?:\s*bis)?)(?:\s*(?:,|y|al|-)\s*\d+(?:\s*bis)?)*)\s+(?:del?\s+)?(.+)$/i.exec(q);
  if (m) {
    const out: ExplorerArticle[] = [];
    const norms = searchNorms(m[2]).slice(0, 3);
    for (const n of norms) {
      const law = loaded.get(n.key);
      if (!law) continue;
      for (const a of await articlesByNumber(law.id, articleNumbersFrom(m[1])))
        out.push({ normKey: n.key, lawName: n.name, number: a.number, ordinal: a.ordinal, heading: a.heading, body: a.body, snippet: null });
    }
    if (out.length || norms.length) return { laws: norms.map((n) => lawInfo(n.key)), articles: out };
  }

  const laws = searchNorms(q).slice(0, 6).map((n) => lawInfo(n.key));
  const hits = loaded.size ? await searchArticles(q, { limit: 30, anyWords: q.split(/\s+/).length > 3 }) : [];
  return {
    laws,
    articles: hits.map((h) => ({ normKey: h.normKey, lawName: getNorm(h.normKey)?.name ?? h.title, number: h.number, ordinal: h.ordinal, heading: h.heading, body: null, snippet: h.snippet })),
  };
}

/** Índice de una ley: títulos y capítulos con sus artículos. */
export async function explorerOutlineAction(normKey: string) {
  await requireUser();
  const law = await getLaw(String(normKey ?? ""));
  if (!law) return [];
  return lawOutline(law.id);
}

/** Artículos de una ley entre dos posiciones (un capítulo, o los de alrededor de un artículo). */
export async function explorerArticlesAction(normKey: string, from: number, to: number): Promise<ExplorerArticle[]> {
  const user = await requireUser();
  if (limited(user.id)) return [];
  const law = await getLaw(String(normKey ?? ""));
  const n = law ? getNorm(law.normKey) : undefined;
  const f = Math.max(1, Math.floor(Number(from))), t = Math.floor(Number(to));
  if (!law || !n || !Number.isFinite(f) || !Number.isFinite(t) || t < f) return [];
  const rows = await articlesInRange(law.id, f, Math.min(t, f + 120));
  return rows.map((a) => ({ normKey: law.normKey, lawName: n.name, number: a.number, ordinal: a.ordinal, heading: a.heading, body: a.body, snippet: null }));
}
