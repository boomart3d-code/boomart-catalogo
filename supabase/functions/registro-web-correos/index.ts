// Correos del registro web (pedido de Adrián, 2026-10-15).
//
//  * "bienvenida" -> al CLIENTE apenas se registra en boomart.pe: agradece, le
//    confirma que su registro quedó hecho, le cuenta de la ruleta de descuento
//    (desde 2026-12-01 reemplaza al cupón del 10 %; desde 2026-12-12 vale para el
//    medio de pago elegido al girar, finalizando la compra en la web) e incluye el
//    botón "Confirmar mi registro" (no bloquea nada; marca el correo confirmado).
//  * "aviso_registro" / "aviso_actualizacion" -> a BoomArt, con los datos y el
//    CÓDIGO para importarlo en BoomArt Studio (Clientes web > Importar por código).
//  * "cupon_ruleta" (2026-12-01) -> al CLIENTE cuando gana un cupón NAV-XXXXXX en la ruleta
//    navideña (ref = código): porcentaje, vencimiento, medio de pago y condiciones.
//  * "aviso_pedido" (2026-10-16) -> a BoomArt cuando el cliente envía un pedido
//    desde la web (ref = código W-XXXXX): productos, total, pago y entrega. El
//    pedido queda "por validar" en la bandeja de Studio; NO es una venta todavía.
//    Si lo pagó con Culqi, el correo lo marca PAGADO (pago ya consultado en Culqi).
//  * "pago_confirmado" (2026-12-11) -> al CLIENTE cuando Culqi confirma su pago en línea.
//  * Enlaces de compra (19-dic-2026): si el pedido vino de un enlace de Venta BA (extras.enlaces), el
//    "aviso_pedido" lo dice en el asunto y en una franja arriba, para que Adrián lo reconozca al vuelo.
//
// La dispara la función SQL registro_web_guardar (pg_net) con {cliente_id}; el
// cron de remarketing la vuelve a llamar sin cuerpo para reintentar lo que haya
// quedado pendiente. Es idempotente: cada correo se "reclama" en
// clientes_web_correos (enviado_en = 'epoch' -> now()) antes de enviarse, así que
// nunca sale dos veces aunque la llamen varias veces. verify_jwt = false.
//
// Secrets: RESEND_API_KEY, SB_SERVICE_ROLE_KEY (los mismos de send-cart-reminders).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SB_SERVICE_ROLE_KEY")!;
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY")!;
const ADMIN_TO = "boomart.3d@gmail.com";
const SITE = "https://boomart.pe";
const EPOCH = "1970-01-01T00:00:00+00:00";

const sb = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

const DOC_LABELS: Record<string, string> = { dni: "DNI", ce: "Carné de extranjería", pasaporte: "Pasaporte" };
const DELIVERY_LABELS: Record<string, string> = {
  indriver: "Envío local (InDrive)",
  shalom: "Envío por Shalom",
  olva: "Envío por Olva",
  pickup: "Recojo coordinado",
};

function esc(value: unknown): string {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as Record<string, string>)[c],
  );
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function firstName(full: string): string {
  return String(full || "").trim().split(/\s+/)[0] || "";
}

function deliveryText(c: any): string {
  if (c.delivery_method === "indriver") {
    return [c.local_district, c.local_address, c.local_reference].filter(Boolean).join(" · ") || "(sin dirección)";
  }
  if (c.delivery_method === "shalom" || c.delivery_method === "olva") {
    const place = [c.shalom_district, c.shalom_province, c.shalom_department].filter(Boolean).join(", ");
    return [c.shalom_name, c.shalom_address, place].filter(Boolean).join(" · ") || "(sin agencia)";
  }
  if (c.delivery_method === "pickup") return "Recojo coordinado con BoomArt";
  return "(no indicó — coordinar por WhatsApp)";
}

function shell(title: string, body: string) {
  return `
  <div style="background:#f4f0e8;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #d8d2c9;">
      <div style="background:#0b0b0b;padding:18px 24px;border-bottom:4px solid #e1132f;">
        <img src="${SITE}/assets/boomart-logo-1.png" width="140" alt="BoomArt" style="display:block;max-width:140px;height:auto;">
      </div>
      <div style="padding:26px 26px 24px;">
        <h1 style="margin:0 0 14px;color:#0b0b0b;font-size:22px;line-height:1.3;">${title}</h1>
        ${body}
      </div>
    </div>
  </div>`;
}

