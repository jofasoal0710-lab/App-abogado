"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { STAGES } from "@/lib/stages";
import { setStageAction } from "./actions";

export type BoardCard = { id: number; number: string; title: string; client: string; area: string; stage: string | null; next: string | null };

/** Tablero por etapa: arrastra una tarjeta a otra columna, o usa el selector de la tarjeta (teclado y teléfono). */
export function StageBoard({ cards }: { cards: BoardCard[] }) {
  const [items, setItems] = useState(cards);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [, start] = useTransition();
  const cols = [{ key: "", label: "Sin etapa" }, ...STAGES.map((s) => ({ key: s.key as string, label: s.label }))];

  function move(id: number, stage: string) {
    const prev = items;
    if (prev.find((c) => c.id === id)?.stage === (stage || null)) return;
    setError(null);
    setItems((cur) => cur.map((c) => (c.id === id ? { ...c, stage: stage || null } : c)));
    start(async () => {
      const r = await setStageAction(id, stage);
      if ("error" in r) {
        setItems(prev);
        setError(r.error);
      }
    });
  }

  return (
    <div>
      {error && <p className="alert-error mb-3" role="alert">{error}</p>}
      <div className="flex gap-3 overflow-x-auto pb-3" data-testid="tablero">
        {cols.map((col) => {
          const list = items.filter((c) => (c.stage ?? "") === col.key);
          return (
            <section
              key={col.key || "none"}
              aria-label={`${col.label}, ${list.length} expedientes`}
              data-testid={`col-${col.key || "ninguna"}`}
              onDragOver={(e) => { e.preventDefault(); setOver(col.key); }}
              onDragLeave={() => setOver((o) => (o === col.key ? null : o))}
              onDrop={(e) => { e.preventDefault(); setOver(null); const id = Number(e.dataTransfer.getData("text/plain")); if (Number.isInteger(id)) move(id, col.key); }}
              className={`w-64 shrink-0 rounded-lg border p-2 ${over === col.key ? "border-brand-500 bg-brand-50" : "border-ink-200 bg-ink-50"}`}
            >
              <h2 className="mb-2 flex items-baseline justify-between px-1 text-sm font-semibold text-ink-900">
                {col.label}
                <span className="text-xs font-normal text-ink-600">{list.length}</span>
              </h2>
              <ul className="space-y-2">
                {list.map((c) => (
                  <li
                    key={c.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData("text/plain", String(c.id))}
                    className="card cursor-grab p-3 text-sm active:cursor-grabbing"
                    data-testid="tarjeta"
                    data-id={c.id}
                  >
                    <Link href={`/expedientes/${c.id}`} className="link whitespace-nowrap font-medium">{c.number}</Link>
                    <p className="mt-0.5 break-words text-ink-900">{c.title}</p>
                    <p className="text-xs text-ink-600">{c.client} · {c.area}</p>
                    {c.next && <p className="mt-1 text-xs text-ink-700">Próximo plazo: {c.next}</p>}
                    <label className="relative mt-2 block text-xs text-ink-600">
                      <span className="sr-only">Etapa de {c.number}</span>
                      <select className="input mt-1 w-full py-1 text-xs" value={c.stage ?? ""} onChange={(e) => move(c.id, e.target.value)} data-testid="etapa-select" aria-label={`Etapa de ${c.number}`}>
                        {cols.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                      </select>
                    </label>
                  </li>
                ))}
                {list.length === 0 && <li className="px-1 py-3 text-xs text-ink-600">Nada aquí.</li>}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
