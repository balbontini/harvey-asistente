import { Icono, type IconoNombre } from "./Iconos";

// Tarjeta holográfica común: esquinas de luz, borde de energía y cabecera.
export default function Panel({
  titulo,
  icono,
  accion,
  id,
  className = "",
  orden = 0,
  children,
}: {
  titulo?: string;
  icono?: IconoNombre;
  accion?: React.ReactNode;
  id?: string;
  className?: string;
  orden?: number;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className={`hx-panel ${className}`} style={{ ["--i" as string]: orden }} aria-label={titulo}>
      <i className="hx-esquina a" aria-hidden="true" />
      <i className="hx-esquina b" aria-hidden="true" />
      {titulo && (
        <header className="hx-panel-cab">
          {icono && <span className="hx-panel-ico"><Icono nombre={icono} tam={16} /></span>}
          <h3>{titulo}</h3>
          {accion && <div className="hx-panel-accion">{accion}</div>}
        </header>
      )}
      {children}
    </section>
  );
}
