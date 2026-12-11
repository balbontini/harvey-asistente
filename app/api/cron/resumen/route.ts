import { timingSafeEqual } from "node:crypto";
import { resumenDe } from "@/lib/db";
import { avisar } from "@/lib/push";
import { generarResumen } from "@/lib/resumen";
import { hoyChile } from "@/lib/turno";

export const runtime = "nodejs";
export const maxDuration = 60;

// Lo llama el reloj de Supabase (pg_cron) a las 10:30 y 11:30 UTC, sin clave.
// Sin clave solo actúa si en Chile son las 7 de la mañana y aún no se preparó el
// resumen de hoy (como mucho una vez al día). Con CRON_SECRET se puede forzar.
function autorizado(req: Request): boolean {
  const secreto = process.env.CRON_SECRET;
  const dado = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!secreto || !dado) return false;
  const a = Buffer.from(secreto);
  const b = Buffer.from(dado);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  const pedido = (await req.json().catch(() => ({}))) as { forzar?: boolean };
  const forzar = Boolean(pedido.forzar) && autorizado(req);

  const hora = Number(
    new Intl.DateTimeFormat("es-CL", { hour: "numeric", hour12: false, timeZone: "America/Santiago" }).format(new Date()),
  );
  if (!forzar && hora !== 7) return Response.json({ omitido: `En Chile son las ${hora}, no las 7` });
  if (!forzar && (await resumenDe(hoyChile()))) return Response.json({ omitido: "Ya estaba listo" });

  const texto = await generarResumen();
  const enviados = await avisar("Tu resumen está listo, Tomás", "Toca para que te lo lea.", "/?resumen=1");
  return Response.json({ ok: true, enviados, largo: texto.length });
}
