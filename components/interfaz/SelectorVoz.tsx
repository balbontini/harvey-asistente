"use client";

import { useEffect, useState } from "react";
import { activarAudio, detenerVoz, leerAudioAlineado, reproducirEnOrden } from "@/lib/audio-cliente";

// Solo voces nativas en español: las «multilingües» (Brian, Andrew) se cambiaban solas al inglés o al portugués.
const VOCES = [
  { id: "es-US-AlonsoNeural", nombre: "Alonso · latino neutro (hombre) — recomendada" },
  { id: "es-CL-LorenzoNeural", nombre: "Lorenzo · Chile (hombre)" },
  { id: "es-CL-CatalinaNeural", nombre: "Catalina · Chile (mujer)" },
  { id: "es-MX-JorgeNeural", nombre: "Jorge · México (hombre)" },
  { id: "es-AR-TomasNeural", nombre: "Tomás · Argentina (hombre)" },
  { id: "es-CO-GonzaloNeural", nombre: "Gonzalo · Colombia (hombre)" },
  { id: "es-ES-AlvaroNeural", nombre: "Álvaro · España (hombre)" },
];

// Elegir la voz de Harvey (todas gratis, de Microsoft). Se guarda en este dispositivo.
export default function SelectorVoz() {
  const [voz, setVoz] = useState("es-US-AlonsoNeural");
  const [probando, setProbando] = useState(false);

  useEffect(() => {
    try {
      const v = localStorage.getItem("harvey_voz_nombre");
      if (v && VOCES.some((x) => x.id === v)) setVoz(v);
    } catch {}
  }, []);

  const cambiar = (v: string) => {
    setVoz(v);
    try {
      localStorage.setItem("harvey_voz_nombre", v);
    } catch {}
  };

  const probar = async () => {
    setProbando(true);
    detenerVoz();
    await activarAudio();
    const texto = "Hola, Tomás. Así sonaría yo con esta voz.";
    const audio = fetch("/api/voz?alineado=1", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texto, voz }),
    })
      .then((r) => leerAudioAlineado(r, texto))
      .catch(() => ({ audio: null, texto }) as const);
    let dado = false;
    await reproducirEnOrden(() => (dado ? null : ((dado = true), audio)));
    setProbando(false);
  };

  return (
    <div className="hx-voz-fila">
      <label htmlFor="voz-harvey" className="hx-etiqueta">Voz de Harvey</label>
      <div className="hx-linea">
        <select id="voz-harvey" className="hx-campo" value={voz} onChange={(e) => cambiar(e.target.value)}>
          {VOCES.map((v) => (
            <option key={v.id} value={v.id}>{v.nombre}</option>
          ))}
        </select>
        <button type="button" className="hx-btn fantasma" onClick={probar} disabled={probando}>
          {probando ? "Hablando…" : "Probar"}
        </button>
      </div>
    </div>
  );
}
