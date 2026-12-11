"use client";

// Motor de audio del navegador: reproduce la voz de Harvey en orden,
// mide el volumen (para que el núcleo reaccione) y graba el micrófono.

let ctx: AudioContext | null = null;
let salida: AnalyserNode | null = null;

/** Debe llamarse dentro de un toque/clic (el iPhone lo exige para sonar). */
export async function activarAudio(): Promise<AudioContext> {
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC();
    salida = ctx.createAnalyser();
    salida.fftSize = 512;
    salida.connect(ctx.destination);
  }
  // La voz del teléfono (respaldo) también necesita un primer toque en el iPhone.
  if (!vozTelefonoLista && typeof speechSynthesis !== "undefined") {
    try {
      const u = new SpeechSynthesisUtterance(" ");
      u.volume = 0;
      speechSynthesis.speak(u);
      vozTelefonoLista = true;
    } catch {}
  }
  // Sin un toque, el iPhone deja resume() pendiente: no esperamos para siempre.
  if (ctx.state !== "running") {
    await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 300))]).catch(() => {});
  }
  return ctx;
}

/** ¿El sonido ya está desbloqueado? (el iPhone exige un toque la primera vez) */
export const audioListo = () => ctx?.state === "running";
export const contextoAudio = () => ctx;

function nivelDe(analizador: AnalyserNode | null): number {
  if (!analizador) return 0;
  const datos = new Uint8Array(analizador.fftSize);
  analizador.getByteTimeDomainData(datos);
  let suma = 0;
  for (const v of datos) suma += ((v - 128) / 128) ** 2;
  return Math.min(1, Math.sqrt(suma / datos.length) * 4);
}

export const nivelSalida = () => {
  // La voz del teléfono no pasa por el analizador: nivel aproximado mientras habla.
  if (telefono) return 0.22 + 0.22 * Math.abs(Math.sin(performance.now() / 70));
  return nivelDe(salida);
};

/** Voz elegida en Ajustes (se guarda en este dispositivo). */
export function vozPreferida(): string | undefined {
  try {
    const v = localStorage.getItem("harvey_voz_nombre") || undefined;
    // Las voces multilingües (Brian, Andrew) ya no se usan: cambiaban de idioma solas.
    if (v && /multilingual/i.test(v)) {
      localStorage.removeItem("harvey_voz_nombre");
      return undefined;
    }
    return v;
  } catch {
    return undefined;
  }
}

// ---------- Una sola voz por respuesta ----------
// Cada frase se pide por separado; si Microsoft fallaba en una, esa salía con la voz de respaldo y Harvey sonaba
// como dos personas. Ahora la primera frase decide la voz y el resto la pide "fija". La voz también se recuerda
// 10 min (si cambió a la de respaldo, la conversación sigue con esa en vez de ir saltando).
let vozRecordada: { voz: string; preferida: string; hasta: number } | null = null;
const RECORDAR_VOZ_MS = 10 * 60 * 1000;

/** Crea el pedidor de audio de UNA respuesta: todas sus frases salen con la misma voz. */
export function vozDeRespuesta(): (texto: string) => Promise<AudioAlineado> {
  const preferida = vozPreferida() ?? "";
  const recordada =
    vozRecordada && vozRecordada.preferida === preferida && Date.now() < vozRecordada.hasta ? vozRecordada.voz : undefined;
  const pedir = (texto: string, voz: string | undefined, fija: boolean): Promise<AudioAlineado> =>
    fetch("/api/voz?alineado=1", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texto, voz, fija }),
    })
      .then((r) => leerAudioAlineado(r, texto))
      .catch((): AudioAlineado => ({ audio: null, texto }));
  let primera: Promise<string | undefined> | null = null;
  return (texto) => {
    if (!primera) {
      const p = pedir(texto, recordada ?? (preferida || undefined), !!recordada);
      primera = p.then((a) => {
        const v = a.audio && a.voz && a.voz !== "elevenlabs" ? a.voz : undefined;
        if (v) vozRecordada = { voz: v, preferida, hasta: Date.now() + RECORDAR_VOZ_MS };
        return v;
      });
      return p;
    }
    // Las frases siguientes esperan a saber qué voz habló en la primera (normalmente ~1 s, mientras esa suena).
    return primera.then((v) => pedir(texto, v ?? recordada ?? (preferida || undefined), !!(v ?? recordada)));
  };
}

