"use client";

import { useEffect, useState } from "react";

// Ajustes → «Atajos del iPhone»: copiar la dirección y la clave para el atajo de Apple, y ver cuándo llegó lo último.
type Info = { clave: string; url: string; ultimos: { tipo: string; fecha: string }[] };

const NOMBRES: Record<string, string> = { salud: "Salud (sueño, pasos, batería)", ubicacion: "Ubicación", nota: "Nota" };

export default function Atajos() {
  const [info, setInfo] = useState<Info | null>(null);
  const [aviso, setAviso] = useState("");

  useEffect(() => {
    fetch("/api/clave-atajo", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(setInfo)
      .catch(() => setInfo(null));
  }, []);

  const copiar = async (texto: string, que: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      setAviso(`${que} copiada. Péguela en el atajo.`);
    } catch {
      setAviso("No se pudo copiar. Intenta de nuevo.");
    }
  };

  return (
    <fieldset className="hx-seccion">
      <legend>Atajos del iPhone</legend>
      <p className="hx-mut pequeno">
        Para que Harvey sepa cómo dormiste, cuánto caminaste y tu batería. Copia estos dos datos en el atajo de Apple (no los mandes por chat).
      </p>
      {info ? (
        <>
          <div className="hx-linea">
            <button type="button" className="hx-btn fantasma" onClick={() => copiar(info.url, "Dirección")}>
              Copiar dirección
            </button>
            <button type="button" className="hx-btn fantasma" onClick={() => copiar(`Bearer ${info.clave}`, "Clave")} disabled={!info.clave}>
              Copiar clave
            </button>
          </div>
          {aviso && <p className="hx-mut pequeno" role="status">{aviso}</p>}
          <p className="hx-mut pequeno">
            {info.ultimos.length
              ? `Último dato recibido: ${info.ultimos
                  .map((u) => `${NOMBRES[u.tipo] ?? u.tipo}, ${new Date(u.fecha).toLocaleString("es-CL", { timeZone: "America/Santiago", dateStyle: "short", timeStyle: "short" })}`)
                  .join(" · ")}`
              : "Todavía no ha llegado nada desde el iPhone."}
          </p>
        </>
      ) : (
        <p className="hx-mut pequeno">Cargando…</p>
      )}
    </fieldset>
  );
}
