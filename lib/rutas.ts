import "server-only";

// Rutas en auto sin clave: Nominatim (OpenStreetMap) para encontrar lugares y OSRM para la ruta.
// Ambos son servicios públicos gratis: no incluyen tráfico en vivo, así que Harvey suma un margen.
const AGENTE = "Harvey-asistente-personal/1.0";

type Punto = { nombre: string; lat: number; lon: number };

// Lugares frecuentes (se reconocen por palabras clave antes de buscar en el mapa).
const CONOCIDOS: { claves: RegExp; punto: Punto }[] = [
  { claves: /aeropuerto.*(santiago|scl|pudahuel|merino)|^scl$|(santiago|pudahuel).*aeropuerto/i, punto: { nombre: "Aeropuerto de Santiago (SCL)", lat: -33.393, lon: -70.7858 } },
  // «Casa»: configúrala en .env (HARVEY_CASA_CIUDAD, HARVEY_CASA_LAT, HARVEY_CASA_LON).
  {
    claves: /^(casa|mi casa|la casa|hogar)$/i,
    punto: {
      nombre: `su casa (${process.env.HARVEY_CASA_CIUDAD || "Puerto Albatros"})`,
      lat: Number(process.env.HARVEY_CASA_LAT ?? "0"),
      lon: Number(process.env.HARVEY_CASA_LON ?? "0"),
    },
  },
];

async function ubicar(lugar: string): Promise<Punto> {
  const texto = lugar.trim();
  const conocido = CONOCIDOS.find((c) => c.claves.test(texto));
  if (conocido) return conocido.punto;
  const u = new URL("https://nominatim.openstreetmap.org/search");
  u.search = new URLSearchParams({ q: texto, countrycodes: "cl", format: "jsonv2", limit: "1", "accept-language": "es" }).toString();
  const r = await fetch(u, { headers: { "User-Agent": AGENTE }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`El buscador de mapas respondió ${r.status}`);
  const d = (await r.json()) as { lat: string; lon: string; display_name: string }[];
  if (!d[0]) throw new Error(`No encontré «${texto}» en el mapa`);
  return { nombre: d[0].display_name.split(",").slice(0, 3).join(","), lat: Number(d[0].lat), lon: Number(d[0].lon) };
}

export type Ruta = { origen: string; destino: string; km: number; minutos: number };

export async function calcularRuta(origen: string, destino: string): Promise<Ruta> {
  const a = await ubicar(origen);
  const b = await ubicar(destino);
  const u = `https://router.project-osrm.org/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=false`;
  const r = await fetch(u, { headers: { "User-Agent": AGENTE }, signal: AbortSignal.timeout(10000) });
  const d = (await r.json().catch(() => null)) as { code?: string; routes?: { distance: number; duration: number }[] } | null;
  if (!r.ok || d?.code !== "Ok" || !d.routes?.[0]) throw new Error("No pude calcular la ruta en auto");
  return { origen: a.nombre, destino: b.nombre, km: Math.round(d.routes[0].distance / 100) / 10, minutos: Math.round(d.routes[0].duration / 60) };
}

export function rutaComoTexto(r: Ruta): string {
  const h = Math.floor(r.minutos / 60);
  const m = r.minutos % 60;
  const tiempo = h ? `${h} h ${m} min` : `${m} min`;
  return [
    `Ruta en auto de ${r.origen} a ${r.destino}: ${r.km} km, unos ${tiempo} sin tráfico.`,
    "Este cálculo no incluye tráfico en vivo: en hora punta (7–10 y 17–20 h) o viernes/domingo en la tarde suma 20–40 %.",
    "Para vuelos nacionales conviene estar en el aeropuerto 1 h 30 antes (2 h si despacha maleta en temporada alta).",
  ].join("\n");
}
