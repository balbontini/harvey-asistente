"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { type Estado } from "./Core";
import PanelContenido from "./PanelContenido";
import PanelVideos from "./PanelVideos";
import Escena from "./interfaz/Escena";
import BarraSuperior from "./interfaz/BarraSuperior";
import Escenario from "./interfaz/Escenario";
import Chat from "./interfaz/Chat";
import Herramientas, { type Atajo, type Herramienta } from "./interfaz/Herramientas";
import PanelContexto from "./interfaz/PanelContexto";
import VentanaAjustes from "./interfaz/VentanaAjustes";
import VentanaConexiones from "./interfaz/VentanaConexiones";
import VentanaAutomatizaciones from "./interfaz/VentanaAutomatizaciones";
import { NavLateral, NavMovil, useSeccionActiva, type Destino } from "./interfaz/Navegacion";
import { Icono } from "./interfaz/Iconos";
import type { Adjunto } from "./interfaz/Chat";
import type { Foco } from "./AvatarHarvey";
import { ACTIVIDAD, type Avisos, type Campana, type Clima, type Conectado, type Gasto, type Mensaje, type Red, type Ventas } from "./interfaz/tipos";
import { iniciarDespertador, sonidoActivacion, type Despertador } from "@/lib/despertador";
import {
  activarAudio,
  audioListo,
  contextoAudio,
  detenerVoz,
  grabar,
  nivelSalida,
  reconocimientoNativo,
  reproducirEnOrden,
  vozDeRespuesta,
  type AudioAlineado,
  type Grabacion,
} from "@/lib/audio-cliente";

const TZ = "America/Santiago";

type ModoEscucha = "boton" | "palabra" | "seguimiento";

function base64AUint8(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

const ACCESOS = [
  { etiqueta: "Resumen del día", texto: "Harvey, dame un resumen del día." },
  { etiqueta: "Ventas", texto: "Harvey, ¿cómo van las ventas?" },
  { etiqueta: "Correos", texto: "Harvey, ¿qué correos tengo?" },
  { etiqueta: "Ideas para redes", texto: "Harvey, dame una idea de post para La Caldera del Muelle." },
];


function saludo(): string {
  const h = Number(
    new Intl.DateTimeFormat("es-CL", { hour: "numeric", hour12: false, timeZone: TZ }).format(new Date()),
  );
  if (h >= 5 && h < 12) return "Buenos días, Tomás.";
  if (h >= 12 && h < 20) return "Buenas tardes, Tomás.";
  return "Buenas noches, Tomás.";
}

function fechaHoy(): string {
  const f = new Intl.DateTimeFormat("es-CL", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: TZ,
  }).format(new Date());
  return f.charAt(0).toUpperCase() + f.slice(1);
}

// Corta el texto en trozos para la voz. Para que suene fluida (y no frase por frase), junta oraciones
// hasta ~170 letras. El primer trozo junta oraciones hasta ~80 letras (no una sola frase corta):
// así, mientras suena, el resto alcanza a llegar y no quedan pausas.
// Ojo: «¿» y «¡» quedan dentro de la oración (antes se perdían y con ellos la entonación de pregunta).
const TROZO_VOZ = 170;
const PRIMER_TROZO = 80;
function sacarFrases(buffer: string, final: boolean, primera = false): [string[], string] {
  const re = /[^.!?…\n]*[.!?…\n]+["')\]»]*\s+/g;
  const oraciones: string[] = [];
  let ultimo = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(buffer))) {
    const f = m[0].trim();
    if (f.length > 1) oraciones.push(f);
    ultimo = re.lastIndex;
  }
  let resto = buffer.slice(ultimo);
  if (final && resto.trim()) {
    oraciones.push(resto.trim());
    resto = "";
  }
  const trozos: string[] = [];
  let i = 0;
  if (primera && oraciones.length) {
    let primero = "";
    while (i < oraciones.length && primero.length < PRIMER_TROZO) primero = primero ? `${primero} ${oraciones[i++]}` : oraciones[i++];
    if (primero.length < PRIMER_TROZO && !final) return [[], `${primero} ${resto}`]; // aún corto: se espera un poco más
    trozos.push(primero);
  } else if (primera && !final && resto.length > 110) {
    // Primera oración muy larga y aún sin terminar: se corta en una coma para no hacer esperar.
    const c = /^(.{50,}?[,:;—])\s+/.exec(resto);
    if (c) return [[c[1].trim()], resto.slice(c[0].length)];
  }
  let actual = "";
  for (; i < oraciones.length; i++) {
    actual = actual ? `${actual} ${oraciones[i]}` : oraciones[i];
    if (actual.length >= TROZO_VOZ) {
      trozos.push(actual);
      actual = "";
    }
  }
  if (actual) {
    if (final) trozos.push(actual);
    else resto = `${actual} ${resto}`;
  }
  return [trozos, resto];
}

