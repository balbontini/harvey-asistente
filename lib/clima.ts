import "server-only";

// Clima con Open-Meteo (gratis, sin clave) para la ciudad de «casa» configurada en .env.
const LUGARES = {
  // Ubicación de «casa»: configúrala en .env (HARVEY_CASA_CIUDAD, HARVEY_CASA_LAT, HARVEY_CASA_LON).
  casa: { ciudad: process.env.HARVEY_CASA_CIUDAD || "Puerto Albatros", lat: Number(process.env.HARVEY_CASA_LAT ?? "0"), lon: Number(process.env.HARVEY_CASA_LON ?? "0") },
  faena: { ciudad: "Pueblo Salitre", lat: 0, lon: 0 },
};

export type Clima = {
  ciudad: string;
  temp: number;
  codigo: number;
  descripcion: string;
  dias: { dia: string; max: number; min: number; codigo: number }[];
};

export function descripcionClima(c: number): string {
  if (c === 0) return "Despejado";
  if (c <= 2) return "Parcialmente nublado";
  if (c === 3) return "Nublado";
  if (c <= 48) return "Neblina";
  if (c <= 57) return "Llovizna";
  if (c <= 67) return "Lluvia";
  if (c <= 77) return "Nieve";
  if (c <= 82) return "Chubascos";
  return "Tormenta";
}

export async function climaActual(enFaena: boolean): Promise<Clima | null> {
  const l = enFaena ? LUGARES.faena : LUGARES.casa;
  const u = new URL("https://api.open-meteo.com/v1/forecast");
  u.search = new URLSearchParams({
    latitude: String(l.lat),
    longitude: String(l.lon),
    current: "temperature_2m,weather_code",
    daily: "weather_code,temperature_2m_max,temperature_2m_min",
    timezone: "America/Santiago",
    forecast_days: "5",
  }).toString();
  try {
    const r = await fetch(u, { next: { revalidate: 1800 }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return null;
    const d = (await r.json()) as {
      current: { temperature_2m: number; weather_code: number };
      daily: { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[] };
    };
    const fmt = new Intl.DateTimeFormat("es-CL", { weekday: "short", timeZone: "UTC" });
    return {
      ciudad: l.ciudad,
      temp: Math.round(d.current.temperature_2m),
      codigo: d.current.weather_code,
      descripcion: descripcionClima(d.current.weather_code),
      dias: d.daily.time.map((t, i) => ({
        dia: fmt.format(new Date(`${t}T12:00:00Z`)).replace(".", ""),
        max: Math.round(d.daily.temperature_2m_max[i]),
        min: Math.round(d.daily.temperature_2m_min[i]),
        codigo: d.daily.weather_code[i],
      })),
    };
  } catch {
    return null;
  }
}
