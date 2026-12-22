"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { appendDictation } from "@/lib/dictation-core";
import { Icon } from "./icons";

type Rec = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};
type RecCtor = new () => Rec;
const ctor = (): RecCtor | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

const SEEN = "dictado_aviso_visto";

/**
 * Botón de micrófono: dicta dentro de un campo de texto (por su id). Usa el reconocimiento de voz del navegador;
 * en Chrome y Edge el audio lo procesa el proveedor del navegador, por eso se avisa la primera vez.
 * Si el navegador no lo ofrece (p. ej. Firefox), el botón no aparece.
 */
const noopSubscribe = () => () => undefined;

export function DictationButton({ targetId, label = "Dictar" }: { targetId: string; label?: string }) {
  // El navegador no cambia mientras la página está abierta: se lee una vez (en el servidor, «no disponible»).
  const supported = useSyncExternalStore(noopSubscribe, () => ctor() !== null, () => false);
  const [on, setOn] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const recRef = useRef<Rec | null>(null);

  useEffect(() => () => recRef.current?.stop(), []);

  function put(text: string) {
    const el = document.getElementById(targetId) as HTMLInputElement | HTMLTextAreaElement | null;
    if (!el) return;
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    setter?.call(el, appendDictation(el.value, text));
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function start() {
    const C = ctor();
    if (!C) return;
    try {
      if (!localStorage.getItem(SEEN)) {
        if (!window.confirm("El dictado lo procesa tu navegador: en Chrome y Edge, el audio se envía a sus servidores para convertirlo en texto. No lo uses para datos muy delicados. ¿Continuar?")) return;
        localStorage.setItem(SEEN, "1");
      }
    } catch {
      /* sin almacenamiento: se pregunta cada vez */
    }
    const rec = new C();
    rec.lang = "es-CR";
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) put(e.results[i][0].transcript);
    };
    rec.onerror = (e) => {
      setMsg(e.error === "not-allowed" || e.error === "service-not-allowed" ? "Permite el micrófono en el navegador para dictar." : e.error === "no-speech" ? "No se escuchó nada." : "No se pudo dictar. Intenta de nuevo.");
      setOn(false);
    };
    rec.onend = () => setOn(false);
    recRef.current = rec;
    setMsg(null);
    try {
      rec.start();
      setOn(true);
    } catch {
      setMsg("No se pudo iniciar el micrófono.");
    }
  }

  if (!supported) return null;
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" className={`btn-secondary btn-sm inline-flex items-center gap-1.5 ${on ? "ring-2 ring-red-500" : ""}`} onClick={() => (on ? recRef.current?.stop() : start())} aria-pressed={on} data-testid="dictar">
        <Icon name="micro" className="h-4 w-4" />
        {on ? "Detener dictado" : label}
      </button>
      <span className="text-xs text-ink-600" role="status" aria-live="polite">{on ? "Escuchando…" : msg}</span>
    </span>
  );
}
