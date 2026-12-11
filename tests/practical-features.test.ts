import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { checklistFor, parseRequestItems, requestMessage, MAX_REQUEST_ITEMS } from "../src/lib/document-requests";
import { buildPreview, guessMapping, parseArea, parseDate, parseMarital, previewSummary } from "../src/lib/import-clients";
import { buildTimeline, dayToDate, groupByMonth } from "../src/lib/matter-timeline";
import { columnIndex, excelSerialToISO, readCsv, readSpreadsheet } from "../src/lib/spreadsheet";
import { buildHearingReminder } from "../src/lib/client-message";

describe("pedidos de documentos", () => {
  it("propone una lista según la materia (y una genérica si no hay)", () => {
    expect(checklistFor("laboral")).toContain("Carta de despido o de renuncia");
    expect(checklistFor("desconocida")).toEqual(checklistFor("otros"));
  });
  it("une lo marcado y lo escrito, sin viñetas ni repetidos", () => {
    const r = parseRequestItems(["Copia de la cédula"], "- copia de la CÉDULA\n\n2) Recibo de luz\n• Recibo de luz ");
    expect(r).toEqual({ ok: true, items: ["Copia de la cédula", "Recibo de luz"] });
  });
  it("rechaza pedidos vacíos o demasiado largos", () => {
    expect(parseRequestItems([], "  ").ok).toBe(false);
    expect(parseRequestItems([], Array.from({ length: MAX_REQUEST_ITEMS + 1 }, (_, i) => `Doc ${i}`).join("\n")).ok).toBe(false);
    expect(parseRequestItems(["x".repeat(200)], "").ok).toBe(false);
  });
  it("arma el mensaje para el cliente con su primer nombre", () => {
    const t = requestMessage({ clientName: "Ana Ruiz Mora", matterTitle: "Despido", items: ["A", "B"], firmName: "Despacho Ejemplo" });
    expect(t).toMatch(/^Hola, Ana\./);
    expect(t).toContain("• A\n• B");
  });
});

