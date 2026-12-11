import "server-only";
import { scryptSync, timingSafeEqual } from "node:crypto";

// Formato de HARVEY_LOGIN_PASSWORD_HASH (lo genera `node scripts/crear-clave.mjs`):
//   scrypt:<sal en base64url>:<hash en base64url>
// Se toleran espacios, saltos de línea o comillas pegados por error en Vercel.
function storedHash(): string {
  return (process.env.HARVEY_LOGIN_PASSWORD_HASH ?? "")
    .trim()
    .replace(/^["']|["']$/g, "")
    .replace(/^HARVEY_LOGIN_PASSWORD_HASH=/, "")
    .trim();
}

// Describe el formato (sin revelar nada secreto) para los registros de Vercel.
export function hashFormatProblem(): string | null {
  const parts = storedHash().split(":");
  if (parts.length !== 3) return `se esperaban 3 partes separadas por ":", hay ${parts.length}`;
  if (parts[0] !== "scrypt") return "no empieza con scrypt:";
  if (!/^[A-Za-z0-9_-]{22}$/.test(parts[1])) return `la sal tiene formato raro (largo ${parts[1].length})`;
  if (!/^[A-Za-z0-9_-]{43}$/.test(parts[2])) return `el hash tiene formato raro (largo ${parts[2].length})`;
  return null;
}

export function checkPassword(password: string): boolean {
  const [algo, salt, hash] = storedHash().split(":");
  if (algo !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64url");
  const actual = scryptSync(password, Buffer.from(salt, "base64url"), expected.length, {
    N: 16384,
    r: 8,
    p: 1,
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
