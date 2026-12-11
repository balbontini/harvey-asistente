// Toma la clave que Tomás copió (portapapeles) y la guarda en .env.local
// sin mostrarla. Después limpia el portapapeles.
// Uso: node scripts/pegar-clave.mjs NOMBRE_DE_LA_VARIABLE
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const nombre = process.argv[2];
const FORMATOS = {
  ANTHROPIC_API_KEY: /^sk-ant-[A-Za-z0-9_-]{20,}$/,
  ELEVENLABS_API_KEY: /^(sk_)?[A-Za-z0-9]{20,}$/,
  SUPABASE_URL: /^https:\/\/[a-z0-9]+\.supabase\.co\/?$/,
  GITHUB_DISPATCH_TOKEN: /^github_pat_[A-Za-z0-9_]{40,}$/,
  META_APP_ID: /^\d{10,20}$/,
  META_APP_SECRET: /^[a-f0-9]{32}$/,
  SHOPIFY_CLIENT_ID: /^[a-f0-9]{32}$/,
  SHOPIFY_CLIENT_SECRET: /^(shpss_)?[A-Za-z0-9_-]{20,}$/,
  SUPABASE_SERVICE_KEY: /^(sb_secret_[A-Za-z0-9_-]{20,}|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/,
  GROQ_API_KEY: /^gsk_[A-Za-z0-9]{20,}$/,
  YOUTUBE_API_KEY: /^AIza[0-9A-Za-z_-]{35}$/,
  TELEGRAM_BOT_TOKEN: /^\d{6,12}:[A-Za-z0-9_-]{30,}$/,
  SPOTIFY_CLIENT_ID: /^[a-f0-9]{32}$/,
  SPOTIFY_CLIENT_SECRET: /^[a-f0-9]{32}$/,
};
if (!FORMATOS[nombre]) {
  console.log(`Uso: node scripts/pegar-clave.mjs <${Object.keys(FORMATOS).join("|")}>`);
  process.exit(1);
}

const ps = (cmd) =>
  execFileSync("powershell.exe", ["-NoProfile", "-Command", cmd], { encoding: "utf8" });
let valor = ps("Get-Clipboard -Raw").trim().replace(/^["']|["']$/g, "");
if (nombre === "SUPABASE_URL") valor = valor.replace(/\/$/, "");

if (!FORMATOS[nombre].test(valor)) {
  console.log(`✘ Lo copiado no parece una ${nombre} (largo ${valor.length}). No guardé nada.`);
  process.exit(1);
}

const archivo = ".env.local";
const lineas = existsSync(archivo) ? readFileSync(archivo, "utf8").split(/\r?\n/) : [];
const i = lineas.findIndex((l) => l.startsWith(`${nombre}=`));
if (i >= 0) lineas[i] = `${nombre}=${valor}`;
else lineas.push(`${nombre}=${valor}`);
while (lineas.length && !lineas[lineas.length - 1].trim()) lineas.pop();
writeFileSync(archivo, lineas.join("\n") + "\n");
ps("Set-Clipboard -Value ' '");

const pista = nombre === "SUPABASE_URL" ? valor.replace(/^https:\/\/([a-z0-9]{4}).*/, "https://$1…") : `${valor.slice(0, 7)}…`;
console.log(`✔ ${nombre} guardada (${pista}, ${valor.length} caracteres). Portapapeles limpiado.`);
