"use client";

import { useActionState, useState } from "react";
import { startAuthentication } from "@simplewebauthn/browser";
import { login } from "./actions";
import Orbe from "@/components/Orbe";
import Escena from "@/components/interfaz/Escena";

export default function LoginPage() {
  const [error, action, pending] = useActionState(login, null);
  const [faceId, setFaceId] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const entrarConFaceId = async () => {
    setOcupado(true);
    setFaceId("");
    try {
      const r = await fetch("/api/passkey/entrar", { cache: "no-store" });
      const opciones = await r.json();
      if (!r.ok) throw new Error(opciones.error ?? "No disponible");
      const respuesta = await startAuthentication({ optionsJSON: opciones });
      const v = await fetch("/api/passkey/entrar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(respuesta) });
      const d = await v.json();
      if (!v.ok) throw new Error(d.error ?? "No se pudo verificar");
      location.href = "/";
    } catch (e) {
      setFaceId((e as Error).name === "NotAllowedError" ? "Se canceló." : (e as Error).message);
      setOcupado(false);
    }
  };

  return (
    <main className="hx-login">
      <Escena />
      <div className="hx-login-caja">
        <i className="hx-esquina a" aria-hidden="true" />
        <i className="hx-esquina b" aria-hidden="true" />
        <Orbe size={170} />
        <h1 className="hx-login-marca">HARVEY</h1>
        <p className="hx-etiqueta">Centro de mando · acceso restringido</p>
        <button type="button" className="hx-btn grande" onClick={entrarConFaceId} disabled={ocupado}>
          {ocupado ? "Esperando Face ID…" : "Entrar con Face ID"}
        </button>
        {faceId && <p className="hx-nota alerta" role="alert">{faceId}</p>}
        <form action={action} className="hx-login-form">
          <label htmlFor="password" className="hx-etiqueta">O con tu contraseña</label>
          <input id="password" name="password" type="password" className="hx-campo" autoComplete="current-password" required />
          {error && <p className="hx-nota alerta" role="alert">{error}</p>}
          <button type="submit" className="hx-btn fantasma grande" disabled={pending}>
            {pending ? "Verificando…" : "Entrar"}
          </button>
        </form>
      </div>
    </main>
  );
}