describe("lector de hojas de cálculo", () => {
  it("CSV con punto y coma, comillas y saltos de línea dentro de comillas", () => {
    expect(readCsv('Nombre;Nota\n"Ruiz; Ana";"dice ""hola""\ny adiós"\n')).toEqual([["Nombre", "Nota"], ["Ruiz; Ana", 'dice "hola"\ny adiós']]);
    expect(readCsv("a,b\n1,2")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("columnas y fechas de Excel", () => {
    expect(columnIndex("A1")).toBe(0);
    expect(columnIndex("AB7")).toBe(27);
    expect(excelSerialToISO(32947)).toBe("1990-03-15");
    expect(excelSerialToISO(-1)).toBeNull();
  });
  it("lee la primera hoja de un .xlsx con cadenas compartidas, celdas vacías y fechas", async () => {
    const zip = new JSZip();
    zip.file("xl/workbook.xml", '<workbook xmlns:r="r"><sheets><sheet name="Hoja1" sheetId="1" r:id="rId1"/></sheets></workbook>');
    zip.file("xl/_rels/workbook.xml.rels", '<Relationships><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/></Relationships>');
    zip.file("xl/sharedStrings.xml", "<sst><si><t>Nombre</t></si><si><t>Cédula</t></si><si><r><t>Ana </t></r><r><t>Ruiz &amp; Co</t></r></si><si><t>Nacimiento</t></si></sst>");
    zip.file("xl/styles.xml", '<styleSheet><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>');
    zip.file("xl/worksheets/sheet1.xml", '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="s"><v>3</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>112340567</v></c><c r="D2" s="1"><v>32947</v></c></row></sheetData></worksheet>');
    const data = await zip.generateAsync({ type: "uint8array" });
    const s = await readSpreadsheet(data, "clientes.xlsx");
    expect(s.headers).toEqual(["Nombre", "Cédula", "Columna 3", "Nacimiento"]);
    expect(s.rows).toEqual([["Ana Ruiz & Co", "112340567", "", "1990-03-15"]]);
  });
  it("explica qué hacer con un .xls antiguo y con archivos sin datos", async () => {
    await expect(readSpreadsheet(new Uint8Array([1]), "viejo.xls")).rejects.toThrow(/xlsx/);
    await expect(readSpreadsheet(new TextEncoder().encode("solo,titulos\n"), "x.csv")).rejects.toThrow(/datos/);
  });
});

describe("importar clientes", () => {
  const headers = ["Nombre completo", "Cédula", "Correo", "Teléfono", "Fecha de nacimiento", "Estado civil", "Asunto", "Materia", "Juzgado"];
  it("adivina las columnas por sus títulos", () => {
    const m = guessMapping(headers);
    expect(m).toMatchObject({ name: 0, taxId: 1, email: 2, phone: 3, birthDate: 4, maritalStatus: 5, matterTitle: 6, matterArea: 7, court: 8 });
  });
  it("interpreta fechas, materias y estados civiles escritos de varias formas", () => {
    expect(parseDate("15/03/1990")).toBe("1990-03-15");
    expect(parseDate("1990-03-15")).toBe("1990-03-15");
    expect(parseDate("31/02/1990")).toBeNull();
    expect(parseDate("32947")).toBe("1990-03-15");
    expect(parseArea("Despido injustificado")).toBe("laboral");
    expect(parseArea("Pensión alimentaria")).toBe("familia");
    expect(parseArea("cualquier cosa")).toBe("otros");
    expect(parseMarital("Casada")).toBe("casado");
    expect(parseMarital("unión libre")).toBe("union_hecho");
    expect(parseMarital("???")).toBeNull();
  });
  it("marca cédulas inválidas, repetidas y las que ya existen", () => {
    const m = guessMapping(headers);
    const rows = [
      ["Ana Ruiz", "1-1234-0567", "ana@ejemplo.cr", "8888-0000", "15/03/1990", "Soltera", "Despido", "laboral", ""],
      ["Ana Ruiz", "112340567", "", "", "", "", "", "", ""],
      ["Empresa Ficticia S.A.", "3-101-123456", "correo-malo", "", "", "", "Cobro", "civil", "Juzgado X"],
      ["Sin cédula", "", "", "", "", "", "", "", ""],
      ["Número raro", "12345", "", "", "", "", "", "", ""],
      ["Cliente Viejo", "205550666", "", "", "", "", "Nuevo caso", "familia", ""],
    ];
    const p = buildPreview(rows, m, new Set(["205550666"]));
    expect(p.map((r) => r.status)).toEqual(["nuevo", "repetido", "nuevo", "error", "error", "existe"]);
    expect(p[0].client).toMatchObject({ taxId: "112340567", idType: "cedula_fisica", birthDate: "1990-03-15", maritalStatus: "soltero", type: "persona" });
    expect(p[2].client).toMatchObject({ type: "empresa", idType: "cedula_juridica", email: null, birthDate: null });
    expect(p[2].messages.join(" ")).toMatch(/correo/);
    expect(p[2].matter).toMatchObject({ title: "Cobro", area: "civil", court: "Juzgado X" });
    expect(p[5].messages.join(" ")).toMatch(/añadirá el expediente/);
    expect(previewSummary(p)).toEqual({ newClients: 2, matters: 3, existing: 1, repeated: 1, errors: 2 });
  });
  it("acepta pasaportes con letras", () => {
    const p = buildPreview([["John Doe", "AB123456"]], { name: 0, taxId: 1 }, new Set());
    expect(p[0]).toMatchObject({ status: "nuevo", client: { idType: "pasaporte", taxId: "AB123456" } });
  });
});

describe("línea de tiempo", () => {
  const items = [
    { kind: "nota" as const, at: new Date(2026, 10, 3, 9), title: "Nota" },
    { kind: "horas" as const, at: dayToDate("2026-12-01"), title: "1 h" },
    { kind: "plazo" as const, at: new Date(2026, 11, 20, 16), title: "Plazo" },
  ];
  it("ordena de lo más reciente a lo más antiguo, filtra y marca lo próximo", () => {
    const t = buildTimeline(items, { now: new Date(2026, 11, 10).getTime() });
    expect(t.items.map((i) => i.title)).toEqual(["Plazo", "1 h", "Nota"]);
    expect(t.items.map((i) => i.upcoming)).toEqual([true, false, false]);
    expect(t.counts).toMatchObject({ nota: 1, horas: 1, plazo: 1, escrito: 0 });
    expect(buildTimeline(items, { kind: "horas" }).items).toHaveLength(1);
    expect(buildTimeline(items, { kind: "inventado" }).items).toHaveLength(3);
  });
  it("agrupa por mes", () => {
    const g = groupByMonth(buildTimeline(items, { now: 0 }).items, "es-CR");
    expect(g.map((x) => x.items.length)).toEqual([2, 1]);
    expect(g[0].label).toMatch(/^Diciembre de \d{4}$/);
  });
});

describe("recordatorio de audiencia", () => {
  it("presencial: lugar, hora de llegada y qué llevar", () => {
    const t = buildHearingReminder({ clientName: "Ana Ruiz", hearing: "Audiencia preliminar", when: "lunes 14 de diciembre, 9:00", place: "Juzgado de Trabajo de Ejemplo", bring: ["Recibos de salario"], firmName: "Despacho Ejemplo", senderName: "Lic. Prueba" });
    expect(t).toContain("Hola, Ana:");
    expect(t).toContain("Lugar: Juzgado de Trabajo de Ejemplo.");
    expect(t).toContain("• Su cédula de identidad vigente\n• Recibos de salario");
  });
  it("virtual: enlace en lugar del lugar", () => {
    const t = buildHearingReminder({ clientName: "Ana", hearing: "Audiencia", when: "mañana", place: "Sala 2", meetingUrl: "https://ejemplo.test/sala", firmName: "D", senderName: "L" });
    expect(t).toContain("https://ejemplo.test/sala");
    expect(t).not.toContain("Lugar:");
  });
});