function welcomeHtml(c: any, confirmToken: string) {
  const name = esc(firstName(c.full_name));
  const confirmUrl = `${SITE}/?confirmar=${encodeURIComponent(confirmToken)}`;
  const coupon = `<div style="margin:0 0 20px;padding:16px 18px;background:#f4f0e8;border-left:4px solid #e1132f;">
         <p style="margin:0 0 6px;color:#0b0b0b;font-size:17px;font-weight:700;">Gira la ruleta y gana hasta 25 % de descuento</p>
         <p style="margin:0;color:#514c46;font-size:14px;line-height:1.55;">Al finalizar tu compra en <strong>boomart.pe</strong> gira la ruleta navideña y gana un cupón de descuento. El cupón se aplica automáticamente en el resumen de tu compra, y después de cada compra validada puedes volver a girar.</p>
       </div>`;
  return shell(
    `¡Gracias por registrarte${name ? `, ${name}` : ""}!`,
    `<p style="margin:0 0 14px;color:#2e2b28;font-size:16px;line-height:1.55;">Tu registro en <strong>boomart.pe</strong> quedó hecho. Con tus datos ya podemos atender tus pedidos más rápido.</p>
     ${coupon}
     <p style="margin:0 0 18px;color:#2e2b28;font-size:15px;line-height:1.55;">Por favor, confirma que este correo es tuyo:</p>
     <div style="text-align:center;margin:0 0 22px;">
       <a href="${confirmUrl}" style="background:#e1132f;color:#ffffff;padding:14px 28px;text-decoration:none;display:inline-block;font-size:16px;font-weight:700;">Confirmar mi registro</a>
     </div>
     <p style="margin:0 0 6px;color:#514c46;font-size:14px;line-height:1.55;">¿Dudas sobre medidas, materiales o entregas? Respóndenos este correo o escríbenos por WhatsApp al 925 666 542.</p>
     <p style="margin:18px 0 0;color:#6f6961;font-size:12px;line-height:1.5;">Recibes este correo porque te registraste en boomart.pe con ${esc(c.email)}. Si no fuiste tú, puedes ignorarlo.</p>`,
  );
}

function couponDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("es-PE", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Lima" });
  } catch (_err) {
    return "";
  }
}

function couponHtml(c: any, g: any) {
  const name = esc(firstName(c.full_name));
  const vence = couponDate(g.vence_en);
  return shell(
    `🎄 ¡Ganaste ${esc(g.porcentaje)} % de descuento${name ? `, ${name}` : ""}!`,
    `<p style="margin:0 0 16px;color:#2e2b28;font-size:16px;line-height:1.55;">Este es tu cupón de la <strong>Ruleta navideña BoomArt</strong>:</p>
     <div style="margin:0 0 18px;padding:18px;border:2px dashed #c8922e;background:#fbf6ea;text-align:center;">
       <p style="margin:0 0 6px;color:#6f6961;font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;">Tu cupón</p>
       <p style="margin:0 0 6px;font-family:Consolas,monospace;font-size:30px;font-weight:700;letter-spacing:3px;color:#c8102e;">${esc(g.codigo)}</p>
       <p style="margin:0;color:#0b0b0b;font-size:16px;font-weight:700;">${esc(g.porcentaje)} % de descuento · válido hasta el ${esc(vence)}</p>
     </div>
     <p style="margin:0 0 8px;color:#2e2b28;font-size:15px;line-height:1.55;"><strong>¿Cómo lo uso?</strong> Compra en <strong>boomart.pe</strong> con tu mismo registro (tu número de WhatsApp): el cupón se aplica automáticamente en el resumen de tu compra.</p>
     <ul style="margin:0 0 16px;padding-left:20px;color:#514c46;font-size:14px;line-height:1.6;">
       <li>Válido pagando con ${g.medio === "linea" ? "tarjeta o Yape en línea en boomart.pe" : "Yape, Plin o transferencia bancaria"}.</li>
       <li>Es personal: solo funciona con tu registro y se usa en una sola compra.</li>
       <li>Se descuenta del total de tus productos; el envío se coordina aparte.</li>
       <li>Cuando validemos tu compra con el cupón, podrás girar la ruleta otra vez.</li>
     </ul>
     <div style="text-align:center;margin:0 0 20px;">
       <a href="${SITE}/?src=cupon-ruleta" style="background:#e1132f;color:#ffffff;padding:14px 28px;text-decoration:none;display:inline-block;font-size:16px;font-weight:700;">Usar mi cupón en boomart.pe</a>
     </div>
     <p style="margin:0;color:#6f6961;font-size:12px;line-height:1.5;">¿Dudas? Respóndenos este correo o escríbenos por WhatsApp al 925 666 542.</p>`,
  );
}

