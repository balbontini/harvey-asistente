import { Icono, type IconoNombre } from "./Iconos";
import Ventana from "./Ventana";
import type { Avisos, Conectado } from "./tipos";

// Las tareas automáticas que ya funcionan en el servidor (pg_cron en Supabase y webhook de Shopify).
export default function VentanaAutomatizaciones({
  conectado,
  avisos,
  alCerrar,
  alResumen,
}: {
  conectado: Conectado | null;
  avisos: Avisos;
  alCerrar: () => void;
  alResumen: () => void;
}) {
  const tareas: { titulo: string; cuando: string; icono: IconoNombre; que: string; activa: boolean; requiere: string }[] = [
    {
      titulo: "Resumen de la mañana",
      cuando: "Todos los días · 7:30 (hora de Chile)",
      icono: "resumen",
      que: "Correos importantes, pedidos de la noche, gastos, informes y métricas de redes. Te llega un aviso y Harvey te lo lee.",
      activa: Boolean(conectado?.memoria),
      requiere: "Memoria conectada",
    },
    {
      titulo: "Vigilancia de anuncios",
      cuando: "Cada hora · a los :15",
      icono: "anuncio",
      que: "Revisa las campañas de Meta y le avisa si una gasta más de $10.000 en el día sin ventas. Renueva el permiso de Meta cada semana.",
      activa: Boolean(conectado?.meta),
      requiere: "Facebook conectado",
    },
    {
      titulo: "Aviso de pedido nuevo",
      cuando: "Al instante",
      icono: "ventas",
      que: "Cuando entra un pedido en Casa Brisa, lo guarda y te avisa: «Nuevo pedido».",
      activa: Boolean(conectado?.shopify),
      requiere: "Shopify conectado",
    },
  ];
  return (
    <Ventana titulo="Automatizaciones" subtitulo="Lo que Harvey hace solo, sin que se lo pida" icono="automatico" alCerrar={alCerrar}>
      <ol className="hx-tareas">
        {tareas.map((t) => (
          <li key={t.titulo} className={t.activa ? "ok" : "no"}>
            <span className="hx-fila-ico"><Icono nombre={t.icono} /></span>
            <div>
              <b>{t.titulo}</b>
              <span className="hx-permiso">{t.cuando}</span>
              <small>{t.que}</small>
            </div>
            <span className="hx-estado-pill"><i className="hx-led" aria-hidden="true" />{t.activa ? "Activa" : t.requiere}</span>
          </li>
        ))}
      </ol>
      {avisos !== "si" && !conectado?.avisos && <p className="hx-nota alerta">Los avisos están apagados en este dispositivo: actívelos en Ajustes para recibirlos aquí.</p>}
      <div className="hx-botones">
        <button type="button" className="hx-btn" onClick={alResumen}>Leer el resumen de hoy</button>
      </div>
    </Ventana>
  );
}
