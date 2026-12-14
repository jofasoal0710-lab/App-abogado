import Link from "next/link";

/** «Página no encontrada» con el diseño de la app y una salida clara (no la página en inglés por defecto). */
export function NotFoundView({ inApp = false }: { inApp?: boolean }) {
  const Wrapper = inApp ? "div" : "main";
  return (
    <Wrapper className={`flex items-center justify-center px-4 ${inApp ? "py-16" : "min-h-screen py-10"}`}>
      <div className="card card-pad w-full max-w-md text-center">
        <p className="font-serif text-5xl font-semibold text-brand-700">404</p>
        <h1 className="mt-3 font-serif text-2xl font-semibold text-ink-900">No encontramos esta página</h1>
        <p className="mt-2 text-sm text-ink-600">
          Puede que el enlace esté mal escrito, que el expediente o documento se haya eliminado, o que no tengas acceso a él.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link href="/" className="btn-primary">
            Ir al panel
          </Link>
          <Link href="/expedientes" className="btn-secondary">
            Buscar en expedientes
          </Link>
        </div>
      </div>
    </Wrapper>
  );
}
