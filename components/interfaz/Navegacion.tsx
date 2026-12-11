"use client";

import { useEffect, useState } from "react";
import { logout } from "@/app/login/actions";
import { Icono, type IconoNombre } from "./Iconos";

export type Destino =
  | "inicio" | "chat" | "herramientas" | "datos"
  | "contenido" | "videos" | "conexiones" | "automatizaciones" | "ajustes";

type Item = { id: Destino; etiqueta: string; icono: IconoNombre; seccion?: boolean };

export const DESTINOS: Item[] = [
  { id: "inicio", etiqueta: "Inicio", icono: "inicio", seccion: true },
  { id: "chat", etiqueta: "Conversación", icono: "chat", seccion: true },
  { id: "herramientas", etiqueta: "Herramientas", icono: "herramientas", seccion: true },
  { id: "datos", etiqueta: "Datos", icono: "datos", seccion: true },
  { id: "contenido", etiqueta: "Contenido", icono: "contenido" },
  { id: "videos", etiqueta: "Videos", icono: "video" },
  { id: "conexiones", etiqueta: "Conexiones", icono: "conexiones" },
  { id: "automatizaciones", etiqueta: "Automático", icono: "automatico" },
];

// Sección visible ahora (para marcar la navegación).
export function useSeccionActiva(ids: string[]) {
  const [activa, setActiva] = useState(ids[0]);
  useEffect(() => {
    const vistos = new Map<string, number>();
    const io = new IntersectionObserver(
      (entradas) => {
        for (const e of entradas) vistos.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0);
        let mejor = activa;
        let max = 0;
        for (const [id, r] of vistos) if (r > max) [mejor, max] = [id, r];
        if (max > 0) setActiva(mejor);
      },
      { threshold: [0.15, 0.4, 0.7] },
    );
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.join(",")]);
  return activa;
}

// Riel lateral (PC/tablet).
export function NavLateral({
  activa,
  abierta,
  alIr,

}: {
  activa: string;
  abierta: Destino | null;
  alIr: (d: Destino) => void;

}) {
  return (
    <nav className="hx-riel" aria-label="Navegación principal">
      <div className="hx-riel-logo" aria-hidden="true">
        <span>H</span>
      </div>
      <ul>
        {DESTINOS.map((d) => {
          const marcado = abierta ? abierta === d.id : d.seccion && activa === d.id;
          return (
            <li key={d.id}>
              <button
                type="button"
                className={`hx-riel-btn ${marcado ? "activo" : ""}`}
                onClick={() => alIr(d.id)}
                aria-current={marcado ? "page" : undefined}
              >
                <Icono nombre={d.icono} tam={21} />
                <span>{d.etiqueta}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="hx-riel-pie">
        <button type="button" className={`hx-riel-btn ${abierta === "ajustes" ? "activo" : ""}`} onClick={() => alIr("ajustes")}>
          <Icono nombre="ajustes" tam={21} />
          <span>Ajustes</span>
        </button>
        <form action={logout}>
          <button type="submit" className="hx-riel-btn">
            <Icono nombre="salir" tam={21} />
            <span>Salir</span>
          </button>
        </form>
      </div>
    </nav>
  );
}

// Barra inferior (celular) con el micrófono al centro y el menú "Más".
export function NavMovil({
  activa,
  estadoMic,
  etiquetaMic,
  alMic,
  alIr,
}: {
  activa: string;
  estadoMic: string;
  etiquetaMic: string;
  alMic: () => void;
  alIr: (d: Destino) => void;
}) {
  const [menu, setMenu] = useState(false);
  const ir = (d: Destino) => {
    setMenu(false);
    alIr(d);
  };
  useEffect(() => {
    if (!menu) return;
    const t = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("keydown", t);
    return () => document.removeEventListener("keydown", t);
  }, [menu]);
  const btn = (d: Destino, etiqueta: string, icono: IconoNombre) => (
    <button type="button" className={`hx-dock-btn ${activa === d ? "activo" : ""}`} onClick={() => ir(d)} aria-current={activa === d ? "page" : undefined}>
      <Icono nombre={icono} tam={22} />
      <span>{etiqueta}</span>
    </button>
  );
  return (
    <>
      {menu && (
        <div className="hx-hoja-velo" onClick={() => setMenu(false)}>
          <div className="hx-hoja" role="menu" aria-label="Más secciones" onClick={(e) => e.stopPropagation()}>
            <span className="hx-hoja-asa" aria-hidden="true" />
            {(["herramientas", "contenido", "videos", "conexiones", "automatizaciones", "ajustes"] as Destino[]).map((id) => {
              const d = DESTINOS.find((x) => x.id === id) ?? { id, etiqueta: "Ajustes", icono: "ajustes" as IconoNombre };
              return (
                <button key={id} type="button" role="menuitem" className="hx-hoja-btn" onClick={() => ir(id)}>
                  <span className="hx-hoja-ico"><Icono nombre={d.icono} /></span>
                  {d.etiqueta === "Automático" ? "Automatizaciones" : d.etiqueta}
                  <Icono nombre="flecha" tam={16} />
                </button>
              );
            })}
          </div>
        </div>
      )}
      <nav className="hx-dock" aria-label="Navegación">
        {btn("inicio", "Inicio", "inicio")}
        {btn("chat", "Chat", "chat")}
        <button type="button" className={`hx-dock-mic s-${estadoMic}`} onClick={alMic} aria-label={etiquetaMic}>
          <Icono nombre={estadoMic === "espera" || estadoMic === "escuchando" ? "mic" : "detener"} tam={26} />
        </button>
        {btn("datos", "Datos", "datos")}
        <button type="button" className={`hx-dock-btn ${menu ? "activo" : ""}`} onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-haspopup="menu">
          <Icono nombre="mas" tam={22} />
          <span>Más</span>
        </button>
      </nav>
    </>
  );
}
