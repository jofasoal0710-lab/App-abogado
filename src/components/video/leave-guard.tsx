"use client";

import { useEffect, useRef, useState } from "react";
import { LEAVE_REQUEST_EVENT, leavesRoom } from "@/lib/call-guard";

type Pending = { kind: "back" } | { kind: "link"; href: string };

/**
 * Evita colgar la llamada sin querer. Mientras la persona está en la sala:
 *  · cerrar la pestaña, recargar o ir a otro sitio muestra el aviso del navegador;
 *  · la tecla «atrás» (o el botón atrás del teléfono) no sale: pregunta;
 *  · un enlace del menú, un atajo de teclado o el buscador que lleven a otra pantalla preguntan, y ofrecen abrirla
 *    en una pestaña nueva para no perder la llamada.
 * «Colgar» cierra la llamada para esa persona (no termina la cita: puede volver a entrar con el mismo enlace).
 */
export function LeaveGuard({
  active,
  onHangUp,
  otherName,
  fallbackHref,
}: {
  active: boolean;
  onHangUp: () => Promise<void>;
  otherName: string;
  fallbackHref: string;
}) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [leaving, setLeaving] = useState(false);
  const armed = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  const stay = useRef<HTMLButtonElement>(null);
  const hangUpRef = useRef(onHangUp);
  useEffect(() => {
    hangUpRef.current = onHangUp;
  }, [onHangUp]);

  useEffect(() => {
    if (!active) return;
    armed.current = true;
    document.documentElement.dataset.inCall = "1";
    // Una entrada extra en el historial: «atrás» se la come en vez de salir de la sala.
    history.pushState({ callGuard: 1 }, "", location.href);
    const onPop = () => {
      if (!armed.current) return;
      history.pushState({ callGuard: 1 }, "", location.href);
      setPending({ kind: "back" });
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!armed.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    const onClick = (e: MouseEvent) => {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      )
        return;
      const a = (e.target as Element | null)?.closest?.(
        "a[href]",
      ) as HTMLAnchorElement | null;
      if (!a) return;
      const href = leavesRoom(a, {
        origin: location.origin,
        pathname: location.pathname,
        search: location.search,
      });
      if (!href) return;
      e.preventDefault();
      e.stopPropagation();
      setPending({ kind: "link", href });
    };
    const onRequest = (e: Event) => {
      const href = (e as CustomEvent<{ href?: string }>).detail?.href;
      if (typeof href === "string" && href.startsWith("/"))
        setPending({ kind: "link", href });
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    window.addEventListener(LEAVE_REQUEST_EVENT, onRequest);
    return () => {
      armed.current = false;
      delete document.documentElement.dataset.inCall;
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener(LEAVE_REQUEST_EVENT, onRequest);
    };
  }, [active]);

  // La pregunta va en la capa superior del navegador: así queda encima de la hoja de presentación, que también lo está.
  useEffect(() => {
    const el = box.current;
    if (!pending || !el) return;
    try {
      el.showPopover();
    } catch {
      el.style.display = "block";
    }
    stay.current?.focus();
    return () => {
      try {
        el.hidePopover();
      } catch {
        /* ya cerrada */
      }
    };
  }, [pending]);

  if (!active && !pending) return null;
  const close = () => setPending(null);
  async function hangUp() {
    if (!pending) return;
    setLeaving(true);
    armed.current = false;
    await hangUpRef.current().catch(() => {});
    const p = pending;
    setLeaving(false);
    setPending(null);
    if (p.kind === "link") window.location.assign(p.href);
    else {
      // La entrada extra y la sala: dos pasos atrás. Si no hay página anterior (la sala se abrió en una pestaña nueva), se va al punto de partida.
      history.go(-2);
      window.setTimeout(() => window.location.assign(fallbackHref), 600);
    }
  }

  return (
    <div
      ref={box}
      popover="manual"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="colgar-titulo"
      aria-describedby="colgar-texto"
      data-testid="confirmar-colgar"
      className="fixed inset-0 m-0 h-dvh w-screen max-w-none overflow-hidden border-0 bg-ink-900/60 p-0"
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
    >
      {pending && (
        <div className="grid h-full place-items-center p-4">
          <div className="card card-pad w-full max-w-md bg-surface shadow-xl">
            <h2 id="colgar-titulo" className="font-serif text-xl font-semibold">
              ¿Colgar la llamada?
            </h2>
            <p id="colgar-texto" className="mt-2 text-sm text-ink-700">
              {pending.kind === "link"
                ? `Esa pantalla está fuera de la cita. Si sigue en esta pestaña, la llamada se desconecta y ${otherName} deja de verle.`
                : `Si sale de esta pantalla, la llamada se desconecta y ${otherName} deja de verle.`}{" "}
              Puede volver a entrar a la cita con el mismo enlace.
            </p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row-reverse">
              <button
                ref={stay}
                type="button"
                className="btn-primary flex-1"
                onClick={close}
                data-testid="seguir-llamada"
              >
                Seguir en la llamada
              </button>
              {pending.kind === "link" && (
                <button
                  type="button"
                  className="btn-secondary flex-1"
                  onClick={() => {
                    window.open(pending.href, "_blank", "noopener");
                    close();
                  }}
                  data-testid="abrir-otra-pestana"
                >
                  Abrir en otra pestaña
                </button>
              )}
              <button
                type="button"
                className="btn-danger flex-1"
                onClick={() => void hangUp()}
                disabled={leaving}
                data-testid="colgar-y-salir"
              >
                {leaving ? "Colgando…" : "Colgar y salir"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
