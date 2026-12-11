import "server-only";
// Recordatorios (con aviso al celular) y listas (compras, pendientes, ideas) de Tomás.
// Se guardan como JSON en `ajustes` (claves "recordatorios" y "listas"), sin tablas nuevas.
import { guardarAjuste, leerAjuste } from "./db";

export type Recordatorio = { id: number; texto: string; cuando: string; avisado: boolean; creado: string };

const TZ = "America/Santiago";

/** Convierte "2026-11-20T09:30" (hora de Chile) a un instante real (ISO UTC), respetando el horario de verano. */
export function horaChileAInstante(local: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(local.trim());
  if (!m) {
    const d = new Date(local);
    if (Number.isNaN(d.getTime())) throw new Error("fecha inválida");
    return d.toISOString();
  }
  const [, a, mes, d, h, mi] = m.map(Number);
  const supuesto = Date.UTC(a, mes - 1, d, h, mi);
  const desfase = (t: number) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
        .formatToParts(new Date(t))
        .map((x) => [x.type, x.value]),
    );
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - t;
  };
  let t = supuesto - desfase(supuesto);
  t = supuesto - desfase(t); // segunda pasada por si cae justo en el cambio de hora
  return new Date(t).toISOString();
}

export const formatoChile = (iso: string) =>
  new Intl.DateTimeFormat("es-CL", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(new Date(iso));

async function leerJSON<T>(clave: string, vacio: T): Promise<T> {
  const v = await leerAjuste(clave).catch(() => null);
  try {
    return v ? (JSON.parse(v) as T) : vacio;
  } catch {
    return vacio;
  }
}

// ---------- Recordatorios ----------
export async function recordatorios(): Promise<Recordatorio[]> {
  return leerJSON<Recordatorio[]>("recordatorios", []);
}

export async function crearRecordatorio(texto: string, cuandoLocal: string): Promise<Recordatorio> {
  const cuando = horaChileAInstante(cuandoLocal);
  const lista = await recordatorios();
  const r: Recordatorio = {
    id: Math.max(0, ...lista.map((x) => x.id)) + 1,
    texto: texto.trim().slice(0, 200),
    cuando,
    avisado: false,
    creado: new Date().toISOString(),
  };
  // Se conservan los pendientes y los avisados de los últimos 7 días.
  const vigentes = lista.filter((x) => !x.avisado || Date.now() - new Date(x.cuando).getTime() < 7 * 86400000);
  if (!(await guardarAjuste("recordatorios", JSON.stringify([...vigentes, r])))) throw new Error("no se pudo guardar");
  return r;
}

export async function borrarRecordatorio(id: number): Promise<boolean> {
  const lista = await recordatorios();
  const resto = lista.filter((x) => x.id !== id);
  if (resto.length === lista.length) return false;
  return guardarAjuste("recordatorios", JSON.stringify(resto));
}

/** Para el reloj: los que ya vencieron y no se avisaron (y los marca). */
export async function recordatoriosVencidos(): Promise<Recordatorio[]> {
  const lista = await recordatorios();
  const ahora = Date.now();
  const vencidos = lista.filter((x) => !x.avisado && new Date(x.cuando).getTime() <= ahora + 30000);
  if (!vencidos.length) return [];
  const ids = new Set(vencidos.map((x) => x.id));
  await guardarAjuste("recordatorios", JSON.stringify(lista.map((x) => (ids.has(x.id) ? { ...x, avisado: true } : x))));
  return vencidos;
}

export function recordatoriosComoTexto(lista: Recordatorio[]): string {
  const pendientes = lista.filter((x) => !x.avisado).sort((a, b) => a.cuando.localeCompare(b.cuando));
  return pendientes.length ? pendientes.map((x) => `- #${x.id} ${formatoChile(x.cuando)}: ${x.texto}`).join("\n") : "(no hay recordatorios pendientes)";
}

// ---------- Listas ----------
export type Listas = Record<string, string[]>;
const normal = (s: string) => s.trim().toLowerCase();

export async function listas(): Promise<Listas> {
  return leerJSON<Listas>("listas", {});
}

export async function agregarALista(nombre: string, items: string[]): Promise<string[]> {
  const todas = await listas();
  const clave = normal(nombre) || "pendientes";
  const actual = todas[clave] ?? [];
  for (const i of items.map((x) => x.trim().slice(0, 120)).filter(Boolean)) if (!actual.some((x) => normal(x) === normal(i))) actual.push(i);
  todas[clave] = actual.slice(-100);
  await guardarAjuste("listas", JSON.stringify(todas));
  return todas[clave];
}

export async function quitarDeLista(nombre: string, items: string[] | null): Promise<string[]> {
  const todas = await listas();
  const clave = normal(nombre);
  if (!todas[clave]) return [];
  if (!items) delete todas[clave];
  else todas[clave] = todas[clave].filter((x) => !items.some((i) => normal(x).includes(normal(i))));
  await guardarAjuste("listas", JSON.stringify(todas));
  return todas[clave] ?? [];
}

export function listasComoTexto(todas: Listas, nombre?: string | null): string {
  const claves = nombre ? [normal(nombre)] : Object.keys(todas);
  const partes = claves.filter((k) => todas[k]?.length).map((k) => `${k}: ${todas[k].join(", ")}`);
  return partes.length ? partes.join("\n") : nombre ? `(la lista «${nombre}» está vacía)` : "(no hay listas)";
}
