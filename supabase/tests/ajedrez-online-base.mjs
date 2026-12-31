// Base local descartable (PGlite: Postgres dentro de Node) con la migración del ajedrez online. Nunca toca producción.
// PGLITE=<carpeta con node_modules/@electric-sql/pglite>
import fs from "node:fs"; import path from "node:path"; import { createRequire } from "node:module"; import { fileURLToPath, pathToFileURL } from "node:url";
import { mover } from "../functions/ajedrez-mover/logica.js";
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."), req = createRequire(import.meta.url);
const dist = path.join(process.env.PGLITE, "node_modules/@electric-sql/pglite/dist");
export async function base() {
  const { PGlite } = await import(pathToFileURL(path.join(dist, "index.js")).href), { pgcrypto } = await import(pathToFileURL(path.join(dist, "contrib/pgcrypto.js")).href);
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema extensions; create extension pgcrypto schema extensions; create schema realtime; create table realtime.avisos(tema text);
    create function realtime.send(p jsonb, e text, t text, x boolean) returns void language sql as $$ insert into realtime.avisos values (t) $$; alter default privileges in schema public grant execute on functions to anon, authenticated, service_role; alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;`);
  const sql = fs.readFileSync(path.join(RAIZ, "supabase/migrations/202612310001_ajedrez_online.sql"), "utf8");
  await db.exec(sql); await db.exec(sql);                     // dos veces: debe poder repetirse
  const Ajedrez = req("../../juegos/ajedrez/reglas.js");
  let fila = Promise.resolve();
  const rpc = (nombre, d, rol = "anon", ip = "1.1.1.1") => (fila = fila.catch(() => {}).then(async () => {
    const k = Object.keys(d || {});
    await db.exec(`set role ${rol}`); await db.query("select set_config('request.headers', $1, false)", [JSON.stringify({ "x-forwarded-for": ip })]);
    try { return (await db.query(`select public.${nombre}(${k.map((x, i) => `${x} => $${i + 1}`).join(", ")}) as r`, k.map((x) => d[x]))).rows[0].r; } finally { await db.exec("reset role"); }
  }));
  const juega = (d) => mover(d, (n, x) => rpc(n, x, "service_role"), Ajedrez);
  return { db, rpc, juega, vuelta: () => db.exec(fs.readFileSync(path.join(RAIZ, "supabase/rollback/202612310001_ajedrez_online_rollback.sql"), "utf8")) };
}
