"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

/**
 * «Crea primero el cliente» desde «Nuevo expediente»: lleva lo que ya se escribió (título, materia, juzgado, contraparte)
 * a «Nuevo cliente» y, al guardarlo, se vuelve al expediente con el cliente elegido y lo escrito en su sitio.
 */
export function CreateClientLink({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  return (
    <Link
      href="/clientes/nuevo?volver=expediente"
      className="link"
      data-testid="crear-cliente"
      onClick={(e) => {
        const form = (e.currentTarget as HTMLElement).closest("form");
        if (!form) return;
        e.preventDefault();
        const q = new URLSearchParams({ volver: "expediente" });
        for (const [param, field] of [["titulo", "title"], ["area", "area"], ["juzgado", "court"], ["contraparte", "opposingParty"]] as const) {
          const el = form.elements.namedItem(field) as HTMLInputElement | HTMLSelectElement | null;
          if (el?.value?.trim()) q.set(param, el.value.trim().slice(0, 250));
        }
        router.push(`/clientes/nuevo?${q.toString()}`);
      }}
    >
      {children}
    </Link>
  );
}
