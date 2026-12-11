"use client";

import { useEffect, useState } from "react";
import { clp } from "./tipos";

type Mov = { id: string; fecha: string; monto: number; tipo: string; comercio: string; categoria: string; banco: string; propio: boolean };
type Datos = {
  configurado: boolean;
  error?: string;
  total?: number;
  ingresos?: number;
  porCategoria?: { categoria: string; monto: number; n: number }[];
  mayores?: Mov[];
  recientes?: Mov[];
  suscripciones?: { comercio: string; monto: number }[];
};

const PERIODOS = [
  { dias: 7, etiqueta: "7 días" },
  { dias: 31, etiqueta: "Mes" },
  { dias: 90, etiqueta: "3 meses" },
];
const dia = (iso: string) => new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", timeZone: "America/Santiago" }).format(new Date(iso));

// Pestaña «Gastos»: leída de los avisos que el banco manda al Gmail (solo lectura, sin claves bancarias).
export default function Gastos() {
  const [dias, setDias] = useState(31);
  const [datos, setDatos] = useState<Datos | null>(null);

  useEffect(() => {
    let vivo = true;
    setDatos(null);
    fetch(`/api/gastos?dias=${dias}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => vivo && setDatos(d))
      .catch(() => vivo && setDatos({ configurado: true, error: "No pude leer los avisos del banco." }));
    return () => {
      vivo = false;
    };
  }, [dias]);

  const max = Math.max(1, ...(datos?.porCategoria ?? []).map((c) => c.monto));

  return (
    <>
      <div className="hx-modulo">
        <div className="hx-gastos-cab">
          <p className="hx-modulo-tit">Gastado según sus avisos bancarios</p>
          <div className="hx-chips-periodo" role="group" aria-label="Periodo">
            {PERIODOS.map((p) => (
              <button key={p.dias} type="button" className={dias === p.dias ? "activo" : ""} aria-pressed={dias === p.dias} onClick={() => setDias(p.dias)}>
                {p.etiqueta}
              </button>
            ))}
          </div>
        </div>
        {!datos && <p className="hx-mut">Leyendo los avisos del banco…</p>}
        {datos && !datos.configurado && <p className="hx-mut">Gmail no está conectado.</p>}
        {datos?.error && <p className="hx-mut">{datos.error}</p>}
        {datos?.total !== undefined && (
          <>
            <p className="hx-temp hx-total-gasto">{clp(datos.total)}</p>
            <p className="hx-mut pequeno">
              Sin contar transferencias entre sus cuentas{datos.ingresos ? ` · recibido ${clp(datos.ingresos)}` : ""}. Solo incluye lo que el banco avisa por correo.
            </p>
            <ul className="hx-barras-cat">
              {datos.porCategoria?.map((c) => (
                <li key={c.categoria}>
                  <span>{c.categoria}</span>
                  <i style={{ width: `${Math.max(4, (c.monto / max) * 100)}%` }} aria-hidden="true" />
                  <b>{clp(c.monto)}</b>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {!!datos?.suscripciones?.length && (
        <div className="hx-modulo">
          <p className="hx-modulo-tit">Suscripciones detectadas</p>
          <ul className="hx-ranking">
            {datos.suscripciones.map((s) => (
              <li key={s.comercio}><span>{s.comercio}</span><b>{clp(s.monto)}</b></li>
            ))}
          </ul>
        </div>
      )}

      {!!datos?.recientes?.length && (
        <div className="hx-modulo">
          <p className="hx-modulo-tit">Últimos movimientos</p>
          <ul className="hx-ranking">
            {datos.recientes.map((m) => (
              <li key={m.id} className={m.propio || m.tipo === "abono" ? "neutro" : ""}>
                <span>{m.comercio}</span>
                <b>{m.tipo === "abono" ? "+" : ""}{clp(m.monto)}</b>
                <small>{dia(m.fecha)} · {m.propio ? "entre sus cuentas" : m.categoria} · {m.banco}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
