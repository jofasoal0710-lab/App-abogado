import { describe, expect, it } from "vitest";
import { agruparPrueba, estadoCivilPorSexo, porSexo, toPlainText } from "../src/lib/forms/engine";
import { CAUSALES_DIVORCIO, TEMPLATES as FORM_TEMPLATES, esPersonaJuridica, getTemplate, hechosGuiadosDivorcio } from "../src/lib/forms/templates";

const base = { cliente: "Ana Patricia Carrillo Miranda", cedula: "6-0186-0192", estadoCivil: "separado/a", profesion: "costurera", domicilio: "Cañas", juzgado: "Juzgado de Familia de Cañas", contraparte: "Luis Ramón Sibaja Campos", matrimonio: "en Cañas, el 17 de enero de 1979", causal: CAUSALES_DIVORCIO[7].value, abogado: "Keila", pretensiones: "Divorcio." };

describe("sexo de las partes", () => {
  it("escribe en femenino, en masculino o deja la forma con (a)", () => {
    expect(porSexo({ sexo: "f" }, "vecino", "vecina")).toBe("vecina");
    expect(porSexo({ sexo: "m" }, "portador", "portadora")).toBe("portador");
    expect(porSexo({}, "vecino", "vecina")).toBe("vecino(a)");
    expect(porSexo({}, "portador", "portadora")).toBe("portador(a)");
  });
  it("cambia el estado civil «x/a» según el sexo y respeta «Unión de hecho»", () => {
    expect(estadoCivilPorSexo("separado/a", { sexo: "f" })).toBe("separada");
    expect(estadoCivilPorSexo("casado/a", { sexo: "m" })).toBe("casado");
    expect(estadoCivilPorSexo("viudo/a", {})).toBe("viudo/a");
    expect(estadoCivilPorSexo("unión de hecho", { sexo: "f" })).toBe("unión de hecho");
  });
  it("la demanda de divorcio sale en femenino o masculino", () => {
    const tpl = getTemplate("demanda-divorcio")!;
    const f = toPlainText(tpl.render({ ...base, sexo: "f" }));
    expect(f).toMatch(/separada, costurera, vecina de Cañas, portadora de la cédula/);
    const m = toPlainText(tpl.render({ ...base, sexo: "m" }));
    expect(m).toMatch(/separado, costurera, vecino de Cañas, portador de la cédula/);
    expect(toPlainText(tpl.render(base))).toMatch(/separado\/a, costurera, vecino\(a\) de Cañas, portador\(a\)/);
  });
  it("todos los formularios que mencionan al cliente ofrecen el campo sexo", () => {
    for (const t of FORM_TEMPLATES.filter((x) => x.fields.some((f) => f.name === "cedula" && f.auto === "cliente.cedula"))) {
      expect(t.fields.some((f) => f.name === "sexo"), t.key).toBe(true);
    }
  });
});

describe("prueba con subtítulos", () => {
  it("agrupa por título en su propia línea o por prefijo", () => {
    const g = agruparPrueba("Documental:\nCertificaciones de Registro Civil\nTestimonial\nHilda Ramírez\nRuth Carrillo\nPericial: avalúo de la finca");
    expect(g.map((x) => x.titulo)).toEqual(["Prueba documental", "Prueba testimonial", "Prueba pericial"]);
    expect(g[1].items).toEqual(["Hilda Ramírez", "Ruth Carrillo"]);
    expect(g[2].items).toEqual(["avalúo de la finca"]);
  });
  it("las líneas sin tipo no llevan título y la lista vacía no da grupos", () => {
    expect(agruparPrueba("Una foto\nOtra foto")).toEqual([{ titulo: null, items: ["Una foto", "Otra foto"] }]);
    expect(agruparPrueba("  \n")).toEqual([]);
  });
  it("el escrito muestra «Prueba documental» y «Prueba testimonial» como subtítulos con sus elementos", () => {
    const tpl = getTemplate("demanda-divorcio")!;
    const blocks = tpl.render({ ...base, pruebaDocumental: "Certificaciones de Registro Civil", pruebaTestimonial: "Hilda Ramírez\nRuth Carrillo" });
    const sub = blocks.filter((b) => b.t === "subtitulo").map((b) => (b as { text: string }).text);
    expect(sub).toEqual(["Prueba documental", "Prueba testimonial"]);
    const txt = toPlainText(blocks);
    expect(txt).toMatch(/Prueba testimonial\n\nPRIMERO: Hilda Ramírez\nSEGUNDO: Ruth Carrillo/);
  });
  it("una prueba escrita en el campo antiguo («pruebas») sigue saliendo", () => {
    const txt = toPlainText(getTemplate("demanda-divorcio")!.render({ ...base, pruebas: "Testimonial: Hilda Ramírez" }));
    expect(txt).toMatch(/Prueba testimonial\n\nPRIMERO: Hilda Ramírez/);
  });
});

