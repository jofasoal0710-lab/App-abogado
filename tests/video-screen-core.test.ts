import { describe, expect, it } from "vitest";
import { blockedWhere, canShareHere, isAllowedTarget } from "../src/lib/video-screen-core";

const O = "https://app.example";
const scope = { matterId: 3, docs: [10, 11], writings: [7] };
const ok = (h: string) => isAllowedTarget(h, O, scope);

describe("isAllowedTarget", () => {
  it("permite el expediente de la cita y lo que cuelga de él", () => {
    for (const h of ["/expedientes/3", "/expedientes/3/", "/expedientes/3?tab=notas", "/expedientes/3/editar", "/expedientes/3/video", `${O}/expedientes/3#x`]) expect(ok(h), h).toBe(true);
  });
  it("bloquea otro expediente, aunque empiece igual", () => {
    for (const h of ["/expedientes/5", "/expedientes/31", "/expedientes/03", "/expedientes/30/editar", "/expedientes", "/expedientes/nuevo", "/expedientes/3x"]) expect(ok(h), h).toBe(false);
  });
  it("bloquea las demás secciones de la app", () => {
    for (const h of ["/", "/clientes", "/clientes/1", "/facturas", "/facturas/2", "/cobros", "/agenda", "/horas", "/equipo", "/seguridad", "/herramientas", "/cuenta", "/ayuda", "/video/1", "/api/auth/signout"]) expect(ok(h), h).toBe(false);
  });
  it("permite solo los documentos y escritos de ese expediente", () => {
    expect(ok("/documentos/10")).toBe(true);
    expect(ok("/documentos/11/")).toBe(true);
    expect(ok("/documentos/12")).toBe(false);
    expect(ok("/documentos")).toBe(false);
    expect(ok("/documentos/10/otra")).toBe(false);
    expect(ok("/escritos/7")).toBe(true);
    expect(ok("/escritos/8")).toBe(false);
    expect(ok("/api/documentos/10/ver")).toBe(true);
    expect(ok("/api/documentos/12/ver")).toBe(false);
    expect(ok("/api/escritos/7/ver")).toBe(true);
    expect(ok("/api/escritos/10/ver")).toBe(false);
  });
  it("no se deja engañar por rutas con puntos, barras repetidas ni codificación", () => {
    for (const h of ["/expedientes/3/../5", "/expedientes/3/%2e%2e/5", "/expedientes/3/..%2f5/x", "/expedientes//5", "//expedientes/3", "/expedientes/3/./../../clientes", "/documentos/10/../12", "/%2e%2e/clientes"]) {
      const allowed = ok(h);
      // lo que importa: nada que acabe fuera del expediente 3 se permite
      const u = new URL(h, O);
      const inside = u.origin === O && /^\/expedientes\/3(\/|$)/.test(u.pathname);
      const doc = u.origin === O && /^\/documentos\/(10|11)\/?$/.test(u.pathname);
      expect(allowed, `${h} -> ${u.pathname}`).toBe((inside || doc) && !h.startsWith("//"));
    }
  });
  it("bloquea otros sitios y direcciones raras", () => {
    for (const h of ["https://evil.example/expedientes/3", "http://app.example/expedientes/3", "//evil.example/expedientes/3", "javascript:alert(1)", "data:text/html,hola", "blob:https://app.example/x", "mailto:a@b.c", "", "http://"]) expect(ok(h), h).toBe(false);
  });
  it("el marco vacío es neutro", () => {
    expect(ok("about:blank")).toBe(true);
  });
});

describe("blockedWhere", () => {
  it("nombra el tipo de lugar, nunca la dirección", () => {
    expect(blockedWhere("/expedientes/5", O)).toBe("otro expediente");
    expect(blockedWhere("/clientes/9", O)).toBe("los clientes");
    expect(blockedWhere("/facturas/9", O)).toBe("la facturación");
    expect(blockedWhere("/", O)).toBe("el panel");
    expect(blockedWhere("https://evil.example/x", O)).toBe("otro sitio web");
    expect(blockedWhere("/agenda", O)).toBe("otra sección de la app");
  });
});

describe("canShareHere", () => {
  it("hace falta captura de pantalla y limitarla a un elemento", () => {
    const gdm = { mediaDevices: { getDisplayMedia: () => {} } };
    expect(canShareHere(gdm, { RestrictionTarget: function () {} })).toBe(true);
    expect(canShareHere(gdm, { CropTarget: function () {} })).toBe(true);
    expect(canShareHere(gdm, {})).toBe(false);
    expect(canShareHere({}, { RestrictionTarget: function () {} })).toBe(false);
  });
});
