// Copia a los "secretos" del repositorio de GitHub las claves que necesita el
// taller de video (GitHub Actions). No las muestra. Uso: node scripts/secretos-github.mjs
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const NOMBRES = [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_KEY",
  "ANTHROPIC_API_KEY",
  "ELEVENLABS_API_KEY",
  "ELEVENLABS_VOICE_ID",
  "GROQ_API_KEY",
  "VAPID_PUBLIC_KEY",
  "VAPID_PRIVATE_KEY",
  "VAPID_SUBJECT",
];
const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
);
for (const n of NOMBRES) {
  if (!env[n]) {
    console.log(`✘ falta ${n} en .env.local`);
    continue;
  }
  const r = spawnSync("gh", ["secret", "set", n, "--repo", "tu-usuario/harvey"], { input: env[n], encoding: "utf8", shell: true });
  console.log(r.status === 0 ? `✔ ${n}` : `✘ ${n}: ${(r.stderr || "").split(env[n]).join("[oculto]").trim()}`);
}
