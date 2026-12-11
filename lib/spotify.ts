import "server-only";
// Control de Spotify (requiere Spotify Premium y una app en developer.spotify.com).
// El permiso de su cuenta se guarda como "refresh token" en ajustes.spotify_token.
import { guardarAjuste, leerAjuste } from "./db";

export type AccionMusica = "reproducir" | "pausar" | "seguir" | "siguiente" | "anterior" | "que_suena" | "abrir";

// En el iPhone, Spotify solo aparece como "dispositivo" mientras algo suena (abierto en pausa no basta).
// Si no hay ninguno, la respuesta empieza con [abrir <uri>]: /api/chat lo quita y la interfaz abre
// esa lista o canción directo en la app de Spotify; después de un play, Harvey ya lo controla.
const abrir = (uri: string, texto: string) => `[abrir ${uri}] ${texto}`;
export const SIN_SPOTIFY = abrir(
  "spotify:",
  "No hay ningún Spotify sonando y Spotify no deja ponerle play a distancia a una app detenida. Le abrí Spotify en su pantalla: dile que le dé play a cualquier cosa y desde ahí tú lo controlas todo.",
);

type Hallazgo = { uri: string; texto: string };
async function buscar(busqueda: string): Promise<Hallazgo | null> {
  const b = await api(`/search?type=track,playlist,artist&limit=3&market=CL&q=${encodeURIComponent(busqueda)}`);
  const d = (await b.json()) as {
    tracks?: { items: { uri: string; name: string; artists: { name: string }[] }[] };
    playlists?: { items: ({ uri: string; name: string } | null)[] };
    artists?: { items: { uri: string; name: string }[] };
  };
  const pl = d.playlists?.items.find(Boolean);
  const tema = d.tracks?.items[0];
  const artista = d.artists?.items[0];
  const quiereLista = /playlist|lista|música para|musica para|para (manejar|entrenar|trabajar|dormir|relajarse)|ambiente|cualquier/i.test(busqueda);
  if (quiereLista && pl) return { uri: pl.uri, texto: `la lista «${pl.name}»` };
  if (tema) return { uri: tema.uri, texto: `«${tema.name}» de ${tema.artists.map((a) => a.name).join(", ")}` };
  if (artista) return { uri: artista.uri, texto: `música de ${artista.name}` };
  if (pl) return { uri: pl.uri, texto: `la lista «${pl.name}»` };
  return null;
}

export const spotifyConfigurado = () => Boolean(process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET);
export const REDIRECCION_SPOTIFY = "https://tu-harvey.vercel.app/api/spotify/callback";
export const PERMISOS_SPOTIFY = "user-read-playback-state user-modify-playback-state user-read-currently-playing";

const basic = () => Buffer.from(`${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`).toString("base64");

export async function canjearCodigo(codigo: string): Promise<void> {
  const r = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { Authorization: `Basic ${basic()}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code: codigo, redirect_uri: REDIRECCION_SPOTIFY }),
  });
  const d = (await r.json()) as { refresh_token?: string; error_description?: string };
  if (!d.refresh_token) throw new Error(d.error_description ?? "Spotify no entregó el permiso");
  await guardarAjuste("spotify_token", d.refresh_token);
}

let cache: { token: string; vence: number } | null = null;
async function tokenAcceso(): Promise<string> {
  if (cache && cache.vence > Date.now() + 60000) return cache.token;
  const refresh = await leerAjuste("spotify_token");
  if (!refresh) throw new Error("SIN_CUENTA");
  const r = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { Authorization: `Basic ${basic()}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh }),
  });
  const d = (await r.json()) as { access_token?: string; expires_in?: number; refresh_token?: string };
  if (!d.access_token) throw new Error("SIN_CUENTA");
  if (d.refresh_token) await guardarAjuste("spotify_token", d.refresh_token);
  cache = { token: d.access_token, vence: Date.now() + (d.expires_in ?? 3600) * 1000 };
  return cache.token;
}

async function api(ruta: string, metodo = "GET", cuerpo?: unknown): Promise<Response> {
  return fetch(`https://api.spotify.com/v1${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${await tokenAcceso()}`, "Content-Type": "application/json" },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
}

