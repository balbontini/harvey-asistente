// Íconos de línea de la interfaz de Harvey.
export type IconoNombre =
  | "resumen" | "correo" | "ventas" | "contenido" | "video" | "turno" | "flecha" | "redes" | "aviso"
  | "mic" | "inicio" | "chat" | "herramientas" | "ajustes" | "ubicacion" | "conexiones" | "automatico"
  | "copiar" | "repetir" | "cerrar" | "salir" | "datos" | "mas" | "rayo" | "enviar" | "dinero" | "anuncio"
  | "detener" | "check";

const TRAZOS: Record<IconoNombre, string> = {
  resumen: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6",
  correo: "M3 6h18v12H3zM3 7l9 6 9-6",
  ventas: "M4 19V9M10 19V5M16 19v-7M22 19H2",
  contenido: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  video: "M3 7h12v10H3zM15 11l6-3v8l-6-3",
  turno: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h3",
  flecha: "M9 6l6 6-6 6",
  redes: "M8 12a4 4 0 1 0 8 0 4 4 0 0 0-8 0M12 2v2M12 20v2M2 12h2M20 12h2",
  aviso: "M6 9a6 6 0 0 1 12 0c0 6 3 7 3 7H3s3-1 3-7M10 20a2 2 0 0 0 4 0",
  mic: "M9 4a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v3",
  inicio: "M4 11l8-7 8 7v9h-5v-6h-6v6H4z",
  chat: "M4 5h16v11H9l-5 4z",
  herramientas: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  ajustes: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M19 12l2-1-1-3-2 0-1-2 1-2-3-1-1 2h-2L11 2 8 3l1 2-1 2-2 0-1 3 2 1v1l-2 1 1 3h2l1 2-1 2 3 1 1-2h2l1 2 3-1-1-2 1-2h2l1-3-2-1z",
  ubicacion: "M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11zM12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
  conexiones: "M9 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0M9 7h6M18 10v4M8.5 9l7 6",
  automatico: "M12 3a9 9 0 1 0 9 9M12 7v5l3 2M17 3h4v4M21 3l-5 5",
  copiar: "M8 8h12v12H8zM4 16V4h12",
  repetir: "M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5",
  cerrar: "M6 6l12 12M18 6L6 18",
  salir: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10",
  datos: "M4 20V10M9 20V4M14 20v-8M19 20v-5",
  mas: "M5 12h.01M12 12h.01M19 12h.01",
  rayo: "M13 2L4 14h7l-1 8 9-12h-7z",
  enviar: "M4 12l16-8-6 16-3-7z",
  dinero: "M3 7h18v10H3zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M6 10v4M18 10v4",
  anuncio: "M3 10v4h4l6 4V6L7 10zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12",
  detener: "M7 7h10v10H7z",
  check: "M5 12l5 5 9-10",
};

export function Icono({ nombre, tam = 20, grosor = 1.7 }: { nombre: IconoNombre; tam?: number; grosor?: number }) {
  return (
    <svg width={tam} height={tam} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={nombre === "mas" ? 3.2 : grosor} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={TRAZOS[nombre]} />
    </svg>
  );
}

export function IconoClima({ codigo, tam = 24 }: { codigo: number; tam?: number }) {
  const sol = codigo <= 2;
  const lluvia = codigo >= 51 && codigo < 95;
  return (
    <svg width={tam} height={tam} viewBox="0 0 48 48" aria-hidden="true">
      {sol && <circle cx={codigo === 0 ? 24 : 18} cy={codigo === 0 ? 24 : 18} r="9" fill="#ffcf6b" />}
      {codigo !== 0 && <path d="M14 34h22a8 8 0 0 0 0-16 11 11 0 0 0-21 3 7 7 0 0 0-1 13z" fill="#cfe6ff" fillOpacity="0.92" />}
      {lluvia && <path d="M18 38l-2 5M26 38l-2 5M34 38l-2 5" stroke="#6fc8ff" strokeWidth="2.4" strokeLinecap="round" />}
    </svg>
  );
}
