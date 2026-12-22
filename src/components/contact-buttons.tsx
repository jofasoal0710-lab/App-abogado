import { waPhone } from "@/lib/video-sched";

/** Teléfono con «Llamar» y «WhatsApp»: en el celular ahorra copiar y pegar el número. */
export function ContactButtons({ phone, name }: { phone: string | null | undefined; name: string }) {
  const digits = (phone ?? "").replace(/[^\d+]/g, "");
  if (!phone || digits.replace(/\D/g, "").length < 7) return <>{phone || null}</>;
  const wa = waPhone(phone);
  return (
    <span className="flex flex-wrap items-center gap-2" data-testid="contacto">
      <span>{phone}</span>
      <a className="btn-secondary btn-sm tap" href={`tel:${digits}`} aria-label={`Llamar a ${name}`} data-testid="llamar">Llamar</a>
      {wa && (
        <a className="btn-secondary btn-sm tap" href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" aria-label={`Escribir por WhatsApp a ${name}`} data-testid="whatsapp">
          WhatsApp
        </a>
      )}
    </span>
  );
}
