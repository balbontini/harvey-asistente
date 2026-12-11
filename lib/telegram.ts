import "server-only";
// Harvey por Telegram: bot oficial y gratis. Solo responde al chat de Tomás (guardado en ajustes.telegram_chat).
import { leerAjuste } from "./db";

const API = () => `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}`;
export const telegramConfigurado = () => Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_SECRET);

export async function chatDeTomás(): Promise<number | null> {
  const v = await leerAjuste("telegram_chat").catch(() => null);
  return v ? Number(v) : null;
}

export async function enviarTexto(chat: number, texto: string): Promise<void> {
  // Telegram corta en 4096 caracteres.
  for (let i = 0; i < texto.length; i += 4000) {
    await fetch(`${API()}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: texto.slice(i, i + 4000) }),
    }).catch(() => {});
  }
}

export async function enviarVoz(chat: number, mp3: Buffer): Promise<void> {
  const form = new FormData();
  form.append("chat_id", String(chat));
  form.append("voice", new Blob([new Uint8Array(mp3)], { type: "audio/mpeg" }), "harvey.mp3");
  await fetch(`${API()}/sendVoice`, { method: "POST", body: form }).catch(() => {});
}

export async function escribiendo(chat: number, accion: "typing" | "record_voice" = "typing"): Promise<void> {
  await fetch(`${API()}/sendChatAction`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chat, action: accion }),
  }).catch(() => {});
}

/** Descarga un archivo que él mandó (nota de voz, foto o documento). */
export async function descargar(fileId: string): Promise<{ datos: Buffer; ruta: string }> {
  const r = await fetch(`${API()}/getFile?file_id=${encodeURIComponent(fileId)}`);
  const d = (await r.json()) as { result?: { file_path?: string } };
  const ruta = d.result?.file_path;
  if (!ruta) throw new Error("Telegram no entregó el archivo");
  const a = await fetch(`https://api.telegram.org/file/bot${process.env.TELEGRAM_BOT_TOKEN}/${ruta}`);
  return { datos: Buffer.from(await a.arrayBuffer()), ruta };
}

/** Avisos de Harvey también por Telegram (además del aviso al celular). */
export async function avisarPorTelegram(titulo: string, cuerpo: string): Promise<void> {
  if (!telegramConfigurado()) return;
  const chat = await chatDeTomás();
  if (chat) await enviarTexto(chat, `${titulo}\n${cuerpo}`);
}
