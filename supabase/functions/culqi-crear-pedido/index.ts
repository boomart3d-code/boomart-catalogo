// Pago con Culqi, paso 1 (11/12/2026): crea el pedido pendiente con precios del SERVIDOR.
// Entrada (desde el checkout): { token, tienda: "principal"|"polos", items: [{id, variante, cantidad}], destino }
// Salida: { ok, codigo: "W-XXXXX", monto (céntimos), moneda: "PEN", correo }
// Los precios que mande el navegador se ignoran. DESPLIEGUE: sin verificación de JWT (la llama
// cualquier visitante); se protege con origen permitido, token del registro web y límite por hora.
import { crearLectorCatalogo, crearPedido } from "../_shared/culqi.js";
import { CATALOGO_BASE, json, leerCuerpo, origenValido, cors, rpc } from "../_shared/culqi-deno.ts";

const catalogo = crearLectorCatalogo({ fetch, base: CATALOGO_BASE });

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { headers: cors(origin) });
  if (req.method !== "POST") return json({ ok: false }, 405, origin);
  if (!origenValido(origin)) return json({ ok: false, error: "origen" }, 403, origin);
  const cuerpo = await leerCuerpo(req);
  if (!cuerpo) return json({ ok: false, error: "datos" }, 400, origin);
  const r = await crearPedido(cuerpo, { rpc, catalogo });
  return json(r.body, r.status, origin);
});
