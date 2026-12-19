import { config } from "@/lib/config";

export const metadata = { title: "Enlace no válido", robots: { index: false, follow: false } };

export default function CitaExpired() {
  return (
    <main className="mx-auto max-w-md px-4 py-16 text-center">
      <p className="font-serif text-lg font-semibold">{config.firmName}</p>
      <h1 className="mt-4 font-serif text-2xl font-semibold">El enlace de la cita no es válido o ya caducó</h1>
      <p className="mt-3 text-sm text-ink-600">Por seguridad, los enlaces de las citas en video caducan y el despacho puede cancelarlos. Pida a su abogado o abogada un enlace nuevo.</p>
    </main>
  );
}
