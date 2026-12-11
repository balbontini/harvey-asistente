import { timingSafeEqual } from "node:crypto";
import { guardarAjuste, leerAjuste } from "@/lib/db";

export const runtime = "nodejs";

// Entrada para los Atajos del iPhone (automatizaciones de Apple): mandan datos como sueño, pasos,
// batería o «llegué al aeropuerto». No usa la sesión del navegador: se protege con HARVEY_ATAJO_TOKEN.
// Cuerpo: { "tipo": "salud" | "ubicacion" | "nota" | ..., "datos": { ... } } con encabezado Authorization: Bearer <token>.
// También acepta los campos sueltos ({ "tipo": "salud", "pasos": ..., "sueno": ... }), que es más fácil de armar en Atajos.
function autorizado(req: Request): boolean {
  const esperado = process.env.HARVEY_ATAJO_TOKEN ?? "";
  const dado = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!esperado || dado.length !== esperado.length) return false;
  return timingSafeEqual(Buffer.from(dado), Buffer.from(esperado));
}

export async function POST(req: Request) {
  if (!autorizado(req)) return Response.json({ error: "No autorizado" }, { status: 401 });
  const cuerpo = (await req.json().catch(() => null)) as ({ tipo?: string; datos?: unknown } & Record<string, unknown>) | null;
  const tipo = String(cuerpo?.tipo ?? "").toLowerCase().replace(/[^a-z_]/g, "").slice(0, 30);
  if (!tipo) return Response.json({ error: "Falta el tipo" }, { status: 400 });
  const { tipo: _t, datos, ...sueltos } = cuerpo ?? {};
  let valor: unknown = datos ?? sueltos;
  // Las listas de muestras de Salud pueden ser largas: si no caben, se guarda el texto recortado.
  if (JSON.stringify(valor).length > 6000) valor = JSON.stringify(valor).slice(0, 6000);
  const actual = JSON.parse((await leerAjuste("iphone_datos")) || "{}") as Record<string, { datos: unknown; fecha: string }>;
  actual[tipo] = { datos: valor, fecha: new Date().toISOString() };
  await guardarAjuste("iphone_datos", JSON.stringify(actual));
  return Response.json({ ok: true, guardado: tipo });
}
