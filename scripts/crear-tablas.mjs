// Crea las tablas de Harvey en Supabase usando supabase/esquema.sql.
// Necesita SUPABASE_DB_URL en .env.local (la "connection string" del proyecto).
// Uso: node scripts/crear-tablas.mjs
import { readFileSync } from "node:fs";
import pg from "pg";

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^"|"$/g, "")]),
);
if (!env.SUPABASE_DB_URL) {
  console.log("Falta SUPABASE_DB_URL en .env.local");
  process.exit(1);
}
const db = new pg.Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
try {
  await db.connect();
  await db.query(readFileSync("supabase/esquema.sql", "utf8"));
  const { rows } = await db.query(
    "select table_name from information_schema.tables where table_schema='public' and table_name in ('mensajes','uso') order by 1",
  );
  console.log("✔ Tablas listas:", rows.map((r) => r.table_name).join(", "));
} catch (e) {
  console.log("✘ No pude crear las tablas:", e.message.replaceAll(env.SUPABASE_DB_URL, "[oculto]"));
  process.exitCode = 1;
} finally {
  await db.end().catch(() => {});
}
