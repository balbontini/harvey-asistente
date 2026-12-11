"use client";

import { useEffect, useRef } from "react";

// Fondo espacial: nebulosa azul/violeta, piso de rejilla en perspectiva y polvo de energía.
// El color ambiente sigue el estado de Harvey (data-estado en <main>). Pausa si la app no se ve.
export default function Escena() {
  const lienzo = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = lienzo.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const reducir = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const movil = matchMedia("(pointer: coarse)").matches || innerWidth < 760;
    const n = movil ? 55 : 120;
    let w = 0;
    let h = 0;
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    const motas = Array.from({ length: n }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.4 + Math.random() * 1.4,
      v: 0.004 + Math.random() * 0.014,
      f: Math.random() * Math.PI * 2,
      violeta: Math.random() < 0.35,
    }));
    const ajustar = () => {
      w = innerWidth;
      h = innerHeight;
      c.width = w * dpr;
      c.height = h * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    ajustar();
    addEventListener("resize", ajustar);
    let id = 0;
    let previo = performance.now();
    const dibujar = (ahora: number) => {
      id = requestAnimationFrame(dibujar);
      if (document.hidden) return;
      const dt = Math.min(0.05, (ahora - previo) / 1000);
      previo = ahora;
      g.clearRect(0, 0, w, h);
      for (const m of motas) {
        if (!reducir) {
          m.y -= m.v * dt;
          m.f += dt * 1.3;
          if (m.y < -0.02) {
            m.y = 1.02;
            m.x = Math.random();
          }
        }
        const a = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(m.f));
        g.beginPath();
        g.fillStyle = m.violeta ? `rgba(160,130,255,${a})` : `rgba(90,210,255,${a})`;
        g.arc(m.x * w + Math.sin(m.f * 0.4) * 6, m.y * h, m.r, 0, Math.PI * 2);
        g.fill();
      }
      if (reducir) cancelAnimationFrame(id);
    };
    id = requestAnimationFrame(dibujar);
    return () => {
      cancelAnimationFrame(id);
      removeEventListener("resize", ajustar);
    };
  }, []);

  return (
    <div className="hx-escena" aria-hidden="true">
      <div className="hx-nebulosa" />
      <div className="hx-piso"><div className="hx-rejilla" /></div>
      <div className="hx-haz" />
      <canvas ref={lienzo} className="hx-polvo" />
      <div className="hx-vineta" />
    </div>
  );
}
