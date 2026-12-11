import { Icono } from "./Iconos";
import type { Avisos, Conectado, Gasto } from "./tipos";

// Barra superior: marca, saludo y los indicadores reales del sistema.
export default function BarraSuperior({
  saludo,
  nombre,
  fecha,
  gasto,
  conectado,
  avisos,
  correosNoLeidos,
  alConexiones,
  alAjustes,
}: {
  saludo: string;
  nombre: string;
  fecha: string;
  gasto: Gasto | null;
  conectado: Conectado | null;
  avisos: Avisos;
  correosNoLeidos: number | null;
  alConexiones: () => void;
  alAjustes: () => void;
}) {
  const servicios = conectado
    ? [conectado.cerebro, conectado.voz, conectado.memoria, conectado.gmail, conectado.shopify, conectado.meta]
    : [];
  const ok = servicios.filter(Boolean).length;
  const todo = servicios.length > 0 && ok === servicios.length;
  return (
    <header id="barra" className="hx-barra" style={{ ["--i" as string]: 0 }}>
      <div className="hx-marca">
        <span className="hx-marca-nombre">HARVEY</span>
        <span className="hx-marca-sub">Centro de mando</span>
      </div>
      <div className="hx-saludo">
        <h1>
          {saludo.replace(", Tomás.", ",")} <span>{nombre}</span>
        </h1>
        <p>{fecha}</p>
      </div>
      <div className="hx-chips" role="list">
        {correosNoLeidos != null && (
          <span className="hx-chip" role="listitem">
            <Icono nombre="correo" tam={15} />
            {correosNoLeidos} sin leer
          </span>
        )}
        {gasto?.configurado && (
          <span className={`hx-chip ${gasto.claudeUsd > 8 ? "alerta" : ""}`} role="listitem" title="Gasto estimado de Claude este mes (tope US$10)">
            <Icono nombre="dinero" tam={15} />
            US${gasto.claudeUsd.toFixed(2)} / 10
          </span>
        )}
        <button type="button" className={`hx-chip boton ${todo ? "ok" : "alerta"}`} onClick={alConexiones}>
          <i className="hx-led" aria-hidden="true" />
          {conectado ? `${ok}/${servicios.length} sistemas` : "Revisando…"}
        </button>
        <span className={`hx-chip ${avisos === "si" || conectado?.avisos ? "ok" : ""}`} role="listitem">
          <Icono nombre="aviso" tam={15} />
          {avisos === "si" ? "Avisos activos" : conectado?.avisos ? "Avisos en su celular" : "Avisos apagados"}
        </span>
      </div>
      <button type="button" className="hx-icono-btn hx-barra-ajustes" onClick={alAjustes} aria-label="Ajustes">
        <Icono nombre="ajustes" />
      </button>
    </header>
  );
}
