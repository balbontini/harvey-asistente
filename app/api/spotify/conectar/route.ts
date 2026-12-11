import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { PERMISOS_SPOTIFY, REDIRECCION_SPOTIFY, spotifyConfigurado } from "@/lib/spotify";

export const runtime = "nodejs";

// Lleva a Tomás a la página de Spotify para que autorice a Harvey (protegido por el login).
export async function GET() {
  if (!spotifyConfigurado()) return new Response("Spotify no está configurado todavía.", { status: 503 });
  const estado = randomBytes(16).toString("hex");
  (await cookies()).set("spotify_estado", estado, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/" });
  const url = new URL("https://accounts.spotify.com/authorize");
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: process.env.SPOTIFY_CLIENT_ID!,
    scope: PERMISOS_SPOTIFY,
    redirect_uri: REDIRECCION_SPOTIFY,
    state: estado,
  }).toString();
  return Response.redirect(url.toString(), 302);
}
