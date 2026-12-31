/*
 * Ruleta de descuento (pedido de Adrián, 2026-12-01). Reemplaza el cupón de bienvenida del 10 %.
 *
 *  - Aparece en el paso final del checkout ("Resumen y pago"), cuando el cliente ya dio su
 *    nombre y teléfono en el paso 1 (registro). No se usa en la tienda de polos.
 *  - El navegador NO decide nada: el sorteo, el cupón NAV-XXXXXX (único, ligado al cliente,
 *    vence el 31/12 o a los 7 días desde enero), su reserva al enviar el pedido, su canje cuando
 *    Studio valida el pedido y cuándo se puede volver a girar viven en Supabase
 *    (migraciones 202612010001 y 202612010002). Aquí solo se anima la rueda y se muestra el cupón.
 *  - El descuento se refleja en el carrito (cart.js lee window.BoomartRuleta.porcentaje()).
 *  - Desde el 12/12/2026 (migración 202612120001) el cliente elige primero cómo pagar y después
 *    gira: el checkout avisa el medio con setMedio("manual" | "linea" | null). El servidor sortea
 *    con la tabla de ese medio y el cupón queda atado a él: solo descuenta si el medio elegido es
 *    el del cupón (o si todavía no eligió ninguno, para mostrarlo en el carrito).
 *  - Cupón de campaña CUP- (Marketing BoomArt, 22/12/2026): llega por enlace y lo guarda src/cupon.js.
 *    Aquí se reclama con el registro del cliente; sirve con cualquier medio (medio "todos"), reemplaza
 *    al giro mientras está vigente y no se acumula.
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
  // Estética de Año Nuevo 2027 (pedido de Adrián, 2026-12-31): rojo, azul noche y dorado.
  // Sin perdedores y con premio mayor (2026-12-01): 5, 10, 15, 20, 25 % y «Gira otra vez».
  // Los segmentos se ven iguales; las probabilidades reales las decide el servidor.
  // Rojo y azul alternados; el dorado del 25 % es el único segmento especial.
  const SEGMENTS = [
    { id: "pct10", lines: ["10%"], fill: "#C8102E", ink: "#FFF6E0" },
    { id: "pct5", lines: ["5%"], fill: "#1E3A6E", ink: "#FFF6E0" },
    { id: "pct20", lines: ["20%"], fill: "#C8102E", ink: "#FFF6E0" },
    { id: "otra_vez", lines: ["Gira", "otra vez"], fill: "#1E3A6E", ink: "#FFF6E0", icon: "↻" },
    { id: "pct25", lines: ["25%"], fill: "#E0AC3A", ink: "#7A0A18", major: true },
    { id: "pct15", lines: ["15%"], fill: "#1E3A6E", ink: "#FFF6E0" }
  ];
  // Índice del segmento de un resultado; si hay dos (5 %), uno al azar o el primero.
  function segmentIndex(id, random) {
    const all = SEGMENTS.map((s, i) => (s.id === id ? i : -1)).filter((i) => i >= 0);
    if (!all.length) return -1;
    return random ? all[Math.floor(Math.random() * all.length)] : all[0];
  }
  const SPIN_MS = 7600;
  const SOUND_KEY = "boomart_ruleta_sonido";
  const reducedMotion = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };

  let state = null; // { estado, premio, porcentaje, expira_en, ultimo, medio }
  let medioElegido = null; // medio de pago elegido en el checkout: "manual", "linea" o null
  let spinning = false;
  let loading = false;
  let rotation = 0;
  let ui = null;

  // ---------- Sonido "clic" de la paleta (Web Audio, sin archivos) ----------

  let muted = false;
  try { muted = window.localStorage.getItem(SOUND_KEY) === "0"; } catch (err) {}
  let audioCtx = null;
  function audio() {
    if (muted) return null;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = audioCtx || new Ctx();
      if (audioCtx.state === "suspended") audioCtx.resume();
      return audioCtx;
    } catch (err) {
      return null;
    }
  }
  function clickSound() {
    const ctx = audio();
    if (!ctx) return;
    try {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(2000, t);
      osc.frequency.exponentialRampToValueAtTime(850, t + 0.025);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.09, t + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.04);
    } catch (err) {}
  }

  // Cupón activo y vigente: es el único que descuenta en el carrito.
  function vigente() {
    return Boolean(state && state.estado === "activo" && state.porcentaje > 0 && state.codigo
      && (!state.vence_en || Date.parse(state.vence_en) > Date.now()));
  }

  function fromServer(data) {
    return {
      estado: data.estado, premio: data.premio || "", porcentaje: Number(data.porcentaje) || 0,
      codigo: data.codigo || "", vence_en: data.vence_en || null,
      pedido_codigo: data.pedido_codigo || "", ultimo: data.ultimo || "",
      medio: data.medio === "linea" || data.medio === "todos" ? data.medio : "manual"
    };
  }

  // "31 de diciembre" en hora de Lima.
  function venceTexto(iso) {
    try {
      return new Date(iso).toLocaleDateString("es-PE", { day: "numeric", month: "long", timeZone: "America/Lima" });
    } catch (err) {
      return "";
    }
  }

  // El cupón descuenta solo con el medio de pago con que se ganó.
  const aplica = () => vigente() && (medioElegido === null || state.medio === "todos" || medioElegido === state.medio);
  const MEDIO_TEXTO = { manual: "Yape, Plin o transferencia", linea: "tarjeta o Yape en línea", todos: "cualquier medio" };

  // Cupón de campaña guardado por src/cupon.js y todavía sin reclamar: se muestra ya en el carrito.
  const CAMPANA_KEY = "boomart_campana_v1";
  function campana() {
    try {
      const c = JSON.parse(window.localStorage.getItem(CAMPANA_KEY) || "null");
      return c && c.codigo && c.porcentaje > 0 && Date.parse(c.vence_en) > Date.now() ? c : null;
    } catch (err) { return null; }
  }
  const pendiente = () => (vigente() || (state && state.estado === "reservado") ? null : campana());

  window.BoomartRuleta = {
    porcentaje: () => (aplica() ? state.porcentaje : (!state && pendiente() || {}).porcentaje || 0),
    codigo: () => (aplica() ? state.codigo : (!state && pendiente() || {}).codigo || ""),
    // Cupón vigente aunque sea del otro medio (para avisarle al cliente).
    cupon: () => (vigente() ? { codigo: state.codigo, porcentaje: state.porcentaje, medio: state.medio } : null),
    setMedio: (medio) => {
      const nuevo = medio === "linea" || medio === "manual" ? medio : null;
      if (nuevo === medioElegido) return;
      medioElegido = nuevo;
      if (ui) notify();
    },
    recargar: () => load(),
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

  // El servidor decide: si lo acepta (o ya no sirve), se olvida aquí; si no hubo conexión, se reintenta luego.
  async function reclamarCampana() {
    const c = campana();
    if (!c) return;
    const r = await rpc("campana_cupon_reclamar", { p_codigo: c.codigo });
    if (r && (r.ok || ["ya_reclamado", "usado", "anulado", "vencido", "codigo"].includes(r.error))) {
      try { window.localStorage.removeItem(CAMPANA_KEY); } catch (err) {}
      document.dispatchEvent(new CustomEvent("boomart:campana", { detail: { ok: Boolean(r.ok), error: r.error || "" } }));
    }
  }

  async function load() {
    loading = true;
    render();
    await reclamarCampana();
    const data = await rpc("ruleta_estado", {});
    loading = false;
    state = data && data.ok ? fromServer(data) : { estado: "error" };
    if (["activo", "reservado", "vencido", "sin_premio"].includes(state.estado)) placeAt(state.premio || state.ultimo, false);
    notify();
  }

  // ---------- Rueda (SVG) ----------

  const pt = (radius, deg) => {
    const a = (deg * Math.PI) / 180;
    return [(radius * Math.sin(a)).toFixed(2), (-radius * Math.cos(a)).toFixed(2)];
  };

  // Disco que gira: segmentos, divisiones doradas y una varilla (pin) en cada división.
  function wheelSvg() {
    const r = 100;
    const [x, y] = pt(r, 30);
    const slicePath = `M0 0 L${-x} ${y} A${r} ${r} 0 0 1 ${x} ${y} Z`;
    // Premio mayor (25 %): lámina de oro con reflejos, borde claro, destello que recorre el
    // segmento, chispas que titilan y la leyenda «PREMIO MAYOR».
    const majorSlice = (s, i) => `<g transform="rotate(${i * 60})">
        <path d="${slicePath}" fill="url(#ruletaOro25)"/>
        <g clip-path="url(#ruletaCorte25)"><g class="ruleta-brillo"><rect x="-14" y="-110" width="16" height="120" fill="url(#ruletaDestello)" transform="skewX(-18)"/></g></g>
        <path d="${slicePath}" fill="none" stroke="#FFF3C4" stroke-width="2.2" stroke-linejoin="round" opacity=".9" transform="scale(.965)"/>
        <text font-size="6.9" font-weight="900" fill="#8E0B1F" letter-spacing=".4"><textPath href="#ruletaArco25" startOffset="50%" text-anchor="middle">PREMIO MAYOR</textPath></text>
        <text x="0" y="-51" text-anchor="middle" font-size="28" font-weight="900" fill="#8E0B1F" stroke="#FFFBEA" stroke-width="2.6" paint-order="stroke" letter-spacing="-.5" filter="url(#ruletaResplandor)">${s.lines[0]}</text>
        <text x="0" y="-29" text-anchor="middle" font-size="12" fill="#8E0B1F">★</text>
        <text class="ruleta-chispa" x="-31" y="-62" font-size="9" fill="#FFFFFF">✦</text>
        <text class="ruleta-chispa c2" x="24" y="-60" font-size="8" fill="#FFFFFF">✦</text>
        <text class="ruleta-chispa c3" x="-15" y="-33" font-size="7" fill="#FFFFFF">✦</text>
      </g>`;
    // El premio mayor se dibuja al final (encima de divisiones y vecinos): su cinta sobresale.
    const major = SEGMENTS.map((s, i) => (s.major ? majorSlice(s, i) : "")).join("");
    const slices = SEGMENTS.map((s, i) => {
      if (s.major) return "";
      const big = s.lines.length === 1;
      const text = big
        ? `<text x="0" y="-60" text-anchor="middle" font-size="22" font-weight="800" fill="${s.ink}">${s.lines[0]}</text>`
        : `<text text-anchor="middle" font-size="12.5" font-weight="800" fill="${s.ink}"><tspan x="0" y="-68">${s.lines[0]}</tspan><tspan x="0" y="-54">${s.lines[1]}</tspan></text>`;
      // «Gira otra vez»: la flecha dorada ocupa el lugar del destello.
      const flake = s.icon
        ? `<text x="0" y="-31" text-anchor="middle" font-size="17" font-weight="900" fill="#F2C94C">${s.icon}</text>`
        : `<text x="0" y="-30" text-anchor="middle" font-size="11" fill="${s.ink}" opacity=".55">✦</text>`;
      return `<g transform="rotate(${i * 60})"><path d="${slicePath}" fill="${s.fill}"/>${text}${flake}</g>`;
    }).join("");
    const dividers = SEGMENTS.map((_, i) => {
      const [ex, ey] = pt(r, i * 60 + 30);
      return `<line x1="0" y1="0" x2="${ex}" y2="${ey}" stroke="#D4A23A" stroke-width="1.8"/>`;
    }).join("");
    const pegs = SEGMENTS.map((_, i) => {
      const [px, py] = pt(91, i * 60 + 30);
      return `<circle cx="${px}" cy="${py}" r="4.6" fill="url(#ruletaPin)" stroke="#5A3B0A" stroke-width="1"/>`;
    }).join("");
    return `<svg class="ruleta-wheel" viewBox="-102 -102 204 204" aria-hidden="true" focusable="false">
      <defs><radialGradient id="ruletaPin" cx="35%" cy="30%" r="70%"><stop offset="0" stop-color="#FFF3C4"/><stop offset=".55" stop-color="#E9B949"/><stop offset="1" stop-color="#9C6B12"/></radialGradient>
        <linearGradient id="ruletaOro25" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#FFF6CF"/><stop offset=".2" stop-color="#FBD965"/><stop offset=".42" stop-color="#E3AA33"/>
          <stop offset=".58" stop-color="#FFE48F"/><stop offset=".78" stop-color="#EDB443"/><stop offset="1" stop-color="#B98120"/></linearGradient>
        <filter id="ruletaResplandor" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
        <linearGradient id="ruletaDestello" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#FFFFFF" stop-opacity="0"/><stop offset=".5" stop-color="#FFFFFF" stop-opacity=".85"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient>
        <clipPath id="ruletaCorte25"><path d="${slicePath}"/></clipPath>
        <path id="ruletaArco25" d="M${pt(81, -24).join(" ")} A81 81 0 0 1 ${pt(81, 24).join(" ")}" fill="none"/></defs>
      <circle r="101.5" fill="#0B1530"/>${slices}${dividers}${major}<circle r="100" fill="none" stroke="#D4A23A" stroke-width="3"/>${pegs}</svg>`;
  }

  // Aro fijo con luces de fiesta alrededor del disco.
  function frameSvg() {
    const colors = ["#E1132F", "#F2C94C", "#5B8DEF", "#FFF6E0"];
    const bulbs = Array.from({ length: 20 }, (_, i) => {
      const [bx, by] = pt(105, i * 18 + 9);
      return `<circle class="ruleta-foco" cx="${bx}" cy="${by}" r="3.4" fill="${colors[i % 4]}" style="animation-delay:${(i % 4) * 0.35}s"/>`;
    }).join("");
    return `<svg class="ruleta-frame" viewBox="-112 -112 224 224" aria-hidden="true" focusable="false">
      <defs><linearGradient id="ruletaAro" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F6D77A"/><stop offset=".5" stop-color="#C8922E"/><stop offset="1" stop-color="#8A5A12"/></linearGradient></defs>
      <circle r="111" fill="url(#ruletaAro)"/><circle r="99.5" fill="#0B1530"/>${bulbs}</svg>`;
  }

  // Paleta: indicador rojo con eje dorado; se levanta al chocar con cada varilla.
  function flapperSvg() {
    return `<svg class="ruleta-paleta" viewBox="0 0 36 58" aria-hidden="true" focusable="false">
      <defs><radialGradient id="ruletaEje" cx="35%" cy="30%" r="70%"><stop offset="0" stop-color="#FFF3C4"/><stop offset=".6" stop-color="#E0AC3A"/><stop offset="1" stop-color="#8A5A12"/></radialGradient></defs>
      <path d="M18 7 C29 7 31 19 27 28 L18 55 L9 28 C5 19 7 7 18 7 Z" fill="#E1132F" stroke="#7A0A18" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M13.5 16 C12.8 22 13.8 27 15.6 32" stroke="rgba(255,255,255,.6)" stroke-width="2" fill="none" stroke-linecap="round"/>
      <ellipse cx="10.5" cy="7" rx="6.6" ry="2.8" fill="#F2C94C" stroke="#8A5A12" stroke-width=".8" transform="rotate(-28 10.5 7)"/>
      <ellipse cx="25.5" cy="7" rx="6.6" ry="2.8" fill="#F2C94C" stroke="#8A5A12" stroke-width=".8" transform="rotate(28 25.5 7)"/>
      <circle cx="18" cy="13.5" r="6.4" fill="url(#ruletaEje)" stroke="#5A3B0A" stroke-width="1"/>
      <circle cx="15.6" cy="5.6" r="2.3" fill="#E1132F" stroke="#7A0A18" stroke-width=".6"/>
      <circle cx="20.4" cy="5" r="2.3" fill="#E1132F" stroke="#7A0A18" stroke-width=".6"/></svg>`;
  }

  // ---------- Celebración al ganar: fanfarria, confeti y fuegos artificiales ----------

  function fanfare() {
    const ctx = audio();
    if (!ctx) return;
    try {
      const t0 = ctx.currentTime + 0.02;
      const out = ctx.createGain();
      out.gain.value = 0.16;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 2600;
      lp.connect(out).connect(ctx.destination);
      // "Ta-ta-ta-taaan": Do, Mi, Sol y acorde final de Do mayor.
      const notes = [[523.25, 0, 0.13], [659.25, 0.14, 0.13], [783.99, 0.28, 0.13],
                     [1046.5, 0.44, 0.9], [783.99, 0.44, 0.9], [659.25, 0.44, 0.9], [523.25, 0.44, 0.9]];
      notes.forEach(([freq, at, dur]) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(freq, t0 + at);
        g.gain.setValueAtTime(0.0001, t0 + at);
        g.gain.exponentialRampToValueAtTime(0.5, t0 + at + 0.02);
        g.gain.setValueAtTime(0.5, t0 + at + dur * 0.6);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
        osc.connect(g).connect(lp);
        osc.start(t0 + at);
        osc.stop(t0 + at + dur + 0.05);
      });
      // Campanitas de fiesta encima del acorde.
      [1567.98, 2093, 2637, 3135.96].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        const at = t0 + 0.5 + i * 0.09;
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, at);
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.25, at + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.6);
        osc.connect(g).connect(out);
        osc.start(at);
        osc.stop(at + 0.65);
      });
      // Estallidos suaves de los fuegos artificiales.
      [0.55, 0.95, 1.35].forEach((at) => {
        const len = Math.floor(ctx.sampleRate * 0.25);
        const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
        const src = ctx.createBufferSource();
        const g = ctx.createGain();
        const bp = ctx.createBiquadFilter();
        bp.type = "lowpass";
        bp.frequency.value = 900;
        g.gain.value = 0.5;
        src.buffer = buffer;
        src.connect(bp).connect(g).connect(out);
        src.start(t0 + at);
      });
    } catch (err) {}
  }

  function confetti() {
    const host = document.querySelector("#checkoutDialog") || document.body;
    const canvas = document.createElement("canvas");
    canvas.className = "ruleta-confeti";
    canvas.setAttribute("aria-hidden", "true");
    host.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    if (!ctx) { canvas.remove(); return; }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);
    const colors = ["#E1132F", "#F2C94C", "#5B8DEF", "#FFF6E0", "#FFFFFF", "#D4A23A"];
    const pick = () => colors[Math.floor(Math.random() * colors.length)];
    const parts = [];
    // Lluvia de confeti desde la rueda hacia arriba y a los lados.
    const stage = ui && ui.wheel.getBoundingClientRect();
    const cx = stage ? stage.left + stage.width / 2 : w / 2;
    const cy = stage ? stage.top + stage.height / 2 : h / 2;
    for (let i = 0; i < 160; i += 1) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3;
      const v = 7 + Math.random() * 9;
      parts.push({ kind: Math.random() < 0.18 ? "star" : "paper", x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        size: 6 + Math.random() * 6, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, color: pick(), life: 1, delay: 0 });
    }
    // Tres fuegos artificiales en la parte alta, escalonados.
    [[0.25, 0.22, 330], [0.75, 0.18, 720], [0.5, 0.12, 1100]].forEach(([fx, fy, delay]) => {
      const color = pick();
      for (let i = 0; i < 48; i += 1) {
        const a = (i / 48) * Math.PI * 2;
        const v = 2.5 + Math.random() * 3.5;
        parts.push({ kind: "spark", x: w * fx, y: h * fy, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
          size: 2.4, rot: 0, vr: 0, color: Math.random() < 0.7 ? color : pick(), life: 1, delay });
      }
    });
    const t0 = performance.now();
    let last = t0;
    const star = (x, y, r) => {
      ctx.beginPath();
      for (let i = 0; i < 10; i += 1) {
        const rr = i % 2 ? r * 0.45 : r;
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
    };
    const frame = (now) => {
      const dt = Math.min(2, (now - last) / 16.7);
      last = now;
      const elapsed = now - t0;
      ctx.clearRect(0, 0, w, h);
      let alive = 0;
      for (const p of parts) {
        if (elapsed < p.delay || p.life <= 0) { if (p.life > 0) alive += 1; continue; }
        if (p.kind === "spark") {
          p.vx *= 0.96; p.vy = p.vy * 0.96 + 0.06 * dt; p.life -= 0.012 * dt;
        } else {
          p.vx *= 0.985; p.vy = p.vy * 0.985 + 0.22 * dt; p.rot += p.vr * dt;
          if (elapsed > 2200) p.life -= 0.02 * dt;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.y > h + 20) p.life = 0;
        if (p.life <= 0) continue;
        alive += 1;
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
        ctx.fillStyle = p.color;
        if (p.kind === "spark") {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.kind === "star") {
          star(p.x, p.y, p.size * 0.8);
        } else {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
          ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
      if (alive > 0 && elapsed < 4500) requestAnimationFrame(frame);
      else canvas.remove();
    };
    requestAnimationFrame(frame);
    setTimeout(() => canvas.remove(), 6000);
  }

  function celebrate(pct) {
    const u = buildUi();
    const badge = document.createElement("span");
    badge.className = "ruleta-premio";
    badge.setAttribute("aria-hidden", "true");
    badge.innerHTML = `<small>¡Ganaste!</small><strong>${pct}%</strong><small>de descuento</small>${state && state.codigo ? `<em>${state.codigo}</em>` : ""}`;
    u.wheel.parentNode.appendChild(badge);
    setTimeout(() => badge.remove(), 3200);
    fanfare();
    if (!reducedMotion.matches) confetti();
  }

  // «Gira otra vez»: cartel breve y dos notas ascendentes; invita a girar de nuevo.
  function announceRespin() {
    const u = buildUi();
    const badge = document.createElement("span");
    badge.className = "ruleta-premio ruleta-regiro";
    badge.setAttribute("aria-hidden", "true");
    badge.innerHTML = `<strong>↻</strong><small>¡Gira otra vez!</small>`;
    u.wheel.parentNode.appendChild(badge);
    setTimeout(() => badge.remove(), 2400);
    const ctx = audio();
    if (!ctx) return;
    try {
      [[784, 0], [1175, 0.12]].forEach(([freq, at]) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        const t = ctx.currentTime + 0.02 + at;
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.18, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
        osc.connect(g).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.32);
      });
    } catch (err) {}
  }

  function setRotation(deg) {
    rotation = deg;
    if (ui) ui.wheel.style.transform = `rotate(${deg}deg)`;
  }

  function soundIcon() {
    return muted ? "🔇" : "🔊";
  }

  function buildUi() {
    if (ui) return ui;
    if (!document.querySelector("#ruleta-style")) {
      const link = document.createElement("link");
      link.id = "ruleta-style";
      link.rel = "stylesheet";
      link.href = "/src/ruleta.css?v=8";
      document.head.appendChild(link);
    }
    const section = document.createElement("section");
    section.className = "ruleta";
    section.setAttribute("aria-labelledby", "ruletaTitle");
    section.innerHTML = `
      <span class="ruleta-guirnalda" aria-hidden="true"></span>
      <span class="ruleta-copo c1" aria-hidden="true">✦</span><span class="ruleta-copo c2" aria-hidden="true">✧</span>
      <span class="ruleta-copo c3" aria-hidden="true">✶</span><span class="ruleta-copo c4" aria-hidden="true">✦</span>
      <button type="button" class="ruleta-sonido" aria-pressed="${muted}" aria-label="${muted ? "Activar sonido de la ruleta" : "Silenciar sonido de la ruleta"}">${soundIcon()}</button>
      <p class="eyebrow">🎆 ¡Feliz 2027! · Ruleta BoomArt</p>
      <h3 id="ruletaTitle">Gira y gana un cupón de descuento</h3>
      <p class="ruleta-hint">Elige arriba cómo pagar y luego toca el botón o el centro de la rueda para girar. Tu cupón se aplica automáticamente con el medio de pago que elegiste.</p>
      <div class="ruleta-stage">
        ${frameSvg()}
        ${wheelSvg()}
        <button type="button" class="ruleta-hub" aria-label="Girar la ruleta"><img src="/assets/brand/boomart-icon-asistente.png?v=1" alt=""></button>
        ${flapperSvg()}
      </div>
      <button type="button" class="button primary ruleta-spin">Girar la ruleta</button>
      <p class="ruleta-result" role="status" aria-live="polite"></p>
      <div class="ruleta-cupon" hidden>
        <span class="ruleta-cupon-etiqueta">Tu cupón</span>
        <strong class="ruleta-cupon-codigo"></strong>
        <span class="ruleta-cupon-detalle"></span>
      </div>`;
    // Debajo de los medios de pago: primero se elige cómo pagar y después se gira.
    const anchor = paymentStep.querySelector("#paymentDetail") || paymentStep.querySelector(".checkout-payment-title");
    if (anchor) anchor.parentNode.insertBefore(section, anchor);
    else paymentStep.appendChild(section);
    ui = {
      section,
      wheel: section.querySelector(".ruleta-wheel"),
      flapper: section.querySelector(".ruleta-paleta"),
      button: section.querySelector(".ruleta-spin"),
      hub: section.querySelector(".ruleta-hub"),
      sound: section.querySelector(".ruleta-sonido"),
      result: section.querySelector(".ruleta-result"),
      coupon: section.querySelector(".ruleta-cupon"),
      couponCode: section.querySelector(".ruleta-cupon-codigo"),
      couponDetail: section.querySelector(".ruleta-cupon-detalle")
    };
    ui.button.addEventListener("click", spin);
    // También se gira tocando el centro de la rueda (pedido de Adrián, sobre todo en celular).
    ui.hub.addEventListener("click", spin);
    ui.sound.addEventListener("click", () => {
      muted = !muted;
      try { window.localStorage.setItem(SOUND_KEY, muted ? "0" : "1"); } catch (err) {}
      ui.sound.textContent = soundIcon();
      ui.sound.setAttribute("aria-pressed", String(muted));
      ui.sound.setAttribute("aria-label", muted ? "Activar sonido de la ruleta" : "Silenciar sonido de la ruleta");
      if (!muted) clickSound();
    });
    ui.wheel.style.transform = `rotate(${rotation}deg)`;
    return ui;
  }

  function targetRotation(id, turns, withJitter = true) {
    const idx = Math.max(0, segmentIndex(id, Boolean(turns)));
    const jitter = turns && withJitter ? (Math.random() * 36 - 18) : 0;
    const base = rotation - (rotation % 360);
    let target = base + turns * 360 + ((360 - idx * 60) % 360) + jitter;
    if (target <= rotation) target += 360;
    return target;
  }

  // Golpe seco más grave: la paleta queda trabada en la varilla y la rueda rebota.
  function thudSound() {
    const ctx = audio();
    if (!ctx) return;
    try {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(160, t + 0.08);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.16, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.12);
    } catch (err) {}
  }

  // Giro con tensión (pedido de Adrián, 2026-12-01). El resultado ya lo decidió el servidor;
  // la animación solo dramatiza la llegada:
  //  1) Arranca rápido y frena largo (SPIN_MS): al final avanza muy despacio y los clics se
  //     espacian. Se detiene casi en el borde del segmento ganador, con la paleta presionada
  //     contra la varilla que lo separa del siguiente («casi pasa»).
  //  2) Rebota (BOUNCE_MS) y vuelve despacio al centro del segmento ganador.
  // Las varillas están en las divisiones: con la rueda girada R grados, una pasa bajo la paleta
  // cuando R ≡ 30 (mód 60). El centro del segmento ganador queda en R ≡ 0 (mód 60).
  const BOUNCE_MS = 1400;
  const EDGE_DEG = 26.8; // se detiene a ~3° de la varilla
  function placeAt(id, animate) {
    if (!id || !SEGMENTS.some((s) => s.id === id)) return Promise.resolve();
    const u = buildUi();
    if (!animate || reducedMotion.matches) {
      setRotation(animate ? targetRotation(id, 0) : ((360 - segmentIndex(id, false) * 60) % 360));
      return Promise.resolve();
    }
    const start = rotation;
    const center = targetRotation(id, 7, false);
    const edge = center + EDGE_DEG;
    const rest = center + (Math.random() * 12 - 6);
    const pegIndex = (deg) => Math.floor((deg - 30) / 60);
    // Cuánto empuja la varilla que se acerca a la paleta (0 lejos, hasta -28° al tocarla).
    const push = (deg) => {
      const phase = (((deg - 30) % 60) + 60) % 60;
      return phase > 52 ? -28 * (phase - 52) / 8 : 0;
    };
    return new Promise((resolve) => {
      const t0 = performance.now();
      let lastPeg = pegIndex(start);
      let flap = 0;
      let lastClick = 0;
      let bounced = false;
      let done = false;
      u.flapper.style.transition = "none";
      const finish = () => {
        if (done) return;
        done = true;
        setRotation(rest);
        u.flapper.style.transition = "transform .35s cubic-bezier(.3,1.6,.5,1)";
        u.flapper.style.transform = "rotate(0deg)";
        resolve();
      };
      const frame = (now) => {
        if (done) return;
        const elapsed = now - t0;
        let deg;
        if (elapsed < SPIN_MS) {
          const p = elapsed / SPIN_MS;
          deg = start + (edge - start) * (1 - Math.pow(1 - p, 4));
        } else {
          if (!bounced) { bounced = true; thudSound(); }
          const q = Math.min(1, (elapsed - SPIN_MS) / BOUNCE_MS);
          const eased = q < 0.5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2;
          deg = edge + (rest - edge) * eased;
        }
        setRotation(deg);
        const peg = pegIndex(deg);
        if (peg !== lastPeg) {
          lastPeg = peg;
          flap = -30; // la varilla pasa y suelta la paleta de golpe
          if (now - lastClick > 30) { clickSound(); lastClick = now; }
        }
        flap += (push(deg) - flap) * 0.22;
        u.flapper.style.transform = `rotate(${flap.toFixed(2)}deg)`;
        if (elapsed < SPIN_MS + BOUNCE_MS) requestAnimationFrame(frame);
        else finish();
      };
      requestAnimationFrame(frame);
      // Si la pestaña queda oculta (sin cuadros), igual termina en el resultado.
      setTimeout(finish, SPIN_MS + BOUNCE_MS + 1500);
    });
  }

  function render() {
    const u = buildUi();
    const s = state || {};
    const puedeGirar = !loading && !spinning && (s.estado === "disponible" || s.estado === "regiro");
    const faltaMedio = puedeGirar && !medioElegido;
    const canSpin = puedeGirar && Boolean(medioElegido);
    u.button.hidden = !(loading || spinning || puedeGirar);
    u.hub.disabled = !canSpin;
    u.hub.classList.toggle("is-ready", canSpin);
    u.hub.setAttribute("aria-label", s.estado === "regiro" ? "Girar otra vez la ruleta" : "Girar la ruleta");
    u.button.disabled = !canSpin;
    u.button.textContent = loading ? "Cargando…" : spinning ? "Girando…" : faltaMedio ? "Elige cómo pagar para girar" : s.estado === "regiro" ? "Girar otra vez" : "Girar la ruleta";
    u.result.classList.toggle("is-win", aplica());
    u.section.classList.toggle("is-win", aplica());
    const vence = s.vence_en ? venceTexto(s.vence_en) : "";
    let msg = "";
    if (spinning || loading) msg = "";
    else if (faltaMedio) msg = "Primero elige arriba cómo vas a pagar y luego gira la ruleta.";
    else if (s.estado === "regiro") msg = "↻ ¡Gira otra vez! Tienes un giro extra: toca «Girar otra vez» o el centro de la rueda.";
    else if (aplica() && s.medio === "todos") msg = `🎁 Tu cupón personal de ${s.porcentaje}% ya está aplicado en tu total. Vence el ${vence}.`;
    else if (aplica()) msg = `🎉 ¡Ganaste ${s.porcentaje}% de descuento! Tu cupón ya está aplicado en tu total pagando con ${MEDIO_TEXTO[s.medio]}. También te lo enviamos a tu correo.`;
    else if (vigente()) msg = `Tu cupón de ${s.porcentaje}% es para pagos con ${MEDIO_TEXTO[s.medio]}.`;
    else if (s.estado === "activo") msg = "Tu cupón ya no está vigente. Puedes continuar con tu compra normalmente.";
    else if (s.estado === "reservado") msg = `Tu cupón está reservado para tu pedido ${s.pedido_codigo || ""}, que estamos revisando. Cuando validemos esa compra podrás girar la ruleta otra vez.`;
    else if (s.estado === "vencido") msg = "Tu cupón venció sin usarse. Podrás girar la ruleta otra vez después de tu próxima compra validada.";
    else if (s.estado === "sin_premio") msg = "Suerte para la próxima. Podrás girar la ruleta otra vez después de tu próxima compra validada. Puedes continuar con tu compra normalmente.";
    else if (s.estado === "bloqueado") msg = "Este dispositivo ya giró la ruleta en las últimas 24 horas con otro número de WhatsApp. Puedes continuar con tu compra normalmente.";
    else if (s.estado === "limite") msg = "Alcanzaste el límite de giros por hoy. Puedes continuar con tu compra normalmente.";
    else if (s.estado === "error") msg = "La ruleta no está disponible en este momento. Puedes continuar con tu compra normalmente.";
    u.result.textContent = msg;
    // Ticket con el código del cupón (activo, reservado o vencido).
    const showCoupon = !spinning && !loading && Boolean(s.codigo) && ["activo", "reservado", "vencido"].includes(s.estado);
    u.coupon.hidden = !showCoupon;
    u.coupon.classList.toggle("is-off", s.estado === "vencido");
    if (showCoupon) {
      u.couponCode.textContent = s.codigo;
      u.couponDetail.textContent = s.estado === "vencido"
        ? `-${s.porcentaje}% · vencido`
        : s.estado === "reservado"
          ? `-${s.porcentaje}% · reservado para ${s.pedido_codigo}`
          : `-${s.porcentaje}% · pagando con ${MEDIO_TEXTO[s.medio]} · válido hasta el ${vence}`;
    }
  }

  async function spin() {
    if (spinning || loading || !medioElegido) return;
    const lines = window.BoomartCart ? window.BoomartCart.getState().lines : [];
    if (!lines.length) return;
    audio(); // el audio se habilita en el mismo toque del botón (requisito de iPhone/Safari)
    spinning = true;
    render();
    const data = await rpc("ruleta_girar", {
      p_medio: medioElegido,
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
    state = fromServer(data);
    spinning = false;
    notify();
    if (!data.repetido && vigente()) celebrate(state.porcentaje);
    else if (!data.repetido && data.resultado === "otra_vez") announceRespin();
  }

  // Al mostrarse el paso final se consulta el estado real en el servidor.
  new MutationObserver(() => {
    if (!paymentStep.hidden && !spinning) load();
  }).observe(paymentStep, { attributes: true, attributeFilter: ["hidden"] });

  // Pedido enviado con el cupón: el servidor lo deja reservado para ese pedido.
  document.addEventListener("boomart:order-sent", (event) => {
    const detail = (event && event.detail) || {};
    if (detail.couponApplied && state && state.estado === "activo") {
      state = { ...state, estado: "reservado", pedido_codigo: (detail.pedido && detail.pedido.codigo) || "" };
      notify();
    }
  });

  // Carrito abierto en otra visita: refleja un cupón vigente sin esperar al checkout.
  const consultar = (siempre) => {
    if (!isRegistered()) return;
    reclamarCampana().then(() => rpc("ruleta_estado", {})).then((data) => {
      if (!data || !data.ok || spinning || (state && !siempre)) return;
      state = fromServer(data);
      if (ui) render();
      if (window.BoomartCart && typeof window.BoomartCart.refresh === "function") window.BoomartCart.refresh();
    });
  };
  consultar(false);
  document.addEventListener("boomart:campana-nueva", () => consultar(true));
})();
