import { registrarUso } from "@/lib/db";

export const runtime = "nodejs";
export const maxDuration = 30;

// Transcribe el audio grabado en el celular (el iPhone instalado como app no trae reconocimiento propio).
// Orden: 1) Groq Whisper (gratis, sin tope mensual; límites por minuto/día muy holgados)  2) ElevenLabs Scribe.
export async function POST(req: Request) {
  const entrada = await req.formData();
  const audio = entrada.get("audio");
  const segundos = Number(entrada.get("segundos") ?? 0);
  if (!(audio instanceof Blob) || audio.size === 0) {
    return Response.json({ error: "Falta el audio" }, { status: 400 });
  }
  if (audio.size > 10 * 1024 * 1024) {
    return Response.json({ error: "Audio muy largo" }, { status: 413 });
  }
  const nombre = "voz" + (audio.type.includes("mp4") ? ".mp4" : audio.type.includes("ogg") ? ".ogg" : ".webm");

  if (process.env.GROQ_API_KEY) {
    try {
      const form = new FormData();
      form.append("file", audio, nombre);
      form.append("model", process.env.GROQ_STT_MODEL || "whisper-large-v3-turbo");
      form.append("language", "es");
      form.append("response_format", "json");
      form.append("temperature", "0");
      const r = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
        body: form,
      });
      if (r.ok) {
        const d = (await r.json()) as { text?: string };
        registrarUso("groq_oido", Math.round(segundos), 0).catch(() => {});
        return Response.json({ texto: (d.text ?? "").trim() });
      }
      console.error("[oido] Groq", r.status, (await r.text().catch(() => "")).slice(0, 200));
    } catch (e) {
      console.error("[oido] Groq falló:", (e as Error).message);
    }
  }

  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return Response.json({ error: "Oído no configurado" }, { status: 503 });
  const form = new FormData();
  form.append("file", audio, nombre);
  form.append("model_id", process.env.ELEVENLABS_STT_MODEL_ID || "scribe_v1");
  form.append("language_code", "spa");
  form.append("tag_audio_events", "false");
  const r = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
    method: "POST",
    headers: { "xi-api-key": key },
    body: form,
  });
  if (!r.ok) {
    console.error("[oido] ElevenLabs", r.status, (await r.text().catch(() => "")).slice(0, 300));
    return Response.json({ error: "No pude transcribir" }, { status: 502 });
  }
  const datos = (await r.json()) as { text?: string };
  registrarUso("elevenlabs_oido", Math.round(segundos), 0).catch(() => {});
  return Response.json({ texto: (datos.text ?? "").trim() });
}
