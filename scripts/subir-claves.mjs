// Copia las claves de .env.local (y el contexto personal) a Vercel,
// para Production y Preview, sin mostrarlas en pantalla.
// Uso: node scripts/subir-claves.mjs   (requiere `vercel login` y `vercel link`)
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const NOMBRES = [
  "HARVEY_LOGIN_PASSWORD_HASH",
  "HARVEY_SESSION_SECRET",
  "ANTHROPIC_API_KEY",
  "ELEVENLABS_API_KEY",
  "ELEVENLABS_VOICE_ID",
  "SUPABASE_URL",
  "SUPABASE_SERVICE_KEY",
  "GMAIL_SCRIPT_URL",
  "GMAIL_SCRIPT_TOKEN",
  "VAPID_PUBLIC_KEY",
  "VAPID_PRIVATE_KEY",
  "VAPID_SUBJECT",
  "CRON_SECRET",
  "GITHUB_DISPATCH_TOKEN",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "SHOPIFY_CLIENT_ID",
  "SHOPIFY_CLIENT_SECRET",
  "SHOPIFY_TIENDAS",
  "META_APP_ID",
  "META_APP_SECRET",
  "META_ACCESS_TOKEN",
  "META_PAGINAS",
  "META_PAGINAS_IDS",
  "META_CUENTAS_ADS",
  "META_UMBRAL_ALERTA",
  "GROQ_API_KEY",
  "HARVEY_ATAJO_TOKEN",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_SECRET",
  "SPOTIFY_CLIENT_ID",
  "SPOTIFY_CLIENT_SECRET",
  "YOUTUBE_API_KEY",
];
const ENTORNOS = ["production", "preview"];
const vercel = ["--yes", "vercel@65.14.0"];

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^"|"$/g, "")]),
);

// El contexto personal viaja como base64 (nunca pasa por GitHub).
if (existsSync("contexto/perfil.md")) {
  const texto = readFileSync("contexto/perfil.md", "utf8").trim();
  if (texto) env.HARVEY_CONTEXTO = Buffer.from(texto, "utf8").toString("base64");
}
const lista = [...NOMBRES, "HARVEY_CONTEXTO"].filter((n) => env[n]);

function correr(args, entrada) {
  const r = spawnSync("npx.cmd", [...vercel, ...args], { input: entrada, encoding: "utf8", shell: true });
  return { ok: r.status === 0, salida: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

let todoBien = true;
for (const nombre of lista) {
  const valor = env[nombre];
  for (const entorno of ENTORNOS) {
    correr(["env", "rm", nombre, entorno, "--yes"]); // si no existe, da igual
    const r = correr(["env", "add", nombre, entorno, "--force"], valor);
    if (r.ok) console.log(`✔ ${nombre} → ${entorno}`);
    else {
      todoBien = false;
      console.log(`✘ ${nombre} → ${entorno}\n${r.salida.split(valor).join("[oculto]")}`);
    }
  }
}
const faltan = NOMBRES.slice(0, 7).filter((n) => !env[n]);
if (faltan.length) console.log(`\nAún vacías en .env.local: ${faltan.join(", ")}`);
process.exit(todoBien ? 0 : 1);
