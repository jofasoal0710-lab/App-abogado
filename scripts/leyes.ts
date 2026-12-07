/**
 * Leyes dentro del proyecto (ver src/db/laws-bundle.ts).
 *   npm run db:laws            carga las que falten
 *   npm run db:laws -- --todas sustituye también las existentes
 *   npm run db:laws:export     guarda las de la base en data/leyes.json.gz
 */
import { mkdirSync } from "node:fs";
import { Pool } from "pg";
import { pgConfig } from "../src/db/connection";
import { LAWS_FILE, loadBundle, readLawsFromDb, writeBundle } from "../src/db/laws-bundle";

async function main() {
  const pool = new Pool({ ...pgConfig(), connectionTimeoutMillis: 15_000 });
  pool.on("error", () => {});
  try {
    if (process.argv.includes("--exportar")) {
      const laws = await readLawsFromDb(pool);
      mkdirSync("data", { recursive: true });
      writeBundle(laws);
      console.log(`${laws.length} leyes (${laws.reduce((s, l) => s + l.articles.length, 0)} artículos) guardadas en ${LAWS_FILE}.`);
    } else {
      const r = await loadBundle(pool, { replace: process.argv.includes("--todas") });
      console.log(r.loaded.length ? `Cargadas ${r.loaded.length} leyes: ${r.loaded.join(", ")}.` : "No faltaba ninguna ley.");
      if (r.skipped) console.log(`${r.skipped} ya estaban en la base (no se tocan; usa --todas para sustituirlas).`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
