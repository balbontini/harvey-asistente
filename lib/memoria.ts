// Memoria permanente de Harvey: datos que Tomás le cuenta y que deben durar entre conversaciones.
// Se guardan como JSON en la tabla `ajustes` (clave "memoria"), sin tablas nuevas.
import { guardarAjuste, leerAjuste } from "./db";

export type Recuerdo = { id: number; dato: string; creado: string };

const CLAVE = "memoria";
const MAXIMO = 120;

export async function listarMemoria(): Promise<Recuerdo[]> {
  const v = await leerAjuste(CLAVE).catch(() => null);
  if (!v) return [];
  try {
    const l = JSON.parse(v) as Recuerdo[];
    return Array.isArray(l) ? l.filter((r) => r && typeof r.dato === "string") : [];
  } catch {
    return [];
  }
}

async function guardar(lista: Recuerdo[]): Promise<boolean> {
  return guardarAjuste(CLAVE, JSON.stringify(lista.slice(-MAXIMO)));
}

/** Agrega un recuerdo. Si `reemplaza` trae el id de uno anterior (un dato corregido), lo sustituye. */
export async function recordar(dato: string, reemplaza?: number | null): Promise<Recuerdo> {
  const limpio = dato.replace(/\s+/g, " ").trim().slice(0, 300);
  if (!limpio) throw new Error("dato vacío");
  const lista = await listarMemoria();
  const sinViejo = reemplaza ? lista.filter((r) => r.id !== reemplaza) : lista;
  const repetido = sinViejo.find((r) => r.dato.toLowerCase() === limpio.toLowerCase());
  if (repetido) return repetido;
  const nuevo: Recuerdo = { id: Math.max(0, ...lista.map((r) => r.id)) + 1, dato: limpio, creado: new Date().toISOString() };
  if (!(await guardar([...sinViejo, nuevo]))) throw new Error("no se pudo guardar (memoria no conectada)");
  return nuevo;
}

export async function olvidar(id: number): Promise<boolean> {
  const lista = await listarMemoria();
  const resto = lista.filter((r) => r.id !== id);
  if (resto.length === lista.length) return false;
  return guardar(resto);
}

/** Texto para el prompt de Harvey. */
export function memoriaComoTexto(lista: Recuerdo[]): string {
  return lista.map((r) => `- [#${r.id}] ${r.dato}`).join("\n");
}
