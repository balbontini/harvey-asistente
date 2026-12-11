import { cookies } from "next/headers";
import { generateRegistrationOptions, verifyRegistrationResponse, type RegistrationResponseJSON } from "@simplewebauthn/server";
import { guardarLlaves, llaves, origen } from "@/lib/passkey";

export const runtime = "nodejs";

// Registrar Face ID (solo con la sesión iniciada: protegido por proxy.ts).
export async function GET(req: Request) {
  const { rpID } = origen(req);
  const existentes = await llaves();
  const opciones = await generateRegistrationOptions({
    rpName: "Harvey",
    rpID,
    userName: "tomas",
    userDisplayName: "Tomás Arriagada",
    attestationType: "none",
    excludeCredentials: existentes.map((l) => ({ id: l.id, transports: l.transports })),
    authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
  });
  (await cookies()).set("pk_reto", opciones.challenge, { httpOnly: true, secure: true, sameSite: "strict", maxAge: 300, path: "/" });
  return Response.json(opciones);
}

export async function POST(req: Request) {
  const jar = await cookies();
  const reto = jar.get("pk_reto")?.value;
  jar.delete("pk_reto");
  if (!reto) return Response.json({ error: "El intento expiró. Prueba de nuevo." }, { status: 400 });
  const { respuesta, nombre }: { respuesta: RegistrationResponseJSON; nombre?: string } = await req.json();
  const { rpID, origin } = origen(req);
  try {
    const v = await verifyRegistrationResponse({ response: respuesta, expectedChallenge: reto, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true });
    if (!v.verified || !v.registrationInfo) return Response.json({ error: "No se pudo verificar." }, { status: 400 });
    const c = v.registrationInfo.credential;
    const lista = await llaves();
    lista.push({
      id: c.id,
      publicKey: Buffer.from(c.publicKey).toString("base64url"),
      counter: c.counter,
      transports: c.transports,
      creada: new Date().toISOString(),
      nombre: (nombre ?? "Dispositivo").slice(0, 40),
    });
    await guardarLlaves(lista);
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
