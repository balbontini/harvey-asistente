import "server-only";
import { guardarAjuste, leerAjuste } from "./db";
import { llamar, paginas, type Pagina } from "./meta";
import { avisar } from "./push";
import { hoyChile } from "./turno";

// Publicaciones de TODAS sus cuentas (Instagram y Facebook), con cuánta gente las vio,
// mensajes sin leer, recordatorio de subir el video diario y reporte de cada publicación.
// Solo lectura. Las historias de Instagram desaparecen a las 24 h (y sus números también),
// por eso el reloj de cada hora las va guardando en ajustes.historias.

const TZ = "America/Santiago";
const diaChile = (iso: string) => hoyChile(new Date(iso));

export type Publicacion = {
  id: string;
  red: "instagram" | "facebook";
  cuenta: string; // @usuario o nombre de la página
  tipo: "reel" | "historia" | "post" | "video";
  fecha: string; // ISO
  texto: string;
  enlace: string | null;
  alcance: number | null; // personas distintas que la vieron
  vistas: number | null;
  interacciones: number | null;
  me_gusta: number | null;
  comentarios: number | null;
  compartidos: number | null;
  guardados: number | null;
};

type CuentaIG = { id: string; usuario: string; pagina: Pagina };

async function cuentasInstagram(lista?: Pagina[]): Promise<CuentaIG[]> {
  const pags = lista ?? (await paginas());
  const cuentas = await Promise.all(
    pags
      .filter((p) => p.instagram_business_account)
      .map(async (p) => {
        const id = p.instagram_business_account!.id;
        const d = await llamar<{ username: string }>(id, { fields: "username" }, p.access_token).catch(() => ({ username: p.name }));
        return { id, usuario: `@${d.username}`, pagina: p };
      }),
  );
  return cuentas;
}

/** Pide varias métricas de una vez; si Meta rechaza alguna, prueba con un juego más corto. */
async function metricas(id: string, token: string, juegos: string[], ruta = "insights"): Promise<Record<string, number>> {
  for (const metric of juegos) {
    try {
      const d = await llamar<{ data: { name: string; values?: { value: unknown }[]; total_value?: { value: number } }[] }>(`${id}/${ruta}`, { metric }, token);
      const r: Record<string, number> = {};
      for (const m of d.data) {
        const v = m.total_value?.value ?? m.values?.[0]?.value;
        if (typeof v === "number") r[m.name] = v;
        else if (v && typeof v === "object") r[m.name] = Object.values(v as Record<string, number>).reduce((s, x) => s + (Number(x) || 0), 0);
      }
      return r;
    } catch {
      /* probar el siguiente juego */
    }
  }
  return {};
}

const n = (x: unknown) => (typeof x === "number" ? x : null);

// ---------- Instagram ----------
async function publicacionesInstagram(c: CuentaIG, desde: number): Promise<Publicacion[]> {
  const d = await llamar<{
    data: { id: string; caption?: string; media_type: string; media_product_type?: string; timestamp: string; permalink?: string; like_count?: number; comments_count?: number }[];
  }>(`${c.id}/media`, { fields: "id,caption,media_type,media_product_type,timestamp,permalink,like_count,comments_count", limit: "25" }, c.pagina.access_token);
  const recientes = d.data.filter((m) => new Date(m.timestamp).getTime() >= desde);
  return Promise.all(
    recientes.map(async (m) => {
      const x = await metricas(m.id, c.pagina.access_token, ["reach,views,likes,comments,shares,saved,total_interactions", "reach,likes,comments,shares,saved,total_interactions", "reach"]);
      return {
        id: m.id,
        red: "instagram" as const,
        cuenta: c.usuario,
        tipo: m.media_product_type === "REELS" ? ("reel" as const) : m.media_type === "VIDEO" ? ("video" as const) : ("post" as const),
        fecha: m.timestamp,
        texto: (m.caption ?? "").replace(/\s+/g, " ").slice(0, 90),
        enlace: m.permalink ?? null,
        alcance: n(x.reach),
        vistas: n(x.views),
        interacciones: n(x.total_interactions),
        me_gusta: n(x.likes) ?? n(m.like_count),
        comentarios: n(x.comments) ?? n(m.comments_count),
        compartidos: n(x.shares),
        guardados: n(x.saved),
      };
    }),
  );
}

