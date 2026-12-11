import "server-only";
import { guardarAjuste, leerAjuste } from "./db";
import { TZ } from "./harvey";
import { llamar, metaConfigurado, paginas } from "./meta";
import { hoyChile } from "./turno";

// Canal de YouTube del Guardián del Faro («Voces del Faro», @vocesdelfaro). Solo lectura.
// - Con YOUTUBE_API_KEY (YouTube Data API v3): suscriptores, vistas del canal, vistas/me gusta/comentarios
//   de cada Short y comentarios sin respuesta.
// - Sin clave: el RSS público del canal (últimos 15 videos con vistas y me gusta; sin suscriptores ni comentarios).
// Para comparar con «ayer» se guarda una foto diaria en ajustes.youtube_fotos (la toma el resumen de las 7:30).
// Los Shorts programados (privados hasta su hora) no se ven: «qué sale hoy» se deduce de la secuencia «Día N».

export const YT_CANAL = process.env.YOUTUBE_CANAL_ID || "UC_CANAL_PRINCIPAL_DE_EJEMPLO";
/** Canales que Harvey sigue: el Farero (por defecto) y Crónicas del Abismo (desde el 20-11-2026). */
export const CANALES: Record<string, string> = { farero: YT_CANAL, misterios: process.env.YOUTUBE_CANAL_SECUNDARIO || "UC_CANAL_SECUNDARIO_EJEMPLO" };
const API = "https://www.googleapis.com/youtube/v3";
const HORA_PUBLICACION = "20:00";

export type VideoYT = { id: string; titulo: string; fecha: string; vistas: number; meGusta: number; comentarios: number | null };
export type ComentarioYT = { autor: string; texto: string; video: string; fecha: string };
export type EstadoYT = {
  canal: string;
  fuente: "api" | "rss";
  suscriptores: number | null;
  vistasCanal: number | null;
  videos: VideoYT[]; // más nuevo primero
  sinResponder: ComentarioYT[] | null; // null = no disponible sin clave
};
type Foto = { suscriptores: number | null; vistasCanal: number | null; vistas: Record<string, number>; ig?: number | null; fb?: number | null };

const PAGINA_FARERO = process.env.FARERO_PAGINA || "Voces del Faro";

/** Seguidores de Instagram y Facebook del Farero (página «Voces del Faro»). */
export async function seguidoresMeta(): Promise<{ ig: number | null; fb: number | null }> {
  if (!metaConfigurado()) return { ig: null, fb: null };
  const p = (await paginas()).find((x) => x.name.toLowerCase() === PAGINA_FARERO.toLowerCase());
  if (!p) return { ig: null, fb: null };
  const [fb, ig] = await Promise.all([
    llamar<{ followers_count?: number; fan_count?: number }>(p.id, { fields: "followers_count,fan_count" }, p.access_token)
      .then((d) => d.followers_count ?? d.fan_count ?? null)
      .catch(() => null),
    p.instagram_business_account
      ? llamar<{ followers_count?: number }>(p.instagram_business_account.id, { fields: "followers_count" }, p.access_token)
          .then((d) => d.followers_count ?? null)
          .catch(() => null)
      : Promise.resolve(null),
  ]);
  return { ig, fb };
}

const num = (x: unknown) => (x == null || x === "" ? 0 : Number(x) || 0);

