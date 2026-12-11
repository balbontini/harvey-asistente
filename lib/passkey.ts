import "server-only";
// Entrar con Face ID / Touch ID (llaves de acceso, WebAuthn). Las llaves públicas se guardan en ajustes.passkeys;
// la llave privada nunca sale del iPhone o del PC.
import type { AuthenticatorTransportFuture, WebAuthnCredential } from "@simplewebauthn/server";
import { guardarAjuste, leerAjuste } from "./db";

export type LlaveGuardada = { id: string; publicKey: string; counter: number; transports?: AuthenticatorTransportFuture[]; creada: string; nombre: string };

export async function llaves(): Promise<LlaveGuardada[]> {
  const v = await leerAjuste("passkeys").catch(() => null);
  try {
    return v ? (JSON.parse(v) as LlaveGuardada[]) : [];
  } catch {
    return [];
  }
}

export async function guardarLlaves(l: LlaveGuardada[]): Promise<void> {
  await guardarAjuste("passkeys", JSON.stringify(l.slice(-10)));
}

export const aCredencial = (l: LlaveGuardada): WebAuthnCredential => ({
  id: l.id,
  publicKey: new Uint8Array(Buffer.from(l.publicKey, "base64url")),
  counter: l.counter,
  transports: l.transports,
});

/** Dominio y origen esperados según la dirección por la que se entró (Vercel o local). */
export function origen(req: Request): { rpID: string; origin: string } {
  const u = new URL(req.url);
  const host = req.headers.get("x-forwarded-host") ?? u.host;
  const proto = req.headers.get("x-forwarded-proto") ?? u.protocol.replace(":", "");
  return { rpID: host.split(":")[0], origin: `${proto}://${host}` };
}
