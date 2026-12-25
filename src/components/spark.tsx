import { linePoints, normalize } from "@/lib/spark-core";

/** Mini gráfica sin ejes para las cifras del panel. Es decorativa: el dato real está en el texto, y aquí va su descripción. */
export function Spark({ values, kind = "bars", label, className = "" }: { values: number[]; kind?: "bars" | "line"; label: string; className?: string }) {
  const W = 100;
  const H = 28;
  if (values.every((v) => v === 0)) {
    return <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${H}`} className={`h-7 w-full text-ink-300 ${className}`} preserveAspectRatio="none"><line x1="0" y1={H - 1} x2={W} y2={H - 1} stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 3" /></svg>;
  }
  if (kind === "line") {
    const pts = linePoints(values).map((p) => `${(p.x * W).toFixed(1)},${(2 + p.y * (H - 4)).toFixed(1)}`);
    const area = `0,${H} ${pts.join(" ")} ${W},${H}`;
    return (
      <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${H}`} className={`h-7 w-full text-brand-500 ${className}`} preserveAspectRatio="none">
        <polygon points={area} fill="currentColor" opacity="0.12" />
        <polyline points={pts.join(" ")} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
    );
  }
  const n = normalize(values);
  const bw = W / values.length;
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${H}`} className={`h-7 w-full text-brand-500 ${className}`} preserveAspectRatio="none">
      {n.map((h, i) => (
        <rect key={i} x={i * bw + bw * 0.15} y={H - Math.max(2, h * (H - 2))} width={bw * 0.7} height={Math.max(2, h * (H - 2))} rx="1.5" fill="currentColor" opacity={h === 0 ? 0.25 : 0.85} />
      ))}
    </svg>
  );
}
