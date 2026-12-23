"use client";

import { navigateGuarded } from "@/lib/call-guard";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { GO_KEYS, NEW_KEYS, isTypingTarget } from "@/lib/shortcuts-core";
import { quickAddItems } from "./quick-add";

/** Atajos de teclado globales (g + letra: ir a; n + letra: crear; ?: ver la lista). No actúan mientras se escribe en un campo. */
export function KeyboardShortcuts() {
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const [help, setHelp] = useState(false);
  const pending = useRef<"g" | "n" | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dlg = useRef<HTMLDialogElement>(null);
  const items = quickAddItems(pathname);

  useEffect(() => {
    const clear = () => {
      pending.current = null;
      if (timer.current) clearTimeout(timer.current);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      if (document.querySelector("dialog[open]") && !dlg.current?.open) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (e.key === "?") {
        e.preventDefault();
        clear();
        setHelp(true);
        return;
      }
      if (pending.current) {
        const mode = pending.current;
        clear();
        if (mode === "g") {
          const go = GO_KEYS[k];
          if (go) {
            e.preventDefault();
            navigateGuarded(router, go.href);
          }
        } else {
          const hit = quickAddItems(window.location.pathname).find((it) => NEW_KEYS[it.testid] === k);
          if (hit) {
            e.preventDefault();
            navigateGuarded(router, hit.href);
          }
        }
        return;
      }
      if (k === "g" || k === "n") {
        pending.current = k;
        timer.current = setTimeout(clear, 1500);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      clear();
    };
  }, [router]);

  useEffect(() => {
    const d = dlg.current;
    if (!d) return;
    if (help && !d.open) d.showModal();
    if (!help && d.open) d.close();
  }, [help]);

  return (
    <dialog ref={dlg} onClose={() => setHelp(false)} className="m-auto w-[min(92vw,34rem)] rounded-xl border border-ink-200 bg-white p-0 text-ink-900 shadow-xl backdrop:bg-black/40" aria-labelledby="atajos-titulo" data-testid="atajos">
      <div className="p-5">
        <div className="flex items-center justify-between">
          <h2 id="atajos-titulo" className="font-serif text-lg font-semibold">Atajos de teclado</h2>
          <button type="button" className="btn-ghost btn-sm" onClick={() => setHelp(false)}>Cerrar</button>
        </div>
        <p className="mt-1 text-sm text-ink-600">No funcionan mientras escribes en un campo.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <section aria-label="Ir a">
            <h3 className="text-sm font-semibold">Ir a: <kbd className="kbd">g</kbd> y…</h3>
            <ul className="mt-1 space-y-1 text-sm">
              {Object.entries(GO_KEYS).map(([k, v]) => (
                <li key={k} className="flex justify-between gap-2"><span>{v.label}</span><kbd className="kbd">{k}</kbd></li>
              ))}
            </ul>
          </section>
          <section aria-label="Crear">
            <h3 className="text-sm font-semibold">Crear: <kbd className="kbd">n</kbd> y…</h3>
            <ul className="mt-1 space-y-1 text-sm">
              {items.map((it) => (
                <li key={it.testid} className="flex justify-between gap-2"><span>{it.label}</span><kbd className="kbd">{NEW_KEYS[it.testid]}</kbd></li>
              ))}
            </ul>
          </section>
        </div>
        <p className="mt-4 text-xs text-ink-600"><kbd className="kbd">Ctrl</kbd> + <kbd className="kbd">K</kbd> busca en todo. <kbd className="kbd">?</kbd> abre esta lista.</p>
      </div>
    </dialog>
  );
}
