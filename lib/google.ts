import "server-only";
// Calendar, Tasks, Contactos, Drive y borradores de Gmail, a través del mismo Apps Script (google/Codigo.js).
import { llamar } from "./gmail";
import { formatoChile } from "./agenda";

export type Evento = { id: string; titulo: string; inicio: string; fin: string; todoElDia: boolean; lugar: string };
export type Tarea = { id: string; lista: string; titulo: string; vence: string; notas: string };

export const eventos = async (desde: string, hasta: string) => (await llamar<{ eventos: Evento[] }>({ accion: "eventos", desde, hasta })).eventos;
export const crearEvento = async (d: { titulo: string; inicio: string; fin?: string; todoElDia?: boolean; lugar?: string; descripcion?: string }) =>
  (await llamar<{ evento: { id: string; titulo: string; inicio: string } }>({ accion: "crear_evento", ...d })).evento;
export const tareas = async () => (await llamar<{ tareas: Tarea[] }>({ accion: "tareas" })).tareas;
export const crearTarea = async (titulo: string, fecha?: string | null, notas?: string) =>
  (await llamar<{ tarea: { id: string; titulo: string } }>({ accion: "crear_tarea", titulo, fecha, notas })).tarea;
export const completarTarea = async (lista: string, id: string) => (await llamar<{ ok: boolean }>({ accion: "completar_tarea", lista, id })).ok;
export const contactos = async (q: string) =>
  (await llamar<{ contactos: { nombre: string; telefonos: string[]; correos: string[] }[] }>({ accion: "contactos", q })).contactos;
export const buscarArchivos = async (q: string) =>
  (await llamar<{ archivos: { id: string; nombre: string; tipo: string; modificado: string }[] }>({ accion: "buscar_archivos", q })).archivos;
export const leerArchivo = async (id: string) =>
  (await llamar<{ archivo: { id: string; nombre: string; tipo: string; texto: string } }>({ accion: "leer_archivo", id })).archivo;
export const crearBorrador = async (d: { para: string; asunto: string; cuerpo: string; hilo?: string | null }) =>
  (await llamar<{ borrador: { id: string; para: string; asunto: string } }>({ accion: "crear_borrador", ...d })).borrador;
export const enviarBorrador = async (id: string) => (await llamar<{ enviado: { id: string } }>({ accion: "enviar_borrador", id })).enviado;

export function eventosComoTexto(lista: Evento[]): string {
  if (!lista.length) return "(no hay eventos en ese periodo)";
  return lista
    .map((e) => `- ${e.todoElDia ? formatoChile(e.inicio).replace(/,? \d{1,2}:\d{2}.*$/, "") + " (todo el día)" : formatoChile(e.inicio)}: ${e.titulo}${e.lugar ? ` · ${e.lugar}` : ""}`)
    .join("\n");
}

/** Si Google responde que falta un permiso, se explica en simple. */
export function errorGoogle(e: unknown): string {
  const m = (e as Error).message || String(e);
  if (/permission|permiso|insufficient|authoriz|autoriz|scope/i.test(m))
    return "Falta aprobar el permiso nuevo de Google (Calendar, Tasks, Contactos o Drive). Dile que lo apruebe en el editor del script «Harvey - lector de Gmail» (botón Ejecutar → Revisar permisos → Permitir).";
  return `Google respondió con un error: ${m}`;
}
