"use client";

import { useId, useState } from "react";
import { Icono, IconoClima } from "./Iconos";
import Panel from "./Panel";
import Gastos from "./Gastos";
import Publicaciones from "./Publicaciones";
import { clp, miles, type Campana, type Clima, type Gasto, type Red, type Ventas } from "./tipos";

type Pestana = "hoy" | "negocio" | "redes" | "gastos";

const DIAS = ["D", "L", "M", "M", "J", "V", "S"];

// Curva de ventas de 7 días con área luminosa y días abajo.
export function CurvaVentas({ valores }: { valores: number[] }) {
  const id = useId().replace(/:/g, "");
  const max = Math.max(...valores, 1);
  const pts = valores.map((v, i) => [(i / Math.max(valores.length - 1, 1)) * 100, 36 - (v / max) * 30] as const);
  const linea = pts.map(([x, y]) => `${x},${y}`).join(" ");
  const hoy = new Date().getDay();
  return (
    <div className="hx-curva">
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={`g${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--hx-cian)" stopOpacity="0.45" />
            <stop offset="100%" stopColor="var(--hx-violeta)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[10, 20, 30].map((y) => <line key={y} x1="0" x2="100" y1={y} y2={y} className="hx-curva-guia" />)}
        <polygon points={`0,40 ${linea} 100,40`} fill={`url(#g${id})`} />
        <polyline points={linea} fill="none" stroke="var(--hx-cian)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="hx-curva-dias" aria-hidden="true">
        {valores.map((_, i) => (
          <span key={i} className={i === valores.length - 1 ? "hoy" : ""}>{DIAS[(hoy - (valores.length - 1 - i) + 70) % 7]}</span>
        ))}
      </div>
    </div>
  );
}

export default function PanelContexto({
  clima,
  ventas,
  gasto,
  redes,
  anuncios,
  borradores,
  alContenido,
  alVideos,
  orden,
}: {
  clima: Clima | null;
  ventas: Ventas | null;
  gasto: Gasto | null;
  redes: Red[] | null;
  anuncios: Campana[] | null;
  borradores: { id: number; marca: string; texto: string }[];
  alContenido: () => void;
  alVideos: () => void;
  orden: number;
}) {
  const [pestana, setPestana] = useState<Pestana>("hoy");
  const base = useId();
  const ventasAyer = ventas?.porDia && ventas.porDia.length >= 2 ? ventas.porDia[ventas.porDia.length - 2] : 0;
  const variacion = ventas && ventasAyer > 0 ? Math.round(((ventas.ventasHoy - ventasAyer) / ventasAyer) * 100) : null;
  const usoGasto = gasto?.configurado ? Math.min(100, Math.round((gasto.claudeUsd / 10) * 100)) : 0;
  const PESTANAS: { id: Pestana; etiqueta: string }[] = [
    { id: "hoy", etiqueta: "Hoy" },
    { id: "negocio", etiqueta: "Negocio" },
    { id: "redes", etiqueta: "Redes" },
    { id: "gastos", etiqueta: "Gastos" },
  ];

  const teclas = (e: React.KeyboardEvent) => {
    const i = PESTANAS.findIndex((p) => p.id === pestana);
    if (e.key === "ArrowRight") setPestana(PESTANAS[(i + 1) % PESTANAS.length].id);
    if (e.key === "ArrowLeft") setPestana(PESTANAS[(i + PESTANAS.length - 1) % PESTANAS.length].id);
  };

  return (
    <Panel id="datos" titulo="Panel de datos" icono="datos" className="hx-contexto" orden={orden}>
      <div className="hx-pestanas" role="tablist" aria-label="Datos" onKeyDown={teclas}>
        {PESTANAS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            id={`${base}-t-${p.id}`}
            aria-selected={pestana === p.id}
            aria-controls={`${base}-p-${p.id}`}
            tabIndex={pestana === p.id ? 0 : -1}
            className={pestana === p.id ? "activa" : ""}
            onClick={() => setPestana(p.id)}
          >
            {p.etiqueta}
          </button>
        ))}
      </div>

      <div key={pestana} className="hx-pestana-cuerpo" role="tabpanel" id={`${base}-p-${pestana}`} aria-labelledby={`${base}-t-${pestana}`}>
        {pestana === "hoy" && (
          <>
            <div className="hx-modulo hx-clima">
              {clima ? (
                <>
                  <div className="hx-clima-top">
                    <div>
                      <p className="hx-mini"><Icono nombre="ubicacion" tam={13} /> {clima.ciudad}</p>
                      <p className="hx-temp">{clima.temp}°</p>
                      <p className="hx-mut">{clima.descripcion}</p>
                    </div>
                    <IconoClima codigo={clima.codigo} tam={64} />
                  </div>
                  <div className="hx-dias">
                    {clima.dias.map((d) => (
                      <div key={d.dia + d.max}>
                        <small>{d.dia}</small>
                        <IconoClima codigo={d.codigo} tam={20} />
                        <span>{d.max}°</span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="hx-mut">Sin datos del clima por ahora.</p>
              )}
            </div>

            <div className="hx-modulo">
              <p className="hx-modulo-tit">Agenda</p>
              <ul className="hx-agenda">
                <li><span>7:30</span><b>Resumen diario al celular</b><i /></li>
                <li className="violeta"><span>8:00</span><b>Reporte del Farero</b><i /></li>
                <li><span>20:00</span><b>Reel del Farero (Instagram y Facebook)</b><i /></li>
                <li className="violeta"><span>Cada h</span><b>Revisión de anuncios</b><i /></li>
              </ul>
            </div>

            <div className="hx-modulo">
              <p className="hx-modulo-tit">Para ti</p>
              <div className="hx-lista">
                {borradores.length === 0 && <p className="hx-mut">Pídele posts a Harvey y aparecerán aquí.</p>}
                {borradores.map((b) => (
                  <button key={b.id} type="button" className="hx-fila" onClick={alContenido}>
                    <span className="hx-fila-ico"><Icono nombre="contenido" /></span>
                    <span className="hx-fila-txt"><span>{b.marca}</span><small>{b.texto}</small></span>
                    <Icono nombre="flecha" tam={16} />
                  </button>
                ))}
                <button type="button" className="hx-fila" onClick={alVideos}>
                  <span className="hx-fila-ico"><Icono nombre="video" /></span>
                  <span className="hx-fila-txt"><span>Taller de video</span><small>Subtítulos y presentaciones</small></span>
                  <Icono nombre="flecha" tam={16} />
                </button>
              </div>
            </div>
          </>
        )}

        {pestana === "negocio" && (
          <>
            <div className="hx-modulo">
              <p className="hx-modulo-tit">Ventas de la semana · Shopify</p>
              {ventas?.porDia ? <CurvaVentas valores={ventas.porDia} /> : <p className="hx-mut">Sin ventas registradas aún.</p>}
              <div className="hx-kpis">
                <div>
                  <small>Hoy</small>
                  <b>{ventas ? clp(ventas.ventasHoy, ventas.moneda) : "—"}</b>
                  {variacion !== null && <em className={variacion >= 0 ? "sube" : "baja"}>{variacion >= 0 ? "↑" : "↓"} {Math.abs(variacion)}% vs ayer</em>}
                </div>
                <div>
                  <small>Semana</small>
                  <b>{ventas ? clp(ventas.ventasSemana, ventas.moneda) : "—"}</b>
                </div>
                <div>
                  <small>Pedidos hoy / semana</small>
                  <b>{ventas ? `${ventas.pedidosHoy} / ${ventas.pedidosSemana}` : "—"}</b>
                </div>
              </div>
            </div>
            {ventas && ventas.masVendidos.length > 0 && (
              <div className="hx-modulo">
                <p className="hx-modulo-tit">Más vendidos</p>
                <ul className="hx-ranking">
                  {ventas.masVendidos.slice(0, 5).map((p) => (
                    <li key={p.titulo}><span>{p.titulo}</span><b>{p.cantidad}</b></li>
                  ))}
                </ul>
              </div>
            )}
            <div className="hx-modulo hx-gasto">
              <div className="hx-dona" style={{ ["--p" as string]: usoGasto }} role="img" aria-label={`Gasto del mes: ${usoGasto}% del tope`}>
                <span>{gasto?.configurado ? `US$${gasto.claudeUsd.toFixed(2)}` : "—"}</span>
                <small>de US$10</small>
              </div>
              <div>
                <p className="hx-modulo-tit">Gasto de Harvey este mes</p>
                {gasto?.configurado ? (
                  <>
                    <p className="hx-mut">Voz: {gasto.caracteresVoz.toLocaleString("es-CL")} caracteres</p>
                    <p className="hx-mut">Oído: {Math.round(gasto.segundosOido / 60)} min transcritos</p>
                  </>
                ) : (
                  <p className="hx-mut">Disponible cuando la memoria esté conectada.</p>
                )}
              </div>
            </div>
          </>
        )}

        {pestana === "gastos" && <Gastos />}

        {pestana === "redes" && (
          <>
            <div className="hx-modulo">
              <p className="hx-modulo-tit">Páginas · Facebook e Instagram</p>
              {!redes?.length && <p className="hx-mut">Sin datos de redes por ahora.</p>}
              <ul className="hx-ranking">
                {redes?.map((r) => (
                  <li key={r.nombre} className="hx-red">
                    <span>{r.nombre}</span>
                    <small>
                      Facebook: {miles(r.facebook.seguidores)} seguidores
                      {r.facebook.alcanceAyer != null ? ` · alcance ayer ${miles(r.facebook.alcanceAyer)}` : ""}
                      {r.facebook.interaccionesAyer != null ? ` · ${miles(r.facebook.interaccionesAyer)} interacciones` : ""}
                      {r.instagram ? ` · IG @${r.instagram.usuario}: ${miles(r.instagram.seguidores)} · alcance ayer ${miles(r.instagram.alcanceAyer)}` : " · sin Instagram vinculado"}
                    </small>
                  </li>
                ))}
              </ul>
            </div>
            <Publicaciones />
            <div className="hx-modulo">
              <p className="hx-modulo-tit">Campañas de ayer · Meta Ads</p>
              {!anuncios?.length && <p className="hx-mut">Sin campañas con gasto ayer.</p>}
              <ul className="hx-ranking">
                {anuncios?.map((a) => (
                  <li key={a.campana} className={a.gasto > 0 && a.compras === 0 ? "alerta" : ""}>
                    <span>{a.campana}</span>
                    <b>{clp(a.gasto, a.moneda)} · {a.compras} compra{a.compras === 1 ? "" : "s"}</b>
                    {a.ctr != null && (
                      <small>CTR {a.ctr.toFixed(2)}%{a.cpc != null ? ` · CPC ${clp(a.cpc, a.moneda)}` : ""}{a.clics != null ? ` · ${miles(a.clics)} clics` : ""}</small>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </div>
    </Panel>
  );
}
