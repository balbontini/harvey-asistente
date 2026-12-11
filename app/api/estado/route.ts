import { gastoDelMes, leerAjuste, ultimosMensajes } from "@/lib/db";
import { CONSULTA_IMPORTANTES, buscarCorreos, gmailConfigurado } from "@/lib/gmail";
import { campanas, metaConfigurado, metricasRedes } from "@/lib/meta";
import { pushConfigurado } from "@/lib/push";
import { resumenVentas, shopifyConfigurado } from "@/lib/shopify";
import { climaActual } from "@/lib/clima";
import { listarBorradores } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Historial reciente, gasto del mes, correos y qué piezas están conectadas.
export async function GET() {
  const [mensajes, gasto, correos, ventas, redes, anuncios] = await Promise.all([
    ultimosMensajes(30),
    gastoDelMes(),
    gmailConfigurado()
      ? buscarCorreos(`${CONSULTA_IMPORTANTES} is:unread`, 40).catch(() => null)
      : Promise.resolve(null),
    shopifyConfigurado() ? resumenVentas().catch((err) => (console.error("[estado] shopify", err), null)) : Promise.resolve(null),
    metaConfigurado() ? metricasRedes().catch((err) => (console.error("[estado] redes", err), null)) : Promise.resolve(null),
    metaConfigurado() ? campanas("yesterday").catch((err) => (console.error("[estado] ads", err), null)) : Promise.resolve(null),
  ]);
  const [clima, borradores] = await Promise.all([
    climaActual(false),
    listarBorradores("borrador", 3).catch(() => []),
  ]);
  return Response.json({
    mensajes,
    gasto,
    correosNoLeidos: correos ? correos.length : null,
    ventas,
    clima,
    borradores: borradores.map((b) => ({ id: b.id, marca: b.marca, texto: b.texto.slice(0, 80) })),
    redes,
    anuncios,
    conectado: {
      cerebro: Boolean(process.env.ANTHROPIC_API_KEY),
      voz: true, // voz gratis de Microsoft (sin clave); ElevenLabs queda de respaldo
      memoria: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY),
      gmail: gmailConfigurado(),
      avisos: pushConfigurado(),
      shopify: shopifyConfigurado(),
      meta: metaConfigurado(),
    },
  });
}
