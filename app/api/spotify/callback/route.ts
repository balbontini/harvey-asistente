import { cookies } from "next/headers";
import { canjearCodigo } from "@/lib/spotify";

export const runtime = "nodejs";

// Spotify vuelve aquí después de que él autoriza (protegido por el login + un código de estado).
export async function GET(req: Request) {
  const u = new URL(req.url);
  const jar = await cookies();
  const esperado = jar.get("spotify_estado")?.value;
  jar.delete("spotify_estado");
  if (!esperado || u.searchParams.get("state") !== esperado) return new Response("Solicitud inválida.", { status: 400 });
  const codigo = u.searchParams.get("code");
  if (!codigo) return Response.redirect(new URL("/?spotify=cancelado", req.url), 302);
  try {
    await canjearCodigo(codigo);
    return Response.redirect(new URL("/?spotify=ok", req.url), 302);
  } catch (e) {
    console.error("[spotify]", e);
    return Response.redirect(new URL("/?spotify=error", req.url), 302);
  }
}
