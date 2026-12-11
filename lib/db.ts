import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Si Supabase aún no está configurado, Harvey funciona igual pero sin memoria.
let cliente: SupabaseClient | null | undefined;
function db(): SupabaseClient | null {
  if (cliente !== undefined) return cliente;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  cliente = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
  return cliente;
}

export type Mensaje = { rol: "user" | "assistant"; texto: string; creado?: string };

export async function guardarMensaje(rol: Mensaje["rol"], texto: string): Promise<void> {
  const d = db();
  if (!d) return;
  const { error } = await d.from("mensajes").insert({ rol, texto });
  if (error) console.error("[db] guardarMensaje:", error.message);
}

export async function ultimosMensajes(n = 20): Promise<Mensaje[]> {
  const d = db();
  if (!d) return [];
  const { data, error } = await d
    .from("mensajes")
    .select("rol, texto, creado")
    .order("creado", { ascending: false })
    .limit(n);
  if (error) {
    console.error("[db] ultimosMensajes:", error.message);
    return [];
  }
  return (data ?? []).reverse() as Mensaje[];
}

export async function registrarUso(
  servicio: "claude" | "elevenlabs_voz" | "elevenlabs_oido" | "edge_voz" | "groq_oido",
  cantidad: number,
  costoUsd: number,
): Promise<void> {
  const d = db();
  if (!d) return;
  const { error } = await d.from("uso").insert({ servicio, cantidad, costo_usd: costoUsd });
  if (error) console.error("[db] registrarUso:", error.message);
}

// ---------- Ajustes (clave/valor) ----------
export async function leerAjuste(clave: string): Promise<string | null> {
  const d = db();
  if (!d) return null;
  const { data, error } = await d.from("ajustes").select("valor").eq("clave", clave).maybeSingle();
  if (error) console.error("[db] leerAjuste:", error.message);
  return (data?.valor as string | undefined) ?? null;
}

export async function guardarAjuste(clave: string, valor: string): Promise<boolean> {
  const d = db();
  if (!d) return false;
  const { error } = await d.from("ajustes").upsert({ clave, valor, actualizado: new Date().toISOString() });
  if (error) console.error("[db] guardarAjuste:", error.message);
  return !error;
}

// ---------- Resúmenes diarios ----------
export async function resumenDe(fecha: string): Promise<{ texto: string; creado: string } | null> {
  const d = db();
  if (!d) return null;
  const { data, error } = await d.from("resumenes").select("texto, creado").eq("fecha", fecha).maybeSingle();
  if (error) console.error("[db] resumenDe:", error.message);
  return data ?? null;
}

export async function guardarResumen(fecha: string, texto: string): Promise<void> {
  const d = db();
  if (!d) return;
  const { error } = await d.from("resumenes").upsert({ fecha, texto, creado: new Date().toISOString() });
  if (error) console.error("[db] guardarResumen:", error.message);
}

// ---------- Pedidos de Shopify (llegan por webhook) ----------
export type PedidoGuardado = {
  id: string;
  tienda: string;
  nombre: string;
  total: number;
  moneda: string;
  productos: string;
  creado: string;
};

/** Guarda el pedido. Devuelve true si es nuevo (false si ya estaba). */
export async function guardarPedido(p: PedidoGuardado): Promise<boolean> {
  const d = db();
  if (!d) return true;
  const { data, error } = await d.from("pedidos").upsert(p, { onConflict: "id", ignoreDuplicates: true }).select("id");
  if (error) {
    console.error("[db] guardarPedido:", error.message);
    return true;
  }
  return (data ?? []).length > 0;
}

// ---------- Borradores de contenido (Fase 6) ----------
export type Borrador = {
  id: number;
  creado: string;
  marca: string;
  red: string;
  texto: string;
  idea_imagen: string;
  hashtags: string;
  horario: string;
  estado: "borrador" | "publicado" | "descartado";
  publicado_id: string | null;
  publicado_en: string | null;
};
export type BorradorNuevo = Pick<Borrador, "marca" | "red" | "texto" | "idea_imagen" | "hashtags" | "horario">;

export async function guardarBorradores(lista: BorradorNuevo[]): Promise<Borrador[]> {
  const d = db();
  if (!d) throw new Error("La memoria (Supabase) no está conectada");
  const { data, error } = await d.from("borradores").insert(lista).select("*");
  if (error) throw new Error(error.message);
  return (data ?? []) as Borrador[];
}

export async function listarBorradores(estado: Borrador["estado"] | "todos" = "borrador", n = 30): Promise<Borrador[]> {
  const d = db();
  if (!d) return [];
  let q = d.from("borradores").select("*").order("creado", { ascending: false }).limit(n);
  if (estado !== "todos") q = q.eq("estado", estado);
  const { data, error } = await q;
  if (error) console.error("[db] listarBorradores:", error.message);
  return (data ?? []) as Borrador[];
}

export async function borradorPorId(id: number): Promise<Borrador | null> {
  const d = db();
  if (!d) return null;
  const { data } = await d.from("borradores").select("*").eq("id", id).maybeSingle();
  return (data as Borrador | null) ?? null;
}

export async function actualizarBorrador(id: number, cambios: Partial<Borrador>): Promise<void> {
  const d = db();
  if (!d) return;
  const { error } = await d.from("borradores").update(cambios).eq("id", id);
  if (error) throw new Error(error.message);
}

// ---------- Suscripciones a avisos (Web Push) ----------
export type SuscripcionPush = { endpoint: string; keys: { p256dh: string; auth: string } };

export async function guardarSuscripcion(s: SuscripcionPush): Promise<boolean> {
  const d = db();
  if (!d) return false;
  const { error } = await d.from("push_suscripciones").upsert({ endpoint: s.endpoint, datos: s });
  if (error) console.error("[db] guardarSuscripcion:", error.message);
  return !error;
}

export async function borrarSuscripcion(endpoint: string): Promise<void> {
  const d = db();
  if (!d) return;
  await d.from("push_suscripciones").delete().eq("endpoint", endpoint);
}

export async function suscripciones(): Promise<SuscripcionPush[]> {
  const d = db();
  if (!d) return [];
  const { data, error } = await d.from("push_suscripciones").select("datos");
  if (error) console.error("[db] suscripciones:", error.message);
  return (data ?? []).map((f) => f.datos as SuscripcionPush);
}

export type GastoMes = {
  claudeUsd: number;
  caracteresVoz: number;
  segundosOido: number;
  configurado: boolean;
};

export async function gastoDelMes(): Promise<GastoMes> {
  const d = db();
  const vacio = { claudeUsd: 0, caracteresVoz: 0, segundosOido: 0, configurado: false };
  if (!d) return vacio;
  // Inicio del mes en hora de Chile.
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date());
  const inicio = new Date(`${hoy.slice(0, 7)}-01T00:00:00-04:00`).toISOString();
  const { data, error } = await d
    .from("uso")
    .select("servicio, cantidad, costo_usd")
    .gte("creado", inicio);
  if (error) {
    console.error("[db] gastoDelMes:", error.message);
    return vacio;
  }
  const r = { ...vacio, configurado: true };
  for (const fila of data ?? []) {
    if (fila.servicio === "claude") r.claudeUsd += Number(fila.costo_usd);
    if (fila.servicio === "elevenlabs_voz") r.caracteresVoz += Number(fila.cantidad);
    if (fila.servicio === "elevenlabs_oido") r.segundosOido += Number(fila.cantidad);
  }
  return r;
}
