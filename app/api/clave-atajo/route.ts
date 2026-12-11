import { leerAjuste } from "@/lib/db";

export const runtime = "nodejs";

// Ajustes → «Atajos del iPhone»: entrega la clave del atajo (solo con la sesión iniciada, la protege proxy.ts)
// y cuándo llegó lo último de cada atajo. La clave se copia en el iPhone, nunca pasa por el chat.
export async function GET() {
  const clave = process.env.HARVEY_ATAJO_TOKEN ?? "";
  const datos = JSON.parse((await leerAjuste("iphone_datos")) || "{}") as Record<string, { fecha: string }>;
  const ultimos = Object.entries(datos)
    .filter(([tipo]) => tipo !== "prueba")
    .map(([tipo, v]) => ({ tipo, fecha: v.fecha }));
  return Response.json(
    { clave, url: "https://tu-harvey.vercel.app/api/atajo", ultimos },
    { headers: { "Cache-Control": "no-store" } },
  );
}
