import { borrarSuscripcion, guardarSuscripcion, type SuscripcionPush } from "@/lib/db";
import { avisar } from "@/lib/push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Clave pública para que el navegador se suscriba a los avisos.
export async function GET() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  if (!publicKey) return Response.json({ error: "Avisos no configurados" }, { status: 503 });
  return Response.json({ publicKey });
}

// Guarda la suscripción de este dispositivo y manda un aviso de prueba.
export async function POST(req: Request) {
  const s = (await req.json()) as SuscripcionPush;
  if (!s?.endpoint || !s.keys?.p256dh || !s.keys?.auth || !/^https:\/\//.test(s.endpoint)) {
    return Response.json({ error: "Suscripción inválida" }, { status: 400 });
  }
  const ok = await guardarSuscripcion({ endpoint: s.endpoint, keys: s.keys });
  if (!ok) return Response.json({ error: "No pude guardarla" }, { status: 500 });
  await avisar("Avisos activados", "Así te avisaré cuando tu resumen esté listo.");
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  const { endpoint } = (await req.json().catch(() => ({}))) as { endpoint?: string };
  if (endpoint) await borrarSuscripcion(endpoint);
  return Response.json({ ok: true });
}
