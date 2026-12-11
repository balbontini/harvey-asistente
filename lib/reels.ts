import "server-only";
import { createClient } from "@supabase/supabase-js";
import { guardarAjuste, leerAjuste } from "./db";
import { TZ } from "./harvey";
import { llamar, paginas } from "./meta";

// Reels programados para Instagram (permiso instagram_content_publish).
// Instagram no deja programar por API: Harvey guarda la cola en ajustes.reels_programados y el reloj de
// Supabase (cada 5 min, /api/cron/recordatorios) los publica cuando llega la hora:
//   1) URL firmada del video en Supabase Storage (bucket privado «videos»)
//   2) POST /{ig}/media  media_type=REELS  → contenedor (Instagram descarga y procesa el video, ~30 s a 2 min)
//   3) cuando el contenedor está FINISHED → POST /{ig}/media_publish → aviso al celular con el enlace.
// Tope de Instagram: ~50 publicaciones por API cada 24 h.

const BUCKET = "videos";
const CUENTA_POR_DEFECTO = process.env.REELS_CUENTA || "Voces del Faro";

export type Reel = {
  id: number;
  red?: "instagram" | "facebook"; // sin valor = instagram
  cuenta: string; // nombre de la página de Facebook (o @usuario de Instagram)
  ruta: string; // ruta del video en el bucket «videos»
  nombre: string; // nombre original del archivo (para mostrarlo)
  descripcion: string;
  cuando: string; // ISO (UTC)
  estado: "programado" | "subiendo" | "publicado" | "error" | "cancelado";
  contenedor?: string;
  igId?: string;
  videoId?: string; // Facebook
  enlace?: string;
  error?: string;
  intentos?: number;
};

function sb() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) throw new Error("La memoria (Supabase) no está conectada");
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function listarReels(): Promise<Reel[]> {
  try {
    return JSON.parse((await leerAjuste("reels_programados")) || "[]") as Reel[];
  } catch {
    return [];
  }
}

async function guardar(lista: Reel[]) {
  // Se guardan los pendientes y los últimos 30 terminados.
  const pendientes = lista.filter((r) => r.estado === "programado" || r.estado === "subiendo");
  const resto = lista.filter((r) => !pendientes.includes(r)).sort((a, b) => b.cuando.localeCompare(a.cuando)).slice(0, 30);
  await guardarAjuste("reels_programados", JSON.stringify([...pendientes, ...resto].sort((a, b) => a.cuando.localeCompare(b.cuando))));
}

export async function programarReel(r: { ruta: string; nombre?: string; descripcion: string; cuando: string; cuenta?: string; red?: "instagram" | "facebook" }): Promise<Reel> {
  const fecha = new Date(r.cuando);
  if (Number.isNaN(fecha.getTime())) throw new Error("Fecha inválida");
  if (r.descripcion.length > 2200) throw new Error("La descripción supera los 2.200 caracteres de Instagram");
  const lista = await listarReels();
  const nuevo: Reel = {
    id: Math.max(0, ...lista.map((x) => x.id)) + 1,
    red: r.red ?? "instagram",
    cuenta: r.cuenta || CUENTA_POR_DEFECTO,
    ruta: r.ruta,
    nombre: r.nombre || r.ruta.split("/").pop() || r.ruta,
    descripcion: r.descripcion,
    cuando: fecha.toISOString(),
    estado: "programado",
  };
  const extra: Reel[] = [];
  // Regla permanente (ajustes.reels_espejo_facebook): lo que sale en Instagram de esa cuenta se comparte también
  // en su página de Facebook, a la misma hora.
  const espejo = await reglaEspejo();
  if (nuevo.red === "instagram" && espejo && nuevo.cuenta.toLowerCase() === espejo.cuenta.toLowerCase()) {
    extra.push({ ...nuevo, id: nuevo.id + 1, red: "facebook", cuando: new Date(new Date(nuevo.cuando).getTime() + (espejo.desfaseMin ?? 0) * 60000).toISOString(), descripcion: espejo.link ? nuevo.descripcion.replace(/en el link del perfil/gi, `aquí 👉 ${espejo.link}`).replace(/link (en|de) (mi |el |tu )?perfil|link del perfil/gi, espejo.link) : nuevo.descripcion });
  }
  await guardar([...lista, nuevo, ...extra]);
  return nuevo;
}

