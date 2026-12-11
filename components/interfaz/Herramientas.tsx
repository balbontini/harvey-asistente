import { Icono, type IconoNombre } from "./Iconos";
import Panel from "./Panel";

export type Herramienta = { etiqueta: string; icono: IconoNombre; accion: () => void; nota: string };
export type Atajo = { titulo: string; sub: string; icono: IconoNombre; accion: () => void };

// Barra de herramientas de Harvey + atajos de voz. Todas ejecutan acciones reales.
export default function Herramientas({
  herramientas,
  atajos,
  ocupado,
  orden,
}: {
  herramientas: Herramienta[];
  atajos: Atajo[];
  ocupado: boolean;
  orden: number;
}) {
  return (
    <Panel id="herramientas" titulo="Herramientas" icono="herramientas" className="hx-herramientas" orden={orden}>
      <div className="hx-herr-grid">
        {herramientas.map((h, i) => (
          <button key={h.etiqueta} type="button" className="hx-herr" onClick={h.accion} style={{ ["--j" as string]: i }} title={h.nota}>
            <span className="hx-herr-ico"><Icono nombre={h.icono} tam={22} /></span>
            <span className="hx-herr-txt">
              <b>{h.etiqueta}</b>
              <small>{h.nota}</small>
            </span>
          </button>
        ))}
      </div>
      <p className="hx-sub-tit">Pregúntele rápido</p>
      <div className="hx-atajos">
        {atajos.map((a) => (
          <button key={a.titulo} type="button" className="hx-atajo" onClick={a.accion} disabled={ocupado}>
            <Icono nombre={a.icono} tam={16} />
            <span>{a.titulo}</span>
            <small>{a.sub}</small>
          </button>
        ))}
      </div>
    </Panel>
  );
}
