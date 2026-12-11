import { guardarAjuste, leerAjuste } from "@/lib/db";
import { campanas, metaConfigurado, renovarTokenSiToca } from "@/lib/meta";
import { avisar } from "@/lib/push";
import { cargosGrandesNuevos } from "@/lib/gastos";
import { gmailConfigurado } from "@/lib/gmail";
import { hoyChile } from "@/lib/turno";
import { revisarRedes } from "@/lib/redes";

export const runtime = "nodejs";
export const maxDuration = 60;

// Lo llama el reloj de Supabase cada hora (sin clave: solo lee y avisa como mucho
// una vez al día por campaña). Si una campaña gastó hoy más del umbral sin
// ninguna compra, manda un aviso. De paso renueva el token de Meta cada semana.
const UMBRAL = Number(process.env.META_UMBRAL_ALERTA ?? 10000);

const UMBRAL_GASTO = Number(process.env.GASTOS_UMBRAL ?? 100000);

// Cargos grandes en los avisos del banco (Gmail): un aviso por movimiento.
async function revisarCargos(): Promise<string[]> {
  if (!gmailConfigurado()) return [];
  try {
    const nuevos = await cargosGrandesNuevos(UMBRAL_GASTO);
    for (const m of nuevos) {
      const monto = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 }).format(m.monto);
      await avisar(`Cargo de ${monto}`, `${m.tipo === "transferencia" ? "Transferencia a" : "Compra en"} ${m.comercio} (${m.banco}). Si no la reconoces, revisa tu banco.`, "/");
    }
    return nuevos.map((m) => m.comercio);
  } catch (e) {
    console.error("[cron] gastos", e);
    return [];
  }
}

export async function POST() {
  const cargos = await revisarCargos();
  if (!metaConfigurado()) return Response.json({ omitido: "Meta no configurado", cargos });
  await renovarTokenSiToca();
  // Recordatorio del video diario y reporte de cada publicación (si falla, siguen los anuncios).
  const redes = await revisarRedes().catch((e) => (console.error("[cron] redes", e), null));
  const hoy = hoyChile();
  const lista = await campanas("today").catch((e) => (console.error("[cron] anuncios", e), []));
  const alertas: string[] = [];
  for (const c of lista) {
    if (c.gasto < UMBRAL || c.compras > 0) continue;
    const clave = `alerta_ads_${hoy}_${c.campana}`.slice(0, 200);
    if (await leerAjuste(clave)) continue;
    await guardarAjuste(clave, String(c.gasto));
    const monto = new Intl.NumberFormat("es-CL", { style: "currency", currency: c.moneda, maximumFractionDigits: 0 }).format(c.gasto);
    await avisar(`Ojo, Tomás: «${c.campana}» gasta sin vender`, `Lleva ${monto} hoy y ninguna compra (${c.cuenta}).`, "/?anuncios=1");
    alertas.push(c.campana);
  }
  return Response.json({ ok: true, revisadas: lista.length, alertas, cargos, redes });
}
