import "server-only";
import { guardarAjuste, leerAjuste } from "./db";
import { TZ } from "./harvey";
import { leerInformes } from "./informes";
import { llamar, paginas } from "./meta";
import { avisar } from "./push";
import { listarReels, type Reel } from "./reels";
import { hoyChile } from "./turno";
import { estadoYoutube, seguidoresMeta } from "./youtube";

// Reporte diario de «El Guardián del Faro» a las 8:00 de Chile (pedido por Tomás, 19-11-2026):
// videos generados y próximo por generar, qué sale hoy en cada red, hasta cuándo hay cola, seguidores y comentarios
// de ayer. Lo dispara el reloj de 5 min (/api/cron/recordatorios) una vez al día; se guarda en ajustes.farero_reporte.

const PAGINA = process.env.FARERO_PAGINA || "Voces del Faro";
const CALENDARIO = 30;

const diaDe = (iso: string) => hoyChile(new Date(iso));
const corta = (f: string) => {
  const [, m, d] = f.split("-");
  return `${Number(d)}-${m}`;
};
const numDia = (nombre: string) => Number(nombre.match(/d[ií]a\s*(\d+)/i)?.[1]) || 0;
const fmt = (n: number) => n.toLocaleString("es-CL");
const signo = (n: number) => (n >= 0 ? `+${fmt(n)}` : fmt(n));

/** Comentarios recibidos ayer (hora de Chile) en Instagram y Facebook. */
async function comentariosDeAyer(colaFb: Reel[]): Promise<{ ig: number | null; fb: number | null }> {
  const ayer = hoyChile(new Date(Date.now() - 86400000));
  const p = (await paginas()).find((x) => x.name.toLowerCase() === PAGINA.toLowerCase());
  if (!p) return { ig: null, fb: null };
  let ig: number | null = null;
  let fb: number | null = null;
  try {
    const igId = p.instagram_business_account?.id;
    if (igId) {
      const m = await llamar<{ data: { id: string; timestamp: string }[] }>(`${igId}/media`, { fields: "id,timestamp", limit: "15" }, p.access_token);
      const recientes = m.data.filter((x) => Date.now() - new Date(x.timestamp).getTime() < 10 * 86400000);
      const listas = await Promise.all(
        recientes.map((x) =>
          llamar<{ data: { timestamp: string }[] }>(`${x.id}/comments`, { fields: "timestamp", limit: "100" }, p.access_token)
            .then((d) => d.data)
            .catch(() => []),
        ),
      );
      ig = listas.flat().filter((c) => diaDe(c.timestamp) === ayer).length;
    }
  } catch {}
  try {
    const videos = colaFb.filter((r) => r.videoId && r.estado === "publicado").slice(-10);
    const listas = await Promise.all(
      videos.map((r) =>
        llamar<{ data: { created_time: string }[] }>(`${r.videoId}/comments`, { fields: "created_time", limit: "100", filter: "stream" }, p.access_token)
          .then((d) => d.data)
          .catch(() => []),
      ),
    );
    fb = listas.flat().filter((c) => diaDe(c.created_time) === ayer).length;
  } catch {}
  return { ig, fb };
}

