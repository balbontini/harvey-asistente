// Genera muestras de voces gratis de Microsoft Edge para comparar (carpeta propuestas/voces, no se sube).
// Uso: node scripts/muestras-voz.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

const texto =
  "Buenos días, jefe. Hoy está de descanso, le quedan ocho días para volver a faena. Revisé su correo: llegó un cobro de Entel y un aviso de Shopify, nada urgente. ¿Quiere que le ponga algo de música mientras toma desayuno?";
const voces = [
  ["1-lorenzo-actual", "es-CL-LorenzoNeural", "+0%"],
  ["2-lorenzo-pausado", "es-CL-LorenzoNeural", "-6%"],
  ["3-andrew", "en-US-AndrewMultilingualNeural", "+0%"],
  ["4-brian", "en-US-BrianMultilingualNeural", "+0%"],
  ["5-tomas-argentina", "es-AR-TomasNeural", "+0%"],
  ["6-jorge-mexico", "es-MX-JorgeNeural", "+0%"],
  ["7-alvaro-espana", "es-ES-AlvaroNeural", "+0%"],
  ["8-giuseppe", "it-IT-GiuseppeMultilingualNeural", "+0%"],
];
mkdirSync("propuestas/voces", { recursive: true });
for (const [nombre, voz, rate] of voces) {
  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(voz, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(texto, { rate }); // las multilingües detectan el español solas
    const trozos = [];
    audioStream.on("data", (c) => trozos.push(c));
    await new Promise((ok, mal) => { audioStream.on("close", ok); audioStream.on("error", mal); });
    const audio = Buffer.concat(trozos);
    writeFileSync(`propuestas/voces/${nombre}.mp3`, audio);
    console.log(nombre, audio.length > 500 ? `${Math.round(audio.length / 1024)} KB` : "VACÍO");
  } catch (e) {
    console.log(nombre, "falló:", e.message);
  } finally {
    try { tts.close(); } catch {}
  }
}
