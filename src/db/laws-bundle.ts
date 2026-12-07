/**
 * Copia de las leyes cargadas (textos de SINALEVI, artículo por artículo) dentro del propio proyecto:
 * data/leyes.json.gz. Así una base nueva o restaurada no se queda sin leyes.
 *
 *   npm run db:laws:export   → guarda en el archivo las leyes de la base (tras cargar o actualizar una ley)
 *   npm run db:laws          → carga del archivo las leyes que falten (nunca pisa las que ya existen)
 *   npm run db:laws -- --todas  → sustituye también las existentes por la versión del archivo
 *
 * Al desplegar, src/db/migrate.ts carga el archivo solo si la base no tiene ninguna ley.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import type { Pool, PoolClient } from "pg";

export const LAWS_FILE = "data/leyes.json.gz";

export type BundledLaw = {
  normKey: string;
  title: string;
  versionLabel: string | null;
  sourceUrl: string | null;
  retrievedOn: string;
  articles: { ordinal: number; number: string; heading: string | null; body: string }[];
};

/** Lee todas las leyes de la base, ordenadas (para que el archivo cambie solo si cambian las leyes). */
export async function readLawsFromDb(pool: Pool): Promise<BundledLaw[]> {
  const laws = await pool.query("select id, norm_key, title, version_label, source_url, retrieved_on::text as retrieved_on from law_texts order by norm_key");
  const out: BundledLaw[] = [];
  for (const l of laws.rows) {
    const arts = await pool.query("select ordinal, number, heading, body from law_articles where law_id=$1 order by ordinal", [l.id]);
    out.push({ normKey: l.norm_key, title: l.title, versionLabel: l.version_label, sourceUrl: l.source_url, retrievedOn: l.retrieved_on, articles: arts.rows });
  }
  return out;
}

export function writeBundle(laws: BundledLaw[], file = LAWS_FILE) {
  writeFileSync(file, gzipSync(Buffer.from(JSON.stringify(laws)), { level: 9 }));
}

export function readBundle(file = LAWS_FILE): BundledLaw[] {
  if (!existsSync(file)) return [];
  return JSON.parse(gunzipSync(readFileSync(file)).toString("utf8")) as BundledLaw[];
}

async function insertLaw(client: PoolClient, law: BundledLaw) {
  const { rows } = await client.query(
    `insert into law_texts (norm_key, title, version_label, source_url, retrieved_on, article_count)
     values ($1,$2,$3,$4,$5,$6)
     on conflict (norm_key) do update set title=excluded.title, version_label=excluded.version_label, source_url=excluded.source_url,
       retrieved_on=excluded.retrieved_on, article_count=excluded.article_count, created_at=now()
     returning id`,
    [law.normKey, law.title, law.versionLabel, law.sourceUrl, law.retrievedOn, law.articles.length],
  );
  const id = rows[0].id as number;
  await client.query("delete from law_articles where law_id=$1", [id]);
  for (let i = 0; i < law.articles.length; i += 200) {
    const chunk = law.articles.slice(i, i + 200);
    const params: unknown[] = [];
    const values = chunk.map((a, j) => {
      params.push(id, a.ordinal, a.number, a.heading, a.body);
      const b = j * 5;
      return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5})`;
    });
    await client.query(`insert into law_articles (law_id, ordinal, number, heading, body) values ${values.join(",")}`, params);
  }
}

/** Carga las leyes del archivo: las que faltan, o todas con `replace`. Cada ley, todo o nada. */
export async function loadBundle(pool: Pool, opts: { replace?: boolean; file?: string } = {}): Promise<{ loaded: string[]; skipped: number }> {
  const laws = readBundle(opts.file);
  const existing = new Set((await pool.query("select norm_key from law_texts")).rows.map((r) => r.norm_key as string));
  const loaded: string[] = [];
  let skipped = 0;
  for (const law of laws) {
    if (existing.has(law.normKey) && !opts.replace) {
      skipped++;
      continue;
    }
    const client = await pool.connect();
    try {
      await client.query("begin");
      await insertLaw(client, law);
      await client.query("commit");
      loaded.push(law.normKey);
    } catch (err) {
      await client.query("rollback").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
  return { loaded, skipped };
}
