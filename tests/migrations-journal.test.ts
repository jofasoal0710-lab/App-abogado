import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Drizzle solo aplica las migraciones cuya fecha («when») es mayor que la de la última ya aplicada. Si una migración nueva
 * trae una fecha menor que la anterior, en las bases que ya estaban al día se SALTA sin avisar (pasó con la 0058: producción
 * quedó sin la tabla de demandas recibidas). Estas pruebas impiden que vuelva a ocurrir.
 */
const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as { entries: { idx: number; when: number; tag: string }[] };

describe("registro de migraciones", () => {
  it("las fechas crecen estrictamente en el orden del registro", () => {
    for (let i = 1; i < journal.entries.length; i++) {
      const prev = journal.entries[i - 1];
      const cur = journal.entries[i];
      expect(cur.when, `${cur.tag} (${cur.when}) debe ser posterior a ${prev.tag} (${prev.when})`).toBeGreaterThan(prev.when);
    }
  });
  it("los números son consecutivos y cada entrada tiene su archivo .sql", () => {
    const files = new Set(readdirSync("drizzle").filter((f) => f.endsWith(".sql")).map((f) => f.replace(/\.sql$/, "")));
    journal.entries.forEach((e, i) => {
      expect(e.idx).toBe(i);
      expect(files.has(e.tag), `falta drizzle/${e.tag}.sql`).toBe(true);
    });
    expect(files.size).toBe(journal.entries.length);
  });
});
