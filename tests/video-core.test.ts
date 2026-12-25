import { describe, expect, it, vi } from "vitest";
import {
  CHUNK_MAX_BYTES,
  CONSENT_VERSION,
  GUEST_STALE_MS,
  canStartRecording,
  checkChunk,
  cleanGuestName,
  consentText,
  containerMime,
  formatDuration,
  guestMayEnter,
  guestSlotFree,
  roomDeletable,
  roomNeverHappened,
  isSignalKind,
  linkHours,
  looksLikeRoomToken,
  maxRecordingBytes,
  nextConsent,
  parseIceServers,
  pickRecorderMime,
  recordingDocName,
  roomLinkStatus,
  validSignalPayload,
  type ConsentAction,
  type ConsentState,
} from "../src/lib/video-core";

vi.mock("server-only", () => ({}));
const { hashRoomToken, newRoomToken } = await import("../src/lib/video-token");

const now = new Date("2026-12-19T15:00:00Z");
const hour = 3600_000;

describe("enlace de la cita", () => {
  it("el token tiene el formato esperado y su hash no es el token", () => {
    const t = newRoomToken();
    expect(looksLikeRoomToken(t)).toBe(true);
    expect(hashRoomToken(t)).not.toBe(t);
    expect(hashRoomToken(t)).toBe(hashRoomToken(t));
    expect(newRoomToken()).not.toBe(t);
    expect(looksLikeRoomToken("corto")).toBe(false);
    expect(looksLikeRoomToken(t + "x")).toBe(false);
    expect(looksLikeRoomToken(t.slice(0, 42) + "!")).toBe(false);
  });

  it("horas de validez: 1 a 168, 24 por defecto", () => {
    expect(linkHours("")).toBe(24);
    expect(linkHours("1")).toBe(1);
    expect(linkHours("168")).toBe(168);
    expect(linkHours("0")).toBeNull();
    expect(linkHours("169")).toBeNull();
    expect(linkHours("2.5")).toBeNull();
    expect(linkHours("abc")).toBeNull();
    expect(linkHours("-3")).toBeNull();
  });

  it("estado del enlace", () => {
    const base = { status: "abierta" as const, linkExpiresAt: new Date(now.getTime() + hour), linkRevokedAt: null };
    expect(roomLinkStatus(base, now)).toBe("activo");
    expect(guestMayEnter(base, now)).toBe(true);
    expect(roomLinkStatus({ ...base, linkExpiresAt: new Date(now.getTime() - 1) }, now)).toBe("caducado");
    expect(roomLinkStatus({ ...base, linkExpiresAt: now }, now)).toBe("caducado");
    expect(roomLinkStatus({ ...base, linkRevokedAt: now }, now)).toBe("revocado");
    expect(roomLinkStatus({ ...base, status: "finalizada" }, now)).toBe("finalizada");
    expect(roomLinkStatus({ ...base, status: "cancelada" }, now)).toBe("cancelada");
    expect(guestMayEnter({ ...base, status: "finalizada" }, now)).toBe(false);
  });
});

describe("nombre del cliente y lugar en la sala", () => {
  it("limpia el nombre", () => {
    expect(cleanGuestName("  Ana   Mora ")).toBe("Ana Mora");
    expect(cleanGuestName("<b>Ana</b>")).toBe("bAna/b");
    expect(cleanGuestName("A")).toBeNull();
    expect(cleanGuestName("")).toBeNull();
    expect(cleanGuestName(undefined)).toBeNull();
    expect(cleanGuestName("x".repeat(200))!.length).toBe(60);
    expect(cleanGuestName("Ana\u0000\n\tMora")).toBe("Ana Mora");
  });

  it("el lugar queda libre si nadie entró o dejó de dar señales", () => {
    expect(guestSlotFree(null, now)).toBe(true);
    expect(guestSlotFree(new Date(now.getTime() - 1000), now)).toBe(false);
    expect(guestSlotFree(new Date(now.getTime() - GUEST_STALE_MS - 1), now)).toBe(true);
    expect(guestSlotFree(new Date(now.getTime() - GUEST_STALE_MS), now)).toBe(false);
  });
});

