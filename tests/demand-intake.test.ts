import { describe, expect, it } from "vitest";
import { analyzeDemand } from "../src/lib/demand-analysis";
import { findPartyIds, isLikelySameName, nameSimilarity, normalizeCaseNumber, parseIdentification, partiesOf, proposeMatterTitle } from "../src/lib/demand-intake";

const TEXTO = `JUZGADO CIVIL DE HEREDIA. Expediente N.º 21-000123-0164-CI
Proceso: Ordinario civil
Quien suscribe, María Solís Vega, mayor, casada, vecina de Heredia, portadora de la cédula de identidad número 1-1111-1111, interpongo DEMANDA ORDINARIA contra INDUSTRIAS BETA S.A., cédula jurídica 3-101-654321, representada por Pedro Mora Cruz, cédula 2-2222-2222.
HECHOS
1) Las partes firmaron un contrato de suministro el 3 de marzo de 2024.
2) La demandada incumplió las entregas de mayo.
PRETENSIONES
1) Que se condene al pago de ₡5.000.000.
PRUEBA
Documental: contrato.`;

describe("lectura de partes e identificaciones", () => {
  const a = analyzeDemand(TEXTO);
  it("encuentra la cédula de cada parte sin mezclar las de las otras", () => {
    const ids = findPartyIds(TEXTO, partiesOf(a));
    const actor = ids.find((p) => p.role === "actor");
    const dem = ids.find((p) => p.role === "demandado");
    expect(actor?.idRaw).toBe("1-1111-1111");
    expect(dem?.idRaw).toBe("3-101-654321");
  });
  it("valida el tipo y normaliza", () => {
    expect(parseIdentification("1-1111-1111")).toEqual({ idType: "cedula_fisica", value: "111111111" });
    expect(parseIdentification("3-101-654321")).toEqual({ idType: "cedula_juridica", value: "3101654321" });
    expect(parseIdentification("0-0000-0000")).toBeNull();
    expect(parseIdentification(null)).toBeNull();
  });
  it("sin cédula cerca del nombre devuelve null", () => {
    expect(findPartyIds("Actor: Ana Pérez Soto. Demandado: Luis Ruiz Mora.", [{ name: "Ana Pérez Soto", role: "actor" }])[0].idRaw).toBeNull();
  });
});

describe("comparación de nombres y números judiciales", () => {
  it("ignora tildes, mayúsculas, orden y partículas", () => {
    expect(nameSimilarity("MARÍA SOLÍS VEGA", "Solis Vega Maria")).toBe(1);
    expect(isLikelySameName("María Solís Vega", "MARIA SOLIS VEGA")).toBe(true);
    expect(isLikelySameName("Industrias Beta S.A.", "INDUSTRIAS BETA SOCIEDAD ANONIMA")).toBe(true);
  });
  it("no confunde a dos personas que solo comparten el primer nombre", () => {
    expect(isLikelySameName("María Solís Vega", "María Rojas Vega")).toBe(false);
    expect(isLikelySameName("Pedro", "Pedro")).toBe(false); // una sola palabra no basta
  });
  it("compara números judiciales sin guiones, espacios ni prefijos", () => {
    expect(normalizeCaseNumber("Expediente N.º 21-000123-0164-CI")).toBe("210001230164CI");
    expect(normalizeCaseNumber("21-000123-0164-ci")).toBe(normalizeCaseNumber("21 000123 0164 CI"));
    expect(normalizeCaseNumber(null)).toBe("");
  });
});

describe("título propuesto", () => {
  it("cambia según de qué lado esté el cliente", () => {
    const a = analyzeDemand(TEXTO);
    const ids = findPartyIds(TEXTO, partiesOf(a));
    const dem = ids.find((p) => p.role === "demandado")!;
    const act = ids.find((p) => p.role === "actor")!;
    expect(proposeMatterTitle(a, dem, [act])).toMatch(/INDUSTRIAS BETA S\.A\. \(demandado\/a\) — demanda de María Solís Vega/);
    expect(proposeMatterTitle(a, act, [dem])).toMatch(/María Solís Vega contra INDUSTRIAS BETA S\.A\./);
    expect(proposeMatterTitle(a, null, []).length).toBeGreaterThan(3);
  });
});
