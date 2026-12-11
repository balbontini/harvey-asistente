// Comprueba si una contraseña coincide con la guardada en .env.local.
// Uso: node scripts/probar-clave.mjs
import { scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { preguntarOculto } from "./entrada-oculta.mjs";

if (!existsSync(".env.local")) {
  console.log("No encuentro .env.local en esta carpeta.");
  process.exit(1);
}
const linea = readFileSync(".env.local", "utf8")
  .split(/\r?\n/)
  .find((l) => l.startsWith("HARVEY_LOGIN_PASSWORD_HASH="));
const [algo, salt, hash] = (linea ?? "").slice("HARVEY_LOGIN_PASSWORD_HASH=".length).trim().split(":");
if (algo !== "scrypt" || !salt || !hash) {
  console.log("La línea HARVEY_LOGIN_PASSWORD_HASH de .env.local no tiene el formato correcto.");
  process.exit(1);
}

const clave = await preguntarOculto("Escriba la contraseña que usa para entrar: ");
const esperado = Buffer.from(hash, "base64url");
const real = scryptSync(clave, Buffer.from(salt, "base64url"), esperado.length, { N: 16384, r: 8, p: 1 });

if (real.length === esperado.length && timingSafeEqual(real, esperado)) {
  console.log("✔ Coincide con .env.local. Si Vercel la rechaza, el valor pegado en Vercel no es el mismo.");
} else {
  console.log("✘ NO coincide con .env.local. Probablemente se escribió distinta al crearla.");
  console.log("  Solución: cree una nueva con  node scripts/crear-clave.mjs");
}
