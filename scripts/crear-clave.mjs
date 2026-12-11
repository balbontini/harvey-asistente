// Crea la contraseña de Harvey y la guarda en .env.local.
// Uso: npm run clave
import { randomBytes, scryptSync } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { preguntarOculto } from "./entrada-oculta.mjs";

const p1 = await preguntarOculto("Escribe la contraseña para Harvey (mínimo 10 caracteres): ");
if (p1.length < 10) {
  console.log("\nMuy corta, jefe. Use al menos 10 caracteres. Intente de nuevo.");
  process.exit(1);
}
const p2 = await preguntarOculto("Repítela: ");
if (p1 !== p2) {
  console.log("\nNo coinciden. Intente de nuevo.");
  process.exit(1);
}

const salt = randomBytes(16);
const hash = scryptSync(p1, salt, 32, { N: 16384, r: 8, p: 1 });
const valores = {
  HARVEY_LOGIN_PASSWORD_HASH: `scrypt:${salt.toString("base64url")}:${hash.toString("base64url")}`,
  HARVEY_SESSION_SECRET: randomBytes(32).toString("base64url"),
};

const archivo = ".env.local";
let lineas = existsSync(archivo) ? readFileSync(archivo, "utf8").split(/\r?\n/) : [];
for (const [k, v] of Object.entries(valores)) {
  const i = lineas.findIndex((l) => l.startsWith(`${k}=`));
  if (i >= 0) lineas[i] = `${k}=${v}`;
  else lineas.push(`${k}=${v}`);
}
while (lineas.length && lineas[lineas.length - 1].trim() === "") lineas.pop();
writeFileSync(archivo, lineas.join("\n") + "\n");

console.log("\nListo. Guardé la contraseña (cifrada) en .env.local.");
console.log("Para Vercel, copie desde .env.local estas dos líneas:");
console.log("  HARVEY_LOGIN_PASSWORD_HASH y HARVEY_SESSION_SECRET");
