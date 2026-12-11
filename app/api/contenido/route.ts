import { actualizarBorrador, listarBorradores } from "@/lib/db";
import { publicarBorrador } from "@/lib/contenido";
import { metaConfigurado, paginasPublicables, puedePublicar } from "@/lib/meta";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Panel Contenido: lista de borradores y acciones (descartar / publicar).
export async function GET() {
  const [borradores, publicados, permiso, paginas] = await Promise.all([
    listarBorradores("borrador", 50),
    listarBorradores("publicado", 10),
    metaConfigurado() ? puedePublicar() : Promise.resolve(false),
    metaConfigurado() ? paginasPublicables().catch(() => []) : Promise.resolve([]),
  ]);
  return Response.json({ borradores, publicados, puedePublicar: permiso, paginas: paginas.map((p) => p.nombre) });
}

export async function POST(req: Request) {
  const { accion, id, confirmado } = (await req.json().catch(() => ({}))) as {
    accion?: string;
    id?: number;
    confirmado?: boolean;
  };
  if (!Number.isInteger(id)) return Response.json({ error: "id inválido" }, { status: 400 });
  try {
    if (accion === "descartar") {
      await actualizarBorrador(id!, { estado: "descartado" });
      return Response.json({ ok: true });
    }
    if (accion === "publicar") {
      // El botón de la app pide "¿Lo publico?" y manda confirmado: true.
      if (confirmado !== true) return Response.json({ error: "Falta confirmación" }, { status: 400 });
      return Response.json({ ok: true, mensaje: await publicarBorrador(id!) });
    }
    return Response.json({ error: "Acción desconocida" }, { status: 400 });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
