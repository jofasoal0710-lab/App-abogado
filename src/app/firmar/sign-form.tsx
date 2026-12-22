"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { signAction, type FirmarState } from "./actions";

/** Formulario de firma: nombre, últimos 4 de la cédula y trazo con el dedo. El trazo se manda como imagen PNG. */
export function SignForm() {
  // Sin «action» del formulario: si el servidor rechaza algo (por ejemplo, la cédula), lo escrito y el trazo no se borran.
  const [state, setState] = useState<FirmarState>();
  const [pending, start] = useTransition();
  const canvas = useRef<HTMLCanvasElement>(null);
  const png = useRef<HTMLInputElement>(null);
  const strokes = useRef<HTMLInputElement>(null);
  const [count, setCount] = useState(0);
  const drawing = useRef(false);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ratio = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    const w = c.clientWidth || 320;
    c.width = Math.round(w * ratio);
    c.height = Math.round(160 * ratio);
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, 160);
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#111";
  }, []);

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    const ctx = e.currentTarget.getContext("2d")!;
    const p = pos(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + 0.1, p.y + 0.1);
    ctx.stroke();
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = e.currentTarget.getContext("2d")!;
    const p = pos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    setCount((n) => n + 1);
  };
  const clear = () => {
    const c = canvas.current!;
    const ctx = c.getContext("2d")!;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.restore();
    setCount(0);
  };
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (png.current && canvas.current) png.current.value = canvas.current.toDataURL("image/png");
    if (strokes.current) strokes.current.value = String(count);
    const fd = new FormData(e.currentTarget);
    start(async () => setState(await signAction(undefined, fd)));
  };

  return (
    <form onSubmit={submit} className="space-y-4" data-testid="form-firmar">
      <div>
        <label className="label" htmlFor="f-name">Tu nombre completo</label>
        <input id="f-name" name="name" className="input" autoComplete="name" maxLength={80} required />
      </div>
      <div>
        <label className="label" htmlFor="f-id">Últimos 4 números de tu cédula</label>
        <input id="f-id" name="idLast4" className="input" inputMode="numeric" maxLength={4} pattern="\d{4}" autoComplete="off" required />
      </div>
      <div>
        <p className="label" id="f-sig-label">Tu firma</p>
        <canvas
          ref={canvas}
          role="img"
          aria-labelledby="f-sig-label"
          data-testid="lienzo-firma"
          className="h-40 w-full touch-none rounded-md border border-ink-300 bg-white"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        />
        <div className="mt-1 flex items-center justify-between text-xs text-ink-600">
          <span>Dibuja con el dedo dentro del recuadro.</span>
          <button type="button" className="btn-ghost btn-sm" onClick={clear} data-testid="borrar-firma">Borrar y empezar de nuevo</button>
        </div>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="accept" className="mt-1" required />
        <span>Confirmo que leí el documento y que esta es mi firma.</span>
      </label>
      <input type="hidden" name="signature" ref={png} />
      <input type="hidden" name="strokes" ref={strokes} />
      <button className="btn-primary w-full" disabled={pending || count === 0} data-testid="enviar-firma">{pending ? "Enviando…" : "Firmar"}</button>
      {count === 0 && <p className="text-xs text-ink-600">El botón se activa cuando dibujas tu firma.</p>}
      {state?.error && <p className="text-sm text-red-700" role="alert">{state.error}</p>}
    </form>
  );
}
