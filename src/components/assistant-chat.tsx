"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { answerAsKindAction, askAssistantAction, executeAssistantAction, rateAnswerAction } from "@/app/(app)/asistente/actions";
import { LEARNABLE, LEARNABLE_KINDS, type LearnableKind } from "@/lib/assistant-learning";
import type { AssistantAnswer } from "@/lib/assistant";
import type { ChatContext, Proposal } from "@/lib/assistant-exec";
import { URGENCY } from "@/lib/deadlines";

type Message =
  | ({ from: "yo" } & { text: string })
  | ({ from: "asistente"; done?: boolean; question?: string; rated?: "si" | "no" | "corregido" } & AssistantAnswer);

const START: Message = {
  from: "asistente",
  text: "Hola. Pregúntame por expedientes, clientes, cobros y plazos, o una duda jurídica. También puedo HACER cosas por ti: crear tareas y plazos, agendar audiencias, registrar horas, manejar el cronómetro, añadir notas o cambiar el estado de un expediente (siempre te pido confirmación).",
  suggestions: ["Resumen", "Mis tareas", "Crea una tarea para mañana: revisar contrato", "Plazos de esta semana", "¿Cuánto tengo para apelar una sentencia?"],
};

/** Tarjeta para confirmar una acción: muestra lo entendido y deja corregir cada dato antes de ejecutar. */
function ProposalCard({ proposal, disabled, onConfirm, onCancel }: { proposal: Proposal; disabled: boolean; onConfirm: (cmd: Record<string, string>) => void; onCancel: () => void }) {
  const [cmd, setCmd] = useState<Record<string, string>>(proposal.cmd);
  const set = (k: string, v: string) => setCmd((c) => ({ ...c, [k]: v }));
  const missing = proposal.fields.filter((f) => f.required && !(cmd[f.name] ?? "").trim());
  return (
    <form
      className="mt-2 space-y-2 rounded-xl border border-brand-200 bg-brand-50/60 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!missing.length) onConfirm(cmd);
      }}
      aria-label={proposal.summary}
    >
      <p className="text-xs text-ink-600">
        <span className="font-semibold text-ink-800">Entendí:</span> {proposal.understood.join(" · ")}
      </p>
      {proposal.fields.map((f) => (
        <label key={f.name} className={f.kind === "checkbox" ? "flex items-center gap-2 text-xs font-medium text-ink-700" : "block"}>
          {f.kind !== "checkbox" && <span className="mb-0.5 block text-xs font-medium text-ink-700">{f.label}</span>}
          {f.kind === "select" ? (
            <select className="input py-1.5 text-sm" name={f.name} value={cmd[f.name] ?? ""} onChange={(e) => set(f.name, e.target.value)}>
              {(f.options ?? []).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          ) : f.kind === "textarea" ? (
            <textarea className="input min-h-16 py-1.5 text-sm" name={f.name} value={cmd[f.name] ?? ""} onChange={(e) => set(f.name, e.target.value)} />
          ) : f.kind === "checkbox" ? (
            <>
              <input type="checkbox" name={f.name} checked={cmd[f.name] === "on"} onChange={(e) => set(f.name, e.target.checked ? "on" : "")} />
              {f.label}
            </>
          ) : (
            <input
              className="input py-1.5 text-sm"
              name={f.name}
              type={f.kind === "date" ? "date" : f.kind === "time" ? "time" : "text"}
              placeholder={f.kind === "duration" ? "1:30" : undefined}
              value={cmd[f.name] ?? ""}
              onChange={(e) => set(f.name, e.target.value)}
            />
          )}
        </label>
      ))}
      <div className="flex flex-wrap gap-2 pt-1">
        <button type="submit" className="btn-primary btn-sm" disabled={disabled || missing.length > 0} title={missing.length ? `Falta: ${missing.map((f) => f.label).join(", ")}` : undefined}>
          {proposal.confirmLabel}
        </button>
        <button type="button" className="btn-secondary btn-sm" onClick={onCancel} disabled={disabled}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

/** Burbuja de chat del asistente: abajo a la derecha en todas las pantallas. */
const STORE_KEY = "asistente:conversacion";

export function AssistantChat() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([START]);
  const [input, setInput] = useState("");
  const [pending, startTransition] = useTransition();
  // El expediente del que se está hablando («crea una tarea en ese expediente»).
  const [context, setContext] = useState<ChatContext>({});
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // La conversación se conserva al recargar la página (solo en esta pestaña; se borra al cerrarla o con «Nueva»).
  const [restored, setRestored] = useState(false);
  /* Leer el almacenamiento del navegador solo se puede hacer después de hidratar (si no, el servidor y el cliente no coinciden). */
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(STORE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { messages?: Message[]; context?: ChatContext; open?: boolean };
        if (Array.isArray(saved.messages) && saved.messages.length > 0 && saved.messages.every((m) => m && (m.from === "yo" || m.from === "asistente"))) setMessages(saved.messages);
        if (saved.context && typeof saved.context === "object") setContext(saved.context);
        if (saved.open) setOpen(true);
      }
    } catch {
      /* sin almacenamiento: el chat funciona igual */
    }
    setRestored(true);
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!restored) return;
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify({ messages: messages.slice(-40), context, open }));
    } catch {
      /* lleno o bloqueado: no pasa nada */
    }
  }, [messages, context, open, restored]);
  function newConversation() {
    setMessages([START]);
    setContext({});
    try {
      sessionStorage.removeItem(STORE_KEY);
    } catch {
      /* nada */
    }
  }

  // En el móvil el botón se aparta mientras se baja por la página (no tapa lo que se está leyendo) y
  // vuelve al subir o al dejar de desplazarse un momento.
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      if (window.innerWidth >= 640) return setHidden(false);
      const y = window.scrollY;
      if (y > last + 4 && y > 80) setHidden(true);
      else if (y < last - 4) setHidden(false);
      last = y;
      clearTimeout(timer);
      timer = setTimeout(() => setHidden(false), 1200);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, pending]);
  useEffect(() => {
    if (open) inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function ask(question: string) {
    const q = question.trim();
    if (!q || pending) return;
    setMessages((m) => [...m, { from: "yo", text: q }]);
    setInput("");
    startTransition(async () => {
      const res = await askAssistantAction(q, context);
      if (res.context) setContext(res.context);
      setMessages((m) => [...m, { from: "asistente", ...res, question: q }]);
    });
  }

  /** 👍 / 👎: se guarda la valoración; con 👎 se pregunta qué se buscaba. */
  function rate(index: number, helpful: boolean) {
    const msg = messages[index];
    if (msg.from !== "asistente" || !msg.meta) return;
    setMessages((m) => m.map((x, i) => (i === index ? { ...x, rated: helpful ? "si" : "no" } : x)));
    void rateAnswerAction(msg.question ?? "", msg.meta.kind, msg.meta.via, helpful);
  }

  /** «Buscaba esto otro»: responde de nuevo con ese tipo de pregunta y el asistente lo aprende. */
  function correct(index: number, kind: LearnableKind) {
    const msg = messages[index];
    if (msg.from !== "asistente" || !msg.question || pending) return;
    const q = msg.question;
    setMessages((m) => [...m.map((x, i) => (i === index ? { ...x, rated: "corregido" as const, choices: undefined } : x)), { from: "yo", text: `Buscaba: ${LEARNABLE[kind]}` }]);
    startTransition(async () => {
      const res = await answerAsKindAction(q, kind, context);
      if (res.context) setContext(res.context);
      setMessages((m) => [...m, { from: "asistente", ...res, question: q, rated: "corregido" }]);
    });
  }

  function confirm(index: number, cmd: Record<string, string>) {
    startTransition(async () => {
      const res = await executeAssistantAction(cmd);
      if (res.context) setContext(res.context);
      setMessages((m) => [...m.map((x, i) => (i === index ? { ...x, done: true } : x)), { from: "asistente", ...res }]);
    });
  }
  function cancel(index: number) {
    setMessages((m) => [...m.map((x, i) => (i === index ? { ...x, done: true } : x)), { from: "asistente", text: "Cancelado: no he cambiado nada." }]);
  }

  return (
    <div
      className={`no-print fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom))] right-3 z-40 flex flex-col items-end gap-3 transition-transform duration-200 sm:bottom-6 sm:right-6 ${hidden && !open ? "translate-y-24" : ""}`}
      data-assistant-launcher
    >
      {open && (
        <section
          role="dialog"
          aria-label="Asistente del despacho"
          className="pop-enter flex h-[min(38rem,calc(100dvh-7rem))] w-[min(26rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-ink-200 bg-surface shadow-2xl shadow-brand-900/20"
        >
          <header className="flex items-center justify-between bg-brand-700 px-4 py-3 text-white">
            <div>
              <p className="font-serif text-base font-semibold">Asistente</p>
              <p className="text-xs text-white/80">{context.matterNumber ? `Hablando de ${context.matterNumber}` : "Consultas, cálculos y acciones"}</p>
            </div>
            <div className="flex items-center gap-1">
              {messages.length > 1 && (
                <button onClick={newConversation} className="rounded-md px-2 py-1 text-xs font-medium text-white/80 hover:bg-white/10 hover:text-white" data-testid="chat-nueva">
                  Nueva
                </button>
              )}
            <button onClick={() => setOpen(false)} className="rounded-md p-2 text-white/80 hover:bg-white/10 hover:text-white" aria-label="Cerrar el asistente">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
            </div>
          </header>

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto bg-ink-50 px-3 py-4" aria-live="polite">
            {messages.map((m, i) =>
              m.from === "yo" ? (
                <p key={i} className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-brand-600 px-3.5 py-2 text-sm text-white">
                  {m.text}
                </p>
              ) : (
                <div key={i} className="max-w-[92%] space-y-2">
                  <div className="rounded-2xl rounded-bl-sm border border-ink-200 bg-surface px-3.5 py-2.5 text-sm text-ink-800">
                    <p className="whitespace-pre-line">{m.text}</p>
                    {m.proposal && !m.done && <ProposalCard proposal={m.proposal} disabled={pending} onConfirm={(cmd) => confirm(i, cmd)} onCancel={() => cancel(i)} />}
                    {m.proposal && m.done && <p className="mt-1 text-xs text-ink-500">({m.proposal.summary})</p>}
                    {m.items && m.items.length > 0 && (
                      <ul className="mt-2 divide-y divide-ink-100">
                        {m.items.map((it, j) => (
                          <li key={j} className="py-1.5">
                            {it.urgency && (
                              <span className={`mr-1.5 inline-block h-2 w-2 rounded-full align-middle ${URGENCY[it.urgency].dot}`} aria-hidden="true" />
                            )}
                            {it.href ? (
                              <Link href={it.href} className="link" onClick={() => setOpen(false)}>
                                {it.label}
                              </Link>
                            ) : (
                              <span className="font-medium text-ink-700">{it.label}</span>
                            )}
                            {it.detail && (
                              <span className={`block text-xs ${it.urgency === "vencido" || it.urgency === "hoy" ? "font-medium text-red-700" : "text-ink-500"}`}>
                                {it.urgency === "vencido" || it.urgency === "hoy" ? `${URGENCY[it.urgency].label} · ` : ""}
                                {it.detail}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  {m.choices && m.choices.length > 0 && i === messages.length - 1 && !m.rated && (
                    <div className="space-y-1" data-testid="asistente-opciones">
                      <p className="text-xs text-ink-600">¿Buscabas alguna de estas cosas? Elige una y lo aprenderé.</p>
                      <div className="flex flex-wrap gap-1.5">
                        {m.choices.map((c) => (
                          <button key={c.kind} onClick={() => correct(i, c.kind)} className="rounded-full border border-brand-300 bg-brand-50 px-3 py-1.5 text-xs font-medium text-brand-800 hover:bg-brand-100">
                            {c.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {m.meta && i === messages.length - 1 && !pending && (
                    <div className="text-xs text-ink-600" data-testid="asistente-valorar">
                      {m.rated === "si" ? (
                        <p>Gracias. Lo tendré en cuenta.</p>
                      ) : m.rated === "corregido" ? (
                        <p>Aprendido: la próxima vez responderé así a esa pregunta.</p>
                      ) : m.rated === "no" ? (
                        <div className="space-y-1" data-testid="asistente-que-buscabas">
                          <p>¿Qué buscabas? Lo recordaré para la próxima vez.</p>
                          <div className="flex flex-wrap gap-1.5">
                            {LEARNABLE_KINDS.filter((k) => k !== m.meta?.kind).map((k) => (
                              <button key={k} onClick={() => correct(i, k)} className="rounded-full border border-ink-200 bg-surface px-2.5 py-1 font-medium text-ink-700 hover:bg-ink-100">
                                {LEARNABLE[k]}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <p className="flex items-center gap-1">
                          ¿Te sirvió?
                          <button onClick={() => rate(i, true)} className="rounded-md px-1.5 py-0.5 text-base hover:bg-ink-100" aria-label="Sí, me sirvió" title="Me sirvió">
                            👍
                          </button>
                          <button onClick={() => rate(i, false)} className="rounded-md px-1.5 py-0.5 text-base hover:bg-ink-100" aria-label="No, buscaba otra cosa" title="No era eso">
                            👎
                          </button>
                        </p>
                      )}
                    </div>
                  )}
                  {m.suggestions && i === messages.length - 1 && (
                    <div className="flex flex-wrap gap-1.5">
                      {m.suggestions.map((s) => (
                        <button key={s} onClick={() => ask(s)} className="rounded-full border border-brand-200 bg-surface px-3 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-50">
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ),
            )}
            {pending && <p className="text-xs text-ink-500">Buscando…</p>}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
            className="flex gap-2 border-t border-ink-200 bg-surface p-3"
          >
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={500}
              className="input"
              placeholder="Escribe tu pregunta…"
              aria-label="Pregunta para el asistente"
            />
            <button className="btn-primary shrink-0" disabled={pending || !input.trim()}>
              Enviar
            </button>
          </form>
        </section>
      )}
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={open ? "Cerrar el asistente" : "Abrir el asistente"}
        data-tour="asistente"
        className="flex h-12 w-12 items-center justify-center gap-2 rounded-full bg-brand-600 text-sm font-semibold sm:h-14 sm:w-auto sm:px-5 text-white shadow-lg shadow-brand-900/30 transition-[background-color,transform] duration-150 hover:bg-brand-700 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.5A8 8 0 1 1 21 12Z" />
          <path d="M8.5 11h.01M12 11h.01M15.5 11h.01" />
        </svg>
        <span className="max-sm:sr-only">Asistente</span>
      </button>
    </div>
  );
}
