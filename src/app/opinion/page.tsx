import { config } from "@/lib/config";
import { looksLikeFeedbackToken } from "@/lib/feedback-core";
import { pendingFeedbackForToken } from "@/lib/feedback";
import { OpinionForm } from "./opinion-form";

export const metadata = { title: "Su opinión", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/** Lo que ve el cliente con su enlace: solo el nombre del despacho y las estrellas. Nada del expediente. */
export default async function OpinionPage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const t = (await searchParams).t ?? "";
  const ok = looksLikeFeedbackToken(t) && !!(await pendingFeedbackForToken(t));
  return (
    <main className="mx-auto max-w-md px-4 py-12 text-center">
      <p className="font-serif text-lg font-semibold">{config.firmName}</p>
      {ok ? (
        <>
          <h1 className="mt-4 font-serif text-2xl font-semibold">¿Cómo le fue con nosotros?</h1>
          <p className="mt-2 text-sm text-ink-600">Toque las estrellas y, si quiere, cuéntenos más. Tarda menos de un minuto.</p>
          <OpinionForm token={t} />
        </>
      ) : (
        <>
          <h1 className="mt-4 font-serif text-2xl font-semibold">Este enlace ya no está disponible</h1>
          <p className="mt-3 text-sm text-ink-600" data-testid="opinion-no-disponible">Ya se contestó, caducó o no es válido. ¡Gracias de todos modos!</p>
        </>
      )}
    </main>
  );
}
