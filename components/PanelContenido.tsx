"use client";

import { useCallback, useEffect, useState } from "react";
import Ventana from "./interfaz/Ventana";

type Borrador = {
  id: number;
  creado: string;
  marca: string;
  red: string;
  texto: string;
  idea_imagen: string;
  hashtags: string;
  horario: string;
  estado: string;
  publicado_en: string | null;
};

export default function PanelContenido({ alCerrar }: { alCerrar: () => void }) {
  const [borradores, setBorradores] = useState<Borrador[] | null>(null);
  const [publicados, setPublicados] = useState<Borrador[]>([]);
  const [puedePublicar, setPuedePublicar] = useState(false);
  const [paginas, setPaginas] = useState<string[]>([]);
  const [aviso, setAviso] = useState("");
  const [confirmar, setConfirmar] = useState<Borrador | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    const r = await fetch("/api/contenido", { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    setBorradores(d.borradores ?? []);
    setPublicados(d.publicados ?? []);
    setPuedePublicar(Boolean(d.puedePublicar));
    setPaginas(d.paginas ?? []);
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const copiar = async (b: Borrador) => {
    const texto = b.hashtags ? `${b.texto}\n\n${b.hashtags}` : b.texto;
    try {
      await navigator.clipboard.writeText(texto);
      setAviso(`Copiado el borrador #${b.id}. Péguelo en Instagram o Facebook.`);
    } catch {
      setAviso("No pude copiar; mantenga presionado el texto para copiarlo.");
    }
  };

  const accion = async (b: Borrador, cual: "descartar" | "publicar") => {
    setOcupado(true);
    setAviso("");
    const r = await fetch("/api/contenido", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accion: cual, id: b.id, confirmado: cual === "publicar" }),
    });
    const d = await r.json().catch(() => ({}));
    setOcupado(false);
    setConfirmar(null);
    setAviso(r.ok ? (cual === "publicar" ? d.mensaje : `Borrador #${b.id} descartado.`) : d.error ?? "Algo falló.");
    cargar();
  };

  const sePuedePublicarEn = (marca: string) =>
    puedePublicar && paginas.some((p) => p.toLowerCase().includes(marca.toLowerCase()) || marca.toLowerCase().includes(p.toLowerCase()));

  return (
    <Ventana titulo="Contenido" subtitulo="Borradores para sus redes" icono="contenido" alCerrar={alCerrar} ancho="ancho">
      <p className="hx-nota">
        Pídele a Harvey, por ejemplo: «hazme 3 posts para La Caldera de este fin de semana». Aquí quedan los borradores.
      </p>
      {aviso && <p className="hx-nota destacada" role="status">{aviso}</p>}

      {borradores === null && <p className="hx-mut">Cargando…</p>}
      {borradores?.length === 0 && <p className="hx-vacio">No hay borradores pendientes.</p>}

      <div className="hx-tarjetas">
        {borradores?.map((b) => (
          <article key={b.id} className="hx-tarjeta">
            <header className="hx-tarjeta-cab">
              <span className="hx-etiqueta-pill">#{b.id} · {b.marca} · {b.red}</span>
              {b.horario && <span className="hx-mut pequeno">🕒 {b.horario}</span>}
            </header>
            <p className="hx-tarjeta-texto">{b.texto}</p>
            {b.hashtags && <p className="hx-tags">{b.hashtags}</p>}
            {b.idea_imagen && <p className="hx-mut pequeno">📷 {b.idea_imagen}</p>}
            <div className="hx-botones">
              <button type="button" className="hx-btn fantasma" onClick={() => copiar(b)}>Copiar</button>
              <button type="button" className="hx-btn fantasma" onClick={() => accion(b, "descartar")} disabled={ocupado}>Descartar</button>
              {sePuedePublicarEn(b.marca) && (
                <button type="button" className="hx-btn" onClick={() => setConfirmar(b)} disabled={ocupado}>Publicar</button>
              )}
            </div>
          </article>
        ))}
      </div>

      {publicados.length > 0 && (
        <div className="hx-seccion">
          <p className="hx-etiqueta">Publicados recientemente</p>
          {publicados.map((b) => (
            <p key={b.id} className="hx-mut">✓ #{b.id} {b.marca}: {b.texto.slice(0, 70)}…</p>
          ))}
        </div>
      )}

      {confirmar && (
        <div className="hx-confirmar" role="alertdialog" aria-labelledby="titulo-confirmar">
          <p id="titulo-confirmar">
            ¿Lo publico? Se publicará el borrador #{confirmar.id} en la página de Facebook de {confirmar.marca}.
          </p>
          <div className="hx-botones">
            <button type="button" className="hx-btn fantasma" onClick={() => setConfirmar(null)}>No, todavía no</button>
            <button type="button" className="hx-btn" onClick={() => accion(confirmar, "publicar")} disabled={ocupado}>
              {ocupado ? "Publicando…" : "Sí, publicar"}
            </button>
          </div>
        </div>
      )}
    </Ventana>
  );
}
