import { describe, expect, it } from "vitest";
import { groupTray, isSingleArticle, trayBasisText, trayCitations, traySummary, trayTextWithArticles, type TrayItem } from "../src/lib/citation-tray";

let id = 0;
const item = (p: Partial<TrayItem> & Pick<TrayItem, "normName">): TrayItem => ({ id: ++id, normKey: null, normNumber: null, article: null, note: null, ...p });
const familia = (article: string, note: string | null = null) => item({ normKey: "codigo-familia", normName: "Código de Familia", normNumber: "5476", article, note });
const pensiones = (article: string) => item({ normKey: "ley-7654", normName: "Ley de Pensiones Alimentarias", normNumber: "7654", article });

describe("bandeja de citas", () => {
  it("agrupa por norma en el orden en que se agregó", () => {
    const g = groupTray([familia("51"), pensiones("21"), familia("35")]);
    expect(g.map((x) => x.normName)).toEqual(["Código de Familia", "Ley de Pensiones Alimentarias"]);
    expect(g[0].items.map((i) => i.article)).toEqual(["51", "35"]);
  });

  it("junta los artículos de una ley en una sola cita, ordenados y con rangos", () => {
    const c = trayCitations([familia("51"), familia("35"), familia("48"), familia("49"), familia("50")]);
    expect(c).toHaveLength(1);
    expect(c[0].articles).toBe("35 y 48 a 51");
    expect(trayBasisText([familia("51"), familia("35")])).toBe("Artículos 35 y 51 del Código de Familia (Ley N.° 5476).");
  });

  it("los artículos con nota van en una cita aparte, con su nota", () => {
    const text = trayBasisText([familia("35"), familia("48", "deber alimentario"), pensiones("21")]);
    expect(text.split("\n")).toEqual([
      "Artículo 35 del Código de Familia (Ley N.° 5476).",
      "Artículo 48 del Código de Familia (Ley N.° 5476): deber alimentario.",
      "Artículo 21 de la Ley de Pensiones Alimentarias (Ley N.° 7654).",
    ]);
  });

  it("normas escritas a mano: texto libre tal cual y sin duplicar", () => {
    const decreto = (article: string | null) => item({ normName: "Reglamento de ejemplo", normNumber: null, article });
    const c = trayCitations([decreto("31 al 35"), decreto("31 al 35"), decreto("2")]);
    expect(c.map((x) => x.articles)).toEqual(["2", "31 al 35"]);
    expect(trayCitations([decreto(null)])).toEqual([{ normKey: null, normName: "Reglamento de ejemplo", normNumber: null, articles: null, note: null }]);
    // La norma entera sobra si ya hay artículos suyos.
    expect(trayCitations([decreto(null), decreto("2")]).map((x) => x.articles)).toEqual(["2"]);
  });

  it("reconoce artículos sueltos", () => {
    for (const a of ["29", "97 bis", "66-C", "Único", "IV"]) expect(isSingleArticle(a)).toBe(true);
    for (const a of ["31 al 35", "1, 2", "1 y 2", ""]) expect(isSingleArticle(a)).toBe(false);
  });

  it("con el texto de cada artículo, uno por línea", () => {
    const a = familia("35"), b = pensiones("21");
    const text = trayTextWithArticles([a, b], new Map([[a.id, "Texto del\n\nartículo."]]));
    expect(text).toBe("Artículo 35 del Código de Familia (Ley N.° 5476). Dice así: «Texto del artículo.»\nArtículo 21 de la Ley de Pensiones Alimentarias (Ley N.° 7654).");
  });

  it("resumen corto", () => {
    expect(traySummary([familia("35")])).toBe("1 artículo");
    expect(traySummary([familia("35"), familia("36"), pensiones("21")])).toBe("3 artículos de 2 normas");
  });
});

import { onlyNewCitations } from "../src/lib/citation-tray";
describe("no repetir lo ya citado en el expediente", () => {
  const ct = { normKey: "ley-2", normName: "Código de Trabajo", normNumber: "2", note: null };
  it("quita los artículos que ya estaban y deja los nuevos", () => {
    const r = onlyNewCitations([{ normKey: "ley-2", normName: "Código de Trabajo", articles: "28" }], [{ ...ct, articles: "28 y 29" }]);
    expect(r).toHaveLength(1);
    expect(r[0].articles).toBe("29");
  });
  it("no repite si todo estaba citado", () => {
    expect(onlyNewCitations([{ normKey: "ley-2", normName: "Código de Trabajo", articles: "28 y 29" }], [{ ...ct, articles: "28" }])).toEqual([]);
  });
  it("conserva otra norma, las citas con nota y las manuales nuevas", () => {
    const ex = [{ normKey: "ley-2", normName: "Código de Trabajo", articles: "28" }];
    expect(onlyNewCitations(ex, [{ normKey: "ley-30", normName: "Código Civil", normNumber: "30", articles: "28", note: null }])).toHaveLength(1);
    expect(onlyNewCitations(ex, [{ ...ct, articles: "28", note: "por el preaviso" }])).toHaveLength(1);
    expect(onlyNewCitations(ex, [{ normKey: null, normName: "Decreto 123", normNumber: null, articles: null, note: null }])).toHaveLength(1);
  });
  it("una cita manual idéntica no se repite", () => {
    const ex = [{ normKey: null, normName: "Decreto 123", articles: "5" }];
    expect(onlyNewCitations(ex, [{ normKey: null, normName: "decreto 123", normNumber: null, articles: "5", note: null }])).toEqual([]);
  });
});
