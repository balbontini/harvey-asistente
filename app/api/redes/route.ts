import { metaConfigurado } from "@/lib/meta";
import { leerConfigDiaria, mensajesSinLeer, publicaciones } from "@/lib/redes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Publicaciones recientes de todas las cuentas, mensajes sin leer y el recordatorio diario (panel «Redes»).
export async function GET() {
  if (!metaConfigurado()) return Response.json({ publicaciones: [], mensajes: [], diaria: null });
  const [lista, mensajes, diaria] = await Promise.all([
    publicaciones(7).catch((e) => (console.error("[redes]", e), null)),
    mensajesSinLeer().catch(() => []),
    leerConfigDiaria(),
  ]);
  return Response.json({ publicaciones: lista?.slice(0, 30) ?? null, mensajes, diaria });
}
