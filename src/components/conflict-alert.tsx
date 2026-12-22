import Link from "next/link";
import type { Conflict } from "@/lib/conflicts-core";

/** Aviso fijo en la ficha de un cliente o de un expediente, calculado al abrirla. */
export function ConflictAlert({ conflicts }: { conflicts: Conflict[] }) {
  if (conflicts.length === 0) return null;
  return (
    <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="status" data-testid="alerta-conflicto">
      <p className="font-semibold">Posible conflicto de intereses</p>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {conflicts.map((c, i) => (
          <li key={i}>
            {c.text} {c.href && <Link href={c.href} className="underline">Ver</Link>}
          </li>
        ))}
      </ul>
    </div>
  );
}