async function api<T>(ruta: string, params: Record<string, string>): Promise<T> {
  const q = new URLSearchParams({ ...params, key: process.env.YOUTUBE_API_KEY! });
  const r = await fetch(`${API}/${ruta}?${q}`, { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (!r.ok) {
    const msg = ((await r.json().catch(() => ({}))) as { error?: { message?: string } }).error?.message ?? r.statusText;
    throw new Error(`YouTube ${r.status}: ${msg.slice(0, 140)}`);
  }
  return r.json() as Promise<T>;
}

async function conApi(canal = YT_CANAL): Promise<EstadoYT> {
  type Canal = { items?: { snippet: { title: string }; statistics: Record<string, string>; contentDetails: { relatedPlaylists: { uploads: string } } }[] };
  const c = (await api<Canal>("channels", { part: "snippet,statistics,contentDetails", id: canal })).items?.[0];
  if (!c) throw new Error("YouTube no encontró el canal");
  const lista = await api<{ items?: { contentDetails: { videoId: string } }[] }>("playlistItems", {
    part: "contentDetails",
    playlistId: c.contentDetails.relatedPlaylists.uploads,
    maxResults: "15",
  });
  const ids = (lista.items ?? []).map((i) => i.contentDetails.videoId);
  type Vid = { id: string; snippet: { title: string; publishedAt: string }; statistics: Record<string, string> };
  const vids = ids.length ? ((await api<{ items?: Vid[] }>("videos", { part: "snippet,statistics", id: ids.join(",") })).items ?? []) : [];
  const videos = vids
    .map((v) => ({
      id: v.id,
      titulo: v.snippet.title,
      fecha: v.snippet.publishedAt,
      vistas: num(v.statistics.viewCount),
      meGusta: num(v.statistics.likeCount),
      comentarios: num(v.statistics.commentCount),
    }))
    .sort((a, b) => b.fecha.localeCompare(a.fecha));

  // Comentarios recientes sin respuesta (del canal o de nadie). Si falla (p. ej. comentarios desactivados), se omite.
  let sinResponder: ComentarioYT[] | null = null;
  try {
    type Hilo = { snippet: { totalReplyCount: number; videoId?: string; topLevelComment: { snippet: { authorDisplayName: string; authorChannelId?: { value: string }; textOriginal: string; publishedAt: string } } } };
    const hilos = await api<{ items?: Hilo[] }>("commentThreads", { part: "snippet", allThreadsRelatedToChannelId: canal, maxResults: "50", order: "time" });
    const titulo = new Map(videos.map((v) => [v.id, v.titulo]));
    sinResponder = (hilos.items ?? [])
      .filter((h) => h.snippet.totalReplyCount === 0 && h.snippet.topLevelComment.snippet.authorChannelId?.value !== canal)
      .map((h) => {
        const s = h.snippet.topLevelComment.snippet;
        return { autor: s.authorDisplayName, texto: s.textOriginal.slice(0, 200), video: titulo.get(h.snippet.videoId ?? "") ?? "un video", fecha: s.publishedAt };
      });
  } catch (e) {
    console.error("[youtube] comentarios:", (e as Error).message);
  }

  return { canal: c.snippet.title, fuente: "api", suscriptores: num(c.statistics.subscriberCount), vistasCanal: num(c.statistics.viewCount), videos, sinResponder };
}

async function conRss(canal = YT_CANAL): Promise<EstadoYT> {
  const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${canal}`, { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`RSS de YouTube ${r.status}`);
  const xml = await r.text();
  const dec = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const nombre = dec(xml.match(/<title>([^<]*)<\/title>/)?.[1] ?? "YouTube");
  const videos = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)]
    .map(([, e]) => ({
      id: e.match(/<yt:videoId>([^<]+)/)?.[1] ?? "",
      titulo: dec(e.match(/<title>([^<]*)<\/title>/)?.[1] ?? ""),
      fecha: e.match(/<published>([^<]+)/)?.[1] ?? "",
      vistas: num(e.match(/<media:statistics views="(\d+)"/)?.[1]),
      meGusta: num(e.match(/<media:starRating count="(\d+)"/)?.[1]),
      comentarios: null,
    }))
    .filter((v) => v.id)
    .sort((a, b) => b.fecha.localeCompare(a.fecha));
  return { canal: nombre, fuente: "rss", suscriptores: null, vistasCanal: null, videos, sinResponder: null };
}

export async function estadoYoutube(canal = YT_CANAL): Promise<EstadoYT> {
  if (process.env.YOUTUBE_API_KEY) {
    try {
      return await conApi(canal);
    } catch (e) {
      console.error("[youtube] API falló, uso el RSS:", (e as Error).message);
    }
  }
  return conRss(canal);
}

const diaChile = (iso: string) => hoyChile(new Date(iso));

// ---------- Foto diaria (para «desde ayer») ----------
async function leerFotos(): Promise<Record<string, Foto>> {
  try {
    return JSON.parse((await leerAjuste("youtube_fotos")) || "{}");
  } catch {
    return {};
  }
}

/** Guarda la foto de hoy (solo la primera del día) y devuelve la foto anterior más reciente para comparar. */
async function fotoYComparacion(e: EstadoYT, meta: { ig: number | null; fb: number | null }): Promise<{ fecha: string; foto: Foto } | null> {
  const fotos = await leerFotos();
  const hoy = hoyChile();
  const anteriores = Object.keys(fotos).filter((f) => f < hoy).sort();
  const previa = anteriores.length ? { fecha: anteriores[anteriores.length - 1], foto: fotos[anteriores[anteriores.length - 1]] } : null;
  if (!fotos[hoy]) {
    fotos[hoy] = { suscriptores: e.suscriptores, vistasCanal: e.vistasCanal, vistas: Object.fromEntries(e.videos.map((v) => [v.id, v.vistas])), ig: meta.ig, fb: meta.fb };
    const ultimas = Object.keys(fotos).sort().slice(-21); // 3 semanas
    await guardarAjuste("youtube_fotos", JSON.stringify(Object.fromEntries(ultimas.map((f) => [f, fotos[f]]))));
  }
  return previa;
}

/** Qué Short sale hoy a las 20:00, siguiendo la secuencia «Día N» del último publicado. */
function proximoShort(videos: VideoYT[]): string {
  const ultimo = videos[0];
  if (!ultimo) return "No hay Shorts públicos aún.";
  const n = Number(ultimo.titulo.match(/d[ií]a\s*(\d+)/i)?.[1]);
  if (diaChile(ultimo.fecha) === hoyChile()) return `Hoy ya salió «${ultimo.titulo}».`;
  return Number.isFinite(n) && n > 0
    ? `Hoy a las ${HORA_PUBLICACION} sale «Día ${n + 1}» (programado; el último público es «${ultimo.titulo}»).`
    : `Hoy a las ${HORA_PUBLICACION} sale el Short programado (el último público es «${ultimo.titulo}»).`;
}

const fmt = (n: number) => n.toLocaleString("es-CL");
const signo = (n: number) => (n >= 0 ? `+${fmt(n)}` : fmt(n));

function videoComoTexto(v: VideoYT, previa?: Foto) {
  const antes = previa?.vistas[v.id];
  return `«${v.titulo}» (${new Date(v.fecha).toLocaleDateString("es-CL", { timeZone: TZ })}): ${fmt(v.vistas)} vistas${antes != null ? ` (${signo(v.vistas - antes)} desde ayer)` : ""}, ${fmt(v.meGusta)} me gusta${v.comentarios != null ? `, ${fmt(v.comentarios)} comentarios` : ""}`;
}

/** Bloque para el resumen de las 7:30 (y toma la foto diaria). */
export async function youtubeParaResumen(esLunes = false): Promise<string> {
  const [e, meta] = await Promise.all([estadoYoutube(), seguidoresMeta().catch(() => ({ ig: null, fb: null }))]);
  const previa = await fotoYComparacion(e, meta).catch(() => null);
  const ayer = hoyChile(new Date(Date.now() - 86400000));
  const deAyer = e.videos.filter((v) => diaChile(v.fecha) === ayer);
  const lineas = [`Canal de YouTube «${e.canal}» (El Guardián del Faro, mismo proyecto que @vocesdelfaro en Facebook e Instagram):`];
  const cambio = (ahora: number | null | undefined, antes: number | null | undefined) => (ahora == null ? "sin dato" : `${fmt(ahora)}${antes != null ? ` (${signo(ahora - antes)} desde ayer)` : ""}`);
  lineas.push(
    `Seguidores del Farero: YouTube ${cambio(e.suscriptores, previa?.foto.suscriptores)} · Instagram ${cambio(meta.ig, previa?.foto.ig)} · Facebook ${cambio(meta.fb, previa?.foto.fb)}.`,
  );
  if (e.suscriptores != null) {
    const antes = previa?.foto.suscriptores;
    lineas.push(`Suscriptores: ${fmt(e.suscriptores)}${antes != null ? ` (${signo(e.suscriptores - antes)} desde ayer)` : " (sin foto de ayer para comparar)"}.`);
  }
  if (e.vistasCanal != null) {
    const antes = previa?.foto.vistasCanal;
    lineas.push(`Vistas totales del canal: ${fmt(e.vistasCanal)}${antes != null ? ` (${signo(e.vistasCanal - antes)} en las últimas 24 h)` : ""}.`);
  } else if (previa) {
    const sum = e.videos.reduce((s, v) => s + Math.max(0, v.vistas - (previa.foto.vistas[v.id] ?? 0)), 0);
    lineas.push(`Vistas nuevas de los últimos Shorts desde ayer: ${fmt(sum)}.`);
  }
  lineas.push(deAyer.length ? `Short(s) publicados ayer:\n${deAyer.map((v) => videoComoTexto(v, previa?.foto)).join("\n")}` : "Ayer no se publicó ningún Short.");
  const otros = e.videos.filter((v) => !deAyer.includes(v)).slice(0, 3);
  if (otros.length) lineas.push(`Otros recientes:\n${otros.map((v) => videoComoTexto(v, previa?.foto)).join("\n")}`);
  if (e.sinResponder) {
    lineas.push(
      e.sinResponder.length
        ? `Comentarios sin respuesta: ${e.sinResponder.length}. Los más recientes:\n${e.sinResponder.slice(0, 3).map((c) => `- ${c.autor} en «${c.video}»: ${c.texto}`).join("\n")}`
        : "Comentarios sin respuesta: ninguno.",
    );
  }
  lineas.push(proximoShort(e.videos));
  if (esLunes) {
    const semana = e.videos.filter((v) => Date.now() - new Date(v.fecha).getTime() < 7 * 86400000);
    const mejor = [...semana].sort((a, b) => b.vistas - a.vistas)[0];
    if (mejor) lineas.push(`Semana en YouTube: ${semana.length} Shorts, ${fmt(semana.reduce((s, v) => s + v.vistas, 0))} vistas; el mejor fue ${videoComoTexto(mejor)}.`);
  }
  if (e.fuente === "rss") lineas.push("(Sin clave de YouTube: no hay suscriptores ni comentarios; no lo menciones.)");
  return lineas.join("\n");
}

/** Para la herramienta de Harvey: estado actual sin tomar foto. */
export async function youtubeComoTexto(canal = YT_CANAL): Promise<string> {
  const e = await estadoYoutube(canal);
  const esFarero = canal === YT_CANAL;
  const previa = !esFarero ? undefined : await leerFotos().then((f) => {
    const k = Object.keys(f).filter((x) => x < hoyChile()).sort().pop();
    return k ? f[k] : undefined;
  });
  return [
    `Canal «${e.canal}»${e.suscriptores != null ? `: ${fmt(e.suscriptores)} suscriptores` : ""}${e.vistasCanal != null ? `, ${fmt(e.vistasCanal)} vistas totales` : ""}.`,
    ...e.videos.slice(0, 6).map((v) => videoComoTexto(v, previa)),
    e.sinResponder ? `Comentarios sin respuesta: ${e.sinResponder.length}${e.sinResponder.length ? `. Recientes: ${e.sinResponder.slice(0, 3).map((c) => `${c.autor}: ${c.texto}`).join(" | ")}` : ""}.` : "",
    esFarero ? proximoShort(e.videos) : "",
    e.fuente === "rss" ? "(Sin clave de YouTube: no hay suscriptores ni comentarios.)" : "",
  ]
    .filter(Boolean)
    .join("\n");
}
