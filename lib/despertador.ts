"use client";

import { microfono } from "./audio-cliente";

// Palabra de activación "Harvey" con Vosk (código abierto, gratis).
// Reconoce SOLO la palabra "harvey" y corre dentro del dispositivo:
// el audio no sale a internet hasta que usted dice "Harvey".

export type Despertador = {
  stream: MediaStream; // el mismo micrófono se reutiliza para grabar la pregunta
  pausar: () => void;
  reanudar: () => void;
  detener: () => void;
};

const MODELO_URL = "/vosk/modelo-en.tar.gz";
const CONFIANZA_MINIMA = 0.7;

type ModeloVosk = Awaited<ReturnType<typeof import("vosk-browser").createModel>>;
let modelo: Promise<ModeloVosk> | null = null;

export async function iniciarDespertador(
  ctx: AudioContext,
  alDetectar: () => void,
): Promise<Despertador> {
  const { createModel } = await import("vosk-browser");
  modelo ??= createModel(MODELO_URL, -1);
  const m = await modelo.catch((e) => {
    modelo = null;
    throw e;
  });

  const stream = await microfono(); // el mismo micrófono de toda la app (un solo permiso)
  const reconocedor = new m.KaldiRecognizer(ctx.sampleRate, JSON.stringify(["harvey", "[unk]"]));
  reconocedor.setWords(true);

  let activo = true;
  let ultimo = 0;
  const disparar = () => {
    const ahora = Date.now();
    if (!activo || ahora - ultimo < 2000) return;
    ultimo = ahora;
    alDetectar();
  };
  reconocedor.on("result", (msg) => {
    if (msg.event !== "result") return;
    const palabras = msg.result.result ?? [];
    if (palabras.some((p) => p.word === "harvey" && p.conf >= CONFIANZA_MINIMA)) disparar();
  });

  const fuente = ctx.createMediaStreamSource(stream);
  const procesador = ctx.createScriptProcessor(4096, 1, 1);
  procesador.onaudioprocess = (e) => {
    if (!activo) return;
    try {
      reconocedor.acceptWaveform(e.inputBuffer);
    } catch {}
  };
  fuente.connect(procesador);
  procesador.connect(ctx.destination); // necesario para que el procesador corra (sale en silencio)

  return {
    stream,
    pausar: () => {
      activo = false;
    },
    reanudar: () => {
      activo = true;
    },
    detener: () => {
      activo = false;
      procesador.disconnect();
      fuente.disconnect();
      try {
        reconocedor.remove();
      } catch {}
    },
  };
}

/** Sonido corto de "le escucho". */
export function sonidoActivacion(ctx: AudioContext, volumen = 0.25) {
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gan = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(660, t);
  osc.frequency.exponentialRampToValueAtTime(990, t + 0.12);
  gan.gain.setValueAtTime(0.0001, t);
  gan.gain.exponentialRampToValueAtTime(volumen, t + 0.02);
  gan.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  osc.connect(gan).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.25);
}
