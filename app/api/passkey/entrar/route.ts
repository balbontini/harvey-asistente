import { cookies } from "next/headers";
import { generateAuthenticationOptions, verifyAuthenticationResponse, type AuthenticationResponseJSON } from "@simplewebauthn/server";
import { aCredencial, guardarLlaves, llaves, origen } from "@/lib/passkey";
import { createSession, SESSION_COOKIE, SESSION_DAYS } from "@/lib/session";

export const runtime = "nodejs";

// Entrar con Face ID (sin sesión: queda fuera del login en proxy.ts). Solo sirven las llaves ya registradas.
export async function GET(req: Request) {
  const lista = await llaves();
  if (!lista.length) return Response.json({ error: "Aún no hay Face ID registrado." }, { status: 404 });
  const { rpID } = origen(req);
  const opciones = await generateAuthenticationOptions({
    rpID,
    userVerification: "required",
    allowCredentials: lista.map((l) => ({ id: l.id, transports: l.transports })),
  });
  (await cookies()).set("pk_reto", opciones.challenge, { httpOnly: true, secure: true, sameSite: "strict", maxAge: 300, path: "/" });
  return Response.json(opciones);
}

export async function POST(req: Request) {
  const jar = await cookies();
  const reto = jar.get("pk_reto")?.value;
  jar.delete("pk_reto");
  if (!reto) return Response.json({ error: "El intento expiró. Prueba de nuevo." }, { status: 400 });
  const respuesta: AuthenticationResponseJSON = await req.json();
  const lista = await llaves();
  const llave = lista.find((l) => l.id === respuesta.id);
  if (!llave) return Response.json({ error: "Este dispositivo no está registrado." }, { status: 401 });
  const { rpID, origin } = origen(req);
  try {
    const v = await verifyAuthenticationResponse({
      response: respuesta,
      expectedChallenge: reto,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: aCredencial(llave),
      requireUserVerification: true,
    });
    if (!v.verified) return Response.json({ error: "No se pudo verificar." }, { status: 401 });
    llave.counter = v.authenticationInfo.newCounter;
    await guardarLlaves(lista);
    jar.set(SESSION_COOKIE, await createSession(), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_DAYS * 86400,
    });
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 401 });
  }
}
