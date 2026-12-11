"use client";

import { useEffect, useState } from "react";
import { miles } from "./tipos";

type Pub = {
  id: string;
  red: "instagram" | "facebook";
  cuenta: string;
  tipo: "reel" | "historia" | "post" | "video";
  fecha: string;
  texto: string;
  enlace: string | null;
  alcance: number | null;
  vistas: number | null;
  interacciones: number | null;
};
type Bandeja = { cuenta: string; red: string; sinLeer: number | null; error?: string };
type Datos = { publicaciones: Pub[] | null; mensajes: Bandeja[]; diaria: { activo: boolean; cuentas: string[]; hora: number } | null };

const TIPO: Record<Pub["tipo"], string> = { reel: "Reel", historia: "Historia", post: "Post", video: "Video" };
const cuando = (iso: string) =>
  new Intl.DateTimeFormat("es-CL", { weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" }).format(new Date(iso));

// Pestaña «Redes»: cada publicación de todas sus cuentas con su alcance, y los mensajes sin leer.
export default function Publicaciones() {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let vivo = true;
    fetch("/api/redes", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => vivo && setDatos(d))
      .catch(() => vivo && setError(true));
    return () => {
      vivo = false;
    };
  }, []);

  const conMensajes = datos?.mensajes.filter((m) => (m.sinLeer ?? 0) > 0) ?? [];
  const sinPermiso = datos?.mensajes.some((m) => m.error);

  return (
    <>
      <div className="hx-modulo">
        <p className="hx-modulo-tit">Mensajes sin leer</p>
        {!datos && !error && <p className="hx-mut">Revisando bandejas…</p>}
        {datos && !conMensajes.length && <p className="hx-mut">{sinPermiso ? "Nada pendiente en lo que puedo ver (algunas cuentas no me dejan leer sus mensajes)." : "Nada pendiente. Todo al día."}</p>}
        <ul className="hx-ranking">
          {conMensajes.map((m) => (
            <li key={m.red + m.cuenta} className="alerta">
              <span>{m.cuenta}</span>
              <b>
                {m.sinLeer} sin leer · {m.red === "instagram" ? "Instagram" : "Messenger"}
              </b>
            </li>
          ))}
        </ul>
        {datos?.diaria?.activo && (
          <p className="hx-mut">
            Recordatorio diario: {datos.diaria.cuentas.join(", ")} · aviso a las {datos.diaria.hora}:15 si falta.
          </p>
        )}
      </div>
      <div className="hx-modulo">
        <p className="hx-modulo-tit">Publicaciones · últimos 7 días</p>
        {error && <p className="hx-mut">No pude leer las publicaciones.</p>}
        {!datos && !error && <p className="hx-mut">Cargando publicaciones…</p>}
        {datos && !datos.publicaciones?.length && <p className="hx-mut">Sin publicaciones esta semana (o falta conectar las cuentas).</p>}
        <ul className="hx-ranking">
          {datos?.publicaciones?.map((p) => (
            <li key={p.id} className={p.alcance !== null && p.alcance < 50 ? "neutro" : ""}>
              <span>
                {p.cuenta} · {TIPO[p.tipo]}
              </span>
              <b>{miles(p.alcance ?? p.vistas)} personas</b>
              <small>
                {cuando(p.fecha)} · {miles(p.interacciones)} interacciones
                {p.vistas !== null ? ` · ${miles(p.vistas)} vistas` : ""}
                {p.texto ? ` · «${p.texto.slice(0, 40)}»` : ""}
                {p.enlace && (
                  <>
                    {" · "}
                    <a href={p.enlace} target="_blank" rel="noreferrer">
                      ver
                    </a>
                  </>
                )}
              </small>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
