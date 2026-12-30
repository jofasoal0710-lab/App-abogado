"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { EVENT_KIND_LABELS, LIVE_SECTIONS, LIVE_SECTION_LABELS, MAX_LIVE_NOTES, type LiveContent, type LiveSection } from "@/lib/video-live-core";
import { Icon } from "@/components/icons";
import { muteGuestAction, renewLinkAction, viewRoomLinkAction, type RoomLinkView } from "@/app/(app)/expedientes/[id]/video/actions";
import { copyText } from "@/lib/clipboard";
import { blockedWhere, canShareHere, isAllowedTarget, type ShareScope } from "@/lib/video-screen-core";
import { consentText, formatDuration } from "@/lib/video-core";
import { presentationSrc, type Presenting } from "@/lib/video-present-core";
import { AskSignatureButton, SignGuestPrompt, SignHostBar } from "./room-sign";
import { formatBytes } from "@/lib/file-types";
import { CallController, type View } from "./call-controller";
import { EndCard, MicMeter, NotesPanel, playBeep, WeakBanner } from "./room-extras";
import { LeaveGuard } from "./leave-guard";
import { commentContext, MAX_COMMENT_CHARS } from "@/lib/video-comments-core";

export type VideoRoomProps = {
  roomId: number;
  side: "host" | "guest";
  title: string;
  firm: string;
  lawyerName: string;
  matterLabel?: string;
  /** Notas que la abogada ya llevaba escritas de esta cita (si recargó la página). */
  initialNotes?: string;
  /** Adónde vuelve el abogado al terminar. */
  endHref?: string;
  /** El expediente de la cita: desde la sala se abre en otra pestaña sin dejar la llamada. */
  matterHref?: string;
};

const NARROW = "(max-width: 767px)";
const subscribeNarrow = (cb: () => void) => {
  const m = window.matchMedia(NARROW);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
/** ¿La pantalla es de teléfono? En el servidor se supone que no (así no hay diferencias al hidratar). */
function useNarrow() {
  return useSyncExternalStore(subscribeNarrow, () => window.matchMedia(NARROW).matches, () => false);
}

/** Pone un elemento a pantalla completa del aparato (donde el navegador lo permite) o lo suelta. Nunca falla: si no se puede, queda el modo grande de la página. */
function nativeFullscreen(el: HTMLElement | null, on: boolean) {
  try {
    if (on) void el?.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  } catch {
    /* sin pantalla completa nativa */
  }
}

type PresentDoc = { id: number; name: string; category: string; sizeBytes: number };

/** El documento que se está presentando: lo mismo lo ve la abogada y el cliente. La abogada además lo controla. */
/** El cliente deja un comentario corto sobre lo que se le muestra; la abogada lo ve en la sala y queda en la nota de cierre. */
function CommentBox({ ctl }: { ctl: CallController }) {
  const [text, setText] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "sending" | "sent" } | { kind: "error"; msg: string }>({ kind: "idle" });
  async function send(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setState({ kind: "sending" });
    const r = await ctl.sendComment(t);
    if (r.ok) {
      setText("");
      setState({ kind: "sent" });
    } else setState({ kind: "error", msg: r.error });
  }
  return (
    <form onSubmit={(e) => void send(e)} className="mt-3 border-t border-ink-100 pt-3" data-testid="comentario-form">
      <label htmlFor="comentario-cliente" className="text-sm font-medium text-ink-900">
        ¿Tiene una duda o un comentario sobre esto?
      </label>
      <div className="mt-1 flex gap-2">
        <input id="comentario-cliente" className="input min-w-0 flex-1" value={text} maxLength={MAX_COMMENT_CHARS} onChange={(e) => { setText(e.target.value); if (state.kind !== "idle") setState({ kind: "idle" }); }} placeholder="Escríbalo aquí" autoComplete="off" data-testid="comentario-texto" />
        <button type="submit" className="btn-secondary btn-sm tap" disabled={!text.trim() || state.kind === "sending"} data-testid="comentario-enviar">
          {state.kind === "sending" ? "Enviando…" : "Enviar"}
        </button>
      </div>
      {state.kind === "sent" && (
        <p className="mt-1 text-xs text-emerald-800" role="status" data-testid="comentario-enviado">
          Enviado. La abogada lo verá enseguida.
        </p>
      )}
      {state.kind === "error" && (
        <p className="mt-1 text-xs text-red-700" role="alert">
          {state.msg}
        </p>
      )}
    </form>
  );
}

