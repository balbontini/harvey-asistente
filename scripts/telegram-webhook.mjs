// Conecta el bot de Telegram con Harvey (registra el webhook con la clave secreta).
// Uso: node scripts/telegram-webhook.mjs
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^"|"$/g, "")]),
);
const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_SECRET: secreto } = env;
if (!token || !secreto) {
  console.log("Faltan TELEGRAM_BOT_TOKEN o TELEGRAM_SECRET en .env.local");
  process.exit(1);
}
const api = (m, cuerpo) =>
  fetch(`https://api.telegram.org/bot${token}/${m}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo ?? {}),
  }).then((r) => r.json());

const yo = await api("getMe");
if (!yo.ok) {
  console.log("La clave del bot no funciona:", yo.description);
  process.exit(1);
}
const r = await api("setWebhook", {
  url: "https://tu-harvey.vercel.app/api/telegram",
  secret_token: secreto,
  allowed_updates: ["message"],
  drop_pending_updates: true,
});
await api("setMyCommands", { commands: [{ command: "start", description: "Conectar con Harvey" }] });
console.log(r.ok ? `✔ Bot @${yo.result.username} conectado con Harvey.` : `✗ ${r.description}`);
