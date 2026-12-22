"use client";

import { useEffect, useRef, useState } from "react";
import { FeeGuideButton } from "@/components/fee-guide";

export type MatterRate = { cents: number; label: string };

const toText = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

/**
 * Tarifa por hora con la guía de tarifas (tarifario del despacho y mínimo del arancel) como ayuda.
 * Si se pasan `rates` (la tarifa propia del expediente o la pactada con su cliente), al elegir el expediente la
 * tarifa se ajusta sola, salvo que la persona ya la haya escrito a mano.
 */
export function RateInput({ defaultValue, rates }: { defaultValue: string; rates?: Record<string, MatterRate> }) {
  const [value, setValue] = useState(defaultValue);
  const [hint, setHint] = useState<string | null>(null);
  const touched = useRef(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!rates) return;
    const select = box.current?.closest("form")?.querySelector<HTMLSelectElement>("select[name=matterId]");
    if (!select) return;
    const onChange = () => {
      if (touched.current) return;
      const r = rates[select.value];
      setValue(r ? toText(r.cents) : defaultValue);
      setHint(r ? r.label : null);
    };
    select.addEventListener("change", onChange);
    return () => select.removeEventListener("change", onChange);
  }, [rates, defaultValue]);

  return (
    <div ref={box}>
      <input
        className="input"
        name="rate"
        value={value}
        onChange={(e) => {
          touched.current = true;
          setHint(null);
          setValue(e.target.value);
        }}
        inputMode="decimal"
        aria-describedby={hint ? "rate-hint" : undefined}
      />
      {hint && (
        <p id="rate-hint" className="mt-1 text-xs text-ink-600" data-testid="tarifa-origen">
          {hint}
        </p>
      )}
      <FeeGuideButton only="hora" label="Guía" onPick={(p) => { touched.current = true; setHint(null); setValue(String(Math.round(p.cents / 100))); }} />
    </div>
  );
}
