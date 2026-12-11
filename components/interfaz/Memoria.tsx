"use client";

import { useEffect, useState } from "react";
import { Icono } from "./Iconos";

type Recuerdo = { id: number; dato: string; creado: string };

// Lo que Harvey recuerda de Tomás, con opción de borrar cada dato.
export default function Memoria() {
  const [lista, setLista] = useState<Recuerdo[] | null>(null);
  const [borrando, setBorrando] = useState<number | null>(null);

  useEffect(() => {
    fetch("/api/memoria", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setLista(d.recuerdos ?? []))
      .catch(() => setLista([]));
  }, []);

  const borrar = async (id: number) => {
    setBorrando(id);
    const r = await fetch("/api/memoria", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    }).catch(() => null);
    setBorrando(null);
    if (r?.ok) setLista((l) => (l ?? []).filter((x) => x.id !== id));
  };

  return (
    <fieldset className="hx-seccion hx-memoria">
      <legend><Icono nombre="resumen" tam={16} /> Lo que Harvey recuerda</legend>
      <p className="hx-mut pequeno">
        Dígale «Harvey, acuérdate de que…» y lo guarda para siempre. Si algo cambió, dígaselo y lo corrige. Nunca guarda claves ni números de tarjeta.
      </p>
      {lista === null && <p className="hx-mut">Cargando…</p>}
      {lista?.length === 0 && <p className="hx-mut">Todavía no recuerda nada. Cuéntale algo de ti.</p>}
      <ul className="hx-recuerdos">
        {lista?.slice().reverse().map((r) => (
          <li key={r.id}>
            <span>{r.dato}</span>
            <button type="button" className="hx-icono-btn chico" onClick={() => borrar(r.id)} disabled={borrando === r.id} aria-label={`Olvidar: ${r.dato}`}>
              <Icono nombre="cerrar" tam={16} />
            </button>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