function adminHtml(c: any, code: string, isUpdate: boolean) {
  const rows: [string, string][] = [
    ["Nombre", c.full_name],
    ["WhatsApp", c.phone],
    ["Correo", c.email],
    ["Documento", `${DOC_LABELS[c.document_type] || c.document_type} ${c.document_number}`],
    ["Entrega", DELIVERY_LABELS[c.delivery_method] || "No indicó"],
    ["Dirección / agencia", deliveryText(c)],
    ["Registrado desde", c.origen || "boomart.pe"],
    ["Fecha", new Date(c.actualizado_en || c.creado_en).toLocaleString("es-PE", { timeZone: "America/Lima" })],
  ];
  const rowsHtml = rows.map(([label, value]) => `
    <tr>
      <td style="padding:6px 10px;color:#6f6961;font-size:14px;white-space:nowrap;vertical-align:top;">${esc(label)}</td>
      <td style="padding:6px 10px;color:#0b0b0b;font-size:14px;font-weight:700;">${esc(value)}</td>
    </tr>`).join("");
  return shell(
    isUpdate ? "Cliente actualizó sus datos en boomart.pe" : "Nuevo cliente registrado en boomart.pe",
    `<p style="margin:0 0 6px;color:#514c46;font-size:14px;">Código para importarlo en BoomArt Studio:</p>
     <p style="margin:0 0 18px;font-family:Consolas,monospace;font-size:28px;font-weight:700;letter-spacing:2px;color:#e1132f;">${esc(code)}</p>
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #d8d2c9;">${rowsHtml}</table>
     <p style="margin:18px 0 0;color:#6f6961;font-size:12px;line-height:1.5;">BoomArt Studio → Clientes web → pega el código en «Importar por código». ${isUpdate ? "El cliente ya existía; Studio lo actualizará por su teléfono." : ""} Aviso interno: el cliente no recibe este correo.</p>`,
  );
}

function money(n: unknown): string {
  return `S/ ${Number(n || 0).toFixed(2)}`;
}

// Número de WhatsApp del cliente para el enlace wa.me (Perú: 9 dígitos -> 51 + número).
function waNumber(phone: unknown): string {
  const d = String(phone || "").replace(/\D/g, "");
  return /^9\d{8}$/.test(d) ? `51${d}` : d;
}

// Mensaje listo para que BoomArt se lo mande por WhatsApp al cliente que pagó en línea (16/12/2026).
function mensajeCliente(c: any, p: any): string {
  const nombre = firstName(c.full_name);
  const productos = (Array.isArray(p.items) ? p.items : [])
    .map((it: any) => `${it.cantidad} × ${it.nombre}${it.variante ? ` (${it.variante})` : ""}`).join(", ");
  return [
    `¡Hola${nombre ? `, ${nombre}` : ""}! 👋 Te saluda Adrián, de BoomArt.`,
    "",
    `Recibimos tu pago de ${money(p.total)} por tu pedido ${p.codigo}${productos ? `: ${productos}` : ""}. ¡Muchas gracias por confiar en nosotros! 🙌`,
    "",
    "En breve te envío tu comprobante de pago y ya iniciamos la fabricación de tu pedido en nuestro taller. Te iré contando cada avance por aquí.",
    "",
    `📦 Entrega: ${p.destino || deliveryText(c)}. Por este mismo chat coordinamos el envío contigo.`,
    "",
    "Cualquier consulta, estoy a un mensaje de distancia. ✨",
  ].join("\n");
}

function bloqueWhatsapp(c: any, p: any): string {
  const msg = mensajeCliente(c, p);
  const num = waNumber(c.phone);
  const nombre = firstName(c.full_name) || "cliente";
  const boton = /^\d{8,15}$/.test(num)
    ? `<a href="https://wa.me/${num}?text=${encodeURIComponent(msg)}" style="background:#25d366;color:#ffffff;padding:14px 22px;text-decoration:none;display:inline-block;font-size:16px;font-weight:700;border-radius:6px;">Enviar por WhatsApp a ${esc(nombre)}</a>
       <p style="margin:10px 0 0;font-size:12px;color:#6f6961;line-height:1.5;">El botón abre el chat de ${esc(nombre)} con el mensaje ya escrito: solo revísalo y envíalo. También puedes copiar el texto.</p>`
    : `<p style="margin:0;font-size:12px;color:#6f6961;">Copia el texto y envíalo al WhatsApp ${esc(c.phone)}.</p>`;
  return `<div style="margin:18px 0 0;padding:16px;border:2px solid #25d366;background:#f0fbf4;">
     <p style="margin:0 0 10px;font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#0a7a2f;">💬 Mensaje listo para ${esc(nombre)}</p>
     <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#0b0b0b;">${esc(msg).replace(/\n/g, "<br>")}</p>
     ${boton}
   </div>`;
}

