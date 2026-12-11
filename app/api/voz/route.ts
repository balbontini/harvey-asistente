import { registrarUso } from "@/lib/db";
import { sintetizarEdge } from "@/lib/voz-edge";

export const runtime = "nodejs";
export const maxDuration = 30;

// Convierte una frase de Harvey en audio (MP3).
// Orden: 1) voz neuronal gratis de Microsoft (sin tope)  2) ElevenLabs (si quedan créditos).
// Si ambas fallan responde 502 y el teléfono habla con su propia voz (ver lib/audio-cliente.ts).
// - Con ?alineado=1 devuelve JSON { audio (base64), letras, inicios, proveedor, voz } para mover los labios.
//   `voz` = la voz que realmente habló; el cliente la manda con `fija: true` en las frases siguientes.
// - Sin ?alineado devuelve el MP3 directo.
export async function POST(req: Request) {
  const alineado = new URL(req.url).searchParams.get("alineado") === "1";
  const { texto, voz, fija }: { texto?: string; voz?: string; fija?: boolean } = await req.json();
  const frase = (texto ?? "").trim().slice(0, 1000);
  if (!frase) return new Response("Falta el texto", { status: 400 });

  const primero = process.env.HARVEY_VOZ_PROVEEDOR === "elevenlabs" ? ["elevenlabs", "edge"] : ["edge", "elevenlabs"];
  for (const proveedor of primero) {
    try {
      const r = proveedor === "edge" ? await sintetizarEdge(frase, voz, fija === true) : await conElevenLabs(frase);
      if (!r) continue;
      registrarUso(proveedor === "edge" ? "edge_voz" : "elevenlabs_voz", frase.length, 0).catch(() => {});
      if (!alineado) {
        return new Response(new Uint8Array(r.audio), { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
      }
      return Response.json(
        { audio: r.audio.toString("base64"), letras: r.letras, inicios: r.inicios, proveedor, voz: "voz" in r ? r.voz : "elevenlabs" },
        { headers: { "Cache-Control": "no-store" } },
      );
    } catch (e) {
      console.error(`[voz] ${proveedor} falló:`, (e as Error).message);
    }
  }
  return new Response("Sin voz disponible", { status: 502 });
}

async function conElevenLabs(frase: string): Promise<{ audio: Buffer; letras: string[]; inicios: number[] } | null> {
  const key = process.env.ELEVENLABS_API_KEY;
  const voz = process.env.ELEVENLABS_VOICE_ID;
  if (!key || !voz) return null;
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voz)}/with-timestamps?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      text: frase,
      model_id: process.env.ELEVENLABS_MODEL_ID || "eleven_flash_v2_5",
      language_code: "es",
      voice_settings: { stability: 0.5, similarity_boost: 0.8 },
    }),
  });
  if (!r.ok) {
    console.error("[voz] ElevenLabs", r.status, (await r.text().catch(() => "")).slice(0, 200));
    return null;
  }
  const d: {
    audio_base64: string;
    alignment?: { characters: string[]; character_start_times_seconds: number[] } | null;
    normalized_alignment?: { characters: string[]; character_start_times_seconds: number[] } | null;
  } = await r.json();
  const a = d.alignment ?? d.normalized_alignment;
  return { audio: Buffer.from(d.audio_base64, "base64"), letras: a?.characters ?? [], inicios: a?.character_start_times_seconds ?? [] };
}
