// Jugadas del ajedrez online (boomart.pe/juegos/ajedrez/): valida cada jugada con las reglas y la anota.
//
// DESPLIEGUE: verificación de JWT DESACTIVADA (la llama cualquier jugador). Se protege con la llave secreta de cada jugador
// (la base solo guarda su huella), origen permitido y tamaño máximo. Lo demás (crear, unirse, chat, reloj) va directo a la base.
// Secret: SB_SERVICE_ROLE_KEY (el mismo que usan las otras funciones).
import "./reglas.js";
import { mover } from "./logica.js";

const URL_BASE = Deno.env.get("SUPABASE_URL")!;
const LLAVE = Deno.env.get("SB_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ORIGENES = new Set(["https://boomart.pe", "https://www.boomart.pe"]);

const rpc = async (nombre: string, datos: unknown) => {
  const r = await fetch(`${URL_BASE}/rest/v1/rpc/${nombre}`, {
    method: "POST",
    headers: { apikey: LLAVE, Authorization: `Bearer ${LLAVE}`, "Content-Type": "application/json" },
    body: JSON.stringify(datos),
  });
  if (!r.ok) throw new Error(`${nombre} ${r.status}`);
  return await r.json();
};

Deno.serve(async (req) => {
  const origen = req.headers.get("origin") ?? "";
  const cab = {
    "Access-Control-Allow-Origin": ORIGENES.has(origen) ? origen : "https://boomart.pe",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, apikey",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
  const di = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...cab, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cab });
  if (req.method !== "POST") return di({ ok: false, error: "metodo" }, 405);
  if (!ORIGENES.has(origen)) return di({ ok: false, error: "origen" }, 403);
  let d: unknown;
  try {
    const t = await req.text();
    if (t.length > 1000) return di({ ok: false, error: "datos" }, 413);
    d = JSON.parse(t);
  } catch { return di({ ok: false, error: "datos" }, 400); }
  try {
    // deno-lint-ignore no-explicit-any
    return di(await mover(d as any, rpc, (globalThis as any).Ajedrez));
  } catch (e) {
    console.error("ajedrez-mover", e instanceof Error ? e.message : "error");
    return di({ ok: false, error: "interno" }, 500);
  }
});
