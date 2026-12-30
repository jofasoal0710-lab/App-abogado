import { ConflictHint } from "@/components/conflict-hint";
import { ActionForm, SubmitButton } from "@/components/form";
import { Field } from "@/components/ui";
import type { Client } from "@/db/schema";
import type { ActionState } from "@/lib/actions";
import { formatId } from "@/lib/cr-id";
import { todayISO } from "@/lib/dates";
import { IdentityFields } from "./identity-fields";
import Link from "next/link";

export function ClientForm({
  action,
  client,
  canSetConfidential = false,
  canSetRate = false,
  cancelHref,
  carry,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  client?: Client;
  /** Lo que se estaba escribiendo en «Nuevo expediente»: se devuelve allí al guardar el cliente. */
  carry?: Record<string, string>;
  /** Solo en el alta, y no para asistentes. */
  canSetConfidential?: boolean;
  /** Quien ve la facturación puede fijar la tarifa por hora pactada con el cliente. */
  canSetRate?: boolean;
  cancelHref: string;
}) {
  return (
    <ActionForm action={action} className="card card-pad space-y-5">
      {carry && Object.entries(carry).map(([k, v]) => <input key={k} type="hidden" name={`carry_${k}`} value={v} />)}
      {carry && <p className="rounded-md bg-brand-50 px-3 py-2 text-sm text-brand-900" data-testid="volver-expediente">Al guardar el cliente volverás a «Nuevo expediente» con lo que ya escribiste y este cliente elegido.</p>}
      <p className="text-sm text-ink-600">Los campos con <span className="font-semibold">*</span> son obligatorios.</p>
      <ConflictHint fields={{ nombre: "name", cedula: "taxId" }} exclude={{ cliente: client?.id }} />
      <div className="grid gap-4 sm:grid-cols-3">
        <IdentityFields
          today={todayISO()}
          initial={{
            type: client?.type ?? "persona",
            name: client?.name ?? "",
            idType: client?.idType ?? null,
            taxId: client ? formatId(client.idType, client.taxId) : "",
            birthDate: client?.birthDate ?? "",
            maritalStatus: client?.maritalStatus ?? null,
            sex: client?.sex ?? null,
          }}
        />
        <Field label="Correo electrónico *">
          <input className="input" type="email" name="email" required defaultValue={client?.email ?? ""} />
        </Field>
        <Field label="Teléfono *">
          <input className="input" name="phone" required defaultValue={client?.phone ?? ""} maxLength={40} />
        </Field>
        <Field label="Dirección *" className="sm:col-span-3">
          <input className="input" name="address" required defaultValue={client?.address ?? ""} maxLength={500} />
        </Field>
        {!client && canSetConfidential && (
          <Field label="Visibilidad" hint="Confidencial: solo lo verás tú y quien tenga acceso a sus expedientes." className="sm:col-span-3">
            <select className="input max-w-xs" name="visibility" defaultValue="abierto">
              <option value="abierto">Abierto (todo el equipo)</option>
              <option value="confidencial">Confidencial</option>
            </select>
          </Field>
        )}
        {canSetRate && (
          <Field label="Tarifa por hora pactada (₡, opcional)" hint="Se usa al registrar horas de sus expedientes, salvo que el expediente tenga tarifa propia. Vacío: la de cada abogado." className="sm:col-span-3">
            <input className="input max-w-xs" name="hourlyRate" inputMode="decimal" defaultValue={client?.hourlyRateCents != null ? String(Math.round(client.hourlyRateCents / 100)) : ""} placeholder="p. ej. 45000" />
          </Field>
        )}
        <Field label="Notas internas (opcional)" className="sm:col-span-3">
          <textarea className="input min-h-24" name="notes" defaultValue={client?.notes ?? ""} maxLength={5000} />
        </Field>
      </div>
      <div className="flex gap-2">
        <SubmitButton>Guardar cliente</SubmitButton>
        <Link href={cancelHref} className="btn-secondary">
          Cancelar
        </Link>
      </div>
    </ActionForm>
  );
}
