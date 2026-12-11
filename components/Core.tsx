"use client";

import { useEffect, useRef } from "react";

export type Estado = "espera" | "escuchando" | "pensando" | "hablando";

// Núcleo HUD: anillos concéntricos que giran y un centro que pulsa.
// Con `nivel` (0–1) el centro reacciona al volumen de la voz.
export default function Core({
  size = 220,
  estado = "espera",
  nivel,
}: {
  size?: number;
  estado?: Estado;
  nivel?: () => number;
}) {
  const centro = useRef<SVGCircleElement>(null);
  const halo = useRef<SVGCircleElement>(null);

  useEffect(() => {
    if (!nivel) return;
    let suave = 0;
    let id = 0;
    const cuadro = () => {
      suave = suave * 0.7 + nivel() * 0.3;
      const s = 1 + suave * 0.9;
      centro.current?.setAttribute("r", String(14 * (1 + suave * 0.6)));
      halo.current?.setAttribute("r", String(40 * s));
      id = requestAnimationFrame(cuadro);
    };
    id = requestAnimationFrame(cuadro);
    return () => cancelAnimationFrame(id);
  }, [nivel]);

  return (
    <svg
      className={`core core-${estado}`}
      width={size}
      height={size}
      viewBox="0 0 200 200"
      role="img"
      aria-label="Núcleo de Harvey"
    >
      <defs>
        <radialGradient id="core-glow">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.9" />
          <stop offset="60%" stopColor="var(--accent)" stopOpacity="0.15" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="ring r1">
        <circle cx="100" cy="100" r="92" fill="none" stroke="#1E4A60" strokeWidth="1" />
        <circle cx="100" cy="100" r="92" fill="none" stroke="var(--accent)" strokeWidth="2"
          strokeDasharray="60 30 10 30" strokeOpacity="0.7" />
      </g>
      <g className="ring r2">
        <circle cx="100" cy="100" r="76" fill="none" stroke="#FFB547" strokeWidth="2"
          strokeDasharray="4 8" strokeOpacity="0.85" />
      </g>
      <g className="ring r3">
        <circle cx="100" cy="100" r="60" fill="none" stroke="var(--accent)" strokeWidth="3"
          strokeDasharray="90 40" strokeOpacity="0.6" />
      </g>
      <g className="pulse">
        <circle ref={halo} cx="100" cy="100" r="40" fill="url(#core-glow)" />
      </g>
      <circle ref={centro} className="nucleo" cx="100" cy="100" r="14" fill="#EAFBFF" fillOpacity="0.9" />
    </svg>
  );
}