export async function reporteFarero(): Promise<{ titulo: string; corto: string; texto: string }> {
  const hoy = hoyChile();
  const [cola, informes, yt, meta, fotosTxt] = await Promise.all([
    listarReels(),
    leerInformes(),
    estadoYoutube().catch(() => null),
    seguidoresMeta().catch(() => ({ ig: null, fb: null })),
    leerAjuste("youtube_fotos"),
  ]);
  const farero = cola.filter((r) => r.cuenta.toLowerCase() === PAGINA.toLowerCase() && r.estado !== "cancelado");
  const porRed = (red: "instagram" | "facebook") => farero.filter((r) => (r.red ?? "instagram") === red);
  const lineas: string[] = [];

  // 1) Videos generados: lo informa la sesión del Farero (scripts/farero-videos.mjs); si no, se deduce de la cola.
  const iv = informes.farero_videos;
  const ultimoInformado = Number(iv?.datos?.ultimo) || 0;
  const ultimoEnCola = Math.max(0, ...farero.map((r) => numDia(r.nombre)));
  const ultimo = Math.max(ultimoInformado, ultimoEnCola);
  const ytHasta = Number(iv?.datos?.youtubeHasta) || 0;
  lineas.push(
    ultimo
      ? `🎬 Videos: hay del Día 1 al ${ultimo}${
          ultimo < CALENDARIO
            ? `; el próximo por generar es el Día ${ultimo + 1} (faltan ${CALENDARIO - ultimo} para completar los ${CALENDARIO}). Los créditos de Flow se recargan cerca de las 15:15.`
            : "; calendario completo."
        }${iv ? "" : " (deducido de la cola: aún no hay aviso de videos nuevos desde el PC)"}`
      : "🎬 Videos: sin datos.",
  );

  // 2) Qué sale hoy y hasta cuándo hay cola.
  const deHoy = (red: "instagram" | "facebook") => porRed(red).find((r) => diaDe(r.cuando) === hoy);
  const hasta = (red: "instagram" | "facebook") => {
    const l = porRed(red)
      .filter((r) => r.estado === "programado" || r.estado === "subiendo")
      .sort((a, b) => a.cuando.localeCompare(b.cuando));
    return l.length ? { dia: numDia(l[l.length - 1].nombre), fecha: diaDe(l[l.length - 1].cuando) } : null;
  };
  // Reels programados por fuera de Harvey (p. ej. en Meta Business Suite desde la sesión del Farero):
  // scripts/farero-videos.mjs --externo 26:2026-12-11,30:2026-12-15 lo guarda en el informe farero_videos.
  const ext = iv?.datos?.externo as { desdeDia: number; desdeFecha: string; hastaDia: number; hastaFecha: string } | undefined;
  const diaExterno = ext && hoy >= ext.desdeFecha && hoy <= ext.hastaFecha
    ? ext.desdeDia + Math.round((Date.parse(hoy) - Date.parse(ext.desdeFecha)) / 86400000)
    : 0;
  const hoyIg = deHoy("instagram") ?? (diaExterno ? ({ nombre: `Día ${diaExterno}` } as Reel) : undefined);
  const hoyFb = deHoy("facebook") ?? (diaExterno ? ({ nombre: `Día ${diaExterno}` } as Reel) : undefined);
  const ytUltimo = yt?.videos[0];
  const ytHoy = ytUltimo && diaDe(ytUltimo.fecha) !== hoy && numDia(ytUltimo.titulo) ? numDia(ytUltimo.titulo) + 1 : null;
  const sale = hoyIg?.nombre ?? hoyFb?.nombre ?? (ytHoy ? `Día ${ytHoy}` : null);
  // YouTube: ✅ si el Short de hoy ya es público o si está dentro de lo programado en YouTube Studio.
  const saleNum = sale ? numDia(sale) : 0;
  const ytSale = saleNum > 0 && ((ytUltimo && numDia(ytUltimo.titulo) >= saleNum) || ytHasta >= saleNum);
  lineas.push(
    sale
      ? `📅 Hoy a las 20:00 sale «${sale}»: Instagram ${hoyIg ? "✅" : "—"} · Facebook ${hoyFb ? "✅" : "—"} · YouTube ${ytSale ? "✅" : "?"}.`
      : "📅 Hoy no hay ningún Reel programado.",
  );
  const conExterno = (h: { dia: number; fecha: string } | null) =>
    ext && ext.hastaFecha >= hoy && (!h || ext.hastaFecha > h.fecha) ? { dia: ext.hastaDia, fecha: ext.hastaFecha } : h;
  const hi = conExterno(hasta("instagram"));
  const hf = conExterno(hasta("facebook"));
  lineas.push(
    `🗓️ Cola: Instagram hasta ${hi ? `el Día ${hi.dia} (${corta(hi.fecha)})` : "— (vacía)"} · Facebook hasta ${hf ? `el Día ${hf.dia} (${corta(hf.fecha)})` : "— (vacía)"} · YouTube ${ytHasta ? `hasta el Día ${ytHasta}` : "sin dato de programación"}.`,
  );
  const en3 = hoyChile(new Date(Date.now() + 3 * 86400000));
  const cortas = [!hi || hi.fecha < en3 ? "Instagram" : "", !hf || hf.fecha < en3 ? "Facebook" : ""].filter(Boolean);
  if (cortas.length) lineas.push(`⚠️ ${cortas.join(" y ")} se queda${cortas.length > 1 ? "n" : ""} sin videos en los próximos 3 días: hay que generar y programar más.`);

  // 3) Seguidores (comparados con la foto diaria que guarda el resumen de las 7:30).
  let previa: { suscriptores?: number | null; ig?: number | null; fb?: number | null } | undefined;
  try {
    const fotos = JSON.parse(fotosTxt || "{}") as Record<string, { suscriptores?: number | null; ig?: number | null; fb?: number | null }>;
    const k = Object.keys(fotos)
      .filter((f) => f < hoy)
      .sort()
      .pop();
    previa = k ? fotos[k] : undefined;
  } catch {}
  const seg = (ahora: number | null | undefined, antes: number | null | undefined) =>
    ahora == null ? "s/d" : `${fmt(ahora)}${antes != null ? ` (${signo(ahora - antes)})` : ""}`;
  lineas.push(
    `👥 Seguidores: YouTube ${seg(yt?.suscriptores, previa?.suscriptores)} · Instagram ${seg(meta.ig, previa?.ig)} · Facebook ${seg(meta.fb, previa?.fb)}${
      yt?.suscriptores == null ? " (para los suscriptores de YouTube falta la clave de la API)" : ""
    }.`,
  );

  // 4) Comentarios de ayer.
  const com = await comentariosDeAyer(porRed("facebook")).catch(() => ({ ig: null, fb: null }));
  const ayer = hoyChile(new Date(Date.now() - 86400000));
  const ytCom = yt?.sinResponder ? yt.sinResponder.filter((c) => diaDe(c.fecha) === ayer).length : null;
  lineas.push(
    `💬 Comentarios de ayer: Instagram ${com.ig ?? "s/d"} · Facebook ${com.fb ?? "s/d"}${ytCom != null ? ` · YouTube ${ytCom} sin responder` : ""} (los responde la tarea «farero-responder-comentarios»).`,
  );

  const titulo = "🌿 El Farero hoy";
  const corto = [
    sale ? `Hoy sale «${sale}» a las 20:00.` : "Hoy no hay Reel programado.",
    ultimo ? `Videos hasta el Día ${ultimo}.` : "",
    cortas.length ? `⚠️ ${cortas.join(" y ")} sin videos en 3 días.` : "",
    meta.ig != null ? `IG ${seg(meta.ig, previa?.ig)} · FB ${seg(meta.fb, previa?.fb)}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const texto = `${titulo} — ${new Intl.DateTimeFormat("es-CL", { dateStyle: "full", timeZone: TZ }).format(new Date())}\n\n${lineas.join("\n")}`;
  return { titulo, corto, texto };
}

/** Lo llama el reloj de 5 min: manda el reporte una vez al día, desde las 8:00 de Chile. */
export async function reporteFareroSiToca(forzar = false): Promise<boolean> {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", hour: "2-digit" }).formatToParts(new Date()).map((x) => [x.type, x.value]),
  );
  const hora = Number(p.hour);
  if (!forzar && (hora < 8 || hora > 10)) return false;
  const hoy = hoyChile();
  const previo = JSON.parse((await leerAjuste("farero_reporte")) || "{}") as { fecha?: string };
  if (!forzar && previo.fecha === hoy) return false;
  // Se marca antes de armarlo, para que dos vueltas seguidas del reloj no lo manden dos veces.
  await guardarAjuste("farero_reporte", JSON.stringify({ fecha: hoy, enviando: new Date().toISOString() }));
  const r = await reporteFarero();
  await guardarAjuste("farero_reporte", JSON.stringify({ fecha: hoy, texto: r.texto, creado: new Date().toISOString() }));
  await avisar(r.titulo, r.corto, "/", r.texto);
  return true;
}
