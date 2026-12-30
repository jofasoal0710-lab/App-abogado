import { describe, expect, it } from "vitest";
import { GRANT_DURATIONS, canWriteMatter, grantExpiry, grantIsActive } from "../src/lib/access-rules";
import { SYSTEM_ROLES } from "../src/lib/permissions";

const lawyer = { id: 2, permissions: [] as string[] };
const admin = { id: 1, permissions: ["expedientes.gestionar_acceso"] };
const M = (responsibleId: number | null) => ({ responsibleId });

describe("quién puede modificar un expediente", () => {
  it("quien lo lleva puede; un expediente sin responsable lo puede modificar cualquiera que lo vea", () => {
    expect(canWriteMatter(lawyer as never, M(2), { memberIds: [], hasActiveGrant: false })).toBe(true);
    expect(canWriteMatter(lawyer as never, M(null), { memberIds: [], hasActiveGrant: false })).toBe(true);
  });
  it("el de otra persona solo se ve: sin ser miembro y sin permiso no se puede modificar", () => {
    expect(canWriteMatter(lawyer as never, M(3), { memberIds: [], hasActiveGrant: false })).toBe(false);
    expect(canWriteMatter(lawyer as never, M(3), { memberIds: [9, 4], hasActiveGrant: false })).toBe(false);
  });
  it("un miembro del expediente o quien tiene un permiso vigente sí puede", () => {
    expect(canWriteMatter(lawyer as never, M(3), { memberIds: [2], hasActiveGrant: false })).toBe(true);
    expect(canWriteMatter(lawyer as never, M(3), { memberIds: [], hasActiveGrant: true })).toBe(true);
  });
  it("la administración conserva el acceso completo", () => {
    expect(canWriteMatter(admin as never, M(3), { memberIds: [], hasActiveGrant: false })).toBe(true);
  });
  it("los roles reales: solo el de administración tiene el permiso de gestionar el acceso", () => {
    const holders = Object.entries(SYSTEM_ROLES).filter(([, r]) => (r.permissions as readonly string[]).includes("expedientes.gestionar_acceso")).map(([k]) => k);
    expect(holders).toContain("admin");
    expect(holders).not.toContain("abogado");
  });
});

describe("permisos temporales", () => {
  const t0 = new Date("2026-12-30T12:00:00Z");
  it("24 h, 7 días o sin vencimiento", () => {
    expect(grantExpiry("24h", t0)?.toISOString()).toBe("2026-12-31T12:00:00.000Z");
    expect(grantExpiry("7d", t0)?.toISOString()).toBe("2027-01-06T12:00:00.000Z");
    expect(grantExpiry("siempre", t0)).toBeNull();
    expect(Object.keys(GRANT_DURATIONS)).toEqual(["24h", "7d", "siempre"]);
  });
  it("solo vale un permiso aprobado que no ha vencido", () => {
    expect(grantIsActive({ status: "aprobada", expiresAt: null }, t0)).toBe(true);
    expect(grantIsActive({ status: "aprobada", expiresAt: new Date("2026-12-30T12:00:01Z") }, t0)).toBe(true);
    expect(grantIsActive({ status: "aprobada", expiresAt: new Date("2026-12-30T11:59:59Z") }, t0)).toBe(false);
    expect(grantIsActive({ status: "aprobada", expiresAt: t0 }, t0)).toBe(false);
    for (const s of ["pendiente", "rechazada", "revocada"]) expect(grantIsActive({ status: s, expiresAt: null }, t0)).toBe(false);
  });
});
