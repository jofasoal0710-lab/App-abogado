import { describe, expect, it } from "vitest";
import { isDeadlineBase, isSaneISODate, saneISOOr } from "../src/lib/date-limits";
import { addBusinessDaysCR, businessDaysUntil } from "../src/lib/cr-holidays";
import { procedureDeadline } from "../src/lib/calculators";
import { proposeDeadlines } from "../src/lib/notification-deadlines";
import { extractDate } from "../src/lib/assistant-reason";
import { isValidPhone } from "../src/lib/client-parse";

describe("límites de fechas", () => {
  it.each(["1900-01-01", "2026-12-14", "2100-12-31"])("%s es razonable", (d) => expect(isSaneISODate(d)).toBe(true));
  it.each(["0001-01-01", "1899-12-31", "2101-01-01", "9999-12-31", "2026-02-30", "26-12-14", "", "abc"])("%j no lo es", (d) => expect(isSaneISODate(d)).toBe(false));
  it("saneISOOr cae al valor por defecto", () => {
    expect(saneISOOr("9999-12-31", "2026-12-14")).toBe("2026-12-14");
    expect(saneISOOr(undefined, "2026-12-14")).toBe("2026-12-14");
    expect(saneISOOr("2026-01-05", "x")).toBe("2026-01-05");
  });
  it("base de plazos: 1990-2090", () => {
    expect(isDeadlineBase("1990-01-01")).toBe(true);
    expect(isDeadlineBase("2090-12-31")).toBe(true);
    expect(isDeadlineBase("1989-12-31")).toBe(false);
    expect(isDeadlineBase("2091-01-01")).toBe(false);
  });
});

describe("cómputo de plazos con fechas extremas (antes: 9999-12-31 colgaba el servidor)", () => {
  it("addBusinessDaysCR rechaza fechas fuera de rango sin colgarse", () => {
    for (const d of ["9999-12-31", "0001-01-01", "2100-12-31x"]) expect(() => addBusinessDaysCR(d, 5)).toThrow(RangeError);
  });
  it("addBusinessDaysCR rechaza cantidades absurdas y no se pasa del rango", () => {
    expect(() => addBusinessDaysCR("2026-12-14", 99999)).toThrow(RangeError);
    expect(() => addBusinessDaysCR("2100-12-30", 30)).toThrow(RangeError);
    expect(addBusinessDaysCR("2026-12-14", 5)).toBe("2026-12-21");
  });
  it("businessDaysUntil nunca lanza ni tarda con una fecha lejana", () => {
    const t0 = Date.now();
    expect(businessDaysUntil("2026-12-14", "9999-12-31")).toBeGreaterThan(0);
    expect(businessDaysUntil("abc", "2026-12-14")).toBe(0);
    expect(Date.now() - t0).toBeLessThan(2000);
  });
  it("procedureDeadline, proposeDeadlines y el asistente descartan fechas fuera de rango", () => {
    expect(() => procedureDeadline({ notified: "9999-12-31", amount: 5, unit: "dias" })).toThrow(RangeError);
    expect(() => procedureDeadline({ notified: "2026-12-14", amount: 5000, unit: "dias" })).toThrow(RangeError);
    expect(proposeDeadlines("cpc.segunda", "9999-12-31")).toEqual([]);
    expect(proposeDeadlines("cpc.segunda", "0001-01-01")).toEqual([]);
    expect(extractDate("notificado el 2/3/9999", "2026-12-14")).toBeNull();
    expect(extractDate("notificado el 2/3/2026", "2026-12-14")).toBe("2026-03-02");
  });
});

describe("teléfono", () => {
  it.each(["+506 8888-7777", "2222 3333", "(506) 2222-3333", "8888 7777 ext. 12"])("acepta %s", (v) => expect(isValidPhone(v)).toBe(true));
  it.each(["abc-defg", "12345", "8888-abcd", "<b>8888 7777</b>"])("rechaza %s", (v) => expect(isValidPhone(v)).toBe(false));
});
