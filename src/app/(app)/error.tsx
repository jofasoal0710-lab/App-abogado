"use client";

import Link from "next/link";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { reportUsage } from "@/components/usage-beacon";

/** Error inesperado en una pantalla: mensaje claro, reintentar sin perder el menú, y una salida. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const pathname = usePathname();
  useEffect(() => {
    reportUsage(pathname, true);
  }, [pathname]);
  return (
    <div className="flex items-center justify-center px-4 py-16">
      <div role="alert" className="card card-pad w-full max-w-md text-center">
        <h1 className="font-serif text-2xl font-semibold text-ink-900">Algo salió mal al cargar esta pantalla</h1>
        <p className="mt-2 text-sm text-ink-600">No se perdió nada de lo guardado. Prueba otra vez; si se repite, avisa al administrador.</p>
        {error.digest && <p className="mt-2 text-xs text-ink-500">Referencia del error: {error.digest}</p>}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button type="button" className="btn-primary" onClick={reset}>
            Reintentar
          </button>
          <Link href="/" className="btn-secondary">
            Ir al panel
          </Link>
        </div>
      </div>
    </div>
  );
}