// Códigos de enlace de compra de Venta BA con los que se hizo el pedido (19-dic-2026).
function enlacesDe(p: any): string[] {
  const e = p?.extras?.enlaces;
  return Array.isArray(e) ? e.map((x: unknown) => String(x)).filter((x: string) => /^[A-Z0-9]{6}$/.test(x)) : [];
}

function orderHtml(c: any, p: any) {
  const items = (Array.isArray(p.items) ? p.items : []).map((it: any) => `
    <tr>
      <td style="padding:6px 10px;font-size:14px;color:#0b0b0b;">${esc(it.cantidad)} × ${esc(it.nombre)}${it.variante ? ` <span style="color:#6f6961;">(${esc(it.variante)})</span>` : ""}</td>
      <td style="padding:6px 10px;font-size:14px;color:#0b0b0b;text-align:right;white-space:nowrap;">${esc(money(it.subtotal))}</td>
    </tr>`).join("");
  const totals: [string, string][] = [["Subtotal", money(p.subtotal)]];
  if (p.cupon) {
    const label = p.ruleta_codigo
      ? `Cupón ${p.ruleta_codigo} (${p.ruleta_porcentaje} %)`
      : p.ruleta_porcentaje ? `Descuento ruleta ${p.ruleta_porcentaje} %` : "Descuento";
    totals.push([label, `- ${money(p.descuento)}`]);
  } else if (Number(p.descuento) > 0) {
    totals.push(["Promoción por packs", `- ${money(p.descuento)}`]);
  }
  totals.push(["Total", money(p.total)]);
  const pagadoCulqi = p.pago_pasarela === "culqi" && p.pago_verificado;
  const pago = pagadoCulqi
    ? `<span style="color:#0a7a2f;">PAGADO en línea con Culqi</span> · ${esc(money(p.total))} · cargo ${esc(p.pago_ref)}`
    : p.pago_con_tarjeta
    ? `Tarjeta (${esc(p.metodo_pago_label || "pasarela")}) — por confirmar`
    : `${esc(p.metodo_pago_label || p.metodo_pago || "—")} · ${p.modalidad === "adelanto" ? "adelanto" : "pago total"} de ${esc(money(p.monto_a_pagar))}`;
  const rows: [string, string][] = [
    ["Cliente", c.full_name],
    ["WhatsApp", c.phone],
    ["Documento", `${DOC_LABELS[c.document_type] || c.document_type} ${c.document_number}`],
    ["Entrega", p.destino || deliveryText(c)],
  ];
  const rowsHtml = rows.map(([label, value]) => `
    <tr>
      <td style="padding:6px 10px;color:#6f6961;font-size:14px;white-space:nowrap;vertical-align:top;">${esc(label)}</td>
      <td style="padding:6px 10px;color:#0b0b0b;font-size:14px;font-weight:700;">${esc(value)}</td>
    </tr>`).join("");
  const alerts = (Array.isArray(p.alertas) ? p.alertas : []).map((a: string) =>
    `<p style="margin:0 0 6px;padding:8px 10px;background:#fff4e5;border-left:4px solid #e08a00;color:#5a3a00;font-size:13px;">⚠ ${esc(a)}</p>`).join("");
  const pie = pagadoCulqi
    ? "Culqi ya confirmó el pago (consultado en su API). Falta preparar el pedido y registrarlo en BoomArt Studio → Pedidos web por validar. Aviso interno: el cliente recibe su propio correo de confirmación."
    : "Aún NO es una venta: revisa el pago y valídalo en BoomArt Studio → Pedidos web por validar. Aviso interno: el cliente no recibe este correo.";
  return shell(
    pagadoCulqi ? "Nuevo pedido web PAGADO" : "Nuevo pedido web por validar",
    `<p style="margin:0 0 6px;color:#514c46;font-size:14px;">Código del pedido:</p>
     <p style="margin:0 0 16px;font-family:Consolas,monospace;font-size:28px;font-weight:700;letter-spacing:2px;color:#e1132f;">${esc(p.codigo)}</p>
     ${enlacesDe(p).length ? `<p style="margin:0 0 10px;padding:10px 12px;background:#eef4ff;border-left:4px solid #2a5bd7;color:#13306e;font-size:14px;font-weight:700;">🔗 Comprado con tu enlace de compra ${esc(enlacesDe(p).join(", "))} (Venta BA). El enlace ya quedó como usado.</p>` : ""}
     ${alerts}
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #d8d2c9;">${items}</table>
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #d8d2c9;margin-bottom:10px;">
       ${totals.map(([l, v]) => `<tr><td style="padding:4px 10px;font-size:14px;color:#514c46;">${esc(l)}</td><td style="padding:4px 10px;font-size:14px;font-weight:700;text-align:right;">${esc(v)}</td></tr>`).join("")}
     </table>
     <p style="margin:0 0 12px;font-size:14px;color:#0b0b0b;"><strong>Pago:</strong> ${pago}</p>
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #d8d2c9;">${rowsHtml}</table>
     ${pagadoCulqi ? bloqueWhatsapp(c, p) : ""}
     <p style="margin:18px 0 0;color:#6f6961;font-size:12px;line-height:1.5;">${esc(pie)}</p>`,
  );
}