describe("divorcio guiado", () => {
  it("las ocho causales del artículo 48 salen en una lista y la elegida entra en el escrito", () => {
    expect(CAUSALES_DIVORCIO).toHaveLength(8);
    expect(toPlainText(getTemplate("demanda-divorcio")!.render({ ...base, causal: CAUSALES_DIVORCIO[6].value }))).toMatch(/por la causal de separación de hecho por un plazo no menor de tres años \(inciso 7\), prevista en el artículo 48/);
  });
  it("redacta solos los hechos del matrimonio, los hijos, la separación y los bienes", () => {
    const h = hechosGuiadosDivorcio({ ...base, hijos: "Marcela\nVerónica\nKeila", separacion: "desde el 15 de marzo de 2009", hayBienes: "si" });
    expect(h[0]).toBe("Las partes contrajeron matrimonio en Cañas, el 17 de enero de 1979.");
    expect(h[1]).toMatch(/procrearon 3 hijos e hijas/);
    expect(h[2]).toBe("Las partes se separaron de hecho desde el 15 de marzo de 2009.");
    expect(h[3]).toMatch(/adquirieron bienes/);
    expect(hechosGuiadosDivorcio({ ...base }).join(" ")).toMatch(/no procrearon hijos/);
    expect(hechosGuiadosDivorcio({ ...base, hayBienes: "no" }).at(-1)).toMatch(/no adquirieron bienes/);
  });
  it("los hechos propios van después de los guiados y la parte demandada ya no es obligatoria", () => {
    const tpl = getTemplate("demanda-divorcio")!;
    expect(toPlainText(tpl.render({ ...base, hechos: "Hubo violencia." }))).toMatch(/TERCERO: Hubo violencia\./);
    expect(tpl.fields.find((f) => f.name === "contraparte")?.required).toBeFalsy();
  });
});

describe("contestación cuando el cliente es una sociedad", () => {
  const sociedad = { cliente: "AGROPECUARIA LA CEIBA DEL NORTE SOCIEDAD ANÓNIMA", cedula: "3-101-845612", contraparte: "DIEGO ALONSO VARGAS CHAVES", juzgado: "Juzgado de Trabajo de Alajuela", expediente: "26-000456-0166-LA", notificaciones: "a@b.cr", abogado: "Lucía Fernández", carne: "1", lugar: "Alajuela", fecha: "2026-12-31" };
  it("no dice «mayor» ni «cédula de identidad» de la empresa: cita la cédula jurídica y deja en blanco al apoderado", () => {
    const txt = toPlainText(getTemplate("contestacion-demanda")!.render(sociedad));
    expect(txt).toMatch(/apoderado\(a\) ________ de AGROPECUARIA LA CEIBA DEL NORTE SOCIEDAD ANÓNIMA, cédula jurídica número 3-101-845612/);
    expect(txt).not.toMatch(/AGROPECUARIA LA CEIBA DEL NORTE SOCIEDAD ANÓNIMA, mayor/);
    expect(txt).toMatch(/parte demandada en el proceso que en su contra sigue DIEGO ALONSO VARGAS CHAVES/);
    expect(txt).not.toMatch(/en mi condición de parte demandada/);
  });
  it("una persona física sigue igual", () => {
    const txt = toPlainText(getTemplate("contestacion-demanda")!.render({ ...sociedad, cliente: "Ana Patricia Carrillo Miranda", cedula: "6-0186-0192", sexo: "f", estadoCivil: "soltero/a", profesion: "costurera", domicilio: "Cañas" }));
    expect(txt).toMatch(/Ana Patricia Carrillo Miranda, mayor, soltera, costurera, vecina de Cañas, portadora de la cédula de identidad número 6-0186-0192, en mi condición de parte demandada/);
  });
  it("reconoce sociedades por el nombre cuando la cédula no está", () => {
    expect(esPersonaJuridica({ cliente: "Inversiones Río Frío S.A." })).toBe(true);
    expect(esPersonaJuridica({ cliente: "Comercial Los Pinos Limitada" })).toBe(true);
    expect(esPersonaJuridica({ cliente: "Ana Sánchez Salas" })).toBe(false);
    expect(esPersonaJuridica({ cliente: "Ana", cedula: "3-101-123456" })).toBe(true);
    expect(esPersonaJuridica({ cliente: "Ana", cedula: "2-0654-0321" })).toBe(false);
  });
});
