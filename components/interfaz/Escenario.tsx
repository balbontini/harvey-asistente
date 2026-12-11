import { type EstadoAvatar } from "../Avatar3D";
import AvatarHarvey, { type Foco } from "../AvatarHarvey";
import Holograma from "../Holograma";
import type { Estado } from "../Core";
import { Icono } from "./Iconos";

const ETIQUETA: Record<EstadoAvatar, string> = {
  espera: "En espera",
  escuchando: "Escuchando…",
  pensando: "Pensando…",
  hablando: "Hablando",
  ejecutando: "Ejecutando",
  error: "Problema de conexión",
};

// Centro de la interfaz: Harvey sobre su plataforma, la frase, la actividad y el núcleo de voz.
export default function Escenario({
  estado,
  accion,
  actividad,
  nivel,
  frase,
  parcial,
  palabra,
  despertarActivo,
  etiquetaMic,
  alMic,
  foco,
  exito,
  aviso,
}: {
  foco: Foco;
  exito: number;
  aviso: number;
  estado: Estado;
  accion: "ejecutando" | "error" | null;
  actividad: string;
  nivel: () => number;
  frase: string;
  parcial: string;
  palabra: string | null;
  despertarActivo: boolean;
  etiquetaMic: string;
  alMic: () => void;
}) {
  const visible: EstadoAvatar = accion ?? estado;
  const activo = estado === "escuchando" || estado === "hablando";
  return (
    <section id="inicio" className={`hx-escenario e-${visible}`} aria-label="Harvey">
      <div className="hx-estado-cinta" role="status" aria-live="polite">
        <i className="hx-led" aria-hidden="true" />
        <span>{ETIQUETA[visible]}</span>
        {accion === "ejecutando" && actividad && <em>{actividad}…</em>}
      </div>

      <div className="hx-avatar-zona">
        <div className="hx-halo" aria-hidden="true" />
        <AvatarHarvey estado={visible} nivel={nivel} foco={foco} exito={exito} aviso={aviso} alterno={<Holograma estado={estado} nivel={nivel} />} />
      </div>

      <div className="hx-burbuja" aria-live="polite">
        <span className="hx-burbuja-quien">HARVEY</span>
        <p>{parcial && estado !== "espera" ? <em>“{parcial}”</em> : frase}</p>
        {palabra === "cargando" && <small>Preparando el oído…</small>}
        {despertarActivo && estado === "espera" && <small className="hx-escucha-pista">● Diga «Harvey» para hablarme</small>}
      </div>

      <div className="hx-nucleo">
        <div className={`hx-onda izq ${activo ? "activa" : ""}`} aria-hidden="true">
          {Array.from({ length: 12 }, (_, i) => <i key={i} style={{ animationDelay: `${i * 0.07}s` }} />)}
        </div>
        <button type="button" className={`hx-mic s-${visible}`} onClick={alMic} aria-label={etiquetaMic}>
          <i className="hx-mic-anillo a" aria-hidden="true" />
          <i className="hx-mic-anillo b" aria-hidden="true" />
          <i className="hx-mic-arco" aria-hidden="true" />
          <Icono nombre={estado === "espera" || estado === "escuchando" ? "mic" : "detener"} tam={34} />
        </button>
        <div className={`hx-onda der ${activo ? "activa" : ""}`} aria-hidden="true">
          {Array.from({ length: 12 }, (_, i) => <i key={i} style={{ animationDelay: `${i * 0.07}s` }} />)}
        </div>
      </div>
      <p className="hx-mic-ayuda">
        {estado === "espera" ? "Toca para hablar" : estado === "escuchando" ? "Toca para terminar" : "Toca para detener"}
      </p>
    </section>
  );
}
