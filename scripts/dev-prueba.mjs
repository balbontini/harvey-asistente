// Servidor local de pruebas en el puerto 3001 con contraseña y secreto de prueba
// (no usa ni expone los reales). Contraseña de prueba: prueba-harvey-123
import { spawn } from "node:child_process";
import { randomBytes, scryptSync } from "node:crypto";

const sal = randomBytes(16);
const hash = scryptSync("prueba-harvey-123", sal, 32, { N: 16384, r: 8, p: 1 });
const env = {
  ...process.env,
  HARVEY_SESSION_SECRET: randomBytes(32).toString("base64url"),
  HARVEY_LOGIN_PASSWORD_HASH: `scrypt:${sal.toString("base64url")}:${hash.toString("base64url")}`,
};
spawn("npx.cmd", ["next", "dev", "-p", process.argv[2] || "3001"], { stdio: "inherit", env, shell: true });
