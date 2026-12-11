import "server-only";
// Indicadores del día: dólar, euro, UF y UTM. Fuente principal mindicador.cl (datos del Banco Central, gratis);
// respaldo para dólar y euro: open.er-api.com (gratis). Si nada responde, se dice con honestidad.

type Indicadores = { dolar?: number; euro?: number; uf?: number; utm?: number; fuente: string; fecha?: string };

async function conTiempo(url: string, ms = 6000): Promise<Response> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    return await fetch(url, { signal: c.signal, headers: { "User-Agent": "Harvey/1.0" }, cache: "no-store" });
  } finally {
    clearTimeout(t);
  }
}

export async function indicadores(): Promise<Indicadores> {
  try {
    const r = await conTiempo("https://mindicador.cl/api");
    if (r.ok) {
      const d = (await r.json()) as Record<string, { valor?: number; fecha?: string }>;
      return { dolar: d.dolar?.valor, euro: d.euro?.valor, uf: d.uf?.valor, utm: d.utm?.valor, fuente: "Banco Central (mindicador.cl)", fecha: d.uf?.fecha };
    }
  } catch {
    /* se intenta el respaldo */
  }
  try {
    const r = await conTiempo("https://open.er-api.com/v6/latest/USD");
    const d = (await r.json()) as { rates?: Record<string, number>; time_last_update_utc?: string };
    if (d.rates?.CLP) {
      return { dolar: d.rates.CLP, euro: d.rates.EUR ? d.rates.CLP / d.rates.EUR : undefined, fuente: "open.er-api.com (sin UF ni UTM)", fecha: d.time_last_update_utc };
    }
  } catch {
    /* sin datos */
  }
  return { fuente: "sin conexión a las fuentes de indicadores" };
}

const pesos = (n?: number, dec = 0) =>
  n === undefined ? "no disponible" : new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", minimumFractionDigits: dec, maximumFractionDigits: dec }).format(n);

export function indicadoresComoTexto(i: Indicadores): string {
  return `Dólar: ${pesos(i.dolar, 2)} · Euro: ${pesos(i.euro, 2)} · UF: ${pesos(i.uf, 2)} · UTM: ${pesos(i.utm)}. Fuente: ${i.fuente}${i.fecha ? `, ${i.fecha}` : ""}.`;
}
