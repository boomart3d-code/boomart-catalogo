/*
 * Página "pedido pagado" (pago en línea con Culqi, 11/12/2026).
 * Muestra el número de pedido y consulta su estado en el servidor con el mismo token del
 * registro web de este navegador (culqi_estado_pedido solo responde por el pedido propio).
 * Si el pago aún se está confirmando (p. ej. Yape o una respuesta lenta), vuelve a consultar.
 */
(function () {
  const params = new URLSearchParams(window.location.search);
  const code = String(params.get("pedido") || "").toUpperCase();
  const valid = /^W-[A-HJ-NP-Z2-9]{5}$/.test(code);
  const $ = (id) => document.getElementById(id);
  const money = (n) => `S/${Number(n || 0).toFixed(2)}`;
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const cfg = window.BOOMART_SUPABASE || {};
  let token = "";
  try { token = window.localStorage.getItem("boomart_reg_token_v1") || ""; } catch (err) {}

  $("paidCode").textContent = valid ? code : "—";
  if (valid) {
    $("paidWhatsapp").href = `https://wa.me/51925666542?text=${encodeURIComponent(`Hola, BoomArt. Pagué en línea mi pedido ${code}.`)}`;
  }

  function show(title, status, eyebrow) {
    $("paidTitle").textContent = title;
    $("paidStatus").textContent = status;
    if (eyebrow) $("paidEyebrow").textContent = eyebrow;
  }

  function paint(d) {
    const items = Array.isArray(d.items) ? d.items : [];
    $("paidLines").innerHTML = items.map((it) =>
      `<div class="paid-line"><span>${esc(it.cantidad)}x ${esc(it.nombre)}${it.variante ? ` (${esc(it.variante)})` : ""}</span><strong>${esc(money(it.subtotal))}</strong></div>`
    ).join("") + `<div class="paid-total"><span>Total pagado</span><span>${esc(money(d.total))}</span></div>`;
    $("paidLines").hidden = false;
    if (d.correo) {
      $("paidMail").textContent = `Te enviamos la confirmación a ${d.correo}.`;
      $("paidMail").hidden = false;
    }
  }

  let tries = 0;
  async function check() {
    if (!valid) {
      show("No encontramos el número de pedido", "Si ya pagaste, revisa tu correo o escríbenos por WhatsApp.", "Pedido");
      return;
    }
    if (!/^[0-9a-f]{64}$/.test(token) || !cfg.url) {
      show("Gracias por tu compra", "Si el pago se completó, te llegará un correo de confirmación con este número de pedido.");
      return;
    }
    let d = null;
    try {
      const res = await fetch(`${cfg.url}/rest/v1/rpc/culqi_estado_pedido`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: cfg.publishableKey },
        body: JSON.stringify({ p_token: token, p_codigo: code })
      });
      d = res.ok ? await res.json() : null;
    } catch (err) {
      d = null;
    }
    if (d && d.ok && d.estado === "pagado") {
      show("¡Pago confirmado!", "Gracias por tu compra. Ya empezamos a preparar tu pedido.", "Pedido pagado");
      paint(d);
      return;
    }
    if (d && d.ok && (d.estado === "fallido" || d.estado === "pendiente" || d.estado === "vencido") && tries >= 3) {
      show("Tu pago no se completó", "No se registró ningún cobro para este pedido. Puedes volver al carrito e intentarlo otra vez, o escribirnos por WhatsApp.", "Pedido");
      return;
    }
    tries += 1;
    if (tries <= 15) {
      setTimeout(check, 4000);
    } else {
      show("Seguimos confirmando tu pago", "No vuelvas a pagar. Te llegará un correo apenas Culqi lo confirme; si tienes dudas, escríbenos por WhatsApp con tu número de pedido.");
    }
  }
  check();
})();