describe("consentimiento de la grabación", () => {
  const states: ConsentState[] = ["ninguno", "solicitado", "aceptado", "rechazado", "revocado"];
  const actions: ConsentAction[] = ["solicitar", "aceptar", "rechazar", "revocar", "detener"];

  it("solo el abogado solicita y solo el cliente acepta, rechaza o revoca", () => {
    for (const s of states) {
      expect(nextConsent(s, "aceptar", "host")).toBeNull();
      expect(nextConsent(s, "rechazar", "host")).toBeNull();
      expect(nextConsent(s, "revocar", "host")).toBeNull();
      expect(nextConsent(s, "solicitar", "guest")).toBeNull();
    }
  });

  it("flujo normal: solicitar → aceptar → detener", () => {
    expect(nextConsent("ninguno", "solicitar", "host")).toBe("solicitado");
    expect(nextConsent("solicitado", "aceptar", "guest")).toBe("aceptado");
    expect(canStartRecording("aceptado")).toBe(true);
    expect(nextConsent("aceptado", "detener", "host")).toBe("ninguno");
  });

  it("rechazar no permite grabar y se puede volver a pedir", () => {
    expect(nextConsent("solicitado", "rechazar", "guest")).toBe("rechazado");
    expect(canStartRecording("rechazado")).toBe(false);
    expect(nextConsent("rechazado", "solicitar", "host")).toBe("solicitado");
  });

  it("revocar solo funciona con el permiso dado y corta la grabación", () => {
    expect(nextConsent("aceptado", "revocar", "guest")).toBe("revocado");
    expect(canStartRecording("revocado")).toBe(false);
    expect(nextConsent("ninguno", "revocar", "guest")).toBeNull();
    expect(nextConsent("solicitado", "revocar", "guest")).toBeNull();
  });

  it("no se puede aceptar sin solicitud previa ni volver a solicitar con un permiso ya dado", () => {
    for (const s of states.filter((x) => x !== "solicitado")) expect(nextConsent(s, "aceptar", "guest")).toBeNull();
    expect(nextConsent("aceptado", "solicitar", "host")).toBeNull();
  });

  it("solo en «aceptado» se puede grabar (tabla completa)", () => {
    for (const s of states) expect(canStartRecording(s)).toBe(s === "aceptado");
    // ninguna combinación desconocida lanza error
    for (const s of states) for (const a of actions) for (const side of ["host", "guest"] as const) expect(() => nextConsent(s, a, side)).not.toThrow();
  });

  it("el texto explica para qué, quién lo verá, que es voluntario y que se puede detener", () => {
    const t = consentText("Despacho Ejemplo", "Lic. Ana");
    expect(t.version).toBe(CONSENT_VERSION);
    const all = t.paragraphs.join(" ");
    expect(all).toContain("Lic. Ana");
    expect(all).toContain("Despacho Ejemplo");
    expect(all).toMatch(/Para qué/);
    expect(all).toMatch(/Quién la verá/);
    expect(all).toMatch(/voluntario/);
    expect(all).toMatch(/detener/);
    expect(t.accept).not.toBe(t.reject);
  });
});

describe("señales", () => {
  it("tipos permitidos", () => {
    for (const k of ["hello", "offer", "answer", "ice", "hangup"]) expect(isSignalKind(k)).toBe(true);
    for (const k of ["", "chat", "OFFER", null, 3, undefined]) expect(isSignalKind(k)).toBe(false);
  });
  it("el contenido es un JSON objeto y no es enorme", () => {
    expect(validSignalPayload('{"type":"offer","sdp":"v=0"}')).toBe(true);
    expect(validSignalPayload("[]")).toBe(true);
    expect(validSignalPayload("null")).toBe(false);
    expect(validSignalPayload("12")).toBe(false);
    expect(validSignalPayload("no es json")).toBe(false);
    expect(validSignalPayload("")).toBe(false);
    expect(validSignalPayload(5)).toBe(false);
    expect(validSignalPayload(JSON.stringify({ a: "x".repeat(20000) }))).toBe(false);
  });
});

