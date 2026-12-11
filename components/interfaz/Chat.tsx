"use client";

import { useRef, useState } from "react";
import { Icono } from "./Iconos";
import Panel from "./Panel";
import type { Mensaje } from "./tipos";

export type Adjunto = { tipo: "imagen" | "pdf"; media_type: string; datos: string; nombre: string };

// Achica una foto a máx. 1600 px y la pasa a JPEG (más liviana para enviar desde el celular).
async function prepararArchivo(f: File): Promise<Adjunto | string> {
  if (f.type === "application/pdf") {
    if (f.size > 3_000_000) return `«${f.name}» pesa más de 3 MB.`;
    const b64 = await new Promise<string>((ok, mal) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result).split(",")[1] ?? "");
      r.onerror = () => mal(r.error);
      r.readAsDataURL(f);
    });
    return { tipo: "pdf", media_type: "application/pdf", datos: b64, nombre: f.name };
  }
  if (!f.type.startsWith("image/")) return `«${f.name}» no es una foto ni un PDF.`;
  const img = await createImageBitmap(f).catch(() => null);
  if (!img) return `No pude abrir «${f.name}».`;
  const escala = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * escala);
  c.height = Math.round(img.height * escala);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  const datos = c.toDataURL("image/jpeg", 0.82).split(",")[1] ?? "";
  return { tipo: "imagen", media_type: "image/jpeg", datos, nombre: f.name || "foto.jpg" };
}

// Conversación holográfica: copiar, repetir la pregunta, indicador de actividad y campo de texto.
export default function Chat({
  mensajes,
  refLista,
  texto,
  setTexto,
  alEnviar,
  alRepetir,
  ocupado,
  actividad,
  orden,
  adjuntos,
  setAdjuntos,
}: {
  adjuntos: Adjunto[];
  setAdjuntos: (a: Adjunto[]) => void;
  mensajes: Mensaje[];
  refLista: React.RefObject<HTMLDivElement | null>;
  texto: string;
  setTexto: (t: string) => void;
  alEnviar: (e: React.FormEvent) => void;
  alRepetir: (t: string) => void;
  ocupado: false | "pensando" | "ejecutando";
  actividad: string;
  orden: number;
}) {
  const [copiado, setCopiado] = useState<number | null>(null);
  const [avisoArchivo, setAvisoArchivo] = useState("");
  const entrada = useRef<HTMLInputElement>(null);
  const elegir = async (lista: FileList | null) => {
    setAvisoArchivo("");
    const nuevos: Adjunto[] = [];
    for (const f of Array.from(lista ?? []).slice(0, 3)) {
      const r = await prepararArchivo(f);
      if (typeof r === "string") setAvisoArchivo(r);
      else nuevos.push(r);
    }
    setAdjuntos([...adjuntos, ...nuevos].slice(0, 3));
    if (entrada.current) entrada.current.value = "";
  };
  const lista = mensajes.slice(-30);
  const desde = mensajes.length - lista.length;

  const copiar = async (t: string, k: number) => {
    try {
      await navigator.clipboard.writeText(t);
      setCopiado(k);
      setTimeout(() => setCopiado((c) => (c === k ? null : c)), 1600);
    } catch {}
  };

  return (
    <Panel id="chat" titulo="Conversación" icono="chat" className="hx-chat" orden={orden}>
      <div className="hx-mensajes" ref={refLista} aria-live="polite">
        {mensajes.length === 0 && <p className="hx-vacio">Aún no hemos conversado hoy. Pregúntame lo que necesites.</p>}
        {lista.map((m, i) => {
          const k = desde + i;
          return (
            <article key={k} className={`hx-msg ${m.rol === "user" ? "yo" : "harvey"}`}>
              <span className="hx-msg-quien">{m.rol === "user" ? "Tú" : "Harvey"}</span>
              <p>{m.texto}</p>
              <div className="hx-msg-acciones">
                <button type="button" onClick={() => copiar(m.texto, k)} aria-label="Copiar mensaje">
                  <Icono nombre={copiado === k ? "check" : "copiar"} tam={14} />
                  {copiado === k ? "Copiado" : "Copiar"}
                </button>
                {m.rol === "user" && (
                  <button type="button" onClick={() => alRepetir(m.texto)} disabled={Boolean(ocupado)} aria-label="Volver a preguntar">
                    <Icono nombre="repetir" tam={14} />
                    Repetir
                  </button>
                )}
              </div>
            </article>
          );
        })}
        {ocupado && (
          <div className={`hx-escribiendo ${ocupado}`} role="status">
            <i /><i /><i />
            <span>{ocupado === "ejecutando" && actividad ? `${actividad}…` : "Harvey está pensando…"}</span>
          </div>
        )}
      </div>
      {(adjuntos.length > 0 || avisoArchivo) && (
        <div className="hx-adjuntos">
          {adjuntos.map((a, i) => (
            <span key={i} className="hx-adjunto">
              {a.tipo === "imagen" ? <img src={`data:image/jpeg;base64,${a.datos}`} alt="" /> : <b>PDF</b>}
              <span>{a.nombre}</span>
              <button type="button" onClick={() => setAdjuntos(adjuntos.filter((_, j) => j !== i))} aria-label={`Quitar ${a.nombre}`}>×</button>
            </span>
          ))}
          {avisoArchivo && <small>{avisoArchivo}</small>}
        </div>
      )}
      <form className="hx-escribir" onSubmit={alEnviar}>
        <button type="button" className="hx-clip" onClick={() => entrada.current?.click()} aria-label="Adjuntar foto o PDF">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M21 11l-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7" /></svg>
        </button>
        <input ref={entrada} type="file" accept="image/*,application/pdf" multiple className="sr-only" onChange={(e) => elegir(e.target.files)} tabIndex={-1} />
        <label htmlFor="texto" className="sr-only">Escribirle a Harvey</label>
        <input id="texto" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escríbele a Harvey…" autoComplete="off" enterKeyHint="send" />
        <button type="submit" className="hx-enviar" disabled={!texto.trim() && !adjuntos.length} aria-label="Enviar">
          <Icono nombre="enviar" tam={18} />
        </button>
      </form>
    </Panel>
  );
}
