// Correos de campaña de Marketing BoomArt (pedido de Adrián, 22-dic-2026).
//
//  * POST con la llave de servicio (solo Studio): { correos: [{ id, asunto, html, texto, baja }] }, hasta 50.
//    `id` es una fila de marketing_envios en estado 'pendiente'. El destinatario sale SIEMPRE de esa fila, no del
//    pedido. Cada fila se reclama antes de enviar (pendiente -> enviando), así un reintento nunca duplica.
//  * POST ?baja=<token>: baja de un clic que piden Gmail y Outlook (cabecera List-Unsubscribe-Post).
//
// Desplegar con verify_jwt = false (la función valida la llave). Secrets: RESEND_API_KEY, SB_SERVICE_ROLE_KEY.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const URL_BASE = Deno.env.get("SUPABASE_URL")!;
const KEY = Deno.env.get("SB_SERVICE_ROLE_KEY")!;
const RESEND = Deno.env.get("RESEND_API_KEY")!;
const sb = createClient(URL_BASE, KEY);
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false }, 405);
  const baja = new URL(req.url).searchParams.get("baja");
  if (baja) {
    const { data } = await sb.rpc("marketing_baja", { p_token: baja });
    return json({ ok: Boolean(data?.ok) });
  }
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token || token !== KEY) return json({ ok: false, error: "No autorizado" }, 401);
  const body = await req.json().catch(() => null);
  const correos = Array.isArray(body?.correos) ? body.correos.slice(0, 50) : [];
  const res: Record<string, string> = {};
  for (const c of correos) {
    const { data: fila } = await sb.from("marketing_envios").update({ estado: "enviando" })
      .eq("id", c.id).eq("canal", "correo").eq("estado", "pendiente").select("id, correo").maybeSingle();
    if (!fila) { res[c.id] = "omitido"; continue; }
    let estado = "enviado", detalle = "";
    try {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json", "Idempotency-Key": `marketing-${fila.id}` },
        body: JSON.stringify({
          from: "BoomArt <contacto@boomart.pe>", to: fila.correo, reply_to: "contacto@boomart.pe",
          subject: String(c.asunto || "").slice(0, 150), html: String(c.html || ""), text: String(c.texto || ""),
          headers: { "List-Unsubscribe": `<${URL_BASE}/functions/v1/marketing-correos?baja=${encodeURIComponent(c.baja || "")}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
        }),
      });
      if (!r.ok) { estado = "error"; detalle = `Resend ${r.status}: ${(await r.text()).slice(0, 200)}`; }
    } catch (err) { estado = "error"; detalle = String(err).slice(0, 200); }
    await sb.from("marketing_envios").update({ estado, detalle }).eq("id", fila.id);
    res[c.id] = estado;
    await new Promise((ok) => setTimeout(ok, 550)); // Resend admite pocas llamadas por segundo
  }
  return json({ ok: true, resultados: res });
});
