"use client";

import { useState } from "react";
import { startRegistration } from "@simplewebauthn/browser";

// Ajustes → «Activar Face ID» (llave de acceso) y «Conectar Spotify».
export default function Acceso() {
  const [estado, setEstado] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const activar = async () => {
    setOcupado(true);
    setEstado("");
    try {
      const opciones = await (await fetch("/api/passkey/registro", { cache: "no-store" })).json();
      const respuesta = await startRegistration({ optionsJSON: opciones });
      const esIPhone = /iPhone|iPad/.test(navigator.userAgent);
      const r = await fetch("/api/passkey/registro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ respuesta, nombre: esIPhone ? "iPhone" : "Computador" }),
      });
      const d = await r.json();
      setEstado(r.ok ? "Listo: la próxima vez puede entrar con Face ID (o la huella / Windows Hello en el PC)." : d.error ?? "No se pudo activar.");
    } catch (e) {
      const m = (e as Error).name === "NotAllowedError" ? "Se canceló." : (e as Error).message;
      setEstado(`No se pudo activar: ${m}`);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="hx-acceso">
      <div className="hx-linea">
        <button type="button" className="hx-btn fantasma" onClick={activar} disabled={ocupado}>
          {ocupado ? "Esperando Face ID…" : "Activar Face ID en este dispositivo"}
        </button>
        <a className="hx-btn fantasma" href="/api/spotify/conectar">Conectar Spotify</a>
      </div>
      {estado && <p className="hx-mut pequeno" role="status">{estado}</p>}
    </div>
  );
}