async function historiasVivas(c: CuentaIG): Promise<Publicacion[]> {
  const d = await llamar<{ data: { id: string; media_type: string; timestamp: string; permalink?: string }[] }>(
    `${c.id}/stories`,
    { fields: "id,media_type,timestamp,permalink" },
    c.pagina.access_token,
  ).catch(() => ({ data: [] }));
  return Promise.all(
    d.data.map(async (h) => {
      const x = await metricas(h.id, c.pagina.access_token, ["reach,views,replies,shares,total_interactions", "reach,replies", "reach"]);
      return {
        id: h.id,
        red: "instagram" as const,
        cuenta: c.usuario,
        tipo: "historia" as const,
        fecha: h.timestamp,
        texto: h.media_type === "VIDEO" ? "Historia (video)" : "Historia (foto)",
        enlace: h.permalink ?? null,
        alcance: n(x.reach),
        vistas: n(x.views),
        interacciones: n(x.total_interactions),
        me_gusta: null,
        comentarios: n(x.replies),
        compartidos: n(x.shares),
        guardados: null,
      };
    }),
  );
}

type Guardadas = Record<string, Publicacion>;

/** Guarda (o actualiza) las historias que están vivas; se conservan 21 días. */
export async function guardarHistorias(cuentas?: CuentaIG[]): Promise<Publicacion[]> {
  const lista = cuentas ?? (await cuentasInstagram());
  const vivas = (await Promise.all(lista.map(historiasVivas))).flat();
  const guardadas = JSON.parse((await leerAjuste("historias")) || "{}") as Guardadas;
  for (const h of vivas) guardadas[h.id] = h;
  const limite = Date.now() - 21 * 864e5;
  for (const [id, h] of Object.entries(guardadas)) if (new Date(h.fecha).getTime() < limite) delete guardadas[id];
  await guardarAjuste("historias", JSON.stringify(guardadas));
  return Object.values(guardadas);
}

