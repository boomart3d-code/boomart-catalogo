/*
 * Ruleta de descuento (pedido de Adrián, 2026-12-01). Reemplaza el cupón de bienvenida del 10 %.
 *
 *  - Aparece en el paso final del checkout ("Resumen y pago"), cuando el cliente ya dio su
 *    nombre y teléfono en el paso 1 (registro). No se usa en la tienda de polos.
 *  - El navegador NO decide nada: el sorteo, el candado de 24 horas (teléfono, dispositivo,
 *    IP y carrito) y el descuento final viven en Supabase (ruleta_estado / ruleta_girar,
 *    migración supabase/migrations/202612010001_ruleta_descuento.sql). Aquí solo se anima la
 *    rueda hasta el resultado que devolvió el servidor.
 *  - El descuento se refleja en el carrito (cart.js lee window.BoomartRuleta.porcentaje())
 *    y aplica solo con Yape, Plin o transferencia, igual que el cupón anterior.
 *  - Si el servidor no responde, la compra sigue normal, sin descuento.
 */
(function () {
  "use strict";

  if (document.body.classList.contains("polos-store")) return;
  const paymentStep = document.querySelector('#checkoutDialog [data-step="payment"]');
  if (!paymentStep) return;

  const reg = () => window.BoomartRegistro;
  const CUSTOMER_KEY = "boomart_customer_v1";
  const DEVICE_KEY = "boomart_dispositivo_v1";
  const DEVICE_COOKIE = "boomart_disp";

  // Orden de los segmentos en la rueda (en sentido horario desde arriba).
  const SEGMENTS = [
    { id: "pct10", lines: ["10%"], fill: "#E1132F", ink: "#FFFFFF" },
    { id: "sin_premio", lines: ["Suerte para", "la próxima"], fill: "#F4F0E8", ink: "#0B0B0B" },
    { id: "pct5", lines: ["5%"], fill: "#0B0B0B", ink: "#F4F0E8" },
    { id: "pct20", lines: ["20%"], fill: "#E1132F", ink: "#FFFFFF" },
    { id: "otra_vez", lines: ["Inténtalo", "otra vez"], fill: "#F4F0E8", ink: "#0B0B0B" },
    { id: "pct15", lines: ["15%"], fill: "#0B0B0B", ink: "#F4F0E8" }
  ];
  const SPIN_MS = 4400;
  const reducedMotion = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };

  let state = null; // { estado, premio, porcentaje, expira_en, ultimo }
  let spinning = false;
  let loading = false;
  let rotation = 0;
  let ui = null;

  function vigente() {
    return Boolean(state && state.estado === "fijo" && state.porcentaje > 0
      && (!state.expira_en || Date.parse(state.expira_en) > Date.now()));
  }

  window.BoomartRuleta = {
    porcentaje: () => (vigente() ? state.porcentaje : 0),
    girando: () => spinning,
    estado: () => (state ? state.estado : null)
  };

  // ---------- Identificador del dispositivo (cookie + almacenamiento local) ----------

  function deviceId() {
    const valid = (v) => /^[0-9a-f]{64}$/.test(v || "");
    let id = "";
    try {
      const m = document.cookie.match(new RegExp("(?:^|;\\s*)" + DEVICE_COOKIE + "=([0-9a-f]{64})"));
      id = m ? m[1] : "";
    } catch (err) {}
    if (!valid(id)) {
      try { id = window.localStorage.getItem(DEVICE_KEY) || ""; } catch (err) {}
    }
    if (!valid(id)) {
      const bytes = new Uint8Array(32);
      crypto.getRandomValues(bytes);
      id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    }
    try { window.localStorage.setItem(DEVICE_KEY, id); } catch (err) {}
    try {
      document.cookie = `${DEVICE_COOKIE}=${id}; Max-Age=31536000; Path=/; SameSite=Lax${window.location.protocol === "https:" ? "; Secure" : ""}`;
    } catch (err) {}
    return id;
  }

  function isRegistered() {
    try {
      const raw = window.localStorage.getItem(CUSTOMER_KEY);
      return Boolean(raw && JSON.parse(raw).registered);
    } catch (err) {
      return false;
    }
  }

  async function rpc(name, args) {
    const r = reg();
    if (!r || typeof r.rpc !== "function" || typeof r.token !== "function") return null;
    try {
      const { data, error } = await r.rpc(name, { p_token: r.token(), p_dispositivo: deviceId(), ...args });
      return error ? null : data;
    } catch (err) {
      return null;
    }
  }

  function notify() {
    render();
    if (window.BoomartCart && typeof window.BoomartCart.refresh === "function") window.BoomartCart.refresh();
    document.dispatchEvent(new CustomEvent("boomart:ruleta-cambio"));
  }

  async function load() {
    loading = true;
    render();
    const data = await rpc("ruleta_estado", {});
    loading = false;
    state = data && data.ok
      ? { estado: data.estado, premio: data.premio || "", porcentaje: Number(data.porcentaje) || 0,
          expira_en: data.expira_en || null, ultimo: data.ultimo || "" }
      : { estado: "error" };
    if (state.estado === "fijo") placeAt(state.premio || state.ultimo, false);
    notify();
  }

  // ---------- Rueda (SVG) ----------

  function wheelSvg() {
    const r = 96;
    const x = (r * Math.sin(Math.PI / 6)).toFixed(2);
    const y = (-r * Math.cos(Math.PI / 6)).toFixed(2);
    const slices = SEGMENTS.map((s, i) => {
      const big = s.lines.length === 1;
      const text = big
        ? `<text x="0" y="-58" text-anchor="middle" font-size="21" font-weight="800" fill="${s.ink}">${s.lines[0]}</text>`
        : `<text text-anchor="middle" font-size="9.6" font-weight="700" fill="${s.ink}"><tspan x="0" y="-66">${s.lines[0]}</tspan><tspan x="0" y="-54">${s.lines[1]}</tspan></text>`;
      return `<g transform="rotate(${i * 60})"><path d="M0 0 L${-x} ${y} A${r} ${r} 0 0 1 ${x} ${y} Z" fill="${s.fill}" stroke="#D8D2C9" stroke-width="0.8"/>${text}</g>`;
    }).join("");
    return `<svg class="ruleta-wheel" viewBox="-100 -100 200 200" aria-hidden="true" focusable="false">
      <circle r="99" fill="#0B0B0B"/>${slices}<circle r="96" fill="none" stroke="#0B0B0B" stroke-width="2"/></svg>`;
  }

  function buildUi() {
    if (ui) return ui;
    if (!document.querySelector("#ruleta-style")) {
      const link = document.createElement("link");
      link.id = "ruleta-style";
      link.rel = "stylesheet";
      link.href = "/src/ruleta.css?v=1";
      document.head.appendChild(link);
    }
    const section = document.createElement("section");
    section.className = "ruleta";
    section.setAttribute("aria-labelledby", "ruletaTitle");
    section.innerHTML = `
      <p class="eyebrow">Ruleta BoomArt</p>
      <h3 id="ruletaTitle">Gira y gana un descuento en esta compra</h3>
      <p class="ruleta-hint">Un giro por compra. El descuento se aplica al total de tus productos pagando con Yape, Plin o transferencia.</p>
      <div class="ruleta-stage">
        <span class="ruleta-pointer" aria-hidden="true"></span>
        ${wheelSvg()}
        <span class="ruleta-hub" aria-hidden="true"><img src="/assets/brand/boomart-icon-asistente.png?v=1" alt=""></span>
      </div>
      <button type="button" class="button primary ruleta-spin">Girar la ruleta</button>
      <p class="ruleta-result" role="status" aria-live="polite"></p>`;
    const anchor = paymentStep.querySelector(".checkout-payment-title");
    if (anchor) anchor.parentNode.insertBefore(section, anchor);
    else paymentStep.appendChild(section);
    ui = {
      section,
      wheel: section.querySelector(".ruleta-wheel"),
      button: section.querySelector(".ruleta-spin"),
      result: section.querySelector(".ruleta-result")
    };
    ui.button.addEventListener("click", spin);
    ui.wheel.style.transform = `rotate(${rotation}deg)`;
    return ui;
  }

  function targetRotation(id, turns) {
    const idx = Math.max(0, SEGMENTS.findIndex((s) => s.id === id));
    const jitter = turns ? (Math.random() * 36 - 18) : 0;
    const base = rotation - (rotation % 360);
    let target = base + turns * 360 + ((360 - idx * 60) % 360) + jitter;
    if (target <= rotation) target += 360;
    return target;
  }

  function placeAt(id, animate) {
    if (!id || !SEGMENTS.some((s) => s.id === id)) return Promise.resolve();
    const u = buildUi();
    const move = animate && !reducedMotion.matches;
    rotation = move ? targetRotation(id, 5) : ((360 - SEGMENTS.findIndex((s) => s.id === id) * 60) % 360);
    u.wheel.classList.toggle("sin-animacion", !move);
    u.wheel.style.transform = `rotate(${rotation}deg)`;
    if (!move) return Promise.resolve();
    return new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      u.wheel.addEventListener("transitionend", finish, { once: true });
      setTimeout(finish, SPIN_MS + 300);
    });
  }

  function render() {
    const u = buildUi();
    const s = state || {};
    const canSpin = !loading && !spinning && (s.estado === "disponible" || s.estado === "regiro");
    u.button.hidden = !(loading || spinning || canSpin);
    u.button.disabled = !canSpin;
    u.button.textContent = loading ? "Cargando…" : spinning ? "Girando…" : s.estado === "regiro" ? "Girar otra vez" : "Girar la ruleta";
    u.result.classList.toggle("is-win", vigente());
    let msg = "";
    if (spinning || loading) msg = "";
    else if (s.estado === "regiro") msg = "¡Inténtalo otra vez! Tienes un giro más.";
    else if (vigente()) msg = `🎉 ¡Ganaste ${s.porcentaje}% de descuento! Ya está aplicado en tu total pagando con Yape, Plin o transferencia. Tu premio se guarda por 24 horas.`;
    else if (s.estado === "fijo") msg = "Suerte para la próxima. Puedes continuar con tu compra normalmente.";
    else if (s.estado === "bloqueado") msg = "Este dispositivo ya giró la ruleta en las últimas 24 horas con otro número de WhatsApp. Puedes continuar con tu compra normalmente.";
    else if (s.estado === "limite") msg = "Alcanzaste el límite de giros por hoy. Puedes continuar con tu compra normalmente.";
    else if (s.estado === "error") msg = "La ruleta no está disponible en este momento. Puedes continuar con tu compra normalmente.";
    u.result.textContent = msg;
  }

  async function spin() {
    if (spinning || loading) return;
    const lines = window.BoomartCart ? window.BoomartCart.getState().lines : [];
    if (!lines.length) return;
    spinning = true;
    render();
    const data = await rpc("ruleta_girar", {
      p_carrito: lines.slice(0, 60).map((l) => ({
        id: String(l.productId).slice(0, 120), variante: String(l.variantKey || "").slice(0, 120),
        cantidad: l.quantity, precio: l.unitPrice
      }))
    });
    if (!data || !data.ok) {
      spinning = false;
      const err = data && data.error;
      state = { estado: err === "bloqueado" ? "bloqueado" : err === "limite" ? "limite" : "error" };
      notify();
      return;
    }
    await placeAt(data.repetido ? (data.premio || data.ultimo) : data.resultado, !data.repetido);
    state = { estado: data.estado, premio: data.premio || "", porcentaje: Number(data.porcentaje) || 0,
              expira_en: data.expira_en || null, ultimo: data.ultimo || "" };
    spinning = false;
    notify();
  }

  // Al mostrarse el paso final se consulta el estado real en el servidor.
  new MutationObserver(() => {
    if (!paymentStep.hidden && !spinning) load();
  }).observe(paymentStep, { attributes: true, attributeFilter: ["hidden"] });

  // Pedido enviado con el descuento: el servidor marca el giro como usado.
  document.addEventListener("boomart:order-sent", (event) => {
    const detail = (event && event.detail) || {};
    if (detail.couponApplied && state) {
      state = { estado: "usado" };
      notify();
    }
  });

  // Carrito abierto en otra visita: refleja un premio vigente sin esperar al checkout.
  if (isRegistered()) {
    rpc("ruleta_estado", {}).then((data) => {
      if (!data || !data.ok || spinning || state) return;
      state = { estado: data.estado, premio: data.premio || "", porcentaje: Number(data.porcentaje) || 0,
                expira_en: data.expira_en || null, ultimo: data.ultimo || "" };
      if (window.BoomartCart && typeof window.BoomartCart.refresh === "function") window.BoomartCart.refresh();
    });
  }
})();
