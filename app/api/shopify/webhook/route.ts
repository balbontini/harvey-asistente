import { guardarPedido } from "@/lib/db";
import { avisar } from "@/lib/push";
import { pesos, tiendas, webhookValido } from "@/lib/shopify";

export const runtime = "nodejs";

// Shopify avisa aquí cada pedido nuevo (orders/create). Se verifica la firma,
// se guarda el pedido y se manda el aviso al celular.
export async function POST(req: Request) {
  const cuerpo = await req.text();
  if (!webhookValido(cuerpo, req.headers.get("x-shopify-hmac-sha256"))) {
    return new Response("Firma inválida", { status: 401 });
  }
  const tema = req.headers.get("x-shopify-topic");
  const dominio = req.headers.get("x-shopify-shop-domain") ?? "";
  if (tema !== "orders/create") return new Response("ok");

  const o = JSON.parse(cuerpo) as {
    admin_graphql_api_id?: string;
    id: number;
    name: string;
    created_at: string;
    total_price: string;
    currency: string;
    line_items?: { title: string; quantity: number }[];
  };
  const tienda = tiendas().find((t) => t.dominio === dominio)?.nombre ?? dominio;
  const productos = (o.line_items ?? []).map((l) => `${l.quantity > 1 ? `${l.quantity}× ` : ""}${l.title}`);
  const total = Number(o.total_price);

  const nuevo = await guardarPedido({
    id: o.admin_graphql_api_id ?? String(o.id),
    tienda,
    nombre: o.name,
    total,
    moneda: o.currency,
    productos: productos.join(", "),
    creado: o.created_at,
  });
  // Shopify puede reenviar el mismo aviso: solo notificamos la primera vez.
  if (nuevo) {
    const producto = productos[0] ? productos[0] + (productos.length > 1 ? ` y ${productos.length - 1} más` : "") : "un pedido";
    await avisar(`Nuevo pedido: ${producto}`, `${pesos(total, o.currency)} · ${tienda} ${o.name}`, "/?ventas=1");
  }
  return new Response("ok");
}