export default function HarveyApp() {
  const [estado, setEstado] = useState<Estado>("espera");
  // Estado extra del avatar: Harvey usando una herramienta (Gmail, Shopify…) o con un error.
  const [accion, setAccion] = useState<"ejecutando" | "error" | null>(null);
  const [adjuntos, setAdjuntos] = useState<Adjunto[]>([]); // fotos o PDF para la próxima pregunta
  const [actividad, setActividad] = useState(""); // p. ej. "Consultando Shopify"
  // Eventos para el avatar: hacia dónde mirar, tarea terminada, aviso que llegó.
  const [foco, setFoco] = useState<Foco>(null);
  const [exito, setExito] = useState(0);
  const [aviso, setAviso] = useState(0);
  const [frase, setFrase] = useState("Aquí estoy. Toca el micrófono y háblame.");
  const [parcial, setParcial] = useState("");
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [gasto, setGasto] = useState<Gasto | null>(null);
  const [conectado, setConectado] = useState<Conectado | null>(null);
  const [texto, setTexto] = useState("");
  const [ajustes, setAjustes] = useState(false);
  const [contenido, setContenido] = useState(false);
  const [panelVideos, setPanelVideos] = useState(false);
  const [vozActiva, setVozActiva] = useState(true);
  const [seguir, setSeguir] = useState(true);
  const [alAbrir, setAlAbrir] = useState(false);
  const seguirRef = useRef(true);
  const [cabecera, setCabecera] = useState({ saludo: "", fecha: "" });
  const [despertarActivo, setDespertarActivo] = useState(false);
  const [palabra, setPalabra] = useState<string | null>(null);
  const [pideToque, setPideToque] = useState(false);
  const [correosNoLeidos, setCorreosNoLeidos] = useState<number | null>(null);
  const [ventas, setVentas] = useState<Ventas | null>(null);
  const [clima, setClima] = useState<Clima | null>(null);
  const [borradores, setBorradores] = useState<{ id: number; marca: string; texto: string }[]>([]);
  const [redes, setRedes] = useState<Red[] | null>(null);
  const [anuncios, setAnuncios] = useState<Campana[] | null>(null);
  const [avisos, setAvisos] = useState<Avisos>("no");
  const [mensajeAjustes, setMensajeAjustes] = useState("");
  const despertador = useRef<Despertador | null>(null);
  const escucharRef = useRef<(modo?: ModoEscucha) => void>(() => {});
  const leerResumenRef = useRef<() => void>(() => {});

  const grabacion = useRef<Grabacion | null>(null);
  const reconocedor = useRef<{ stop(): void; abort(): void } | null>(null);
  const nivelRef = useRef<() => number>(() => 0);
  const estadoRef = useRef<Estado>("espera");
  const mensajesRef = useRef<Mensaje[]>([]);
  const conversacion = useRef<HTMLDivElement>(null);

  const cambiarEstado = useCallback((e: Estado) => {
    estadoRef.current = e;
    setEstado(e);
    if (e === "hablando" || e === "escuchando") setAccion((a) => (a === "ejecutando" ? null : a));
    nivelRef.current = e === "hablando" ? nivelSalida : e === "escuchando" ? nivelRef.current : () => 0;
  }, []);

  const cargarEstado = useCallback(async () => {
    try {
      const r = await fetch("/api/estado", { cache: "no-store" });
      if (!r.ok) return;
      const d = await r.json();
      setGasto(d.gasto);
      setConectado(d.conectado);
      setCorreosNoLeidos(d.correosNoLeidos ?? null);
      setVentas(d.ventas ?? null);
      setClima(d.clima ?? null);
      setBorradores(d.borradores ?? []);
      setRedes(d.redes ?? null);
      setAnuncios(d.anuncios ?? null);
      if (d.mensajes?.length && !mensajesRef.current.length) {
        mensajesRef.current = d.mensajes;
        setMensajes(d.mensajes);
      }
    } catch {}
  }, []);

  useEffect(() => {
    setCabecera({ saludo: saludo(), fecha: fechaHoy() });
    try {
      setVozActiva(localStorage.getItem("harvey_voz") !== "no");
      const s = localStorage.getItem("harvey_seguir") !== "no";
      setSeguir(s);
      seguirRef.current = s;
      setAlAbrir(localStorage.getItem("harvey_escuchar_al_abrir") === "si");
    } catch {}
    cargarEstado();
  }, [cargarEstado]);

  // Panel en vivo: se refresca cada minuto (si está a la vista) y al llegar un aviso.
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") cargarEstado();
    }, 60000);
    const alMensaje = (e: MessageEvent) => {
      if (e.data?.tipo === "aviso") {
        cargarEstado();
        setAviso(Date.now());
      }
    };
    navigator.serviceWorker?.addEventListener("message", alMensaje);
    return () => {
      clearInterval(id);
      navigator.serviceWorker?.removeEventListener("message", alMensaje);
    };
  }, [cargarEstado]);

  useEffect(() => {
    conversacion.current?.scrollTo({ top: conversacion.current.scrollHeight, behavior: "smooth" });
  }, [mensajes, frase]);

  const agregar = (m: Mensaje) => {
    mensajesRef.current = [...mensajesRef.current, m];
    setMensajes(mensajesRef.current);
  };

  // Cuando Harvey termina de hablar solo (sin que lo interrumpan), deja el
  // micrófono abierto un par de segundos para seguir la conversación.
  const terminarDeHablar = useCallback(
    (habloEnVoz: boolean) => {
      const terminoSolo = estadoRef.current === "hablando" || (!habloEnVoz && estadoRef.current === "espera");
      if (estadoRef.current === "hablando" || estadoRef.current === "pensando") cambiarEstado("espera");
      if (terminoSolo && habloEnVoz && seguirRef.current) escucharRef.current("seguimiento");
    },
    [cambiarEstado],
  );

  // ---------- Preguntar a Harvey ----------
  const preguntar = useCallback(
    async (pregunta: string, adjuntos: Adjunto[] = []) => {
      const q = pregunta.trim() || (adjuntos.length ? "Revisa lo que te adjunté." : "");
      if (!q) return;
      detenerVoz();
      setParcial("");
      const historial = mensajesRef.current.slice(-20);
      agregar({ rol: "user", texto: adjuntos.length ? `📎 ${adjuntos.map((a) => a.nombre).join(", ")}
${q}` : q });
      cambiarEstado("pensando");
      setFrase("");

      const hablar = vozActiva && conectado?.voz !== false;
      const cola = new ColaAudios();
      const pedirAudio = vozDeRespuesta(); // todas las frases de esta respuesta con la misma voz

      // Reproductor: va tomando audios a medida que llegan.
      const reproduccion = hablar
        ? reproducirEnOrden(() => cola.siguiente(), () => cambiarEstado("hablando"))
        : Promise.resolve();

      let respuesta = "";
      let buffer = "";
      let yaHablo = false;
      try {
        const r = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ texto: q, historial, adjuntos: adjuntos.map(({ nombre: _n, ...a }) => a) }),
        });
        if (r.status === 401) {
          location.href = "/login";
          return;
        }
        if (!r.body) throw new Error("sin respuesta");
        const lector = r.body.getReader();
        const dec = new TextDecoder();
        let señal = "";
        let vaciar = false; // Harvey va a usar herramientas: lo que dijo antes se lee ya, sin esperar
        for (;;) {
          const { value, done } = await lector.read();
          if (done) break;
          // Señales del servidor: \u001E<herramientas>\u001D = usando herramientas, \u001F = terminó.
          señal += dec.decode(value, { stream: true });
          const abierta = señal.lastIndexOf("\u001E");
          if (abierta !== -1 && señal.indexOf("\u001D", abierta) === -1) continue; // señal a medio llegar
          let trozo = señal.replace(/\u001E([^\u001D]*)\u001D/g, (_, nombres: string) => {
            if (nombres.startsWith("abrir_spotify=")) {
              // Spotify no estaba sonando: se abre la lista o canción en la app de este dispositivo.
              const uri = nombres.slice("abrir_spotify=".length);
              if (/^spotify:[\w:.-]*$/.test(uri)) window.location.href = uri;
              return "";
            }
            vaciar = true;
            setAccion("ejecutando");
            setActividad(nombres.split(",").map((n) => ACTIVIDAD[n] ?? "Trabajando")[0]);
            return "";
          });
          señal = "";
          if (trozo.includes("\u001F")) {
            setAccion(null);
            setExito(Date.now()); // las herramientas respondieron
          }
          trozo = trozo.replace(/[\u001E\u001F\u001D]/g, "");
          if (vaciar && hablar && buffer.trim()) {
            for (const f of sacarFrases(buffer, true, !yaHablo)[0]) cola.agregar(pedirAudio(f));
            buffer = "";
            yaHablo = true;
          }
          vaciar = false;
          if (!trozo) continue;
          respuesta += trozo;
          buffer += trozo;
          setFrase(respuesta);
          if (hablar) {
            const [frases, resto] = sacarFrases(buffer, false, !yaHablo);
            buffer = resto;
            for (const f of frases) cola.agregar(pedirAudio(f));
            if (frases.length) yaHablo = true;
          }
        }
        if (hablar) {
          const [frases] = sacarFrases(buffer, true);
          for (const f of frases) cola.agregar(pedirAudio(f));
        }
      } catch {
        // Sin señal (típico en faena): se guarda la pregunta y se envía sola cuando vuelva internet.
        if (!respuesta && typeof navigator !== "undefined" && !navigator.onLine && !adjuntos.length) {
          try {
            const cola: string[] = JSON.parse(localStorage.getItem("harvey_pendientes") || "[]");
            localStorage.setItem("harvey_pendientes", JSON.stringify([...cola, q].slice(-10)));
          } catch {}
          respuesta = "Estoy sin señal. Lo dejé anotado y te respondo apenas vuelva internet.";
        }
        respuesta = respuesta || "Perdí la conexión. Intenta de nuevo.";
        setFrase(respuesta);
        setAccion("error");
        setTimeout(() => setAccion((a) => (a === "error" ? null : a)), 4000);
      } finally {
        cola.cerrar();
        setAccion((a) => (a === "ejecutando" ? null : a));
      }
      agregar({ rol: "assistant", texto: respuesta });
      if (!hablar) cambiarEstado("espera");
      await reproduccion;
      terminarDeHablar(hablar);
      cargarEstado();
    },
    [cambiarEstado, cargarEstado, conectado?.voz, vozActiva, terminarDeHablar],
  );

  // ---------- Preguntas que quedaron pendientes por falta de señal ----------
  useEffect(() => {
    const enviarPendientes = () => {
      let cola: string[] = [];
      try {
        cola = JSON.parse(localStorage.getItem("harvey_pendientes") || "[]");
        localStorage.removeItem("harvey_pendientes");
      } catch {}
      if (!cola.length) return;
      // Se juntan en una sola pregunta para no superponer respuestas.
      preguntar(cola.length === 1 ? cola[0] : `Volvió la señal. Mientras no tenía internet le pregunté esto:\n${cola.map((c) => `- ${c}`).join("\n")}`);
    };
    addEventListener("online", enviarPendientes);
    if (navigator.onLine) setTimeout(enviarPendientes, 4000);
    return () => removeEventListener("online", enviarPendientes);
  }, [preguntar]);

  // ---------- Leer un texto en voz alta (sin pasar por Claude) ----------
  const hablarTexto = useCallback(
    async (texto: string) => {
      detenerVoz();
      setFrase(texto);
      agregar({ rol: "assistant", texto });
      if (!vozActiva || conectado?.voz === false) return;
      const cola = new ColaAudios();
      const reproduccion = reproducirEnOrden(() => cola.siguiente(), () => cambiarEstado("hablando"));
      const [frases] = sacarFrases(texto, true, true);
      const pedirAudio = vozDeRespuesta();
      for (const f of frases) cola.agregar(pedirAudio(f));
      cola.cerrar();
      await reproduccion;
      terminarDeHablar(true);
    },
    [cambiarEstado, conectado?.voz, vozActiva, terminarDeHablar],
  );

  const leerResumen = useCallback(async () => {
    detenerVoz();
    cambiarEstado("pensando");
    setFrase("Preparando tu resumen…");
    try {
      const r = await fetch("/api/resumen", { cache: "no-store" });
      const d = await r.json();
      if (!r.ok || !d.texto) throw new Error();
      await hablarTexto(d.texto);
    } catch {
      setFrase("No pude preparar el resumen. Intenta de nuevo en un momento.");
    }
    if (estadoRef.current === "pensando") cambiarEstado("espera");
  }, [cambiarEstado, hablarTexto]);

  // ---------- Micrófono ----------
  const escuchar = useCallback(async (modo: ModoEscucha = "boton") => {
    const seguimiento = modo === "seguimiento";
    await activarAudio().catch(() => {}); // desbloquea el audio en el iPhone (requiere el toque)
    despertador.current?.pausar();
    detenerVoz();
    setParcial("");
    cambiarEstado("escuchando");
    if (!seguimiento) setFrase("Te escucho…");
    else {
      const c = contextoAudio();
      if (c && audioListo()) sonidoActivacion(c, 0.12);
    }

    // Tras decir "Harvey" usamos siempre la grabación (comparte el micrófono del despertador).
    const Nativo = modo !== "boton" ? null : reconocimientoNativo();
    if (Nativo) {
      const sr = new Nativo();
      sr.lang = "es-CL";
      sr.interimResults = true;
      sr.continuous = false;
      let final = "";
      sr.onresult = (e) => {
        let texto = "";
        for (let k = 0; k < e.results.length; k++) {
          texto += e.results[k][0].transcript;
          if (e.results[k].isFinal) final = texto;
        }
        setParcial(texto);
      };
      sr.onerror = () => {};
      sr.onend = () => {
        reconocedor.current = null;
        if (final.trim()) preguntar(final);
        else if (estadoRef.current === "escuchando") {
          cambiarEstado("espera");
          setFrase("No alcancé a escucharte.");
        }
      };
      reconocedor.current = sr;
      nivelRef.current = () => 0.35 + Math.random() * 0.25;
      setEstado("escuchando");
      sr.start();
      return;
    }

    try {
      const g = await grabar(
        modo === "palabra"
          ? { stream: despertador.current?.stream, graciaMs: 700, silencioMs: 1600, esperaInicialMs: 6000 }
          : seguimiento
            ? { stream: despertador.current?.stream, graciaMs: 350, silencioMs: 1600, esperaInicialMs: 1350 } // ~1 s para seguir hablando tras el "tin"
            : { stream: despertador.current?.stream },
      );
      grabacion.current = g;
      nivelRef.current = g.nivel;
      setEstado("escuchando");
      const res = await g.resultado;
      grabacion.current = null;
      if (!res) {
        if (estadoRef.current === "escuchando") {
          cambiarEstado("espera");
          if (!seguimiento) setFrase("No alcancé a escucharte.");
        }
        return;
      }
      cambiarEstado("pensando");
      setFrase("");
      const form = new FormData();
      form.append("audio", res.audio);
      form.append("segundos", String(res.segundos));
      const r = await fetch("/api/oido", { method: "POST", body: form });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.texto) {
        cambiarEstado("espera");
        if (!seguimiento) setFrase(r.status === 503 ? "Aún no tengo oído conectado." : "No te entendí bien. ¿Me lo repites?");
        return;
      }
      setParcial(d.texto);
      preguntar(d.texto);
    } catch {
      cambiarEstado("espera");
      setFrase("Necesito permiso para usar el micrófono.");
    }
  }, [cambiarEstado, preguntar]);

  escucharRef.current = escuchar;
  leerResumenRef.current = leerResumen;

  // ---------- Palabra de activación ----------
  const encenderDespertar = useCallback(async () => {
    if (despertador.current) return;
    setPalabra("cargando");
    try {
      const ctx = await activarAudio();
      despertador.current = await iniciarDespertador(ctx, () => {
        if (estadoRef.current !== "espera") return; // nunca lo interrumpe su propia voz
        const c = contextoAudio();
        if (c && audioListo()) sonidoActivacion(c);
        escucharRef.current("palabra");
      });
      setPalabra("Harvey");
      setDespertarActivo(true);
      setPideToque(!audioListo());
      if (estadoRef.current !== "espera") despertador.current.pausar();
    } catch (e) {
      console.warn("[despertador]", e);
      setPalabra(null);
      setDespertarActivo(false);
      setFrase("No pude activar la escucha. Revisa el permiso del micrófono o la conexión.");
    }
  }, []);

  const apagarDespertar = useCallback(async () => {
    const d = despertador.current;
    despertador.current = null;
    setDespertarActivo(false);
    setPalabra(null);
    d?.detener();
  }, []);

  const cambiarDespertar = async () => {
    const encender = !despertarActivo;
    try {
      localStorage.setItem("harvey_despertar", encender ? "si" : "no");
    } catch {}
    if (encender) {
      await activarAudio().catch(() => {});
      await encenderDespertar();
    } else await apagarDespertar();
  };

  // Al volver a "En espera", Harvey vuelve a quedar atento a su nombre.
  // Mientras habla NO escucha: el micrófono oía su propia voz por el parlante, la confundía con "Harvey" y lo
  // cortaba a mitad de frase. Para interrumpirlo se toca el botón del micrófono.
  useEffect(() => {
    if (estado === "espera") despertador.current?.reanudar();
    else despertador.current?.pausar();
  }, [estado]);

  // Al abrir: retoma la escucha si estaba activa, y el modo ?escuchar=1 (atajo de Siri).
  useEffect(() => {
    let guardado = false;
    try {
      guardado = localStorage.getItem("harvey_despertar") === "si";
    } catch {}
    if (guardado) encenderDespertar();
    const url = new URL(location.href);
    if (url.searchParams.has("escuchar")) {
      url.searchParams.delete("escuchar");
      history.replaceState(null, "", url.pathname);
      setTimeout(() => escucharRef.current(), 400);
      setPideToque(true);
    }
    // Opción "Escuchar al abrir Harvey" (útil con el atajo de Siri que abre la app).
    let escucharAlAbrir = false;
    try {
      escucharAlAbrir = localStorage.getItem("harvey_escuchar_al_abrir") === "si";
    } catch {}
    const abrirEscuchando = () => {
      if (estadoRef.current !== "espera") return;
      setPideToque(!audioListo());
      setTimeout(() => escucharRef.current(), 400);
    };
    if (escucharAlAbrir && !url.searchParams.has("escuchar") && !url.searchParams.has("resumen")) abrirEscuchando();
    let ocultoDesde = 0;
    const alCambiarVisibilidad = () => {
      if (document.visibilityState === "hidden") ocultoDesde = Date.now();
      else if (ocultoDesde && Date.now() - ocultoDesde > 3000) {
        let activo = false;
        try {
          activo = localStorage.getItem("harvey_escuchar_al_abrir") === "si";
        } catch {}
        if (activo) abrirEscuchando();
      }
    };
    document.addEventListener("visibilitychange", alCambiarVisibilidad);
    // ?videos=1: viene del aviso "Su video está listo".
    if (url.searchParams.has("videos")) {
      url.searchParams.delete("videos");
      history.replaceState(null, "", url.pathname);
      setPanelVideos(true);
    }
    // ?ventas=1: viene del aviso "Nuevo pedido".
    if (url.searchParams.has("ventas")) {
      url.searchParams.delete("ventas");
      history.replaceState(null, "", url.pathname);
      setFrase("Nuevo pedido, Tomás. Pregúntame «¿cómo van las ventas?» si quieres el detalle.");
    }
    // ?resumen=1: viene del aviso "Su resumen está listo".
    if (url.searchParams.has("resumen")) {
      url.searchParams.delete("resumen");
      history.replaceState(null, "", url.pathname);
      setTimeout(() => leerResumenRef.current(), 300);
      setPideToque(!audioListo());
    }
    return () => {
      document.removeEventListener("visibilitychange", alCambiarVisibilidad);
      despertador.current?.detener();
      despertador.current = null;
    };
  }, [encenderDespertar]);

  const desbloquearSonido = async () => {
    await activarAudio().catch(() => {});
    setPideToque(!audioListo());
  };

  // ---------- Avisos (Web Push) ----------
  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setAvisos("no-soportado");
        return;
      }
      if (Notification.permission === "denied") return setAvisos("bloqueado");
      const reg = await navigator.serviceWorker.ready;
      setAvisos((await reg.pushManager.getSubscription()) ? "si" : "no");
    })().catch(() => {});
  }, []);

  const cambiarAvisos = async () => {
    setMensajeAjustes("");
    try {
      const reg = await navigator.serviceWorker.ready;
      const actual = await reg.pushManager.getSubscription();
      if (actual) {
        await fetch("/api/push", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: actual.endpoint }),
        });
        await actual.unsubscribe();
        setAvisos("no");
        return;
      }
      const permiso = await Notification.requestPermission();
      if (permiso !== "granted") {
        setAvisos(permiso === "denied" ? "bloqueado" : "no");
        return;
      }
      const r = await fetch("/api/push");
      const { publicKey } = await r.json();
      if (!publicKey) throw new Error("sin clave");
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: base64AUint8(publicKey),
      });
      const g = await fetch("/api/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      });
      if (!g.ok) throw new Error("no guardó");
      setAvisos("si");
      setMensajeAjustes("Listo. Le llegará un aviso de prueba.");
    } catch {
      setMensajeAjustes("No pude activar los avisos en este dispositivo.");
    }
  };

  const tocarMicrofono = () => {
    const e = estadoRef.current;
    if (e === "escuchando") {
      grabacion.current?.detener();
      reconocedor.current?.stop();
      return;
    }
    if (e === "hablando" || e === "pensando") {
      detenerVoz();
      cambiarEstado("espera");
      return;
    }
    escuchar();
  };

  const enviarTexto = async (ev: React.FormEvent) => {
    setFoco({ id: "chat", t: Date.now() });
    ev.preventDefault();
    const t = texto;
    const a = adjuntos;
    setTexto("");
    setAdjuntos([]);
    await activarAudio();
    preguntar(t, a);
  };

  const accesoRapido = async (t: string) => {
    setFoco({ id: "herramientas", t: Date.now() });
    await activarAudio();
    if (t === ACCESOS[0].texto) leerResumen();
    else preguntar(t);
  };

  const cambiarSeguir = () => {
    const v = !seguir;
    setSeguir(v);
    seguirRef.current = v;
    try {
      localStorage.setItem("harvey_seguir", v ? "si" : "no");
    } catch {}
  };

  const cambiarAlAbrir = () => {
    const v = !alAbrir;
    setAlAbrir(v);
    try {
      localStorage.setItem("harvey_escuchar_al_abrir", v ? "si" : "no");
    } catch {}
  };

  const cambiarVoz = () => {
    const v = !vozActiva;
    setVozActiva(v);
    try {
      localStorage.setItem("harvey_voz", v ? "si" : "no");
    } catch {}
    if (!v) detenerVoz();
  };

  const nivelActual = useCallback(() => nivelRef.current(), []);
  const etiquetaMic =
    estado === "escuchando" ? "Terminar de hablar" : estado === "espera" ? "Hablar con Harvey" : "Detener a Harvey";

  const [conexiones, setConexiones] = useState(false);
  const [automatico, setAutomatico] = useState(false);
  const activa = useSeccionActiva(["inicio", "chat", "herramientas", "datos"]);
  const nombreCorto = "Tomás";

  const cerrarVentanas = () => {
    setAjustes(false);
    setContenido(false);
    setPanelVideos(false);
    setConexiones(false);
    setAutomatico(false);
  };
  const ir = (d: Destino) => {
    const mirarA: Record<Destino, string> = { inicio: "inicio", chat: "chat", herramientas: "herramientas", datos: "datos", contenido: "herramientas", videos: "herramientas", conexiones: "barra", automatizaciones: "barra", ajustes: "barra" };
    setFoco({ id: mirarA[d], t: Date.now() });
    cerrarVentanas();
    if (d === "contenido") return setContenido(true);
    if (d === "videos") return setPanelVideos(true);
    if (d === "conexiones") return setConexiones(true);
    if (d === "automatizaciones") return setAutomatico(true);
    if (d === "ajustes") return setAjustes(true);
    const el = document.getElementById(d);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (d === "chat") setTimeout(() => document.getElementById("texto")?.focus({ preventScroll: true }), 450);
  };
  const ventanaAbierta: Destino | null = ajustes
    ? "ajustes"
    : contenido
      ? "contenido"
      : panelVideos
        ? "videos"
        : conexiones
          ? "conexiones"
          : automatico
            ? "automatizaciones"
            : null;

  const ocupado: false | "pensando" | "ejecutando" = accion === "ejecutando" ? "ejecutando" : estado === "pensando" ? "pensando" : false;

  const HERRAMIENTAS: Herramienta[] = [
    { etiqueta: "Resumen", icono: "resumen", nota: "Le leo su día", accion: () => accesoRapido(ACCESOS[0].texto) },
    { etiqueta: "Correos", icono: "correo", nota: correosNoLeidos != null ? `${correosNoLeidos} importantes sin leer` : "Gmail, solo lectura", accion: () => accesoRapido(ACCESOS[2].texto) },
    { etiqueta: "Ventas", icono: "ventas", nota: ventas ? `${ventas.pedidosHoy} pedidos hoy` : "Shopify · Casa Brisa", accion: () => accesoRapido(ACCESOS[1].texto) },
    { etiqueta: "Contenido", icono: "contenido", nota: borradores.length ? `${borradores.length} borradores` : "Posts para redes", accion: () => ir("contenido") },
    { etiqueta: "Videos", icono: "video", nota: "Taller de edición", accion: () => ir("videos") },
    { etiqueta: "Farero", icono: "redes", nota: "Reels y seguidores", accion: () => accesoRapido("Harvey, ¿cómo va el Farero?") },
  ];
  const ATAJOS: Atajo[] = [
    { titulo: "Correos importantes", sub: "Lo que no puede esperar", icono: "correo", accion: () => accesoRapido("Harvey, ¿qué correos importantes tengo?") },
    { titulo: "Ideas para redes", sub: "Posts listos para publicar", icono: "contenido", accion: () => accesoRapido("Harvey, hazme 3 posts para Casa Brisa.") },
    { titulo: "¿Cómo van los anuncios?", sub: "Gasto y ventas de ayer", icono: "anuncio", accion: () => accesoRapido("Harvey, ¿cómo le fue al anuncio de ayer?") },
    { titulo: "Mis seguidores", sub: "Facebook e Instagram", icono: "redes", accion: () => accesoRapido("Harvey, ¿cómo van mis redes?") },
  ];

  return (
    <main className={`hx-app e-${accion ?? estado}`}>
      <Escena />
      {pideToque && (
        <button type="button" className="hx-aviso-sonido" onClick={desbloquearSonido}>
          <Icono nombre="aviso" tam={18} /> Toca aquí para activar el sonido de Harvey
        </button>
      )}

      <NavLateral activa={activa} abierta={ventanaAbierta} alIr={ir} />

      <div className="hx-marco">
        <BarraSuperior
          saludo={cabecera.saludo}
          nombre={nombreCorto}
          fecha={cabecera.fecha}
          gasto={gasto}
          conectado={conectado}
          avisos={avisos}
          correosNoLeidos={correosNoLeidos}
          alConexiones={() => ir("conexiones")}
          alAjustes={() => ir("ajustes")}
        />

        <div className="hx-grilla">
          <div className="hx-col-centro">
            <Escenario
              estado={estado}
              accion={accion}
              actividad={actividad}
              nivel={nivelActual}
              frase={frase}
              parcial={parcial}
              palabra={palabra}
              despertarActivo={despertarActivo}
              etiquetaMic={etiquetaMic}
              alMic={tocarMicrofono}
              foco={foco}
              exito={exito}
              aviso={aviso}
            />
            <Herramientas herramientas={HERRAMIENTAS} atajos={ATAJOS} ocupado={Boolean(ocupado)} orden={3} />
          </div>

          <div className="hx-col-chat">
            <Chat
              mensajes={mensajes}
              refLista={conversacion}
              texto={texto}
              setTexto={setTexto}
              alEnviar={enviarTexto}
              adjuntos={adjuntos}
              setAdjuntos={setAdjuntos}
              alRepetir={(t) => {
                accesoRapido(t);
                setFoco({ id: "chat", t: Date.now() + 1 });
              }}
              ocupado={ocupado}
              actividad={actividad}
              orden={2}
            />
          </div>

          <div className="hx-col-datos">
            <PanelContexto
              clima={clima}
              ventas={ventas}
              gasto={gasto}
              redes={redes}
              anuncios={anuncios}
              borradores={borradores}
              alContenido={() => ir("contenido")}
              alVideos={() => ir("videos")}
              orden={1}
            />
          </div>
        </div>
      </div>

      <NavMovil activa={ventanaAbierta ?? activa} estadoMic={accion ?? estado} etiquetaMic={etiquetaMic} alMic={tocarMicrofono} alIr={ir} />

      {contenido && <PanelContenido alCerrar={() => setContenido(false)} />}
      {panelVideos && <PanelVideos alCerrar={() => setPanelVideos(false)} />}
      {conexiones && <VentanaConexiones conectado={conectado} avisos={avisos} alCerrar={() => setConexiones(false)} alAjustes={() => ir("ajustes")} />}
      {automatico && (
        <VentanaAutomatizaciones
          conectado={conectado}
          avisos={avisos}
          alCerrar={() => setAutomatico(false)}
          alResumen={() => {
            setAutomatico(false);
            accesoRapido(ACCESOS[0].texto);
          }}
        />
      )}
      {ajustes && (
        <VentanaAjustes
          alCerrar={() => setAjustes(false)}
          vozActiva={vozActiva}
          cambiarVoz={cambiarVoz}
          seguir={seguir}
          cambiarSeguir={cambiarSeguir}
          alAbrir={alAbrir}
          cambiarAlAbrir={cambiarAlAbrir}
          despertarActivo={despertarActivo}
          cambiarDespertar={cambiarDespertar}
          avisos={avisos}
          cambiarAvisos={cambiarAvisos}
          mensaje={mensajeAjustes}
          gasto={gasto}
          alConexiones={() => ir("conexiones")}
        />
      )}
    </main>
  );
}

// Cola de audios: el reproductor espera aquí hasta que llegue la próxima frase.
class ColaAudios {
  private items: Promise<AudioAlineado | null>[] = [];
  private i = 0;
  private cerrada = false;
  private despertar: (() => void) | null = null;

  agregar(p: Promise<AudioAlineado | null>) {
    this.items.push(p);
    this.despertar?.();
  }
  cerrar() {
    this.cerrada = true;
    this.despertar?.();
  }
  siguiente(): Promise<AudioAlineado | null> | null {
    if (this.i >= this.items.length && this.cerrada) return null;
    return (async () => {
      while (this.i >= this.items.length && !this.cerrada) {
        await new Promise<void>((r) => (this.despertar = r));
        this.despertar = null;
      }
      return this.i < this.items.length ? this.items[this.i++] : null;
    })();
  }
}
