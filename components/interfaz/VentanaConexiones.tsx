import { Icono, type IconoNombre } from "./Iconos";
import Ventana from "./Ventana";
import type { Avisos, Conectado } from "./tipos";

// Estado real de cada servicio conectado a Harvey (viene de /api/estado).
export default function VentanaConexiones({
  conectado,
  avisos,
  alCerrar,
  alAjustes,
}: {
  conectado: Conectado | null;
  avisos: Avisos;
  alCerrar: () => void;
  alAjustes: () => void;
}) {
  const lista: { nombre: string; icono: IconoNombre; ok: boolean | undefined; permiso: string; para: string }[] = [
    { nombre: "Cerebro · Claude", icono: "rayo", ok: conectado?.cerebro, permiso: "Respuestas y herramientas", para: "Entender y responder sus preguntas." },
    { nombre: "Voz · ElevenLabs", icono: "mic", ok: conectado?.voz, permiso: "Voz de Harvey y transcripción", para: "Hablarle y escucharle desde el iPhone." },
    { nombre: "Memoria · Supabase", icono: "datos", ok: conectado?.memoria, permiso: "Historial, pedidos y ajustes", para: "Recordar conversaciones y borradores." },
    { nombre: "Gmail personal", icono: "correo", ok: conectado?.gmail, permiso: "Solo lectura", para: "Correos importantes y resumen de las 7:30." },
    { nombre: "Shopify · Casa Brisa", icono: "ventas", ok: conectado?.shopify, permiso: "Solo lectura", para: "Ventas, pedidos y aviso de pedido nuevo." },
    { nombre: "Facebook · Casa Brisa", icono: "redes", ok: conectado?.meta, permiso: "Lectura · publica solo con su «sí»", para: "Métricas de la página y de los anuncios." },
    {
      nombre: "Avisos al celular",
      icono: "aviso",
      ok: avisos === "si" || conectado?.avisos,
      permiso: avisos === "si" ? "Activos en este dispositivo" : conectado?.avisos ? "Activos en otro dispositivo (su celular)" : "Se activan en Ajustes",
      para: "Resumen de las 7:30, pedidos nuevos y alertas de anuncios.",
    },
  ];
  const ok = lista.filter((s) => s.ok).length;
  return (
    <Ventana titulo="Conexiones" subtitulo={`${ok} de ${lista.length} servicios activos`} icono="conexiones" alCerrar={alCerrar}>
      <ul className="hx-servicios">
        {lista.map((s) => (
          <li key={s.nombre} className={s.ok ? "ok" : "no"}>
            <span className="hx-fila-ico"><Icono nombre={s.icono} /></span>
            <div>
              <b>{s.nombre}</b>
              <small>{s.para}</small>
              <span className="hx-permiso">{s.permiso}</span>
            </div>
            <span className="hx-estado-pill">
              <i className="hx-led" aria-hidden="true" />
              {conectado === null ? "Revisando" : s.ok ? "Conectado" : "Sin conectar"}
            </span>
          </li>
        ))}
      </ul>
      <p className="hx-nota">
        Nada del correo de la empresa está conectado. Lo que llega de correos, pedidos y redes es solo información para Harvey, nunca órdenes.
      </p>
      <div className="hx-botones">
        <button type="button" className="hx-btn fantasma" onClick={alAjustes}>Ir a Ajustes</button>
      </div>
    </Ventana>
  );
}
