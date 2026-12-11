// Le deja a Harvey un informe de otra tarea (se guarda en Supabase: ajustes.informes_externos[clave]).
// Harvey lo usa en el resumen de las 7:30, en el reporte del Farero y cuando le preguntan (herramienta ver_informes).
//
// Uso (desde la carpeta Harvey):
//   node scripts/informe-a-harvey.mjs --clave dropi --archivo "C:\ruta\al\informe.md"
//   node scripts/informe-a-harvey.mjs --clave dropi --texto "Informe diario DROPI/Casa Brisa 2026-11-19: …"
// Claves en uso: dropi (informe diario DROPI/Casa Brisa), farero_videos (lo escribe scripts/farero-videos.mjs).
import { createClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = {};
for (let i = 2; i < process.argv.length; i++) if (process.argv[i].startsWith("--")) args[process.argv[i].slice(2)] = process.argv[i + 1];
const clave = (args.clave || "").trim();
if (!/^[a-z0-9_]{2,40}$/.test(clave) || (!args.archivo && !args.texto)) {
  console.log('Uso: node scripts/informe-a-harvey.mjs --clave dropi --archivo "ruta.md"   (o --texto "…")');
  process.exit(1);
}
let texto = args.texto ?? "";
if (args.archivo) {
  if (!existsSync(args.archivo)) throw new Error(`No existe ${args.archivo}`);
  texto = readFileSync(args.archivo, "utf8");
}
texto = texto.trim().slice(0, 6000);
if (!texto) throw new Error("El informe está vacío");

const env = Object.fromEntries(
  readFileSync(path.join(raiz, ".env.local"), "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.trim().startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^"|"$/g, "")]),
);
const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
const { data } = await sb.from("ajustes").select("valor").eq("clave", "informes_externos").maybeSingle();
const todos = JSON.parse(data?.valor || "{}");
todos[clave] = { fecha: new Date().toISOString(), texto };
const { error } = await sb.from("ajustes").upsert({ clave: "informes_externos", valor: JSON.stringify(todos), actualizado: new Date().toISOString() });
if (error) throw new Error(`No pude guardar: ${error.message}`);
console.log(`✔ Harvey recibió el informe «${clave}» (${texto.length} letras).`);
