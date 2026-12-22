"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

type C = { kind: string; text: string; href: string | null; restricted: boolean };

/**
 * Aviso de posible conflicto de intereses mientras se escribe. Escucha los campos del formulario donde está
 * (por nombre) y consulta al servidor; solo avisa, no impide guardar.
 */
export function ConflictHint({ fields, exclude }: { fields: { nombre?: string; cedula?: string; contraparte?: string }; exclude?: { cliente?: number; expediente?: number; clienteDelCaso?: number } }) {
  const root = useRef<HTMLDivElement>(null);
  const [list, setList] = useState<C[]>([]);
  useEffect(() => {
    const form = root.current?.closest("form");
    if (!form) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let ctl: AbortController | undefined;
    const val = (n?: string) => (n ? ((form.elements.namedItem(n) as HTMLInputElement | null)?.value ?? "") : "");
    const run = () => {
      ctl?.abort();
      ctl = new AbortController();
      const p = new URLSearchParams();
      if (fields.nombre) p.set("nombre", val(fields.nombre));
      if (fields.cedula) p.set("cedula", val(fields.cedula));
      if (fields.contraparte) p.set("contraparte", val(fields.contraparte));
      if (exclude?.cliente) p.set("cliente", String(exclude.cliente));
      if (exclude?.expediente) p.set("expediente", String(exclude.expediente));
      const own = fields.contraparte ? (form.elements.namedItem("clientId") as HTMLInputElement | null)?.value : undefined;
      if (own) p.set("clienteDelCaso", own);
      fetch(`/api/conflictos?${p}`, { signal: ctl.signal, credentials: "same-origin" })
        .then((r) => (r.ok ? r.json() : { conflicts: [] }))
        .then((d: { conflicts: C[] }) => setList(d.conflicts ?? []))
        .catch(() => undefined);
    };
    const onInput = (e: Event) => {
      const n = (e.target as HTMLInputElement).name;
      if (n !== fields.nombre && n !== fields.cedula && n !== fields.contraparte) return;
      clearTimeout(timer);
      timer = setTimeout(run, 500);
    };
    form.addEventListener("input", onInput);
    run();
    return () => {
      form.removeEventListener("input", onInput);
      clearTimeout(timer);
      ctl?.abort();
    };
  }, [fields.nombre, fields.cedula, fields.contraparte, exclude?.cliente, exclude?.expediente]);
  return (
    <div ref={root} aria-live="polite">
      {list.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="status" data-testid="aviso-conflicto">
          <p className="font-semibold">Posible conflicto de intereses</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {list.map((c, i) => (
              <li key={i}>
                {c.text}{" "}
                {c.href && <Link href={c.href} className="underline" target="_blank">Ver</Link>}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs">Es solo un aviso: puedes guardar igual, pero conviene revisarlo antes de aceptar el caso.</p>
        </div>
      )}
    </div>
  );
}