// ---------- Facebook ----------
async function publicacionesFacebook(p: Pagina, desde: number): Promise<Publicacion[]> {
  const since = String(Math.floor(desde / 1000));
  const [posts, reels] = await Promise.all([
    llamar<{
      data: { id: string; message?: string; created_time: string; permalink_url?: string; shares?: { count: number }; reactions?: { summary: { total_count: number } }; comments?: { summary: { total_count: number } } }[];
    }>(
      `${p.id}/posts`,
      { fields: "id,message,created_time,permalink_url,shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)", since, limit: "25" },
      p.access_token,
    ).catch(() => ({ data: [] })),
    llamar<{ data: { id: string; description?: string; created_time?: string; updated_time?: string; permalink_url?: string }[] }>(
      `${p.id}/video_reels`,
      { fields: "id,description,created_time,updated_time,permalink_url", since, limit: "25" },
      p.access_token,
    ).catch(() => ({ data: [] })),
  ]);
  const lista: Publicacion[] = await Promise.all(
    posts.data.map(async (m) => {
      const x = await metricas(m.id, p.access_token, ["post_total_media_view_unique,post_media_view", "post_impressions_unique", "post_reactions_by_type_total"]);
      const reac = m.reactions?.summary.total_count ?? null;
      const com = m.comments?.summary.total_count ?? null;
      const comp = m.shares?.count ?? 0;
      return {
        id: m.id,
        red: "facebook" as const,
        cuenta: p.name,
        tipo: "post" as const,
        fecha: m.created_time,
        texto: (m.message ?? "").replace(/\s+/g, " ").slice(0, 90),
        enlace: m.permalink_url ?? null,
        alcance: n(x.post_total_media_view_unique) ?? n(x.post_impressions_unique),
        vistas: n(x.post_media_view),
        interacciones: (reac ?? 0) + (com ?? 0) + comp,
        me_gusta: reac,
        comentarios: com,
        compartidos: comp,
        guardados: null,
      };
    }),
  );
  const yaEstan = new Set(lista.map((x) => x.id.split("_").pop()));
  for (const r of reels.data) {
    const fecha = r.created_time ?? r.updated_time;
    if (!fecha || new Date(fecha).getTime() < desde || yaEstan.has(r.id)) continue;
    const x = await metricas(r.id, p.access_token, ["blue_reels_play_count,post_impressions_unique,post_video_likes_by_reaction_type", "blue_reels_play_count"], "video_insights");
    lista.push({
      id: r.id,
      red: "facebook",
      cuenta: p.name,
      tipo: "reel",
      fecha,
      texto: (r.description ?? "").replace(/\s+/g, " ").slice(0, 90),
      enlace: r.permalink_url ? `https://www.facebook.com${r.permalink_url.replace(/^https?:\/\/[^/]+/, "")}` : null,
      alcance: n(x.post_impressions_unique),
      vistas: n(x.blue_reels_play_count),
      interacciones: n(x.post_video_likes_by_reaction_type),
      me_gusta: n(x.post_video_likes_by_reaction_type),
      comentarios: null,
      compartidos: null,
      guardados: null,
    });
  }
  return lista;
}

// ---------- Consulta general ----------
/** Publicaciones de los últimos `dias` en todas las cuentas (o solo la que coincida con `cuenta`). */
export async function publicaciones(dias = 7, cuenta?: string): Promise<Publicacion[]> {
  const desde = Date.now() - dias * 864e5;
  const pags = await paginas();
  const igs = await cuentasInstagram(pags);
  const [ig, fb, historias] = await Promise.all([
    Promise.all(igs.map((c) => publicacionesInstagram(c, desde).catch((e) => (console.error("[redes] ig", c.usuario, e), [] as Publicacion[])))),
    Promise.all(pags.map((p) => publicacionesFacebook(p, desde).catch((e) => (console.error("[redes] fb", p.name, e), [] as Publicacion[])))),
    guardarHistorias(igs).catch(() => [] as Publicacion[]),
  ]);
  let lista = [...ig.flat(), ...fb.flat(), ...historias.filter((h) => new Date(h.fecha).getTime() >= desde)];
  if (cuenta) {
    const q = cuenta.toLowerCase().replace(/^@/, "");
    lista = lista.filter((x) => x.cuenta.toLowerCase().includes(q));
  }
  return lista.sort((a, b) => b.fecha.localeCompare(a.fecha));
}

/** Nombres de las cuentas conectadas (para que él sepa cuáles se ven). */
export async function cuentasConectadas(): Promise<{ instagram: string[]; facebook: string[] }> {
  const pags = await paginas();
  const igs = await cuentasInstagram(pags);
  return { instagram: igs.map((c) => c.usuario), facebook: pags.map((p) => p.name) };
}

const miles = (x: number | null) => (x === null ? "s/d" : x.toLocaleString("es-CL"));

