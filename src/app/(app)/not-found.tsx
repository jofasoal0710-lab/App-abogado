import { NotFoundView } from "@/components/not-found-view";

/** Dentro de la app (con el menú lateral), cuando una pantalla llama a notFound(). */
export default function NotFound() {
  return <NotFoundView inApp />;
}
