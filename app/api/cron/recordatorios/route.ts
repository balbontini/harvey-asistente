import { recordatoriosVencidos } from "@/lib/agenda";
import { reporteFareroSiToca } from "@/lib/farero";
import { avisar } from "@/lib/push";
import { procesarReels } from "@/lib/reels";

export const runtime = "nodejs";
export const maxDuration = 60;

// Lo llama el reloj de Supabase cada 5 minutos (sin clave: solo hace lo que ya venció, una vez).
// - Recordatorios vencidos → aviso al celular.
// - Reels programados que ya tocan → se suben y publican en Instagram/Facebook (lib/reels.ts).
// - Reporte diario del Guardián del Faro, una vez desde las 8:00 de Chile (lib/farero.ts).
//   Con «Authorization: Bearer CRON_SECRET» y ?farero=forzar se manda en el momento (prueba).
export async function POST(req: Request) {
  const vencidos = await recordatoriosVencidos();
  for (const r of vencidos) await avisar("Recordatorio", r.texto, "/");
  const avisosReels = await procesarReels().catch((e) => {
    console.error("[cron] reels:", (e as Error).message);
    return [];
  });
  for (const a of avisosReels) await avisar(a.titulo, a.texto, a.url ?? "/");
  const forzar =
    new URL(req.url).searchParams.get("farero") === "forzar" &&
    Boolean(process.env.CRON_SECRET) &&
    req.headers.get("authorization") === `Bearer ${process.env.CRON_SECRET}`;
  const farero = await reporteFareroSiToca(forzar).catch((e) => {
    console.error("[cron] reporte farero:", (e as Error).message);
    return false;
  });
  return Response.json({ ok: true, avisados: vencidos.length, reels: avisosReels.length, farero });
}

export const GET = POST;
