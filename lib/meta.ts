import "server-only";
import { guardarAjuste, leerAjuste } from "./db";

// Meta (Facebook, Instagram y anuncios) en SOLO LECTURA.
// Usa un token de usuario de larga duración (~60 días) de una app de Meta en modo
// desarrollo (Tomás es el administrador, así que no requiere revisión de Meta).
// El token vive en Supabase (ajustes.meta_token) para que Harvey lo renueve solo;
// META_ACCESS_TOKEN en Vercel sirve de respaldo inicial.
// META_PAGINAS: nombres (o parte) de las páginas a seguir, separados por coma.
// META_CUENTAS_ADS: ids de cuentas publicitarias (act_123...) separados por coma (opcional:
// si falta, se usan todas las que el token puede ver).

const GRAPH = "https://graph.facebook.com/v27.0"; // Meta exige la versión actual para anuncios

export const metaConfigurado = () => Boolean(process.env.META_APP_ID && process.env.META_APP_SECRET);

async function tokenUsuario(): Promise<string> {
  const guardado = await leerAjuste("meta_token");
  const t = guardado || process.env.META_ACCESS_TOKEN;
  if (!t) throw new Error("Meta no está conectado");
  return t;
}

export async function llamar<T>(ruta: string, params: Record<string, string> = {}, token?: string): Promise<T> {
  const url = new URL(`${GRAPH}/${ruta.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("access_token", token ?? (await tokenUsuario()));
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20000) });
  const d = (await r.json()) as T & { error?: { message: string; code: number } };
  if (!r.ok || d.error) throw new Error(`Meta: ${d.error?.message ?? r.status}`);
  return d;
}

// ---------- Token ----------
/** Cambia un token (corto o largo) por uno largo (~60 días) y lo guarda. */
export async function guardarTokenLargo(token: string): Promise<{ venceEn: number | null }> {
  const d = await llamar<{ access_token: string; expires_in?: number }>(
    "oauth/access_token",
    {
      grant_type: "fb_exchange_token",
      client_id: process.env.META_APP_ID ?? "",
      client_secret: process.env.META_APP_SECRET ?? "",
      fb_exchange_token: token,
    },
    token,
  );
  await guardarAjuste("meta_token", d.access_token);
  await guardarAjuste("meta_token_renovado", new Date().toISOString());
  return { venceEn: d.expires_in ?? null };
}

/** Días que le quedan al token (null si no se sabe). */
export async function diasToken(): Promise<number | null> {
  const t = await tokenUsuario();
  const d = await llamar<{ data: { expires_at?: number; data_access_expires_at?: number; is_valid: boolean } }>(
    "debug_token",
    { input_token: t },
    `${process.env.META_APP_ID}|${process.env.META_APP_SECRET}`,
  );
  if (!d.data.is_valid) return 0;
  const fines = [d.data.expires_at, d.data.data_access_expires_at].filter((x): x is number => Boolean(x));
  if (!fines.length) return null;
  return Math.floor((Math.min(...fines) * 1000 - Date.now()) / 864e5);
}

/** Renueva el token si tiene más de 7 días desde la última renovación. */
export async function renovarTokenSiToca(): Promise<void> {
  const ultima = await leerAjuste("meta_token_renovado");
  if (ultima && Date.now() - new Date(ultima).getTime() < 7 * 864e5) return;
  try {
    await guardarTokenLargo(await tokenUsuario());
  } catch (e) {
    console.error("[meta] no pude renovar el token:", (e as Error).message);
  }
}

// ---------- Páginas e Instagram ----------
export type Pagina = { id: string; name: string; access_token: string; instagram_business_account?: { id: string } };

/** Todas las páginas que el token administra (me/accounts) más las de META_PAGINAS_IDS. */
export async function paginas(): Promise<Pagina[]> {
  // Las páginas de portafolios comerciales no siempre salen en me/accounts:
  // META_PAGINAS_IDS permite pedirlas directo por su identificador.
  const campos = "id,name,access_token,instagram_business_account";
  const ids = (process.env.META_PAGINAS_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const [propias, extra] = await Promise.all([
    llamar<{ data: Pagina[] }>("me/accounts", { fields: campos, limit: "100" })
      .then((d) => d.data)
      .catch((e) => {
        if (!ids.length) throw e;
        console.error("[meta] me/accounts", (e as Error).message);
        return [] as Pagina[];
      }),
    Promise.all(
      ids.map((id) =>
        llamar<Pagina>(id, { fields: campos }).catch((e) => {
          console.error("[meta] página", id, (e as Error).message);
          return null;
        }),
      ),
    ),
  ]);
  const todas = new Map<string, Pagina>();
  for (const p of [...propias, ...extra]) if (p?.access_token && !todas.has(p.id)) todas.set(p.id, p);
  const filtros = (process.env.META_PAGINAS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  // Páginas que él pidió no seguir (ids o nombres en ajustes.meta_paginas_excluidas, JSON).
  const excluidas = (JSON.parse((await leerAjuste("meta_paginas_excluidas").catch(() => null)) || "[]") as string[]).map((x) => x.toLowerCase());
  const lista = [...todas.values()].filter((p) => !excluidas.includes(p.id) && !excluidas.includes(p.name.toLowerCase()));
  return filtros.length ? lista.filter((p) => filtros.some((f) => p.name.toLowerCase().includes(f))) : lista;
}

export type MetricasRed = {
  nombre: string;
  facebook: { seguidores: number | null; alcanceAyer: number | null; interaccionesAyer: number | null };
  instagram: { usuario: string; seguidores: number | null; alcanceAyer: number | null; interaccionesAyer: number | null } | null;
};

function ayerRango(): { since: string; until: string } {
  const fin = Math.floor(Date.now() / 1000);
  return { since: String(fin - 2 * 86400), until: String(fin) };
}

async function insightFacebook(p: Pagina, metrica: string): Promise<number | null> {
  // Se aceptan alternativas separadas por «|»: Meta retiró varias métricas en 2025.
  for (const m of metrica.split("|")) {
    const v = await insightFacebookUna(p, m);
    if (v !== null) return v;
  }
  return null;
}

async function insightFacebookUna(p: Pagina, metrica: string): Promise<number | null> {
  try {
    const d = await llamar<{ data: { values: { value: number }[] }[] }>(
      `${p.id}/insights`,
      { metric: metrica, period: "day", ...ayerRango() },
      p.access_token,
    );
    const v = d.data[0]?.values;
    return v?.length ? Number(v[v.length - 1].value) : null;
  } catch {
    return null; // Meta cambia los nombres de métricas seguido: si una falla, seguimos
  }
}

async function insightInstagram(id: string, token: string, metrica: string): Promise<number | null> {
  try {
    const d = await llamar<{ data: { total_value?: { value: number } }[] }>(
      `${id}/insights`,
      { metric: metrica, period: "day", metric_type: "total_value", ...ayerRango() },
      token,
    );
    return d.data[0]?.total_value?.value ?? null;
  } catch {
    return null;
  }
}

export async function metricasRedes(): Promise<MetricasRed[]> {
  const lista = await paginas();
  return Promise.all(
    lista.map(async (p) => {
      const [info, alcance, interacciones] = await Promise.all([
        llamar<{ followers_count?: number; fan_count?: number }>(p.id, { fields: "followers_count,fan_count" }, p.access_token).catch(() => ({}) as { followers_count?: number; fan_count?: number }),
        insightFacebook(p, "page_total_media_view_unique|page_impressions_unique"),
        insightFacebook(p, "page_post_engagements"),
      ]);
      let instagram: MetricasRed["instagram"] = null;
      if (p.instagram_business_account) {
        const ig = p.instagram_business_account.id;
        const [perfil, alc, inter] = await Promise.all([
          llamar<{ username: string; followers_count?: number }>(ig, { fields: "username,followers_count" }, p.access_token).catch(() => ({ username: "" }) as { username: string; followers_count?: number }),
          insightInstagram(ig, p.access_token, "reach"),
          insightInstagram(ig, p.access_token, "total_interactions"),
        ]);
        instagram = { usuario: perfil.username, seguidores: perfil.followers_count ?? null, alcanceAyer: alc, interaccionesAyer: inter };
      }
      return {
        nombre: p.name,
        facebook: { seguidores: info.followers_count ?? info.fan_count ?? null, alcanceAyer: alcance, interaccionesAyer: interacciones },
        instagram,
      };
    }),
  );
}

// ---------- Publicar (Fase 6, solo con confirmación explícita) ----------
/** Páginas donde Harvey podría publicar (nombre e id). */
export async function paginasPublicables(): Promise<{ id: string; nombre: string }[]> {
  return (await paginas()).map((p) => ({ id: p.id, nombre: p.name }));
}

/** ¿El token tiene permiso para publicar en páginas? */
export async function puedePublicar(): Promise<boolean> {
  try {
    const d = await llamar<{ data: { permission: string; status: string }[] }>("me/permissions");
    return d.data.some((p) => p.permission === "pages_manage_posts" && p.status === "granted");
  } catch {
    return false;
  }
}

/** Publica un texto en la página cuyo nombre coincide con `marca`. Devuelve el id del post. */
export async function publicarEnPagina(marca: string, mensaje: string): Promise<{ id: string; pagina: string }> {
  const lista = await paginas();
  const m = marca.toLowerCase();
  const p = lista.find((x) => x.name.toLowerCase().includes(m) || m.includes(x.name.toLowerCase()));
  if (!p) throw new Error(`No tengo acceso para publicar en una página de «${marca}».`);
  const url = new URL(`${GRAPH}/${p.id}/feed`);
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ message: mensaje, access_token: p.access_token }),
    cache: "no-store",
  });
  const d = (await r.json()) as { id?: string; error?: { message: string } };
  if (!r.ok || !d.id) throw new Error(`Meta no publicó: ${d.error?.message ?? r.status}`);
  return { id: d.id, pagina: p.name };
}

// ---------- Anuncios ----------
export type Campana = {
  cuenta: string;
  campana: string;
  gasto: number;
  moneda: string;
  impresiones: number;
  clics: number;
  ctr: number;
  cpc: number;
  compras: number;
};

const TIPOS_COMPRA = ["purchase", "omni_purchase", "offsite_conversion.fb_pixel_purchase", "onsite_web_purchase"];

async function cuentasAds(): Promise<{ id: string; name: string; currency: string }[]> {
  const elegidas = (process.env.META_CUENTAS_ADS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const d = await llamar<{ data: { id: string; name: string; currency: string; account_status: number }[] }>("me/adaccounts", {
    fields: "id,name,currency,account_status",
    limit: "50",
  });
  // Cuentas que él pidió no seguir (ids act_… en ajustes.meta_cuentas_ads_excluidas, JSON).
  const excluidas = JSON.parse((await leerAjuste("meta_cuentas_ads_excluidas").catch(() => null)) || "[]") as string[];
  return d.data.filter((c) => !excluidas.includes(c.id) && (elegidas.length ? elegidas.includes(c.id) : c.account_status === 1));
}

/** Campañas con su rendimiento. periodo: today | yesterday | last_7d | this_month */
export async function campanas(periodo = "yesterday"): Promise<Campana[]> {
  const cuentas = await cuentasAds();
  const listas = await Promise.all(
    cuentas.map(async (c) => {
      const d = await llamar<{
        data: { campaign_name: string; spend: string; impressions: string; clicks: string; ctr: string; cpc?: string; actions?: { action_type: string; value: string }[] }[];
      }>(`${c.id}/insights`, {
        level: "campaign",
        date_preset: periodo,
        fields: "campaign_name,spend,impressions,clicks,ctr,cpc,actions",
        limit: "100",
      });
      return d.data.map<Campana>((f) => {
        const compras = (f.actions ?? [])
          .filter((a) => TIPOS_COMPRA.includes(a.action_type))
          .reduce((m, a) => Math.max(m, Number(a.value)), 0);
        return {
          cuenta: c.name,
          campana: f.campaign_name,
          gasto: Number(f.spend),
          moneda: c.currency,
          impresiones: Number(f.impressions),
          clics: Number(f.clicks),
          ctr: Number(f.ctr),
          cpc: Number(f.cpc ?? 0),
          compras,
        };
      });
    }),
  );
  return listas.flat().sort((a, b) => b.gasto - a.gasto);
}

export function campanasComoTexto(lista: Campana[]): string {
  if (!lista.length) return "(sin campañas con gasto en ese período)";
  const $ = (n: number, m: string) => new Intl.NumberFormat("es-CL", { style: "currency", currency: m, maximumFractionDigits: 0 }).format(n);
  return lista
    .map((c) => `- ${c.cuenta} · «${c.campana}»: gasto ${$(c.gasto, c.moneda)}, ${c.compras} compras, CTR ${c.ctr.toFixed(2)}%, CPC ${$(c.cpc, c.moneda)}, ${c.clics} clics`)
    .join("\n");
}

export function redesComoTexto(lista: MetricasRed[]): string {
  if (!lista.length) return "(sin páginas)";
  const n = (x: number | null) => (x === null ? "s/d" : x.toLocaleString("es-CL"));
  return lista
    .map(
      (r) =>
        `- ${r.nombre}: Facebook ${n(r.facebook.seguidores)} seguidores, alcance ayer ${n(r.facebook.alcanceAyer)}, interacciones ayer ${n(r.facebook.interaccionesAyer)}` +
        (r.instagram
          ? `; Instagram @${r.instagram.usuario} ${n(r.instagram.seguidores)} seguidores, alcance ayer ${n(r.instagram.alcanceAyer)}, interacciones ayer ${n(r.instagram.interaccionesAyer)}`
          : "; sin Instagram vinculado"),
    )
    .join("\n");
}

// ---------- Acciones en campañas (requiere el permiso ads_management y SIEMPRE el «sí» de él) ----------
/** Pausa, activa o cambia el presupuesto diario de una campaña buscada por nombre. */
export async function accionCampana(nombre: string, accion: "pausar" | "activar" | "presupuesto", presupuestoDiario?: number): Promise<string> {
  const cuentas = await cuentasAds();
  const todas = (
    await Promise.all(
      cuentas.map(async (c) => {
        const d = await llamar<{ data: { id: string; name: string; status: string; daily_budget?: string }[] }>(`${c.id}/campaigns`, {
          fields: "id,name,status,daily_budget",
          limit: "100",
        });
        return d.data.map((x) => ({ ...x, moneda: c.currency }));
      }),
    )
  ).flat();
  const buscada = todas.find((x) => x.name.toLowerCase().includes(nombre.toLowerCase()));
  if (!buscada) return `No encontré una campaña parecida a «${nombre}». Campañas: ${todas.map((x) => x.name).slice(0, 10).join(", ") || "ninguna"}.`;
  const params: Record<string, string> = {};
  if (accion === "pausar") params.status = "PAUSED";
  if (accion === "activar") params.status = "ACTIVE";
  if (accion === "presupuesto") {
    if (!presupuestoDiario || presupuestoDiario <= 0) return "Falta el presupuesto diario.";
    if (!buscada.daily_budget) return "Esa campaña no usa presupuesto diario a nivel de campaña (se define en los conjuntos de anuncios); hay que cambiarlo en el Administrador de anuncios.";
    params.daily_budget = String(Math.round(presupuestoDiario)); // CLP no tiene centavos
  }
  try {
    const url = new URL(`${GRAPH}/${buscada.id}`);
    const cuerpo = new URLSearchParams({ ...params, access_token: await tokenUsuario() });
    const r = await fetch(url, { method: "POST", body: cuerpo, signal: AbortSignal.timeout(20000) });
    const d = (await r.json()) as { success?: boolean; error?: { message: string; code: number } };
    if (!r.ok || d.error) {
      if (d.error?.code === 200 || /permission|ads_management/i.test(d.error?.message ?? ""))
        return "Meta no me deja cambiar campañas todavía: falta que él otorgue el permiso de gestión de anuncios (ads_management).";
      return `Meta respondió: ${d.error?.message ?? r.status}`;
    }
  } catch (e) {
    return `No pude hablar con Meta: ${(e as Error).message}`;
  }
  return accion === "presupuesto"
    ? `Presupuesto diario de «${buscada.name}» cambiado a ${presupuestoDiario} ${buscada.moneda}.`
    : `Campaña «${buscada.name}» ${accion === "pausar" ? "pausada" : "activada"}.`;
}
