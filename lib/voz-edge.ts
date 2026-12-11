// Voz neuronal gratuita de Microsoft (la de "Leer en voz alta" de Edge), sin cuenta ni tope mensual.
// Voz por defecto: es-US-AlonsoNeural (hombre, español latino neutro, nativa). 2026-11-19: se dejaron las voces
// «Multilingual» (Brian, Andrew): adivinan el idioma en cada frase y a veces hablaban en inglés o portugués
// («Déjame revisar» → «Dehame Reviser», verificado con Whisper desde Vercel), y además fallaban seguido. Las nativas
// en español no pueden cambiar de idioma y respondieron 18/18 sin fallas. Si una voz falla se reintenta la MISMA
// varias veces antes de pasar a VOCES_RESPALDO; el cliente mantiene una sola voz por respuesta.
// Servicio no oficial: si todo falla, /api/voz pasa a ElevenLabs y luego al teléfono.
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

const NATIVAS = ["es-US-AlonsoNeural", "es-MX-JorgeNeural", "es-CL-LorenzoNeural", "es-CL-CatalinaNeural", "es-AR-TomasNeural", "es-CO-GonzaloNeural", "es-ES-AlvaroNeural"];
const envVoz = process.env.HARVEY_VOZ_EDGE;
export const VOZ_EDGE = envVoz && NATIVAS.includes(envVoz) ? envVoz : "es-US-AlonsoNeural";

/** Voces que se pueden elegir en Ajustes (todas gratis y nativas en español: nunca cambian de idioma). */
export const VOCES_EDGE = NATIVAS;

const VOCES_RESPALDO = ["es-US-AlonsoNeural", "es-MX-JorgeNeural", "es-CL-LorenzoNeural"];

/** El texto va dentro del SSML sin escapar (msedge-tts no lo hace): un «&» o «<» rompía la frase. */
const escaparXml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Idioma que se le declara a Microsoft. Las voces «Multilingual» (Brian, Andrew) adivinan el idioma de cada frase
 * según el xml:lang del SSML; msedge-tts lo saca del nombre de la voz («en-US»), así que a veces hablaban con acento
 * gringo o se iban al portugués. Se fuerza español (2026-11-19).
 */
export function localeDe(voz: string): string {
  if (/multilingual/i.test(voz)) return process.env.HARVEY_VOZ_LOCALE || "es-MX";
  return voz.match(/^[a-z]{2}-[A-Z]{2}/)?.[0] ?? "es-MX";
}

/**
 * Prueba la voz pedida (dos intentos: la primera conexión a veces tarda) y, si Microsoft sigue fallando, las de
 * respaldo (Harvey nunca queda mudo). Con `fija` (frases 2, 3… de una misma respuesta) insiste tres veces con esa
 * misma voz antes de cambiar, para que Harvey no suene como dos personas en una sola respuesta.
 * Devuelve la voz que realmente habló: el cliente la mantiene en el resto de la respuesta (ver vozDeRespuesta).
 */
export async function sintetizarEdge(
  texto: string,
  voz = VOZ_EDGE,
  fija = false,
): Promise<{ audio: Buffer; letras: string[]; inicios: number[]; voz: string }> {
  const principal = VOCES_EDGE.includes(voz) ? voz : VOZ_EDGE;
  const respaldo = [...new Set([VOZ_EDGE, ...VOCES_RESPALDO])].filter((v) => v !== principal);
  const orden = [...Array<string>(fija ? 4 : 3).fill(principal), ...respaldo];
  let error: unknown;
  for (const v of orden) {
    try {
      return { ...(await conVoz(texto, v)), voz: v };
    } catch (e) {
      error = e;
      console.error(`[voz] edge ${v} falló: ${(e as Error).message.slice(0, 80)}`);
    }
  }
  throw error;
}

type Limite = { Type: string; Data?: { Offset: number; Duration: number; text?: { Text: string } } };

/** Devuelve el MP3 y los tiempos de cada letra (repartidos dentro de cada palabra) para mover los labios. */
export async function conVoz(texto: string, voz: string, locale = localeDe(voz)): Promise<{ audio: Buffer; letras: string[]; inicios: number[] }> {
  const t0 = Date.now();
  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(voz, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3, { wordBoundaryEnabled: true, voiceLocale: locale });
    const { audioStream, metadataStream } = tts.toStream(escaparXml(texto), { rate: process.env.HARVEY_VOZ_EDGE_VELOCIDAD || "+0%" });
    const trozos: Buffer[] = [];
    const palabras: { texto: string; inicio: number; fin: number }[] = [];
    audioStream.on("data", (c: Buffer) => trozos.push(c));
    metadataStream?.on("data", (m: Buffer) => {
      try {
        const d = JSON.parse(m.toString()) as { Metadata?: Limite[] };
        for (const x of d.Metadata ?? []) {
          if (x.Type !== "WordBoundary" || !x.Data?.text) continue;
          const inicio = x.Data.Offset / 1e7; // unidades de 100 ns → segundos
          palabras.push({ texto: x.Data.text.Text, inicio, fin: inicio + x.Data.Duration / 1e7 });
        }
      } catch {
        /* metadato incompleto: se ignora */
      }
    });
    await new Promise<void>((resolve, reject) => {
      const reloj = setTimeout(() => reject(new Error("Edge tardó demasiado")), 8000);
      // Si en 4 s no llega ni un trozo de audio, se reintenta (la primera conexión en frío tarda ~3,3 s).
      const primerAviso = setTimeout(() => !trozos.length && reject(new Error("Edge no respondió en 4 s")), 4000);
      audioStream.on("close", () => {
        clearTimeout(reloj);
        clearTimeout(primerAviso);
        resolve();
      });
      audioStream.on("error", (e: Error) => {
        clearTimeout(reloj);
        clearTimeout(primerAviso);
        reject(e);
      });
    });
    const audio = Buffer.concat(trozos);
    console.log(`[voz] edge ${Date.now() - t0} ms, ${texto.length} letras`);
    if (audio.length < 500) throw new Error("Edge devolvió audio vacío");
    const letras: string[] = [];
    const inicios: number[] = [];
    for (const p of palabras) {
      const ls = [...p.texto];
      const paso = (p.fin - p.inicio) / Math.max(ls.length, 1);
      ls.forEach((l, i) => {
        letras.push(l);
        inicios.push(p.inicio + i * paso);
      });
      letras.push(" ");
      inicios.push(p.fin);
    }
    return { audio, letras, inicios };
  } finally {
    try {
      tts.close();
    } catch {
      /* ya cerrado */
    }
  }
}