type Dispositivo = { id: string; is_active: boolean; type: string; name: string; is_restricted?: boolean };

/** Dónde sonará: el dispositivo activo o, si no hay, el celular o PC que tiene Spotify abierto. */
async function elegirDispositivo(): Promise<Dispositivo | null> {
  const r = await api("/me/player/devices");
  if (!r.ok) return null;
  const { devices = [] } = (await r.json()) as { devices?: Dispositivo[] };
  const libres = devices.filter((d) => !d.is_restricted);
  return libres.find((d) => d.is_active) ?? libres.find((d) => d.type === "Smartphone") ?? libres.find((d) => d.type === "Computer") ?? libres[0] ?? null;
}

export async function musica(accion: AccionMusica, busqueda?: string): Promise<string> {
  if (!spotifyConfigurado()) return "Spotify todavía no está conectado (falta crear la app de Spotify).";
  try {
    if (accion === "abrir") {
      const d = await elegirDispositivo();
      return d ? `Spotify ya está abierto en «${d.name}». Pregúntale qué quiere escuchar.` : SIN_SPOTIFY;
    }
    if (accion === "que_suena") {
      const r = await api("/me/player/currently-playing");
      if (r.status === 204) return "No está sonando nada en Spotify ahora.";
      const d = (await r.json()) as { item?: { name: string; artists?: { name: string }[] }; is_playing?: boolean };
      return d.item ? `${d.is_playing ? "Suena" : "En pausa"}: ${d.item.name} de ${d.item.artists?.map((a) => a.name).join(", ")}.` : "No está sonando nada.";
    }
    const disp = await elegirDispositivo();
    if (!disp) {
      if (accion === "pausar") return "No está sonando nada en Spotify.";
      const h = accion === "reproducir" && busqueda ? await buscar(busqueda) : null;
      if (!h) return SIN_SPOTIFY;
      return abrir(
        h.uri,
        `Spotify no estaba sonando, así que le abrí ${h.texto} directo en la app de Spotify en su pantalla. Dile que, si no parte sola, le dé play una vez; desde ahí tú lo controlas todo (pausar, siguiente, cambiar).`,
      );
    }
    // Si no sonaba en ninguna parte, se manda directo al celular o PC que tiene Spotify abierto.
    const en = disp.is_active ? "" : `?device_id=${encodeURIComponent(disp.id)}`;
    if (!disp.is_active && accion !== "reproducir" && accion !== "seguir") {
      await api("/me/player", "PUT", { device_ids: [disp.id], play: false });
    }
    let r: Response;
    if (accion === "reproducir") {
      if (!busqueda) r = await api(`/me/player/play${en}`, "PUT");
      else {
        const h = await buscar(busqueda);
        if (!h) return `No encontré «${busqueda}» en Spotify.`;
        r = await api(`/me/player/play${en}`, "PUT", h.uri.startsWith("spotify:track:") ? { uris: [h.uri] } : { context_uri: h.uri });
        if (r.ok || r.status === 204) return `Pongo ${h.texto}.`;
      }
    } else {
      const rutas: Record<string, [string, string]> = {
        pausar: ["/me/player/pause", "PUT"],
        seguir: [`/me/player/play${en}`, "PUT"],
        siguiente: ["/me/player/next", "POST"],
        anterior: ["/me/player/previous", "POST"],
      };
      r = await api(rutas[accion][0], rutas[accion][1]);
    }
    if (r.status === 404) return SIN_SPOTIFY;
    if (r.status === 403) return "Spotify no lo permite (el control remoto requiere Spotify Premium).";
    if (!r.ok && r.status !== 204) return `Spotify respondió ${r.status}.`;
    return { pausar: "Pausado.", seguir: "Sigue la música.", siguiente: "Siguiente canción.", anterior: "Canción anterior.", reproducir: "Listo." }[accion] ?? "Listo.";
  } catch (e) {
    if ((e as Error).message === "SIN_CUENTA") return "Falta conectar su cuenta de Spotify: dile que entre a Ajustes → Conectar Spotify.";
    return `No pude hablar con Spotify: ${(e as Error).message}`;
  }
}