/** Regla «cada Reel de Instagram también en Facebook»: { activo, cuenta, link? } en ajustes.reels_espejo_facebook. */
export async function reglaEspejo(): Promise<{ cuenta: string; link?: string; desfaseMin?: number } | null> {
  try {
    const r = JSON.parse((await leerAjuste("reels_espejo_facebook")) || "null") as { activo?: boolean; cuenta?: string; link?: string; desfaseMin?: number } | null;
    return r?.activo && r.cuenta ? { cuenta: r.cuenta, link: r.link || undefined, desfaseMin: r.desfaseMin } : null;
  } catch {
    return null;
  }
}

export async function cancelarReel(id: number): Promise<Reel | null> {
  const lista = await listarReels();
  const r = lista.find((x) => x.id === id && x.estado === "programado");
  if (!r) return null;
  r.estado = "cancelado";
  await guardar(lista);
  return r;
}

export async function cambiarReel(id: number, cambios: { cuando?: string; descripcion?: string }): Promise<Reel | null> {
  const lista = await listarReels();
  const r = lista.find((x) => x.id === id && x.estado === "programado");
  if (!r) return null;
  if (cambios.cuando) {
    const f = new Date(cambios.cuando);
    if (Number.isNaN(f.getTime())) throw new Error("Fecha inválida");
    r.cuando = f.toISOString();
  }
  if (cambios.descripcion) r.descripcion = cambios.descripcion;
  await guardar(lista);
  return r;
}

/** Cuenta de Instagram (id + token de la página) cuyo nombre o @usuario coincide con `cuenta`. */
async function cuentaInstagram(cuenta: string): Promise<{ igId: string; token: string; nombre: string }> {
  const c = cuenta.toLowerCase().replace(/^@/, "");
  const lista = await paginas();
  for (const p of lista) {
    const ig = p.instagram_business_account?.id;
    if (!ig) continue;
    let usuario = "";
    try {
      usuario = (await llamar<{ username?: string }>(ig, { fields: "username" }, p.access_token)).username?.toLowerCase() ?? "";
    } catch {}
    if (p.name.toLowerCase().includes(c) || c.includes(p.name.toLowerCase()) || (usuario && (usuario === c || c.includes(usuario)))) {
      return { igId: ig, token: p.access_token, nombre: usuario ? `@${usuario}` : p.name };
    }
  }
  throw new Error(`No encontré una cuenta de Instagram conectada para «${cuenta}»`);
}

