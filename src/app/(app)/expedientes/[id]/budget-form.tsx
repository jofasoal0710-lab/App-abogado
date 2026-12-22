"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { setBudgetAction } from "../billing-actions";

export function BudgetForm({ matterId, current }: { matterId: number; current: number | null }) {
  return (
    <ActionForm action={setBudgetAction.bind(null, matterId)} className="flex flex-wrap items-end gap-2">
      <div>
        <label className="label" htmlFor="budget">Presupuesto de honorarios (₡, sin IVA)</label>
        <input id="budget" name="budget" className="input w-48" inputMode="decimal" defaultValue={current != null ? String(Math.round(current / 100)) : ""} placeholder="Vacío: sin presupuesto" />
      </div>
      <SubmitButton className="btn-secondary btn-sm">Guardar presupuesto</SubmitButton>
    </ActionForm>
  );
}
