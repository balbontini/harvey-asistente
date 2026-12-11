// Toma el token de Meta que Tomás copió (portapapeles), lo cambia por uno de
// larga duración (~60 días) y lo guarda en Supabase (ajustes.meta_token) y en .env.local.
// No muestra el token. Uso: node scripts/meta-token.mjs
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

let texto = readFileSync(".env.local", "utf8");
const env = Object.fromEntries(
  texto.split(/\r?\n/).filter((l) => l.includes("=") && !l.trim().startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
);
if (!env.META_APP_ID || !env.META_APP_SECRET) {
  console.log("Faltan META_APP_ID o META_APP_SECRET en .env.local");
  process.exit(1);
}
const ps = (cmd) => execFileSync("powershell.exe", ["-NoProfile", "-Command", cmd], { encoding: "utf8" });
const corto = ps("Get-Clipboard -Raw").trim();
if (!/^EAA[A-Za-z0-9]{50,}$/.test(corto)) {
  console.log(`✘ Lo copiado no parece un token de Meta (largo ${corto.length}). No guardé nada.`);
  process.exit(1);
}

const u = new URL("https://graph.facebook.com/v27.0/oauth/access_token");
u.search = new URLSearchParams({ grant_type: "fb_exchange_token", client_id: env.META_APP_ID, client_secret: env.META_APP_SECRET, fb_exchange_token: corto });
const r = await fetch(u);
const d = await r.json();
if (!d.access_token) {
  console.log("✘ Meta no entregó el token largo:", d.error?.message ?? r.status);
  process.exit(1);
}
const largo = d.access_token;

texto = /^META_ACCESS_TOKEN=/m.test(texto) ? texto.replace(/^META_ACCESS_TOKEN=.*$/m, `META_ACCESS_TOKEN=${largo}`) : texto.replace(/\s*$/, "\n") + `META_ACCESS_TOKEN=${largo}\n`;
writeFileSync(".env.local", texto);

const h = { apikey: env.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" };
const ahora = new Date().toISOString();
const s = await fetch(`${env.SUPABASE_URL}/rest/v1/ajustes`, {
  method: "POST",
  headers: h,
  body: JSON.stringify([
    { clave: "meta_token", valor: largo, actualizado: ahora },
    { clave: "meta_token_renovado", valor: ahora, actualizado: ahora },
  ]),
});
ps("Set-Clipboard -Value ' '");

// Qué puede ver (sin mostrar el token)
const g = (ruta) => fetch(`https://graph.facebook.com/v27.0/${ruta}${ruta.includes("?") ? "&" : "?"}access_token=${largo}`).then((x) => x.json());
const pags = await g("me/accounts?fields=name,instagram_business_account{username}&limit=100");
const ads = await g("me/adaccounts?fields=name,account_status&limit=50");
const perms = await g("me/permissions");
console.log(`✔ Token largo guardado (dura ~${Math.round((d.expires_in ?? 5184000) / 86400)} días; Harvey lo renueva solo). Supabase: ${s.status}`);
console.log("Permisos:", (perms.data ?? []).filter((p) => p.status === "granted").map((p) => p.permission).join(", "));
console.log("Páginas:", (pags.data ?? []).map((p) => `${p.name}${p.instagram_business_account ? ` (IG @${p.instagram_business_account.username})` : " (sin IG)"}`).join(" | ") || pags.error?.message);
console.log("Cuentas publicitarias:", (ads.data ?? []).map((a) => `${a.name} [${a.id}]${a.account_status === 1 ? "" : " (inactiva)"}`).join(" | ") || ads.error?.message);
