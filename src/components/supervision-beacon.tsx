"use client";

import { startTransition, useEffect } from "react";
import { recordSupervisionAction } from "@/app/(app)/read-actions";

/** Deja constancia de que la administración abrió el expediente de otra persona (solo cuando la pantalla se muestra de verdad). */
export function SupervisionBeacon({ matterId }: { matterId: number }) {
  useEffect(() => {
    startTransition(() => {
      void recordSupervisionAction(matterId);
    });
  }, [matterId]);
  return null;
}
