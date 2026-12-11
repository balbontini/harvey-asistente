import "server-only";
import { createClient } from "@supabase/supabase-js";

// Trabajos de video (Fase 7). Los archivos se suben directo del navegador a
// Supabase Storage con una URL firmada (Vercel no acepta archivos grandes), y el
// taller de GitHub Actions hace la edición.

const BUCKET = "videos";
export const MAX_BYTES = 50 * 1024 * 1024;

function sb() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) throw new Error("La memoria (Supabase) no está conectada");
  return createClient(url, key, { auth: { persistSession: false } });
}

export type Video = {
  id: number;
  creado: string;
  tipo: "camara" | "fotos";
  estado: "pendiente" | "procesando" | "listo" | "error";
  archivos: string[];
  opciones: Record<string, unknown>;
  salida: string | null;
  detalle: string | null;
  error: string | null;
  terminado: string | null;
};

/** URLs firmadas para que el navegador suba archivos directo al almacén. */
export async function urlsDeSubida(archivos: { nombre: string; tipo: string; tamano: number }[]) {
  const lote = `entrada/${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return Promise.all(
    archivos.map(async (a, i) => {
      if (a.tamano > MAX_BYTES) throw new Error(`«${a.nombre}» pesa más de 50 MB`);
      const ext = (a.nombre.match(/\.[a-z0-9]{2,5}$/i)?.[0] ?? (a.tipo.startsWith("video") ? ".mp4" : ".jpg")).toLowerCase();
      const ruta = `${lote}/${i}${ext}`;
      const { data, error } = await sb().storage.from(BUCKET).createSignedUploadUrl(ruta);
      if (error || !data) throw new Error(`No pude preparar la subida: ${error?.message}`);
      return { ruta, url: data.signedUrl };
    }),
  );
}

export async function crearTrabajo(tipo: Video["tipo"], archivos: string[], opciones: Record<string, unknown>): Promise<Video> {
  const { data, error } = await sb().from("videos").insert({ tipo, archivos, opciones }).select("*").single();
  if (error || !data) throw new Error(error?.message ?? "No pude crear el trabajo");
  return data as Video;
}

/** Despierta al taller de GitHub Actions para este trabajo. */
export async function activarTaller(id: number): Promise<void> {
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  if (!token) throw new Error("Falta el permiso para activar el taller de video (GITHUB_DISPATCH_TOKEN)");
  // workflow_dispatch solo necesita el permiso "Actions: write" (no puede tocar el código).
  const r = await fetch("https://api.github.com/repos/tu-usuario/harvey/actions/workflows/video.yml/dispatches", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ref: "main", inputs: { video_id: String(id) } }),
  });
  if (!r.ok) throw new Error(`GitHub no activó el taller (${r.status})`);
}

export async function listarVideos(n = 20): Promise<(Video & { url: string | null })[]> {
  const { data, error } = await sb().from("videos").select("*").order("creado", { ascending: false }).limit(n);
  if (error) throw new Error(error.message);
  const lista = (data ?? []) as Video[];
  return Promise.all(
    lista.map(async (v) => {
      if (v.estado !== "listo" || !v.salida) return { ...v, url: null };
      const { data: f } = await sb().storage.from(BUCKET).createSignedUrl(v.salida, 3600, { download: `harvey-${v.id}.mp4` });
      return { ...v, url: f?.signedUrl ?? null };
    }),
  );
}

export const videosConfigurado = () => Boolean(process.env.GITHUB_DISPATCH_TOKEN && process.env.SUPABASE_URL);
