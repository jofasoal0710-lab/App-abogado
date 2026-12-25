/**
 * Motor de la cita en video en el navegador: cámara y micrófono, conexión directa entre los dos navegadores
 * (WebRTC), consulta periódica al servidor y grabación (solo el navegador del abogado). Es código normal de
 * TypeScript, sin React: la pantalla solo lee su estado (`getSnapshot`) y le pide acciones.
 *
 * Reglas que cumple:
 *  - el servidor es el árbitro del consentimiento: aquí solo se empieza a grabar cuando él lo permite y se
 *    deja de grabar en cuanto deja de permitirlo;
 *  - cada oferta de conexión nueva rehace la conexión desde cero en los dos lados (más simple y robusto).
 */
import { connectionQuality, weakConnection, type Quality } from "@/lib/video-sched";
import {
  RECORDER_AUDIO_BPS,
  RECORDER_TIMESLICE_MS,
  RECORDER_VIDEO_BPS,
  pickRecorderMime,
  type ConsentState,
  type IceServer,
} from "@/lib/video-core";
import { presentationSrc, type Presenting } from "@/lib/video-present-core";
import { LIVE_SECTION_LABELS, type LiveContent, type LiveSection, type LiveSpec } from "@/lib/video-live-core";
import { REC_H, REC_W, fitRect, presentationCaption, recordingLayout, type Rect } from "@/lib/video-record-layout";
import { PresentRenderer, type Drawn } from "./present-render";
import { canShareHere, type ShareScope } from "@/lib/video-screen-core";

export type View = {
  status: string;
  presenting: Presenting | null;
  /** La abogada está presentando el expediente (pantalla). */
  sharing: boolean;
  /** Comentarios que dejó el cliente (solo los ve la abogada). */
  comments?: { id: number; at: string; doc: string | null; page: number | null; text: string }[];
  /** Firma pedida en esta cita: la ven la abogada y el cliente. */
  sign?: { title: string; status: "pendiente" | "firmada"; signer: string | null } | null;
  /** Vista del expediente en vivo (teléfono): qué partes y desde cuándo; null = ninguna. */
  live?: { sections: string[]; since: string } | null;
  consent: ConsentState;
  recording: { id: number; since: string; part: number } | null;
  guestName: string | null;
  guestPresent: boolean;
  hostPresent: boolean;
  startedAt: string | null;
  linkActive: boolean;
  /** Cuándo la abogada pidió silenciar al cliente (el navegador del cliente lo aplica una sola vez). */
  muteGuestAt?: string | null;
  now: string;
};
type Signal = { id: number; kind: string; payload: string };
export type Phase = "lobby" | "room" | "ended" | "left";
export type Conn = "idle" | "connecting" | "connected" | "failed";
export type Notice = { text: string; docId?: number };

export type Diag = { ice: string; gather: string; sig: string; host: number; srflx: number; relay: number; remoteIn: number; turn: "" | "probando" | "ok" | "falla"; turnMsg: string };
const DIAG0: Diag = { ice: "-", gather: "-", sig: "-", host: 0, srflx: 0, relay: 0, remoteIn: 0, turn: "", turnMsg: "" };

export type Snapshot = {
  diag: Diag;
  phase: Phase;
  conn: Conn;
  view: View | null;
  error: string | null;
  notice: Notice | null;
  netErr: boolean;
  micOn: boolean;
  camOn: boolean;
  cams: { id: string; label: string }[];
  mics: { id: string; label: string }[];
  busy: boolean;
  remoteHasVideo: boolean;
  gaveUp: boolean;
  hasLocal: boolean;
  skewMs: number;
  localVer: number;
  remoteVer: number;
  /** Este navegador (la abogada) está enviando la pantalla del expediente. */
  sharing: boolean;
  /** La conexión viene débil en las últimas muestras (se avisa para apagar la cámara y salvar el audio). */
  weak: boolean;
  /** Este aparato permite desenfocar el fondo de la cámara, y si está activado. */
  blurSupported: boolean;
  blurOn: boolean;
  /** Tamaño real que entrega la cámara, p. ej. «720×1280», para saber si el navegador recorta la imagen. */
  camSize: string | null;
};

type Recorder = { id: number; recorder: MediaRecorder; chain: Promise<void>; ctx: AudioContext; halted: boolean; remoteId: string; cleanup: () => void };

/**
 * Tamaño que se pide a la cámara. Con el teléfono en vertical se pide una imagen vertical: si se pidiera 16:9, el navegador
 * recortaría el sensor y la persona se vería como con zoom.
 */
