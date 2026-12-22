"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Fondo en 3D de la pantalla de inicio de sesión: partículas que flotan y tres anillos que giran despacio, con un
 * leve paralaje al mover el ratón. Es solo decoración (aria-hidden, sin eventos) y se carga aparte (three.js se
 * descarga solo aquí). No se dibuja si la persona pidió menos movimiento, si el aparato no tiene WebGL o si algo
 * falla: en ese caso queda el fondo liso de siempre. Se pausa con la pestaña oculta y libera todo al salir.
 */
export function LoginScene() {
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    try {
      const probe = document.createElement("canvas");
      if (!(probe.getContext("webgl2") || probe.getContext("webgl"))) return;
    } catch {
      return;
    }
    let disposed = false;
    let stop: (() => void) | undefined;

    void import("three")
      .then((THREE) => {
        if (disposed || !host.current) return;
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setClearColor(0x000000, 0);
        const canvas = renderer.domElement;
        canvas.setAttribute("aria-hidden", "true");
        canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
        el.appendChild(canvas);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
        camera.position.z = 9;

        // Partículas repartidas en una caja grande, con un brillo suave.
        const COUNT = window.innerWidth < 640 ? 160 : 320;
        const pos = new Float32Array(COUNT * 3);
        for (let i = 0; i < COUNT; i++) {
          pos[i * 3] = (Math.random() - 0.5) * 22;
          pos[i * 3 + 1] = (Math.random() - 0.5) * 14;
          pos[i * 3 + 2] = (Math.random() - 0.5) * 14;
        }
        const pGeo = new THREE.BufferGeometry();
        pGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        // Punto redondo con borde suave (por defecto serían cuadritos).
        const dot = document.createElement("canvas");
        dot.width = dot.height = 64;
        const dc = dot.getContext("2d");
        if (dc) {
          const g = dc.createRadialGradient(32, 32, 0, 32, 32, 32);
          g.addColorStop(0, "rgba(255,255,255,1)");
          g.addColorStop(0.4, "rgba(255,255,255,0.55)");
          g.addColorStop(1, "rgba(255,255,255,0)");
          dc.fillStyle = g;
          dc.fillRect(0, 0, 64, 64);
        }
        const dotTex = new THREE.CanvasTexture(dot);
        const pMat = new THREE.PointsMaterial({ color: 0xcfe0ff, size: 0.16, map: dotTex, transparent: true, opacity: 0.75, depthWrite: false });
        const points = new THREE.Points(pGeo, pMat);
        scene.add(points);

        // Tres anillos finos, inclinados distinto, como un astrolabio (sobrios, sin relleno).
        const group = new THREE.Group();
        const rings: import("three").Mesh[] = [];
        const ringMat = (op: number) => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: op, depthWrite: false });
        [
          { r: 3.6, t: 0.012, op: 0.34, rx: 1.2, ry: 0.2 },
          { r: 2.7, t: 0.01, op: 0.26, rx: 0.4, ry: 1.0 },
          { r: 4.5, t: 0.008, op: 0.18, rx: 1.0, ry: -0.7 },
        ].forEach((c) => {
          const m = new THREE.Mesh(new THREE.TorusGeometry(c.r, c.t, 8, 160), ringMat(c.op));
          m.rotation.set(c.rx, c.ry, 0);
          rings.push(m);
          group.add(m);
        });
        group.position.set(0, 0, -2);
        scene.add(group);

        const size = () => {
          const w = el.clientWidth || 1, h = el.clientHeight || 1;
          renderer.setSize(w, h, false);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
        };
        size();
        const ro = new ResizeObserver(size);
        ro.observe(el);

        let tx = 0, ty = 0, cx = 0, cy = 0;
        const move = (e: PointerEvent) => {
          tx = (e.clientX / window.innerWidth - 0.5) * 2;
          ty = (e.clientY / window.innerHeight - 0.5) * 2;
        };
        window.addEventListener("pointermove", move, { passive: true });

        let raf = 0, last = performance.now();
        const frame = (now: number) => {
          raf = requestAnimationFrame(frame);
          if (document.hidden) { last = now; return; }
          const dt = Math.min((now - last) / 1000, 0.05);
          last = now;
          cx += (tx - cx) * Math.min(1, dt * 2.5);
          cy += (ty - cy) * Math.min(1, dt * 2.5);
          rings[0].rotation.z += dt * 0.12;
          rings[1].rotation.z -= dt * 0.09;
          rings[2].rotation.z += dt * 0.05;
          group.rotation.y = cx * 0.25;
          group.rotation.x = cy * 0.18;
          points.rotation.y += dt * 0.012;
          points.position.x = -cx * 0.35;
          points.position.y = cy * 0.25;
          renderer.render(scene, camera);
        };
        raf = requestAnimationFrame(frame);
        // Primer cuadro ya dibujado: se muestra con un fundido.
        renderer.render(scene, camera);
        setReady(true);

        stop = () => {
          cancelAnimationFrame(raf);
          window.removeEventListener("pointermove", move);
          ro.disconnect();
          pGeo.dispose(); pMat.dispose(); dotTex.dispose();
          rings.forEach((m) => { m.geometry.dispose(); (m.material as import("three").Material).dispose(); });
          renderer.dispose();
          renderer.forceContextLoss();
          canvas.remove();
        };
        if (disposed) stop();
      })
      .catch(() => {
        /* sin 3D: queda el fondo liso */
      });

    return () => {
      disposed = true;
      stop?.();
    };
  }, []);

  return (
    <div
      ref={host}
      aria-hidden="true"
      data-testid="login-scene"
      data-ready={ready ? "1" : "0"}
      className={`pointer-events-none absolute inset-0 transition-opacity duration-1000 ${ready ? "opacity-100" : "opacity-0"}`}
    />
  );
}
