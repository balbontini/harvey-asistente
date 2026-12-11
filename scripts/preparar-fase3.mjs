// Genera (si faltan) las claves de avisos (VAPID) y del reloj (CRON_SECRET) en .env.local,
// y deja copiado al portapapeles el SQL de supabase/fase3.sql listo para pegar.
// No muestra ningún secreto en pantalla.
// Uso: node scripts/preparar-fase3.mjs
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import * as webpush from "web-push";

const URL_HARVEY = "https://tu-harvey.vercel.app";
let texto = readFileSync(".env.local", "utf8");
const valor = (k) => (texto.match(new RegExp(`^${k}=(.*)$`, "m")) ?? [])[1]?.trim();
const poner = (k, v) => {
  texto = new RegExp(`^${k}=`, "m").test(texto)
    ? texto.replace(new RegExp(`^${k}=.*$`, "m"), `${k}=${v}`)
    : texto.replace(/\s*$/, "\n") + `${k}=${v}\n`;
};

if (!valor("VAPID_PUBLIC_KEY") || !valor("VAPID_PRIVATE_KEY")) {
  const { publicKey, privateKey } = webpush.generateVAPIDKeys();
  poner("VAPID_PUBLIC_KEY", publicKey);
  poner("VAPID_PRIVATE_KEY", privateKey);
}
if (!valor("VAPID_SUBJECT")) poner("VAPID_SUBJECT", URL_HARVEY);
if (!valor("CRON_SECRET")) poner("CRON_SECRET", randomBytes(32).toString("base64url"));
writeFileSync(".env.local", texto);

const sql = readFileSync("supabase/fase3.sql", "utf8") // ya no lleva secretos
  .replaceAll("{{URL}}", URL_HARVEY)
  .replaceAll("{{SECRETO}}", valor("CRON_SECRET"));
execFileSync("powershell.exe", ["-NoProfile", "-Command", "$input | Set-Clipboard"], { input: sql });
console.log("✔ Claves de avisos y del reloj listas en .env.local");
console.log("✔ SQL de la Fase 3 copiado al portapapeles (péguelo en el SQL Editor de Supabase)");