async function postear<T>(ruta: string, params: Record<string, string>): Promise<T> {
  const r = await fetch(`https://graph.facebook.com/v27.0/${ruta}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  const d = (await r.json()) as T & { error?: { message: string; error_user_msg?: string } };
  if (!r.ok || d.error) throw new Error(d.error?.error_user_msg || d.error?.message || `Meta ${r.status}`);
  return d;
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Página de Facebook (id + token) cuyo nombre coincide con `cuenta`. Solo esa página. */
async function paginaFacebook(cuenta: string): Promise<{ id: string; token: string; nombre: string }> {
  const c = cuenta.toLowerCase().replace(/^@/, "");
  const p = (await paginas()).find((x) => x.name.toLowerCase() === c) ?? (await paginas()).find((x) => x.name.toLowerCase().includes(c));
  if (!p) throw new Error(`No encontré la página de Facebook «${cuenta}»`);
  return { id: p.id, token: p.access_token, nombre: p.name };
}

/** Reel de Facebook: inicia la subida, Facebook descarga el video desde la URL firmada y se publica. */
async function subirReelFacebook(r: Reel): Promise<void> {
  const pg = await paginaFacebook(r.cuenta);
  const { data, error } = await sb().storage.from(BUCKET).createSignedUrl(r.ruta, 6 * 3600);
  if (error || !data) throw new Error(`No encontré el video en el almacén: ${error?.message}`);
  const ini = await postear<{ video_id: string; upload_url: string }>(`${pg.id}/video_reels`, { upload_phase: "start", access_token: pg.token });
  const sub = await fetch(ini.upload_url, {
    method: "POST",
    headers: { Authorization: `OAuth ${pg.token}`, file_url: data.signedUrl },
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  const ds = (await sub.json().catch(() => ({}))) as { success?: boolean; debug_info?: { message?: string } };
  if (!sub.ok || ds.success === false) throw new Error(`Facebook no recibió el video: ${ds.debug_info?.message ?? sub.status}`);
  await postear(`${pg.id}/video_reels`, { upload_phase: "finish", video_id: ini.video_id, video_state: "PUBLISHED", description: r.descripcion, access_token: pg.token });
  r.videoId = ini.video_id;
}

/**
 * Avanza la cola: crea los contenedores de los Reels que ya tocan y publica los que Instagram terminó de procesar.
 * Devuelve los avisos para mandar al celular. Pensado para correr cada 5 minutos (máx. ~25 s por vuelta).
 */
export async function procesarReels(): Promise<{ titulo: string; texto: string; url?: string }[]> {
  const lista = await listarReels();
  const ahora = Date.now();
  const avisos: { titulo: string; texto: string; url?: string }[] = [];
  let cambio = false;
  const inicio = Date.now();

  for (const r of lista) {
    if (Date.now() - inicio > 20000) break;
    try {
      if (r.red === "facebook") {
        if (r.estado === "programado" && new Date(r.cuando).getTime() <= ahora) {
          await subirReelFacebook(r);
          r.estado = "subiendo";
          cambio = true;
          await espera(5000);
        }
        if (r.estado === "subiendo" && r.videoId) {
          const pg = await paginaFacebook(r.cuenta);
          type Est = { status?: { video_status?: string; publishing_phase?: { status?: string }; processing_phase?: { status?: string; error?: { message?: string } } }; permalink_url?: string };
          const s = await llamar<Est>(r.videoId, { fields: "status,permalink_url" }, pg.token);
          const vs = s.status?.video_status;
          if (vs === "error" || s.status?.processing_phase?.status === "error") {
            throw new Error(`Facebook no pudo procesar el video (${s.status?.processing_phase?.error?.message ?? "error"})`);
          }
          if (s.status?.publishing_phase?.status === "complete" || vs === "ready") {
            r.estado = "publicado";
            r.enlace = s.permalink_url ? (s.permalink_url.startsWith("http") ? s.permalink_url : `https://www.facebook.com${s.permalink_url}`) : undefined;
            cambio = true;
            avisos.push({ titulo: `Reel publicado en Facebook (${pg.nombre})`, texto: r.descripcion.split("\n")[0].slice(0, 100), url: r.enlace });
          } else if (Date.now() - new Date(r.cuando).getTime() > 3 * 3600000) {
            throw new Error("Facebook lleva más de 3 horas procesando el video");
          }
        }
        continue;
      }
      if (r.estado === "programado" && new Date(r.cuando).getTime() <= ahora) {
        const ig = await cuentaInstagram(r.cuenta);
        const { data, error } = await sb().storage.from(BUCKET).createSignedUrl(r.ruta, 6 * 3600);
        if (error || !data) throw new Error(`No encontré el video en el almacén: ${error?.message}`);
        const c = await postear<{ id: string }>(`${ig.igId}/media`, {
          media_type: "REELS",
          video_url: data.signedUrl,
          caption: r.descripcion,
          share_to_feed: "true",
          access_token: ig.token,
        });
        r.contenedor = c.id;
        r.igId = ig.igId;
        r.estado = "subiendo";
        cambio = true;
        await espera(8000); // Instagram necesita unos segundos antes de preguntar
      }
      if (r.estado === "subiendo" && r.contenedor && r.igId) {
        const ig = await cuentaInstagram(r.cuenta);
        const s = await llamar<{ status_code: string; status?: string }>(r.contenedor, { fields: "status_code,status" }, ig.token);
        if (s.status_code === "FINISHED") {
          const pub = await postear<{ id: string }>(`${r.igId}/media_publish`, { creation_id: r.contenedor, access_token: ig.token });
          const info = await llamar<{ permalink?: string }>(pub.id, { fields: "permalink" }, ig.token).catch(() => ({}) as { permalink?: string });
          r.estado = "publicado";
          r.enlace = info.permalink;
          cambio = true;
          avisos.push({ titulo: `Reel publicado en ${ig.nombre}`, texto: r.descripcion.split("\n")[0].slice(0, 100), url: info.permalink });
        } else if (s.status_code === "ERROR" || s.status_code === "EXPIRED") {
          throw new Error(`Instagram no pudo procesar el video (${s.status ?? s.status_code})`);
        } else if (Date.now() - new Date(r.cuando).getTime() > 3 * 3600000) {
          throw new Error("Instagram lleva más de 3 horas procesando el video");
        }
      }
    } catch (e) {
      const msg = (e as Error).message;
      r.intentos = (r.intentos ?? 0) + 1;
      cambio = true;
      console.error(`[reels] #${r.id}:`, msg);
      // Meta sin acceso (cuenta de desarrollador bloqueada, token vencido o páginas que no aparecen, como el
      // 02-12-2026): no es culpa del Reel. Se sigue intentando cada 5 min hasta 24 h después de su hora y se avisa
      // una sola vez; apenas vuelve el acceso, se publica solo.
      const sinAccesoMeta = /api access blocked|no encontré (una cuenta de instagram|la página de facebook)|access token|oauth|session has expired/i.test(msg);
      if (sinAccesoMeta && Date.now() - new Date(r.cuando).getTime() < 24 * 3600000) {
        if (!r.error) avisos.push({ titulo: "Reel en espera: Meta sin acceso", texto: `${r.nombre}: ${msg.slice(0, 100)}. Lo publico apenas vuelva el acceso.` });
        r.error = msg.slice(0, 200);
        r.intentos = 0; // los reintentos por fallas pasajeras se cuentan recién cuando vuelve el acceso
        continue;
      }
      // Errores pasajeros (red, Meta saturado): se reintenta en la próxima vuelta, hasta 3 veces.
      if (r.intentos >= 3 || sinAccesoMeta || /procesar|almacén|no encontré|3 horas|inválid/i.test(msg)) {
        r.estado = "error";
        r.error = msg.slice(0, 200);
        avisos.push({ titulo: "No pude publicar un Reel", texto: `${r.nombre}: ${msg.slice(0, 120)}` });
      }
    }
  }
  if (cambio) await guardar(lista);
  return avisos;
}

