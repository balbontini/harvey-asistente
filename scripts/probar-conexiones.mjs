// Prueba que cada clave de .env.local funcione, sin mostrarlas.
// Uso: node scripts/probar-conexiones.mjs
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^"|"$/g, "")]),
);

async function probar(nombre, fn) {
  try {
    const r = await fn();
    console.log(`✔ ${nombre}${r ? `: ${r}` : ""}`);
  } catch (e) {
    console.log(`✘ ${nombre}: ${e.message}`);
  }
}

await probar("Anthropic (cerebro)", async () => {
  if (!env.ANTHROPIC_API_KEY) throw new Error("falta ANTHROPIC_API_KEY");
  const r = await fetch("https://api.anthropic.com/v1/models/claude-sonnet-5-5", {
    headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
  });
  if (!r.ok) throw new Error(`respuesta ${r.status}`);
  return "clave válida";
});

await probar("ElevenLabs (voz)", async () => {
  if (!env.ELEVENLABS_API_KEY) throw new Error("falta ELEVENLABS_API_KEY");
  const r = await fetch("https://api.elevenlabs.io/v1/voices", { headers: { "xi-api-key": env.ELEVENLABS_API_KEY } });
  if (!r.ok) throw new Error(`respuesta ${r.status}`);
  const { voices = [] } = await r.json();
  const elegida = voices.find((v) => v.voice_id === env.ELEVENLABS_VOICE_ID);
  if (env.ELEVENLABS_VOICE_ID && !elegida) return `clave válida, pero la voz ${env.ELEVENLABS_VOICE_ID} no está en su cuenta`;
  return elegida ? `voz "${elegida.name}"` : `clave válida (${voices.length} voces disponibles, falta elegir)`;
});

await probar("Supabase (memoria)", async () => {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) throw new Error("falta SUPABASE_URL o SUPABASE_SERVICE_KEY");
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/mensajes?select=id&limit=1`, {
    headers: { apikey: env.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}` },
  });
  if (r.status === 404) throw new Error("conecta, pero faltan las tablas (node scripts/crear-tablas.mjs)");
  if (!r.ok) throw new Error(`respuesta ${r.status}`);
  return "conectada y con tablas";
});