// Correo al cliente cuando Culqi confirma su pago (11/12/2026).
function paidHtml(c: any, p: any) {
  const items = (Array.isArray(p.items) ? p.items : []).map((it: any) => `
    <tr>
      <td style="padding:6px 10px;font-size:14px;color:#0b0b0b;">${esc(it.cantidad)} × ${esc(it.nombre)}${it.variante ? ` <span style="color:#6f6961;">(${esc(it.variante)})</span>` : ""}</td>
      <td style="padding:6px 10px;font-size:14px;color:#0b0b0b;text-align:right;white-space:nowrap;">${esc(money(it.subtotal))}</td>
    </tr>`).join("");
  const descuento = Number(p.descuento) > 0
    ? `<tr><td style="padding:4px 10px;font-size:14px;color:#514c46;">${esc(p.ruleta_codigo ? `Cupón ${p.ruleta_codigo} (${p.ruleta_porcentaje} %)` : "Promoción por packs")}</td><td style="padding:4px 10px;font-size:14px;font-weight:700;text-align:right;">- ${esc(money(p.descuento))}</td></tr>`
    : "";
  return shell(
    `¡Gracias, ${esc(firstName(c.full_name))}! Tu pago está confirmado`,
    `<p style="margin:0 0 6px;color:#514c46;font-size:14px;">Número de pedido:</p>
     <p style="margin:0 0 16px;font-family:Consolas,monospace;font-size:28px;font-weight:700;letter-spacing:2px;color:#e1132f;">${esc(p.codigo)}</p>
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #d8d2c9;">${items}</table>
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #d8d2c9;margin-bottom:12px;">
       ${descuento}
       <tr><td style="padding:4px 10px;font-size:14px;color:#514c46;">Total pagado</td><td style="padding:4px 10px;font-size:14px;font-weight:700;text-align:right;">${esc(money(p.total))}</td></tr>
     </table>
     <p style="margin:0 0 10px;font-size:14px;color:#0b0b0b;line-height:1.55;"><strong>Entrega:</strong> ${esc(p.destino || deliveryText(c))}</p>
     <p style="margin:0 0 10px;font-size:14px;color:#0b0b0b;line-height:1.55;">Ya empezamos a preparar tu pedido. Te escribiremos por WhatsApp para coordinar la entrega; el envío se paga aparte al courier.</p>
     <p style="margin:0 0 0;font-size:14px;color:#0b0b0b;line-height:1.55;">¿Dudas? Escríbenos al WhatsApp 925 666 542 con tu número de pedido o visita <a href="https://boomart.pe" style="color:#e1132f;">boomart.pe</a>.</p>`,
  );
}

async function sendEmail(to: string, subject: string, html: string) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: "BoomArt <contacto@boomart.pe>", to, reply_to: "contacto@boomart.pe", subject, html }),
  });
  if (!response.ok) throw new Error(`Resend ${response.status}: ${await response.text()}`);
}