const hora = (iso: string) =>
  new Date(iso).toLocaleString("es-CL", { timeZone: TZ, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function reelsComoTexto(lista: Reel[]): string {
  const visibles = lista.filter((r) => r.estado !== "cancelado").slice(-15);
  if (!visibles.length) return "No hay Reels programados.";
  return visibles
    .map((r) => {
      const desc = r.descripcion.split("\n")[0].slice(0, 70);
      const extra = r.estado === "error" ? ` — error: ${r.error}` : r.estado === "publicado" && r.enlace ? ` — ${r.enlace}` : "";
      return `#${r.id} [${r.estado}] ${hora(r.cuando)} · ${r.red === "facebook" ? "Facebook" : "Instagram"} ${r.cuenta} · ${r.nombre} · «${desc}»${extra}`;
    })
    .join("\n");
}

/** ¿El token tiene permiso para publicar en Instagram? */
export async function puedePublicarInstagram(): Promise<boolean> {
  try {
    const d = await llamar<{ data: { permission: string; status: string }[] }>("me/permissions");
    return d.data.some((p) => p.permission === "instagram_content_publish" && p.status === "granted");
  } catch {
    return false;
  }
}

/** Ruta en el almacén del video de un trabajo del taller (el editado si está listo; si no, el original). */
export async function videoDeTrabajo(id: number): Promise<{ ruta: string; nombre: string }> {
  const { data, error } = await sb().from("videos").select("id,estado,archivos,salida").eq("id", id).maybeSingle();
  if (error || !data) throw new Error(`No encontré el video #${id}`);
  const v = data as { estado: string; archivos: string[]; salida: string | null };
  const ruta = v.estado === "listo" && v.salida ? v.salida : v.archivos.find((a) => /\.(mp4|mov|m4v)$/i.test(a));
  if (!ruta) throw new Error(`El trabajo #${id} no tiene un video (¿es de fotos y aún no está listo?)`);
  return { ruta, nombre: `video #${id}` };
}
