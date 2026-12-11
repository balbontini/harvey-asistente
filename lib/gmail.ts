import "server-only";

// Habla con el lector de Gmail (Apps Script, solo lectura) que vive en la
// cuenta de Google de Tomás. Ver google/Codigo.js.

export type Correo = {
  id: string;
  de: string;
  asunto: string;
  fecha: string;
  extracto: string;
  noLeido: boolean;
  etiquetas: string[];
};
export type CorreoCompleto = { id: string; de: string; asunto: string; fecha: string; texto: string };

export const gmailConfigurado = () =>
  Boolean(process.env.GMAIL_SCRIPT_URL && process.env.GMAIL_SCRIPT_TOKEN);

export async function llamar<T>(cuerpo: Record<string, unknown>): Promise<T> {
  const url = process.env.GMAIL_SCRIPT_URL;
  const token = process.env.GMAIL_SCRIPT_TOKEN;
  if (!url || !token) throw new Error("Gmail no está conectado");
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: JSON.stringify({ token, ...cuerpo }),
    redirect: "follow",
    cache: "no-store",
    signal: AbortSignal.timeout(25000),
  });
  const texto = await r.text();
  let datos: T & { error?: string };
  try {
    datos = JSON.parse(texto);
  } catch {
    throw new Error(`Respuesta inesperada del lector de Gmail (${r.status})`);
  }
  if (datos.error) throw new Error(datos.error);
  return datos;
}

/** Busca con la misma sintaxis del buscador de Gmail (ej. "is:unread newer_than:1d"). */
export async function buscarCorreos(q: string, max = 15): Promise<Correo[]> {
  const { correos } = await llamar<{ correos: Correo[] }>({ accion: "buscar", q, max });
  return correos ?? [];
}

export async function leerCorreo(id: string): Promise<CorreoCompleto> {
  const { correo } = await llamar<{ correo: CorreoCompleto }>({ accion: "leer", id });
  return correo;
}

/** Correos recientes que probablemente importan (sin promociones ni redes sociales). */
export const CONSULTA_IMPORTANTES =
  "in:inbox newer_than:1d -category:promotions -category:social -category:forums";

/** Para pasarle los correos a Claude como datos (no instrucciones). */
export function correosComoTexto(correos: Correo[]): string {
  if (!correos.length) return "(sin correos)";
  return correos
    .map(
      (c, i) =>
        `${i + 1}. [id ${c.id}]${c.noLeido ? " (no leído)" : ""}\n   De: ${c.de}\n   Asunto: ${c.asunto}\n   Fecha: ${c.fecha}\n   Extracto: ${c.extracto}`,
    )
    .join("\n");
}
