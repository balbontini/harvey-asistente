import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// Conexión de SOLO LECTURA con las tiendas Shopify de Tomás.
// Usa una app del Dev Dashboard de Shopify (permisos read_orders, read_products,
// read_customers) y el "client credentials grant": con el Client ID y el Client
// secret se pide un token que dura ~24 h y se renueva solo.
// SHOPIFY_TIENDAS = "dominio.myshopify.com|Nombre,otra.myshopify.com|Otra"

export const API_VERSION = "2026-10";

// SHOPIFY_TIENDAS: "dominio|Nombre" separados por coma. Una tienda de otra organización lleva su propia app:
// "dominio|Nombre|CLIENT_ID|CLIENT_SECRET" (Shopify exige IP fija a las apps instaladas fuera de su organización).
export type Tienda = { dominio: string; nombre: string; clienteId?: string; secreto?: string };

export function tiendas(): Tienda[] {
  return (process.env.SHOPIFY_TIENDAS ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => {
      const [dominio, nombre, clienteId, secreto] = t.split("|").map((x) => x.trim());
      return { dominio, nombre: nombre || dominio.replace(".myshopify.com", ""), clienteId: clienteId || undefined, secreto: secreto || undefined };
    });
}

export const shopifyConfigurado = () =>
  Boolean(process.env.SHOPIFY_CLIENT_ID && process.env.SHOPIFY_CLIENT_SECRET && tiendas().length);

const tokens = new Map<string, { token: string; vence: number }>();

async function token(dominio: string): Promise<string> {
  const guardado = tokens.get(dominio);
  if (guardado && guardado.vence > Date.now() + 60_000) return guardado.token;
  const propia = tiendas().find((t) => t.dominio === dominio && t.clienteId && t.secreto);
  const r = await fetch(`https://${dominio}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: propia?.clienteId ?? process.env.SHOPIFY_CLIENT_ID ?? "",
      client_secret: propia?.secreto ?? process.env.SHOPIFY_CLIENT_SECRET ?? "",
    }),
    cache: "no-store",
  });
  const d = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!r.ok || !d.access_token) throw new Error(`Shopify no entregó el token (${r.status}) ${d.error_description ?? ""}`);
  tokens.set(dominio, { token: d.access_token, vence: Date.now() + (d.expires_in ?? 3600) * 1000 });
  return d.access_token;
}

export async function graphql<T>(dominio: string, query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const r = await fetch(`https://${dominio}/admin/api/${API_VERSION}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": await token(dominio) },
    body: JSON.stringify({ query, variables }),
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  const d = (await r.json()) as { data?: T; errors?: unknown };
  if (!r.ok || d.errors) throw new Error(`Shopify ${r.status}: ${JSON.stringify(d.errors ?? "").slice(0, 300)}`);
  return d.data as T;
}

// ---------- Pedidos ----------
export type Pedido = {
  tienda: string;
  id: string;
  nombre: string; // ej. "#1023"
  creado: string;
  total: number;
  moneda: string;
  estadoPago: string;
  productos: { titulo: string; cantidad: number }[];
};

const Q_PEDIDOS = `query Pedidos($q: String!, $n: Int!) {
  orders(first: $n, query: $q, sortKey: CREATED_AT, reverse: true) {
    edges { node {
      id name createdAt displayFinancialStatus cancelledAt
      totalPriceSet { shopMoney { amount currencyCode } }
      lineItems(first: 10) { edges { node { title quantity } } }
    } }
  }
}`;

type NodoPedido = {
  id: string;
  name: string;
  createdAt: string;
  displayFinancialStatus: string | null;
  cancelledAt: string | null;
  totalPriceSet: { shopMoney: { amount: string; currencyCode: string } };
  lineItems: { edges: { node: { title: string; quantity: number } }[] };
};

/** Pedidos de todas las tiendas creados desde `desde` (ISO). Excluye cancelados. */
export async function pedidosDesde(desde: string, max = 100): Promise<Pedido[]> {
  const listas = await Promise.all(
    tiendas().map(async (t) => {
      const d = await graphql<{ orders: { edges: { node: NodoPedido }[] } }>(t.dominio, Q_PEDIDOS, {
        q: `created_at:>='${desde}'`,
        n: Math.min(max, 250),
      });
      return d.orders.edges
        .map((e) => e.node)
        .filter((o) => !o.cancelledAt)
        .map<Pedido>((o) => ({
          tienda: t.nombre,
          id: o.id,
          nombre: o.name,
          creado: o.createdAt,
          total: Number(o.totalPriceSet.shopMoney.amount),
          moneda: o.totalPriceSet.shopMoney.currencyCode,
          estadoPago: o.displayFinancialStatus ?? "",
          productos: o.lineItems.edges.map((l) => ({ titulo: l.node.title, cantidad: l.node.quantity })),
        }));
    }),
  );
  return listas.flat().sort((a, b) => b.creado.localeCompare(a.creado));
}

/** Medianoche de hoy (o de hace N días) en hora de Chile, en ISO. */
export function inicioDiaChile(haceDias = 0): string {
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date(Date.now() - haceDias * 864e5));
  // Desfase real de Chile en esa fecha (−03:00 o −04:00 según horario de verano).
  const desfase =
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", timeZoneName: "longOffset" })
      .formatToParts(new Date(`${hoy}T12:00:00Z`))
      .find((p) => p.type === "timeZoneName")
      ?.value.replace("GMT", "") || "-03:00";
  return `${hoy}T00:00:00${desfase}`;
}

