import "server-only";
import { actualizarBorrador, borradorPorId, type Borrador } from "./db";
import { metaConfigurado, publicarEnPagina, puedePublicar } from "./meta";

/** Texto final del post (texto + hashtags). */
export function textoPost(b: Pick<Borrador, "texto" | "hashtags">): string {
  return b.hashtags.trim() ? `${b.texto.trim()}\n\n${b.hashtags.trim()}` : b.texto.trim();
}

/**
 * Publica un borrador en Facebook. SOLO se llama después de una confirmación
 * explícita de Tomás (botón "Sí, publicar" o un "sí" por voz).
 */
export async function publicarBorrador(id: number): Promise<string> {
  const b = await borradorPorId(id);
  if (!b) throw new Error("No encontré ese borrador.");
  if (b.estado === "publicado") return `Ese borrador ya estaba publicado.`;
  if (!metaConfigurado()) throw new Error("Meta no está conectado.");
  if (!(await puedePublicar())) {
    throw new Error("Aún no tengo permiso de Meta para publicar (falta pages_manage_posts).");
  }
  const r = await publicarEnPagina(b.marca, textoPost(b));
  await actualizarBorrador(id, { estado: "publicado", publicado_id: r.id, publicado_en: new Date().toISOString() });
  return `Publicado en la página de Facebook «${r.pagina}».`;
}

/** ¿El mensaje del usuario es una confirmación clara? */
export function esConfirmacion(texto: string): boolean {
  const t = texto.toLowerCase();
  if (/\bno\b|todav[ií]a no|espera|mejor no/.test(t)) return false;
  return /\b(s[ií]|publ[ií]ca(lo|la)?|env[ií]a(lo|la)?|p[aá]usa(la|lo)?|act[ií]va(la|lo)?|hazlo|dale|confirmo|adelante|h[aá]gale|de una)\b/.test(t);
}
