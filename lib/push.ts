import "server-only";
import * as webpush from "web-push";
import { borrarSuscripcion, suscripciones } from "./db";
import { avisarPorTelegram } from "./telegram";

export const pushConfigurado = () =>
  Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

/** Envía un aviso a todos los dispositivos suscritos (celular y PC). */
export async function avisar(titulo: string, cuerpo: string, url = "/", textoTelegram?: string): Promise<number> {
  // También por Telegram, si está conectado (útil en faena con poca señal). Allí cabe un texto más largo.
  avisarPorTelegram(titulo, textoTelegram ?? cuerpo).catch(() => {});
  if (!pushConfigurado()) return 0;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:harvey@example.com",
    process.env.VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  );
  const lista = await suscripciones();
  const carga = JSON.stringify({ titulo, cuerpo, url });
  let enviados = 0;
  await Promise.all(
    lista.map(async (s) => {
      try {
        await webpush.sendNotification(s, carga, { TTL: 6 * 3600, urgency: "high" });
        enviados++;
      } catch (e) {
        const codigo = (e as { statusCode?: number }).statusCode;
        if (codigo === 404 || codigo === 410) await borrarSuscripcion(s.endpoint); // ya no existe
        else console.error("[push]", codigo, (e as Error).message);
      }
    }),
  );
  return enviados;
}