// ---------- Respaldo: voz propia del teléfono / PC (gratis, sin internet) ----------
let vozTelefonoLista = false;
let telefono: { texto: string; indice: number; desde: number } | null = null;

function vozEspanol(): SpeechSynthesisVoice | null {
  const voces = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("es"));
  const orden = ["es-cl", "es-us", "es-mx", "es-419", "es-es"];
  voces.sort((a, b) => {
    const ia = orden.indexOf(a.lang.toLowerCase());
    const ib = orden.indexOf(b.lang.toLowerCase());
    return (ia === -1 ? 9 : ia) - (ib === -1 ? 9 : ib);
  });
  // Preferir voces masculinas conocidas si existen (Jorge, Juan, Diego, Pablo).
  return voces.find((v) => /jorge|juan|diego|pablo|carlos|andr/i.test(v.name)) ?? voces[0] ?? null;
}

/** Lee un texto con la voz del dispositivo. Resuelve al terminar (o si se interrumpe). */
function hablarConTelefono(texto: string): Promise<void> {
  if (typeof speechSynthesis === "undefined") return Promise.resolve();
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(texto);
    const v = vozEspanol();
    if (v) u.voice = v;
    u.lang = v?.lang ?? "es-CL";
    u.rate = 1.02;
    telefono = { texto, indice: 0, desde: performance.now() };
    u.onboundary = (e) => {
      if (telefono) telefono = { texto, indice: e.charIndex, desde: performance.now() };
    };
    const fin = () => {
      telefono = null;
      resolve();
    };
    u.onend = fin;
    u.onerror = fin;
    speechSynthesis.speak(u);
  });
}

// ---------- Labios: letra que suena ahora (tiempos reales del audio) ----------
/** Audio con los tiempos de cada letra, tal como lo entrega /api/voz?alineado=1.
 *  Si no hubo voz en el servidor, `audio` es null y `texto` se lee con la voz del teléfono. */
export type AudioAlineado = { audio: ArrayBuffer; letras: string[]; inicios: number[]; voz?: string } | { audio: null; texto: string };
// Un trozo puede quedar programado mientras suena el anterior: se guarda cada uno con su instante de inicio.
let pistas: { inicio: number; letras: string[]; inicios: number[] }[] = [];

/** Letras alrededor del instante actual del audio (la que suena y la siguiente), o null si no hay datos. */
export function letraSonando(): { actual: string; siguiente: string; avance: number } | null {
  if (telefono) {
    // Voz del teléfono: el navegador avisa el inicio de cada palabra; dentro de ella se avanza ~70 ms por letra.
    const pasos = (performance.now() - telefono.desde) / 70;
    const i = Math.min(telefono.texto.length - 1, telefono.indice + Math.floor(pasos));
    return { actual: telefono.texto[i] ?? " ", siguiente: telefono.texto[i + 1] ?? " ", avance: pasos % 1 };
  }
  if (!ctx || !pistas.length || !fuentes.length) return null;
  const ahora = ctx.currentTime;
  const pista = [...pistas].reverse().find((x) => x.inicio <= ahora);
  if (!pista) return null;
  const t = ahora - pista.inicio;
  const { letras, inicios } = pista;
  if (t < 0 || !letras.length || t > (inicios[inicios.length - 1] ?? 0) + 0.4) return null;
  let i = 0;
  while (i + 1 < inicios.length && inicios[i + 1] <= t) i++;
  const fin = inicios[i + 1] ?? inicios[i] + 0.1;
  const avance = Math.min(1, Math.max(0, (t - inicios[i]) / Math.max(0.02, fin - inicios[i])));
  return { actual: letras[i] ?? " ", siguiente: letras[i + 1] ?? " ", avance };
}

/** Convierte la respuesta JSON de /api/voz?alineado=1 en audio + tiempos. */
export async function leerAudioAlineado(r: Response | null, texto: string): Promise<AudioAlineado> {
  if (!r?.ok) return { audio: null, texto };
  const d: { audio?: string; letras?: string[]; inicios?: number[]; voz?: string } = await r.json().catch(() => ({}));
  if (!d.audio) return { audio: null, texto };
  const bin = atob(d.audio);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { audio: bytes.buffer, letras: d.letras ?? [], inicios: d.inicios ?? [], voz: d.voz };
}

