import { describe, expect, it } from "vitest";
import { evaluateHealth, overallHealth, type HealthFacts } from "../src/lib/health-core";

const now = new Date("2026-12-24T12:00:00Z");
const good: HealthFacts = { now, dbOk: true, dbMs: 12, storage: "s3", smtp: true, turn: true, lastBackupAt: new Date("2026-12-24T06:00:00Z"), backupCount: 14, restoreTest: { ok: true, at: new Date("2026-12-22T06:00:00Z") }, push: true, ocr: false, pendingDocs: 0, production: true };
const by = (f: HealthFacts, key: string) => evaluateHealth(f).find((c) => c.key === key)!;

describe("salud de la app", () => {
  it("todo en orden", () => {
    const checks = evaluateHealth(good);
    expect(overallHealth(checks)).toBe("ok");
    expect(checks.map((c) => c.key)).toEqual(["base", "almacenamiento", "respaldo", "restauracion", "correo", "video", "push", "indice", "ocr"]);
  });
  it("base caída es error; lenta es aviso", () => {
    expect(by({ ...good, dbOk: false, dbMs: null }, "base").status).toBe("error");
    expect(by({ ...good, dbMs: 3000 }, "base").status).toBe("aviso");
  });
  it("el disco local en producción es error y fuera de producción, aviso", () => {
    expect(by({ ...good, storage: "local" }, "almacenamiento")).toMatchObject({ status: "error" });
    expect(by({ ...good, storage: "local", production: false }, "almacenamiento").status).toBe("aviso");
  });
  it("la antigüedad de la copia", () => {
    expect(by({ ...good, lastBackupAt: new Date("2026-12-22T23:00:00Z") }, "respaldo").status).toBe("aviso");
    expect(by({ ...good, lastBackupAt: new Date("2026-12-20T00:00:00Z") }, "respaldo").status).toBe("error");
    expect(by({ ...good, lastBackupAt: null }, "respaldo").status).toBe("error");
    expect(by({ ...good, lastBackupAt: null, production: false }, "respaldo").status).toBe("aviso");
  });
  it("la restauración de prueba", () => {
    expect(by({ ...good, restoreTest: null }, "restauracion").status).toBe("aviso");
    expect(by({ ...good, restoreTest: { ok: false, at: now } }, "restauracion").status).toBe("error");
    expect(by({ ...good, restoreTest: { ok: true, at: new Date("2026-12-01T00:00:00Z") } }, "restauracion").status).toBe("aviso");
  });
  it("correo, relevo y avisos sin configurar son avisos con qué hacer", () => {
    for (const [patch, key] of [[{ smtp: false }, "correo"], [{ turn: false }, "video"], [{ push: false }, "push"]] as const) {
      const c = by({ ...good, ...patch }, key);
      expect(c.status).toBe("aviso");
      expect(c.fix).toBeTruthy();
    }
  });
  it("muchos documentos sin leer es aviso", () => {
    expect(by({ ...good, pendingDocs: 51 }, "indice").status).toBe("aviso");
    expect(by({ ...good, pendingDocs: 5 }, "indice").status).toBe("ok");
  });
  it("el peor estado manda y no se cuelan claves", () => {
    expect(overallHealth(evaluateHealth({ ...good, smtp: false }))).toBe("aviso");
    expect(overallHealth(evaluateHealth({ ...good, smtp: false, dbOk: false }))).toBe("error");
    expect(JSON.stringify(evaluateHealth(good))).not.toMatch(/password|secret|credential/i);
  });
});
