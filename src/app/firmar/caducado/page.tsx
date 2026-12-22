import { config } from "@/lib/config";

export const metadata = { title: "Enlace no disponible", robots: { index: false, follow: false } };

export default function ExpiredSignPage() {
  return (
    <main className="mx-auto max-w-sm px-4 py-16 text-center">
      <p className="font-serif text-lg font-semibold">{config.firmName}</p>
      <h1 className="mt-4 font-serif text-2xl font-semibold">Este enlace ya no está disponible</h1>
      <p className="mt-3 text-sm text-ink-600">Caducó, se revocó o ya no es válido. Pide uno nuevo al despacho.</p>
    </main>
  );
}
