// Cuenta los videos del Farero que hay en el PC («Farero consejero/Videos/Reels/video N.mp4») y se lo informa a Harvey
// (ajustes.informes_externos.farero_videos), para el reporte de las 8:00.
// Uso (desde la carpeta Harvey), cada vez que se generen videos nuevos:
//   node scripts/farero-videos.mjs [--youtube-hasta 15] [--nota "texto corto"]
import { createClient } from "@supabase/supabase-js";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const carpeta = path.resolve(raiz, "..", "Farero consejero", "Videos", "Reels");
const args = {};
for (let i = 2; i < process.argv.length; i++) if (process.argv[i].startsWith("--")) args[process.argv[i].slice(2)] = process.argv[i + 1];
if (!existsSync(carpeta)) throw new Error(`No existe ${carpeta}`);

const numeros = readdirSync(carpeta)
  .map((f) => Number(f.match(/^video\s*(\d+)\.mp4$/i)?.[1]))
  .filter((n) => n > 0)
  .sort((a, b) => a - b);
let ultimo = 0;
while (numeros.includes(ultimo + 1)) ultimo++; // último día seguido sin huecos
const huecos = numeros.filter((n) => n > ultimo);

const env = Object.fromEntries(
  readFileSync(path.join(raiz, ".env.local"), "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.trim().startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^"|"$/g, "")]),
);
const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
const { data } = await sb.from("ajustes").select("valor").eq("clave", "informes_externos").maybeSingle();
const todos = JSON.parse(data?.valor || "{}");
const antes = todos.farero_videos?.datos ?? {};
const youtubeHasta = Number(args["youtube-hasta"]) || antes.youtubeHasta || null;
// --externo 26:2026-12-11,30:2026-12-15 = días programados por fuera de Harvey (Meta Business Suite), para el reporte.
let externo = antes.externo ?? null;
if (args.externo) {
  const [a, b] = String(args.externo).split(",").map((x) => x.split(":"));
  externo = { desdeDia: Number(a[0]), desdeFecha: a[1], hastaDia: Number(b[0]), hastaFecha: b[1] };
}
const texto = [
  `Videos generados en el PC: del Día 1 al ${ultimo}${huecos.length ? ` (además sueltos: ${huecos.join(", ")})` : ""}. Próximo por generar: Día ${ultimo + 1}.`,
  youtubeHasta ? `YouTube programado hasta el Día ${youtubeHasta}.` : "",
  externo ? `Programados en Meta Business Suite (fuera de Harvey): Días ${externo.desdeDia}–${externo.hastaDia}, del ${externo.desdeFecha} al ${externo.hastaFecha}.` : "",
  args.nota ? `Nota: ${args.nota}` : "",
]
  .filter(Boolean)
  .join(" ");
todos.farero_videos = { fecha: new Date().toISOString(), texto, datos: { ultimo, total: numeros.length, youtubeHasta, externo } };
const { error } = await sb.from("ajustes").upsert({ clave: "informes_externos", valor: JSON.stringify(todos), actualizado: new Date().toISOString() });
if (error) throw new Error(`No pude guardar: ${error.message}`);
console.log(`✔ ${texto}`);
