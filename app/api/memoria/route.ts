import { listarMemoria, olvidar } from "@/lib/memoria";

export const runtime = "nodejs";

// Lo que Harvey recuerda (para verlo y borrar desde Ajustes). Protegido por el login (proxy.ts).
export async function GET() {
  const lista = await listarMemoria();
  return Response.json({ recuerdos: lista }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(req: Request) {
  const { id }: { id?: number } = await req.json().catch(() => ({}));
  if (typeof id !== "number") return Response.json({ error: "Falta el número del recuerdo" }, { status: 400 });
  const ok = await olvidar(id);
  return Response.json({ ok }, { status: ok ? 200 : 404 });
}