async function processRow(row: any) {
  // Reclamar el envío: solo una llamada puede pasar de 'epoch' a now().
  const { data: claimed } = await sb
    .from("clientes_web_correos")
    .update({ enviado_en: new Date().toISOString() })
    .eq("id", row.id)
    .eq("enviado_en", EPOCH)
    .select("id")
    .maybeSingle();
  if (!claimed) return "ya_enviado";

  const { data: c, error } = await sb.from("clientes_web").select("*").eq("id", row.cliente_id).maybeSingle();
  if (error || !c) return "sin_cliente";
  try {
    if (row.tipo === "bienvenida") {
      await sendEmail(c.email, "Tu registro en BoomArt está listo · gira la ruleta y gana hasta 25 %", welcomeHtml(c, row.ref));
    } else if (row.tipo === "cupon_ruleta") {
      const { data: g } = await sb.from("ruleta_giros").select("codigo, porcentaje, vence_en, cliente_id, medio")
        .eq("codigo", row.ref).maybeSingle();
      if (!g || g.cliente_id !== c.id) throw new Error(`cupon ${row.ref} no encontrado`);
      await sendEmail(c.email, `🎄 Tu cupón ${g.codigo}: ${g.porcentaje} % de descuento en BoomArt`, couponHtml(c, g));
    } else if (row.tipo === "aviso_pedido") {
      const { data: p } = await sb.from("pedidos_web").select("*").eq("codigo", row.ref).maybeSingle();
      if (!p) throw new Error(`pedido ${row.ref} no encontrado`);
      // Venta pagada en línea (16/12/2026): asunto que salta a la vista con qué se compró.
      const pagado = p.pago_pasarela === "culqi" && p.pago_verificado;
      const productos = (Array.isArray(p.items) ? p.items : [])
        .map((it: any) => `${it.cantidad}× ${it.nombre}`).join(", ").slice(0, 90);
      const enl = enlacesDe(p).length ? `🔗 ENLACE ${enlacesDe(p).join(", ")} · ` : "";
      await sendEmail(
        ADMIN_TO,
        enl + (pagado
          ? `💰 VENTA PAGADA ${p.codigo} · ${money(p.total)} · ${c.full_name} · ${productos}`
          : `Nuevo pedido web ${p.codigo}: ${c.full_name} · ${money(p.total)} · ${p.metodo_pago_label || p.metodo_pago}`),
        orderHtml(c, p),
      );
    } else if (row.tipo === "pago_confirmado") {
      const { data: p } = await sb.from("pedidos_web").select("*").eq("codigo", row.ref).maybeSingle();
      if (!p || p.cliente_id !== c.id || !p.pago_verificado) throw new Error(`pedido pagado ${row.ref} no encontrado`);
      await sendEmail(c.email, `Pago confirmado · pedido ${p.codigo} · BoomArt`, paidHtml(c, p));
    } else {
      const isUpdate = row.tipo === "aviso_actualizacion";
      await sendEmail(
        ADMIN_TO,
        `${isUpdate ? "Datos actualizados" : "Nuevo registro"}: ${c.full_name} · ${row.ref}`,
        adminHtml(c, row.ref, isUpdate),
      );
    }
    return "enviado";
  } catch (err) {
    // Devolver a pendiente para que el cron lo reintente.
    await sb.from("clientes_web_correos").update({ enviado_en: EPOCH }).eq("id", row.id);
    console.error("No se pudo enviar", row.tipo, row.cliente_id, err);
    return "error";
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Metodo no permitido" }, 405);
  let clienteId = "";
  try {
    const body = await req.json();
    clienteId = typeof body?.cliente_id === "string" ? body.cliente_id : "";
  } catch (_err) {
    // sin cuerpo: modo reintento
  }

  let query = sb
    .from("clientes_web_correos")
    .select("id, cliente_id, tipo, ref")
    .eq("enviado_en", EPOCH)
    .in("tipo", ["bienvenida", "aviso_registro", "aviso_actualizacion", "aviso_pedido", "cupon_ruleta", "pago_confirmado"])
    .limit(50);
  if (clienteId) {
    if (!/^[0-9a-f-]{36}$/i.test(clienteId)) return json({ error: "cliente_id no valido" }, 400);
    query = query.eq("cliente_id", clienteId);
  }
  const { data: rows, error } = await query;
  if (error) return json({ error: error.message }, 500);

  const results: Record<string, number> = {};
  for (const row of rows || []) {
    const r = await processRow(row);
    results[r] = (results[r] || 0) + 1;
  }
  return json({ ok: true, revisados: rows?.length || 0, ...results });
});
