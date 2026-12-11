import { logout } from "@/app/login/actions";
import { Icono } from "./Iconos";
import Ventana, { Interruptor } from "./Ventana";
import type { Avisos, Gasto } from "./tipos";
import Memoria from "./Memoria";
import SelectorVoz from "./SelectorVoz";
import Acceso from "./Acceso";
import Atajos from "./Atajos";

// Ajustes agrupados por sección. Cada control llama a la función real de HarveyApp.
export default function VentanaAjustes(p: {
  alCerrar: () => void;
  vozActiva: boolean;
  cambiarVoz: () => void;
  seguir: boolean;
  cambiarSeguir: () => void;
  alAbrir: boolean;
  cambiarAlAbrir: () => void;
  despertarActivo: boolean;
  cambiarDespertar: () => void;
  avisos: Avisos;
  cambiarAvisos: () => void;
  mensaje: string;
  gasto: Gasto | null;
  alConexiones: () => void;
}) {
  return (
    <Ventana titulo="Ajustes" subtitulo="Voz, avisos y cuenta" icono="ajustes" alCerrar={p.alCerrar} ancho="ancho">
      {p.mensaje && <p className="hx-nota destacada" role="status">{p.mensaje}</p>}

      <div className="hx-secciones">
        <fieldset className="hx-seccion">
          <legend><Icono nombre="mic" tam={16} /> Voz y escucha</legend>
          <Interruptor etiqueta="Respuestas en voz alta" activo={p.vozActiva} alCambiar={p.cambiarVoz} />
          <SelectorVoz />
          <Interruptor
            etiqueta="Seguir escuchando después de responder"
            nota="Tras cada respuesta, el micrófono queda abierto unos segundos para que siga preguntando sin decir «Harvey»."
            activo={p.seguir}
            alCambiar={p.cambiarSeguir}
          />
          <Interruptor
            etiqueta="Escuchar apenas se abre Harvey"
            nota="Al abrir la app (o volver a ella), Harvey empieza a escucharle sin tocar nada. Ideal con «Oye Siri, Harvey»."
            activo={p.alAbrir}
            alCambiar={p.cambiarAlAbrir}
          />
          <Interruptor
            etiqueta="Despertar diciendo «Harvey»"
            nota="Funciona con Harvey abierto en pantalla. Con el teléfono bloqueado, use «Oye Siri, Harvey»."
            activo={p.despertarActivo}
            alCambiar={p.cambiarDespertar}
          />
        </fieldset>

        <fieldset className="hx-seccion">
          <legend><Icono nombre="aviso" tam={16} /> Avisos</legend>
          <Interruptor
            etiqueta="Avisos en este dispositivo"
            nota={
              p.avisos === "no-soportado"
                ? "En iPhone funcionan solo con Harvey instalado en la pantalla de inicio."
                : p.avisos === "bloqueado"
                  ? "Bloqueados: actívelos en Ajustes del teléfono → Notificaciones → Harvey."
                  : "Te avisa a las 7:30 cuando tu resumen está listo, y con cada pedido nuevo."
            }
            activo={p.avisos === "si"}
            alCambiar={p.cambiarAvisos}
            deshabilitado={p.avisos === "no-soportado" || p.avisos === "bloqueado"}
          />
        </fieldset>

        <fieldset className="hx-seccion">
          <legend><Icono nombre="dinero" tam={16} /> Gasto estimado del mes</legend>
          {p.gasto?.configurado ? (
            <ul className="hx-datos-lista">
              <li><span>Claude</span><b>US${p.gasto.claudeUsd.toFixed(2)} <small>(tope sugerido US$10)</small></b></li>
              <li><span>Voz</span><b>{p.gasto.caracteresVoz.toLocaleString("es-CL")} caracteres</b></li>
              <li><span>Oído</span><b>{Math.round(p.gasto.segundosOido / 60)} min transcritos</b></li>
            </ul>
          ) : (
            <p className="hx-mut">Disponible cuando la memoria esté conectada.</p>
          )}
        </fieldset>

        <Memoria />

        <Atajos />

        <fieldset className="hx-seccion">
          <legend><Icono nombre="conexiones" tam={16} /> Conexiones y créditos</legend>
          <Acceso />
          <button type="button" className="hx-fila" onClick={p.alConexiones}>
            <span className="hx-fila-ico"><Icono nombre="conexiones" /></span>
            <span className="hx-fila-txt"><span>Ver estado de las conexiones</span><small>Gmail, Shopify, Facebook, voz y memoria</small></span>
            <Icono nombre="flecha" tam={16} />
          </button>
          <p className="hx-mut pequeno">
            Personaje 3D de Harvey: «Business_Male_03» de Microsoft Rocketbox (licencia MIT, github.com/microsoft/Microsoft-Rocketbox). Respaldo holográfico: escaneo «Lee Perry-Smith» de Infinite-Realities, CC BY 3.0.
          </p>
        </fieldset>
      </div>

      <div className="hx-botones">
        <button type="button" className="hx-btn fantasma" onClick={p.alCerrar}>Cerrar</button>
        <form action={logout}>
          <button type="submit" className="hx-btn peligro"><Icono nombre="salir" tam={16} /> Cerrar sesión</button>
        </form>
      </div>
    </Ventana>
  );
}
