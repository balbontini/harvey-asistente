import { resumenDe } from "@/lib/db";
import { generarResumen } from "@/lib/resumen";
import { hoyChile } from "@/lib/turno";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// El resumen de hoy. Si aún no existe, lo prepara en el momento.
export async function GET() {
  const hoy = hoyChile();
  const guardado = await resumenDe(hoy);
  if (guardado) return Response.json({ texto: guardado.texto, creado: guardado.creado });
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: "Sin cerebro" }, { status: 503 });
  const texto = await generarResumen();
  return Response.json({ texto, creado: new Date().toISOString() });
}