describe("servidores ICE", () => {
  it("por defecto, STUN público y un TURN de respaldo", () => {
    const d = parseIceServers(undefined);
    expect(d.length).toBeGreaterThanOrEqual(2);
    expect(d.some((x) => [x.urls].flat().some((u) => u.startsWith("stun:")))).toBe(true);
    expect(d.some((x) => [x.urls].flat().some((u) => u.startsWith("turn:") || u.startsWith("turns:")))).toBe(true);
    expect(d.every((x) => [x.urls].flat().every((u) => /^(stun|turn|turns):/.test(u)))).toBe(true);
    expect(parseIceServers("")).toEqual(parseIceServers(undefined));
    expect(parseIceServers("no es json")).toEqual(parseIceServers(undefined));
    expect(parseIceServers("{}")).toEqual(parseIceServers(undefined));
  });
  it("acepta TURN con credenciales y descarta direcciones raras", () => {
    const raw = JSON.stringify([
      { urls: ["turn:turn.ejemplo.cr:3478?transport=udp", "turns:turn.ejemplo.cr:443?transport=tcp"], username: "u", credential: "c" },
      { urls: "javascript:alert(1)" },
      { urls: "http://malo.example" },
      { urls: 5 },
    ]);
    const r = parseIceServers(raw);
    expect(r).toHaveLength(1);
    expect(r[0].username).toBe("u");
    expect(r[0].credential).toBe("c");
    expect(r[0].urls).toEqual(["turn:turn.ejemplo.cr:3478?transport=udp", "turns:turn.ejemplo.cr:443?transport=tcp"]);
  });
  it("si todo es inválido vuelve al valor por defecto", () => {
    expect(parseIceServers(JSON.stringify([{ urls: "ftp://x" }]))).toEqual(parseIceServers(undefined));
  });
});

describe("grabación", () => {
  it("elige el primer formato que el navegador soporte", () => {
    expect(pickRecorderMime(() => true)).toEqual({ mime: "video/webm;codecs=vp9,opus", ext: "webm" });
    expect(pickRecorderMime((m) => m.startsWith("video/mp4"))?.ext).toBe("mp4");
    expect(pickRecorderMime((m) => m === "video/webm")).toEqual({ mime: "video/webm", ext: "webm" });
    expect(pickRecorderMime(() => false)).toBeNull();
    expect(containerMime("webm")).toBe("video/webm");
    expect(containerMime("mp4")).toBe("video/mp4");
  });

  it("tope de tamaño configurable y acotado", () => {
    expect(maxRecordingBytes({})).toBe(100 * 1024 * 1024);
    expect(maxRecordingBytes({ VIDEO_MAX_RECORDING_MB: "50" })).toBe(50 * 1024 * 1024);
    expect(maxRecordingBytes({ VIDEO_MAX_RECORDING_MB: "1" })).toBe(100 * 1024 * 1024);
    expect(maxRecordingBytes({ VIDEO_MAX_RECORDING_MB: "9999" })).toBe(100 * 1024 * 1024);
    expect(maxRecordingBytes({ VIDEO_MAX_RECORDING_MB: "abc" })).toBe(100 * 1024 * 1024);
  });

  it("valida los trozos: orden, tamaño y tope", () => {
    const base = { seq: 0, nextSeq: 0, size: 1000, totalSoFar: 0, maxTotal: 10_000 };
    expect(checkChunk(base)).toEqual({ ok: true });
    expect(checkChunk({ ...base, seq: -1 })).toMatchObject({ ok: false, status: 400 });
    expect(checkChunk({ ...base, seq: 1.5 })).toMatchObject({ ok: false, status: 400 });
    expect(checkChunk({ ...base, size: 0 })).toMatchObject({ ok: false, status: 400 });
    expect(checkChunk({ ...base, size: CHUNK_MAX_BYTES + 1, maxTotal: 1e12 })).toMatchObject({ ok: false, status: 413 });
    expect(checkChunk({ ...base, seq: 3, nextSeq: 2 })).toMatchObject({ ok: false, status: 409 });
    expect(checkChunk({ ...base, seq: 1, nextSeq: 2 })).toEqual({ ok: true }); // reenvío
    expect(checkChunk({ ...base, totalSoFar: 9500 })).toMatchObject({ ok: false, status: 413 });
    expect(checkChunk({ ...base, totalSoFar: 9000 })).toEqual({ ok: true });
  });

  it("duración y nombre del documento", () => {
    expect(formatDuration(0)).toBe("00:00");
    expect(formatDuration(34)).toBe("00:34");
    expect(formatDuration(125)).toBe("02:05");
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(formatDuration(-5)).toBe("00:00");
    const d = new Date("2026-12-19T20:30:00Z"); // 14:30 en Costa Rica (UTC-6)
    expect(recordingDocName("EXP-2026-0001", d, 1, "webm")).toBe("Cita en video EXP-2026-0001 2026-12-19 14-30.webm");
    expect(recordingDocName("EXP-2026-0001", d, 2, "mp4")).toBe("Cita en video EXP-2026-0001 2026-12-19 14-30 (parte 2).mp4");
  });
});