function fechaCorta(iso: string): string {
  return new Date(iso).toLocaleString("es-CL", { timeZone: TZ, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Promedio de alcance de las publicaciones (sin historias) de una cuenta, sin contar `excluir`. */
function promedio(lista: Publicacion[], cuenta: string, tipo: "historia" | "normal", excluir?: string): number | null {
  const vals = lista
    .filter((x) => x.cuenta === cuenta && x.id !== excluir && (tipo === "historia" ? x.tipo === "historia" : x.tipo !== "historia"))
    .map((x) => x.alcance ?? x.vistas)
    .filter((v): v is number => v !== null);
  return vals.length ? Math.round(vals.reduce((s, v) => s + v, 0) / vals.length) : null;
}

export function publicacionesComoTexto(lista: Publicacion[]): string {
  if (!lista.length) return "(sin publicaciones en ese período)";
  const cuentas = [...new Set(lista.map((x) => x.cuenta))];
  return cuentas
    .map((c) => {
      const de = lista.filter((x) => x.cuenta === c);
      const prom = promedio(de, c, "normal");
      const filas = de.map(
        (x) =>
          `  · ${fechaCorta(x.fecha)} ${x.tipo}${x.texto ? ` «${x.texto.slice(0, 50)}»` : ""}: alcance ${miles(x.alcance)}, vistas ${miles(x.vistas)}, interacciones ${miles(x.interacciones)}` +
          ` (me gusta ${miles(x.me_gusta)}, comentarios ${miles(x.comentarios)}, compartidos ${miles(x.compartidos)}${x.guardados !== null ? `, guardados ${x.guardados}` : ""})`,
      );
      return `- ${c} (${de[0].red}): ${de.length} publicaciones${prom !== null ? `, alcance promedio ${miles(prom)}` : ""}\n${filas.join("\n")}`;
    })
    .join("\n");
}

// ---------- Mensajes ----------
export type Bandeja = { cuenta: string; red: "instagram" | "facebook"; sinLeer: number | null; conversaciones: number | null; error?: string };

async function bandeja(p: Pagina, plataforma: "instagram" | "messenger"): Promise<{ sinLeer: number; conversaciones: number } | string> {
  try {
    const d = await llamar<{ data: { unread_count?: number }[] }>(
      `${p.id}/conversations`,
      { platform: plataforma, fields: "unread_count,updated_time", limit: "100" },
      p.access_token,
    );
    return { sinLeer: d.data.filter((c) => (c.unread_count ?? 0) > 0).length, conversaciones: d.data.length };
  } catch (e) {
    const m = (e as Error).message;
    // En Instagram cada cuenta debe tener activado «Permitir acceso a los mensajes» (Ajustes → Mensajes).
    if (/desactiv|disabled|turned off|access to messages/i.test(m)) return "en Instagram falta activar «Permitir acceso a los mensajes»";
    return /permission|permiso|\(#200\)|\(#10\)|\(#3\)/i.test(m) ? "falta el permiso de mensajes" : m.slice(0, 120);
  }
}

/** Conversaciones con mensajes sin leer en cada página de Facebook y su Instagram. */
export async function mensajesSinLeer(): Promise<Bandeja[]> {
  const pags = await paginas();
  const igs = await cuentasInstagram(pags);
  const filas = await Promise.all([
    ...pags.map(async (p): Promise<Bandeja> => {
      const r = await bandeja(p, "messenger");
      return typeof r === "string" ? { cuenta: p.name, red: "facebook", sinLeer: null, conversaciones: null, error: r } : { cuenta: p.name, red: "facebook", ...r };
    }),
    ...igs.map(async (c): Promise<Bandeja> => {
      const r = await bandeja(c.pagina, "instagram");
      return typeof r === "string" ? { cuenta: c.usuario, red: "instagram", sinLeer: null, conversaciones: null, error: r } : { cuenta: c.usuario, red: "instagram", ...r };
    }),
  ]);
  return filas;
}

export function mensajesComoTexto(lista: Bandeja[]): string {
  if (!lista.length) return "(no hay cuentas conectadas)";
  return lista
    .map((b) => `- ${b.cuenta} (${b.red}): ${b.error ? `no pude leer (${b.error})` : `${b.sinLeer} conversaciones sin leer de ${b.conversaciones} recientes`}`)
    .join("\n");
}

// ---------- Recordatorio diario y reportes (los llama el reloj de cada hora) ----------
export type ConfigDiaria = { activo: boolean; cuentas: string[]; hora: number };

export async function leerConfigDiaria(): Promise<ConfigDiaria> {
  try {
    return { activo: false, cuentas: [], hora: 19, ...(JSON.parse((await leerAjuste("publicacion_diaria")) || "{}") as Partial<ConfigDiaria>) };
  } catch {
    return { activo: false, cuentas: [], hora: 19 };
  }
}

export async function guardarConfigDiaria(c: ConfigDiaria): Promise<void> {
  await guardarAjuste("publicacion_diaria", JSON.stringify(c));
}

const coincide = (cuenta: string, buscada: string) => cuenta.toLowerCase().includes(buscada.toLowerCase().replace(/^@/, ""));

/** ¿Qué cuentas de la lista diaria todavía no publican hoy (post, reel o historia)? */
export async function pendientesDeHoy(cfg?: ConfigDiaria): Promise<string[]> {
  const c = cfg ?? (await leerConfigDiaria());
  if (!c.cuentas.length) return [];
  const hoy = hoyChile();
  const lista = (await publicaciones(1)).filter((x) => diaChile(x.fecha) === hoy);
  return c.cuentas.filter((cu) => !lista.some((x) => coincide(x.cuenta, cu)));
}

function horaChile(): number {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }).format(new Date()));
}

/** Recordatorio a la hora elegida si falta el video del día, y reporte de cada publicación ~1 día después. */
export async function revisarRedes(): Promise<{ recordatorio: string[]; reportes: number }> {
  const cfg = await leerConfigDiaria();
  const hoy = hoyChile();
  const recordatorio: string[] = [];

  if (cfg.activo && cfg.cuentas.length && horaChile() === cfg.hora && !(await leerAjuste(`recordatorio_pub_${hoy}`))) {
    const faltan = await pendientesDeHoy(cfg);
    await guardarAjuste(`recordatorio_pub_${hoy}`, faltan.join(",") || "ok");
    if (faltan.length) {
      await avisar("🎬 Falta el video de hoy, Tomás", `Todavía no subes nada hoy en ${faltan.join(" y ")}. Ocho segundos de sabiduría y listo.`, "/");
      recordatorio.push(...faltan);
    }
  }

  // Reportes: publicaciones de entre 22 y 72 horas (las historias, justo antes de desaparecer).
  const lista = await publicaciones(10);
  const ya = new Set(JSON.parse((await leerAjuste("redes_reportadas")) || "[]") as string[]);
  const ahora = Date.now();
  const nuevas = lista.filter((x) => {
    const h = (ahora - new Date(x.fecha).getTime()) / 36e5;
    return !ya.has(x.id) && h >= 22 && h <= 72 && (x.tipo !== "historia" || h <= 25);
  });
  if (nuevas.length) {
    const lineas = nuevas.slice(0, 6).map((x) => {
      const prom = promedio(lista, x.cuenta, x.tipo === "historia" ? "historia" : "normal", x.id);
      const base = x.alcance ?? x.vistas;
      const comp =
        prom !== null && base !== null && prom > 0
          ? base >= prom * 1.2
            ? ", sobre su promedio 👍"
            : base <= prom * 0.8
              ? ", bajo su promedio"
              : ", en su promedio"
          : "";
      const que = x.tipo === "historia" ? "La historia" : x.tipo === "reel" ? "El reel" : x.tipo === "video" ? "El video" : "La publicación";
      return `${x.cuenta}: ${que} de ayer llegó a ${miles(base)} personas y tuvo ${miles(x.interacciones)} interacciones${comp}.`;
    });
    await avisar("📊 Cómo le fue a lo que subió", lineas.join("\n"), "/");
    for (const x of nuevas) ya.add(x.id);
    await guardarAjuste("redes_reportadas", JSON.stringify([...ya].slice(-300)));
  }
  return { recordatorio, reportes: nuevas.length };
}
