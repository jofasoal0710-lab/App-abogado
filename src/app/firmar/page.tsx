import { redirect } from "next/navigation";
import { config } from "@/lib/config";
import { formatDateTime } from "@/lib/dates";
import { currentSignRequest, documentOf } from "@/lib/signature";
import { viewKind } from "@/lib/doc-viewer";
import { SignForm } from "./sign-form";
import { SignUnlockForm } from "./unlock-form";

export const metadata = { title: "Firmar un documento", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Lo que ve el cliente con su enlace: solo ese documento y el recuadro para firmar. No hay menú ni acceso a nada más. */
export default async function SignPage() {
  const cur = await currentSignRequest();
  if (!cur) redirect("/firmar/caducado");
  const r = cur.request;
  if (cur.signed) {
    return (
      <main className="mx-auto max-w-md px-4 py-12 text-center">
        <p className="font-serif text-lg font-semibold">{config.firmName}</p>
        <h1 className="mt-4 font-serif text-2xl font-semibold">Documento firmado</h1>
        <p className="mt-3 text-sm text-ink-700" data-testid="firma-listo">«{r.title}» quedó firmado por {r.signerName} el {r.signedAt ? formatDateTime(r.signedAt) : ""}. Ya puedes cerrar esta página.</p>
      </main>
    );
  }
  if (!cur.unlocked) {
    return (
      <main className="mx-auto max-w-sm px-4 py-16 text-center">
        <p className="font-serif text-lg font-semibold">{config.firmName}</p>
        <h1 className="mt-4 font-serif text-2xl font-semibold">Firmar un documento</h1>
        <p className="mt-3 text-sm text-ink-600">Escribe la contraseña que te dio el despacho.</p>
        <SignUnlockForm />
      </main>
    );
  }
  const doc = await documentOf(r);
  const kind = doc ? viewKind(doc.name) : null;
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <p className="font-serif text-lg font-semibold">{config.firmName}</p>
      <h1 className="mt-2 font-serif text-2xl font-semibold">{r.title}</h1>
      <p className="mt-1 text-sm text-ink-600">Lee el documento y firma al final. El enlace vale hasta el {formatDateTime(r.expiresAt).replace(/\.$/, "")}.</p>
      {doc && (
        <section className="card mt-4 overflow-hidden" aria-label="Documento">
          {kind === "image" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src="/api/firmar/ver" alt={doc.name} className="mx-auto max-h-[70vh] w-full object-contain" />
          ) : (
            <iframe title={doc.name} src="/api/firmar/ver" className="h-[70vh] w-full" />
          )}
          <p className="border-t border-ink-100 px-3 py-2 text-xs text-ink-600">{doc.name}</p>
        </section>
      )}
      <section className="card card-pad mt-4">
        <SignForm />
      </section>
      <p className="mt-3 text-xs text-ink-500">Esta es una firma manuscrita capturada en tu teléfono: queda guardado tu trazo, tu nombre, la fecha y una huella del documento.</p>
    </main>
  );
}
