"use client";

import { useEffect, useState } from "react";

type Format = "int" | "hm" | "pct" | "money";
type Money = { currency: string; locale: string };

const fmt = (n: number, f: Format, m?: Money) =>
  f === "money" && m
    ? new Intl.NumberFormat(m.locale, { style: "currency", currency: m.currency, useGrouping: "always" }).format(n / 100)
    : f === "hm"
      ? n < 60
        ? `${n} min`
        : `${Math.floor(n / 60)} h${n % 60 ? ` ${String(n % 60).padStart(2, "0")}` : ""}`
      : f === "pct"
        ? `${n} %`
        : n.toLocaleString("es-CR");

const SEEN = "countup-visto";

/**
 * Cifra que «sube» hasta su valor la primera vez que se abre el panel en la sesión (700 ms, frenando al
 * final). Para que no se vea el valor real y luego un salto a cero, el número llega oculto del servidor
 * (solo si hay JavaScript: ver [data-countup-pending] en globals.css) y aparece ya animándose. En las
 * visitas siguientes, sin JavaScript o con «reducir movimiento», se muestra directamente el valor final.
 */
export function CountUp({ value, format = "int", duration = 700, money }: { value: number; format?: Format; duration?: number; money?: Money }) {
  const [n, setN] = useState(value);
  const [pending, setPending] = useState(true);
  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem(SEEN) === "1";
    } catch {}
    const still = !value || seen || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    if (still) {
      raf = requestAnimationFrame(() => {
        setN(value);
        setPending(false);
      });
      return () => cancelAnimationFrame(raf);
    }
    // Todas las cifras de esta carga se animan juntas; a partir de la siguiente pantalla, ya no.
    const mark = setTimeout(() => {
      try {
        sessionStorage.setItem(SEEN, "1");
      } catch {}
    }, 0);
    const start = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      setN(Math.round(value * (1 - Math.pow(1 - p, 3))));
      setPending(false);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(mark);
    };
  }, [value, duration]);
  return (
    <span className="tabular-nums" data-countup-pending={pending ? "" : undefined} data-value={value}>
      {fmt(n, format, money)}
    </span>
  );
}