// ---------- Cola de reproducción ----------
let fuentes: AudioBufferSourceNode[] = [];
let generacion = 0;

export function detenerVoz() {
  pistas = [];
  telefono = null;
  try {
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  } catch {}
  generacion++;
  for (const f of fuentes) {
    try {
      f.stop();
    } catch {}
  }
  fuentes = [];
}

// Pausa entre trozos: los trozos terminan en punto, así que va una pausa corta y pareja (como al respirar).
const PAUSA_ENTRE_TROZOS = 0.16;

/** Parte con voz del audio: se le quita el silencio que la voz trae al principio y al final. */
function recorte(b: AudioBuffer): { desde: number; hasta: number } {
  const d = b.getChannelData(0);
  const umbral = 0.012;
  let i = 0;
  while (i < d.length && Math.abs(d[i]) < umbral) i++;
  let j = d.length - 1;
  while (j > i && Math.abs(d[j]) < umbral) j--;
  if (j <= i) return { desde: 0, hasta: b.duration };
  const desde = Math.max(0, i / b.sampleRate - 0.02);
  const hasta = Math.min(b.duration, j / b.sampleRate + 0.07);
  return { desde, hasta };
}

/**
 * Reproduce una lista de audios que van llegando (promesas), uno tras otro y sin huecos:
 * mientras suena un trozo, el siguiente ya se prepara y queda programado justo a continuación.
 * Devuelve cuando termina todo o cuando se interrumpe.
 */
export async function reproducirEnOrden(
  siguiente: () => Promise<ArrayBuffer | AudioAlineado | null | undefined> | null,
  alEmpezar?: () => void,
): Promise<void> {
  const c = await activarAudio();
  const mia = ++generacion;
  let empezo = false;
  let fin = 0; // instante (reloj del audio) en que termina lo ya programado
  const esperarFin = () =>
    new Promise<void>((resolve) => {
      const revisar = () => (mia !== generacion || c.currentTime >= fin ? resolve() : setTimeout(revisar, 40));
      revisar();
    });
  for (;;) {
    const p = siguiente();
    if (!p) break;
    const llegada = await p;
    if (mia !== generacion) return;
    if (llegada && !(llegada instanceof ArrayBuffer) && llegada.audio === null) {
      // Sin voz del servidor: la frase la dice el teléfono, para que Harvey nunca quede mudo.
      if (!llegada.texto.trim()) continue;
      await esperarFin();
      if (mia !== generacion) return;
      if (!empezo) {
        empezo = true;
        alEmpezar?.();
      }
      await hablarConTelefono(llegada.texto);
      if (mia !== generacion) return;
      fin = c.currentTime;
      continue;
    }
    const alineado = llegada && !(llegada instanceof ArrayBuffer) && llegada.audio ? llegada : null;
    const datos = alineado ? alineado.audio : (llegada as ArrayBuffer | null | undefined);
    if (!datos || datos.byteLength === 0) continue;
    let buffer: AudioBuffer;
    try {
      buffer = await c.decodeAudioData(datos.slice(0));
    } catch {
      continue;
    }
    if (mia !== generacion) return;
    const { desde, hasta } = recorte(buffer);
    const ahora = c.currentTime + 0.02;
    // Si el anterior aún suena, este parte justo después; si ya terminó (el texto tardó), parte ya.
    const inicio = fin > ahora ? fin + PAUSA_ENTRE_TROZOS : ahora;
    const f = c.createBufferSource();
    f.buffer = buffer;
    f.connect(salida!);
    f.onended = () => {
      fuentes = fuentes.filter((x) => x !== f);
    };
    fuentes.push(f);
    f.start(inicio, desde, hasta - desde);
    if (alineado) pistas = [...pistas.slice(-3), { inicio: inicio - desde, letras: alineado.letras, inicios: alineado.inicios }];
    fin = inicio + (hasta - desde);
    if (!empezo) {
      empezo = true;
      alEmpezar?.();
    }
  }
  await esperarFin();
}

