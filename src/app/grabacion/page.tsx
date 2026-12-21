import { redirect } from "next/navigation";
import { config } from "@/lib/config";
import { formatDate } from "@/lib/dates";
import { currentShare, registerView } from "@/lib/video-share";
import { UnlockForm } from "./unlock-form";

export const metadata = { title: "Grabación de tu cita", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Lo que ve el cliente con su enlace: solo esa grabación. No hay menú ni acceso a nada más. */
export default async function RecordingPage() {
  const s = await currentShare({ needUnlocked: false });
  if (!s) redirect("/grabacion/caducado");
  if (!s.unlocked) {
    return (
      <main className="mx-auto max-w-sm px-4 py-16 text-center">
        <p className="font-serif text-lg font-semibold">{config.firmName}</p>
        <h1 className="mt-4 font-serif text-2xl font-semibold">Grabación de tu cita</h1>
        <p className="mt-3 text-sm text-ink-600">Escribe la contraseña que te envió el despacho.</p>
        <UnlockForm />
      </main>
    );
  }
  await registerView(s.share);
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <p className="font-serif text-lg font-semibold">{config.firmName}</p>
      <h1 className="mt-2 font-serif text-2xl font-semibold">Grabación de tu cita</h1>
      <div className="card mt-4 p-3">
        <video controls preload="metadata" className="mx-auto max-h-[75vh] w-full rounded-lg bg-black" src="/api/grabacion/ver" aria-label="Grabación de tu cita en video" data-testid="video-cliente" />
      </div>
      <p className="mt-3 text-xs text-ink-500">
        Esta grabación se hizo con tu consentimiento y es confidencial. Podrás verla hasta el {formatDate(s.share.expiresAt)}. No la compartas con otras personas.
      </p>
    </main>
  );
}
