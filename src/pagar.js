/*
 * Pantalla de pago en línea (/pagar/?pedido=W-XXXXX), 16/12/2026.
 * Una página completa dedicada solo a pagar con Culqi (tarjeta o Yape), pensada primero para el celular.
 * El pedido ya lo creó el servidor desde el carrito (culqi-crear-pedido): aquí solo se consulta su
 * resumen con el token del registro de este navegador y se abre el formulario de Culqi incrustado,
 * a todo el ancho. El monto sale SIEMPRE del servidor; el cobro lo hace culqi-cobrar.
 */
(function () {
  const CHECKOUT = window.BOOMART_CHECKOUT || {};
  const cfg = CHECKOUT.culqi || {};
  const supa = window.BOOMART_SUPABASE || {};
  const $ = (id) => document.getElementById(id);
  const money = (n) => `S/${Number(n || 0).toFixed(2)}`;
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  const params = new URLSearchParams(window.location.search);
  const code = String(params.get("pedido") || "").toUpperCase();
  const valid = /^W-[A-HJ-NP-Z2-9]{5}$/.test(code);
  const paidPage = cfg.paidPage || "/pedido-pagado/";
  let token = "";
  try { token = window.localStorage.getItem("boomart_reg_token_v1") || ""; } catch (err) { token = ""; }

  let order = null;
  let busy = false;

  // ---------- vistas ----------
  function view(name) {
    $("payLoading").hidden = name !== "loading";
    $("payFail").hidden = name !== "fail";
    $("payMain").hidden = name !== "main";
  }
  function fail(title, text) {
    $("payFailTitle").textContent = title;
    $("payFailText").textContent = text;
    view("fail");
  }
  function message(text) {
    const el = $("payError");
    el.textContent = text || "";
    el.hidden = !text;
    if (text && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  function goBack() {
    // Vuelve a donde estaba el carrito; si se abrió el enlace directo, a la portada.
    let same = false;
    try { same = Boolean(document.referrer) && new URL(document.referrer).origin === window.location.origin; } catch (err) { same = false; }
    if (same && window.history.length > 1) window.history.back();
    else window.location.href = "/";
  }
  $("payBack").addEventListener("click", goBack);
  $("payFailBack").addEventListener("click", goBack);

  function goPaid(delay) {
    const url = `${paidPage}?pedido=${encodeURIComponent(code)}`;
    if (delay) setTimeout(() => window.location.replace(url), delay);
    else window.location.replace(url);
  }

  // ---------- servidor ----------
  async function estado() {
    try {
      const res = await fetch(`${supa.url}/rest/v1/rpc/culqi_estado_pedido`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: supa.publishableKey },
        body: JSON.stringify({ p_token: token, p_codigo: code })
      });
      return res.ok ? await res.json() : null;
    } catch (err) {
      return null;
    }
  }
  async function post(fn, body) {
    try {
      const res = await fetch(`${cfg.functionsUrl}/${fn}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      return (await res.json()) || { ok: false };
    } catch (err) {
      return { ok: false, mensaje: "No pudimos conectar con el servidor. Revisa tu conexión e inténtalo otra vez." };
    }
  }

  // ---------- resumen ----------
  function paint(d) {
    const items = Array.isArray(d.items) ? d.items : [];
    const sub = items.reduce((s, it) => s + Number(it.subtotal || 0), 0);
    const desc = Math.round((sub - Number(d.total || 0)) * 100) / 100;
    $("payCode").textContent = d.codigo || code;
    $("payLines").innerHTML = items.map((it) =>
      `<div class="pay-line"><span>${esc(it.cantidad)}x ${esc(it.nombre)}${it.variante ? ` (${esc(it.variante)})` : ""}</span><strong>${esc(money(it.subtotal))}</strong></div>`
    ).join("") + (desc > 0.004 ? `<div class="pay-line is-desc"><span>🎁 Descuento de tu cupón</span><strong>−${esc(money(desc))}</strong></div>` : "");
    $("payTotal").textContent = money(d.total);
  }

  // ---------- Culqi ----------
  let scriptPromise = null;
  function loadCulqi() {
    if (window.CulqiCheckout) return Promise.resolve();
    if (!scriptPromise) {
      scriptPromise = new Promise((resolve, reject) => {
        const tag = document.createElement("script");
        tag.src = "https://js.culqi.com/checkout-js";
        tag.async = true;
        tag.onload = () => (window.CulqiCheckout ? resolve() : reject(new Error("culqi")));
        tag.onerror = () => reject(new Error("culqi"));
        document.head.appendChild(tag);
      });
    }
    return scriptPromise;
  }

  function track(name, props) {
    try { if (window.BoomartTrack) { window.BoomartTrack.event(name, props); if (window.BoomartTrack.flush) window.BoomartTrack.flush(); } } catch (err) { /* nada */ }
  }
  function clearCart() {
    let key = "";
    try { key = window.sessionStorage.getItem("boomart_pago_carrito") || ""; } catch (err) { key = ""; }
    if (key !== "boomart_cart_v1" && key !== "boomart_polos_cart_v1") return;
    try { window.localStorage.removeItem(key); window.sessionStorage.removeItem("boomart_pago_carrito"); } catch (err) { /* nada */ }
  }
  function paid() {
    track("pedido_culqi_pagado", {
      c: (order.items || []).reduce((s, it) => s + Number(it.cantidad || 0), 0),
      v: order.total,
      d: { pedido: code }
    });
    clearCart();
    goPaid(0);
  }

  function openForm() {
    $("culqiContainer").innerHTML = "";
    $("payRetry").hidden = true;
    const narrow = window.innerWidth < 720;
    const culqi = new window.CulqiCheckout(cfg.publicKey, {
      settings: { title: cfg.title || "BoomArt", currency: "PEN", amount: Math.round(Number(order.total) * 100) },
      client: { email: order.correo || "" },
      options: {
        lang: "auto",
        installments: false,
        modal: false,
        container: "#culqiContainer",
        paymentMethods: { tarjeta: true, yape: true, billetera: false, bancaMovil: false, agente: false, cuotealo: false },
        paymentMethodsSort: ["tarjeta", "yape"]
      },
      appearance: {
        theme: "default",
        menuType: narrow ? "sliderTop" : "sidebar",
        buttonCardPayText: "Pagar",
        defaultStyle: { buttonBackground: "#e1132f", menuColor: "#e1132f", linksColor: "#e1132f", priceColor: "#0b0b0b" }
      }
    });
    culqi.culqi = async () => {
      if (culqi.token && culqi.token.id) {
        if (busy) return;
        busy = true;
        const sourceId = culqi.token.id;
        try { culqi.close(); } catch (err) { /* nada */ }
        $("culqiContainer").innerHTML = "<p class=\"pay-state\"><strong>Confirmando tu pago…</strong><br>No cierres esta página.</p>";
        const result = await post("culqi-cobrar", { token, codigo: code, source_id: sourceId });
        if (result.ok || result.error === "pagado") { paid(); return; }
        busy = false;
        if (result.error === "incierto") {
          // Puede haberse cobrado: no se ofrece pagar otra vez; la página del pedido lo confirma.
          $("culqiContainer").innerHTML = "<p class=\"pay-state\"><strong>Revisando tu pago…</strong></p>";
          goPaid(6000);
          return;
        }
        message(result.mensaje || "No se pudo completar el pago. No se hizo ningún cobro; puedes intentarlo otra vez.");
        $("culqiContainer").innerHTML = "";
        $("payRetry").hidden = result.error === "cupon" || result.error === "vencido";
        if (result.error === "cupon" || result.error === "vencido") $("payError").insertAdjacentHTML("beforeend", " <a href=\"/\">Volver al carrito</a>");
      } else if (culqi.error) {
        busy = false;
        try { culqi.close(); } catch (err) { /* nada */ }
        message((culqi.error && culqi.error.user_message) || "No pudimos procesar el pago. No se hizo ningún cobro; puedes intentarlo otra vez.");
        $("culqiContainer").innerHTML = "";
        $("payRetry").hidden = false;
      }
    };
    culqi.open();
  }
  $("payRetryBtn").addEventListener("click", () => { message(""); openForm(); });

  // ---------- inicio ----------
  async function init() {
    if (!valid) return fail("No encontramos tu pedido", "El enlace no es válido. Vuelve al carrito y pulsa «Pagar» otra vez.");
    if (!/^[0-9a-f]{64}$/.test(token) || !supa.url || !cfg.publicKey) {
      return fail("No pudimos abrir el pago", "Vuelve al carrito y pulsa «Pagar» otra vez. Si el problema sigue, escríbenos por WhatsApp.");
    }
    const d = await estado();
    if (!d || !d.ok) {
      return fail("No pudimos abrir el pago", "No encontramos este pedido en este navegador o hubo un problema de conexión. Vuelve al carrito e inténtalo otra vez.");
    }
    if (d.estado === "pagado" || d.estado === "cobrando") { goPaid(0); return; }
    if (d.estado === "vencido") {
      return fail("Este pedido venció", "Pasaron más de 24 horas. Vuelve al carrito y pulsa «Pagar» para generar uno nuevo; no se hizo ningún cobro.");
    }
    order = d;
    paint(d);
    view("main");
    try {
      await loadCulqi();
    } catch (err) {
      return fail("No pudimos abrir el formulario de pago", "Revisa tu conexión e inténtalo otra vez, o escríbenos por WhatsApp.");
    }
    openForm();
  }
  init();
})();
