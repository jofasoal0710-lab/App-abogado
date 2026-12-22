import { describe, expect, it } from "vitest";
import { dueEventPushes, isBase64Url, isQuietHour, isValidEndpoint, parseQuietHours, pushPayload, type PushEvent } from "../src/lib/push-core";

const at = (h: number, m = 0, d = 22) => new Date(2026, 11, d, h, m);
const ev = (o: Partial<PushEvent> & { id: number }): PushEvent => ({ kind: "plazo", title: "Contestar demanda", startsAt: at(16), completed: false, ...o });

describe("avisos al teléfono: qué avisar", () => {
  it("avisa del plazo que vence hoy y del vencido, no del de mañana", () => {
    const r = dueEventPushes([ev({ id: 1 }), ev({ id: 2, startsAt: at(9, 0, 20) }), ev({ id: 3, startsAt: at(9, 0, 23) })], at(8));
    expect(r.map((x) => [x.refId, x.title])).toEqual([[1, "Hoy vence un plazo"], [2, "Plazo vencido"]]);
  });
  it("no avisa de lo que ya está hecho", () => {
    expect(dueEventPushes([ev({ id: 1, completed: true })], at(8))).toEqual([]);
  });
  it("avisa de una audiencia solo dentro de la próxima hora", () => {
    const r = dueEventPushes([ev({ id: 1, kind: "audiencia", startsAt: at(10, 30) }), ev({ id: 2, kind: "audiencia", startsAt: at(14) }), ev({ id: 3, kind: "reunion", startsAt: at(9, 59) })], at(10));
    expect(r.map((x) => [x.refId, x.title])).toEqual([[1, "Audiencia en 30 min"]]);
  });
  it("no avisa de lo que ya empezó", () => {
    expect(dueEventPushes([ev({ id: 1, kind: "audiencia", startsAt: at(9, 59) })], at(10))).toEqual([]);
  });
  it("no avisa de madrugada ni de noche", () => {
    expect(isQuietHour(6)).toBe(true);
    expect(isQuietHour(7)).toBe(false);
    expect(isQuietHour(21)).toBe(true);
    expect(dueEventPushes([ev({ id: 1 })], at(6, 30))).toEqual([]);
    expect(dueEventPushes([ev({ id: 1 })], at(21, 5))).toEqual([]);
  });
  it("el horario de silencio se puede cambiar o apagar", () => {
    expect(parseQuietHours(undefined)).toEqual({ before: 7, after: 21 });
    expect(parseQuietHours("8-20")).toEqual({ before: 8, after: 20 });
    expect(parseQuietHours("off")).toBeNull();
    expect(parseQuietHours("basura")).toEqual({ before: 7, after: 21 });
    expect(parseQuietHours("20-8")).toEqual({ before: 7, after: 21 });
    expect(dueEventPushes([ev({ id: 1 })], at(23), parseQuietHours("off")).length).toBe(1);
    expect(isQuietHour(5, null)).toBe(false);
  });
  it("el aviso solo abre rutas internas y recorta los textos", () => {
    expect(pushPayload({ kind: "plazo", refId: 1, title: "x", body: "y", url: "//evil.com" }).url).toBe("/");
    expect(pushPayload({ kind: "plazo", refId: 1, title: "x", body: "y", url: "https://evil.com" }).url).toBe("/");
    expect(pushPayload({ kind: "plazo", refId: 1, title: "x", body: "y".repeat(500), url: "/semana" }).body.length).toBe(140);
  });
  it("solo acepta direcciones de empuje https públicas", () => {
    expect(isValidEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    for (const bad of ["http://fcm.googleapis.com/x", "https://localhost/x", "https://127.0.0.1/x", "https://192.168.1.4/x", "https://user:pw@a.com/x", "javascript:alert(1)", "", 5]) expect(isValidEndpoint(bad), String(bad)).toBe(false);
  });
  it("valida las claves en base64url", () => {
    expect(isBase64Url("BNc0_-aZ")).toBe(true);
    expect(isBase64Url("a b")).toBe(false);
    expect(isBase64Url("")).toBe(false);
  });
});
