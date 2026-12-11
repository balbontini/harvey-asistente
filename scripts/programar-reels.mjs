// Sube Reels del Guardián del Faro desde su carpeta del PC y los deja programados en la cola de Harvey
// (ajustes.reels_programados). Harvey los publica solos en Instagram a la hora indicada (lib/reels.ts).
// La descripción sale de «Calendario 30 dias/dia_XX.md» (sección «Descripción del Reel»).
//
// Uso:
//   node scripts/programar-reels.mjs --desde 3 --hasta 10 --inicio 2026-11-18 [--hora 20:00] [--patron "video {n}.mp4"] [--red facebook] [--link URL] [--probar]
//   (--red: instagram por defecto o facebook (solo la página «Voces del Faro»). --link: en Facebook los enlaces se
//    pueden tocar, así que «Link en mi perfil» se cambia por ese enlace.)
//   (--inicio = fecha del primer día; uno por día. --probar muestra lo que haría sin subir nada.)
import { createClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const FARERO = path.resolve("..", "Farero consejero");
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith("--") ? [...acc, [a.slice(2), arr[i + 1]?.startsWith("--") || arr[i + 1] === undefined ? "si" : arr[i + 1]]] : acc), []),
);
const desde = Number(args.desde), hasta = Number(args.hasta ?? args.desde);
const hora = args.hora ?? "20:00";
const patron = args.patron ?? "video {n}.mp4";
const probar = args.probar === "si";
const red = args.red === "facebook" ? "facebook" : "instagram";
const link = args.link && args.link !== "si" ? args.link : "";
if (!desde || !hasta || !/^\d{4}-\d{2}-\d{2}$/.test(args.inicio ?? "")) {
  console.log('Uso: node scripts/programar-reels.mjs --desde 3 --hasta 10 --inicio 2026-11-18 [--hora 20:00] [--patron "video {n}.mp4"] [--probar]');
  process.exit(1);
}

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.trim().startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^"|"$/g, "")]),
);
const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });

/** «2026-11-18» + «20:00» en hora de Chile → ISO UTC (respeta el horario de verano). */
function chileAIso(fecha, hhmm) {
  const [y, m, d] = fecha.split("-").map(Number);
  const [h, mi] = hhmm.split(":").map(Number);
  let t = Date.UTC(y, m - 1, d, h, mi);
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
    const visto = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
    t += Date.UTC(y, m - 1, d, h, mi) - visto;
  }
  return new Date(t).toISOString();
}

function descripcionDelDia(n) {
  const f = path.join(FARERO, "Calendario 30 dias", `dia_${String(n).padStart(2, "0")}.md`);
  if (!existsSync(f)) throw new Error(`No existe ${f}`);
  // NFC y \r?\n: algunos días se guardaron con fin de línea de Windows o con tildes descompuestas.
  const md = readFileSync(f, "utf8").normalize("NFC").replace(/\r\n/g, "\n");
  const bloque = md.split(/##\s*2\.\s*Descripci[oó]n del Reel/i)[1]?.match(/```[a-z]*\n([\s\S]*?)```/)?.[1];
  if (!bloque?.trim()) throw new Error(`No encontré la «Descripción del Reel» en ${path.basename(f)}`);
  return bloque.trim();
}

const { data: fila } = await sb.from("ajustes").select("valor").eq("clave", "reels_programados").maybeSingle();
// Regla permanente: si está activa, cada Reel de Instagram de esa cuenta va también a su página de Facebook.
const { data: filaEspejo } = await sb.from("ajustes").select("valor").eq("clave", "reels_espejo_facebook").maybeSingle();
const espejo = (() => { try { const e = JSON.parse(filaEspejo?.valor || "null"); return e?.activo ? e : null; } catch { return null; } })();
const cola = JSON.parse(fila?.valor || "[]");
let id = Math.max(0, ...cola.map((r) => r.id));

for (let n = desde, i = 0; n <= hasta; n++, i++) {
  const archivo = path.join(FARERO, "Videos", "Reels", patron.replace("{n}", n));
  if (!existsSync(archivo)) throw new Error(`No existe ${archivo}`);
  const [y, m, d] = args.inicio.split("-").map(Number);
  const fecha = new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10);
  const cuando = chileAIso(fecha, hora);
  let descripcion = descripcionDelDia(n);
  if (link) descripcion = descripcion.replace(/en el link del perfil/gi, `aquí 👉 ${link}`).replace(/link (en|de) (mi |el |tu )?perfil|link del perfil/gi, link);
  const ya = cola.find((r) => r.nombre === `Día ${n}` && (r.red ?? "instagram") === red && ["programado", "subiendo", "publicado"].includes(r.estado));
  if (ya) {
    console.log(`= Día ${n}: ya estaba en la cola (#${ya.id}, ${ya.estado}); lo salto.`);
    continue;
  }
  const mb = (readFileSync(archivo).length / 1048576).toFixed(1);
  console.log(`${probar ? "(prueba) " : ""}[${red}] Día ${n} ← ${path.basename(archivo)} (${mb} MB) → ${fecha} ${hora} · «${descripcion.split("\n")[0]}»`);
  if (probar) continue;
  const ruta = `reels/farero-dia-${String(n).padStart(2, "0")}-${Date.now()}.mp4`;
  const { error } = await sb.storage.from("videos").upload(ruta, readFileSync(archivo), { contentType: "video/mp4", upsert: false });
  if (error) throw new Error(`No pude subir ${path.basename(archivo)}: ${error.message}`);
  cola.push({ id: ++id, red, cuenta: "Voces del Faro", ruta, nombre: `Día ${n}`, descripcion, cuando, estado: "programado" });
  if (red === "instagram" && espejo && espejo.cuenta === "Voces del Faro" && !cola.some((r) => r.nombre === `Día ${n}` && r.red === "facebook" && r.estado !== "cancelado" && r.estado !== "error")) {
    cola.push({ id: ++id, red: "facebook", cuenta: "Voces del Faro", ruta, nombre: `Día ${n}`, descripcion: espejo.link ? descripcion.replace(/en el link del perfil/gi, `aquí 👉 ${espejo.link}`).replace(/link (en|de) (mi |el |tu )?perfil|link del perfil/gi, espejo.link) : descripcion, cuando: new Date(new Date(cuando).getTime() + (espejo.desfaseMin ?? 0) * 60000).toISOString(), estado: "programado" });
  }
}

if (!probar) {
  cola.sort((a, b) => a.cuando.localeCompare(b.cuando));
  const { error } = await sb.from("ajustes").upsert({ clave: "reels_programados", valor: JSON.stringify(cola) });
  if (error) throw new Error(`No pude guardar la cola: ${error.message}`);
  console.log(`✔ Cola guardada: ${cola.filter((r) => r.estado === "programado").length} Reels programados.`);
}
