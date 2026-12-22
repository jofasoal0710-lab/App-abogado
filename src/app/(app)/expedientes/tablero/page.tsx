import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { clients, events, matters } from "@/db/schema";
import { matterAccessSql } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { areaLabels } from "@/lib/labels";
import { StageBoard, type BoardCard } from "./stage-board";

export const metadata: Metadata = { title: "Tablero de expedientes" };

/** Los expedientes activos por etapa del proceso, para moverlos arrastrando. */
export default async function BoardPage({ searchParams }: { searchParams: Promise<{ mios?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const mine = sp.mios === "1";
  const rows = await db
    .select({ id: matters.id, number: matters.number, title: matters.title, client: clients.name, area: matters.area, stage: matters.stage })
    .from(matters)
    .innerJoin(clients, eq(clients.id, matters.clientId))
    .where(and(inArray(matters.status, ["abierto", "en_curso", "en_espera"]), matterAccessSql(user, matters.id), mine ? eq(matters.responsibleId, user.id) : sql`true`))
    .orderBy(asc(matters.number))
    .limit(300);
  const ids = rows.map((r) => r.id);
  const next = ids.length
    ? await db
        .select({ matterId: events.matterId, at: sql<Date>`min(${events.startsAt})` })
        .from(events)
        .where(and(inArray(events.matterId, ids), eq(events.completed, false), eq(events.kind, "plazo"), sql`${events.startsAt} >= now()`))
        .groupBy(events.matterId)
    : [];
  const nextBy = new Map(next.map((n) => [n.matterId, formatDate(new Date(n.at))]));
  const cards: BoardCard[] = rows.map((r) => ({ id: r.id, number: r.number, title: r.title, client: r.client, area: areaLabels[r.area], stage: r.stage, next: nextBy.get(r.id) ?? null }));
  return (
    <div>
      <PageHeader
        title="Tablero de expedientes"
        subtitle="Arrastra cada expediente a su etapa, o elígela en la tarjeta."
        actions={
          <div className="flex gap-2">
            <Link href={mine ? "/expedientes/tablero" : "/expedientes/tablero?mios=1"} className="btn-secondary btn-sm" data-testid="solo-mios">{mine ? "Ver todos" : "Solo los míos"}</Link>
            <Link href="/expedientes" className="btn-secondary btn-sm">Ver lista</Link>
          </div>
        }
      />
      {cards.length === 0 ? <p className="card p-6 text-sm text-ink-600">No hay expedientes activos.</p> : <StageBoard cards={cards} />}
    </div>
  );
}
