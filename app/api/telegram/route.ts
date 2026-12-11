import { guardarAjuste } from "@/lib/db";
import { createSession, SESSION_COOKIE } from "@/lib/session";
import { chatDeTomás, descargar, enviarTexto, enviarVoz, escribiendo, telegramConfigurado } from "@/lib/telegram";
import { sintetizarEdge } from "@/lib/voz-edge";

export const runtime = "nodejs";
export const maxDuration = 60;

type Mensaje = {
  chat: { id: number };
  text?: string;
  caption?: string;
  voice?: { file_id: string };
  audio?: { file_id: string };
  photo?: { file_id: string; width: number }[];
  document?: { file_id: string; mime_type?: string; file_name?: string };
};

async function transcribir(datos: Buffer): Promise<string> {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error("Sin oído configurado");
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(datos)], { type: "audio/ogg" }), "voz.ogg");
  form.append("model", process.env.GROQ_STT_MODEL || "whisper-large-v3-turbo");
  form.append("language", "es");
  const r = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form });
  if (!r.ok) throw new Error(`Groq ${r.status}`);
  return ((await r.json()) as { text?: string }).text?.trim() ?? "";
}

// Telegram llama aquí con cada mensaje que recibe el bot (webhook protegido con TELEGRAM_SECRET).
export async function POST(req: Request) {
  if (!telegramConfigurado() || req.headers.get("x-telegram-bot-api-secret-token") !== process.env.TELEGRAM_SECRET) {
    return new Response("No autorizado", { status: 401 });
  }
  const update = (await req.json().catch(() => ({}))) as { message?: Mensaje };
  const m = update.message;
  if (!m?.chat?.id) return Response.json({ ok: true });
  const chat = m.chat.id;

  // Solo su chat: el primero que envía /start queda registrado como el de Tomás.
  const suyo = await chatDeTomás();
  if (!suyo) {
    if (m.text?.startsWith("/start")) {
      await guardarAjuste("telegram_chat", String(chat));
      await enviarTexto(chat, "Listo, Tomás. Desde ahora te atiendo también por aquí: escríbeme o mándame un audio, una foto o un PDF.");
    }
    return Response.json({ ok: true });
  }
  if (chat !== suyo) {
    await enviarTexto(chat, "Este es un asistente privado.");
    return Response.json({ ok: true });
  }

  try {
    let texto = (m.text ?? m.caption ?? "").trim();
    const conVoz = Boolean(m.voice || m.audio);
    const adjuntos: { tipo: "imagen" | "pdf"; media_type: string; datos: string }[] = [];
    await escribiendo(chat, conVoz ? "record_voice" : "typing");

    if (m.voice || m.audio) {
      const { datos } = await descargar((m.voice ?? m.audio)!.file_id);
      texto = await transcribir(datos);
      if (!texto) {
        await enviarTexto(chat, "No alcancé a entender el audio. ¿Me lo repites?");
        return Response.json({ ok: true });
      }
    }
    if (m.photo?.length) {
      const grande = [...m.photo].sort((a, b) => b.width - a.width)[0];
      const { datos } = await descargar(grande.file_id);
      adjuntos.push({ tipo: "imagen", media_type: "image/jpeg", datos: datos.toString("base64") });
    }
    if (m.document?.mime_type === "application/pdf") {
      const { datos } = await descargar(m.document.file_id);
      if (datos.length < 3_000_000) adjuntos.push({ tipo: "pdf", media_type: "application/pdf", datos: datos.toString("base64") });
    }
    if (texto === "/start") texto = "Hola, Harvey.";
    if (!texto && !adjuntos.length) return Response.json({ ok: true });

    // Mismo cerebro que la app: se llama a /api/chat con una sesión interna.
    const r = await fetch(new URL("/api/chat", req.url), {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: `${SESSION_COOKIE}=${await createSession()}` },
      body: JSON.stringify({ texto: texto ? `[Por Telegram] ${texto}` : "", historial: [], adjuntos }),
    });
    const respuesta = (await r.text()).replace(/\u001E[^\u001D]*\u001D/g, "").replace(/[\u001E\u001F\u001D]/g, "").trim();
    await enviarTexto(chat, respuesta || "Tuve un problema para pensar la respuesta.");
    if (conVoz && respuesta) {
      const audio = await sintetizarEdge(respuesta.slice(0, 900)).catch(() => null);
      if (audio) await enviarVoz(chat, audio.audio);
    }
  } catch (e) {
    console.error("[telegram]", e);
    await enviarTexto(chat, "Tuve un problema. Intenta de nuevo en un momento.");
  }
  return Response.json({ ok: true });
}
