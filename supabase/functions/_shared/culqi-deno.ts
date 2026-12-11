// Piezas comunes de las Edge Functions de Culqi (Deno). La lógica está en ./culqi.js.
// Secretos del servidor (Supabase → Edge Functions → Secrets), NUNCA en el código:
//   CULQI_SECRET_KEY            llave secreta de Culqi (sk_test_... mientras sea modo de prueba)
//   CULQI_WEBHOOK_USUARIO/CLAVE usuario y clave del aviso (los mismos que se pongan en el panel de Culqi)
//   SB_SERVICE_ROLE_KEY         ya existe (la usan las otras funciones)
// Opcionales: CATALOGO_BASE (por defecto https://boomart.pe), ORIGENES_EXTRA (separados por coma,
// solo para pruebas en una copia local de la web).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SB_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
export const sb = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });
export const rpc = (fn: string, args: Record<string, unknown>) => sb.rpc(fn, args) as unknown as Promise<{ data: any; error: any }>;

export const SECRET_KEY = Deno.env.get("CULQI_SECRET_KEY") ?? "";
export const CATALOGO_BASE = (Deno.env.get("CATALOGO_BASE") ?? "https://boomart.pe").replace(/\/$/, "");

const ORIGENES = new Set([
  "https://boomart.pe",
  "https://www.boomart.pe",
  ...(Deno.env.get("ORIGENES_EXTRA") ?? "").split(",").map((s) => s.trim()).filter(Boolean),
]);
export const origenValido = (o: string | null) => !!o && ORIGENES.has(o);

export const cors = (origin: string | null): Record<string, string> => ({
  "Access-Control-Allow-Origin": origenValido(origin) ? origin! : "https://boomart.pe",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
  "Vary": "Origin",
});

export function json(body: unknown, status: number, origin: string | null) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...cors(origin) } });
}

/** Lee un cuerpo JSON pequeño desde la web; null si no corresponde. */
export async function leerCuerpo(req: Request, max = 20000): Promise<Record<string, unknown> | null> {
  const raw = await req.text();
  if (raw.length > max) return null;
  try {
    const b = JSON.parse(raw);
    return b && typeof b === "object" ? b : null;
  } catch (_e) {
    return null;
  }
}