export function cameraSize(): MediaTrackConstraints {
  const portrait = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(orientation: portrait)").matches && window.innerWidth < 900;
  return portrait ? { width: { ideal: 720 }, height: { ideal: 1280 }, facingMode: "user" } : { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" };
}


/** Con el teléfono en vertical, si la cámara entregó una imagen horizontal, intenta pedirla vertical con otras formas hasta que salga. */
async function fixPortrait(track: MediaStreamTrack | undefined): Promise<void> {
  if (!track || typeof window === "undefined") return;
  const portrait = window.matchMedia?.("(orientation: portrait)").matches && window.innerWidth < 900;
  const wide = () => { const st = track.getSettings?.(); return !!st?.width && !!st?.height && st.width > st.height; };
  if (!portrait || !wide()) return;
  for (const c of portraitFallbacks()) {
    try {
      await track.applyConstraints({ ...c, facingMode: "user" });
    } catch {
      continue;
    }
    if (!wide()) return;
  }
}

import { portraitFallbacks, sizeLabel } from "@/lib/video-camera";

const mediaOk = () => typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof RTCPeerConnection !== "undefined";

function mediaErrorMessage(e: unknown): string {
  const name = (e as { name?: string })?.name ?? "";
  if (name === "NotAllowedError" || name === "SecurityError") return "No se permitió el acceso a la cámara y al micrófono. Permítalo en su navegador (el candado junto a la dirección) y vuelva a intentarlo.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No se encontró una cámara o un micrófono. Conéctelo y vuelva a intentarlo.";
  if (name === "NotReadableError") return "La cámara o el micrófono están siendo usados por otra aplicación. Ciérrela y vuelva a intentarlo.";
  return "No se pudo activar la cámara y el micrófono.";
}

/** ¿Ofrece este aparato desenfocar el fondo (restricción «backgroundBlur» del navegador)? */
function blurCapable(t: MediaStreamTrack | undefined): boolean {
  try {
    const caps = t?.getCapabilities?.() as { backgroundBlur?: boolean[] } | undefined;
    return Array.isArray(caps?.backgroundBlur) && caps.backgroundBlur.includes(true);
  } catch {
    return false;
  }
}

const INITIAL: Snapshot = {
  diag: DIAG0,
  phase: "lobby",
  conn: "idle",
  view: null,
  sharing: false,
  error: null,
  notice: null,
  netErr: false,
  micOn: true,
  camOn: true,
  cams: [],
  mics: [],
  busy: false,
  remoteHasVideo: false,
  gaveUp: false,
  hasLocal: false,
  skewMs: 0,
  localVer: 0,
  remoteVer: 0,
  weak: false,
  blurSupported: false,
  blurOn: false,
  camSize: null,
};

export class CallController {
  localStream: MediaStream | null = null;
  remoteStream: MediaStream | null = null;

  private snap: Snapshot = INITIAL;
  private listeners = new Set<() => void>();
  private pc: RTCPeerConnection | null = null;
  /** Pista de la pantalla del expediente (solo la abogada, mientras presenta). Reemplaza a la cámara en lo que se envía. */
  private shareTrack: MediaStreamTrack | null = null;
  private iceServers: IceServer[] | null = null;
  private pendingIce: RTCIceCandidateInit[] = [];
  /**
   * Los candidatos de red (ICE) propios solo se envían cuando la oferta o la respuesta ya llegó al servidor: el
   * servidor borra los candidatos anteriores de ese lado al recibir una descripción nueva, así que uno que se
   * adelante a ella (pasa en redes móviles lentas) se perdería y las dos partes quedarían en «Conectando…».
   */
  private iceOut: { pc: RTCPeerConnection | null; open: boolean; queue: unknown[] } = { pc: null, open: false, queue: [] };
  private peer: string | null = null;
  private retries = 0;
  private rec: Recorder | null = null;
  private recBusy = false;
  private disposed = false;
  private polling = false;
  private after = 0;
  private fails = 0;
  private qTimer: ReturnType<typeof setInterval> | undefined;
  private qRecent: Quality[] = [];
  private muteSeen: string | null = null;
  private muteReady = false;
  /** La abogada que vuelve a una cita en curso (recargó la página) manda ella la oferta: el cliente no tiene por qué pedirla. */
  private returnOffered = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly roomId: number,
    private readonly side: "host" | "guest",
    private readonly endHref?: string,
  ) {
    if (side === "host" && typeof window !== "undefined") window.addEventListener("pagehide", this.stopPresentingOnExit);
  }

  /* ---------- Estado observable ---------- */
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  getSnapshot = () => this.snap;
  private set(patch: Partial<Snapshot>) {
    this.snap = { ...this.snap, ...patch };
    this.listeners.forEach((f) => f());
  }

  /* ---------- Llamadas al servidor ---------- */
  private async api(path: string, init?: { method?: string; body?: unknown; raw?: Blob; headers?: Record<string, string> }) {
    const headers: Record<string, string> = { ...(init?.headers ?? {}) };
    if (!init?.raw) headers["Content-Type"] = "application/json";
    if (this.side === "guest" && this.peer) headers["x-peer"] = this.peer;
    const res = await fetch(`/api/video/${this.roomId}/${path}`, {
      method: init?.method ?? (init?.body !== undefined || init?.raw ? "POST" : "GET"),
      headers,
      body: init?.raw ?? (init?.body !== undefined ? JSON.stringify(init.body) : undefined),
      cache: "no-store",
      credentials: "same-origin",
    });
    let data: Record<string, unknown> = {};
    try {
      data = await res.json();
    } catch {
      /* sin cuerpo */
    }
    return { ok: res.ok, status: res.status, data };
  }
  private postSignal(kind: string, payload: unknown) {
    return this.api("senal", { body: { kind, payload: JSON.stringify(payload) } });
  }

  /* ---------- Cámara y micrófono ---------- */
  private async refreshDevices() {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const pick = (kind: MediaDeviceKind) => all.filter((d) => d.kind === kind).map((d, i) => ({ id: d.deviceId, label: d.label || `${kind === "videoinput" ? "Cámara" : "Micrófono"} ${i + 1}` }));
      this.set({ cams: pick("videoinput"), mics: pick("audioinput") });
    } catch {
      /* sin lista */
    }
  }

  async startMedia(): Promise<boolean> {
    this.set({ error: null });
    if (!mediaOk()) {
      this.set({ error: "Este navegador no permite hacer videollamadas. Use una versión reciente de Chrome, Edge, Firefox o Safari, y abra la página con https://." });
      return false;
    }
    this.localStream?.getTracks().forEach((t) => t.stop());
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: cameraSize(), audio: { echoCancellation: true, noiseSuppression: true } });
      } catch (e) {
        // Sin cámara se puede entrar solo con audio.
        if ((e as { name?: string })?.name === "NotFoundError") stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        else throw e;
      }
      if (this.disposed) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }
      await fixPortrait(stream.getVideoTracks()[0]);
      this.localStream = stream;
      this.set({
        camSize: sizeLabel(stream.getVideoTracks()[0]),
        micOn: stream.getAudioTracks()[0]?.enabled ?? false,
        camOn: stream.getVideoTracks()[0]?.enabled ?? false,
        hasLocal: true,
        blurSupported: blurCapable(stream.getVideoTracks()[0]),
        blurOn: false,
        localVer: this.snap.localVer + 1,
        notice: stream.getVideoTracks().length === 0 ? { text: "No se detectó cámara: entrará solo con audio." } : this.snap.notice,
      });
      await this.refreshDevices();
      return true;
    } catch (e) {
      this.set({ error: mediaErrorMessage(e), hasLocal: false });
      return false;
    }
  }

  toggleTrack(kind: "audio" | "video") {
    const t = (kind === "audio" ? this.localStream?.getAudioTracks() : this.localStream?.getVideoTracks())?.[0];
    if (!t) return;
    t.enabled = !t.enabled;
    this.set(kind === "audio" ? { micOn: t.enabled } : { camOn: t.enabled });
  }

  /** Desenfocar el fondo con la función del propio navegador (solo donde el aparato la ofrece). */
  async toggleBlur() {
    const t = this.localStream?.getVideoTracks()[0];
    if (!t || !blurCapable(t)) return;
    const want = !this.snap.blurOn;
    try {
      await t.applyConstraints({ advanced: [{ backgroundBlur: want } as MediaTrackConstraintSet] });
      this.set({ blurOn: want });
    } catch {
      this.set({ blurSupported: false, blurOn: false, notice: { text: "Este aparato no permite desenfocar el fondo." } });
    }
  }

  async switchDevice(kind: "audio" | "video", deviceId: string) {
    try {
      const s = await navigator.mediaDevices.getUserMedia(kind === "audio" ? { audio: { deviceId: { exact: deviceId } } } : { video: { ...cameraSize(), deviceId: { exact: deviceId } } });
      const fresh = s.getTracks()[0];
      if (kind === "video") await fixPortrait(fresh);
      const stream = this.localStream ?? new MediaStream();
      for (const old of kind === "audio" ? stream.getAudioTracks() : stream.getVideoTracks()) {
        stream.removeTrack(old);
        old.stop();
      }
      stream.addTrack(fresh);
      this.localStream = stream;
      await this.pc?.getSenders().find((x) => x.track?.kind === fresh.kind)?.replaceTrack(fresh);
      this.set({ ...(kind === "audio" ? { micOn: true } : { camOn: true, camSize: sizeLabel(fresh) }), localVer: this.snap.localVer + 1 });
    } catch (e) {
      this.set({ error: mediaErrorMessage(e) });
    }
  }

  /* ---------- Conexión entre navegadores ---------- */
  private closePc() {
    const pc = this.pc;
    this.pc = null;
    this.pendingIce = [];
    this.stopQuality();
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.oniceconnectionstatechange = null;
      pc.onicegatheringstatechange = null;
      pc.onsignalingstatechange = null;
      pc.close();
    }
  }

  private async newPc(): Promise<RTCPeerConnection> {
    this.closePc();
    if (!this.iceServers) {
      const r = await this.api("config");
      this.iceServers = (r.data.iceServers as IceServer[] | undefined) ?? [{ urls: "stun:stun.l.google.com:19302" }];
    }
    const pc = new RTCPeerConnection({ iceServers: this.iceServers as RTCIceServer[] });
    this.pc = pc;
    this.iceOut = { pc, open: false, queue: [] };
    this.set({ conn: "connecting", diag: { ...DIAG0, turn: this.snap.diag.turn, turnMsg: this.snap.diag.turnMsg } });
    const syncDiag = () => {
      if (this.pc !== pc) return;
      this.set({ diag: { ...this.snap.diag, ice: pc.iceConnectionState, gather: pc.iceGatheringState, sig: pc.signalingState } });
    };
    pc.oniceconnectionstatechange = syncDiag;
    pc.onicegatheringstatechange = syncDiag;
    pc.onsignalingstatechange = syncDiag;
    this.localStream?.getTracks().forEach((t) => pc.addTrack(t, this.localStream!));
    // Si se rehace la conexión mientras se presenta, el cliente sigue viendo la pantalla y no la cámara.
    if (this.shareTrack) void this.videoSender(pc)?.replaceTrack(this.shareTrack).catch(() => {});
    pc.onicecandidate = (e) => {
      if (!e.candidate || this.pc !== pc) return;
      const ty = e.candidate.type;
      const d = this.snap.diag;
      if (ty === "host" || ty === "srflx" || ty === "relay") this.set({ diag: { ...d, [ty]: d[ty] + 1 } });
      if (this.iceOut.pc === pc && this.iceOut.open) void this.postSignal("ice", e.candidate.toJSON());
      else if (this.iceOut.pc === pc) this.iceOut.queue.push(e.candidate.toJSON());
    };
    pc.ontrack = (e) => {
      if (this.pc !== pc) return;
      const incoming = e.streams[0] ?? new MediaStream([e.track]);
      this.remoteStream = this.remoteStream && this.remoteStream.id === incoming.id ? this.remoteStream : incoming;
      this.set({ remoteHasVideo: this.remoteStream.getVideoTracks().length > 0, remoteVer: this.snap.remoteVer + 1 });
    };
    pc.onconnectionstatechange = () => {
      if (this.pc !== pc) return;
      if (pc.connectionState === "connected") {
        this.retries = 0;
        this.startQuality(pc);
        this.set({ conn: "connected", gaveUp: false, remoteHasVideo: (this.remoteStream?.getVideoTracks().length ?? 0) > 0, remoteVer: this.snap.remoteVer + 1 });
      } else if (pc.connectionState === "failed") {
        this.set({ conn: "failed" });
        // Rehacer la conexión: el abogado manda una oferta nueva; el cliente la pide.
        if (this.retries < 5) {
          this.retries++;
          setTimeout(() => {
            if (this.disposed || this.snap.phase !== "room" || this.pc !== pc) return;
            if (this.side === "host") void this.startOffer();
            else void this.postSignal("hello", { t: Date.now() });
          }, 1500);
        } else this.set({ gaveUp: true });
      }
    };
    return pc;
  }

  /** Tras enviar la oferta o la respuesta: ya se pueden mandar (y se mandan los que se acumularon) los candidatos. */
  private async openIceGate(pc: RTCPeerConnection) {
    if (this.iceOut.pc !== pc) return;
    this.iceOut.open = true;
    const queued = this.iceOut.queue.splice(0);
    await Promise.all(queued.map((c) => this.postSignal("ice", c)));
  }

  /** Prueba si este navegador logra llegar a un servidor de relevo (TURN): pide solo candidatos de relevo. */
  async testRelay() {
    if (this.snap.diag.turn === "probando") return;
    const put = (turn: Diag["turn"], turnMsg: string) => this.set({ diag: { ...this.snap.diag, turn, turnMsg } });
    put("probando", "");
    try {
      if (!this.iceServers) {
        const r = await this.api("config");
        this.iceServers = (r.data.iceServers as IceServer[] | undefined) ?? [];
      }
      const pc = new RTCPeerConnection({ iceServers: this.iceServers as RTCIceServer[], iceTransportPolicy: "relay" });
      pc.createDataChannel("t");
      let found = 0;
      const done = new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 9000);
        pc.onicecandidate = (e) => {
          if (e.candidate?.type === "relay") found++;
          if (!e.candidate) {
            clearTimeout(timer);
            resolve();
          }
        };
      });
      await pc.setLocalDescription(await pc.createOffer());
      await done;
      pc.close();
      if (found > 0) put("ok", `El relevo responde (${found} direcciones).`);
      else put("falla", "Ningún servidor de relevo respondió desde esta red.");
    } catch {
      put("falla", "No se pudo probar el relevo.");
    }
  }

  private async startOffer() {
    // Lo que el cliente mandó para una oferta anterior (respuesta, candidatos) ya no sirve para esta.
    this.pendingIce = [];
    const pc = await this.newPc();
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await this.postSignal("offer", pc.localDescription);
    await this.openIceGate(pc);
  }

  private async flushIce(pc: RTCPeerConnection) {
    for (const c of this.pendingIce.splice(0)) await pc.addIceCandidate(c).catch(() => {});
  }

  private async handleSignals(signals: Signal[]) {
    // Varias señales «hello» acumuladas (el cliente recargó): basta con atender la última.
    const lastHello = [...signals].reverse().find((s) => s.kind === "hello");
    let fresh = false;
    for (const s of signals) {
      try {
        // Tras ofrecer de nuevo, lo que quedaba de la negociación anterior en este mismo lote se descarta.
        if (fresh && this.side === "host" && (s.kind === "answer" || s.kind === "ice")) continue;
        const data = JSON.parse(s.payload);
        if (s.kind === "hello" && this.side === "host" && s === lastHello) {
          await this.startOffer();
          fresh = true;
        } else if (s.kind === "offer" && this.side === "guest") {
          const pc = await this.newPc();
          await pc.setRemoteDescription(data);
          await this.flushIce(pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await this.postSignal("answer", pc.localDescription);
          await this.openIceGate(pc);
        } else if (s.kind === "answer" && this.side === "host") {
          const pc = this.pc;
          if (pc && pc.signalingState === "have-local-offer") {
            await pc.setRemoteDescription(data);
            await this.flushIce(pc);
          }
        } else if (s.kind === "ice") {
          this.set({ diag: { ...this.snap.diag, remoteIn: this.snap.diag.remoteIn + 1 } });
          if (this.pc?.remoteDescription) await this.pc.addIceCandidate(data).catch(() => {});
          else this.pendingIce.push(data);
        }
      } catch {
        /* una señal vieja o repetida no debe romper la cita */
      }
    }
  }

  /* ---------- Consulta periódica ---------- */
  private startPolling() {
    if (this.polling) return;
    this.polling = true;
    this.after = 0;
    this.fails = 0;
    void this.loop();
  }

  private async loop() {
    if (this.disposed || this.snap.phase !== "room") {
      this.polling = false;
      return;
    }
    try {
      const r = await this.api(`senal?after=${this.after}`);
      const st = r.data.state as View | undefined;
      if (r.status === 410 || r.status === 404 || st?.status === "finalizada" || st?.status === "cancelada") {
        this.finish("ended");
        return;
      }
      if (r.status === 403 && r.data.rejoin) {
        this.polling = false;
        this.closePc();
        this.set({ error: String(r.data.error), phase: "lobby", conn: "idle" });
        return;
      }
      if (r.ok && st) {
        this.fails = 0;
        const signals = (r.data.signals as Signal[]) ?? [];
        if (signals.length) this.after = signals[signals.length - 1].id;
        this.set({ view: st, netErr: false, skewMs: new Date(st.now).getTime() - Date.now() });
        this.applyGuestMute(st);
        await this.handleSignals(signals);
        if (this.side === "host" && !this.pc && !this.returnOffered && st.guestPresent && st.status === "abierta") {
          this.returnOffered = true;
          await this.startOffer();
        }
        if (this.side === "host") await this.reconcileRecording(st);
      } else if (++this.fails >= 3) this.set({ netErr: true });
    } catch {
      if (++this.fails >= 3) this.set({ netErr: true });
    }
    if (!this.disposed && this.snap.phase === "room") this.timer = setTimeout(() => void this.loop(), this.snap.conn === "connected" ? 1200 : 500);
    else this.polling = false;
  }

  private finish(phase: "ended" | "left") {
    this.polling = false;
    clearTimeout(this.timer);
    this.haltRecorder();
    this.closePc();
    this.localStream?.getTracks().forEach((t) => t.stop());
    this.localStream = null;
    this.remoteStream = null;
    this.set({ phase, conn: "idle", hasLocal: false, remoteHasVideo: false, localVer: this.snap.localVer + 1, remoteVer: this.snap.remoteVer + 1 });
  }

  /* ---------- Entrar y salir ---------- */
  async enter(name: string) {
    this.set({ error: null, busy: true });
    try {
      const live = this.localStream?.getTracks().some((t) => t.readyState === "live");
      if (!live && !(await this.startMedia())) return;
      if (this.side === "guest") {
        const key = `cita-peer-${this.roomId}`;
        let saved: string | null = null;
        try {
          saved = sessionStorage.getItem(key);
        } catch {
          /* sin almacenamiento */
        }
        const r = await fetch(`/api/video/${this.roomId}/unirse`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, peer: saved }), credentials: "same-origin", cache: "no-store" });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) {
          if (r.status === 410) this.finish("ended");
          else this.set({ error: String(d.error ?? "No se pudo entrar a la cita.") });
          return;
        }
        this.peer = d.peer;
        try {
          sessionStorage.setItem(key, d.peer);
        } catch {
          /* sin almacenamiento */
        }
        this.set({ view: d.state });
      }
      this.iceServers = null;
      this.retries = 0;
      this.set({ phase: "room", conn: "idle", gaveUp: false });
      this.startPolling();
      if (this.side === "guest") await this.postSignal("hello", { t: Date.now() }); // «ya estoy aquí: mándame la oferta»
    } finally {
      this.set({ busy: false });
    }
  }

  /** Identificador del cliente en la sala (para que su navegador pueda pedir el documento que se presenta). */
  get peerId(): string | null {
    return this.peer ?? null;
  }

  /* ---------- Presentar un documento del expediente (solo la abogada) ---------- */
  async listPresentable(): Promise<{ id: number; name: string; category: string; sizeBytes: number }[] | null> {
    const r = await this.api("documentos");
    return r.ok ? (r.data.documents as { id: number; name: string; category: string; sizeBytes: number }[]) : null;
  }

  async presentDocument(doc: { id: number; name: string }, kind: "pdf" | "image"): Promise<string | null> {
    const r = await this.api("presentar", { body: { documentId: doc.id, page: 1 } });
    if (!r.ok) return String(r.data.error ?? "No se pudo presentar el documento.");
    const v = this.snap.view;
    if (v) this.set({ view: { ...v, live: null, presenting: { documentId: doc.id, name: doc.name, kind, page: 1, since: String(r.data.since) } } });
    return null;
  }

  async stopPresenting(): Promise<void> {
    await this.api("presentar", { body: { documentId: null } });
    const v = this.snap.view;
    if (v) this.set({ view: { ...v, presenting: null } });
  }

  /** Empieza o cambia la vista del expediente en vivo. Devuelve el mensaje de error, o null si salió bien. */
  async startLive(spec: LiveSpec): Promise<string | null> {
    const r = await this.api("vista", { body: { sections: spec.sections, noteIds: spec.noteIds } });
    if (!r.ok) return String(r.data.error ?? "No se pudo mostrar la vista.");
    const v = this.snap.view;
    if (v) this.set({ view: { ...v, live: { sections: spec.sections, since: String(r.data.since) }, presenting: null, sharing: false } });
    return null;
  }

  async stopLive(): Promise<void> {
    await this.api("vista", { body: { stop: true } });
    const v = this.snap.view;
    if (v) this.set({ view: { ...v, live: null } });
  }

  /** Lo que se está mostrando ahora (el cliente y la abogada lo piden igual). */
  async fetchLive(): Promise<{ since: string; content: LiveContent } | null> {
    const r = await this.api("vista");
    const live = r.ok ? (r.data.live as { since: string; content: LiveContent } | null) : null;
    return live ?? null;
  }

  async listLiveNotes(): Promise<{ notes: { id: number; date: string; preview: string }[]; current: LiveSpec | null } | null> {
    const r = await this.api("vista?opciones=1");
    return r.ok ? { notes: r.data.notes as { id: number; date: string; preview: string }[], current: (r.data.current as LiveSpec | null) ?? null } : null;
  }

  async setPresentPage(page: number): Promise<void> {
    const r = await this.api("presentar", { body: { page } });
    const v = this.snap.view;
    if (r.ok && v?.presenting) this.set({ view: { ...v, presenting: { ...v.presenting, page } } });
  }


  /* ---------- Presentar el expediente (pantalla limitada a un elemento) ---------- */
  private videoSender(pc: RTCPeerConnection | null = this.pc): RTCRtpSender | undefined {
    return pc?.getSenders().find((x) => x.track?.kind === "video" || x.track === this.shareTrack);
  }

  /** Lo que se puede mostrar: el expediente de la cita y sus documentos y escritos. */
  async loadShareScope(): Promise<ShareScope | null> {
    const r = await this.api("pantalla");
    return r.ok ? (r.data.scope as ShareScope) : null;
  }

  /**
   * Empieza a presentar: se captura SOLO este elemento de la pestaña (nada más de la pantalla, de otras pestañas ni de
   * otras ventanas) y se envía al cliente en lugar de la cámara. Si el navegador no sabe limitar la captura a un
   * elemento, no se presenta nada.
   */
  async startShare(stage: HTMLElement): Promise<{ ok: true } | { ok: false; error: string }> {
    if (this.side !== "host" || this.shareTrack) return { ok: false, error: "Ya se está presentando." };
    const w = window as unknown as { RestrictionTarget?: { fromElement(e: Element): Promise<unknown> }; CropTarget?: { fromElement(e: Element): Promise<unknown> } };
    if (!canShareHere(navigator, w)) return { ok: false, error: "Presentar el expediente necesita Chrome o Edge en una computadora. En este navegador puede usar «Presentar documento»." };
    if (!this.pc || this.snap.conn !== "connected") return { ok: false, error: "Todavía no hay conexión con el cliente." };
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 15, max: 24 } }, audio: false, preferCurrentTab: true, selfBrowserSurface: "include", surfaceSwitching: "exclude" } as DisplayMediaStreamOptions);
    } catch (e) {
      const n = (e as { name?: string })?.name;
      return { ok: false, error: n === "NotAllowedError" ? "No se dio permiso para compartir. Vuelva a pulsar «Presentar expediente» y acepte compartir esta pestaña." : "No se pudo iniciar la presentación." };
    }
    const track = stream.getVideoTracks()[0];
    const fail = (error: string) => {
      stream.getTracks().forEach((t) => t.stop());
      return { ok: false as const, error };
    };
    if (!track) return fail("No se pudo iniciar la presentación.");
    if (track.getSettings().displaySurface !== "browser") return fail("Hay que compartir «Esta pestaña», no la pantalla completa ni una ventana: así el cliente ve solo el expediente.");
    try {
      const t = track as MediaStreamTrack & { restrictTo?: (x: unknown) => Promise<void>; cropTo?: (x: unknown) => Promise<void> };
      // Captura de región (recorta la pestaña a ese recuadro) y, si no existe, captura de elemento. La hoja del recuadro va
      // en la capa superior del navegador, así que nada de la app puede quedar encima de lo que se envía.
      if (typeof t.cropTo === "function" && w.CropTarget) await t.cropTo(await w.CropTarget.fromElement(stage));
      else if (typeof t.restrictTo === "function" && w.RestrictionTarget) await t.restrictTo(await w.RestrictionTarget.fromElement(stage));
      else return fail("Este navegador no puede limitar lo que se comparte al expediente, así que no se presenta nada.");
    } catch {
      return fail("Este navegador no puede limitar lo que se comparte al expediente, así que no se presenta nada.");
    }
    // Comprobar que llega imagen del recuadro antes de enviarla (si no, el cliente vería la cámara congelada).
    if (!(await this.firstFrame(track, 4000))) return fail("No se pudo capturar el recuadro del expediente. Intente de nuevo.");
    track.contentHint = "detail";
    const sender = this.videoSender();
    if (!sender) return fail("Todavía no hay conexión con el cliente.");
    try {
      await sender.replaceTrack(track);
      const p = sender.getParameters();
      if (p.encodings?.[0]) {
        p.encodings[0].maxBitrate = 1_500_000;
        await sender.setParameters(p).catch(() => {});
      }
    } catch {
      return fail("No se pudo enviar la pantalla al cliente.");
    }
    this.shareTrack = track;
    track.onended = () => void this.stopShare();
    const r = await this.api("pantalla", { body: { action: "iniciar" } });
    if (!r.ok) {
      await this.stopShare(false);
      return { ok: false, error: "No se pudo avisar al cliente que se presenta." };
    }
    this.set({ sharing: true });
    return { ok: true };
  }

  private firstFrame(track: MediaStreamTrack, ms: number): Promise<boolean> {
    return new Promise((resolve) => {
      const v = document.createElement("video");
      v.muted = true;
      v.srcObject = new MediaStream([track]);
      v.style.cssText = "position:fixed;left:-9999px;width:16px;height:16px";
      document.body.appendChild(v);
      const done = (ok: boolean) => {
        clearTimeout(timer);
        v.srcObject = null;
        v.remove();
        resolve(ok);
      };
      const timer = setTimeout(() => done(false), ms);
      if (typeof v.requestVideoFrameCallback === "function") v.requestVideoFrameCallback(() => done(true));
      else v.onloadeddata = () => done(true);
      void v.play().catch(() => {});
    });
  }

  /** Deja de presentar: el cliente vuelve a ver la cámara. */
  async stopShare(notify = true): Promise<void> {
    const t = this.shareTrack;
    if (!t) return;
    this.shareTrack = null;
    t.onended = null;
    t.stop();
    const cam = this.localStream?.getVideoTracks()[0] ?? null;
    await this.pc?.getSenders().find((x) => x.track === t || x.track?.kind === "video")?.replaceTrack(cam).catch(() => {});
    this.set({ sharing: false });
    if (notify) await this.api("pantalla", { body: { action: "detener" } });
  }

  /** La pantalla se bloqueó porque se abrió algo fuera del expediente: solo se anota el tipo de lugar. */
  reportShareBlocked(where: string): Promise<unknown> {
    return this.api("pantalla", { body: { action: "bloqueo", where } });
  }

  /** Al salir de la pantalla de la cita (otra sección de la app, cerrar la pestaña), la abogada deja de presentar. */
  private stopPresentingOnExit = () => {
    // Sin mirar si la pantalla ya sabe que se presenta: puede haber un cambio que aún no llegó, y avisar de más no hace daño.
    if (this.side !== "host" || this.snap.phase === "lobby") return;
    // Al salir también se corta la pantalla que se estaba enviando.
    if (this.shareTrack) {
      this.shareTrack.onended = null;
      this.shareTrack.stop();
      this.shareTrack = null;
    }
    const sends: [string, unknown][] = [
      [`/api/video/${this.roomId}/presentar`, { documentId: null }],
      [`/api/video/${this.roomId}/pantalla`, { action: "detener" }],
    ];
    for (const [url, payload] of sends) {
      const body = JSON.stringify(payload);
      // Dos intentos: un aviso de salida puede perderse si la conexión estaba cerrándose. Repetirlo no hace daño.
      try {
        navigator.sendBeacon(url, new Blob([body], { type: "application/json" }));
      } catch {
        /* ver abajo */
      }
      try {
        void fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true, credentials: "same-origin", cache: "no-store" }).catch(() => {});
      } catch {
        /* el servidor también deja de presentar cuando la abogada deja de consultar (8 s) */
      }
    }
  };

  /** El cliente deja un comentario corto sobre lo que se le presenta. */
  async sendComment(text: string): Promise<{ ok: true } | { ok: false; error: string }> {
    const r = await this.api("comentario", { method: "POST", body: { text } }).catch(() => null);
    if (!r) return { ok: false, error: "No se pudo enviar. Revise su conexión." };
    return r.ok ? { ok: true } : { ok: false, error: String(r.data.error ?? "No se pudo enviar.") };
  }

  async leave() {
    this.set({ busy: true });
    const recording = this.side === "host" && (!!this.rec || !!this.snap.view?.recording);
    await this.haltAndWait();
    // Si la abogada cuelga mientras se graba, la grabación se cierra y se guarda en el expediente en ese momento (no queda a medias).
    if (recording) await this.api("consentimiento", { body: { accion: "detener" } }).catch(() => {});
    await this.api("salir", { method: "POST", body: {} }).catch(() => {});
    this.finish("left");
    this.set({ busy: false });
  }

  async endCall() {
    this.set({ busy: true });
    await this.haltAndWait();
    await this.api("terminar", { method: "POST", body: {} });
    this.finish("ended");
    this.set({ busy: false });
    // La abogada se queda en la pantalla de cierre (horas y resumen); desde ahí vuelve al expediente.
  }

  /** La abogada pidió silenciar al cliente: se apaga su micrófono una sola vez (lo que ya estaba pedido al entrar se ignora). */
  private applyGuestMute(v: View) {
    if (this.side !== "guest") return;
    const m = v.muteGuestAt ?? null;
    if (!this.muteReady) {
      this.muteSeen = m;
      this.muteReady = true;
      return;
    }
    if (m && m !== this.muteSeen) {
      this.muteSeen = m;
      const t = this.localStream?.getAudioTracks()[0];
      if (t?.enabled) {
        t.enabled = false;
        this.set({ micOn: false, notice: { text: "La abogada silenció su micrófono. Cuando quiera hablar, toque «Activar micrófono»." } });
      }
    }
  }

  /** Mide la conexión cada pocos segundos (pérdida de paquetes, demora y variación) y avisa si viene débil. */
  private startQuality(pc: RTCPeerConnection) {
    this.stopQuality();
    let prevRecv = 0;
    let prevLost = 0;
    this.qTimer = setInterval(async () => {
      if (this.pc !== pc) return;
      try {
        const stats = await pc.getStats();
        let recv = 0;
        let lost = 0;
        let jitter: number | null = null;
        let rtt: number | null = null;
        stats.forEach((s: Record<string, unknown>) => {
          if (s.type === "inbound-rtp" && !s.isRemote) {
            recv += Number(s.packetsReceived ?? 0);
            lost += Math.max(0, Number(s.packetsLost ?? 0));
            if (typeof s.jitter === "number") jitter = Math.max(jitter ?? 0, s.jitter * 1000);
          }
          if (s.type === "candidate-pair" && (s.nominated || s.state === "succeeded") && typeof s.currentRoundTripTime === "number") rtt = s.currentRoundTripTime * 1000;
        });
        const dRecv = Math.max(0, recv - prevRecv);
        const dLost = Math.max(0, lost - prevLost);
        prevRecv = recv;
        prevLost = lost;
        const total = dRecv + dLost;
        this.qRecent = [...this.qRecent, connectionQuality({ lossPct: total > 0 ? (dLost * 100) / total : 0, rttMs: rtt, jitterMs: jitter })].slice(-4);
        const weak = weakConnection(this.qRecent);
        if (weak !== this.snap.weak) this.set({ weak });
      } catch {
        /* sin estadísticas en este navegador: no se avisa */
      }
    }, 4000);
  }

  private stopQuality() {
    clearInterval(this.qTimer);
    this.qTimer = undefined;
    this.qRecent = [];
    if (this.snap.weak) this.set({ weak: false });
  }

  dispose() {
    this.stopPresentingOnExit();
    if (typeof window !== "undefined") window.removeEventListener("pagehide", this.stopPresentingOnExit);
    this.disposed = true;
    clearTimeout(this.timer);
    this.haltRecorder();
    this.closePc();
    this.localStream?.getTracks().forEach((t) => t.stop());
    this.listeners.clear();
  }

  /* ---------- Grabación (solo el navegador del abogado) ---------- */
  private haltRecorder() {
    const r = this.rec;
    if (!r) return;
    r.halted = true;
    this.rec = null;
    try {
      if (r.recorder.state !== "inactive") r.recorder.stop();
    } catch {
      /* ya parado */
    }
    void r.ctx.close().catch(() => {});
    r.cleanup();
  }

  /**
   * Une en un solo video lo que ocurre en la cita: la imagen del cliente, la propia y, si se está presentando algo
   * (un documento, el expediente o una vista del expediente), eso mismo en grande. Así la grabación deja constancia de
   * qué se mostró y de que las dos personas estaban en la cita.
   */
  private composeVideo(remote: MediaStream): { stream: MediaStream; stop: () => void } {
    const canvas = document.createElement("canvas");
    canvas.width = REC_W;
    canvas.height = REC_H;
    const g = canvas.getContext("2d")!;
    const mk = (tracks: MediaStreamTrack[]) => {
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.srcObject = new MediaStream(tracks);
      void v.play().catch(() => {});
      return v;
    };
    const rv = mk(remote.getVideoTracks());
    const lv = mk(this.localStream?.getVideoTracks() ?? []);
    let sv: HTMLVideoElement | null = null; // la pantalla del expediente, cuando se presenta
    let svTrack: MediaStreamTrack | null = null;
    const docs = new PresentRenderer();
    let liveCard: { key: string; canvas: HTMLCanvasElement } | null = null;

    const label = (text: string, x: number, y: number, size = 20) => {
      g.font = `600 ${size}px sans-serif`;
      g.fillStyle = "rgba(0,0,0,.6)";
      g.fillRect(x, y, g.measureText(text).width + 20, size + 14);
      g.fillStyle = "#fff";
      g.fillText(text, x + 10, y + size + 2);
    };
    const drawVideo = (v: HTMLVideoElement, box: Rect, text: string) => {
      g.fillStyle = "#0b1220";
      g.fillRect(box.x, box.y, box.w, box.h);
      if (v.videoWidth > 0 && v.videoHeight > 0) {
        const r = fitRect(v.videoWidth, v.videoHeight, box);
        g.drawImage(v, r.x, r.y, r.w, r.h);
      }
      label(text, box.x + 10, box.y + box.h - 44, 18);
    };
    /** Lo que se presenta ahora mismo, como imagen que se puede dibujar (o null si no hay nada o aún no está lista). */
    const presented = (): { img: Drawn; text: string } | null => {
      const view = this.snap.view;
      if (this.shareTrack) {
        if (svTrack !== this.shareTrack) {
          svTrack = this.shareTrack;
          if (sv) sv.srcObject = null;
          sv = mk([this.shareTrack]);
        }
        if (sv && sv.videoWidth > 0) return { img: { src: sv, w: sv.videoWidth, h: sv.videoHeight }, text: presentationCaption({ kind: "expediente" }) };
        return null;
      }
      svTrack = null;
      const p = view?.presenting;
      if (p) {
        docs.want(presentationSrc(this.roomId, p, null), `${p.documentId}:${p.since}`, p.kind, p.page);
        const d = docs.current();
        return d ? { img: d, text: presentationCaption({ kind: "documento", name: p.name, page: p.page, isPdf: p.kind === "pdf" }) } : null;
      }
      if (view?.live) {
        const key = `${view.live.since}|${view.live.sections.join(",")}`;
        if (liveCard?.key !== key) {
          const c = document.createElement("canvas");
          c.width = 960;
          c.height = 720;
          const x = c.getContext("2d")!;
          x.fillStyle = "#f8fafc";
          x.fillRect(0, 0, c.width, c.height);
          x.fillStyle = "#0f172a";
          x.font = "600 34px sans-serif";
          x.fillText("Vista del expediente", 48, 90);
          x.font = "26px sans-serif";
          x.fillStyle = "#334155";
          view.live.sections.slice(0, 10).forEach((sec, i) => x.fillText(`• ${LIVE_SECTION_LABELS[sec as LiveSection]?.title ?? sec}`, 48, 160 + i * 46));
          liveCard = { key, canvas: c };
        }
        return { img: { src: liveCard.canvas, w: 960, h: 720 }, text: presentationCaption({ kind: "vista" }) };
      }
      return null;
    };
    const name = this.snap.view?.guestName?.trim() || "Cliente";
    const tick = () => {
      g.fillStyle = "#0b1220";
      g.fillRect(0, 0, REC_W, REC_H);
      const pres = presented();
      const L = recordingLayout(!!pres);
      if (pres && L.present) {
        g.fillStyle = "#ffffff";
        g.fillRect(L.present.x, L.present.y, L.present.w, L.present.h);
        const r = fitRect(pres.img.w, pres.img.h, L.present);
        g.drawImage(pres.img.src, r.x, r.y, r.w, r.h);
        label(pres.text, L.present.x + 12, L.present.y + 12, 22);
      }
      drawVideo(rv, L.client, name);
      drawVideo(lv, L.lawyer, "Abogado/a");
    };
    tick();
    const timer = setInterval(tick, 1000 / 15);
    const stream = canvas.captureStream(15);
    return {
      stream,
      stop: () => {
        clearInterval(timer);
        stream.getTracks().forEach((t) => t.stop());
        rv.srcObject = null;
        lv.srcObject = null;
        if (sv) sv.srcObject = null;
        docs.dispose();
      },
    };
  }

  /** Para el grabador y espera a que termine de subir lo pendiente. */
  private async haltAndWait() {
    const r = this.rec;
    if (!r) return;
    await new Promise<void>((resolve) => {
      if (r.recorder.state === "inactive") return resolve();
      r.recorder.addEventListener("stop", () => resolve(), { once: true });
      try {
        r.recorder.stop();
      } catch {
        resolve();
      }
    });
    await r.chain.catch(() => {});
    this.rec = null;
    void r.ctx.close().catch(() => {});
  }

  private async uploadChunk(id: number, seq: number, blob: Blob): Promise<boolean> {
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const r = await this.api(`grabacion/${id}`, { method: "PUT", raw: blob, headers: { "Content-Type": "application/octet-stream", "x-seq": String(seq) } });
        if (r.ok) return true;
        if (r.status === 409 || r.status === 413 || r.status === 400) return false; // el servidor cortó la grabación (permiso retirado, tope…)
      } catch {
        /* red caída: se reintenta */
      }
      await new Promise((res) => setTimeout(res, 1000 * 2 ** attempt));
    }
    return false;
  }

  private async beginRecording(rotate: boolean) {
    if (this.recBusy || this.side !== "host") return;
    const remote = this.remoteStream;
    if (!remote || typeof MediaRecorder === "undefined") {
      this.set({ notice: { text: "Este navegador no puede grabar. Use una versión reciente de Chrome, Edge, Firefox o Safari." } });
      return;
    }
    const picked = pickRecorderMime((t) => MediaRecorder.isTypeSupported(t));
    if (!picked) {
      this.set({ notice: { text: "Este navegador no puede grabar video." } });
      return;
    }
    this.recBusy = true;
    try {
      const started = await this.api("grabacion", { body: { ext: picked.ext, rotate } });
      if (!started.ok) {
        this.set({ notice: { text: String(started.data.error ?? "No se pudo empezar a grabar.") } });
        return;
      }
      const id = Number(started.data.id);
      // Audio: la voz del cliente y la propia, mezcladas.
      const ctx = new AudioContext();
      await ctx.resume().catch(() => {});
      const dest = ctx.createMediaStreamDestination();
      if (remote.getAudioTracks().length) ctx.createMediaStreamSource(new MediaStream(remote.getAudioTracks())).connect(dest);
      if (this.localStream?.getAudioTracks().length) ctx.createMediaStreamSource(new MediaStream(this.localStream.getAudioTracks())).connect(dest);
      // Video: la imagen del cliente y la de la abogada, lado a lado, para que quede constancia de que estaban las dos.
      const comp = this.composeVideo(remote);
      const stream = new MediaStream([...comp.stream.getVideoTracks(), ...dest.stream.getAudioTracks()]);
      const recorder = new MediaRecorder(stream, { mimeType: picked.mime, videoBitsPerSecond: RECORDER_VIDEO_BPS, audioBitsPerSecond: RECORDER_AUDIO_BPS });
      const state: Recorder = { id, recorder, chain: Promise.resolve(), ctx, halted: false, remoteId: remote.id, cleanup: comp.stop };
      let seq = 0;
      recorder.ondataavailable = (e) => {
        if (!e.data || e.data.size === 0 || state.halted) return;
        const n = seq++;
        state.chain = state.chain.then(async () => {
          if (state.halted) return;
          const ok = await this.uploadChunk(id, n, e.data);
          if (!ok && !state.halted) {
            // El servidor ya no admite la grabación o no hay red: se deja de grabar y se avisa.
            this.haltRecorder();
            this.set({ notice: { text: "La grabación se detuvo. Se guardó lo grabado hasta ese momento." } });
          }
        });
      };
      this.rec = state;
      recorder.start(RECORDER_TIMESLICE_MS);
      this.set({ notice: null });
    } finally {
      this.recBusy = false;
    }
  }

  /** El abogado reacciona al estado del servidor: empieza al aceptar el cliente y para si el servidor la cortó. */
  private async reconcileRecording(v: View) {
    const r = this.rec;
    if (v.consent === "aceptado" && !v.recording && !r && this.snap.conn === "connected" && this.remoteStream) {
      await this.beginRecording(false);
    } else if (r && (!v.recording || v.recording.id !== r.id)) {
      // El servidor cortó la grabación (el cliente la retiró, salió o se llegó al tope).
      this.haltRecorder();
      this.set({
        notice: { text: v.consent === "revocado" ? "El cliente retiró el permiso: la grabación se detuvo y se guardó lo grabado hasta ese momento." : "La grabación se detuvo y se guardó en el expediente." },
      });
    } else if (r && v.recording && this.remoteStream && r.remoteId !== this.remoteStream.id && this.snap.conn === "connected") {
      // La conexión se rehízo mientras se grababa: las pistas anteriores ya no existen; se sigue en una parte nueva.
      await this.haltAndWait();
      await this.beginRecording(true);
    }
  }

  async stopRecordingByHost() {
    this.set({ busy: true });
    try {
      await this.haltAndWait();
      const r = await this.api("consentimiento", { body: { accion: "detener" } });
      const docId = (r.data.documentId as number | null | undefined) ?? undefined;
      this.set({ notice: { text: docId ? "Grabación guardada en el expediente." : "La grabación se detuvo.", docId } });
    } finally {
      this.set({ busy: false });
    }
  }

  /* ---------- Consentimiento ---------- */
  async consentAction(accion: "solicitar" | "aceptar" | "rechazar" | "revocar") {
    this.set({ busy: true });
    try {
      const r = await this.api("consentimiento", { body: { accion } });
      if (!r.ok) {
        this.set({ notice: { text: String(r.data.error ?? "No se pudo completar la acción.") } });
        return;
      }
      const v = this.snap.view;
      this.set({
        notice: accion === "rechazar" ? { text: "No se grabará la cita. Puede seguir sin problema." } : accion === "revocar" ? { text: "Se detuvo la grabación. La cita continúa sin grabar." } : this.snap.notice,
        view: v ? { ...v, consent: r.data.consent as ConsentState, recording: accion === "revocar" ? null : v.recording } : v,
      });
    } finally {
      this.set({ busy: false });
    }
  }
}
