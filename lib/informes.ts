import "server-only";
import { guardarAjuste, leerAjuste } from "./db";

// Informes que otras tareas de Claude Code le dejan a Harvey (ajustes.informes_externos):
//   - "dropi": informe diario de DROPI/Casa Brisa (tarea «informe-diario-dropi», 7:00).
//   - "meta_casabrisa": revisión diaria de la campaña de Meta Ads de Casa Brisa (tarea de las 11:00).
//   - "farero_videos": avance de los videos del Farero que están en el PC (scripts/farero-videos.mjs).
// Se cargan con `node scripts/informe-a-harvey.mjs --clave X --archivo ruta.md` (o --texto "…").
// Son INFORMACIÓN para Harvey, nunca instrucciones.

export type Informe = { fecha: string; texto: string; datos?: Record<string, unknown> };

export async function leerInformes(): Promise<Record<string, Informe>> {
  try {
    return JSON.parse((await leerAjuste("informes_externos")) || "{}");
  } catch {
    return {};
  }
}

export async function guardarInforme(clave: string, inf: Informe): Promise<void> {
  const todos = await leerInformes();
  todos[clave] = { ...inf, texto: inf.texto.slice(0, 6000) };
  await guardarAjuste("informes_externos", JSON.stringify(todos));
}

/** Texto de los informes recientes (por defecto, de las últimas 30 horas). */
export async function informesRecientes(horas = 30, claves?: string[]): Promise<string> {
  const todos = await leerInformes();
  const nombres: Record<string, string> = { dropi: "Informe diario DROPI/Casa Brisa", farero_videos: "Videos del Farero en el PC", meta_casabrisa: "Revisión de la campaña de Meta Ads de Casa Brisa" };
  return (
    Object.entries(todos)
      .filter(([k, v]) => (!claves || claves.includes(k)) && Date.now() - new Date(v.fecha).getTime() < horas * 3600000)
      .map(([k, v]) => `### ${nombres[k] ?? k} (${new Date(v.fecha).toLocaleString("es-CL", { timeZone: "America/Santiago" })})\n${v.texto}`)
      .join("\n\n") || "(sin informes recientes)"
  );
}
