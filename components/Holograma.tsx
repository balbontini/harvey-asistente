"use client";

import { useEffect, useRef } from "react";
import type { Estado } from "./Core";

// Harvey en holograma: busto de un hombre de traje (mayordomo moderno) con audífono,
// dibujado en líneas de luz. Brilla según el estado y "respira" con la voz.
const TONO: Record<Estado, string> = {
  espera: "#5cc8ff",
  escuchando: "#ffb547",
  pensando: "#9b8cff",
  hablando: "#6fe3ff",
};

export default function Holograma({ estado = "espera", nivel }: { estado?: Estado; nivel?: () => number }) {
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!nivel) return;
    const reducir = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducir) return;
    let id = 0;
    let suave = 0;
    const cuadro = () => {
      suave = suave * 0.75 + (nivel() || 0) * 0.25;
      raiz.current?.style.setProperty("--voz", suave.toFixed(3));
      id = requestAnimationFrame(cuadro);
    };
    id = requestAnimationFrame(cuadro);
    return () => cancelAnimationFrame(id);
  }, [nivel]);

  const c = TONO[estado];
  return (
    <div ref={raiz} className={`holo holo-${estado}`} style={{ ["--tono" as string]: c }} role="img" aria-label="Harvey">
      <svg viewBox="0 0 300 330" className="holo-svg">
        <defs>
          <linearGradient id="hg-cuerpo" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={c} stopOpacity="0.55" />
            <stop offset="70%" stopColor={c} stopOpacity="0.18" />
            <stop offset="100%" stopColor={c} stopOpacity="0" />
          </linearGradient>
          <linearGradient id="hg-cara" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={c} stopOpacity="0.5" />
            <stop offset="100%" stopColor={c} stopOpacity="0.2" />
          </linearGradient>
          <filter id="hg-brillo" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="3" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <pattern id="hg-lineas" width="4" height="4" patternUnits="userSpaceOnUse">
            <rect width="4" height="1.2" fill={c} opacity="0.18" />
          </pattern>
          <linearGradient id="hg-desvanecer" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fff" stopOpacity="1" />
            <stop offset="62%" stopColor="#fff" stopOpacity="1" />
            <stop offset="92%" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <mask id="hg-mascara" maskUnits="userSpaceOnUse" x="0" y="0" width="300" height="330">
            <rect width="300" height="330" fill="url(#hg-desvanecer)" />
          </mask>
          <clipPath id="hg-silueta">
            <path d="M150 34c30 0 50 22 50 56 0 18-4 31-10 42-6 11-14 20-20 24v14c22 6 64 18 84 32 14 10 22 30 24 58v40H22v-40c2-28 10-48 24-58 20-14 62-26 84-32v-14c-6-4-14-13-20-24-6-11-10-24-10-42 0-34 20-56 50-56z" />
          </clipPath>
        </defs>

        <ellipse cx="150" cy="306" rx="96" ry="12" fill="none" stroke={c} strokeOpacity="0.5" className="holo-base" />
        <ellipse cx="150" cy="306" rx="60" ry="7" fill={c} fillOpacity="0.35" filter="url(#hg-brillo)" />

        <g mask="url(#hg-mascara)">
        <g filter="url(#hg-brillo)" className="holo-figura">
          {/* Cuerpo: hombros y saco */}
          <path d="M130 170c-22 6-64 18-84 32-14 10-22 30-24 58v40h256v-40c-2-28-10-48-24-58-20-14-62-26-84-32" fill="url(#hg-cuerpo)" />
          <path d="M130 170c-22 6-64 18-84 32-14 10-22 30-24 58v40M170 170c22 6 64 18 84 32 14 10 22 30 24 58v40" fill="none" stroke={c} strokeWidth="1.6" />
          {/* Solapas y corbata */}
          <path d="M130 170l20 46 20-46" fill="none" stroke={c} strokeWidth="1.4" />
          <path d="M112 180l38 70 38-70" fill="none" stroke={c} strokeOpacity="0.7" strokeWidth="1.2" />
          <path d="M146 214l4-8 4 8-4 40z" fill={c} fillOpacity="0.55" />
          {/* Cuello */}
          <path d="M130 156v16c8 6 32 6 40 0v-16" fill="url(#hg-cara)" stroke={c} strokeWidth="1.3" />
          {/* Cabeza */}
          <path d="M150 34c30 0 50 22 50 56 0 18-4 31-10 42-7 13-18 24-40 24s-33-11-40-24c-6-11-10-24-10-42 0-34 20-56 50-56z" fill="url(#hg-cara)" stroke={c} strokeWidth="1.6" />
          {/* Pelo corto */}
          <path d="M101 82c0-30 20-50 49-50s49 20 49 50c-6-14-14-22-26-26-10 6-30 8-50 4-10 6-18 12-22 22z" fill={c} fillOpacity="0.45" />
          {/* Malla holográfica de la cara */}
          <path d="M108 76c28 6 56 6 84 0M104 92c30 5 62 5 92 0M106 118c28 6 60 6 88 0M114 134c24 5 48 5 72 0M150 38v118M126 44c-8 30-8 70 4 106M174 44c8 30 8 70-4 106" fill="none" stroke={c} strokeOpacity="0.22" strokeWidth="0.7" />
          {/* Rasgos */}
          <path d="M124 96c6-3 14-3 20 0M156 96c6-3 14-3 20 0" stroke={c} strokeWidth="1.6" fill="none" />
          <ellipse cx="134" cy="106" rx="6" ry="2.6" fill="#eaffff" className="holo-ojo" />
          <ellipse cx="166" cy="106" rx="6" ry="2.6" fill="#eaffff" className="holo-ojo" />
          <path d="M150 110v16l-5 4" stroke={c} strokeOpacity="0.8" strokeWidth="1.2" fill="none" />
          <path d="M138 140c8 4 16 4 24 0" stroke={c} strokeWidth="1.5" fill="none" className="holo-boca" />
          {/* Audífono con micrófono */}
          <path d="M100 96c-2-36 22-60 50-60s52 24 50 60" fill="none" stroke={c} strokeWidth="2.2" />
          <rect x="92" y="92" width="12" height="26" rx="6" fill={c} fillOpacity="0.6" stroke={c} />
          <rect x="196" y="92" width="12" height="26" rx="6" fill={c} fillOpacity="0.6" stroke={c} />
          <path d="M98 116c0 18 10 28 30 30" fill="none" stroke={c} strokeWidth="1.6" />
          <circle cx="130" cy="146" r="3" fill="#eaffff" />
          {/* Circuitos en el pecho */}
          <path d="M70 236h28l10-10h16M230 236h-28l-10-10h-16M60 262h40M240 262h-40" stroke={c} strokeOpacity="0.55" strokeWidth="1" fill="none" />
          <circle cx="124" cy="226" r="2" fill={c} />
          <circle cx="176" cy="226" r="2" fill={c} />
        </g>
        </g>

        {/* Líneas de escaneo dentro de la silueta */}
        <rect x="0" y="0" width="300" height="300" fill="url(#hg-lineas)" clipPath="url(#hg-silueta)" className="holo-scan" />
        <rect x="20" y="0" width="260" height="14" fill={c} opacity="0.18" clipPath="url(#hg-silueta)" className="holo-barrido" />
      </svg>
    </div>
  );
}
