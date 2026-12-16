/*
 * Pantalla de pago en línea (/pagar/?pedido=W-XXXXX), 16/12/2026.
 * Una página completa dedicada solo a pagar con Culqi (tarjeta o Yape), pensada primero para el celular.
 * El pedido ya lo creó el servidor desde el carrito (culqi-crear-pedido): aquí solo se consulta su
 * resumen con el token del registro de este navegador y se abre el formulario de Culqi incrustado,
 * a todo el ancho. El monto sale SIEMPRE del servidor; el cobro lo hace culqi-cobrar.
 *
 * Que nada bloquee la compra (pedido de Adrián):
 *  - Verificación del banco (3D Secure): si Culqi la pide, se abre la ventana del banco (Culqi3DS)
 *    y, al confirmar, se cobra con esos datos. Se manda también la huella del dispositivo.
 *  - Rechazo, verificación fallida o cancelada, sin conexión: aviso claro y el formulario se vuelve
 *    a abrir solo para probar otra tarjeta o Yape; además siempre hay salida a Yape/Plin/transferencia
 *    (volver al carrito) y a WhatsApp con el número de pedido.
 *  - Sin respuesta de Culqi: no se ofrece pagar otra vez; la página «pedido pagado» lo confirma.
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
  const whatsapp = (CHECKOUT.whatsappNumber || "51925666542").replace(/\D/g, "");
  let token = "";
  try { token = window.localStorage.getItem("boomart_reg_token_v1") || ""; } catch (err) { token = ""; }

  let order = null;
  let busy = false;
  let huellaPromesa = Promise.resolve("");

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
  function message(text, tipo) {
    const el = $("payError");
    el.textContent = text || "";
    el.classList.toggle("is-info", tipo === "info");
    el.hidden = !text;
    if (text && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  function box(html) {
    const c = $("culqiContainer");
    c.classList.toggle("is-form", html === null);
    if (html !== null) c.innerHTML = html;
  }
  function goBack() {
    // Vuelve a donde estaba el carrito; si se abrió el enlace directo, a la portada.
    let same = false;
    try { same = Boolean(document.referrer) && new URL(document.referrer).origin === window.location.origin; } catch (err) { same = false; }
    if (same && window.history.length > 1) window.history.back();
    else window.location.href = "/";
  }
  document.querySelectorAll("[data-pay-back]").forEach((el) => el.addEventListener("click", goBack));
  const waLink = (texto) => `https://wa.me/${whatsapp}?text=${encodeURIComponent(texto)}`;
  document.querySelectorAll("[data-pay-whatsapp]").forEach((a) => {
    a.href = waLink(valid ? `Hola, BoomArt. Quiero pagar mi pedido ${code} y necesito ayuda.` : "Hola, BoomArt. Necesito ayuda con mi pago.");
  });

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
      return { ok: false, error: "red", mensaje: "No pudimos conectar con el servidor. Revisa tu conexión e inténtalo otra vez; no se hizo ningún cobro." };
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

  // ---------- scripts de Culqi ----------
  function loadScript(src, ready) {
    if (ready()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const tag = document.createElement("script");
      tag.src = src;
      tag.async = true;
      tag.onload = () => {
        // Algunos scripts terminan de preparar su objeto un instante después de cargar.
        let n = 0;
        const check = () => (ready() ? resolve() : ++n > 40 ? reject(new Error(src)) : setTimeout(check, 100));
        check();
      };
      tag.onerror = () => reject(new Error(src));
      document.head.appendChild(tag);
    });
  }
  let checkoutPromesa = null;
  const loadCulqi = () => (checkoutPromesa = checkoutPromesa || loadScript("https://js.culqi.com/checkout-js", () => Boolean(window.CulqiCheckout)));
  let tresDsPromesa = null;
  function load3ds() {
    if (!tresDsPromesa) {
      tresDsPromesa = loadScript("https://3ds.culqi.com", () => Boolean(window.Culqi3DS && typeof window.Culqi3DS.initAuthentication === "function"))
        .then(() => { window.Culqi3DS.publicKey = cfg.publicKey; });
      tresDsPromesa.catch(() => { tresDsPromesa = null; });
    }
    return tresDsPromesa;
  }
  const conTiempo = (promesa, ms, valor) => Promise.race([promesa, new Promise((r) => setTimeout(() => r(valor), ms))]);

  // Huella del dispositivo para el antifraude de Culqi (si falla, se cobra igual sin ella).
  async function huella() {
    try {
      await conTiempo(load3ds(), 8000);
      const id = await conTiempo(window.Culqi3DS.generateDevice(), 6000, "");
      return typeof id === "string" && /^[A-Za-z0-9-]{8,80}$/.test(id) ? id : "";
    } catch (err) {
      return "";
    }
  }

  // Verificación del banco (3D Secure) con la ventana de Culqi3DS.
  function verificar3ds(tokenId, correo) {
    return new Promise((resolve) => {
      let listo = false;
      let reloj = null;
      const fin = (v) => {
        if (listo) return;
        listo = true;
        window.removeEventListener("message", oir, false);
        clearTimeout(reloj);
        try { window.Culqi3DS.reset(); } catch (err) { /* nada */ }
        resolve(v);
      };
      const oir = (event) => {
        if (event.origin !== window.location.origin) return;
        const d = event.data;
        if (!d || typeof d !== "object") return;
        if (d.parameters3DS && typeof d.parameters3DS === "object") fin({ params: d.parameters3DS });
        else if (d.error) fin({ error: String(d.error) });
      };
      window.addEventListener("message", oir, false);
      reloj = setTimeout(() => fin({ error: "tiempo" }), 15 * 60 * 1000);
      (async () => {
        try {
          await conTiempo(load3ds(), 10000).then(() => { if (!window.Culqi3DS) throw new Error("3ds"); });
          window.Culqi3DS.settings = {
            charge: { totalAmount: Math.round(Number(order.total) * 100), returnUrl: window.location.href, currency: "PEN" },
            card: { email: correo }
          };
          window.Culqi3DS.options = {
            showModal: true,
            showLoading: true,
            showIcon: true,
            closeModalAction: () => fin({ cancelado: true }),
            style: { btnColor: "#e1132f", btnTextColor: "#FFFFFF" }
          };
          await window.Culqi3DS.initAuthentication(tokenId);
        } catch (err) {
          fin({ error: "inicio" });
        }
      })();
    });
  }

  // ---------- cobro ----------
  async function cobrar(sourceId, correoToken) {
    if (busy) return;
    busy = true;
    message("");
    box("<p class=\"pay-state\"><strong>Confirmando tu pago…</strong><br>No cierres esta página.</p>");
    const device = await conTiempo(huellaPromesa, 4000, "");
    const base = { token, codigo: code, source_id: sourceId, ...(device ? { device_id: device } : {}) };
    let r = await post("culqi-cobrar", base);

    if (!r.ok && r.error === "verificacion" && /^tkn_/.test(sourceId)) {
      message("Tu banco pide confirmar que eres tú. Sigue los pasos en la ventana de tu banco.", "info");
      box("<p class=\"pay-state\"><strong>Esperando la verificación de tu banco…</strong></p>");
      const v = await verificar3ds(sourceId, order.correo || correoToken || "");
      if (v.params) {
        message("");
        box("<p class=\"pay-state\"><strong>Verificación lista. Confirmando tu pago…</strong><br>No cierres esta página.</p>");
        r = await post("culqi-cobrar", { ...base, auth3ds: v.params });
      } else {
        r = {
          ok: false,
          error: "verificacion_fallida",
          mensaje: v.cancelado
            ? "Cerraste la verificación de tu banco, así que no se hizo ningún cobro. Puedes intentarlo otra vez, usar otra tarjeta o pagar con Yape."
            : "No pudimos completar la verificación de tu banco y no se hizo ningún cobro. Inténtalo otra vez, usa otra tarjeta o paga con Yape."
        };
      }
    }

    if (r.ok || r.error === "pagado") { paid(); return; }
    busy = false;
    if (r.error === "incierto" || r.error === "en_proceso") {
      // Puede haberse cobrado: no se ofrece pagar otra vez; la página del pedido lo confirma.
      message(r.mensaje || "Estamos confirmando tu pago. No vuelvas a pagar.", "info");
      box("<p class=\"pay-state\"><strong>Revisando tu pago…</strong></p>");
      goPaid(6000);
      return;
    }
    if (r.error === "cupon" || r.error === "vencido" || r.error === "token" || r.error === "pedido") {
      // Hay que generar el pedido otra vez desde el carrito.
      message(r.mensaje || "Vuelve al carrito para continuar.");
      box("<div class=\"pay-actions\"><button type=\"button\" class=\"pay-btn is-main\" data-pay-back>Volver al carrito</button></div>");
      $("culqiContainer").querySelector("[data-pay-back]").addEventListener("click", goBack);
      return;
    }
    if (r.error === "intentos" || r.error === "demasiados") {
      message(r.mensaje || "Hiciste muchos intentos. Escríbenos por WhatsApp para ayudarte.");
      box(`<div class="pay-actions"><a class="pay-btn is-main" target="_blank" rel="noreferrer" href="${esc(waLink(`Hola, BoomArt. Quiero pagar mi pedido ${code} y necesito ayuda.`))}">Escribir por WhatsApp</a></div>`);
      return;
    }
    // Rechazo de la tarjeta, verificación fallida o sin conexión: se vuelve a abrir el formulario.
    message(r.mensaje || "No se pudo completar el pago. No se hizo ningún cobro; puedes intentarlo otra vez.");
    openForm();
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
    box("");
    box(null);
    $("payRetry").hidden = true;
    let culqi;
    try {
      const narrow = window.innerWidth < 720;
      culqi = new window.CulqiCheckout(cfg.publicKey, {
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
    } catch (err) {
      box("");
      message("No pudimos abrir el formulario de pago. Toca «Intentar de nuevo» o paga con Yape, Plin o transferencia.");
      $("payRetry").hidden = false;
      return;
    }
    culqi.culqi = () => {
      if (culqi.token && culqi.token.id) {
        const sourceId = culqi.token.id;
        const correoToken = culqi.token.email || "";
        try { culqi.close(); } catch (err) { /* nada */ }
        cobrar(sourceId, correoToken);
      } else if (culqi.error) {
        try { culqi.close(); } catch (err) { /* nada */ }
        message((culqi.error && culqi.error.user_message) || "No pudimos procesar el pago. No se hizo ningún cobro; puedes intentarlo otra vez.");
        openForm();
      }
    };
    culqi.open();
    // Si el formulario no aparece (bloqueador o conexión), se ofrece reintentar.
    setTimeout(() => {
      const c = $("culqiContainer");
      if (!busy && c.classList.contains("is-form") && !c.querySelector("iframe")) $("payRetry").hidden = false;
    }, 8000);
  }
  $("payRetryBtn").addEventListener("click", async () => {
    message("");
    try { await loadCulqi(); openForm(); } catch (err) { message("No pudimos abrir el formulario de pago. Revisa tu conexión o paga con Yape, Plin o transferencia."); }
  });

  // ---------- inicio ----------
  async function init() {
    if (!valid) return fail("No encontramos tu pedido", "El enlace no es válido. Vuelve al carrito y pulsa «Pagar» otra vez.");
    if (!/^[0-9a-f]{64}$/.test(token) || !supa.url || !cfg.publicKey) {
      return fail("No pudimos abrir el pago", "Vuelve al carrito y pulsa «Pagar» otra vez. Si el problema sigue, escríbenos por WhatsApp.");
    }
    huellaPromesa = huella(); // en paralelo, mientras el cliente llena sus datos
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
      message("No pudimos abrir el formulario de pago. Toca «Intentar de nuevo» o paga con Yape, Plin o transferencia.");
      $("payRetry").hidden = false;
      return;
    }
    openForm();
  }
  init();
})();