/** Lo que el cliente ha comentado en la cita, a la vista de la abogada (queda también en la nota de cierre). */
function CommentsCard({ comments }: { comments: NonNullable<View["comments"]> }) {
  return (
    <section className="mt-3 rounded-2xl border border-brand-200 bg-brand-50 p-3 dark:bg-surface" aria-labelledby="h-comentarios" data-testid="comentarios-cliente">
      <h3 id="h-comentarios" className="text-sm font-semibold text-ink-900">
        Comentarios del cliente ({comments.length})
      </h3>
      <ul className="mt-2 space-y-2 text-sm">
        {comments.slice(-5).map((c) => (
          <li key={c.id} className="rounded-lg bg-surface p-2">
            <div className="text-xs text-ink-600">
              {fmtTime(c.at)} · {commentContext({ docName: c.doc, page: c.page })}
            </div>
            <div className="text-ink-900">{c.text}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PresentPanel({ ctl, roomId, side, presenting, lawyerName }: { ctl: CallController; roomId: number; side: "host" | "guest"; presenting: Presenting; lawyerName: string }) {
  const src = presentationSrc(roomId, presenting, side === "guest" ? ctl.peerId : null);
  const [pageText, setPageText] = useState<string | null>(null);
  // Pantalla completa: el cliente en teléfono la recibe abierta (puede salir); cada documento nuevo vuelve a empezar así.
  const key = `${presenting.documentId}:${presenting.since}`;
  const narrow = useNarrow();
  const [choice, setChoice] = useState<{ key: string; open: boolean } | null>(null);
  const expanded = choice?.key === key ? choice.open : side === "guest" && narrow;
  const box = useRef<HTMLElement>(null);
  const toggleFull = () => {
    const next = !expanded;
    setChoice({ key, open: next });
    nativeFullscreen(box.current, next);
  };
  // En pantalla completa (teléfono) el cuadro de comentarios se abre con un botón.
  const [commenting, setCommenting] = useState(false);
  const shown = pageText ?? String(presenting.page);
  const go = (n: number) => {
    if (!Number.isInteger(n) || n < 1 || n > 9999) return;
    setPageText(null);
    void ctl.setPresentPage(n);
  };
  const panel = (
    <section ref={box} className={expanded ? "fixed inset-0 z-[60] flex flex-col bg-white p-2" : "mt-3 rounded-2xl border border-ink-200 bg-white p-3"} data-testid="documento-presentado" data-doc={presenting.documentId} data-page={presenting.page} data-full={expanded ? "si" : "no"} aria-label="Documento presentado">
      <div className={`mb-2 flex ${expanded && side === "guest" ? "flex-nowrap" : "flex-wrap"} items-center justify-between gap-2 text-sm`}>
        <div className="min-w-0">
          <div className="text-xs font-medium uppercase tracking-wide text-ink-500">{side === "host" ? "Estás presentando" : `${lawyerName} te está mostrando`}</div>
          <div className="truncate font-medium text-ink-900" title={presenting.name}>{presenting.name}</div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {side === "guest" && expanded && (
            <button type="button" className="btn-secondary btn-sm tap" onClick={() => setCommenting((v) => !v)} aria-expanded={commenting} data-testid="abrir-comentario">
              Comentar
            </button>
          )}
          <button type="button" className="btn-secondary btn-sm tap" onClick={toggleFull} aria-pressed={expanded} aria-label={expanded ? "Salir de pantalla completa" : undefined} data-testid="presentacion-pantalla-completa">
            {expanded ? (side === "guest" ? "Salir" : "Salir de pantalla completa") : "Pantalla completa"}
          </button>
        </div>
        {side === "host" && (
          <div className="flex flex-wrap items-center gap-2">
            {presenting.kind === "pdf" && (
              <div className="flex items-center gap-1" role="group" aria-label="Página que ve el cliente">
                <button type="button" className="btn-secondary btn-sm tap" onClick={() => go(presenting.page - 1)} disabled={presenting.page <= 1} aria-label="Página anterior">‹</button>
                <label className="sr-only" htmlFor="pres-page">Página</label>
                <input
                  id="pres-page"
                  className="input w-16 text-center"
                  inputMode="numeric"
                  value={shown}
                  onChange={(e) => setPageText(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  // Solo si se escribió algo sin pulsar Enter: reenviar la página actual competía con «‹» y «›».
                  onBlur={() => {
                    if (pageText === null) return;
                    go(Number(pageText));
                    setPageText(null);
                  }}
                  onKeyDown={(e) => e.key === "Enter" && go(Number(shown))}
                  data-testid="pagina-presentada"
                />
                <button type="button" className="btn-secondary btn-sm tap" onClick={() => go(presenting.page + 1)} aria-label="Página siguiente">›</button>
              </div>
            )}
            <AskSignatureButton roomId={roomId} documentId={presenting.documentId} />
            <button type="button" className="btn-danger btn-sm tap" onClick={() => void ctl.stopPresenting()} data-testid="dejar-de-presentar">
              Dejar de presentar
            </button>
          </div>
        )}
      </div>
      {presenting.kind === "pdf" ? (
        <iframe key={presenting.documentId + ":" + presenting.since} title={`Documento: ${presenting.name}`} src={src} className={expanded ? "min-h-0 w-full flex-1 rounded-lg border border-ink-100 bg-ink-50" : "h-[65vh] min-h-80 w-full rounded-lg border border-ink-100 bg-ink-50"} data-testid="marco-presentado" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={`Documento: ${presenting.name}`} className={expanded ? "mx-auto min-h-0 w-full flex-1 rounded-lg object-contain" : "mx-auto max-h-[65vh] max-w-full rounded-lg object-contain"} data-testid="imagen-presentada" />
      )}
      {expanded ? null : side === "host" ? (
        <p className="mt-2 text-xs text-ink-500">El cliente ve este documento completo y nada más. Si sales de esta pantalla (por ejemplo, a Clientes o Facturas), se deja de presentar.</p>
      ) : (
        <p className="mt-2 text-xs text-ink-500">Solo ves el documento que se te muestra, mientras dure la cita.</p>
      )}
      {side === "guest" && (!expanded || commenting) && <CommentBox ctl={ctl} />}
    </section>
  );
  // A pantalla completa va en la raíz de la página: así ningún contenedor con animación o recorte la limita.
  return expanded ? createPortal(panel, document.body) : panel;
}

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("es-CR", { weekday: "short", day: "numeric", month: "long", year: "numeric" });
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString("es-CR", { hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s+/g, " ");

/** Lo que ve el cliente: partes del expediente de solo lectura. */
function LiveContentView({ content }: { content: LiveContent }) {
  return (
    <div className="space-y-4 text-ink-900" data-testid="vista-contenido">
      {content.resumen && (
        <section aria-labelledby="vv-resumen">
          <h3 id="vv-resumen" className="font-serif text-base font-semibold">Datos del caso</h3>
          <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-ink-500">Expediente</dt><dd className="font-medium">{content.resumen.number}</dd>
            <dt className="text-ink-500">Asunto</dt><dd>{content.resumen.title}</dd>
            <dt className="text-ink-500">Materia</dt><dd>{content.resumen.area}</dd>
            {content.resumen.court && (<><dt className="text-ink-500">Juzgado</dt><dd>{content.resumen.court}</dd></>)}
            {content.resumen.caseNumber && (<><dt className="text-ink-500">N.º de proceso</dt><dd>{content.resumen.caseNumber}</dd></>)}
            <dt className="text-ink-500">Estado</dt><dd>{content.resumen.status}</dd>
            {content.resumen.lawyer && (<><dt className="text-ink-500">Abogada</dt><dd>{content.resumen.lawyer}</dd></>)}
          </dl>
        </section>
      )}
      {content.plazos && (
        <section aria-labelledby="vv-plazos">
          <h3 id="vv-plazos" className="font-serif text-base font-semibold">Plazos y audiencias</h3>
          {content.plazos.length === 0 ? (
            <p className="mt-1 text-sm text-ink-500">No hay plazos ni audiencias próximos.</p>
          ) : (
            <ul className="mt-1 divide-y divide-ink-100 text-sm">
              {content.plazos.map((p, i) => (
                <li key={i} className="py-1.5">
                  <div className="font-medium">{p.title}</div>
                  <div className="text-xs text-ink-600">{EVENT_KIND_LABELS[p.kind] ?? p.kind} · {fmtDay(p.startsAt)}, {fmtTime(p.startsAt)}{p.location ? ` · ${p.location}` : ""}</div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {content.documentos && (
        <section aria-labelledby="vv-docs">
          <h3 id="vv-docs" className="font-serif text-base font-semibold">Documentos del expediente</h3>
          {content.documentos.length === 0 ? (
            <p className="mt-1 text-sm text-ink-500">Todavía no hay documentos.</p>
          ) : (
            <ul className="mt-1 divide-y divide-ink-100 text-sm">
              {content.documentos.map((d, i) => (
                <li key={i} className="py-1.5">
                  <div className="break-words font-medium">{d.name}</div>
                  <div className="text-xs text-ink-600">{d.category ? `${d.category} · ` : ""}{fmtDay(d.date)}</div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {content.notas && content.notas.length > 0 && (
        <section aria-labelledby="vv-notas">
          <h3 id="vv-notas" className="font-serif text-base font-semibold">Notas</h3>
          <ul className="mt-1 space-y-2 text-sm">
            {content.notas.map((n) => (
              <li key={n.id} className="rounded-lg bg-ink-50 p-3">
                <div className="text-xs text-ink-600">{fmtDay(n.date)}</div>
                <div className="mt-0.5 whitespace-pre-wrap break-words">{n.body}</div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** La vista del expediente en vivo, para los dos: la abogada ve lo mismo que el cliente. En teléfono, a pantalla completa. */
function LivePanel({ ctl, side, live, lawyerName, onChange }: { ctl: CallController; side: "host" | "guest"; live: { sections: string[]; since: string }; lawyerName: string; onChange: () => void }) {
  const [data, setData] = useState<{ since: string; content: LiveContent } | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => void ctl.fetchLive().then((r) => alive && r && setData(r));
    load();
    const t = setInterval(load, 4000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [ctl, live.since]);
  const narrow = useNarrow();
  const [choice, setChoice] = useState<{ key: string; open: boolean } | null>(null);
  const expanded = choice?.key === live.since ? choice.open : side === "guest" && narrow;
  const box = useRef<HTMLElement>(null);
  const toggleFull = () => {
    const next = !expanded;
    setChoice({ key: live.since, open: next });
    nativeFullscreen(box.current, next);
  };
  const panel = (
    <section ref={box} className={expanded ? "fixed inset-0 z-[60] flex flex-col bg-white p-3" : "mt-3 rounded-2xl border border-ink-200 bg-white p-3"} data-testid="vista-en-vivo" data-full={expanded ? "si" : "no"} aria-label="Vista del expediente">
      <div className={`mb-2 flex ${expanded && side === "guest" ? "flex-nowrap" : "flex-wrap"} items-center justify-between gap-2 text-sm`}>
        <div className="min-w-0">
          <div className="text-xs font-medium uppercase tracking-wide text-ink-500">{side === "host" ? "Estás mostrando el expediente" : `${lawyerName} te está mostrando el expediente`}</div>
          <div className="truncate font-medium text-ink-900">{data?.content.matterNumber ?? "Cargando…"}</div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button type="button" className="btn-secondary btn-sm tap" onClick={toggleFull} aria-pressed={expanded} aria-label={expanded ? "Salir de pantalla completa" : undefined} data-testid="vista-pantalla-completa">
            {expanded ? (side === "guest" ? "Salir" : "Salir de pantalla completa") : "Pantalla completa"}
          </button>
          {side === "host" && (
            <>
              <button type="button" className="btn-secondary btn-sm tap" onClick={onChange} data-testid="vista-cambiar">Cambiar</button>
              <button type="button" className="btn-danger btn-sm tap" onClick={() => void ctl.stopLive()} data-testid="vista-detener">Dejar de mostrar</button>
            </>
          )}
        </div>
      </div>
      <div tabIndex={0} role="region" aria-label="Contenido que se está mostrando" className={expanded ? "min-h-0 flex-1 overflow-y-auto rounded-lg border border-ink-100 p-3" : "max-h-[60vh] overflow-y-auto rounded-lg border border-ink-100 p-3"}>
        {data ? <LiveContentView content={data.content} /> : <p className="text-sm text-ink-500">Cargando…</p>}
      </div>
      {expanded ? null : side === "host" ? (
        <p className="mt-2 text-xs text-ink-500">El cliente ve esto, y solo esto: es una copia de solo lectura de las partes que marcaste, no tu pantalla. Se actualiza sola.</p>
      ) : (
        <p className="mt-2 text-xs text-ink-500">Solo ves lo que se te muestra, mientras dure la cita.</p>
      )}
    </section>
  );
  return expanded ? createPortal(panel, document.body) : panel;
}

/** La abogada elige qué partes del expediente muestra al cliente (cuando el teléfono no puede capturar la pantalla). */
function LivePicker({ ctl, current, onClose }: { ctl: CallController; current: { sections: string[] } | null | undefined; onClose: () => void }) {
  const [sections, setSections] = useState<LiveSection[]>(() => (current ? LIVE_SECTIONS.filter((s) => current.sections.includes(s)) : ["resumen", "plazos"]));
  const [notes, setNotes] = useState<{ id: number; date: string; preview: string }[] | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const wantsNotes = sections.includes("notas");
  useEffect(() => {
    if (!wantsNotes || notes) return;
    let alive = true;
    void ctl.listLiveNotes().then((r) => {
      if (!alive) return;
      const list = r?.notes ?? [];
      setNotes(list);
      // Al cambiar lo que se muestra, las notas que ya estaban elegidas siguen marcadas.
      if (r?.current) setPicked(r.current.noteIds.filter((id) => list.some((n) => n.id === id)));
    });
    return () => {
      alive = false;
    };
  }, [ctl, wantsNotes, notes]);
  const toggle = (s: LiveSection) => setSections((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));
  const togglePick = (id: number) => setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= MAX_LIVE_NOTES ? cur : [...cur, id]));
  const ready = sections.length > 0 && (!wantsNotes || picked.length > 0);
  return (
    <section className="mt-3 rounded-2xl border border-ink-200 bg-white p-4" data-testid="selector-vista" aria-labelledby="vv-h">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 id="vv-h" className="font-serif text-lg font-semibold">¿Qué partes del expediente le muestras?</h2>
          <p className="text-sm text-ink-600">Desde el teléfono no se puede compartir la pantalla. El cliente verá una copia de solo lectura de lo que marques aquí, y nada más del expediente.</p>
        </div>
        <button type="button" className="btn-ghost btn-sm tap" onClick={onClose}>Cerrar</button>
      </div>
      <fieldset className="mt-3 min-w-0 space-y-2">
        <legend className="sr-only">Partes del expediente</legend>
        {LIVE_SECTIONS.map((s) => (
          <label key={s} className="flex w-full items-start gap-3 rounded-lg border border-ink-100 p-3 text-sm">
            <input type="checkbox" className="mt-1 h-5 w-5" checked={sections.includes(s)} onChange={() => toggle(s)} data-testid={`parte-${s}`} />
            <span>
              <span className="block font-medium text-ink-900">{LIVE_SECTION_LABELS[s].title}</span>
              <span className="block text-xs text-ink-600">{LIVE_SECTION_LABELS[s].hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {wantsNotes && (
        <div className="mt-3" data-testid="notas-elegibles">
          <div className="text-sm font-medium">Marca las notas que quieres mostrar (hasta {MAX_LIVE_NOTES})</div>
          {!notes ? (
            <p className="mt-1 text-sm text-ink-500">Cargando…</p>
          ) : notes.length === 0 ? (
            <p className="mt-1 text-sm text-ink-600">Este expediente no tiene notas.</p>
          ) : (
            <ul className="mt-1 max-h-56 divide-y divide-ink-100 overflow-y-auto rounded-lg border border-ink-100">
              {notes.map((n) => (
                <li key={n.id}>
                  <label className="flex items-start gap-3 px-3 py-2 text-sm">
                    <input type="checkbox" className="mt-1 h-5 w-5" checked={picked.includes(n.id)} onChange={() => togglePick(n.id)} data-testid="nota-elegible" />
                    <span>
                      <span className="block text-xs text-ink-500">{fmtDay(n.date)}</span>
                      <span className="block">{n.preview}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {err && <p className="mt-3 text-sm text-red-700" role="alert">{err}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-primary tap"
          disabled={!ready || busy}
          data-testid="mostrar-vista"
          onClick={async () => {
            setBusy(true);
            setErr(null);
            const e = await ctl.startLive({ sections, noteIds: wantsNotes ? picked : [] });
            setBusy(false);
            if (e) setErr(e);
            else onClose();
          }}
        >
          {current ? "Actualizar lo que se muestra" : "Mostrar al cliente"}
        </button>
        <button type="button" className="btn-secondary tap" onClick={onClose}>Cancelar</button>
      </div>
    </section>
  );
}

/** Lista de documentos del expediente para elegir cuál presentar. */
function PresentPicker({ ctl, onClose }: { ctl: CallController; onClose: () => void }) {
  const [docs, setDocs] = useState<PresentDoc[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    void ctl.listPresentable().then((d) => {
      if (!live) return;
      if (d) setDocs(d);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [ctl]);
  return (
    <section className="mt-3 rounded-2xl border border-ink-200 bg-white p-4" data-testid="selector-presentar" aria-labelledby="pres-h">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 id="pres-h" className="font-serif text-lg font-semibold">Elige el documento a presentar</h2>
          <p className="text-sm text-ink-600">Son los PDF e imágenes de este expediente. El cliente verá el documento completo, solo ese y solo mientras lo presentes.</p>
        </div>
        <button type="button" className="btn-ghost btn-sm tap" onClick={onClose}>Cerrar</button>
      </div>
      {failed && <p className="mt-3 text-sm text-red-700" role="alert">No se pudo cargar la lista de documentos.</p>}
      {err && <p className="mt-3 text-sm text-red-700" role="alert">{err}</p>}
      {docs && docs.length === 0 && <p className="mt-3 text-sm text-ink-600" data-testid="sin-documentos">Este expediente no tiene PDF ni imágenes. Súbelos en la pestaña Documentos del expediente y vuelve a abrir esta lista.</p>}
      {docs && docs.length > 0 && (
        <ul className="mt-3 max-h-64 divide-y divide-ink-100 overflow-y-auto rounded-lg border border-ink-100" data-testid="lista-presentables">
          {docs.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-medium text-ink-900" title={d.name}>{d.name}</span>
                <span className="text-xs text-ink-500">{d.category} · {formatBytes(d.sizeBytes)}</span>
              </span>
              <button
                type="button"
                className="btn-primary btn-sm tap shrink-0"
                disabled={busyId !== null}
                data-testid="presentar-este"
                onClick={async () => {
                  setBusyId(d.id);
                  const e = await ctl.presentDocument(d, d.name.toLowerCase().endsWith(".pdf") ? "pdf" : "image");
                  setBusyId(null);
                  if (e) setErr(e);
                  else onClose();
                }}
              >
                {busyId === d.id ? "…" : "Presentar"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** La pantalla de la cita (abogado y cliente): sala de espera con vista previa y sala con video, controles y consentimiento. */

type LinkState = { loading: boolean; data: RoomLinkView | null; copied: "si" | "no" | null; busy: boolean };

/** El enlace de la cita durante la llamada, por si el cliente lo perdió. Solo la abogada. */
function InvitePanel({ roomId, clientHere, onClose }: { roomId: number; clientHere: boolean; onClose: () => void }) {
  const [st, setSt] = useState<LinkState>({ loading: true, data: null, copied: null, busy: false });
  useEffect(() => {
    let live = true;
    void viewRoomLinkAction(roomId)
      .then((data) => live && setSt((v) => ({ ...v, loading: false, data })))
      .catch(() => live && setSt((v) => ({ ...v, loading: false, data: { error: "No se pudo obtener el enlace. Intente de nuevo." } })));
    return () => {
      live = false;
    };
  }, [roomId]);
  const d = st.data;
  const link = d?.link;
  const wa = link ? `https://wa.me/?text=${encodeURIComponent(`Hola, este es el enlace para nuestra cita en video: ${link}`)}` : null;
  async function renew() {
    if (clientHere && !window.confirm("El cliente está conectado. Si genera un enlace nuevo, el anterior deja de servir y tendrá que entrar de nuevo con el nuevo. ¿Continuar?")) return;
    setSt((v) => ({ ...v, busy: true }));
    const fd = new FormData();
    fd.set("hours", "24");
    const next = await renewLinkAction(roomId, undefined, fd).catch(() => undefined);
    setSt((v) => ({ ...v, busy: false, copied: null, data: next?.link ? { link: next.link, expiresAt: new Date(Date.now() + (next.hours ?? 24) * 3600_000).toISOString() } : { error: next?.error ?? "No se pudo generar el enlace." } }));
  }
  return (
    <div className="mt-3 rounded-2xl border border-ink-100 bg-surface p-4 text-sm" data-testid="panel-enlace" role="region" aria-label="Enlace de la cita">
      <div className="flex items-start justify-between gap-3">
        <h2 className="flex items-center gap-2 font-medium text-ink-900">
          <Icon name="enlace" className="h-4 w-4" /> Enlace de la cita
        </h2>
        <button type="button" className="btn-ghost btn-sm tap" onClick={onClose} aria-label="Cerrar el enlace">
          Cerrar
        </button>
      </div>
      {st.loading && <p className="mt-2 text-ink-600">Cargando…</p>}
      {link && (
        <>
          <p className="mt-1 text-xs text-ink-600">Envíeselo al cliente si lo perdió. {d?.expiresAt && <>Válido hasta {new Date(d.expiresAt).toLocaleString("es-CR", { dateStyle: "medium", timeStyle: "short" })}.</>}</p>
          <input readOnly value={link} className="input mt-2 font-mono text-xs" aria-label="Enlace para el cliente" onFocus={(e) => e.currentTarget.select()} data-testid="enlace-en-llamada" />
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-secondary btn-sm tap inline-flex items-center gap-2"
              data-testid="copiar-enlace-llamada"
              onClick={async () => {
                const ok = await copyText(link);
                setSt((v) => ({ ...v, copied: ok ? "si" : "no" }));
              }}
            >
              <Icon name={st.copied === "si" ? "check" : "copiar"} className="h-4 w-4" />
              {st.copied === "si" ? "Copiado" : st.copied === "no" ? "No se pudo copiar" : "Copiar enlace"}
            </button>
            <a className="btn-secondary btn-sm tap inline-flex items-center gap-2" href={wa!} target="_blank" rel="noopener noreferrer">
              <Icon name="enviar" className="h-4 w-4" /> Enviar por WhatsApp
            </a>
          </div>
        </>
      )}
      {(d?.expired || d?.missing) && (
        <div className="mt-2">
          <p className="text-ink-700">{d.expired ? "El enlace venció o fue revocado." : "Esta cita se creó antes de que se pudiera volver a ver el enlace."} Puede generar uno nuevo de 24 horas.</p>
          <button type="button" className="btn-primary btn-sm tap mt-2 inline-flex items-center gap-2" onClick={() => void renew()} disabled={st.busy} data-testid="generar-enlace-llamada">
            <Icon name="refrescar" className="h-4 w-4" /> {st.busy ? "Generando…" : "Generar enlace nuevo"}
          </button>
        </div>
      )}
      {d?.error && (
        <p className="mt-2 text-red-700" role="alert">
          {d.error}
        </p>
      )}
      {link && (
        <button type="button" className="btn-ghost btn-sm tap mt-3 inline-flex items-center gap-2" onClick={() => void renew()} disabled={st.busy} title="El enlace anterior deja de funcionar">
          <Icon name="refrescar" className="h-4 w-4" /> {st.busy ? "Generando…" : "Generar enlace nuevo"}
        </button>
      )}
    </div>
  );
}


type SharePhase = "cargando" | "lista" | "error";

/**
 * Presentar el expediente al cliente: la abogada trabaja dentro de un marco con SOLO el expediente de esta cita, y lo que el
 * cliente ve es ese marco y nada más (el navegador captura solo ese elemento, no la pantalla). Si se abre otra cosa
 * (otro expediente, clientes, facturas…), el marco se oculta al instante y el cliente ve «Pantalla en pausa».
 */
function SharePanel({ ctl, sharing, remoteVer, onClose }: { ctl: CallController; sharing: boolean; remoteVer: number; onClose: () => void }) {
  const [phase, setPhase] = useState<SharePhase>("cargando");
  const [scope, setScope] = useState<ShareScope | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [reload, setReload] = useState(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLVideoElement>(null);
  const sharingRef = useRef(sharing);
  useEffect(() => {
    sharingRef.current = sharing;
  }, [sharing]);
  // La hoja va en la capa superior del navegador (si no la tiene, se muestra igual, a pantalla completa).
  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    try {
      el.showPopover();
    } catch {
      el.style.display = "block";
    }
    return () => {
      try {
        el.hidePopover();
      } catch {
        /* ya cerrada */
      }
    };
  }, []);
  // Vista pequeña del cliente mientras se presenta (la hoja tapa el video de la sala).
  useEffect(() => {
    const el = preview.current;
    if (el && el.srcObject !== ctl.remoteStream) el.srcObject = ctl.remoteStream;
  }, [ctl, remoteVer]);
  useEffect(() => {
    let live = true;
    void ctl.loadShareScope().then((sc) => {
      if (!live) return;
      if (sc) {
        setScope(sc);
        setPhase("lista");
      } else setPhase("error");
    });
    return () => {
      live = false;
      void ctl.stopShare();
    };
  }, [ctl]);

  // La guardia: nada fuera del expediente de la cita llega a mostrarse en el marco.
  useEffect(() => {
    if (!scope) return;
    const frame = frameRef.current;
    if (!frame) return;
    const origin = window.location.origin;
    let off = false;
    const block = (href: string, committed: boolean) => {
      if (off) return;
      frame.style.visibility = "hidden"; // al instante, antes de que se pinte
      if (committed) {
        try {
          frame.contentWindow?.location.replace("about:blank");
        } catch {
          frame.src = "about:blank";
        }
      }
      const where = blockedWhere(href, origin);
      setBlocked((cur) => cur ?? where);
      if (sharingRef.current) void ctl.reportShareBlocked(where);
    };
    const ok = (href: string) => isAllowedTarget(href, origin, scope);
    const marked = new WeakSet<Document>();
    const attach = () => {
      let win: Window | null = null;
      let doc: Document | null = null;
      try {
        win = frame.contentWindow;
        doc = frame.contentDocument;
        if (!win || !doc) return;
        if (!ok(win.location.href)) return block(win.location.href, true);
      } catch {
        return block("https://otro.sitio/", true); // otro origen: no se puede ni leer
      }
      if (marked.has(doc)) return;
      marked.add(doc);
      doc.addEventListener(
        "click",
        (e) => {
          const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
          if (!a) return;
          const t = a.target;
          if (t === "_blank") return; // otra pestaña: no es lo que se captura
          if (!ok(a.href) || t === "_top" || t === "_parent") {
            e.preventDefault();
            e.stopPropagation();
            block(a.href, false);
          }
        },
        true,
      );
      doc.addEventListener(
        "submit",
        (e) => {
          const f = e.target as HTMLFormElement;
          const action = f.getAttribute("action");
          if (action && !ok(f.action)) {
            e.preventDefault();
            e.stopPropagation();
            block(f.action, false);
          }
        },
        true,
      );
      const nav = (win as unknown as { navigation?: { addEventListener(t: string, f: (e: { destination: { url: string }; cancelable: boolean; preventDefault(): void }) => void): void } }).navigation;
      nav?.addEventListener("navigate", (e) => {
        if (ok(e.destination.url)) return;
        if (e.cancelable) e.preventDefault();
        block(e.destination.url, !e.cancelable);
      });
    };
    frame.addEventListener("load", attach);
    attach();
    // Red de seguridad: redirecciones y navegaciones que no pasan por un enlace.
    const timer = window.setInterval(() => {
      try {
        const href = frame.contentWindow?.location.href;
        if (href && !ok(href)) block(href, true);
      } catch {
        block("https://otro.sitio/", true);
      }
    }, 120);
    return () => {
      off = true;
      window.clearInterval(timer);
      frame.removeEventListener("load", attach);
    };
  }, [scope, ctl, reload]);

  async function start() {
    setError(null);
    setStarting(true);
    const el = stageRef.current;
    const r = el ? await ctl.startShare(el) : ({ ok: false, error: "No se pudo preparar la presentación." } as const);
    setStarting(false);
    if (!r.ok) setError(r.error);
  }

  return (
    // Hoja a pantalla completa en la «capa superior» del navegador: nada de la app (asistente, buscador, avisos…) puede quedar
    // encima del recuadro que se captura, y el recuadro siempre está entero a la vista.
    <div ref={sheetRef} popover="manual" className="fixed inset-0 m-0 h-dvh w-screen max-w-none overflow-hidden border-0 bg-surface p-0 text-ink-900" aria-label="Presentar el expediente" data-testid="panel-pantalla">
      <div className="flex h-full flex-col gap-2 p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="flex flex-wrap items-center gap-2 text-sm font-medium">
              <Icon name="pantalla" className="h-4 w-4" />
              Presentar el expediente{scope ? ` ${scope.number}` : ""}
              {sharing && (
                <span className="badge-green" data-testid="presentando-pantalla">
                  Presentando al cliente
                </span>
              )}
            </h2>
            <p className="mt-1 text-xs text-ink-600">
              {sharing
                ? "El cliente ve solo el recuadro blanco de abajo. Si abre otra sección de la app, la pantalla se pausa y el cliente no ve nada de eso."
                : "Trabaje aquí dentro con el expediente de esta cita. Al empezar, el navegador le pedirá compartir «Esta pestaña»; el cliente verá solo el recuadro."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <video ref={preview} autoPlay playsInline muted className="h-14 w-24 rounded-md bg-ink-900 object-cover" aria-label="Video del cliente" data-testid="vista-cliente" />
            {!sharing ? (
              <button type="button" className="btn-primary btn-sm tap inline-flex items-center gap-2" onClick={() => void start()} disabled={starting || phase !== "lista" || !!blocked} data-testid="empezar-pantalla">
                <Icon name="presentar" className="h-4 w-4" />
                {starting ? "Preparando…" : "Empezar a presentar"}
              </button>
            ) : (
              <button type="button" className="btn-secondary btn-sm tap" onClick={() => void ctl.stopShare()} data-testid="dejar-pantalla">
                Dejar de presentar
              </button>
            )}
            <button type="button" className="btn-ghost btn-sm tap" onClick={onClose} data-testid="cerrar-pantalla">
              Cerrar
            </button>
          </div>
        </div>
        {phase === "error" && (
          <p className="text-sm text-red-700" role="alert">
            No se pudo cargar el expediente de la cita.
          </p>
        )}
        {error && (
          <p className="rounded-md bg-red-50 p-2 text-sm text-red-800" role="alert" data-testid="error-pantalla">
            {error}
          </p>
        )}
        {blocked && (
          <div className="flex flex-wrap items-center gap-2 rounded-md bg-amber-50 p-2 text-sm text-amber-900" role="alert" data-testid="aviso-bloqueo">
            <span>
              Se pausó la pantalla: se intentó abrir {blocked}. {sharing ? "El cliente no lo vio." : "Aquí solo se muestra el expediente de esta cita."}
            </span>
            <button
              type="button"
              className="btn-secondary btn-sm tap"
              onClick={() => {
                setBlocked(null);
                setReload((n) => n + 1);
              }}
              data-testid="volver-expediente"
            >
              Volver al expediente
            </button>
          </div>
        )}
        {scope && !blocked && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Moverse por el expediente">
            <button
              type="button"
              className="btn-secondary btn-sm tap"
              onClick={() => {
                try {
                  frameRef.current?.contentWindow?.history.back();
                } catch {
                  /* el marco aún no cargó */
                }
              }}
              data-testid="expediente-atras"
            >
              ← Atrás
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm tap"
              onClick={() => {
                // Se reemplaza la pantalla del marco (no se suma otra al historial del navegador); si no se puede, se rehace el marco.
                try {
                  frameRef.current?.contentWindow?.location.replace(`/expedientes/${scope.matterId}?embed=1`);
                } catch {
                  setReload((n) => n + 1);
                }
              }}
              data-testid="expediente-inicio"
            >
              Volver al expediente
            </button>
          </div>
        )}
        <div ref={stageRef} className="relative min-h-0 flex-1 overflow-hidden rounded-xl border border-ink-200 bg-white" data-testid="escenario">
          {scope && !blocked && <iframe key={reload} ref={frameRef} title="Expediente que se presenta" src={`/expedientes/${scope.matterId}?embed=1`} className="h-full w-full bg-white" data-testid="marco-expediente" />}
          {scope && blocked && <iframe key={`b${reload}`} ref={frameRef} title="Pantalla en pausa" src="about:blank" className="hidden" />}
          {blocked && (
            <div className="absolute inset-0 grid place-items-center bg-ink-900 p-4 text-center text-white" data-testid="pantalla-pausada">
              <div>
                <p className="text-lg font-medium">Pantalla en pausa</p>
                <p className="mt-1 text-sm text-white/70">Un momento, enseguida continuamos.</p>
              </div>
            </div>
          )}
          {phase === "cargando" && <div className="grid h-full place-items-center text-sm text-ink-600">Cargando el expediente…</div>}
          {/* La captura solo envía imagen cuando algo cambia: un punto casi invisible que parpadea mantiene viva la imagen aunque el expediente esté quieto. */}
          <span aria-hidden="true" className="share-keepalive pointer-events-none absolute bottom-0 right-0 h-1 w-1" />
        </div>
      </div>
    </div>
  );
}

type Mirada = "ambos" | "cliente" | "yo";

export function VideoRoom({ roomId, side, title, firm, lawyerName, matterLabel, endHref, matterHref, initialNotes = "" }: VideoRoomProps) {
  const [ctl] = useState(() => new CallController(roomId, side, endHref));
  const snap = useSyncExternalStore(ctl.subscribe, ctl.getSnapshot, ctl.getSnapshot);
  const [name, setName] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [picking, setPicking] = useState(false);
  const [invite, setInvite] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [liveOpen, setLiveOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [sound, setSound] = useState(true);
  const [muting, setMuting] = useState(false);
  // Lo que el navegador sabe hacer no cambia; en el servidor se supone que no (así no hay diferencias al hidratar).
  const canShare = useSyncExternalStore(
    () => () => {},
    () => canShareHere(navigator, window as unknown as { RestrictionTarget?: unknown; CropTarget?: unknown }),
    () => false,
  );
  const [mirada, setMirada] = useState<Mirada>("ambos");
  // Forma de la imagen que llega (un teléfono en vertical es más alto que ancho): así no se recorta ni parece con zoom.
  const [remotePortrait, setRemotePortrait] = useState(false);
  const narrow = useNarrow();
  const [stageChoice, setStageChoice] = useState<boolean | null>(null);
  const stageBox = useRef<HTMLDivElement>(null);
  const lobbyVideo = useRef<HTMLVideoElement>(null);
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    void ctl.startMedia();
    return () => ctl.dispose();
  }, [ctl]);

  // Cada vez que cambian las pistas, se conectan al elemento de video correspondiente.
  useEffect(() => {
    for (const el of [lobbyVideo.current, localVideo.current]) if (el && el.srcObject !== ctl.localStream) el.srcObject = ctl.localStream;
  }, [ctl, snap.localVer, snap.phase]);
  useEffect(() => {
    const el = remoteVideo.current;
    if (el && el.srcObject !== ctl.remoteStream) {
      el.srcObject = ctl.remoteStream;
      void el.play().catch(() => {});
    }
  }, [ctl, snap.remoteVer, snap.phase]);

  // La abogada puede no estar mirando la pantalla: un pitido corto cuando el cliente entra.
  const guestHere = !!snap.view?.guestPresent;
  const wasHere = useRef(false);
  useEffect(() => {
    if (side === "host" && snap.phase === "room" && guestHere && !wasHere.current && sound) playBeep();
    wasHere.current = guestHere;
  }, [guestHere, side, snap.phase, sound]);

  // Un comentario nuevo del cliente: pitido corto (si la abogada tiene el sonido activo).
  const commentCount = snap.view?.comments?.length ?? 0;
  const seenComments = useRef<number | null>(null);
  useEffect(() => {
    if (side !== "host" || snap.phase !== "room") return;
    if (seenComments.current !== null && commentCount > seenComments.current && sound) playBeep();
    seenComments.current = commentCount;
  }, [commentCount, side, snap.phase, sound]);

  // Reloj de la pantalla (temporizador de la cita y de la grabación).
  useEffect(() => {
    if (snap.phase !== "room") return;
    const i = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(i);
  }, [snap.phase]);

  const { view, conn, phase, busy, notice, error } = snap;
  const consent = view?.consent ?? "ninguno";
  const sharingNow = side === "guest" && !!view?.sharing;
  // En teléfono el cliente recibe la presentación en pantalla completa (puede salir con el botón).
  const stageFull = sharingNow && (stageChoice ?? narrow);
  const portraitShape = remotePortrait && mirada !== "yo" && !sharingNow;
  const stageShape = portraitShape ? "aspect-[3/4] w-full max-w-[min(56vh,24rem)]" : "aspect-video";
  const clock = now + snap.skewMs;
  const recSecs = view?.recording ? (clock - new Date(view.recording.since).getTime()) / 1000 : 0;
  const callSecs = view?.startedAt ? (clock - new Date(view.startedAt).getTime()) / 1000 : 0;
  const text = consentText(firm, lawyerName);
  const otherName = side === "host" ? (view?.guestName ?? "el cliente") : lawyerName;
  const otherLabel = otherName === "el cliente" ? "Cliente" : otherName;
  const otherHere = side === "host" ? !!view?.guestPresent : !!view?.hostPresent;
  const recording = consent === "aceptado" || !!view?.recording;

  if (phase === "ended" || phase === "left") {
    return (
      <div className="card card-pad mx-auto max-w-xl text-center" data-testid="cita-terminada">
        <h2 className="font-serif text-xl font-semibold">{phase === "left" ? "Salió de la cita" : "La cita terminó"}</h2>
        <p className="mt-2 text-sm text-ink-600">{phase === "left" ? "Puede volver a entrar con el mismo enlace mientras siga vigente." : side === "host" ? "Se guardó una nota en el expediente." : "Gracias. Ya puede cerrar esta página."}</p>
        {side === "host" && endHref && (
          <Link href={endHref} className="btn-primary mt-4 inline-flex">
            Volver a las citas
          </Link>
        )}
        {phase === "left" && (
          <button
            className="btn-secondary mt-4"
            onClick={() => {
              window.location.reload();
            }}
          >
            Volver a entrar
          </button>
        )}
        {side === "host" && phase === "ended" && <EndCard roomId={roomId} />}
      </div>
    );
  }

  if (phase === "lobby") {
    return (
      <div className="mx-auto max-w-2xl" data-testid="cita-sala-espera">
        <p className="mb-4 text-ink-700">
          <strong>Revise su cámara y su micrófono.</strong> <span className="text-ink-500">{side === "guest" ? `Cuando entre, ${lawyerName} será avisada y lo atenderá en un momento. La sala es privada.` : "La sala es privada: solo usted y la otra persona de la cita."}</span>
        </p>
        <div className="relative overflow-hidden rounded-2xl bg-ink-900 shadow-lg">
          <video ref={lobbyVideo} autoPlay playsInline muted className="mx-auto aspect-[3/4] max-h-[70vh] w-full -scale-x-100 bg-black object-contain sm:aspect-video" aria-label="Vista previa de su cámara" data-testid="vista-previa" />
          <span className="absolute left-3 top-3 rounded-full bg-white/90 px-3 py-1 text-xs font-medium text-ink-800">Vista previa de su cámara</span>
          <div className="absolute inset-x-0 bottom-3 flex justify-center gap-2">
            <button type="button" onClick={() => ctl.toggleTrack("audio")} className={`btn-sm rounded-full px-4 ${snap.micOn ? "bg-white text-ink-900" : "bg-red-600 text-white"}`} aria-pressed={!snap.micOn}>
              {snap.micOn ? "Micrófono activo" : "Micrófono apagado"}
            </button>
            <button type="button" onClick={() => ctl.toggleTrack("video")} className={`btn-sm rounded-full px-4 ${snap.camOn ? "bg-white text-ink-900" : "bg-red-600 text-white"}`} aria-pressed={!snap.camOn}>
              {snap.camOn ? "Cámara activa" : "Cámara apagada"}
            </button>
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="label">Cámara</span>
            <select className="input" onChange={(e) => void ctl.switchDevice("video", e.target.value)} defaultValue="">
              <option value="" disabled>
                {snap.cams[0]?.label || "Cámara predeterminada"}
              </option>
              {snap.cams.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="label">Micrófono</span>
            <select className="input" onChange={(e) => void ctl.switchDevice("audio", e.target.value)} defaultValue="">
              <option value="" disabled>
                {snap.mics[0]?.label || "Micrófono predeterminado"}
              </option>
              {snap.mics.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <MicMeter stream={ctl.localStream} active={snap.micOn && snap.hasLocal} />
        {side === "guest" && (
          <label className="mt-4 block text-sm">
            <span className="label">Su nombre</span>
            <input className="input" name="guestName" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" placeholder="Para que el licenciado sepa quién se conecta" data-testid="nombre-cliente" />
          </label>
        )}
        {error && (
          <p className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert" data-testid="cita-error">
            {error}
          </p>
        )}
        {notice && !error && <p className="mt-4 text-sm text-ink-600">{notice.text}</p>}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button className="btn-primary px-6 py-3 text-base" onClick={() => void ctl.enter(name)} disabled={busy || !snap.hasLocal || (side === "guest" && name.trim().length < 2)} data-testid="entrar-sala">
            {busy ? "Entrando…" : "Entrar a la sala"}
          </button>
          {side === "guest" && name.trim().length < 2 && <span className="text-xs text-ink-500">Escriba su nombre para entrar.</span>}
          {!snap.hasLocal && !error && <span className="text-xs text-ink-500">Activando la cámara…</span>}
          {!snap.hasLocal && error && (
            <button className="btn-secondary" onClick={() => void ctl.startMedia()}>
              Reintentar
            </button>
          )}
        </div>
        <p className="mt-6 rounded-xl border border-ink-100 bg-surface p-4 text-sm text-ink-600">
          <strong className="text-ink-900">Sala privada.</strong> No necesita cuenta ni aplicación. La imagen y el sonido van directo entre su navegador y el de la otra persona. Solo se graba si usted lo acepta durante la cita.
        </p>
      </div>
    );
  }

  return (
    <div className={`mx-auto ${view?.presenting || view?.live || shareOpen ? "max-w-5xl" : "max-w-3xl"}`} data-testid="cita-sala" data-presenting={view?.presenting ? "si" : "no"} data-conn={conn} data-consent={consent} data-recording={view?.recording ? "si" : "no"} data-other={otherHere ? "si" : "no"}>
      <LeaveGuard active={phase === "room"} onHangUp={() => ctl.leave()} otherName={side === "host" ? (view?.guestName ?? "el cliente") : lawyerName} fallbackHref={side === "host" ? (endHref ?? "/") : "/cita"} />
      {/* Aviso permanente mientras se graba */}
      {recording && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-red-700 px-4 py-2 text-white" role="status" aria-live="polite" data-testid="aviso-grabando">
          <span className="flex items-center gap-2 font-medium">
            <span className="inline-block h-3 w-3 animate-pulse rounded-full bg-white" aria-hidden />
            {view?.recording ? `Grabando · ${formatDuration(recSecs)}` : "Permiso dado: la grabación empieza en un momento"}
          </span>
          {side === "guest" ? (
            <button className="rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-red-800" onClick={() => void ctl.consentAction("revocar")} disabled={busy} data-testid="detener-grabacion-cliente">
              Detener la grabación
            </button>
          ) : (
            <button className="rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-red-800" onClick={() => void ctl.stopRecordingByHost()} disabled={busy} data-testid="detener-grabacion">
              Detener la grabación
            </button>
          )}
        </div>
      )}

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
        <div>
          <div className="font-serif text-lg font-semibold text-ink-900">{title}</div>
          {matterLabel && <div className="text-ink-500">{matterLabel}</div>}
        </div>
        <div className="flex items-center gap-2">
          <span className={conn === "connected" ? "badge-green" : conn === "failed" ? "badge-red" : "badge-amber"} data-testid="estado-conexion">
            {conn === "connected" ? "Conectados" : conn === "failed" ? "Sin conexión" : otherHere ? "Conectando…" : `Esperando ${otherName === "el cliente" ? "al cliente" : "a " + otherName}…`}
          </span>
          {view?.startedAt && <span className="badge-gray">{formatDuration(callSecs)}</span>}
        </div>
      </div>

      {snap.weak && conn === "connected" && <WeakBanner who={side} camOn={snap.camOn} onCamOff={() => ctl.toggleTrack("video")} />}
      {snap.netErr && (
        <p className="mb-2 rounded-md bg-amber-50 p-2 text-sm text-amber-900" role="status">
          Se perdió la conexión con el servidor. Reintentando…
        </p>
      )}
      {otherHere && conn !== "connected" && (
        <details className="mb-2 rounded-md border border-ink-200 bg-white p-2 text-sm text-ink-700" data-testid="detalles-tecnicos">
          <summary className="cursor-pointer font-medium">Detalles técnicos de la conexión</summary>
          <div className="mt-2 space-y-1 font-mono text-xs" data-testid="diag">
            <div>Cámara: {snap.camSize ?? "sin cámara"} {snap.camSize && (Number(snap.camSize.split("×")[0]) > Number(snap.camSize.split("×")[1]) ? "(horizontal)" : "(vertical)")}</div>
            <div>Estado de red: {snap.diag.ice} · búsqueda: {snap.diag.gather} · negociación: {snap.diag.sig}</div>
            <div>Direcciones propias: directas {snap.diag.host}, por NAT {snap.diag.srflx}, relevo {snap.diag.relay}</div>
            <div>Direcciones recibidas de la otra persona: {snap.diag.remoteIn}</div>
            {snap.diag.turn && (
              <div data-testid="diag-relevo">
                Relevo: {snap.diag.turn === "probando" ? "probando…" : snap.diag.turn === "ok" ? "✓" : "✗"} {snap.diag.turnMsg}
              </div>
            )}
          </div>
          <button type="button" className="btn-secondary btn-sm tap mt-2" onClick={() => void ctl.testRelay()} disabled={snap.diag.turn === "probando"}>
            Probar el relevo
          </button>
        </details>
      )}
      {snap.gaveUp && (
        <p className="mb-2 rounded-md bg-red-50 p-3 text-sm text-red-800" role="alert">
          No se pudo conectar el video entre los dos navegadores. Pruebe con otra red (si uno está con datos móviles, que el otro use wifi, o los dos la misma wifi), cierre y vuelva a abrir el enlace, o use otro navegador.
        </p>
      )}

      <div className={`mx-auto mb-2 flex items-center justify-end gap-1 ${view?.presenting || view?.live || shareOpen ? "max-w-sm" : ""}`} role="group" aria-label="Qué quiere ver">
        <span className="mr-1 text-xs text-ink-600">Ver:</span>
        {(
          [
            ["cliente", "camara", otherLabel],
            ["ambos", "panel", "Ambos"],
            ["yo", "cuenta", "Yo"],
          ] as const
        ).map(([k, icon, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setMirada(k)}
            aria-pressed={mirada === k}
            data-testid={`ver-${k}`}
            className={`tap inline-flex max-w-[9rem] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium ${mirada === k ? "border-brand-600 bg-brand-50 text-brand-800" : "border-ink-200 bg-surface text-ink-700"}`}
          >
            <Icon name={icon} className="h-3.5 w-3.5" />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      <div
        ref={stageBox}
        className={
          stageFull
            ? "fixed inset-0 z-[60] h-dvh w-screen overflow-hidden bg-black"
            : `relative mx-auto overflow-hidden rounded-2xl bg-ink-900 shadow-lg ${stageShape} ${view?.presenting || view?.live || shareOpen ? "max-w-sm" : ""}`
        }
        data-testid="escena-video"
        data-full={stageFull ? "si" : "no"}
        data-forma={remotePortrait ? "vertical" : "horizontal"}
      >
        <video
          ref={remoteVideo}
          autoPlay
          playsInline
          onLoadedMetadata={(e) => setRemotePortrait(e.currentTarget.videoHeight > e.currentTarget.videoWidth)}
          onResize={(e) => setRemotePortrait(e.currentTarget.videoHeight > e.currentTarget.videoWidth)}
          className={mirada === "yo" ? "absolute bottom-3 right-3 aspect-[3/4] w-[26%] max-w-40 rounded-xl border-2 border-white object-cover shadow-md" : "absolute inset-0 h-full w-full bg-black object-contain"}
          data-testid="video-remoto"
          aria-label={`Video de ${otherName}`}
        />
        {sharingNow && (
          <button
            type="button"
            className="tap absolute right-3 top-3 z-10 rounded-full bg-white/90 px-3 py-1.5 text-xs font-medium text-ink-900"
            onClick={() => {
              const next = !stageFull;
              setStageChoice(next);
              nativeFullscreen(stageBox.current, next);
            }}
            aria-pressed={stageFull}
            data-testid="escena-pantalla-completa"
          >
            {stageFull ? "Salir de pantalla completa" : "Pantalla completa"}
          </button>
        )}
        {!snap.remoteHasVideo && mirada !== "yo" && (
          <div className="absolute inset-0 grid place-items-center bg-ink-900 text-center text-white">
            <div>
              <div className="text-lg font-medium">{otherHere ? (conn === "connected" ? `${otherLabel} no tiene la cámara activa` : "Conectando…") : `Esperando ${otherName === "el cliente" ? "al cliente" : "a " + otherName}…`}</div>
              {!otherHere && side === "host" && <div className="mt-1 text-sm text-white/70">Envíele el enlace de la cita si aún no lo hizo.</div>}
              {!otherHere && side === "guest" && <div className="mt-1 text-sm text-white/70">Ya se le avisó que usted está aquí. Lo atenderá en un momento.</div>}
            </div>
          </div>
        )}
        <span className="absolute bottom-3 left-3 rounded-full bg-white/90 px-3 py-1 text-xs font-medium text-ink-900">{mirada === "yo" ? "Usted" : side === "guest" && view?.sharing ? "Pantalla del expediente" : otherLabel}</span>
        <video
          ref={localVideo}
          autoPlay
          playsInline
          muted
          className={mirada === "cliente" ? "hidden" : mirada === "yo" ? "absolute inset-0 h-full w-full -scale-x-100 bg-black object-contain" : "absolute bottom-3 right-3 aspect-[3/4] w-[26%] max-w-40 -scale-x-100 rounded-xl border-2 border-white object-cover shadow-md"}
          data-testid="video-local"
          aria-label="Su cámara"
        />
      </div>

      {side === "host" && view?.comments && view.comments.length > 0 && <CommentsCard comments={view.comments} />}

      <div className="mt-3 flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-ink-100 bg-surface p-3">
        <button type="button" onClick={() => ctl.toggleTrack("audio")} className={`${snap.micOn ? "btn-secondary" : "btn-danger"} inline-flex items-center gap-2`} aria-pressed={!snap.micOn} data-testid="alternar-microfono">
          <Icon name={snap.micOn ? "micro" : "micro-off"} className="h-4 w-4" />
          {snap.micOn ? "Silenciar" : "Activar micrófono"}
        </button>
        <button type="button" onClick={() => ctl.toggleTrack("video")} className={`${snap.camOn ? "btn-secondary" : "btn-danger"} inline-flex items-center gap-2`} aria-pressed={!snap.camOn} data-testid="alternar-camara">
          <Icon name={snap.camOn ? "camara" : "camara-off"} className="h-4 w-4" />
          {snap.camOn ? "Apagar cámara" : "Encender cámara"}
        </button>
        {side === "host" && !recording && (
          <button
            type="button"
            className="btn-secondary inline-flex items-center gap-2"
            onClick={() => void ctl.consentAction("solicitar")}
            disabled={busy || !otherHere || consent === "solicitado" || conn !== "connected"}
            title={!otherHere ? "El cliente aún no está en la sala" : undefined}
            data-testid="pedir-permiso"
          >
            <Icon name="grabar" className="h-4 w-4" />
            {consent === "solicitado" ? "Esperando la respuesta del cliente…" : "Pedir permiso para grabar"}
          </button>
        )}
        {side === "host" && (
          <button
            type="button"
            className="btn-secondary inline-flex items-center gap-2"
            onClick={() => {
              setLiveOpen(false);
              if (view?.presenting) void ctl.stopPresenting();
              else setPicking((v) => !v);
            }}
            disabled={busy || !otherHere}
            title={!otherHere ? "El cliente aún no está en la sala" : undefined}
            aria-expanded={view?.presenting ? undefined : picking}
            data-testid="presentar-documento"
          >
            <Icon name="presentar" className="h-4 w-4" />
            {view?.presenting ? "Dejar de presentar" : "Presentar documento"}
          </button>
        )}
        {side === "host" && (
          <button
            type="button"
            className="btn-secondary inline-flex items-center gap-2"
            onClick={() => {
              setPicking(false);
              // En el teléfono el navegador no deja capturar la pantalla: se muestra una copia de solo lectura de lo que la abogada elija.
              if (!canShare) {
                setLiveOpen((v) => !v);
                return;
              }
              if (shareOpen) {
                setShareOpen(false);
              } else {
                if (view?.presenting) void ctl.stopPresenting();
                if (view?.live) void ctl.stopLive();
                setShareOpen(true);
              }
            }}
            disabled={busy || !otherHere}
            title={!otherHere ? "El cliente aún no está en la sala" : !canShare ? "Desde el teléfono se muestra al cliente una copia de solo lectura de las partes del expediente que elijas" : undefined}
            aria-expanded={canShare ? shareOpen : liveOpen}
            data-testid="presentar-expediente"
            data-modo={canShare ? "pantalla" : "vista"}
          >
            <Icon name="pantalla" className="h-4 w-4" />
            {snap.sharing || view?.live ? "Presentando el expediente" : "Presentar expediente"}
          </button>
        )}
        {side === "host" && (
          <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={() => setInvite((v) => !v)} aria-expanded={invite} data-testid="ver-enlace">
            <Icon name="enlace" className="h-4 w-4" />
            Enlace de la cita
          </button>
        )}
        {side === "host" && (
          <button
            type="button"
            className="btn-secondary inline-flex items-center gap-2"
            onClick={async () => {
              setMuting(true);
              await muteGuestAction(roomId).catch(() => {});
              setMuting(false);
            }}
            disabled={!otherHere || muting}
            title={!otherHere ? "El cliente aún no está en la sala" : "Apaga el micrófono del cliente; él puede volver a activarlo"}
            data-testid="silenciar-cliente"
          >
            <Icon name="micro-off" className="h-4 w-4" />
            Silenciar al cliente
          </button>
        )}
        {side === "host" && (
          <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={() => setNotesOpen((v) => !v)} aria-expanded={notesOpen} data-testid="abrir-notas">
            <Icon name="notas" className="h-4 w-4" />
            Notas
          </button>
        )}
        {snap.blurSupported && snap.camOn && (
          <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={() => void ctl.toggleBlur()} aria-pressed={snap.blurOn} data-testid="desenfocar-fondo">
            <Icon name="desenfoque" className="h-4 w-4" />
            {snap.blurOn ? "Fondo desenfocado" : "Desenfocar fondo"}
          </button>
        )}
        {side === "host" && (
          <button type="button" className="btn-ghost inline-flex items-center gap-2" onClick={() => setSound((v) => !v)} aria-pressed={sound} title="Pitido cuando el cliente entra" data-testid="aviso-sonoro">
            <Icon name={sound ? "sonido" : "sonido-off"} className="h-4 w-4" />
            {sound ? "Aviso sonoro" : "Sin aviso sonoro"}
          </button>
        )}
        {side === "host" && matterHref && (
          <a href={matterHref} target="_blank" rel="noopener" className="btn-secondary inline-flex items-center gap-2" data-testid="abrir-expediente" title="Se abre en otra pestaña: la llamada sigue">
            <Icon name="presentar" className="h-4 w-4" />
            Abrir el expediente
          </a>
        )}
        {side === "host" ? (
          <button
            type="button"
            className="btn-danger inline-flex items-center gap-2"
            onClick={() => {
              if (window.confirm("¿Terminar la cita? Si se está grabando, la grabación se guarda en el expediente.")) void ctl.endCall();
            }}
            disabled={busy}
            data-testid="terminar-cita"
          >
            <Icon name="colgar" className="h-4 w-4" />
            Terminar la cita
          </button>
        ) : (
          <button type="button" className="btn-danger inline-flex items-center gap-2" onClick={() => void ctl.leave()} disabled={busy} data-testid="salir-cita">
            <Icon name="colgar" className="h-4 w-4" />
            Salir
          </button>
        )}
      </div>

      {side === "host" && notesOpen && <NotesPanel roomId={roomId} initial={initialNotes} />}
      {side === "host" && invite && <InvitePanel roomId={roomId} clientHere={otherHere} onClose={() => setInvite(false)} />}
      {side === "host" && shareOpen && <SharePanel ctl={ctl} sharing={snap.sharing} remoteVer={snap.remoteVer} onClose={() => setShareOpen(false)} />}
      {side === "host" && liveOpen && !canShare && <LivePicker ctl={ctl} current={view?.live} onClose={() => setLiveOpen(false)} />}
      {view?.live && <LivePanel ctl={ctl} side={side} live={view.live} lawyerName={lawyerName} onChange={() => setLiveOpen(true)} />}
      {side === "host" && picking && !view?.presenting && <PresentPicker ctl={ctl} onClose={() => setPicking(false)} />}
      {view?.presenting && <PresentPanel ctl={ctl} roomId={roomId} side={side} presenting={view.presenting} lawyerName={lawyerName} />}
      {view?.sign && side === "host" && <SignHostBar roomId={roomId} sign={view.sign} />}
      {view?.sign && side === "guest" && <SignGuestPrompt roomId={roomId} peer={ctl.peerId} sign={view.sign} />}

      {side === "host" && consent === "rechazado" && !notice && (
        <p className="mt-3 rounded-md bg-ink-50 p-3 text-sm text-ink-700" role="status" data-testid="aviso-rechazo">
          El cliente no aceptó la grabación. La cita continúa sin grabar.
        </p>
      )}
      {notice && (
        <p className="mt-3 rounded-md bg-ink-50 p-3 text-sm text-ink-700" role="status" data-testid="aviso-cita">
          {notice.text}{" "}
          {notice.docId && (
            <Link href={`/documentos/${notice.docId}`} className="link" target="_blank">
              Ver la grabación
            </Link>
          )}
        </p>
      )}
      {error && (
        <p className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-800" role="alert">
          {error}
        </p>
      )}

      {/* El cliente decide: ventana con la explicación completa */}
      {side === "guest" && consent === "solicitado" && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink-900/60 p-4" role="dialog" aria-modal="true" aria-labelledby="consent-title" data-testid="consentimiento">
          <div className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl bg-surface p-6 shadow-xl">
            <h2 id="consent-title" className="font-serif text-xl font-semibold text-ink-900">
              {text.title}
            </h2>
            <div className="mt-3 space-y-2 text-sm text-ink-700">
              {text.paragraphs.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
              <button className="btn-primary flex-1 py-3" onClick={() => void ctl.consentAction("aceptar")} disabled={busy} data-testid="aceptar-grabacion">
                {text.accept}
              </button>
              <button className="btn-secondary flex-1 py-3" onClick={() => void ctl.consentAction("rechazar")} disabled={busy} data-testid="rechazar-grabacion" autoFocus>
                {text.reject}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
