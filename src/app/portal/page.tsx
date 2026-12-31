import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { config } from "@/lib/config";
import { formatDate } from "@/lib/dates";
import { areaLabels, invoiceStatusLabels, matterStatusLabels } from "@/lib/labels";
import { formatMoney } from "@/lib/money";
import { getPortalSession } from "@/lib/portal";
import { portalOverview } from "@/lib/portal-data";
import { threadsForClient } from "@/lib/portal-extra";
import { paymentInstructions } from "@/lib/portal-extra-core";
import { db } from "@/db";
import { demandAnalyses, matters, paymentNotices, portalMessages } from "@/db/schema";
import type { DemandAnalysis } from "@/lib/demand-analysis";
import type { ClientAnswers } from "@/lib/demand-client-answers";
import { DemandQuestions } from "./demand-questions";
import { and, eq, isNull } from "drizzle-orm";
import { portalLogoutAction } from "./actions";
import { MessageForm, PayNoticeForm } from "./portal-forms";
import { RequestUpload } from "./request-upload";

export const metadata: Metadata = { title: "Portal del cliente" };
export const dynamic = "force-dynamic";

const dateTime = (d: Date) => d.toLocaleString(config.locale, { dateStyle: "full", timeStyle: "short", timeZone: process.env.TZ || "America/Costa_Rica" });

