"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { createRecurringAction } from "./actions";

type Opt = { id: number; label: string; clientId?: number };

export function RuleForm({ clients, matters }: { clients: Opt[]; matters: Opt[] }) {
  return (
    <ActionForm action={createRecurringAction} className="card card-pad grid gap-4 sm:grid-cols-6" data-testid="form-recurrente">
      <label className="block text-sm sm:col-span-3">
        <span className="label">Cliente *</span>
        <select className="input" name="clientId" required defaultValue="">
          <option value="" disabled>Elige un cliente</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
      </label>
      <label className="block text-sm sm:col-span-3">
        <span className="label">Expediente (opcional)</span>
        <select className="input" name="matterId" defaultValue="">
          <option value="">Sin expediente</option>
          {matters.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </label>
      <label className="block text-sm sm:col-span-3">
        <span className="label">Servicio que se cobra *</span>
        <input className="input" name="description" required minLength={3} maxLength={300} placeholder="Iguala mensual de asesoría legal" />
      </label>
      <label className="block text-sm sm:col-span-2">
        <span className="label">Importe mensual (₡, sin IVA) *</span>
        <input className="input" name="amount" required inputMode="decimal" placeholder="150000" />
      </label>
      <label className="block text-sm">
        <span className="label">Día del mes *</span>
        <input className="input" name="dayOfMonth" type="number" min={1} max={28} defaultValue={1} required />
      </label>
      <div className="sm:col-span-6"><SubmitButton className="btn-primary">Programar cobro mensual</SubmitButton></div>
    </ActionForm>
  );
}
