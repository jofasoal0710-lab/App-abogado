import { describe, expect, it } from "vitest";
import { namesMatch, nameTokens, textMentionsId, restrictedConflictText } from "../src/lib/conflicts-core";

describe("conflicto de intereses: coincidencia de nombres", () => {
  it("ignora tildes, mayúsculas, signos y palabras vacías", () => {
    expect(nameTokens("Inversiones Mora, S.A.")).toEqual(["inversiones", "mora"]);
    expect(nameTokens("  JOSÉ   de la  Cruz ")).toEqual(["jose", "cruz"]);
  });
  it("coincide con el mismo nombre escrito distinto", () => {
    expect(namesMatch("Inversiones Mora S.A.", "inversiones mora sociedad anonima")).toBe(true);
    expect(namesMatch("María Fernanda Soto Rojas", "Maria Soto Rojas")).toBe(true);
    expect(namesMatch("Inversiones Mora", "Inversiones Mora y Asociados")).toBe(true);
  });
  it("no confunde personas distintas con un apellido en común", () => {
    expect(namesMatch("Juan Mora", "Ana Mora")).toBe(false);
    expect(namesMatch("Carlos Rojas Soto", "Luis Rojas Vargas")).toBe(false);
  });
  it("un nombre de una sola palabra solo coincide con el mismo", () => {
    expect(namesMatch("Mora", "Inversiones Mora")).toBe(false);
    expect(namesMatch("Mora", "mora")).toBe(true);
  });
  it("vacíos y nulos no coinciden", () => {
    expect(namesMatch("", "Ana Mora")).toBe(false);
    expect(namesMatch(null, undefined)).toBe(false);
    expect(namesMatch("S.A.", "de la")).toBe(false);
  });
  it("encuentra la cédula escrita dentro de un texto, con o sin guiones", () => {
    expect(textMentionsId("Pedro Soto (cédula 1-0234-0567)", "102340567")).toBe(true);
    expect(textMentionsId("Pedro Soto", "1-0234-0567")).toBe(false);
    expect(textMentionsId("ced 12", "12")).toBe(false);
  });
  it("el aviso de expedientes restringidos concuerda en número", () => {
    expect(restrictedConflictText(1)).toContain("Hay 1 expediente restringido");
    expect(restrictedConflictText(3)).toContain("Hay 3 expedientes restringidos");
  });
});
