// Pago con Culqi, paso 2 (11/12/2026): cobra el pedido con el token de Culqi Checkout
// (tarjeta "tkn_..." o Yape "ype_..."). El monto sale del pedido guardado, nunca del navegador.
// Entrada: { token, codigo: "W-XXXXX", source_id }   Salida: { ok, codigo } o { ok:false, mensaje }
// DESPLIEGUE: sin verificación de JWT; se protege con origen permitido, token del registro web,
// candado de cobro de 3 minutos y máximo 8 intentos por pedido.
import { cobrar } from "../_shared/culqi.js";
import { SECRET_KEY, json, leerCuerpo, origenValido, cors, rpc } from "../_shared/culqi-deno.ts";

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { headers: cors(origin) });
  if (req.method !== "POST") return json({ ok: false }, 405, origin);
  if (!origenValido(origin)) return json({ ok: false, error: "origen" }, 403, origin);
  const cuerpo = await leerCuerpo(req, 4000);
  if (!cuerpo) return json({ ok: false, error: "datos" }, 400, origin);
  const r = await cobrar(cuerpo, { rpc, fetch, secretKey: SECRET_KEY, log: console.error });
  return json(r.body, r.status, origin);
});
