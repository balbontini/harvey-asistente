// Prueba la conexión con Shopify y registra el aviso de pedidos nuevos (orders/create)
// en cada tienda de SHOPIFY_TIENDAS. No muestra secretos.
// Uso: node scripts/shopify-webhook.mjs
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^"|"$/g, "")]),
);
const VERSION = "2026-10";
const DESTINO = "https://tu-harvey.vercel.app/api/shopify/webhook";
// Cada tienda puede traer su propia app: dominio|Nombre|ID|SECRETO
const tiendas = (env.SHOPIFY_TIENDAS ?? "").split(",").map((t) => t.split("|").map((x) => x.trim())).filter((t) => t[0]);
if (!env.SHOPIFY_CLIENT_ID || !env.SHOPIFY_CLIENT_SECRET || !tiendas.length) {
  console.log("Faltan SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET o SHOPIFY_TIENDAS en .env.local");
  process.exit(1);
}

for (const [dominio, , idPropio, secretoPropio] of tiendas) {
  const t = await fetch(`https://${dominio}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: idPropio || env.SHOPIFY_CLIENT_ID, client_secret: secretoPropio || env.SHOPIFY_CLIENT_SECRET }),
  });
  const tj = await t.json().catch(() => ({}));
  if (!tj.access_token) {
    console.log(`✘ ${dominio}: no entregó token (${t.status}) ${tj.error_description ?? tj.error ?? ""}`);
    continue;
  }
  const gql = (query, variables = {}) =>
    fetch(`https://${dominio}/admin/api/${VERSION}/graphql.json`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": tj.access_token },
      body: JSON.stringify({ query, variables }),
    }).then((r) => r.json());

  const info = await gql(`{ shop { name } orders(first: 1) { edges { node { name } } } currentAppInstallation { accessScopes { handle } } }`);
  if (info.errors) {
    console.log(`✘ ${dominio}:`, JSON.stringify(info.errors).slice(0, 300));
    continue;
  }
  console.log(`✔ ${info.data.shop.name}: conectada. Permisos: ${info.data.currentAppInstallation.accessScopes.map((s) => s.handle).join(", ")}`);

  const existentes = await gql(`{ webhookSubscriptions(first: 20, topics: ORDERS_CREATE) { edges { node { id uri } } } }`);
  const ya = existentes.data?.webhookSubscriptions.edges.some((e) => e.node.uri === DESTINO);
  if (ya) {
    console.log(`✔ ${info.data.shop.name}: el aviso de pedidos nuevos ya estaba registrado`);
    continue;
  }
  const r = await gql(
    `mutation($uri: String!) { webhookSubscriptionCreate(topic: ORDERS_CREATE, webhookSubscription: { uri: $uri, format: JSON }) { webhookSubscription { id } userErrors { field message } } }`,
    { uri: DESTINO },
  );
  const err = r.errors ?? r.data?.webhookSubscriptionCreate.userErrors;
  if (err && err.length) console.log(`✘ ${info.data.shop.name}: no pude registrar el aviso:`, JSON.stringify(err).slice(0, 300));
  else console.log(`✔ ${info.data.shop.name}: aviso de pedidos nuevos registrado`);
}
