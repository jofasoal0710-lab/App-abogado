"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { runRecurringNowAction } from "./actions";

export function RunNowButton() {
  return (
    <ActionForm action={async () => runRecurringNowAction()} className="inline-flex flex-col gap-1">
      <SubmitButton className="btn-secondary" data-testid="generar-ahora">Preparar los borradores de este mes</SubmitButton>
    </ActionForm>
  );
}
