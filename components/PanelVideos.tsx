"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Ventana, { Interruptor } from "./interfaz/Ventana";
import { Icono } from "./interfaz/Iconos";

type Video = {
  id: number;
  creado: string;
  tipo: "camara" | "fotos";
  estado: "pendiente" | "procesando" | "listo" | "error";
  detalle: string | null;
  error: string | null;
  url: string | null;
};

const MAX = 50 * 1024 * 1024;
const ESTADO: Record<Video["estado"], string> = {
  pendiente: "En cola…",
  procesando: "Editando…",
  listo: "Listo",
  error: "Error",
};

function subirConProgreso(url: string, archivo: File, alAvanzar: (p: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    x.setRequestHeader("Content-Type", archivo.type || "application/octet-stream");
    x.upload.onprogress = (e) => e.lengthComputable && alAvanzar(e.loaded / e.total);
    x.onload = () => (x.status < 300 ? resolve() : reject(new Error(`Subida falló (${x.status})`)));
    x.onerror = () => reject(new Error("Se cortó la conexión al subir"));
    x.send(archivo);
  });
}

export default function PanelVideos({ alCerrar }: { alCerrar: () => void }) {
  const [tipo, setTipo] = useState<"camara" | "fotos">("camara");
  const [archivos, setArchivos] = useState<File[]>([]);
  const [marca, setMarca] = useState("Casa Brisa");
  const [tema, setTema] = useState("");
  const [narrar, setNarrar] = useState(true);
  const [progreso, setProgreso] = useState<number | null>(null);
  const [aviso, setAviso] = useState("");
  const [videos, setVideos] = useState<Video[] | null>(null);
  const [configurado, setConfigurado] = useState(true);
  const entrada = useRef<HTMLInputElement>(null);

  const cargar = useCallback(async () => {
    const r = await fetch("/api/video", { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    setVideos(d.videos ?? []);
    setConfigurado(d.configurado !== false);
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  // Mientras haya trabajos en curso, revisa cada 10 segundos.
  useEffect(() => {
    if (!videos?.some((v) => v.estado === "pendiente" || v.estado === "procesando")) return;
    const id = setInterval(cargar, 10000);
    return () => clearInterval(id);
  }, [videos, cargar]);

  const elegir = (lista: FileList | null) => {
    const a = Array.from(lista ?? []);
    const grandes = a.filter((f) => f.size > MAX);
    if (grandes.length) {
      setAviso(`«${grandes[0].name}» pesa ${(grandes[0].size / 1048576).toFixed(0)} MB; el máximo es 50 MB. Grabe en 1080p o un clip más corto.`);
      return;
    }
    setAviso("");
    const elegidos = tipo === "camara" ? a.slice(0, 1) : a.slice(0, 10);
    setArchivos(elegidos);
    // En «Hablando a cámara» la subida parte sola: en el celular el botón «Editar video» quedaba fuera de la vista.
    if (tipo === "camara" && elegidos.length && configurado) void enviar(elegidos);
  };

  const enviar = async (lista: File[] = archivos) => {
    if (!lista.length) return;
    setAviso("");
    setProgreso(0);
    try {
      const p = await fetch("/api/video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accion: "preparar", archivos: lista.map((f) => ({ nombre: f.name, tipo: f.type, tamano: f.size })) }),
      });
      const d = await p.json();
      if (!p.ok) throw new Error(d.error ?? "No pude preparar la subida");
      const totales = lista.map(() => 0);
      await Promise.all(
        d.subidas.map((s: { url: string }, i: number) =>
          subirConProgreso(s.url, lista[i], (x) => {
            totales[i] = x;
            setProgreso(totales.reduce((a, b) => a + b, 0) / lista.length);
          }),
        ),
      );
      const c = await fetch("/api/video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accion: "crear",
          tipo,
          rutas: d.subidas.map((s: { ruta: string }) => s.ruta),
          opciones: { marca, tema, narrar },
        }),
      });
      const cd = await c.json();
      if (!c.ok) throw new Error(cd.error ?? "No pude empezar la edición");
      setAviso(`Listo. Estoy editando el video #${cd.id}; te aviso al celular cuando termine (unos minutos).`);
      setArchivos([]);
      if (entrada.current) entrada.current.value = "";
      cargar();
    } catch (e) {
      setAviso((e as Error).message);
    } finally {
      setProgreso(null);
    }
  };

  const compartir = async (v: Video) => {
    if (!v.url) return;
    try {
      const blob = await fetch(v.url).then((r) => r.blob());
      const archivo = new File([blob], `harvey-${v.id}.mp4`, { type: "video/mp4" });
      if (navigator.canShare?.({ files: [archivo] })) {
        await navigator.share({ files: [archivo], title: "Video de Harvey" });
        return;
      }
    } catch {}
    window.open(v.url, "_blank");
  };

  return (
    <Ventana titulo="Videos" subtitulo="Taller de edición automática" icono="video" alCerrar={alCerrar} ancho="ancho">
      {!configurado && <p className="hx-nota alerta">El taller de video aún no está activado. Falta un permiso de GitHub.</p>}

      <div className="hx-segmentos" role="radiogroup" aria-label="Tipo de video">
        <button type="button" role="radio" aria-checked={tipo === "camara"} className={tipo === "camara" ? "activo" : ""} onClick={() => { setTipo("camara"); setArchivos([]); }}>
          🎙️ Hablando a cámara
        </button>
        <button type="button" role="radio" aria-checked={tipo === "fotos"} className={tipo === "fotos" ? "activo" : ""} onClick={() => { setTipo("fotos"); setArchivos([]); }}>
          🖼️ Fotos de productos
        </button>
      </div>

      <p className="hx-nota">
        {tipo === "camara"
          ? "Suba un video (máx. 50 MB, unos 40 s en 1080p). Corto los silencios, lo dejo vertical y le pongo subtítulos."
          : "Suba de 2 a 10 fotos. Armo un video con zoom suave, textos y, si quiere, mi voz."}
      </p>

      <label className="hx-soltar">
        <Icono nombre={tipo === "camara" ? "video" : "contenido"} tam={26} />
        <span>
          {progreso !== null
            ? `Subiendo… ${Math.round(progreso * 100)}%`
            : archivos.length
              ? tipo === "camara"
                ? `${archivos[0].name} (${(archivos[0].size / 1048576).toFixed(1)} MB)`
                : `${archivos.length} foto(s) elegida(s)`
              : tipo === "camara"
                ? "Elegir video (sube solo)"
                : "Elegir fotos"}
        </span>
        <input
          ref={entrada}
          type="file"
          accept={tipo === "camara" ? "video/*" : "image/*"}
          multiple={tipo === "fotos"}
          onChange={(e) => elegir(e.target.files)}
          className="sr-only"
        />
      </label>
      {aviso && <p className="hx-nota destacada" role="status">{aviso}</p>}

      {tipo === "fotos" && (
        <div className="hx-seccion">
          <label className="hx-etiqueta" htmlFor="marca-video">Marca</label>
          <input id="marca-video" className="hx-campo" value={marca} onChange={(e) => setMarca(e.target.value)} />
          <label className="hx-etiqueta" htmlFor="tema-video">Producto o tema</label>
          <input id="tema-video" className="hx-campo" value={tema} onChange={(e) => setTema(e.target.value)} placeholder="Ej.: lámpara de sal, oferta de verano" />
          <Interruptor etiqueta="Narrado con la voz de Harvey" activo={narrar} alCambiar={() => setNarrar(!narrar)} />
        </div>
      )}

      <div className="hx-botones">
        <button type="button" className="hx-btn grande" disabled={!archivos.length || progreso !== null || !configurado} onClick={() => enviar()}>
          {progreso !== null ? `Subiendo… ${Math.round(progreso * 100)}%` : "Editar video"}
        </button>
      </div>
      {progreso !== null && (
        <div className="hx-progreso" role="progressbar" aria-valuenow={Math.round(progreso * 100)} aria-valuemin={0} aria-valuemax={100}>
          <i style={{ width: `${Math.round(progreso * 100)}%` }} />
        </div>
      )}


      <p className="hx-etiqueta">Mis videos</p>
      {videos === null && <p className="hx-mut">Cargando…</p>}
      {videos?.length === 0 && <p className="hx-vacio">Aún no hay videos.</p>}
      <div className="hx-tarjetas">
        {videos?.map((v) => (
          <article key={v.id} className="hx-tarjeta">
            <header className="hx-tarjeta-cab">
              <span className="hx-etiqueta-pill">#{v.id} · {v.tipo === "camara" ? "Hablando a cámara" : "Fotos de productos"}</span>
              <span className={`hx-estado-pill v-${v.estado}`}><i className="hx-led" aria-hidden="true" />{ESTADO[v.estado]}</span>
            </header>
            {v.detalle && <p className="hx-mut">{v.detalle}</p>}
            {v.error && <p className="hx-nota alerta">{v.error}</p>}
            {v.url && (
              <>
                <video src={v.url} controls playsInline className="hx-video" />
                <div className="hx-botones">
                  <button type="button" className="hx-btn" onClick={() => compartir(v)}>Guardar / Compartir</button>
                </div>
              </>
            )}
          </article>
        ))}
      </div>
    </Ventana>
  );
}
