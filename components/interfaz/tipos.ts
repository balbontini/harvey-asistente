export type Mensaje = { rol: "user" | "assistant"; texto: string };
export type Gasto = { claudeUsd: number; caracteresVoz: number; segundosOido: number; configurado: boolean };
export type Ventas = {
  porDia?: number[];
  pedidosHoy: number;
  ventasHoy: number;
  pedidosSemana: number;
  ventasSemana: number;
  moneda: string;
  masVendidos: { titulo: string; cantidad: number }[];
};
export type Red = {
  nombre: string;
  facebook: { seguidores: number | null; alcanceAyer?: number | null; interaccionesAyer?: number | null };
  instagram: { usuario: string; seguidores: number | null; alcanceAyer: number | null; interaccionesAyer?: number | null } | null;
};
export type Campana = { campana: string; gasto: number; moneda: string; compras: number; ctr?: number; cpc?: number; clics?: number };
export type Clima = { ciudad: string; temp: number; codigo: number; descripcion: string; dias: { dia: string; max: number; min: number; codigo: number }[] };
export type Conectado = { cerebro: boolean; voz: boolean; memoria: boolean; gmail?: boolean; avisos?: boolean; shopify?: boolean; meta?: boolean };
export type Avisos = "no" | "si" | "bloqueado" | "no-soportado";

export const clp = (n: number, m = "CLP") =>
  new Intl.NumberFormat("es-CL", { style: "currency", currency: m, maximumFractionDigits: 0 }).format(n);
export const miles = (n: number | null | undefined) => (n == null ? "—" : new Intl.NumberFormat("es-CL").format(n));

// Herramientas del servidor → texto para el indicador de actividad.
export const ACTIVIDAD: Record<string, string> = {
  buscar_correos: "Revisando Gmail",
  leer_correo: "Leyendo un correo",
  resumen_de_hoy: "Armando tu resumen",
  consultar_youtube: "Revisando YouTube",
  reporte_farero: "Armando el reporte del Farero",
  ver_informes: "Leyendo los informes",
  ver_reels: "Revisando los Reels programados",
  programar_reel: "Programando el Reel",
  cambiar_reel: "Cambiando el Reel",
  consultar_ventas: "Consultando Shopify",
  buscar_pedidos: "Buscando pedidos en Shopify",
  ver_productos_tienda: "Revisando productos de la tienda",
  consultar_redes: "Revisando Facebook",
  consultar_anuncios: "Revisando anuncios de Meta",
  guardar_borradores: "Guardando borradores",
  ver_borradores: "Revisando sus borradores",
  publicar_borrador: "Publicando en Facebook",
  estado_videos: "Revisando el taller de video",
  buscar_web: "Buscando en internet",
  crear_recordatorio: "Anotando el recordatorio",
  ver_recordatorios: "Revisando sus recordatorios",
  lista_agregar: "Anotando en la lista",
  lista_ver: "Revisando la lista",
  consultar_indicadores: "Mirando el dólar y la UF",
  consultar_gastos: "Revisando sus gastos",
  recordar: "Anotándolo en la memoria",
};
