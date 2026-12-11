"use client";

import { useEffect, useRef } from "react";
import type { Estado } from "./Core";

// Núcleo "Orbe de plasma": esfera de partículas en 3D que respira en espera,
// se tiñe de ámbar al escuchar, gira rápido al pensar y vibra con la voz al hablar.
// Cuida la batería: menos partículas en celular, se pausa si la pestaña no se ve
// y respeta "reducir movimiento".

const COLORES: Record<Estado, [number, number, number]> = {
  espera: [63, 208, 255],
  escuchando: [255, 181, 71],
  pensando: [140, 170, 255],
  hablando: [77, 230, 255],
};

export default function Orbe({
  size = 260,
  estado = "espera",
  nivel,
}: {
  size?: number;
  estado?: Estado;
  nivel?: () => number;
}) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const estadoRef = useRef<Estado>(estado);
  const nivelRef = useRef(nivel);
  estadoRef.current = estado;
  nivelRef.current = nivel;

  useEffect(() => {
    const cv = lienzo.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    const movil = window.matchMedia("(max-width: 700px)").matches;
    const reducir = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(window.devicePixelRatio || 1, movil ? 2 : 1.5);
    cv.width = Math.round(size * dpr);
    cv.height = Math.round(size * dpr);
    ctx.scale(dpr, dpr);

    // Puntos repartidos en una esfera (espiral de Fibonacci).
    const N = movil ? 380 : 560;
    const pts: [number, number, number][] = [];
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const th = i * 2.399963;
      pts.push([Math.cos(th) * r, y, Math.sin(th) * r]);
    }

    const c = size / 2;
    const radio = size * 0.38;
    let rot = 0;
    let energia = 0;
    let color = [...COLORES[estadoRef.current]];
    let id = 0;
    let visible = !document.hidden;

    const dibujar = (t: number) => {
      const e = estadoRef.current;
      const voz = e === "hablando" ? (nivelRef.current?.() ?? 0) : e === "escuchando" ? (nivelRef.current?.() ?? 0) * 0.8 : 0;
      const base = e === "espera" ? 0.04 + 0.03 * Math.sin(t / 900) : e === "pensando" ? 0.12 : 0.18;
      energia += (base + voz * 0.7 - energia) * 0.12;
      rot += e === "pensando" ? 0.02 : e === "espera" ? 0.0035 : 0.008;
      const objetivo = COLORES[e];
      color = color.map((v, i) => v + (objetivo[i] - v) * 0.06);
      const [R, G, B] = color.map((v) => Math.round(v));

      ctx.clearRect(0, 0, size, size);
      const alcance = Math.min(radio * 1.45, c - 1);
      const halo = ctx.createRadialGradient(c, c, radio * 0.1, c, c, alcance);
      halo.addColorStop(0, `rgba(${R},${G},${B},${0.32 + energia * 0.4})`);
      halo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(c, c, alcance, 0, Math.PI * 2);
      ctx.fill();

      const cr = Math.cos(rot);
      const sr = Math.sin(rot);
      const inclin = 0.35;
      const ci = Math.cos(inclin);
      const si = Math.sin(inclin);
      for (const [x, y, z] of pts) {
        const ruido = 1 + energia * Math.sin(x * 6 + t / 170) * Math.cos(y * 5 + t / 230);
        const X = (x * cr - z * sr) * ruido;
        let Z = (x * sr + z * cr) * ruido;
        let Y = y * ruido;
        const Y2 = Y * ci - Z * si;
        Z = Y * si + Z * ci;
        Y = Y2;
        const p = 1.6 / (2.6 - Z);
        const sx = c + X * radio * p;
        const sy = c + Y * radio * p;
        const a = 0.2 + 0.8 * ((Z + 1) / 2);
        const brillo = Math.round(40 * Z);
        ctx.fillStyle = `rgba(${Math.min(255, R + brillo)},${Math.min(255, G + brillo)},${Math.min(255, B + brillo)},${a})`;
        const tam = (movil ? 2.1 : 1.9) * p;
        ctx.fillRect(sx, sy, tam, tam);
      }

      ctx.fillStyle = "#eafbff";
      ctx.beginPath();
      ctx.arc(c, c, size * 0.035 + energia * size * 0.07, 0, Math.PI * 2);
      ctx.fill();

      if (!reducir && visible) id = requestAnimationFrame(dibujar);
    };

    const alCambiar = () => {
      visible = !document.hidden;
      cancelAnimationFrame(id);
      if (visible && !reducir) id = requestAnimationFrame(dibujar);
    };
    document.addEventListener("visibilitychange", alCambiar);
    id = requestAnimationFrame(dibujar);
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener("visibilitychange", alCambiar);
    };
  }, [size]);

  return (
    <canvas
      ref={lienzo}
      className={`orbe orbe-${estado}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label="Núcleo de Harvey"
    />
  );
}
