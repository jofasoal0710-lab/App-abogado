"use client";

import { useEffect } from "react";

/**
 * Recuerda lo último que se escribió en la calculadora abierta, por si se sale y se vuelve. Se guarda solo
 * en esta pestaña del navegador (sessionStorage, se borra al cerrarla), nunca en el servidor, porque puede
 * incluir salarios o fechas de un caso. Solo restaura cuando la calculadora se abre en limpio (sin un cálculo
 * en la dirección y sin expediente, que trae sus propios datos).
 */
export function CalcMemory({ toolId, restore }: { toolId: string; restore: boolean }) {
  useEffect(() => {
    const key = `calc-memoria:${toolId}`;
    const forms = Array.from(document.querySelectorAll<HTMLFormElement>('form[action="/herramientas"]'));
    const fields = (f: HTMLFormElement) =>
      Array.from(f.elements).filter((el): el is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement => {
        const t = (el as HTMLInputElement).type;
        return "name" in el && !!(el as HTMLInputElement).name && t !== "hidden" && t !== "submit" && t !== "button" && t !== "file";
      });
    const formKey = (f: HTMLFormElement, i: number) => (f.querySelector<HTMLInputElement>('input[name="calc"]')?.value ?? "") + "#" + i;

    if (restore) {
      try {
        const saved = JSON.parse(sessionStorage.getItem(key) ?? "{}") as Record<string, Record<string, string | boolean>>;
        forms.forEach((f, i) => {
          const vals = saved[formKey(f, i)];
          if (!vals) return;
          for (const el of fields(f)) {
            if (!(el.name in vals)) continue;
            if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) el.checked = el.type === "checkbox" ? vals[el.name] === true : vals[el.name] === el.value;
            else el.value = String(vals[el.name]);
          }
        });
      } catch {
        /* sin almacenamiento disponible: la calculadora funciona igual */
      }
    }

    const save = () => {
      try {
        const data: Record<string, Record<string, string | boolean>> = {};
        forms.forEach((f, i) => {
          const vals: Record<string, string | boolean> = {};
          for (const el of fields(f)) {
            if (el instanceof HTMLInputElement && el.type === "checkbox") vals[el.name] = el.checked;
            else if (el instanceof HTMLInputElement && el.type === "radio") {
              if (el.checked) vals[el.name] = el.value;
            } else vals[el.name] = el.value;
          }
          data[formKey(f, i)] = vals;
        });
        sessionStorage.setItem(key, JSON.stringify(data));
      } catch {
        /* idem */
      }
    };
    forms.forEach((f) => {
      f.addEventListener("input", save);
      f.addEventListener("change", save);
    });
    return () =>
      forms.forEach((f) => {
        f.removeEventListener("input", save);
        f.removeEventListener("change", save);
      });
  }, [toolId, restore]);
  return null;
}
