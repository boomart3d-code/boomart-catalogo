// Pago con Culqi, aviso (webhook) (11/12/2026). Culqi lo llama cuando cambia un cargo.
// No confía en el aviso: vuelve a consultar el cargo en la API de Culqi, compara monto y moneda
// con el pedido guardado y lo marca pagado. Avisos repetidos no duplican nada.
// DESPLIEGUE: sin verificación de JWT. En el panel de Culqi (modo de prueba) registrar la URL
// https://<proyecto>.supabase.co/functions/v1/culqi-webhook con usuario y clave
// (= CULQI_WEBHOOK_USUARIO y CULQI_WEBHOOK_CLAVE).
import { webhook } from "../_shared/culqi.js";
import { SECRET_KEY, rpc } from "../_shared/culqi-deno.ts";

const USUARIO = Deno.env.get("CULQI_WEBHOOK_USUARIO") ?? "";
const CLAVE = Deno.env.get("CULQI_WEBHOOK_CLAVE") ?? "";

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("", { status: 405 });
  const cuerpoTexto = await req.text();
  if (cuerpoTexto.length > 100000) return new Response("", { status: 413 });
  const r = await webhook(
    { cuerpoTexto, autorizacion: req.headers.get("authorization") },
    { rpc, fetch, secretKey: SECRET_KEY, usuario: USUARIO, clave: CLAVE, log: console.error },
  );
  return new Response(JSON.stringify(r.body), { status: r.status, headers: { "Content-Type": "application/json" } });
});