/** Portal del cliente: estado de sus asuntos, próximas audiencias, documentos compartidos y facturas. */
export default async function PortalPage() {
  const s = await getPortalSession();
  if (!s) redirect("/portal/caducado");
  const data = await portalOverview(s.clientId);
  const threads = await threadsForClient(s.clientId, data.matters.map((m) => m.id));
  const openNotices = new Set((await db.select({ id: paymentNotices.invoiceId }).from(paymentNotices).where(and(eq(paymentNotices.clientId, s.clientId), eq(paymentNotices.status, "pendiente")))).map((n) => n.id));
  const howToPay = paymentInstructions({ sinpe: config.firmSinpe, iban: config.firmIban });
  // Lo que el despacho respondió se marca como leído al abrir el portal (la primera vez todavía se ve como nuevo).
  const newReplies = new Set(threads.filter((t) => t.side === "despacho" && !t.readAt).map((t) => t.id));
  if (newReplies.size) await db.update(portalMessages).set({ readAt: new Date() }).where(and(eq(portalMessages.clientId, s.clientId), eq(portalMessages.fromSide, "despacho"), isNull(portalMessages.readAt)));
  // Lista de preguntas por hecho que el despacho publicó para este cliente (solo de expedientes compartidos).
  const questionnaires = await db
    .select({ id: demandAnalyses.id, matterId: demandAnalyses.matterId, analysis: demandAnalyses.analysis, clientAnswers: demandAnalyses.clientAnswers, matterTitle: matters.title })
    .from(demandAnalyses)
    .innerJoin(matters, eq(matters.id, demandAnalyses.matterId))
    .where(and(eq(matters.clientId, s.clientId), eq(matters.portalShared, true), eq(demandAnalyses.shareWithClient, true)));
  const pendingDocs = data.matters.reduce((n, m) => n + m.requests.reduce((k, r) => k + r.items.filter((i) => !i.receivedAt).length, 0), 0);
  const nextHearing = data.matters.flatMap((m) => m.hearings).sort((x, y) => x.startsAt.getTime() - y.startsAt.getTime())[0] ?? null;
  const owedCents = data.invoices.reduce((n, i) => n + (i.status === "pagada" ? 0 : i.outstandingCents), 0);

  return (
    <div className="min-h-screen">
      <header className="tile tile-brand rounded-none">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-5">
          <div>
            <p className="font-serif text-2xl font-semibold">{config.firmName}</p>
            <p className="cursiva text-lg">Portal del cliente · {s.clientName}</p>
          </div>
          <form action={portalLogoutAction}>
            <button className="btn btn-sm border border-white/40 text-white hover:bg-white/10">Salir</button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6">
        {data.matters.length === 0 && data.invoices.length === 0 && (
          <div className="card card-pad text-sm text-ink-600">Todavía no hay información compartida contigo. Tu abogado o abogada la irá publicando aquí.</div>
        )}

        {(pendingDocs > 0 || nextHearing || owedCents > 0) && (
          <section className="grid gap-3 sm:grid-cols-3" aria-label="Resumen" data-testid="portal-resumen">
            <div className={`tile ${pendingDocs > 0 ? "tile-ciruela" : "tile-pino"} p-4 sm:p-5`}>
              <p className="text-sm font-medium text-white/90">Documentos que nos faltan</p>
              <p className="mt-1 text-3xl font-semibold tabular-nums" data-testid="resumen-docs">{pendingDocs}</p>
              <p className="text-xs text-white/85">{pendingDocs === 0 ? "No nos debes ningún documento." : "Súbelos abajo, en cada caso."}</p>
            </div>
            <div className="tile tile-violeta p-4 sm:p-5">
              <p className="text-sm font-medium text-white/90">Próxima audiencia o cita</p>
              {nextHearing ? (
                <>
                  <p className="mt-1 text-base font-semibold" data-testid="resumen-audiencia">{dateTime(nextHearing.startsAt)}</p>
                  <p className="text-xs text-white/85">{nextHearing.hearingType ?? nextHearing.title}</p>
                </>
              ) : (
                <p className="mt-1 text-sm text-white/85">No hay ninguna programada.</p>
              )}
            </div>
            <div className={`tile ${owedCents > 0 ? "tile-azul" : "tile-pino"} p-4 sm:p-5`}>
              <p className="text-sm font-medium text-white/90">Saldo pendiente de pago</p>
              <p className="mt-1 text-3xl font-semibold tabular-nums" data-testid="resumen-saldo">{formatMoney(owedCents)}</p>
              <p className="text-xs text-white/85">{owedCents === 0 ? "Estás al día." : "Detalle en Facturas."}</p>
            </div>
          </section>
        )}

        {questionnaires.map((q) => {
          const a = q.analysis as DemandAnalysis;
          return (
            <section key={q.id} className="card card-pad" aria-labelledby={`dq${q.id}`} data-testid={`preguntas-demanda-${q.id}`}>
              <h2 id={`dq${q.id}`} className="font-serif text-lg font-semibold">Preguntas sobre la demanda</h2>
              <p className="mt-1 text-sm text-ink-600">{q.matterTitle}. Para preparar la contestación necesitamos saber qué de lo que dice la demanda es cierto y qué no. Responde con sinceridad: lo que cuentes nos ayuda a defenderte mejor.</p>
              <div className="mt-4">
                <DemandQuestions analysisId={q.id} facts={a.facts.map((f) => ({ n: f.n, text: f.text }))} initial={(q.clientAnswers ?? {}) as ClientAnswers} />
              </div>
            </section>
          );
        })}

        {data.matters.map((m) => (
          <section key={m.id} className="card" aria-labelledby={`m${m.id}`}>
            <div className="border-b border-ink-100 px-5 py-3">
              <h2 id={`m${m.id}`} className="font-serif text-lg font-semibold">
                {m.title}
              </h2>
              <p className="text-sm text-ink-600">
                {m.number} · {areaLabels[m.area]} · <span className="badge-blue">{matterStatusLabels[m.status]}</span>
                {m.court ? ` · ${m.court}` : ""}
                {m.courtCaseNumber ? ` · Exp. judicial ${m.courtCaseNumber}` : ""}
              </p>
            </div>
            {m.requests.map((r) => {
              const pending = r.items.filter((i) => !i.receivedAt);
              return (
                <div key={r.id} className="border-b border-ink-100 bg-amber-50/60 px-5 py-4 dark:bg-amber-500/10">
                  <h3 className="font-semibold">Documentos que te pedimos</h3>
                  {r.message && <p className="mt-1 whitespace-pre-line text-sm text-ink-700">{r.message}</p>}
                  <p className="mt-1 text-xs text-ink-600">
                    {pending.length ? `Faltan ${pending.length} de ${r.items.length}. Puedes enviar PDF, Word (.docx) o fotos (JPG, PNG), de hasta 8 MB cada uno.` : "¡Listo! Recibimos todo lo que te pedimos."}
                  </p>
                  <ul className="mt-3 space-y-3">
                    {r.items.map((i) =>
                      i.receivedAt ? (
                        <li key={i.id} className="text-sm text-ink-600">
                          <span className="text-green-700 dark:text-green-400">✓</span> {i.label} <span className="text-xs">(recibido el {formatDate(i.receivedAt)})</span>
                        </li>
                      ) : (
                        <li key={i.id}>
                          <RequestUpload itemId={i.id} label={i.label} />
                        </li>
                      ),
                    )}
                  </ul>
                </div>
              );
            })}
            <div className="grid gap-5 px-5 py-4 md:grid-cols-2">
              <div>
                <h3 className="label">Próximas audiencias</h3>
                {m.hearings.length === 0 ? (
                  <p className="text-sm text-ink-500">No hay audiencias programadas.</p>
                ) : (
                  <ul className="space-y-2 text-sm">
                    {m.hearings.map((h) => (
                      <li key={h.id} className="rounded-md border border-ink-100 p-2">
                        <p className="font-medium">{h.hearingType ?? h.title}</p>
                        <p className="text-ink-600">{dateTime(h.startsAt)}</p>
                        {h.location && <p className="text-ink-600">{h.location}</p>}
                        {h.meetingUrl && (
                          <a className="link" href={h.meetingUrl} target="_blank" rel="noopener noreferrer">
                            Enlace de la sala virtual
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <h3 className="label">Documentos compartidos</h3>
                {m.documents.length === 0 ? (
                  <p className="text-sm text-ink-500">No hay documentos compartidos.</p>
                ) : (
                  <ul className="space-y-1 text-sm">
                    {m.documents.map((d) => (
                      <li key={d.id}>
                        <a className="link" href={`/api/portal/documentos/${d.id}`}>
                          {d.name}
                        </a>{" "}
                        <span className="text-xs text-ink-500">({Math.max(1, Math.round(d.sizeBytes / 1024))} KB)</span>
                      </li>
                    ))}
                  </ul>
                )}
                {m.fundsBalanceCents !== null && (
                  <p className="mt-4 text-sm">
                    Saldo de su provisión de fondos: <strong className="tabular-nums">{formatMoney(m.fundsBalanceCents)}</strong>
                  </p>
                )}
              </div>
            </div>
            <div className="border-t border-ink-100 px-5 py-4" data-testid={`mensajes-${m.id}`}>
              <h3 className="label">Mensajes con el despacho</h3>
              {(() => {
                const mine = threads.filter((t) => t.matterId === m.id);
                return mine.length === 0 ? (
                  <p className="text-sm text-ink-500">Todavía no hay mensajes.</p>
                ) : (
                  <ul className="space-y-2 text-sm">
                    {mine.map((t) => (
                      <li key={t.id} className={`rounded-md border p-2 ${t.side === "cliente" ? "ml-6 border-brand-200 bg-brand-50/60" : "mr-6 border-ink-200 bg-surface"}`}>
                        <p className="text-xs text-ink-600">
                          {t.side === "cliente" ? "Tú" : "El despacho"} · {dateTime(t.createdAt)}
                          {newReplies.has(t.id) && <span className="badge-blue ml-2">Nuevo</span>}
                        </p>
                        <p className="whitespace-pre-line">{t.body}</p>
                      </li>
                    ))}
                  </ul>
                );
              })()}
              <MessageForm matterId={m.id} />
            </div>
          </section>
        ))}

        {data.invoices.length > 0 && (
          <section className="card">
            <h2 className="border-b border-ink-100 px-5 py-3 font-serif text-lg font-semibold">Facturas</h2>
            {owedCents > 0 && howToPay.length > 0 && (
              <div className="border-b border-ink-100 bg-brand-50/60 px-5 py-3 text-sm" data-testid="como-pagar">
                <p className="font-semibold">Cómo pagar</p>
                <ul className="mt-1">
                  {howToPay.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
                <p className="mt-1 text-xs text-ink-600">Después de pagar, usa «Ya pagué» en la factura con el número de comprobante.</p>
              </div>
            )}
            {data.invoices.filter((i) => i.outstandingCents > 0 && i.status !== "pagada").length > 0 && (
              <div className="space-y-1 border-b border-ink-100 px-5 py-3" data-testid="avisos-pago">
                {data.invoices.filter((i) => i.outstandingCents > 0 && i.status !== "pagada").map((i) =>
                  openNotices.has(i.id) ? (
                    <p key={i.id} className="text-sm text-ink-600">Factura {i.number}: ya avisaste tu pago; el despacho lo está revisando.</p>
                  ) : (
                    <PayNoticeForm key={i.id} invoiceId={i.id} number={i.number ?? `#${i.id}`} outstanding={(i.outstandingCents / 100).toFixed(2).replace(".", ",")} />
                  ),
                )}
              </div>
            )}
            <ul className="divide-y divide-ink-100 sm:hidden">
              {data.invoices.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                  <div>
                    <p className="font-medium">
                      {i.number} <span className={i.status === "pagada" ? "badge-green" : "badge-amber"}>{invoiceStatusLabels[i.status]}</span>
                    </p>
                    <p className="text-xs text-ink-500">
                      {formatDate(i.issueDate)} · Total {formatMoney(i.totalCents)}
                      {i.outstandingCents > 0 ? ` · Pendiente ${formatMoney(i.outstandingCents)}` : ""}
                    </p>
                  </div>
                  <a className="btn-secondary btn-sm" href={`/api/portal/facturas/${i.id}`}>
                    PDF
                  </a>
                </li>
              ))}
            </ul>
            <div tabIndex={0} className="hidden overflow-x-auto sm:block">
              <table className="table">
                <thead>
                  <tr>
                    <th>Factura</th>
                    <th>Fecha</th>
                    <th className="text-right">Total</th>
                    <th className="text-right">Pendiente</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.invoices.map((i) => (
                    <tr key={i.id}>
                      <td>
                        {i.number} <span className={i.status === "pagada" ? "badge-green" : "badge-amber"}>{invoiceStatusLabels[i.status]}</span>
                      </td>
                      <td className="whitespace-nowrap">
                        {formatDate(i.issueDate)}
                        {i.dueDate && i.status !== "pagada" ? <span className="block text-xs text-ink-500">Vence {formatDate(i.dueDate)}</span> : null}
                      </td>
                      <td className="text-right tabular-nums">{formatMoney(i.totalCents)}</td>
                      <td className="text-right tabular-nums">{formatMoney(i.outstandingCents)}</td>
                      <td>
                        <a className="btn-ghost btn-sm" href={`/api/portal/facturas/${i.id}`}>
                          PDF
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
        <p className="text-center text-xs text-ink-500">Para cualquier otra gestión, comunícate con el despacho.</p>
      </main>
    </div>
  );
}
