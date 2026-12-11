// Taller de edición de Harvey (corre en GitHub Actions, gratis).
// Toma un trabajo de la tabla `videos` de Supabase, edita con ffmpeg y deja el
// resultado en el almacén `videos/salida/`. Luego avisa al celular.
//
//  - tipo "camara": video hablando a cámara → corta silencios, vertical 9:16 y subtítulos.
//  - tipo "fotos":  fotos de productos → video presentación con zoom, textos y (opcional) voz de Harvey.
import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import * as webpush from "web-push";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

const ID = Number(process.env.VIDEO_ID);
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
const DIR = `/tmp/video-${ID}`;
const FUENTES = path.resolve("worker/fuentes");
const W = 1080;
const H = 1920;
mkdirSync(DIR, { recursive: true });

const run = (cmd, args) => execFileSync(cmd, args, { stdio: ["ignore", "pipe", "inherit"], maxBuffer: 1 << 26 }).toString();
const ffmpeg = (args) => run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args]);
const duracion = (f) => Number(run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).trim());

// ---------- Subtítulos (ASS) ----------
const t2ass = (t) => {
  const cs = Math.max(0, Math.round(t * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
};
const limpiar = (s) => s.replace(/[{}\\]/g, "").replace(/\n/g, " ");
function ass(cues, { tamano = 82, margenV = 430, mayusculas = true } = {}) {
  const cab = `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Base,Montserrat ExtraBold,${tamano},&H00FFFFFF,&H0047B5FF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,6,2,2,70,70,${margenV},1
Style: Titulo,Montserrat ExtraBold,${Math.round(tamano * 1.05)},&H00FFFFFF,&H0047B5FF,&H00000000,&H96000000,0,0,0,0,100,100,0,0,3,18,0,2,80,80,${margenV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  return (
    cab +
    cues
      .map((c) => `Dialogue: 0,${t2ass(c.inicio)},${t2ass(c.fin)},${c.estilo ?? "Base"},,0,0,0,,${limpiar(mayusculas ? c.texto.toUpperCase() : c.texto)}`)
      .join("\n") +
    "\n"
  );
}

// ---------- Servicios ----------
// Transcripción con tiempos por palabra: primero Groq Whisper (gratis); si no hay clave o falla, ElevenLabs Scribe.
// (2026-12-09: los créditos gratis de ElevenLabs se acabaron el 15-11.)
async function transcribir(archivo) {
  if (process.env.GROQ_API_KEY) {
    try {
      const form = new FormData();
      form.append("file", new Blob([readFileSync(archivo)]), "audio.mp3");
      form.append("model", "whisper-large-v3");
      form.append("language", "es");
      form.append("response_format", "verbose_json");
      form.append("timestamp_granularities[]", "word");
      const r = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
        body: form,
      });
      if (!r.ok) throw new Error(`Groq ${r.status}: ${(await r.text()).slice(0, 200)}`);
      const d = await r.json();
      const palabras = (d.words ?? [])
        .map((w) => ({ text: String(w.word ?? "").trim(), start: Number(w.start), end: Number(w.end), type: "word" }))
        .filter((w) => w.text && Number.isFinite(w.start) && Number.isFinite(w.end));
      if (palabras.length) return palabras;
      throw new Error("Groq no devolvió palabras");
    } catch (e) {
      console.error("[taller] Groq falló, pruebo ElevenLabs:", e.message);
    }
  }
  const form = new FormData();
  form.append("file", new Blob([readFileSync(archivo)]), "audio.mp3");
  form.append("model_id", "scribe_v1");
  form.append("language_code", "spa");
  form.append("timestamps_granularity", "word");
  form.append("tag_audio_events", "false");
  const r = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
    method: "POST",
    headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY },
    body: form,
  });
  if (!r.ok) throw new Error(`No pude transcribir (${r.status}): ${(await r.text()).slice(0, 200)}`);
  const d = await r.json();
  return (d.words ?? []).filter((w) => w.type === "word" && Number.isFinite(w.start) && Number.isFinite(w.end));
}

// Narración: voz gratis de Microsoft (la misma de Harvey, nativa en español); si falla, ElevenLabs.
async function voz(texto, destino) {
  const nombre = process.env.HARVEY_VOZ_EDGE || "es-US-AlonsoNeural";
  for (let intento = 0; intento < 3; intento++) {
    const tts = new MsEdgeTTS();
    try {
      await tts.setMetadata(nombre, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
      const limpio = texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const { audioStream } = tts.toStream(limpio);
      const trozos = [];
      audioStream.on("data", (c) => trozos.push(c));
      await new Promise((ok, mal) => {
        const t = setTimeout(() => mal(new Error("Edge tardó demasiado")), 30000);
        audioStream.on("close", () => (clearTimeout(t), ok()));
        audioStream.on("error", (e) => (clearTimeout(t), mal(e)));
      });
      const audio = Buffer.concat(trozos);
      if (audio.length > 1000) {
        writeFileSync(destino, audio);
        return;
      }
    } catch (e) {
      console.error(`[taller] voz Edge intento ${intento + 1}:`, e.message);
    } finally {
      try {
        tts.close();
      } catch {}
    }
  }
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${process.env.ELEVENLABS_VOICE_ID}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ text: texto, model_id: "eleven_multilingual_v2", language_code: "es" }),
  });
  if (!r.ok) throw new Error(`No pude generar la voz (${r.status})`);
  writeFileSync(destino, Buffer.from(await r.arrayBuffer()));
}

async function guion(n, opciones) {
  const claude = new Anthropic();
  const r = await claude.messages.create({
    model: "claude-sonnet-5-5",
    max_tokens: 2000,
    output_config: {
      effort: "low",
      format: {
        type: "json_schema",
        schema: {
          type: "object",
          properties: {
            textos: { type: "array", items: { type: "string" }, description: `Exactamente ${n} textos cortos (máx. 6 palabras), uno por foto.` },
            cierre: { type: "string", description: "Llamado a la acción final, máx. 6 palabras." },
            narracion: { type: "string", description: "Guion para leer en voz alta, 2 a 4 frases, 10 a 20 segundos." },
          },
          required: ["textos", "cierre", "narracion"],
          additionalProperties: false,
        },
      },
    },
    messages: [
      {
        role: "user",
        content: `Escribe los textos de un video vertical (Reel/TikTok) hecho con ${n} fotos de producto.
Marca: ${opciones.marca || "Casa Brisa"}. Producto o tema: ${opciones.tema || "productos de la tienda"}.
${opciones.detalle ? `Detalles: ${opciones.detalle}\n` : ""}Español de Chile, vendedor pero natural, sin exagerar. Sin emojis ni hashtags en los textos.`,
      },
    ],
  });
  const texto = r.content.find((b) => b.type === "text")?.text ?? "{}";
  const g = JSON.parse(texto);
  const textos = Array.from({ length: n }, (_, i) => String(g.textos?.[i] ?? "").slice(0, 60));
  return { textos, cierre: String(g.cierre ?? "").slice(0, 60), narracion: String(g.narracion ?? "") };
}

// ---------- Tipo "camara" ----------
async function procesarCamara(entrada, opciones) {
  ffmpeg(["-i", entrada, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "64k", `${DIR}/audio.mp3`]);
  const palabras = await transcribir(`${DIR}/audio.mp3`);
  const total = duracion(entrada);

  // Tramos con voz: se juntan palabras separadas por menos de `pausa` segundos.
  const pausa = opciones.pausa ?? 0.45;
  const margen = 0.12;
  const tramos = [];
  for (const w of palabras) {
    const s = Math.max(0, w.start - margen);
    const e = Math.min(total, w.end + margen);
    const u = tramos[tramos.length - 1];
    if (u && s - u.fin < pausa) u.fin = Math.max(u.fin, e);
    else tramos.push({ inicio: s, fin: e });
  }
  if (!tramos.length) tramos.push({ inicio: 0, fin: total });

  // Tiempos de cada palabra en la línea de tiempo ya cortada.
  let acumulado = 0;
  const offsets = tramos.map((t) => {
    const o = acumulado - t.inicio;
    acumulado += t.fin - t.inicio;
    return o;
  });
  const nuevaT = (t) => {
    const i = tramos.findIndex((x) => t >= x.inicio && t <= x.fin);
    return i < 0 ? null : t + offsets[i];
  };

  // Subtítulos: grupos de hasta 3 palabras / 18 letras, cortando en puntuación.
  const cues = [];
  let grupo = [];
  const cerrar = () => {
    if (!grupo.length) return;
    const ini = nuevaT(grupo[0].start);
    const fin = nuevaT(grupo[grupo.length - 1].end);
    if (ini !== null && fin !== null) cues.push({ inicio: ini, fin: Math.max(fin, ini + 0.3), texto: grupo.map((w) => w.text).join(" ") });
    grupo = [];
  };
  for (const w of palabras) {
    grupo.push(w);
    const largo = grupo.map((x) => x.text).join(" ").length;
    if (grupo.length >= 3 || largo >= 18 || /[.,!?;:]$/.test(w.text)) cerrar();
  }
  cerrar();
  for (let i = 0; i < cues.length - 1; i++) cues[i].fin = Math.min(cues[i].fin, cues[i + 1].inicio);
  writeFileSync(`${DIR}/subs.ass`, ass(cues));

  const expr = tramos.map((t) => `between(t,${t.inicio.toFixed(3)},${t.fin.toFixed(3)})`).join("+");
  const filtro = [
    `[0:v]fps=30,select='${expr}',setpts=N/30/TB,scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},subtitles=${DIR}/subs.ass:fontsdir=${FUENTES}[v]`,
    `[0:a]aselect='${expr}',asetpts=N/SR/TB,loudnorm=I=-14:TP=-1.5:LRA=11[a]`,
  ].join(";");
  const salida = `${DIR}/salida.mp4`;
  ffmpeg(["-i", entrada, "-filter_complex", filtro, "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", salida]);
  return { salida, detalle: `Recorté ${Math.max(0, total - acumulado).toFixed(0)} segundos de silencios. Duración final: ${acumulado.toFixed(0)} s.` };
}

// ---------- Tipo "fotos" ----------
async function procesarFotos(fotos, opciones) {
  const n = fotos.length;
  const g = await guion(n, opciones);
  let audio = null;
  let porFoto = 3;
  if (opciones.narrar) {
    await voz(g.narracion, `${DIR}/narracion.mp3`);
    audio = `${DIR}/narracion.mp3`;
    porFoto = Math.max(2.5, (duracion(audio) + 1.2) / n);
  }
  const fps = 30;
  const clips = fotos.map((f, i) => {
    const c = `${DIR}/clip${i}.mp4`;
    const frames = Math.round(porFoto * fps);
    const zoom = i % 2 === 0 ? "min(zoom+0.0009,1.10)" : "if(eq(on,0),1.10,max(zoom-0.0009,1.0))";
    ffmpeg([
      "-loop", "1", "-t", String(porFoto), "-i", f,
      "-filter_complex",
      `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=40:5,eq=brightness=-0.08[fondo];` +
        `[0:v]scale=${W - 60}:${H - 360}:force_original_aspect_ratio=decrease[frente];` +
        `[fondo][frente]overlay=(W-w)/2:(H-h)/2-80,zoompan=z='${zoom}':d=${frames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${W}x${H}:fps=${fps},format=yuv420p[v]`,
      "-map", "[v]", "-frames:v", String(frames), "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", c,
    ]);
    return c;
  });
  writeFileSync(`${DIR}/lista.txt`, clips.map((c) => `file '${c}'`).join("\n"));
  ffmpeg(["-f", "concat", "-safe", "0", "-i", `${DIR}/lista.txt`, "-c", "copy", `${DIR}/unido.mp4`]);

  const cues = g.textos
    .map((t, i) => ({ inicio: i * porFoto + 0.25, fin: (i + 1) * porFoto - 0.15, texto: t, estilo: "Titulo" }))
    .filter((c) => c.texto);
  if (g.cierre) cues.push({ inicio: Math.max(0, n * porFoto - Math.min(2, porFoto)), fin: n * porFoto, texto: g.cierre, estilo: "Titulo" });
  writeFileSync(`${DIR}/subs.ass`, ass(cues, { tamano: 72, margenV: 260 }));

  const salida = `${DIR}/salida.mp4`;
  const audioArgs = audio
    ? ["-i", audio, "-map", "0:v", "-map", "1:a", "-c:a", "aac", "-b:a", "160k", "-shortest"]
    : ["-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-map", "0:v", "-map", "1:a", "-c:a", "aac", "-shortest"];
  ffmpeg(["-i", `${DIR}/unido.mp4`, ...audioArgs, "-vf", `subtitles=${DIR}/subs.ass:fontsdir=${FUENTES}`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", "-movflags", "+faststart", salida]);
  return { salida, detalle: `Video de ${n} fotos (${(n * porFoto).toFixed(0)} s)${audio ? " narrado por Harvey" : ""}. Textos: ${g.textos.join(" · ")}` };
}

// ---------- Avisos ----------
async function avisar(titulo, cuerpo) {
  if (!process.env.VAPID_PUBLIC_KEY) return;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "https://tu-harvey.vercel.app", process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  const { data } = await sb.from("push_suscripciones").select("datos");
  await Promise.all(
    (data ?? []).map((f) => webpush.sendNotification(f.datos, JSON.stringify({ titulo, cuerpo, url: "/?videos=1" })).catch(() => {})),
  );
}

// ---------- Principal ----------
const { data: trabajo, error } = await sb.from("videos").select("*").eq("id", ID).single();
if (error || !trabajo) throw new Error(`No encontré el trabajo ${ID}: ${error?.message}`);
await sb.from("videos").update({ estado: "procesando", error: null }).eq("id", ID);

try {
  const locales = [];
  for (const [i, ruta] of (trabajo.archivos ?? []).entries()) {
    const { data: blob, error: e } = await sb.storage.from("videos").download(ruta);
    if (e) throw new Error(`No pude descargar ${ruta}: ${e.message}`);
    const destino = `${DIR}/entrada${i}${path.extname(ruta) || ".bin"}`;
    writeFileSync(destino, Buffer.from(await blob.arrayBuffer()));
    locales.push(destino);
  }
  if (!locales.length) throw new Error("El trabajo no traía archivos");

  const opciones = trabajo.opciones ?? {};
  const r = trabajo.tipo === "fotos" ? await procesarFotos(locales, opciones) : await procesarCamara(locales[0], opciones);

  const destino = `salida/${ID}.mp4`;
  const { error: eSubir } = await sb.storage.from("videos").upload(destino, readFileSync(r.salida), { contentType: "video/mp4", upsert: true });
  if (eSubir) throw new Error(`No pude guardar el resultado: ${eSubir.message}`);
  await sb.from("videos").update({ estado: "listo", salida: destino, detalle: r.detalle, terminado: new Date().toISOString() }).eq("id", ID);
  await avisar("Tu video está listo", trabajo.tipo === "fotos" ? "La presentación de fotos ya está editada." : "Corté los silencios y le puse subtítulos.");
  console.log("Listo:", r.detalle);
} catch (e) {
  console.error(e);
  await sb.from("videos").update({ estado: "error", error: String(e.message ?? e).slice(0, 500) }).eq("id", ID);
  await avisar("No pude editar tu video", String(e.message ?? e).slice(0, 120));
  process.exitCode = 1;
}
