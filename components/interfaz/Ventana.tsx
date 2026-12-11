"use client";

import { useEffect, useRef, useState } from "react";
import { Icono, type IconoNombre } from "./Iconos";

// Sistema único de ventanas holográficas: cabecera, cierre (Esc, botón, fondo),
// animación de entrada/salida y foco atrapado dentro.
export default function Ventana({
  titulo,
  subtitulo,
  icono,
  alCerrar,
  ancho = "normal",
  children,
}: {
  titulo: string;
  subtitulo?: string;
  icono: IconoNombre;
  alCerrar: () => void;
  ancho?: "normal" | "ancho";
  children: React.ReactNode;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const [saliendo, setSaliendo] = useState(false);
  const idTitulo = `vt-${titulo.toLowerCase().replace(/[^a-z]/g, "")}`;

  const cerrar = () => {
    const reducir = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducir) return alCerrar();
    setSaliendo(true);
    setTimeout(alCerrar, 180);
  };
  const cerrarRef = useRef(cerrar);
  cerrarRef.current = cerrar;

  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null;
    const el = caja.current;
    el?.querySelector<HTMLElement>("[data-cerrar]")?.focus({ preventScroll: true });
    const desborde = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        cerrarRef.current();
      }
      if (e.key !== "Tab" || !el) return;
      const f = el.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), a[href], video, [tabindex]:not([tabindex="-1"])');
      if (!f.length) return;
      const primero = f[0];
      const ultimo = f[f.length - 1];
      if (e.shiftKey && document.activeElement === primero) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primero.focus();
      }
    };
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("keydown", tecla);
      document.body.style.overflow = desborde;
      previo?.focus?.({ preventScroll: true });
    };
  }, []);

  return (
    <div className={`hx-velo ${saliendo ? "saliendo" : ""}`} onClick={cerrar}>
      <div
        ref={caja}
        className={`hx-ventana ${ancho === "ancho" ? "ancha" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        onClick={(e) => e.stopPropagation()}
      >
        <i className="hx-esquina a" aria-hidden="true" />
        <i className="hx-esquina b" aria-hidden="true" />
        <header className="hx-ventana-cab">
          <span className="hx-ventana-ico"><Icono nombre={icono} tam={20} /></span>
          <div>
            <h2 id={idTitulo}>{titulo}</h2>
            {subtitulo && <p>{subtitulo}</p>}
          </div>
          <button type="button" className="hx-icono-btn" onClick={cerrar} aria-label={`Cerrar ${titulo}`} data-cerrar>
            <Icono nombre="cerrar" />
          </button>
        </header>
        <div className="hx-ventana-cuerpo">{children}</div>
      </div>
    </div>
  );
}

// Interruptor accesible (checkbox con apariencia de switch).
export function Interruptor({
  etiqueta,
  nota,
  activo,
  alCambiar,
  deshabilitado,
}: {
  etiqueta: string;
  nota?: string;
  activo: boolean;
  alCambiar: () => void;
  deshabilitado?: boolean;
}) {
  return (
    <label className={`hx-switch-fila ${deshabilitado ? "off" : ""}`}>
      <span className="hx-switch-txt">
        <span>{etiqueta}</span>
        {nota && <small>{nota}</small>}
      </span>
      <input type="checkbox" className="hx-switch" checked={activo} onChange={alCambiar} disabled={deshabilitado} />
    </label>
  );
}
