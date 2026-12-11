// Agrega a SHOPIFY_TIENDAS una tienda con su propia app (de otra organización de Shopify).
// Uso: copie el «Secreto del cliente» de la app y ejecute:
//   node scripts/agregar-tienda.mjs <dominio.myshopify.com> "<Nombre>" <ID de cliente>
// El secreto se lee del portapapeles (no se muestra) y luego se limpia.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const [dominio, nombre, clienteId] = process.argv.slice(2);
if (!dominio?.endsWith(".myshopify.com") || !nombre || !/^[a-f0-9]{32}$/.test(clienteId ?? "")) {
  console.log('Uso: node scripts/agregar-tienda.mjs tienda.myshopify.com "Nombre" <ID de cliente de 32 caracteres>');
  process.exit(1);
}
const secreto = execSync('powershell -NoProfile -Command "Get-Clipboard"', { encoding: "utf8" }).trim();
if (!/^(shpss_)?[A-Za-z0-9_-]{20,}$/.test(secreto)) {
  console.log("✗ Lo copiado no parece un secreto de cliente de Shopify. Copie el «Secreto del cliente» y repita.");
  process.exit(1);
}
let env = readFileSync(".env.local", "utf8");
const actual = (/^SHOPIFY_TIENDAS=(.*)$/m.exec(env)?.[1] ?? "").replace(/^"|"$/g, "");
const tiendas = actual.split(",").map((t) => t.trim()).filter(Boolean).filter((t) => !t.startsWith(`${dominio}|`));
tiendas.push(`${dominio}|${nombre}|${clienteId}|${secreto}`);
const linea = `SHOPIFY_TIENDAS="${tiendas.join(",")}"`;
env = /^SHOPIFY_TIENDAS=/m.test(env) ? env.replace(/^SHOPIFY_TIENDAS=.*$/m, linea) : `${env.trimEnd()}\n${linea}\n`;
writeFileSync(".env.local", env);
execSync('powershell -NoProfile -Command "Set-Clipboard -Value \' \'"');
console.log(`✔ ${nombre} agregada (${tiendas.length} tiendas en total). Portapapeles limpiado.`);