describe("roomDeletable / roomNeverHappened", () => {
  const now = new Date("2026-12-21T12:00:00Z");
  const ago = (s: number) => new Date(now.getTime() - s * 1000);
  const room = (o: Partial<{ status: string; hostSeenAt: Date | null; guestSeenAt: Date | null }> = {}) => ({ status: "finalizada", hostSeenAt: null, guestSeenAt: null, ...o });
  it("con grabación guardada nunca se puede eliminar", () => {
    expect(roomDeletable(room(), 1, now)).toBe(false);
  });
  it("una cita terminada o cancelada sin grabación sí", () => {
    expect(roomDeletable(room({ status: "finalizada" }), 0, now)).toBe(true);
    expect(roomDeletable(room({ status: "cancelada" }), 0, now)).toBe(true);
  });
  it("una abierta en uso ahora no; una abierta abandonada sí", () => {
    expect(roomDeletable(room({ status: "abierta", hostSeenAt: ago(5) }), 0, now)).toBe(false);
    expect(roomDeletable(room({ status: "abierta", guestSeenAt: ago(10) }), 0, now)).toBe(false);
    expect(roomDeletable(room({ status: "abierta", hostSeenAt: ago(300), guestSeenAt: ago(300) }), 0, now)).toBe(true);
    expect(roomDeletable(room({ status: "abierta" }), 0, now)).toBe(true);
  });
  it("«no se hizo»: sin cliente, sin inicio, sin grabación y no abierta", () => {
    expect(roomNeverHappened({ status: "cancelada", guestName: null, startedAt: null }, 0)).toBe(true);
    expect(roomNeverHappened({ status: "abierta", guestName: null, startedAt: null }, 0)).toBe(false);
    expect(roomNeverHappened({ status: "finalizada", guestName: "Ana", startedAt: now }, 0)).toBe(false);
    expect(roomNeverHappened({ status: "finalizada", guestName: null, startedAt: null }, 1)).toBe(false);
  });
});

describe("cámara en vertical", () => {
  it("las variantes verticales piden 3:4 y nunca una imagen horizontal", async () => {
    const { portraitFallbacks, sizeLabel } = await import("../src/lib/video-camera");
    const v = portraitFallbacks();
    expect(v.length).toBeGreaterThanOrEqual(3);
    for (const c of v) {
      const ar = c.aspectRatio as { ideal?: number; exact?: number };
      expect(ar.ideal ?? ar.exact).toBeCloseTo(0.75, 3);
    }
    expect(sizeLabel(undefined)).toBeNull();
    expect(sizeLabel({ getSettings: () => ({ width: 720, height: 1280 }) } as unknown as MediaStreamTrack)).toBe("720×1280");
  });
});
