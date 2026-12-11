import { activarTaller, crearTrabajo, listarVideos, urlsDeSubida, videosConfigurado } from "@/lib/videos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET: trabajos de video con su estado (y enlace de descarga si están listos).
export async function GET() {
  try {
    return Response.json({ videos: await listarVideos(20), configurado: videosConfigurado() });
  } catch (e) {
    return Response.json({ error: (e as Error).message, videos: [] }, { status: 500 });
  }
}

// POST { accion: "preparar", archivos: [{nombre, tipo, tamano}] } → URLs para subir
// POST { accion: "crear", tipo, rutas, opciones } → crea el trabajo y activa el taller
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as {
    accion?: string;
    archivos?: { nombre: string; tipo: string; tamano: number }[];
    tipo?: "camara" | "fotos";
    rutas?: string[];
    opciones?: Record<string, unknown>;
  };
  try {
    if (b.accion === "preparar") {
      const archivos = (b.archivos ?? []).slice(0, 12);
      if (!archivos.length) return Response.json({ error: "Faltan archivos" }, { status: 400 });
      return Response.json({ subidas: await urlsDeSubida(archivos) });
    }
    if (b.accion === "crear") {
      if (b.tipo !== "camara" && b.tipo !== "fotos") return Response.json({ error: "Tipo inválido" }, { status: 400 });
      const rutas = (b.rutas ?? []).filter((r) => typeof r === "string" && r.startsWith("entrada/")).slice(0, 12);
      if (!rutas.length) return Response.json({ error: "Faltan archivos" }, { status: 400 });
      const o = b.opciones ?? {};
      const opciones = {
        marca: String(o.marca ?? "").slice(0, 60),
        tema: String(o.tema ?? "").slice(0, 120),
        detalle: String(o.detalle ?? "").slice(0, 400),
        narrar: Boolean(o.narrar),
      };
      const v = await crearTrabajo(b.tipo, rutas, opciones);
      await activarTaller(v.id);
      return Response.json({ ok: true, id: v.id });
    }
    return Response.json({ error: "Acción desconocida" }, { status: 400 });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
