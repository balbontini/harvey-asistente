import { movimientos, resumir } from "@/lib/gastos";
import { gmailConfigurado } from "@/lib/gmail";

export const runtime = "nodejs";
export const maxDuration = 60;

// Gastos del periodo para la pestaña «Gastos» (protegido por el login en proxy.ts).
export async function GET(req: Request) {
  if (!gmailConfigurado()) return Response.json({ configurado: false });
  const dias = Math.min(Math.max(Number(new URL(req.url).searchParams.get("dias") ?? 31) || 31, 1), 400);
  try {
    const lista = await movimientos(dias);
    return Response.json({ configurado: true, dias, ...resumir(lista) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[gastos]", e);
    return Response.json({ configurado: true, error: "No pude leer los avisos del banco." }, { status: 502 });
  }
}
