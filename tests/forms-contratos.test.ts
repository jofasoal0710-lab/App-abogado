import { describe, expect, it } from "vitest";
import { getTemplate } from "../src/lib/forms/templates";
import type { Block } from "../src/lib/forms/engine";
import { ephemeralStorageWarning } from "../src/lib/storage-warning";

const text = (bs: Block[]) => bs.map((b) => ("text" in b ? b.text : "items" in b ? b.items.join(" ") : b.lines.join(" "))).join("\n");
const KEYS = ["contrato-servicios-profesionales", "poder-especial-judicial", "contrato-arrendamiento-vivienda", "carta-cierre-expediente"];

describe("contratos, poder judicial y carta de cierre", () => {
  it("existen y no se repiten las claves", () => {
    for (const k of KEYS) expect(getTemplate(k), k).not.toBeNull();
  });
  it("con los datos en blanco se redactan igual (con líneas para completar a mano)", () => {
    for (const k of KEYS) {
      const t = getTemplate(k)!;
      const out = text(t.render({}));
      expect(out.length).toBeGreaterThan(200);
      expect(out).toContain("________");
    }
  });
  it("el contrato de honorarios usa lo que se le da", () => {
    const out = text(getTemplate("contrato-servicios-profesionales")!.render({ cliente: "Ana Mora Prueba", cedula: "1-0000-0000", abogado: "Lucía Fernández", carne: "12345", objeto: "cobrar la factura 100", honorarios: "₡300 000 fijos", fecha: "2026-12-22", lugar: "San José" }));
    expect(out).toContain("Ana Mora Prueba");
    expect(out).toContain("cobrar la factura 100");
    expect(out).toContain("₡300 000 fijos");
    expect(out).toContain("22 de diciembre de 2026");
    expect(out).toMatch(/no garantiza un resultado/);
  });
  it("el poder judicial lleva la autenticación del abogado", () => {
    const out = text(getTemplate("poder-especial-judicial")!.render({ cliente: "Ana Mora Prueba", abogado: "Lucía Fernández", proceso: "cobro", juzgado: "Juzgado Civil de San José", facultades: "conciliar y desistir" }));
    expect(out).toContain("AUTENTICACIÓN");
    expect(out).toContain("autentico la firma");
    expect(out).toContain("conciliar y desistir");
  });
  it("la carta de cierre lista los documentos devueltos solo si hay", () => {
    const t = getTemplate("carta-cierre-expediente")!;
    expect(text(t.render({ cliente: "Ana", resultado: "se cobró", devueltos: "Escritura original\nCédula" }))).toContain("Escritura original");
    expect(text(t.render({ cliente: "Ana", resultado: "se cobró" }))).not.toContain("Le devolvemos");
  });
  it("las cuatro son de despacho (kind escrito) y traen un campo obligatorio", () => {
    for (const k of KEYS) {
      const t = getTemplate(k)!;
      expect(t.kind).toBe("escrito");
      expect(t.fields.some((f) => f.required)).toBe(true);
    }
  });
});

describe("aviso de almacenamiento que se pierde", () => {
  it("avisa solo en producción con disco local", () => {
    expect(ephemeralStorageWarning({ NODE_ENV: "production", STORAGE_DRIVER: "local" })).toMatch(/se pierden/);
    expect(ephemeralStorageWarning({ NODE_ENV: "production" })).toMatch(/S3/);
  });
  it("no avisa con S3, con disco persistente, en pruebas ni en desarrollo", () => {
    expect(ephemeralStorageWarning({ NODE_ENV: "production", STORAGE_DRIVER: "s3" })).toBeNull();
    expect(ephemeralStorageWarning({ NODE_ENV: "production", STORAGE_PERSISTENT: "1" })).toBeNull();
    expect(ephemeralStorageWarning({ NODE_ENV: "production", APP_ENV_LABEL: "pruebas" })).toBeNull();
    expect(ephemeralStorageWarning({ NODE_ENV: "development" })).toBeNull();
  });
});
