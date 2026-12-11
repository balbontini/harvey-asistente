import "server-only";
// Acciones en las tiendas Shopify (siempre después de que Tomás diga «sí»):
// crear un código de descuento, cambiar precio, cambiar stock, ocultar o publicar un producto.
// Requieren que la app Harvey tenga los permisos write_products, write_discounts y write_inventory.
import { graphql, tiendas } from "./shopify";

function tienda(nombre?: string | null) {
  const l = tiendas();
  if (!l.length) throw new Error("Shopify no está conectado");
  if (!nombre) return l[0];
  const t = l.find((x) => x.nombre.toLowerCase().includes(nombre.toLowerCase()) || x.dominio.includes(nombre.toLowerCase()));
  if (!t) throw new Error(`No tengo conectada la tienda «${nombre}». Conectadas: ${l.map((x) => x.nombre).join(", ")}`);
  return t;
}

type Variante = { id: string; title: string; price: string; inventoryItem: { id: string }; inventoryQuantity: number | null };
type Producto = { id: string; title: string; status: string; variants: { nodes: Variante[] } };

export async function buscarProducto(nombre: string, nombreTienda?: string | null): Promise<{ dominio: string; tienda: string; producto: Producto }> {
  const t = tienda(nombreTienda);
  const d = await graphql<{ products: { nodes: Producto[] } }>(
    t.dominio,
    `query($q: String!) { products(first: 5, query: $q) { nodes { id title status variants(first: 20) { nodes { id title price inventoryQuantity inventoryItem { id } } } } } }`,
    { q: `title:*${nombre.replace(/["\\]/g, "")}*` },
  );
  const p = d.products.nodes[0];
  if (!p) throw new Error(`No encontré un producto parecido a «${nombre}» en ${t.nombre}`);
  return { dominio: t.dominio, tienda: t.nombre, producto: p };
}

function revisarErrores(errores: { message: string }[] | undefined) {
  if (errores?.length) throw new Error(errores.map((e) => e.message).join("; "));
}

export async function crearDescuento(d: { codigo: string; porcentaje: number; dias: number; tienda?: string | null }): Promise<string> {
  const t = tienda(d.tienda);
  const inicio = new Date();
  const fin = new Date(Date.now() + Math.max(1, d.dias) * 86400000);
  const r = await graphql<{ discountCodeBasicCreate: { userErrors: { message: string }[] } }>(
    t.dominio,
    `mutation($d: DiscountCodeBasicInput!) { discountCodeBasicCreate(basicCodeDiscount: $d) { userErrors { message } } }`,
    {
      d: {
        title: `Harvey: ${d.codigo}`,
        code: d.codigo.toUpperCase().replace(/\s+/g, ""),
        startsAt: inicio.toISOString(),
        endsAt: fin.toISOString(),
        customerSelection: { all: true },
        customerGets: { value: { percentage: Math.min(Math.max(d.porcentaje, 1), 90) / 100 }, items: { all: true } },
        appliesOncePerCustomer: false,
      },
    },
  );
  revisarErrores(r.discountCodeBasicCreate.userErrors);
  return `Código ${d.codigo.toUpperCase()} creado en ${t.nombre}: ${d.porcentaje}% en toda la tienda hasta el ${fin.toLocaleDateString("es-CL")}.`;
}

export async function cambiarPrecio(nombre: string, precio: number, nombreTienda?: string | null): Promise<string> {
  const { dominio, tienda: tn, producto } = await buscarProducto(nombre, nombreTienda);
  const r = await graphql<{ productVariantsBulkUpdate: { userErrors: { message: string }[] } }>(
    dominio,
    `mutation($p: ID!, $v: [ProductVariantsBulkInput!]!) { productVariantsBulkUpdate(productId: $p, variants: $v) { userErrors { message } } }`,
    { p: producto.id, v: producto.variants.nodes.map((x) => ({ id: x.id, price: String(Math.round(precio)) })) },
  );
  revisarErrores(r.productVariantsBulkUpdate.userErrors);
  return `Precio de «${producto.title}» (${tn}) cambiado a $${Math.round(precio).toLocaleString("es-CL")}.`;
}

export async function cambiarStock(nombre: string, cantidad: number, nombreTienda?: string | null): Promise<string> {
  const { dominio, tienda: tn, producto } = await buscarProducto(nombre, nombreTienda);
  const loc = await graphql<{ locations: { nodes: { id: string }[] } }>(dominio, `{ locations(first: 1) { nodes { id } } }`);
  const ubicacion = loc.locations.nodes[0]?.id;
  if (!ubicacion) throw new Error("La tienda no tiene bodegas configuradas");
  const r = await graphql<{ inventorySetQuantities: { userErrors: { message: string }[] } }>(
    dominio,
    `mutation($i: InventorySetQuantitiesInput!) { inventorySetQuantities(input: $i) { userErrors { message } } }`,
    {
      i: {
        name: "available",
        reason: "correction",
        ignoreCompareQuantity: true,
        quantities: producto.variants.nodes.map((v) => ({ inventoryItemId: v.inventoryItem.id, locationId: ubicacion, quantity: Math.max(0, Math.round(cantidad)) })),
      },
    },
  );
  revisarErrores(r.inventorySetQuantities.userErrors);
  return `Stock de «${producto.title}» (${tn}) quedó en ${Math.round(cantidad)} unidades${producto.variants.nodes.length > 1 ? " por variante" : ""}.`;
}

export async function cambiarEstado(nombre: string, visible: boolean, nombreTienda?: string | null): Promise<string> {
  const { dominio, tienda: tn, producto } = await buscarProducto(nombre, nombreTienda);
  const r = await graphql<{ productUpdate: { userErrors: { message: string }[] } }>(
    dominio,
    `mutation($p: ProductUpdateInput!) { productUpdate(product: $p) { userErrors { message } } }`,
    { p: { id: producto.id, status: visible ? "ACTIVE" : "DRAFT" } },
  );
  revisarErrores(r.productUpdate.userErrors);
  return `«${producto.title}» (${tn}) quedó ${visible ? "publicado" : "oculto (borrador)"}.`;
}

/** Traduce errores de permisos de Shopify a algo simple. */
export function errorShopify(e: unknown): string {
  const m = (e as Error).message || String(e);
  if (/access denied|scope|permission|ACCESS_DENIED/i.test(m)) return "La app de Harvey todavía no tiene permiso para cambiar cosas en la tienda: falta que él apruebe los permisos nuevos en Shopify.";
  return m;
}
