import { describe, expect, it } from "vitest";
import { leavesRoom } from "../src/lib/call-guard";
import { REC_H, REC_W, fitRect, presentationCaption, recordingLayout } from "../src/lib/video-record-layout";
import { presentedLines } from "../src/lib/video-present-core";

const here = { origin: "https://app.test", pathname: "/video/7", search: "" };
const link = (href: string, extra: { target?: string; download?: boolean } = {}) => ({ href, target: extra.target, hasAttribute: (n: string) => n === "download" && !!extra.download });

describe("leavesRoom: ¿este enlace saca de la sala?", () => {
  it("un enlace a otra pantalla de la app sí", () => {
    expect(leavesRoom(link("https://app.test/clientes"), here)).toBe("/clientes");
    expect(leavesRoom(link("/expedientes/3/video?x=1#a"), here)).toBe("/expedientes/3/video?x=1#a");
  });
  it("un ancla de la misma página no", () => {
    expect(leavesRoom(link("https://app.test/video/7#notas"), here)).toBeNull();
  });
  it("otra pestaña, una descarga o un sitio externo no (el navegador ya avisa o no se sale)", () => {
    expect(leavesRoom(link("/clientes", { target: "_blank" }), here)).toBeNull();
    expect(leavesRoom(link("/api/doc/1", { download: true }), here)).toBeNull();
    expect(leavesRoom(link("https://otro.sitio/x"), here)).toBeNull();
  });
});

describe("distribución de la grabación", () => {
  it("sin presentación: cliente y abogada lado a lado, ocupan todo el cuadro", () => {
    const l = recordingLayout(false);
    expect(l.present).toBeNull();
    expect(l.client.w + l.lawyer.w).toBe(REC_W);
    expect(l.client.h).toBe(REC_H);
  });
  it("con presentación: lo presentado es lo más grande y las dos cámaras caben en la columna", () => {
    const l = recordingLayout(true);
    expect(l.present!.w).toBeGreaterThan(l.client.w * 2);
    expect(l.present!.x + l.present!.w).toBe(l.client.x);
    expect(l.client.y + l.client.h).toBe(l.lawyer.y);
    expect(l.lawyer.y + l.lawyer.h).toBe(REC_H);
    expect(l.client.x + l.client.w).toBe(REC_W);
  });
  it("fitRect no recorta ni se sale de la caja", () => {
    const box = { x: 10, y: 20, w: 400, h: 300 };
    for (const [w, h] of [[1920, 1080], [600, 1800], [300, 300]]) {
      const r = fitRect(w, h, box);
      expect(r.x).toBeGreaterThanOrEqual(box.x - 0.001);
      expect(r.y).toBeGreaterThanOrEqual(box.y - 0.001);
      expect(r.x + r.w).toBeLessThanOrEqual(box.x + box.w + 0.001);
      expect(r.y + r.h).toBeLessThanOrEqual(box.y + box.h + 0.001);
      expect(r.w / r.h).toBeCloseTo(w / h, 3);
    }
    expect(fitRect(0, 0, box)).toEqual(box);
  });
  it("el rótulo dice qué se presenta", () => {
    expect(presentationCaption({ kind: "documento", name: "Poder.pdf", page: 3, isPdf: true })).toBe("Poder.pdf · pág. 3");
    expect(presentationCaption({ kind: "documento", name: "Foto.png", page: 1, isPdf: false })).toBe("Foto.png");
    expect(presentationCaption({ kind: "expediente" })).toBe("Presentando el expediente");
    expect(presentationCaption({ kind: "documento", name: "x".repeat(100), isPdf: false }).length).toBeLessThanOrEqual(61);
  });
});

describe("nota de cierre: lo que se presentó", () => {
  const t = (d: Date) => `${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  it("lista documentos, pantalla y vista, en orden, e ignora lo demás", () => {
    const out = presentedLines(
      [
        { at: new Date("2026-12-22T15:05:00Z"), kind: "video_presentacion_iniciada", detail: "Cita #7 · expediente EXP-1 · «Poder.pdf» (#4)" },
        { at: new Date("2026-12-22T15:10:00Z"), kind: "video_pantalla_iniciada", detail: "Cita #7 · expediente EXP-1" },
        { at: new Date("2026-12-22T15:12:00Z"), kind: "video_vista_iniciada", detail: "Cita #7 · expediente EXP-1 · partes: Datos del caso, Plazos" },
        { at: new Date("2026-12-22T15:13:00Z"), kind: "video_presentacion_detenida", detail: "Cita #7" },
      ],
      t,
    );
    expect(out).toEqual(["15:05 · documento «Poder.pdf»", "15:10 · el expediente (pantalla)", "15:12 · vista del expediente (Datos del caso, Plazos)"]);
  });
  it("sin nada presentado no hay líneas", () => {
    expect(presentedLines([], t)).toEqual([]);
  });
});
