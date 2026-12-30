import { and, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { matters } from "@/db/schema";
import { matterAccessSql } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { courtOptions } from "@/lib/courts";

/**
 * «Juzgado o tribunal»: texto libre con una lista desplegable para elegir (sirve en computadora y en teléfono).
 * La lista trae los despachos más comunes y, primero, los que el despacho ya usó en los expedientes que esta persona puede ver.
 */
export async function CourtField({ defaultValue }: { defaultValue: string }) {
  const user = await requireUser();
  const rows = await db
    .selectDistinct({ court: matters.court })
    .from(matters)
    .where(and(isNotNull(matters.court), sql`${matters.court} <> ''`, matterAccessSql(user, matters.id)))
    .limit(300);
  const options = courtOptions(rows.map((r) => r.court));
  return (
    <>
      <input className="input" name="court" list="lista-juzgados" defaultValue={defaultValue} maxLength={250} autoComplete="off" placeholder="Elige de la lista o escribe" />
      <datalist id="lista-juzgados">
        {options.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
      <span className="hint block">Toca el campo para ver la lista o escribe parte del nombre (por ejemplo «familia cañas»). Puedes escribir otro despacho si no está.</span>
    </>
  );
}