// ---------- Micrófono compartido ----------
// El iPhone no recuerda el permiso del micrófono en las apps web instaladas:
// pide permiso cada vez que se abre un micrófono nuevo. Por eso abrimos UNO
// y lo reutilizamos mientras Harvey esté abierto (un solo permiso por apertura).
let micCompartido: Promise<MediaStream> | null = null;
const vivo = (s: MediaStream) => s.getAudioTracks().some((t) => t.readyState === "live");

export async function microfono(): Promise<MediaStream> {
  if (micCompartido) {
    const s = await micCompartido.catch(() => null);
    if (s && vivo(s)) return s;
  }
  micCompartido = navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  });
  micCompartido.catch(() => {
    micCompartido = null;
  });
  return micCompartido;
}

// ---------- Grabación con detección de silencio ----------
export type Grabacion = {
  detener: () => void; // termina y entrega el audio
  cancelar: () => void;
  nivel: () => number;
  resultado: Promise<{ audio: Blob; segundos: number } | null>;
};

export async function grabar(opciones?: {
  silencioMs?: number;
  maxMs?: number;
  esperaInicialMs?: number;
  /** Micrófono ya abierto (el del despertador); no se cierra al terminar. */
  stream?: MediaStream;
  /** Al inicio se ignora el sonido (el "tin" de activación y el eco de "Harvey"). */
  graciaMs?: number;
}): Promise<Grabacion> {
  const {
    silencioMs = 1300,
    maxMs = 30000,
    esperaInicialMs = 7000,
    stream,
    graciaMs = 0,
  } = opciones ?? {};
  const c = await activarAudio();
  const micro = stream && vivo(stream) ? stream : await microfono();
  const propio = false; // el micrófono compartido se mantiene abierto (un solo permiso por apertura)
  const fuente = c.createMediaStreamSource(micro);
  const analizador = c.createAnalyser();
  analizador.fftSize = 1024;
  fuente.connect(analizador);

  const tipo = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find(
    (t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t),
  );
  const rec = new MediaRecorder(micro, tipo ? { mimeType: tipo } : undefined);
  const trozos: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && trozos.push(e.data);

  const inicio = Date.now();
  let hablo = false;
  let ultimoSonido = Date.now();
  let cancelado = false;

  const limpiar = () => {
    clearInterval(vigilante);
    if (propio) micro.getTracks().forEach((t) => t.stop());
    fuente.disconnect();
  };

  const resultado = new Promise<{ audio: Blob; segundos: number } | null>((resolve) => {
    rec.onstop = () => {
      limpiar();
      if (cancelado || !hablo || !trozos.length) return resolve(null);
      resolve({
        audio: new Blob(trozos, { type: rec.mimeType || tipo || "audio/webm" }),
        segundos: (Date.now() - inicio) / 1000,
      });
    };
  });

  let sonidoSeguido = 0; // cuántos ciclos seguidos con voz (evita que un golpe cuente como habla)
  const vigilante = setInterval(() => {
    const n = nivelDe(analizador);
    const ahora = Date.now();
    if (ahora - inicio < graciaMs) return;
    if (n > 0.08) {
      sonidoSeguido++;
      ultimoSonido = ahora;
      if (sonidoSeguido >= 2) hablo = true;
    } else sonidoSeguido = 0;
    const silencioLargo = hablo && ahora - ultimoSonido > silencioMs;
    const nuncaHablo = !hablo && ahora - inicio > esperaInicialMs;
    if ((silencioLargo || nuncaHablo || ahora - inicio > maxMs) && rec.state === "recording") {
      rec.stop();
    }
  }, 100);

  rec.start(250);
  return {
    detener: () => {
      hablo = hablo || Date.now() - inicio > 800;
      if (rec.state === "recording") rec.stop();
    },
    cancelar: () => {
      cancelado = true;
      if (rec.state === "recording") rec.stop();
    },
    nivel: () => nivelDe(analizador),
    resultado,
  };
}

// ---------- Reconocimiento de voz del navegador (Chrome/Edge en PC) ----------
type SR = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

export function reconocimientoNativo(): (new () => SR) | null {
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  const esIOS =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  // En iPhone el reconocimiento del navegador falla en la app instalada: usamos grabación.
  if (esIOS) return null;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
