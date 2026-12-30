import { NextResponse, type NextRequest } from "next/server";
import { buildCsp } from "@/lib/csp";
import { hasOversizedId } from "@/lib/request-guard";

/** Páginas que se pueden incrustar en la propia app: lo que se presenta en una cita en video. */
const FRAMEABLE = /^\/(?:expedientes|documentos|escritos|firmar)(?:\/|$)/;

/**
 * Añade la política de seguridad de contenido con un nonce nuevo en cada página (ver lib/csp.ts).
 * Next.js lee el nonce de la cabecera de la petición y lo pone en sus propios scripts.
 *
 * Importante: esto NO es un control de acceso. Cada página, ruta y acción comprueba por sí misma la
 * sesión y los permisos (ver lib/auth.ts); aquí solo se añaden cabeceras.
 */
export function proxy(request: NextRequest) {
  // Un carácter nulo (%00) en la dirección hace fallar la consulta a la base de datos (error 500). Nunca es legítimo: se rechaza aquí.
  if (/%00/i.test(request.nextUrl.search)) return new NextResponse("Solicitud no válida.", { status: 400 });
  // Un identificador mayor que un entero de la base de datos no puede existir (y la consulta fallaría con error 500).
  if (hasOversizedId(request.nextUrl.pathname, request.nextUrl.searchParams)) return new NextResponse("No existe.", { status: 404 });
  // En la API solo se hacen estas comprobaciones: sin CSP (los archivos se muestran incrustados).
  if (request.nextUrl.pathname.startsWith("/api/")) return NextResponse.next();
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce, process.env, FRAMEABLE.test(request.nextUrl.pathname));
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  // «?embed=1»: la página se carga dentro del marco de una cita en video (sin menú ni buscador). No se fía de lo que traiga la petición.
  requestHeaders.delete("x-embed");
  if (request.nextUrl.searchParams.get("embed") === "1") requestHeaders.set("x-embed", "1");
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    // API: solo las direcciones que pueden traer un identificador desmesurado (así no se interceptan las subidas).
    "/api/(.*\\d{10}.*)",
    "/api/conflictos",
    "/api/facturas/:id/xml",
    {
      // Páginas (no la API, que devuelve datos y ficheros, ni los recursos estáticos).
      source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