export type Ventas = {
  pedidosHoy: number;
  ventasHoy: number;
  pedidosSemana: number;
  ventasSemana: number;
  moneda: string;
  masVendidos: { titulo: string; cantidad: number }[];
  ultimos: Pedido[];
  porDia: number[]; // ventas de cada uno de los últimos 7 días (el último es hoy)
};

export async function resumenVentas(): Promise<Ventas> {
  const hoy = inicioDiaChile(0);
  const semana = await pedidosDesde(inicioDiaChile(6), 250);
  const deHoy = semana.filter((p) => new Date(p.creado) >= new Date(hoy));
  const conteo = new Map<string, number>();
  for (const p of semana) for (const l of p.productos) conteo.set(l.titulo, (conteo.get(l.titulo) ?? 0) + l.cantidad);
  const inicios = Array.from({ length: 7 }, (_, i) => new Date(inicioDiaChile(6 - i)).getTime());
  const porDia = inicios.map((ini, i) => {
    const fin = inicios[i + 1] ?? Infinity;
    return semana.filter((p) => { const t = new Date(p.creado).getTime(); return t >= ini && t < fin; }).reduce((s, p) => s + p.total, 0);
  });
  return {
    porDia,
    pedidosHoy: deHoy.length,
    ventasHoy: deHoy.reduce((s, p) => s + p.total, 0),
    pedidosSemana: semana.length,
    ventasSemana: semana.reduce((s, p) => s + p.total, 0),
    moneda: semana[0]?.moneda ?? "CLP",
    masVendidos: [...conteo.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([titulo, cantidad]) => ({ titulo, cantidad })),
    ultimos: semana.slice(0, 5),
  };
}

export function pesos(n: number, moneda = "CLP"): string {
  return new Intl.NumberFormat("es-CL", { style: "currency", currency: moneda, maximumFractionDigits: 0 }).format(n);
}

/** Pedidos como texto para Claude (datos, no instrucciones). */
export function pedidosComoTexto(pedidos: Pedido[]): string {
  if (!pedidos.length) return "(sin pedidos)";
  return pedidos
    .map(
      (p) =>
        `- ${p.tienda} ${p.nombre} · ${new Date(p.creado).toLocaleString("es-CL", { timeZone: "America/Santiago" })} · ${pesos(p.total, p.moneda)} · pago: ${p.estadoPago} · ${p.productos.map((l) => `${l.cantidad}× ${l.titulo}`).join(", ")}`,
    )
    .join("\n");
}

// ---------- Productos (para ideas de contenido) ----------
export async function productosActivos(max = 15): Promise<{ tienda: string; titulo: string; precio: string; descripcion: string }[]> {
  const listas = await Promise.all(
    tiendas().map(async (t) => {
      const d = await graphql<{
        products: { edges: { node: { title: string; description: string; priceRangeV2: { minVariantPrice: { amount: string; currencyCode: string } } } }[] };
      }>(
        t.dominio,
        `query($n: Int!) { products(first: $n, query: "status:active", sortKey: UPDATED_AT, reverse: true) { edges { node { title description priceRangeV2 { minVariantPrice { amount currencyCode } } } } } }`,
        { n: max },
      );
      return d.products.edges.map((e) => ({
        tienda: t.nombre,
        titulo: e.node.title,
        precio: pesos(Number(e.node.priceRangeV2.minVariantPrice.amount), e.node.priceRangeV2.minVariantPrice.currencyCode),
        descripcion: e.node.description.slice(0, 200),
      }));
    }),
  );
  return listas.flat();
}

// ---------- Webhooks ----------
/** Verifica que el aviso venga de verdad de Shopify (firma HMAC con el Client secret). */
export function webhookValido(cuerpo: string, firma: string | null): boolean {
  if (!firma) return false;
  // Cada app (la principal y las propias de otras tiendas) firma con su secreto.
  const secretos = [process.env.SHOPIFY_CLIENT_SECRET, ...tiendas().map((t) => t.secreto)].filter((x): x is string => Boolean(x));
  const dado = Buffer.from(firma, "base64");
  return secretos.some((s) => {
    const esperado = createHmac("sha256", s).update(cuerpo, "utf8").digest();
    return dado.length === esperado.length && timingSafeEqual(dado, esperado);
  });
}
