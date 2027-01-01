/*
 * Panel de visitas BoomArt v2 (boomart.pe/panel/). Visual e interactivo.
 *
 * Lee la medición propia y anónima con funciones privadas de Supabase que solo
 * responden al correo del administrador: panel_resumen, panel_entradas y
 * panel_detalle (orígenes con dominio, tiempo por producto, páginas, acciones).
 * Si panel_detalle todavía no está activada, el panel funciona con lo demás.
 *
 * No escribe nada: solo consulta y dibuja. No muestra nombres, correos,
 * teléfonos ni IP (no se guardan). Los logotipos de cada origen y las banderas
 * se piden sin enviar la dirección del panel (referrerpolicy=no-referrer).
 */
(function () {
  "use strict";

  const ADMIN_EMAIL = "boomart.3d@gmail.com";
  const O = window.BoomartOrigenes;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const sinMovimiento = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- Formato ----------
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (n) => Number(n || 0);
  const fmt = (n) => num(n).toLocaleString("es-PE");
  const pctN = (a, b) => (num(b) > 0 ? (num(a) / num(b)) * 100 : 0);
  const decimal = (x) => (x < 10 ? (Math.round(x * 10) / 10) : Math.round(x)).toLocaleString("es-PE");
  const fmtPct = (a, b) => (num(b) > 0 ? `${decimal(pctN(a, b))}%` : "—");
  const fmtSeg = (s) => {
    s = Math.round(num(s));
    if (s >= 3600) return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
    return s >= 60 ? `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ""}` : `${s} s`;
  };
  const fmtSegCorto = (s) => { s = Math.round(num(s)); return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : `${s}s`; };
  const plural = (n, uno, varios) => `${fmt(n)} ${num(n) === 1 ? uno : varios}`;
  // Número que se anima al aparecer (cuenta desde 0).
  const cnt = (n, tipo) => {
    const v = num(n);
    const txt = tipo === "pct" ? `${decimal(v)}%` : fmt(v);
    return `<span class="cnt" data-n="${v}" data-t="${tipo || "int"}">${txt}</span>`;
  };

  // ---------- Íconos de línea ----------
  const ICONOS = {
    ojo: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    carrito: '<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h3l2.6 12.2a1 1 0 0 0 1 .8h9.6a1 1 0 0 0 1-.8L21 7H6"/>',
    chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.6A8 8 0 1 1 21 12z"/>',
    reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    mano: '<path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10m0-.5a1.5 1.5 0 0 1 3 0V11m0-.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.6a6 6 0 0 1-4.9-2.6L4.3 15.2a1.5 1.5 0 0 1 2.4-1.8L9 16"/>',
    fuego: '<path d="M12 22a7 7 0 0 0 7-7c0-4-3-6.5-4-10-2 1.8-3 4-3 6-1-.8-2-2.2-2-4-3 3-5 6-5 8a7 7 0 0 0 7 7z"/>',
    personas: '<circle cx="9" cy="8" r="3.4"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.4 3.4 0 0 1 0 6.8M17.5 14a6 6 0 0 1 4 6"/>',
    celular: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
    pantalla: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/>',
    lupa: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    alerta: '<path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17h.01"/>',
    chispa: '<path d="M12 3c.6 4.2 2.4 6.2 6.8 7-4.4.8-6.2 2.8-6.8 7-.6-4.2-2.4-6.2-6.8-7C9.6 9.2 11.4 7.2 12 3z"/><path d="M19 3v4M17 5h4"/>',
    trofeo: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4z"/><path d="M8 6H4.5a3 3 0 0 0 3.5 4M16 6h3.5a3 3 0 0 1-3.5 4M12 13v4M8 21h8M9.5 17h5"/>',
    compartir: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.5M8.2 13.2l7.6 4.5"/>',
    enlace: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    mundo: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    bolsa: '<path d="M5 8h14l-1 13H6L5 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
    corazon: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
    pin: '<path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    filtro: '<path d="M3 5h18l-7 8v6l-4 2v-8L3 5z"/>',
    calendario: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    puerta: '<path d="M14 3H6v18h8"/><path d="M10 12h11M18 9l3 3-3 3"/>',
    nuevo: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 12.5-6.6M19 15v6M16 18h6"/>',
    repite: '<path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5"/><path d="M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5"/>',
    cerrar: '<path d="M6 6l12 12M18 6 6 18"/>',
    externo: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    baja: '<path d="M12 4v14M6 12l6 6 6-6"/>',
    juego: '<path d="M7 8h10a5 5 0 0 1 5 5v1a4 4 0 0 1-7 2.6L14 16h-4l-1 .6A4 4 0 0 1 2 14v-1a5 5 0 0 1 5-5z"/><path d="M7 11v4M5 13h4M16 12h.01M18 14h.01"/>',
  };
  const ic = (n, cls) => `<svg class="ic${cls ? ` ${cls}` : ""}" viewBox="0 0 24 24" aria-hidden="true">${ICONOS[n] || ""}</svg>`;

  // ---------- Logotipos de cada origen ----------
  const DOMINIOS = {
    chatgpt: "chatgpt.com", chatgpt_ads: "chatgpt.com", claude: "claude.ai", gemini: "gemini.google.com", perplexity: "perplexity.ai",
    copilot: "copilot.microsoft.com", google: "google.com", google_ads: "ads.google.com", bing: "bing.com", otros_buscadores: "duckduckgo.com",
    instagram: "instagram.com", facebook: "facebook.com", meta_ads: "meta.com", tiktok: "tiktok.com", tiktok_ads: "tiktok.com",
    youtube: "youtube.com", whatsapp: "whatsapp.com", correo: "gmail.com",
    grok: "grok.com", deepseek: "deepseek.com", meta_ai: "meta.ai",
  };
  const ICONO_FAM = { directo: "enlace", compartidos: "compartir", otros: "mundo", otras_redes: "mundo", otras_ia: "chispa" };
  const PAGADOS = new Set(["chatgpt_ads", "meta_ads", "google_ads", "tiktok_ads"]);
  const logo = (fam, size) => {
    const s = size || 32;
    const info = O.FAMILIAS[fam] || O.FAMILIAS.otros;
    const d = DOMINIOS[fam];
    const pago = PAGADOS.has(fam) ? '<i class="pago" title="Anuncio pagado">$</i>' : "";
    if (d) {
      return `<span class="logo" style="width:${s}px;height:${s}px"><img src="https://www.google.com/s2/favicons?domain=${d}&amp;sz=64" alt="${esc(info.t)}" width="${Math.round(s * 0.66)}" height="${Math.round(s * 0.66)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.outerHTML='<b>${esc(info.s)}</b>'">${pago}</span>`;
    }
    return `<span class="logo" style="width:${s}px;height:${s}px">${ic(ICONO_FAM[fam] || "mundo")}${pago}</span>`;
  };
  const bandera = (pais) => (pais && /^[A-Z]{2}$/.test(pais)
    ? `<img class="flag" src="https://flagcdn.com/w40/${pais.toLowerCase()}.png" alt="" width="22" height="16" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`
    : `<span class="flag vacia">${ic("mundo")}</span>`);

  const TAB_IC = { resumen: "trofeo", juegos: "juego", origen: "mundo", productos: "bolsa", comportamiento: "mano", audiencia: "personas", recorridos: "carrito", ayuda: "alerta" };
  $$(".tab").forEach((b) => b.insertAdjacentHTML("afterbegin", ic(TAB_IC[b.dataset.tab])));

  // ---------- Vistas de acceso ----------
  const vistas = { cargando: $("#vistaCargando"), login: $("#vistaLogin"), sin: $("#vistaSinAcceso"), panel: $("#vistaPanel") };
  const show = (name) => {
    Object.entries(vistas).forEach(([k, el]) => { el.hidden = k !== name; });
    $("#topActions").hidden = !(name === "panel" || name === "sin");
  };

  // Vista previa local con datos sintéticos (archivo de prueba no publicado).
  const demo = window.BOOMART_PANEL_DEMO || null;
  const cfg = window.BOOMART_SUPABASE;
  let sb = demo;
  if (!sb) {
    if (!cfg || !window.supabase || typeof window.supabase.createClient !== "function") {
      vistas.cargando.innerHTML = '<p class="msg err">No se pudo cargar el sistema de acceso (Supabase). Revisa tu conexión e inténtalo de nuevo.</p>';
      return;
    }
    sb = window.supabase.createClient(cfg.url, cfg.publishableKey);
  }

  // ---------- Catálogo (nombres y fotos) ----------
  let catalogo = {};
  fetch("../data/products.json").then((r) => r.json()).then((arr) => {
    (Array.isArray(arr) ? arr : []).forEach((p) => {
      catalogo[p.id] = { nombre: p.name, img: p.image ? `../${p.image}` : "", cat: p.category || "", precio: p.regularPrice };
    });
    if (datos) dibujarTodo();
  }).catch(() => {});
  const prodNombre = (id) => (catalogo[id] && catalogo[id].nombre) || id;
  const prodImg = (id, cls, ya) => {
    const c = catalogo[id];
    return c && c.img ? `<img class="${cls || "thumb"}" src="${esc(c.img)}" alt="" loading="${ya ? "eager" : "lazy"}" decoding="async">` : `<span class="${cls || "thumb"} sin-foto">${ic("bolsa")}</span>`;
  };

  // ---------- Etiquetas ----------
  const CAT_NOMBRES = {
    "saint-seiya": "Saint Seiya", "harry-potter": "Harry Potter", "marvel-dc": "Marvel & DC",
    "series-y-peliculas": "Series y Películas", macetas: "Macetas", "mundial-de-futbol": "Mundial de Fútbol", halloween: "Halloween",
  };
  const catNombre = (k) => CAT_NOMBRES[k] || String(k || "").replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
  const paginaLabel = (land) => {
    land = String(land || "/");
    let m;
    if (land === "/" || land === "/index.html") return { t: "Página de inicio", s: "boomart.pe" };
    m = land.match(/^\/\?categoria=([^&]+)/);
    if (m) return { t: `Catálogo ${catNombre(m[1])}`, s: m[1] === "saint-seiya" ? "boomart.pe/saintseiya" : `boomart.pe/?categoria=${m[1]}` };
    m = land.match(/^\/\?producto=([^&]+)/);
    if (m) return { t: prodNombre(m[1]), s: `boomart.pe/?producto=${m[1]}`, prod: m[1] };
    if (/^\/halloween\/?$/i.test(land)) return { t: "Página Halloween", s: "boomart.pe/Halloween/" };
    m = land.match(/^\/producto\/([^/?]+)/);
    if (m) return { t: prodNombre(m[1]), s: land, prod: m[1] };
    m = land.match(/^\/categoria\/([^/?]+)/);
    if (m) return { t: `Categoría ${catNombre(m[1])}`, s: land };
    if (/^\/polos\/diseno\//.test(land)) return { t: `Polo ${(land.split("/")[3] || "").replace(/-/g, " ")}`, s: land };
    if (land.startsWith("/polos")) return { t: "Polos", s: land };
    if (land.startsWith("/saintseiya")) return { t: "Saint Seiya", s: land };
    if (land.startsWith("/nosotros")) return { t: "Nosotros", s: land };
    if (land.startsWith("/politicas")) return { t: "Políticas de compra", s: land };
    if (land.startsWith("/opinion")) return { t: "Reseñas", s: land };
    if (land.startsWith("/seguimiento")) return { t: "Seguimiento de pedido", s: land };
    if (land.startsWith("/registro-cliente")) return { t: "Registro de cliente", s: land };
    if (land.startsWith("/radar")) return { t: "Radar", s: land };
    if (land.startsWith("/amigo-secreto")) return { t: "Amigo secreto", s: land };
    if (land.startsWith("/impresion-3d-personalizada")) return { t: "Impresión 3D personalizada", s: land };
    if (land.startsWith("/cosplay")) return { t: "Cosplay", s: land };
    if (land.startsWith("/merchandising-corporativo")) return { t: "Merchandising corporativo", s: land };
    if (land.startsWith("/catalogo")) return { t: "Catálogo simple", s: land };
    if (land.startsWith("/libro-de-reclamaciones")) return { t: "Libro de reclamaciones", s: land };
    if (land.startsWith("/historias")) return { t: "Historias", s: land };
    if (land.startsWith("/adivina")) return { t: "Juego: Dumbledore adivina", s: land };
    if (land.startsWith("/sombrero")) return { t: "Juego: Sombrero Seleccionador", s: land };
    if (land.startsWith("/juegos/timo")) return { t: "Juego: Examen TIMO", s: land };
    if (land.startsWith("/juegos/ajedrez/aprender")) return { t: "Escuela de ajedrez", s: land };
    if (land.startsWith("/juegos/ajedrez")) return { t: "Juego: Ajedrez de las casas", s: land };
    if (land.startsWith("/juegos/album")) return { t: "Álbum de cromos", s: land };
    if (land.startsWith("/juegos/ceniza")) return { t: "Juego: Ceniza (demo)", s: land };
    if (land.startsWith("/juegos")) return { t: "Sala de juegos", s: land };
    return { t: land, s: "" };
  };
  const BOTONES = {
    flotante: "Botón flotante", ficha: "Ficha en la tienda", producto: "Página del producto",
    producto_texto: "Texto del producto", pie: "Pie de página", ofertas: "Franja de ofertas",
    categoria: "Categorías", medida: "Pedido a medida", menu: "Menú superior", redes: "Franja «Síguenos»", otro: "Otros enlaces",
    asistente: "Asistente de compras", pedido_reabrir: "Volver a abrir el pedido", personalizada: "Impresión 3D personalizada",
    cosplay: "Página Cosplay", catalogo: "Catálogo simple", nosotros: "Nosotros", corporativo: "Merchandising corporativo",
    polos: "Polos", amigo_secreto: "Amigo secreto (consulta a BoomArt)",
  };
  const ACCIONES = {
    ver_producto: ["ojo", "Abrieron productos"], filtrar: ["filtro", "Filtraron"], buscar: ["lupa", "Buscaron"],
    agregar_carrito: ["carrito", "Al carrito"], abrir_carrito: ["bolsa", "Abrieron carrito"], iniciar_compra: ["bolsa", "Iniciaron compra"],
    pedido_whatsapp: ["chat", "Pedidos enviados"], clic_whatsapp: ["chat", "Clics WhatsApp"], compartir: ["compartir", "Compartieron"],
    me_gusta: ["corazon", "Corazones"], quitar_me_gusta: ["corazon", "Quitaron corazón"],
    juego_inicio: ["juego", "Partidas empezadas"], juego_fin: ["juego", "Partidas terminadas"],
  };
  const DIAS = ["", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
  const DIAS_LARGO = ["", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

  // ---------- Fechas (hora de Lima, UTC-5 fijo) ----------
  const LIMA_MS = 5 * 3600 * 1000;
  const ymd = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  const limaHoy = () => new Date(Date.now() - LIMA_MS);
  const sumaDias = (d, n) => new Date(d.getTime() + n * 86400000);
  const inicioLima = (f) => new Date(`${f}T00:00:00-05:00`).toISOString();
  const fechaCorta = (s) => {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("es-PE", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  };
  const fechaHora = (iso) => new Date(iso).toLocaleString("es-PE", {
    timeZone: "America/Lima", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
  });

  let rango = "7d";
  const calcularRango = () => {
    const hoy = limaHoy();
    const h = ymd(hoy);
    const manana = ymd(sumaDias(hoy, 1));
    let r;
    if (rango === "ayer") r = { desde: inicioLima(ymd(sumaDias(hoy, -1))), hasta: inicioLima(h), etiqueta: "Ayer", comp: "anteayer", dias: 1 };
    else if (rango === "7d") r = { desde: inicioLima(ymd(sumaDias(hoy, -6))), hasta: inicioLima(manana), etiqueta: "Últimos 7 días", comp: "los 7 días anteriores", dias: 7 };
    else if (rango === "30d") r = { desde: inicioLima(ymd(sumaDias(hoy, -29))), hasta: inicioLima(manana), etiqueta: "Últimos 30 días", comp: "los 30 días anteriores", dias: 30 };
    else if (rango === "todo") r = { desde: inicioLima("2026-10-01"), hasta: inicioLima(manana), etiqueta: "Histórico completo", comp: null, dias: 999 };
    else if (rango === "custom") {
      const d = $("#inDesde").value || h;
      const a = $("#inHasta").value < d ? d : ($("#inHasta").value || d);
      const finExcl = ymd(sumaDias(new Date(`${a}T00:00:00Z`), 1));
      const dias = Math.round((new Date(`${finExcl}T00:00:00Z`) - new Date(`${d}T00:00:00Z`)) / 86400000);
      r = { desde: inicioLima(d), hasta: inicioLima(finExcl), etiqueta: `Del ${fechaCorta(d)} al ${fechaCorta(a)}`, comp: `los ${dias} días anteriores`, dias };
    } else r = { desde: inicioLima(h), hasta: inicioLima(manana), etiqueta: "Hoy", comp: "ayer a la misma hora", dias: 1 };
    const ahora = Date.now();
    r.incluyeHoy = new Date(r.hasta).getTime() > ahora;
    if (r.comp) {
      // Período anterior de igual duración; si incluye hoy, hasta la misma hora.
      const largo = new Date(r.hasta) - new Date(r.desde);
      r.prevDesde = new Date(new Date(r.desde).getTime() - largo).toISOString();
      r.prevHasta = r.incluyeHoy ? new Date(ahora - largo).toISOString() : r.desde;
    }
    return r;
  };

  // ---------- Tooltip compartido ----------
  const tip = $("#tip");
  const moverTip = (ev) => {
    const x = Math.min(window.innerWidth - tip.offsetWidth - 10, ev.clientX + 14);
    const y = ev.clientY - tip.offsetHeight - 12 < 8 ? ev.clientY + 18 : ev.clientY - tip.offsetHeight - 12;
    tip.style.left = `${Math.max(8, x)}px`; tip.style.top = `${y}px`;
  };
  document.addEventListener("pointerover", (ev) => {
    const el = ev.target.closest && ev.target.closest("[data-tip]");
    if (!el) { tip.hidden = true; return; }
    tip.innerHTML = el.getAttribute("data-tip");
    tip.hidden = false; moverTip(ev);
  });
  document.addEventListener("pointermove", (ev) => { if (!tip.hidden) moverTip(ev); });
  document.addEventListener("scroll", () => { tip.hidden = true; }, { passive: true });

  // ---------- Animaciones al aparecer ----------
  const animar = (raiz) => {
    if (sinMovimiento) return;
    $$(".cnt", raiz).forEach((el) => {
      const fin = num(el.dataset.n); const tipo = el.dataset.t;
      if (!fin) return;
      const t0 = performance.now(); const dur = 750;
      const paso = (t) => {
        const k = Math.min(1, (t - t0) / dur); const e = 1 - Math.pow(1 - k, 3);
        const v = fin * e;
        el.textContent = tipo === "pct" ? `${decimal(v)}%` : fmt(Math.round(v));
        if (k < 1) requestAnimationFrame(paso);
      };
      requestAnimationFrame(paso);
    });
    raiz.classList.remove("anim"); void raiz.offsetWidth; raiz.classList.add("anim");
  };

  // ---------- Piezas visuales ----------
  // Cambio contra el período anterior (flecha + número, nunca solo color).
  const chip = (cur, prev, inverso) => {
    if (prev == null || !estado.rango.comp) return "";
    cur = num(cur); prev = num(prev);
    const t = `data-tip="Antes: ${esc(fmt(prev))} (${esc(estado.rango.comp)})"`;
    if (cur === prev) return `<span class="chip igual" ${t}>= igual</span>`;
    if (prev === 0) return `<span class="chip ${inverso ? "down" : "up"}" ${t}>▲ nuevo</span>`;
    const c = ((cur - prev) / prev) * 100; const sube = c > 0; const bien = inverso ? !sube : sube;
    return `<span class="chip ${bien ? "up" : "down"}" ${t}>${sube ? "▲" : "▼"} ${decimal(Math.abs(c))}%</span>`;
  };

  const spark = (vals) => {
    if (!vals || vals.length < 2) return "";
    const max = Math.max(1, ...vals); const w = 120; const h = 34;
    const pts = vals.map((v, i) => `${((i * w) / (vals.length - 1)).toFixed(1)},${(h - 3 - (v / max) * (h - 8)).toFixed(1)}`).join(" ");
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,${h} ${pts} ${w},${h}" fill="currentColor" opacity=".13"/><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2.2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
  };

  // Gráfico circular con huecos de 2 px entre partes y total al centro.
  const dona = (segs, centro, sub, opts) => {
    const o = opts || {};
    const vivos = segs.filter((s) => num(s.v) > 0);
    const tot = vivos.reduce((a, s) => a + num(s.v), 0);
    const r = 58; const c = 2 * Math.PI * r; const gap = vivos.length > 1 ? 2.5 : 0;
    let off = 0;
    const arcos = vivos.map((s) => {
      const parte = (num(s.v) / tot) * c; const largo = Math.max(0.5, parte - gap);
      const a = `<circle class="arco${s.attr ? " link" : ""}" r="${r}" cx="80" cy="80" fill="none" stroke="${s.color}" stroke-width="${o.grosor || 24}" stroke-dasharray="${largo.toFixed(2)} ${(c - largo).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 80 80)"${s.tip ? ` data-tip="${esc(s.tip)}"` : ""}${s.attr || ""}/>`;
      off += parte; return a;
    }).join("");
    return `<svg class="dona" viewBox="0 0 160 160" role="img" aria-label="${esc(o.aria || "Gráfico circular")}"><circle r="${r}" cx="80" cy="80" fill="none" stroke="var(--dato-fondo)" stroke-width="${o.grosor || 24}"/>${arcos}<text x="80" y="${sub ? 80 : 88}" text-anchor="middle" class="dona-n">${centro}</text>${sub ? `<text x="80" y="101" text-anchor="middle" class="dona-s">${sub}</text>` : ""}</svg>`;
  };

  // Barras horizontales; cada fila puede abrir algo al tocarla.
  const barras = (filas, opts) => {
    const o = opts || {};
    if (!filas.length) return `<p class="vacio">${o.vacio || "Sin datos todavía."}</p>`;
    const max = Math.max(1, ...filas.map((f) => num(f.n)));
    return `<div class="bars">${filas.map((f) => `
      <div class="bar-row${f.attr ? " link" : ""}"${f.attr || ""}${f.tip ? ` data-tip="${esc(f.tip)}"` : ""}>
        <div class="lab">${f.pre || ""}<span class="txt">${f.lab}${f.sub ? `<small>${f.sub}</small>` : ""}</span></div>
        <div class="track"><div class="fill${f.rojo ? " rojo" : ""}" style="width:${Math.max(0.6, (num(f.n) / max) * 100)}%${f.color ? `;background:${f.color}` : ""}"></div></div>
        <div class="num"><strong>${cnt(f.n)}</strong>${f.extra != null && f.extra !== "" ? `<small>${f.extra}</small>` : ""}</div>
      </div>`).join("")}</div>`;
  };

  // Columnas verticales con parte roja opcional (intención real).
  const columnas = (items, opts) => {
    const o = opts || {};
    if (!items.length) return '<p class="vacio">Sin datos todavía.</p>';
    const max = Math.max(1, ...items.map((i) => num(i.v)));
    const tope = max <= 5 ? max : Math.ceil(max / 5) * 5;
    const salto = Math.max(1, Math.ceil(items.length / (o.etiquetas || 12)));
    const pico = items.reduce((m, i, k) => (num(i.v) > num(items[m].v) ? k : m), 0);
    let html = `<div class="cols${o.bajo ? " bajo" : ""}" role="img" aria-label="${esc(o.aria || "Gráfico de columnas")}">`;
    [tope, tope / 2].forEach((g) => { html += `<div class="grid-l" style="bottom:${(g / tope) * 100}%"><span>${fmt(Math.round(g))}</span></div>`; });
    items.forEach((i, k) => {
      const alto = (num(i.v) / tope) * 100;
      const rojo = num(i.v) ? (num(i.r) / num(i.v)) * 100 : 0;
      html += `<div class="col${o.marcarPico && k === pico ? " pico" : ""}" data-tip="<strong>${esc(i.titulo)}</strong><br>${esc(fmt(i.v))} ${esc(o.unidad || "visitas")}${i.r ? `<br>${esc(fmt(i.r))} con intención` : ""}"><div class="b" style="height:${alto}%"><i style="height:${rojo}%"></i></div></div>`;
    });
    html += `</div><div class="cols-x">${items.map((i, k) => `<span>${k % salto === 0 ? esc(i.x) : ""}</span>`).join("")}</div>`;
    return html;
  };

  // Tira de 24 horas con la hora pico en rojo.
  const tiraHoras = (horas) => {
    const m = {}; (horas || []).forEach((x) => { m[x.hora] = num(x.sesiones); });
    const max = Math.max(1, ...Object.values(m));
    const pico = Object.entries(m).sort((a, b) => b[1] - a[1])[0];
    return `<div class="tira">${Array.from({ length: 24 }, (_, h) => `<i class="${pico && Number(pico[0]) === h ? "pico" : ""}" style="height:${Math.max(6, ((m[h] || 0) / max) * 100)}%" data-tip="${h}:00 · ${fmt(m[h] || 0)} visitas"></i>`).join("")}</div>`;
  };

  const tabla = (cabeceras, filas, vacio) => `<div class="tbl-wrap"><table><thead><tr>${cabeceras.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${
    filas.length ? filas.join("") : `<tr><td colspan="${cabeceras.length}" style="text-align:center;color:var(--muted)">Sin datos todavía</td></tr>`
  }</tbody></table></div>`;

  const titulo = (txt, ayuda) => `<h2>${txt}${ayuda ? ` <span class="ayuda-i" data-tip="${esc(ayuda)}" tabindex="0">?</span>` : ""}</h2>`;

  // ---------- Estado ----------
  let datos = null; // { resumen, entradas, detalle, prev: { resumen, detalle } }
  const estado = { tab: "resumen", canal: null, ordenProd: "vistas", metrica: "sesiones", rango: calcularRango(), modulos: new Set() };

  const filasOrigen = (det, res) => {
    if (det && Array.isArray(det.origenes)) return det.origenes;
    return ((res && res.fuentes) || []).map((r) => ({ ...r, ref: "", seg_total: num(r.seg_promedio) * num(r.interaccion), rebote: null }));
  };
  const familias = () => O.agrupar(filasOrigen(datos.detalle, datos.resumen));
  const familiasPrev = () => (datos.prev ? O.agrupar(filasOrigen(datos.prev.detalle, datos.prev.resumen)) : null);
  // Tiempo mirando cada producto: combina la ficha dentro de la tienda y su página propia.
  const conTiempo = (p) => {
    const nPag = num(p.vistas_medidas); const nFicha = num(p.fichas_medidas);
    const t_n = nPag + nFicha;
    const t_seg = t_n ? Math.round((num(p.seg_promedio) * nPag + num(p.seg_ficha) * nFicha) / t_n) : 0;
    return { ...p, t_n, t_seg };
  };
  let cacheProd = null;
  const productos = () => {
    if (cacheProd && cacheProd.datos === datos) return cacheProd.lista;
    const base = datos.detalle && Array.isArray(datos.detalle.productos)
      ? datos.detalle.productos
      : ((datos.resumen && datos.resumen.productos) || []).map((p) => ({ ...p, seg_promedio: 0, vistas_medidas: 0, en_pedido: 0 }));
    cacheProd = { datos, lista: base.map(conTiempo) };
    return cacheProd.lista;
  };
  const colorCanal = (k) => (O.CANALES.find((c) => c.k === k) || {}).color || "var(--line)";
  const nombreCanal = (k) => (O.CANALES.find((c) => c.k === k) || {}).t || k;
  const CANAL_CORTO = { ia: "IA", buscadores: "Buscadores", redes: "Redes", anuncios: "Anuncios", mensajes: "WhatsApp y correo", directo: "Directo", otros: "Otros" };

  // ======================================================================
  // RESUMEN
  // ======================================================================
  const METRICAS = {
    sesiones: { t: "Visitas", ic: "personas", serie: "sesiones" },
    interaccion: { t: "Personas reales", ic: "mano", serie: "interaccion" },
    intencion: { t: "Intención de compra", ic: "fuego", serie: "intencion" },
  };

  const tarjetasDestacadas = () => {
    const r = datos.resumen; const k = r.kpi || {};
    const tot = num(k.sesiones);
    if (!tot) return [];
    const agr = familias(); const agrP = familiasPrev();
    const fams = agr.familias.filter((f) => f.sesiones > 0);
    const out = [];

    const top = fams.find((f) => f.familia !== "directo") || fams[0];
    if (top) out.push(`<button type="button" class="dest-card link" data-abrir-fam="${esc(top.familia)}"><span class="dc-et">${ic("trofeo")}Origen n.º 1</span><span class="dc-vis">${logo(top.familia, 52)}</span><span class="dc-v">${cnt(pctN(top.sesiones, tot), "pct")}</span><span class="dc-l">${esc(top.nombre)}</span></button>`);

    const jt = datos.juegos && datos.juegos.total;
    if (jt && num(jt.sesiones)) out.push(`<button type="button" class="dest-card link" data-ir-tab="juegos"><span class="dc-et">${ic("juego")}Por los juegos</span><span class="dc-vis">${ic("juego", "ic-xl")}</span><span class="dc-v">${cnt(jt.entraron)}</span><span class="dc-l">entraron a la web por un juego</span></button>`);

    const ia = fams.filter((f) => f.canal === "ia");
    const iaTot = ia.reduce((s, f) => s + f.sesiones, 0);
    const iaPrev = agrP ? agrP.familias.filter((f) => f.canal === "ia").reduce((s, f) => s + f.sesiones, 0) : null;
    out.push(`<button type="button" class="dest-card link" data-canal-ir="ia"><span class="dc-et">${ic("chispa")}Desde IA</span><span class="dc-logos">${ia.length ? ia.slice(0, 4).map((f) => `<span class="mini-logo" data-tip="${esc(f.nombre)}: ${esc(fmt(f.sesiones))}">${logo(f.familia, 34)}<b>${fmt(f.sesiones)}</b></span>`).join("") : `<span class="mini-logo">${logo("chatgpt", 34)}<b>0</b></span>`}</span><span class="dc-v">${cnt(iaTot)} ${chip(iaTot, iaPrev)}</span><span class="dc-l">visitas</span></button>`);

    const minimo = Math.max(8, tot * 0.02);
    const conVolumen = fams.filter((f) => f.sesiones >= minimo && f.familia !== "otros");
    const mejor = conVolumen.slice().sort((x, y) => pctN(y.intencion, y.sesiones) - pctN(x.intencion, x.sesiones))[0];
    if (mejor && mejor.intencion > 0) out.push(`<button type="button" class="dest-card link bueno" data-abrir-fam="${esc(mejor.familia)}"><span class="dc-et">${ic("fuego")}Compran más</span><span class="dc-vis">${logo(mejor.familia, 52)}</span><span class="dc-v">${cnt(pctN(mejor.intencion, mejor.sesiones), "pct")}</span><span class="dc-l">${esc(mejor.nombre)}</span></button>`);

    const ps = productos().filter((p) => p.producto);
    const visto = ps.slice().sort((x, y) => num(y.vistas) - num(x.vistas))[0];
    if (visto && num(visto.vistas)) out.push(`<button type="button" class="dest-card link foto" data-abrir-prod="${esc(visto.producto)}"><span class="dc-et">${ic("ojo")}Más visto</span>${prodImg(visto.producto, "dc-foto", true)}<span class="dc-v">${cnt(visto.vistas)}</span><span class="dc-l recorte">${esc(prodNombre(visto.producto))}</span></button>`);
    const agregado = ps.slice().sort((x, y) => num(y.agregados) - num(x.agregados))[0];
    if (agregado && num(agregado.agregados) && (!visto || agregado.producto !== visto.producto)) out.push(`<button type="button" class="dest-card link foto" data-abrir-prod="${esc(agregado.producto)}"><span class="dc-et">${ic("carrito")}Más al carrito</span>${prodImg(agregado.producto, "dc-foto", true)}<span class="dc-v">${cnt(agregado.agregados)}</span><span class="dc-l recorte">${esc(prodNombre(agregado.producto))}</span></button>`);
    const atrapa = ps.filter((p) => num(p.t_n) >= 3).sort((x, y) => num(y.t_seg) - num(x.t_seg))[0];
    if (atrapa && num(atrapa.t_seg) >= 20) out.push(`<button type="button" class="dest-card link foto" data-abrir-prod="${esc(atrapa.producto)}"><span class="dc-et">${ic("reloj")}Más tiempo</span>${prodImg(atrapa.producto, "dc-foto", true)}<span class="dc-v">${fmtSegCorto(atrapa.t_seg)}</span><span class="dc-l recorte">${esc(prodNombre(atrapa.producto))}</span></button>`);

    const horas = (r.horas || []).slice().sort((x, y) => num(y.sesiones) - num(x.sesiones));
    if (horas[0]) {
      const dh = (datos.detalle && datos.detalle.dia_hora) || [];
      const porDia = {}; dh.forEach((x) => { porDia[x.dow] = (porDia[x.dow] || 0) + num(x.sesiones); });
      const diaTop = Object.entries(porDia).sort((x, y) => y[1] - x[1])[0];
      out.push(`<button type="button" class="dest-card link" data-ir-tab="audiencia"><span class="dc-et">${ic("reloj")}Hora pico</span>${tiraHoras(r.horas)}<span class="dc-v">${num(horas[0].hora)}:00</span><span class="dc-l">${diaTop && estado.rango.dias >= 7 ? `mejor día: ${DIAS_LARGO[diaTop[0]]}` : "hora de Lima"}</span></button>`);
    }

    const disp = r.dispositivos || {};
    const dtot = Object.values(disp).reduce((a, b) => a + num(b), 0);
    if (dtot) out.push(`<button type="button" class="dest-card link" data-ir-tab="audiencia"><span class="dc-et">${ic("celular")}Celular</span><span class="dc-vis">${dona([{ v: disp.movil, color: "var(--dato)" }, { v: dtot - num(disp.movil), color: "var(--dato-suave)" }], `${decimal(pctN(disp.movil, dtot))}%`, "", { grosor: 20, aria: "Visitas desde celular" })}</span><span class="dc-l">entran desde el teléfono</span></button>`);

    const busq = (r.busquedas || [])[0];
    if (busq) out.push(`<button type="button" class="dest-card link" data-ir-tab="productos"><span class="dc-et">${ic("lupa")}Lo más buscado</span><span class="dc-busq">«${esc(busq.texto)}»</span><span class="dc-l">${plural(busq.veces, "vez", "veces")}</span></button>`);

    const rebotes = conVolumen.filter((f) => f.rebote != null && f.sesiones >= 20 && pctN(f.rebote, f.sesiones) >= 50)
      .sort((x, y) => pctN(y.rebote, y.sesiones) - pctN(x.rebote, x.sesiones));
    if (rebotes[0]) out.push(`<button type="button" class="dest-card link alerta" data-abrir-fam="${esc(rebotes[0].familia)}"><span class="dc-et">${ic("alerta")}Se van rápido</span><span class="dc-vis">${logo(rebotes[0].familia, 52)}</span><span class="dc-v">${cnt(pctN(rebotes[0].rebote, rebotes[0].sesiones), "pct")}</span><span class="dc-l">${esc(rebotes[0].nombre)} · menos de 10 s</span></button>`);
    return out;
  };

  const dibujarResumen = () => {
    const r = datos.resumen; const k = r.kpi || {}; const e = r.embudo || {}; const c = r.clases || {};
    const pr = datos.prev && datos.prev.resumen; const pk = (pr && pr.kpi) || {}; const pe = (pr && pr.embudo) || {}; const pc = (pr && pr.clases) || {};
    const P = (v) => (pr ? v : null);
    const tot = num(k.sesiones);
    const dias = r.dias || [];
    const serie = (key) => (dias.length > 1 ? dias.map((d) => num(d[key])) : null);
    let html = "";

    if (!tot) {
      return `<div class="card vacio-grande">${ic("calendario", "ic-xl")}<p>Todavía no hay visitas en este período.</p></div>`;
    }

    // Seis cifras grandes; las tres primeras cambian el gráfico.
    const tile = (key, icono, label, valor, cambio, sparkVals, ayuda, extraCls) => `
      <button type="button" class="tile${estado.metrica === key ? " on" : ""}${extraCls ? ` ${extraCls}` : ""}"${METRICAS[key] ? ` data-metrica="${key}"` : ` data-ir-tab="${key}"`} data-tip="${esc(ayuda)}">
        <span class="t-top"><span class="t-ic">${ic(icono)}</span><span class="t-l">${label}</span></span>
        <span class="t-v">${valor}</span>
        <span class="t-pie">${cambio || ""}</span>
        ${sparkVals ? spark(sparkVals) : ""}
      </button>`;
    html += `<div class="tiles">
      ${tile("sesiones", "personas", "Visitas", cnt(k.sesiones), chip(k.sesiones, P(pk.sesiones)), serie("sesiones"), `${fmt(k.visitantes)} personas distintas. Toca para verlo en el gráfico.`)}
      ${tile("interaccion", "mano", "Personas reales", cnt(pctN(k.con_interaccion, tot), "pct"), chip(k.con_interaccion, P(pk.con_interaccion)), serie("interaccion"), `${fmt(k.con_interaccion)} visitas tocaron, deslizaron o escribieron. Toca para verlo en el gráfico.`)}
      ${tile("intencion", "fuego", "Intención de compra", cnt(c.intencion), chip(c.intencion, P(pc.intencion)), serie("intencion"), "Agregaron al carrito, iniciaron compra o escribieron por un producto. Toca para verlo en el gráfico.", "rojo")}
      ${tile("comportamiento", "reloj", "Tiempo promedio", fmtSegCorto(k.seg_promedio), chip(k.seg_promedio, P(pk.seg_promedio)), null, `Mediana ${fmtSeg(k.seg_mediana)}. Solo tiempo activo de quienes interactuaron.`)}
      ${tile("productos", "ojo", "Vieron productos", cnt(e.vieron_producto), chip(e.vieron_producto, P(pe.vieron_producto)), null, `${fmtPct(e.vieron_producto, tot)} de las visitas abrió al menos un producto.`)}
      ${tile("recorridos", "chat", "Clics WhatsApp", cnt(e.wa_clic), chip(e.wa_clic, P(pe.wa_clic)), null, `${fmt(e.pedido)} pedidos enviados desde el carrito. El clic no confirma el pago.`)}
    </div>`;

    // Gráfico principal (cambia con las cifras de arriba)
    const m = METRICAS[estado.metrica] || METRICAS.sesiones;
    const porHora = estado.rango.dias <= 1;
    let items;
    if (porHora) {
      const hs = {}; (r.horas || []).forEach((x) => { hs[x.hora] = x; });
      items = Array.from({ length: 24 }, (_, h) => ({ x: String(h), titulo: `${h}:00 a ${h + 1}:00`, v: num(hs[h] && hs[h].sesiones), r: 0 }));
    } else {
      items = dias.map((d) => ({ x: fechaCorta(d.dia).replace(/\.$/, ""), titulo: fechaCorta(d.dia), v: num(d[m.serie]), r: estado.metrica === "sesiones" ? num(d.intencion) : 0 }));
    }
    html += `<div class="grid g-chart">
      <div class="card chart-card">
        <div class="chart-cab">${titulo(porHora ? "Visitas por hora" : `${m.t} por día`)}
          ${porHora ? "" : `<div class="seg mini" role="group" aria-label="Qué mostrar">${Object.entries(METRICAS).map(([key, x]) => `<button type="button" class="${estado.metrica === key ? "on" : ""}" data-metrica="${key}">${ic(x.ic)}${x.t}</button>`).join("")}</div>`}
        </div>
        ${columnas(items, { unidad: porHora ? "visitas" : m.t.toLowerCase(), marcarPico: true, aria: `${m.t} por ${porHora ? "hora" : "día"}` })}
        ${!porHora && estado.metrica === "sesiones" ? `<div class="leyenda"><span><i style="background:var(--dato)"></i>Visitas</span><span><i style="background:var(--accent)"></i>Con intención</span></div>` : ""}
      </div>
      <div class="card">${titulo("Canales", "En qué tipo de sitio estaban antes de entrar. Toca un color para ver esos orígenes.")}${donaCanales(true)}</div>
    </div>`;

    // Destacados visuales
    const dest = tarjetasDestacadas();
    html += `${titulo("Lo más destacado", "Toca cualquier tarjeta para ver el detalle.")}<div class="destacadas">${dest.join("")}</div>`;

    // Orígenes con logotipo y productos con foto
    const agr = familias();
    html += `<div class="grid g2">
      <div class="card">${titulo("De dónde vienen", "Toca un origen para ver su ficha.")}${barras(agr.familias.slice(0, 8).map((f) => ({
        pre: logo(f.familia, 26), lab: esc(f.nombre), n: f.sesiones, extra: fmtPct(f.sesiones, tot), color: colorCanal(f.canal),
        attr: ` data-abrir-fam="${esc(f.familia)}" role="button" tabindex="0"`,
      })))}<button type="button" class="mas" data-ir-tab="origen">Ver todos los orígenes →</button></div>
      <div class="card">${titulo("Productos estrella", "Toca un producto para ver su ficha.")}${mosaico(productos().filter((p) => num(p.vistas)).sort((a, b) => num(b.vistas) - num(a.vistas)).slice(0, 6), "mini")}<button type="button" class="mas" data-ir-tab="productos">Ver todos los productos →</button></div>
    </div>`;

    html += `${titulo("Camino a la compra", "Cuántas visitas llegan a cada paso. El último paso es el clic para enviar el pedido por WhatsApp; no confirma el pago.")}<div class="card">${embudo(e)}</div>`;
    return html;
  };

  const donaCanales = (compacta) => {
    const agr = familias(); const agrP = familiasPrev();
    const tot = agr.familias.reduce((s, f) => s + f.sesiones, 0);
    const prevCan = new Map(((agrP && agrP.canales) || []).map((c) => [c.k, c]));
    const canales = agr.canales.filter((c) => c.sesiones > 0);
    const segs = canales.map((c) => ({ v: c.sesiones, color: c.color, tip: `<strong>${esc(c.t)}</strong><br>${esc(fmt(c.sesiones))} visitas · ${fmtPct(c.sesiones, tot)}`, attr: ` data-canal-ir="${c.k}"` }));
    return `<div class="dona-wrap${compacta ? " compacta" : ""}">${dona(segs, fmt(tot), "visitas", { aria: "Visitas por canal" })}
      <ul class="dona-ley">${canales.map((c) => `<li class="link${estado.canal === c.k ? " on" : ""}" data-canal-ir="${c.k}" data-tip="${esc(c.familias.map((f) => (O.FAMILIAS[f] || {}).t || f).join(" · "))}"><i style="background:${c.color}"></i><span>${esc(CANAL_CORTO[c.k] || c.t)}</span><b>${fmtPct(c.sesiones, tot)}</b>${compacta ? "" : chip(c.sesiones, agrP ? (prevCan.get(c.k) || { sesiones: 0 }).sesiones : null)}</li>`).join("")}</ul></div>`;
  };

  const embudo = (e) => {
    const base = num(e.entraron);
    const pasos = [
      ["puerta", "Entraron", e.entraron], ["mano", "Interactuaron", e.interaccion], ["ojo", "Vieron un producto", e.vieron_producto],
      ["carrito", "Al carrito", e.agregaron], ["bolsa", "Iniciaron compra", e.iniciaron], ["chat", "Pedido a WhatsApp", e.pedido],
    ];
    return `<div class="embudo">${pasos.map(([icono, t, v], i) => {
      const w = base ? Math.max(6, (num(v) / base) * 100) : 6;
      const sig = pasos[i + 1];
      return `<div class="e-paso${i === pasos.length - 1 ? " final" : ""}" data-tip="${esc(t)}: ${esc(fmt(v))} (${fmtPct(v, base)} del total)">
        <span class="e-lab">${ic(icono)}${t}</span>
        <div class="e-pista"><div class="e-bar" style="width:${w}%"><b>${cnt(v)}</b></div></div>
        <span class="e-pct">${fmtPct(v, base)}</span>
      </div>${sig && num(v) ? `<div class="e-caida">${ic("baja")}${fmtPct(sig[2], v)}</div>` : ""}`;
    }).join("")}</div>`;
  };

  // Mosaico de productos con foto (tarjetas que abren la ficha).
  const mosaico = (lista, modo) => {
    if (!lista.length) return '<p class="vacio">Todavía nadie abrió un producto.</p>';
    const maxV = Math.max(1, ...lista.map((p) => num(p.vistas)));
    return `<div class="mosaico ${modo || ""}">${lista.map((p, i) => `
      <button type="button" class="prod-card" data-abrir-prod="${esc(p.producto)}">
        <span class="pc-rank">${i + 1}</span>
        ${prodImg(p.producto, "pc-foto", true)}
        <span class="pc-nom">${esc(prodNombre(p.producto))}</span>
        <span class="pc-barra"><i style="width:${(num(p.vistas) / maxV) * 100}%"></i></span>
        <span class="pc-stats">
          <span data-tip="Visitas que lo abrieron">${ic("ojo")}${fmt(p.vistas)}</span>
          ${modo === "mini" ? "" : `<span data-tip="Tiempo promedio mirándolo (ficha y página)">${ic("reloj")}${num(p.t_n) ? fmtSegCorto(p.t_seg) : "—"}</span>`}
          <span data-tip="Visitas que lo agregaron al carrito"${num(p.agregados) ? ' class="rojo"' : ""}>${ic("carrito")}${fmt(p.agregados)}</span>
          ${modo === "mini" ? "" : `<span data-tip="Clics a WhatsApp desde este producto">${ic("chat")}${fmt(p.wa)}</span>`}
        </span>
      </button>`).join("")}</div>`;
  };

  // ======================================================================
  // DE DÓNDE VIENEN
  // ======================================================================
  const dibujarOrigen = () => {
    const tot = num((datos.resumen.kpi || {}).sesiones);
    const agr = familias(); const agrP = familiasPrev();
    const prevFam = new Map(((agrP && agrP.familias) || []).map((f) => [f.familia, f]));
    let html = "";
    if (!datos.detalle) html += `<div class="aviso">${ic("alerta")} El detalle por sitio o app se activa con la función <strong>panel_detalle</strong>.</div>`;

    html += `<div class="grid g-origen">
      <div class="card">${titulo("Canales", "Toca un color o un canal para filtrar los orígenes de abajo.")}${donaCanales(false)}</div>
      <div class="card">${titulo("Ranking de orígenes", "Toca uno para abrir su ficha.")}${barras(agr.familias.slice(0, 10).map((f) => ({
        pre: logo(f.familia, 26), lab: esc(f.nombre), n: f.sesiones, extra: fmtPct(f.sesiones, tot), color: colorCanal(f.canal),
        attr: ` data-abrir-fam="${esc(f.familia)}" role="button" tabindex="0"`,
      })))}</div>
    </div>`;

    const canales = agr.canales.filter((c) => c.sesiones > 0);
    html += `${titulo("Cada origen", "Toca una tarjeta para ver cómo llegaron, desde qué app y a qué página.")}
      <div class="filtros" role="group" aria-label="Filtrar por canal">
        <button type="button" class="${estado.canal ? "" : "on"}" data-canal="">Todos <b>${fmt(tot)}</b></button>
        ${canales.map((c) => `<button type="button" class="${estado.canal === c.k ? "on" : ""}" data-canal="${c.k}"><i style="background:${c.color}"></i>${esc(CANAL_CORTO[c.k] || c.t)} <b>${fmt(c.sesiones)}</b></button>`).join("")}
      </div>
      <div class="fams">${agr.familias.filter((f) => !estado.canal || f.canal === estado.canal).map((f) => {
        const p = prevFam.get(f.familia);
        const segProm = f.interaccion ? f.seg_total / f.interaccion : 0;
        return `<button type="button" class="fam-card" data-abrir-fam="${esc(f.familia)}" style="--c:${colorCanal(f.canal)}">
          <span class="fc-cab">${logo(f.familia, 40)}<span class="fc-nom">${esc(f.nombre)}<small>${esc(CANAL_CORTO[f.canal] || "")}</small></span>${chip(f.sesiones, agrP ? (p ? p.sesiones : 0) : null)}</span>
          <span class="fc-v">${cnt(f.sesiones)}<small>${fmtPct(f.sesiones, tot)}</small></span>
          <span class="fc-barra"><i style="width:${Math.max(1, pctN(f.sesiones, tot))}%"></i></span>
          <span class="fc-stats">
            <span data-tip="Personas reales: interactuaron">${ic("mano")}${fmtPct(f.interaccion, f.sesiones)}</span>
            <span data-tip="Tiempo promedio">${ic("reloj")}${fmtSegCorto(segProm)}</span>
            <span data-tip="Con intención de compra"${f.intencion ? ' class="rojo"' : ""}>${ic("fuego")}${fmt(f.intencion)}</span>
          </span>
        </button>`;
      }).join("") || '<p class="vacio">Sin visitas todavía.</p>'}</div>`;

    html += `<details class="plegable" data-modulo="chatgpt"><summary>${logo("chatgpt", 22)} Entradas de ChatGPT una por una</summary><div class="in"><section id="visitasChatgpt"></section></div></details>`;
    const filas = filasOrigen(datos.detalle, datos.resumen).map((row) => ({ row, k: O.clasificar(row) }));
    html += `<details class="plegable"><summary>${ic("enlace")} Todos los enlaces y campañas (${fmt(filas.length)})</summary><div class="in">
      ${tabla(["Origen", "Visitas", "Reales", "Vieron", "Carrito", "WhatsApp", "Intención"], filas.map(({ row, k }) => `<tr>
        <td><span class="prod-cell">${logo(k.familia, 24)}<span><strong>${esc(k.nombre)}</strong><span class="sub">${esc(k.detalle)}</span><span class="cod">${esc(k.crudo)}</span></span></span></td>
        <td><strong>${fmt(row.sesiones)}</strong></td><td>${fmtPct(row.interaccion, row.sesiones)}</td><td>${fmt(row.vieron)}</td>
        <td>${fmt(row.agregaron)}</td><td>${fmt(row.wa)}</td><td>${fmt(row.intencion)}</td></tr>`))}
      <p class="note">Para medir un enlace nuevo agrégale <strong>?src=nombre</strong>. Si empieza con ig-, fb-, tt-, yt- o wa- se agrupa solo.</p>
    </div></details>`;
    html += `<details class="plegable"><summary>${ic("alerta")} ¿Por qué tantas visitas en «Directo»?</summary><div class="in ayuda"><ul>
      <li>Llegaron <strong>sin decir de dónde</strong>: escribieron la dirección, favoritos, o una app que no lo informa (WhatsApp, Instagram por dentro, <strong>Claude</strong>, algunas versiones de ChatGPT y Gemini).</li>
      <li>Marca tus enlaces con <strong>?src=</strong> para saberlo. ChatGPT ya marca los suyos.</li>
      <li>Los navegadores solo entregan el dominio de procedencia, nunca la dirección completa ni lo buscado en Google.</li>
    </ul></div></details>`;
    return html;
  };

  // ---------- Fichas (ventanas) ----------
  const modal = $("#modal");
  const abrirModal = (html) => {
    $("#modalIn").innerHTML = html;
    modal.hidden = false;
    document.body.classList.add("con-modal");
    animar($("#modalIn"));
    const cerrar = $("#modalIn [data-cerrar]");
    if (cerrar) cerrar.focus();
  };
  const cerrarModal = () => { modal.hidden = true; document.body.classList.remove("con-modal"); };
  modal.addEventListener("click", (ev) => { if (ev.target === modal || ev.target.closest("[data-cerrar]")) cerrarModal(); });
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && !modal.hidden) cerrarModal(); });

  const fichaOrigen = (fam) => {
    const agr = familias(); const agrP = familiasPrev();
    const f = agr.familias.find((x) => x.familia === fam);
    if (!f) return;
    const p = agrP && agrP.familias.find((x) => x.familia === fam);
    const tot = num((datos.resumen.kpi || {}).sesiones);
    const entradas = ((datos.detalle && datos.detalle.origen_entradas) || []).filter((r) => O.clasificar(r).familia === f.familia);
    const porPagina = new Map();
    entradas.forEach((r) => {
      const g = porPagina.get(r.landing) || { landing: r.landing, sesiones: 0, intencion: 0 };
      g.sesiones += num(r.sesiones); g.intencion += num(r.intencion); porPagina.set(r.landing, g);
    });
    const paginas = Array.from(porPagina.values()).sort((a, b) => b.sesiones - a.sesiones).slice(0, 8);
    const segProm = f.interaccion ? f.seg_total / f.interaccion : 0;
    const mini = (icono, v, l, cls) => `<div class="mini-tile${cls ? ` ${cls}` : ""}">${ic(icono)}<b>${v}</b><span>${l}</span></div>`;
    abrirModal(`
      <div class="m-cab" style="--c:${colorCanal(f.canal)}">${logo(f.familia, 56)}<div><h3>${esc(f.nombre)}</h3><span class="pill">${esc(nombreCanal(f.canal))}</span></div><button type="button" class="m-cerrar" data-cerrar aria-label="Cerrar">${ic("cerrar")}</button></div>
      <div class="m-hero"><span class="m-v">${cnt(f.sesiones)}</span><span class="m-l">visitas · ${fmtPct(f.sesiones, tot)} del total</span>${chip(f.sesiones, agrP ? (p ? p.sesiones : 0) : null)}</div>
      <div class="mini-tiles">
        ${mini("mano", fmtPct(f.interaccion, f.sesiones), "reales")}
        ${mini("reloj", fmtSegCorto(segProm), "tiempo")}
        ${mini("ojo", cnt(f.vieron), "vieron productos")}
        ${mini("carrito", cnt(f.agregaron), "al carrito")}
        ${mini("chat", cnt(f.wa), "WhatsApp")}
        ${mini("fuego", cnt(f.intencion), "intención", "rojo")}
      </div>
      <div class="m-embudo">${embudoMini([["Visitas", f.sesiones], ["Reales", f.interaccion], ["Vieron", f.vieron], ["Carrito", f.agregaron], ["Pedido", f.pedido]])}</div>
      <div class="grid g2 m-graf">
        <div><h4>${ic("enlace")} Cómo llegaron</h4>${barras(f.detalles.slice(0, 6).map((d) => ({ lab: esc(d.detalle), n: d.sesiones, extra: fmtPct(d.sesiones, f.sesiones), tip: `<strong>${esc(d.detalle)}</strong><br>${esc(d.crudos.join(" · "))}` })))}</div>
        <div><h4>${ic("celular")} Desde qué sitio o app</h4>${datos.detalle ? barras(f.refs.slice(0, 6).map(([lab, n]) => ({ lab: esc(lab), n, extra: fmtPct(n, f.sesiones), tip: `${esc(lab)}: ${esc(fmt(n))} visitas` }))) : '<p class="vacio">Se activa con panel_detalle.</p>'}</div>
      </div>
      <h4>${ic("puerta")} A qué página llegaron</h4>
      ${datos.detalle ? barras(paginas.map((pg) => { const L = paginaLabel(pg.landing); return { pre: L.prod ? prodImg(L.prod, "thumb-s") : "", lab: esc(L.t), tip: `${esc(L.t)}<br>${esc(L.s)}`, n: pg.sesiones, extra: pg.intencion ? `${ic("fuego")}${fmt(pg.intencion)}` : fmtPct(pg.sesiones, f.sesiones) }; })) : '<p class="vacio">Se activa con panel_detalle.</p>'}
    `);
  };

  const embudoMini = (pasos) => {
    const base = Math.max(1, num(pasos[0][1]));
    return `<div class="emb-mini">${pasos.map(([l, v], i) => `<div class="em-paso" data-tip="${esc(l)}: ${esc(fmt(v))} (${fmtPct(v, base)})"><div class="em-bar${i === pasos.length - 1 ? " final" : ""}" style="height:${Math.max(4, (num(v) / base) * 100)}%"></div><b>${fmt(v)}</b><span>${l}</span></div>`).join("")}</div>`;
  };

  const fichaProducto = (id) => {
    const p = productos().find((x) => x.producto === id);
    if (!p) return;
    const c = catalogo[id] || {};
    const pos = productos().slice().sort((a, b) => num(b.vistas) - num(a.vistas)).findIndex((x) => x.producto === id) + 1;
    abrirModal(`
      <div class="m-cab">${prodImg(id, "m-foto")}<div><h3>${esc(prodNombre(id))}</h3>${c.cat ? `<span class="pill">${esc(c.cat)}</span>` : ""} ${pos ? `<span class="pill rojo">n.º ${pos} en vistas</span>` : ""}${c.precio ? ` <span class="pill">S/ ${esc(c.precio)}</span>` : ""}</div><button type="button" class="m-cerrar" data-cerrar aria-label="Cerrar">${ic("cerrar")}</button></div>
      <div class="mini-tiles">
        <div class="mini-tile">${ic("ojo")}<b>${cnt(p.vistas)}</b><span>visitas</span></div>
        <div class="mini-tile" data-tip="Tiempo promedio con la ficha abierta dentro de la tienda (${esc(fmt(p.fichas_medidas))} mediciones)">${ic("reloj")}<b>${num(p.fichas_medidas) ? fmtSegCorto(p.seg_ficha) : "—"}</b><span>en la ficha</span></div>
        <div class="mini-tile" data-tip="Tiempo promedio en su página propia (${esc(fmt(p.vistas_medidas))} mediciones)">${ic("reloj")}<b>${num(p.vistas_medidas) ? fmtSegCorto(p.seg_promedio) : "—"}</b><span>en su página</span></div>
        <div class="mini-tile">${ic("carrito")}<b>${cnt(p.agregados)}</b><span>al carrito</span></div>
        <div class="mini-tile">${ic("chat")}<b>${cnt(p.wa)}</b><span>WhatsApp</span></div>
        <div class="mini-tile">${ic("compartir")}<b>${cnt(p.compartidos)}</b><span>compartido</span></div>
        <div class="mini-tile rojo">${ic("bolsa")}<b>${cnt(p.en_pedido)}</b><span>en pedidos</span></div>
      </div>
      <div class="m-embudo">${embudoMini([["Vieron", p.vistas], ["Carrito", p.agregados], ["WhatsApp", p.wa], ["Pedido", p.en_pedido]])}</div>
      <div class="grid g2 m-graf">
        <div><h4>${ic("ojo")} Dónde lo abrieron</h4>${dona([{ v: p.vistas_tienda, color: "var(--dato)", tip: `En la tienda: ${fmt(p.vistas_tienda)}` }, { v: p.vistas_pagina, color: "var(--c-ia)", tip: `En su página: ${fmt(p.vistas_pagina)}` }], fmt(p.vistas), "vistas", { grosor: 20 })}
          <div class="leyenda"><span><i style="background:var(--dato)"></i>Tienda ${fmt(p.vistas_tienda)}</span><span><i style="background:var(--c-ia)"></i>Su página ${fmt(p.vistas_pagina)}</span></div></div>
        <div><h4>${ic("baja")} Hasta dónde bajan</h4>${p.scroll_promedio != null ? `<div class="medidor"><div class="med-pista"><i style="height:${num(p.scroll_promedio)}%"></i></div><b>${fmt(p.scroll_promedio)}%</b><span>de su página, en promedio</span></div>` : '<p class="vacio">Sin medición todavía.</p>'}</div>
      </div>
      <p class="m-pie"><a class="btn small" href="../producto/${encodeURIComponent(id)}/" target="_blank" rel="noopener">${ic("externo")} Ver en la web</a></p>
    `);
  };

  // ======================================================================
  // PRODUCTOS
  // ======================================================================
  const ORDENES = {
    vistas: ["ojo", "Más vistos", (p) => num(p.vistas)],
    seg_promedio: ["reloj", "Más tiempo", (p) => (num(p.t_n) >= 2 ? num(p.t_seg) : -1)],
    agregados: ["carrito", "Más al carrito", (p) => num(p.agregados)],
    conv: ["fuego", "Mejor conversión", (p) => (num(p.vistas) >= 3 ? pctN(p.agregados, p.vistas) : -1)],
    wa: ["chat", "Más WhatsApp", (p) => num(p.wa)],
    compartidos: ["compartir", "Más compartidos", (p) => num(p.compartidos)],
  };
  const listaProductos = () => {
    const f = (ORDENES[estado.ordenProd] || ORDENES.vistas)[2];
    return productos().filter((p) => p.producto && (num(p.vistas) || num(p.agregados) || num(p.t_n)))
      .slice().sort((a, b) => f(b) - f(a) || num(b.vistas) - num(a.vistas));
  };

  const dibujarProductos = () => {
    const r = datos.resumen;
    const lista = listaProductos();
    let html = `${titulo("Productos", "Ordénalos con los botones. Toca un producto para ver su ficha.")}
      <div class="filtros" role="group" aria-label="Ordenar productos">${Object.entries(ORDENES).map(([k, [icono, t]]) => `<button type="button" class="${estado.ordenProd === k ? "on" : ""}" data-orden="${k}">${ic(icono)}${t}</button>`).join("")}</div>
      <div id="mosaicoProductos">${mosaico(lista.slice(0, 12))}</div>`;

    const busq = r.busquedas || [];
    const maxB = Math.max(1, ...busq.map((b) => num(b.veces)));
    html += `<div class="grid g2">
      <div class="card">${titulo("Qué buscan", "Palabras escritas en el buscador de la tienda. Más grande = más veces.")}${busq.length ? `<div class="nube">${busq.map((b) => `<span style="font-size:${(0.9 + (num(b.veces) / maxB) * 1.5).toFixed(2)}rem" data-tip="${esc(fmt(b.veces))} veces">${esc(b.texto)}</span>`).join("")}</div>` : '<p class="vacio">Nadie usó el buscador todavía.</p>'}</div>
      <div class="card">${titulo("Categorías que abren")}${barras((r.categorias || []).map((b) => ({ lab: esc(catNombre(b.categoria)), n: b.veces })), { vacio: "Sin filtros usados todavía." })}</div>
    </div>`;

    html += `<details class="plegable"><summary>${ic("filtro")} Tabla completa de productos (${fmt(lista.length)})</summary><div class="in">
      ${tabla(["Producto", "Vistas", "Tiempo", "Carrito", "Vista → carrito", "WhatsApp", "Compartido", "En pedido"], lista.slice(0, 120).map((p) => `<tr class="link" data-abrir-prod="${esc(p.producto)}">
        <td><span class="prod-cell">${prodImg(p.producto)}<span><strong>${esc(prodNombre(p.producto))}</strong><span class="sub">${esc((catalogo[p.producto] || {}).cat || "")}</span></span></span></td>
        <td><strong>${fmt(p.vistas)}</strong></td><td>${num(p.t_n) ? fmtSeg(p.t_seg) : "—"}</td><td>${fmt(p.agregados)}</td>
        <td>${num(p.vistas) ? fmtPct(p.agregados, p.vistas) : "—"}</td><td>${fmt(p.wa)}</td><td>${fmt(p.compartidos)}</td><td>${fmt(p.en_pedido)}</td></tr>`))}
      <p class="note">Tiempo = promedio mirándolo: suma la ficha abierta dentro de la tienda (se mide desde el 3 de diciembre de 2026) y su página propia.</p>
    </div></details>
    <details class="plegable" data-modulo="polos"><summary>${ic("corazon")} Polos que más gustan</summary><div class="in"><section id="polosGustan"></section></div></details>`;
    return html;
  };

  // ======================================================================
  // QUÉ HACEN
  // ======================================================================
  const CLASES = [
    ["rebote", "puerta", "Se fueron", "#D9CDB8", "Menos de 10 s y sin abrir ningún producto."],
    ["curioso", "ojo", "Curiosos", "#A8957A", "Miraron algo, pero no agregaron ni escribieron."],
    ["interesado", "mano", "Interesados", "#5E4C38", "Abrieron 2 o más productos, compartieron o tocaron WhatsApp."],
    ["intencion", "fuego", "Quieren comprar", "var(--accent)", "Agregaron al carrito, iniciaron compra o escribieron por un producto."],
  ];
  const dibujarComportamiento = () => {
    const r = datos.resumen; const k = r.kpi || {}; const c = r.clases || {}; const t = r.tiempo || {};
    const tot = num(k.sesiones);
    let html = `${titulo("Camino a la compra", "Cuántas visitas llegan a cada paso.")}<div class="card">${embudo(r.embudo || {})}</div>`;

    html += `${titulo("¿Curiosos o compradores?", "Cada visita cae en una sola categoría. Pasa el cursor para ver qué significa.")}<div class="card">
      <div class="stack grande" role="img" aria-label="Tipo de visita">${CLASES.map(([key, , label, color, d]) => `<span style="width:${pctN(c[key], tot)}%;background:${color}" data-tip="<strong>${esc(label)}</strong>: ${esc(fmt(c[key]))} (${fmtPct(c[key], tot)})<br>${esc(d)}"></span>`).join("")}</div>
      <div class="clases">${CLASES.map(([key, icono, label, color, d]) => `<div class="clase" data-tip="${esc(d)}"><span class="cl-ic" style="--cc:${color}">${ic(icono)}</span><b>${cnt(c[key])}</b><span>${label}</span><small>${fmtPct(c[key], tot)}</small></div>`).join("")}</div>
    </div>`;

    const tiempos = [["< 10 s", t.menos10], ["10–30 s", t.de10a30], ["30–60 s", t.de30a60], ["1–3 min", t.de1a3], ["> 3 min", t.mas3]];
    const acc = ((datos.detalle && datos.detalle.acciones) || []).filter((a) => ACCIONES[a.tipo]);
    html += `<div class="grid g2">
      <div class="card">${titulo("Cuánto se quedan", "Tiempo activo: no cuenta pestañas abiertas sin usar.")}${columnas(tiempos.map(([l, v]) => ({ x: l, titulo: l, v: num(v) })), { etiquetas: 5, bajo: true, aria: "Visitas por tiempo de permanencia" })}</div>
      <div class="card">${titulo("Qué tocan", "Veces que pasó cada acción en el período.")}${datos.detalle
        ? `<div class="acciones">${acc.map((a) => `<div class="accion" data-tip="${esc(ACCIONES[a.tipo][1])}: ${esc(fmt(a.veces))} veces en ${esc(fmt(a.sesiones))} visitas">${ic(ACCIONES[a.tipo][0])}<b>${cnt(a.veces)}</b><span>${esc(ACCIONES[a.tipo][1])}</span></div>`).join("") || '<p class="vacio">Sin acciones todavía.</p>'}</div>`
        : '<p class="vacio">Se activa con panel_detalle.</p>'}</div>
    </div>`;

    const wb = (datos.detalle && datos.detalle.whatsapp) || r.whatsapp_botones || [];
    html += `${titulo("Botones de WhatsApp", "Dónde estaba el botón que tocaron.")}<div class="card">${barras(wb.map((b) => ({ pre: `<span class="wa-ic">${ic("chat")}</span>`, lab: esc(BOTONES[b.boton] || b.boton), n: b.clics, extra: `${fmt(b.sesiones)} visitas`, tip: b.boton === "otro" ? "Enlaces de WhatsApp sin ubicación reconocida." : "" })), { vacio: "Sin clics a WhatsApp todavía." })}</div>`;

    const pg = (datos.detalle && datos.detalle.paginas) || [];
    html += `<div class="grid g2">
      <div class="card">${titulo("Páginas más vistas", "Barra = vistas. Debajo: tiempo promedio y hasta dónde bajaron.")}${datos.detalle ? barras(pg.slice(0, 8).map((p) => { const L = paginaLabel(p.pagina); return { pre: L.prod ? prodImg(L.prod, "thumb-s") : "", lab: esc(L.t), sub: `${fmtSeg(p.seg_promedio)}${p.scroll_promedio != null ? ` · bajan ${fmt(p.scroll_promedio)}%` : ""}`, n: p.vistas }; })) : '<p class="vacio">Se activa con panel_detalle.</p>'}</div>
      <div class="card">${titulo("Por dónde entran", "La primera página de cada visita.")}${barras((datos.entradas || []).slice(0, 8).map((x) => { const L = paginaLabel(x.landing); return { pre: L.prod ? prodImg(L.prod, "thumb-s") : "", lab: esc(L.t), n: x.sesiones, extra: x.intencion ? `${ic("fuego")}${fmt(x.intencion)}` : "" }; }))}</div>
    </div>`;
    return html;
  };

  // ======================================================================
  // QUIÉNES Y CUÁNDO
  // ======================================================================
  const nombresPais = (() => { try { return new Intl.DisplayNames(["es"], { type: "region" }); } catch (e) { return null; } })();
  const paisNombre = (c) => { if (!c) return "Sin dato"; try { return (nombresPais && nombresPais.of(c)) || c; } catch (e) { return c; } };
  const REGION_ES = { "Lima Province": "Lima", Lima: "Lima", Junin: "Junín", Cuzco: "Cusco" };
  const regionLabel = (r) => { if (!r) return "(sin región)"; const b = String(r).replace(/ (Department|Region)$/i, "").trim(); return REGION_ES[b] || b; };
  const RAMPA = ["#E9DFCC", "#D7C6A8", "#BFA67C", "#9A7E55", "#6E5839", "#3F3222"];

  const dibujarAudiencia = () => {
    const r = datos.resumen; const k = r.kpi || {};
    const disp = r.dispositivos || {};
    const dtot = Object.values(disp).reduce((a, b) => a + num(b), 0);
    const recurrentes = Math.max(0, num(k.visitantes) - num(k.nuevos));
    const pa = r.paises || [];
    const ptot = pa.reduce((a, x) => a + num(x.sesiones), 0);

    let html = `<div class="grid g3">
      <div class="card centro">${titulo("Nuevos y repetidores")}${dona([{ v: k.nuevos, color: "var(--dato)", tip: `Nuevos: ${fmt(k.nuevos)}` }, { v: recurrentes, color: "var(--accent)", tip: `Ya habían venido: ${fmt(recurrentes)}` }], fmt(k.visitantes), "personas", { aria: "Visitantes nuevos y repetidores" })}
        <div class="leyenda"><span>${ic("nuevo")}<i style="background:var(--dato)"></i>Nuevos ${fmt(k.nuevos)}</span><span>${ic("repite")}<i style="background:var(--accent)"></i>Vuelven ${fmt(recurrentes)}</span></div></div>
      <div class="card centro">${titulo("Equipo")}${dona([{ v: disp.movil, color: "var(--dato)", tip: `Celular: ${fmt(disp.movil)}` }, { v: disp.pc, color: "var(--c-ia)", tip: `Computadora: ${fmt(disp.pc)}` }, { v: disp.tablet, color: "var(--c-anuncios)", tip: `Tablet: ${fmt(disp.tablet)}` }], `${decimal(pctN(disp.movil, dtot))}%`, "celular", { aria: "Visitas por equipo" })}
        <div class="leyenda"><span>${ic("celular")}<i style="background:var(--dato)"></i>${fmtPct(disp.movil, dtot)}</span><span>${ic("pantalla")}<i style="background:var(--c-ia)"></i>${fmtPct(disp.pc, dtot)}</span><span><i style="background:var(--c-anuncios)"></i>Tablet ${fmtPct(disp.tablet, dtot)}</span></div></div>
      <div class="card centro">${titulo("País principal")}${pa[0] ? `<div class="pais-grande"><img src="https://flagcdn.com/w160/${esc(String(pa[0].pais || "").toLowerCase())}.png" alt="" width="120" height="80" referrerpolicy="no-referrer" onerror="this.remove()"><b>${cnt(pctN(pa[0].sesiones, ptot), "pct")}</b><span>${esc(paisNombre(pa[0].pais))}</span></div>` : '<p class="vacio">Sin datos.</p>'}</div>
    </div>`;

    const dh = (datos.detalle && datos.detalle.dia_hora) || [];
    html += `${titulo("Cuándo entran", "Día de la semana y hora de Lima. Más oscuro = más visitas. Pasa el cursor por un cuadro.")}<div class="card">`;
    if (datos.detalle && dh.length) {
      const m = {}; dh.forEach((x) => { m[`${x.dow}-${x.hora}`] = x; });
      const max = Math.max(1, ...dh.map((x) => num(x.sesiones)));
      let g = `<div class="heat" role="img" aria-label="Visitas por día y hora"><span></span>${Array.from({ length: 24 }, (_, h) => `<span class="h">${h % 3 === 0 ? h : ""}</span>`).join("")}`;
      for (let d = 1; d <= 7; d += 1) {
        g += `<span class="d">${DIAS[d]}</span>`;
        for (let h = 0; h < 24; h += 1) {
          const x = m[`${d}-${h}`]; const v = x ? num(x.sesiones) : 0;
          const color = v ? RAMPA[Math.min(RAMPA.length - 1, Math.floor((v / max) * RAMPA.length - 0.0001))] : "";
          g += `<span class="c"${color ? ` style="background:${color}"` : ""} data-tip="<strong>${DIAS_LARGO[d]} ${h}:00</strong><br>${esc(fmt(v))} visitas${x && x.intencion ? `<br>${esc(fmt(x.intencion))} con intención` : ""}"></span>`;
        }
      }
      g += `</div><div class="escala">Menos ${RAMPA.map((c) => `<i style="background:${c}"></i>`).join("")} Más</div>`;
      html += g;
    } else {
      const horas = {}; (r.horas || []).forEach((x) => { horas[x.hora] = num(x.sesiones); });
      html += columnas(Array.from({ length: 24 }, (_, h) => ({ x: String(h), titulo: `${h}:00`, v: horas[h] || 0 })), { marcarPico: true });
    }
    html += `</div>`;

    const lug = (r.lugares || []).filter((l) => l.pais === "PE");
    const reg = new Map();
    lug.forEach((l) => {
      const key = regionLabel(l.region);
      const g = reg.get(key) || { region: key, sesiones: 0, intencion: 0, ciudades: new Map() };
      g.sesiones += num(l.sesiones); g.intencion += num(l.intencion);
      if (l.ciudad) g.ciudades.set(l.ciudad, (g.ciudades.get(l.ciudad) || 0) + num(l.sesiones));
      reg.set(key, g);
    });
    const regiones = Array.from(reg.values()).sort((a, b) => b.sesiones - a.sesiones);
    html += `<div class="grid g2">
      <div class="card">${titulo("Países", "Todos los países, aunque «Solo Perú» esté marcado. Muchas visitas sin interacción suelen ser robots.")}${barras(pa.slice(0, 10).map((x) => ({
        pre: bandera(x.pais), lab: esc(paisNombre(x.pais)), n: x.sesiones, extra: fmtPct(x.sesiones, ptot),
        tip: `${esc(paisNombre(x.pais))}: ${fmtPct(x.interaccion, x.sesiones)} reales · ${esc(fmt(x.intencion))} con intención${num(x.exactas) < num(x.sesiones) ? " · parte estimada por zona horaria" : ""}`,
      })))}</div>
      <div class="card">${titulo("Perú por región", "Según la IP. En celulares suele salir Lima aunque estén en provincia.")}${barras(regiones.slice(0, 10).map((g) => ({
        pre: `<span class="pin">${ic("pin")}</span>`, lab: esc(g.region), n: g.sesiones, extra: g.intencion ? `${ic("fuego")}${fmt(g.intencion)}` : "",
        tip: esc(Array.from(g.ciudades.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([c, n]) => `${c} ${n}`).join(" · ")),
      })), { vacio: "Todavía sin visitas de Perú con región." })}</div>
    </div>`;
    return html;
  };

  // ======================================================================
  // JUEGOS
  // ======================================================================
  const JUEGOS = [
    ["adivina", "Dumbledore adivina"], ["sombrero", "Sombrero Seleccionador"], ["timo", "Examen TIMO"],
    ["ajedrez", "Ajedrez de las casas"], ["sala", "Sala de juegos"], ["album", "Álbum de cromos"],
  ];
  const SIN_PARTIDAS = new Set(["sala", "album"]); // no se juega una partida: solo se visitan

  // De dónde llegaron las visitas que pasaron por un juego, agrupadas como en «Orígenes».
  const origenesJuegos = (j) => {
    const porFam = new Map();
    ((j && j.fuentes) || []).forEach((r) => {
      const fam = O.clasificar({ fuente: r.fuente, medio: r.medio }).familia;
      const f = porFam.get(fam) || { familia: fam, sesiones: 0, entraron: 0 };
      f.sesiones += num(r.sesiones); f.entraron += num(r.entraron); porFam.set(fam, f);
    });
    return [...porFam.values()].sort((a, b) => b.sesiones - a.sesiones);
  };

  const dibujarJuegos = () => {
    const j = datos.juegos;
    if (!j) return `<div class="card vacio-grande">${ic("juego", "ic-xl")}<p>No se pudo cargar la información de los juegos. Toca «Actualizar» para intentarlo otra vez.</p></div>`;
    const t = j.total || {};
    if (!num(t.sesiones)) return `<div class="card vacio-grande">${ic("juego", "ic-xl")}<p>Todavía no hay visitas a los juegos en este período.</p></div>`;
    const pt = datos.prev && datos.prev.juegos && datos.prev.juegos.total;
    const cambio = (k) => chip(t[k], pt ? num(pt[k]) : null);
    const tile = (icono, label, k, pie, ayuda, extraCls) => `
      <div class="tile fija${extraCls ? ` ${extraCls}` : ""}" data-tip="${esc(ayuda)}" tabindex="0">
        <span class="t-top"><span class="t-ic">${ic(icono)}</span><span class="t-l">${label}</span></span>
        <span class="t-v">${cnt(t[k])}</span>
        <span class="t-pie">${cambio(k)}</span>
        ${pie ? `<small class="t-nota">${pie}</small>` : ""}
      </div>`;

    let html = `<div class="tiles">
      ${tile("puerta", "Entraron por un juego", "entraron", `${fmtPct(t.entraron, t.visitas_web)} de las ${fmt(t.visitas_web)} visitas a la web`, "Visitas cuya primera página fue un juego: llegaron a la web gracias a él.", "rojo")}
      ${tile("personas", "Pasaron por los juegos", "sesiones", plural(t.personas, "persona distinta", "personas distintas"), "Visitas que abrieron algún juego, hayan entrado por él o desde la tienda.")}
      ${tile("juego", "Partidas empezadas", "partidas", "", "Cada vez que alguien empieza o repite una partida.")}
      ${tile("trofeo", "Partidas terminadas", "terminadas", num(t.partidas) ? `${fmtPct(t.terminadas, t.partidas)} de las empezadas` : "", "Llegaron hasta el resultado final.")}
      ${tile("compartir", "Compartidas", "compartidas", "", "Veces que tocaron el botón de compartir o retar a un amigo.")}
      ${tile("bolsa", "Pasaron a la tienda", "tienda", `${fmt(t.agregaron)} al carrito · ${fmt(t.wa)} a WhatsApp · ${plural(t.pedido, "pedido", "pedidos")}`, "Después de jugar abrieron otra página de la web o un producto.")}
    </div>`;

    const porId = new Map((j.juegos || []).map((g) => [g.juego, g]));
    const fichas = JUEGOS.map(([id, nombre]) => ({ ...(porId.get(id) || {}), id, nombre })).sort((a, b) => num(b.sesiones) - num(a.sesiones));
    const fila = (etiqueta, valor) => `<div><dt>${etiqueta}</dt><dd>${fmt(valor)}</dd></div>`;
    html += `${titulo("Juego por juego", "Una visita puede pasar por varios juegos, por eso la suma puede ser mayor que el total de arriba.")}<div class="juegos">${fichas.map((g) => `
      <article class="card juego">
        <h3>${esc(g.nombre)}</h3>
        <p class="j-num">${cnt(g.sesiones)} <span>${num(g.sesiones) === 1 ? "visita" : "visitas"}</span></p>
        <dl>
          ${fila("Entraron por aquí", g.entraron)}
          ${SIN_PARTIDAS.has(g.id) ? "" : fila("Partidas empezadas", g.partidas) + fila("Partidas terminadas", g.terminadas)}
          ${fila("Compartidas", g.compartidas)}
          ${fila("Pasaron a la tienda", g.tienda)}
          ${fila("Agregaron al carrito", g.agregaron)}
          ${fila("Clic a WhatsApp", g.wa)}
          ${fila("Pedido enviado", g.pedido)}
        </dl>
      </article>`).join("")}</div>`;

    const fams = origenesJuegos(j);
    html += `${titulo("De dónde vienen los que juegan", "El origen con el que empezó la visita.")}<div class="card">${barras(fams.slice(0, 10).map((f) => {
      const info = O.FAMILIAS[f.familia] || O.FAMILIAS.otros;
      return { pre: logo(f.familia, 26), lab: esc(info.t), sub: `${plural(f.entraron, "entró", "entraron")} por un juego`, n: f.sesiones, extra: fmtPct(f.sesiones, t.sesiones), color: colorCanal(info.canal) };
    }))}</div>
    <p class="note">Las partidas se cuentan desde el 29 de diciembre de 2026; las visitas a los juegos, desde antes. Tus visitas no suman en los dispositivos donde abriste este panel.</p>`;
    return html;
  };

  // ======================================================================
  // CÓMO SE MIDE
  // ======================================================================
  const dibujarAyuda = () => {
    const r = datos.resumen;
    return `${titulo("Cómo se calcula cada número")}<div class="card ayuda"><ul>
      <li><strong>Visita</strong>: cada sesión; termina tras 30 minutos sin actividad. <strong>Persona</strong>: código anónimo del navegador.</li>
      <li><strong>Personas reales</strong>: tocaron, deslizaron o escribieron. Los robots casi nunca lo hacen.</li>
      <li><strong>Tiempo</strong>: solo mientras la pestaña está visible y la usan; se detiene tras 30 s sin tocar nada.</li>
      <li><strong>Tiempo por producto</strong>: suma la ficha abierta dentro de la tienda (desde el 3 de diciembre de 2026) y la página propia del producto.</li>
      <li><strong>Clics a WhatsApp</strong>: solo cuentan los enlaces que escriben a BoomArt. Las invitaciones del Amigo secreto que la gente envía a sus amigos no cuentan (tampoco las anteriores).</li>
      <li><strong>Intención de compra</strong>: agregó al carrito, inició la compra, envió el pedido o escribió por WhatsApp desde un producto.</li>
      <li><strong>Origen</strong>: primero la marca del enlace (?src= o utm_source); si no hay, el sitio de procedencia; si tampoco, «Directo».</li>
      <li><strong>Flechas ▲▼</strong>: comparación con el período anterior de igual duración (si incluye hoy, hasta la misma hora).</li>
      <li><strong>Juegos</strong>: «entraron por un juego» cuenta las visitas cuya primera página fue un juego. «Pasaron a la tienda» es abrir, después de jugar, otra página o un producto.</li>
      <li><strong>Solo Perú</strong>: por el país de la IP; si no existe, por la zona horaria del equipo.</li>
      <li>No coincide exactamente con Google Analytics: cada sistema filtra robots a su manera. No se guardan nombres, correos, teléfonos ni IP.</li>
    </ul></div>
    ${titulo("Desde cuándo hay datos")}<div class="card"><p style="margin:0">${r.desde_datos ? `Medición propia desde <strong>${esc(fechaHora(r.desde_datos))}</strong> (hora de Lima).` : "Todavía no hay visitas guardadas."} ${r.geo_desde ? `País exacto por IP desde ${esc(fechaHora(r.geo_desde))}.` : ""}</p></div>
    ${titulo("Tus propias visitas")}<div class="card">
      <label class="switch" style="color:var(--text)"><input type="checkbox" id="chkExcluir"> No contar mis visitas desde este dispositivo</label>
      <p class="note">En otro equipo, abre una vez <strong>boomart.pe/?excluir=1</strong> (y <strong>?excluir=0</strong> para volver a contar).</p>
      <p class="note">Ubicación por IP: <a href="https://db-ip.com" target="_blank" rel="noopener">IP Geolocation by DB-IP</a> (CC BY 4.0). Logotipos de origen por el servicio público de íconos de Google; banderas de flagcdn.com.</p>
    </div>`;
  };

  // ======================================================================
  // Orquestación
  // ======================================================================
  const DIBUJOS = { resumen: dibujarResumen, juegos: dibujarJuegos, origen: dibujarOrigen, productos: dibujarProductos, comportamiento: dibujarComportamiento, audiencia: dibujarAudiencia, ayuda: dibujarAyuda };
  const sucio = new Set();
  const argsActuales = () => ({ p_desde: estado.rango.desde, p_hasta: estado.rango.hasta, p_solo_peru: $("#chkPeru").checked });

  const cargarModulo = (cual) => {
    if (estado.modulos.has(cual)) return;
    const args = argsActuales();
    if (cual === "chatgpt" && $("#visitasChatgpt") && window.BoomartVisitasChatgpt) { estado.modulos.add(cual); window.BoomartVisitasChatgpt(sb, args, $("#visitasChatgpt"), paginaLabel); }
    if (cual === "polos" && $("#polosGustan") && window.BoomartPolosGustan) { estado.modulos.add(cual); window.BoomartPolosGustan(sb, args, $("#polosGustan")); }
    if (cual === "recorridos" && window.BoomartRecorridos) { estado.modulos.add(cual); window.BoomartRecorridos(sb, args, $("#recorridos"), prodNombre); }
  };

  const dibujarTab = (tab, forzar) => {
    const sec = $(`[data-vista="${tab}"]`);
    if (!sec || !datos) return;
    if (DIBUJOS[tab] && (sucio.has(tab) || forzar)) {
      sec.innerHTML = DIBUJOS[tab]();
      sucio.delete(tab);
      if (tab === "origen") estado.modulos.delete("chatgpt");
      if (tab === "productos") estado.modulos.delete("polos");
      if (tab === "ayuda") {
        const chk = $("#chkExcluir");
        chk.checked = (() => { try { return localStorage.getItem(K_EXC) === "1"; } catch (e) { return false; } })();
        chk.addEventListener("change", (ev) => exclSet(ev.target.checked));
      }
      $$("details[data-modulo]", sec).forEach((d) => d.addEventListener("toggle", () => { if (d.open) cargarModulo(d.dataset.modulo); }));
      animar(sec);
    }
    if (tab === "recorridos") cargarModulo("recorridos");
  };
  const dibujarTodo = () => { Object.keys(DIBUJOS).forEach((t) => sucio.add(t)); dibujarTab(estado.tab); };

  const irTab = (tab, sinHash) => {
    if (!$(`[data-vista="${tab}"]`)) tab = "resumen";
    estado.tab = tab;
    $$(".tab").forEach((b) => { const on = b.dataset.tab === tab; b.classList.toggle("on", on); b.setAttribute("aria-selected", on ? "true" : "false"); });
    $$("[data-vista]").forEach((s) => { s.hidden = s.dataset.vista !== tab; });
    if (!sinHash) history.replaceState(null, "", `#${tab}`);
    dibujarTab(tab);
  };
  $$(".tab").forEach((b) => b.addEventListener("click", () => { irTab(b.dataset.tab); window.scrollTo({ top: 0 }); }));
  window.addEventListener("hashchange", () => { if (dentro) irTab((location.hash || "#resumen").slice(1), true); });

  // Interacción (delegada): abrir fichas, filtrar, cambiar gráfico, ordenar.
  document.addEventListener("click", (ev) => {
    const el = (s) => ev.target.closest && ev.target.closest(s);
    let x;
    if ((x = el("[data-abrir-fam]"))) { fichaOrigen(x.getAttribute("data-abrir-fam")); return; }
    if ((x = el("[data-abrir-prod]"))) { fichaProducto(x.getAttribute("data-abrir-prod")); return; }
    if ((x = el("[data-metrica]"))) {
      estado.metrica = x.getAttribute("data-metrica");
      const y = window.scrollY; dibujarTab("resumen", true); window.scrollTo({ top: y });
      return;
    }
    if ((x = el("[data-canal-ir]"))) {
      const k = x.getAttribute("data-canal-ir");
      estado.canal = estado.tab === "origen" && estado.canal === k ? null : k;
      sucio.add("origen");
      if (estado.tab !== "origen") { irTab("origen"); window.scrollTo({ top: 0 }); } else { const y = window.scrollY; dibujarTab("origen", true); window.scrollTo({ top: y }); }
      return;
    }
    if ((x = el("[data-canal]"))) {
      estado.canal = x.getAttribute("data-canal") || null;
      const y = window.scrollY; dibujarTab("origen", true); window.scrollTo({ top: y });
      return;
    }
    if ((x = el("[data-orden]"))) {
      estado.ordenProd = x.getAttribute("data-orden");
      $$("[data-orden]").forEach((b) => b.classList.toggle("on", b === x));
      const box = $("#mosaicoProductos");
      box.innerHTML = mosaico(listaProductos().slice(0, 12));
      animar(box);
      return;
    }
    if ((x = el("[data-ir-tab]"))) { irTab(x.getAttribute("data-ir-tab")); window.scrollTo({ top: 0 }); }
  });
  document.addEventListener("keydown", (ev) => {
    if ((ev.key === "Enter" || ev.key === " ") && ev.target.matches && ev.target.matches('[role="button"]')) { ev.preventDefault(); ev.target.click(); }
  });

  // ---------- Carga de datos ----------
  let cargando = false;
  const rpc = async (nombre, args) => { try { return await sb.rpc(nombre, args); } catch (error) { return { error }; } };
  const cargar = async () => {
    if (cargando) return;
    cargando = true;
    estado.rango = calcularRango();
    const R = estado.rango;
    const st = $("#estado");
    st.className = "estado"; st.textContent = "Cargando…";
    try {
      const soloPeru = $("#chkPeru").checked;
      const a = { p_desde: R.desde, p_hasta: R.hasta, p_solo_peru: soloPeru };
      const b = R.comp ? { p_desde: R.prevDesde, p_hasta: R.prevHasta, p_solo_peru: soloPeru } : null;
      const [resumen, entradas, detalle, prevRes, prevDet, juegos, prevJue] = await Promise.all([
        rpc("panel_resumen", a), rpc("panel_entradas", a), rpc("panel_detalle", a),
        b ? rpc("panel_resumen", b) : null, b ? rpc("panel_detalle", b) : null,
        rpc("panel_juegos", a), b ? rpc("panel_juegos", b) : null,
      ]);
      if (resumen.error) {
        if (String(resumen.error.message || "").includes("No autorizado")) { mostrarSinAcceso(); return; }
        throw resumen.error;
      }
      datos = {
        resumen: resumen.data || {},
        entradas: entradas && !entradas.error ? entradas.data || [] : [],
        detalle: detalle && !detalle.error ? detalle.data : null,
        juegos: juegos && !juegos.error ? juegos.data : null,
        prev: prevRes && !prevRes.error ? { resumen: prevRes.data || {}, detalle: prevDet && !prevDet.error ? prevDet.data : null, juegos: prevJue && !prevJue.error ? prevJue.data : null } : null,
      };
      estado.modulos.clear();
      dibujarTodo();
      const ahora = new Date().toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", timeZone: "America/Lima" });
      st.innerHTML = `${ic("calendario")} ${esc(R.etiqueta)}${R.comp ? ` <span class="vs">▲▼ vs. ${esc(R.comp)}</span>` : ""} · ${esc(ahora)}`;
    } catch (err) {
      st.className = "estado err"; st.textContent = `No se pudo cargar: ${err && err.message ? err.message : err}`;
    } finally {
      cargando = false;
    }
  };

  const marcarRango = () => {
    $$("[data-rango]").forEach((b) => b.classList.toggle("on", b.dataset.rango === rango));
    $("#boxCustom").hidden = rango !== "custom";
  };
  $$("[data-rango]").forEach((b) => b.addEventListener("click", () => {
    rango = b.dataset.rango;
    marcarRango();
    if (rango === "custom") {
      if (!$("#inDesde").value) $("#inDesde").value = ymd(sumaDias(limaHoy(), -6));
      if (!$("#inHasta").value) $("#inHasta").value = ymd(limaHoy());
    } else cargar();
  }));
  $("#btnAplicar").addEventListener("click", cargar);
  $("#btnActualizar").addEventListener("click", cargar);
  $("#chkPeru").addEventListener("change", cargar);
  setInterval(() => {
    if (!vistas.panel.hidden && modal.hidden && estado.rango.incluyeHoy && document.visibilityState === "visible") cargar();
  }, 120000);

  // ---------- Excluir este dispositivo del conteo ----------
  const K_EXC = "boomart_excluir";
  const exclSet = (on) => { try { if (on) localStorage.setItem(K_EXC, "1"); else localStorage.removeItem(K_EXC); } catch (e) { /* nada */ } };

  // ---------- Acceso ----------
  let entrando = false;
  let dentro = false;
  const mostrarSinAcceso = async () => {
    const { data } = await sb.auth.getSession();
    $("#sinAccesoEmail").textContent = (data.session && data.session.user.email) || "";
    show("sin");
  };
  const entrar = async (session) => {
    if (entrando || dentro) return;
    entrando = true;
    try {
      const { data: esAdmin, error } = await sb.rpc("panel_es_admin");
      if (error) throw error;
      if (esAdmin !== true) { $("#sinAccesoEmail").textContent = (session.user && session.user.email) || ""; show("sin"); return; }
      let ya = null;
      try { ya = localStorage.getItem(K_EXC); } catch (e) { ya = null; }
      if (ya === null) exclSet(true);
      dentro = true;
      show("panel");
      marcarRango();
      irTab((location.hash || "#resumen").slice(1), true);
      await cargar();
    } catch (err) {
      show("cargando");
      vistas.cargando.innerHTML = `<p class="msg err">No se pudo verificar el acceso: ${esc(err.message || err)}</p><p><button class="btn" onclick="location.reload()">Reintentar</button></p>`;
    } finally {
      entrando = false;
    }
  };
  const salir = async () => { await sb.auth.signOut(); location.href = "./"; };
  $("#btnSalir").addEventListener("click", salir);
  $("#btnSalir2").addEventListener("click", salir);

  $("#formLogin").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const email = $("#inEmail").value.trim().toLowerCase();
    const msg = $("#msgLogin");
    msg.className = "msg";
    if (email !== ADMIN_EMAIL) { msg.className = "msg err"; msg.textContent = "Este panel es privado."; return; }
    $("#btnEnviar").disabled = true;
    msg.textContent = "Enviando…";
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: `${location.origin}/panel/` } });
    $("#btnEnviar").disabled = false;
    if (error) { msg.className = "msg err"; msg.textContent = "No se pudo enviar el enlace. Espera un minuto e inténtalo de nuevo."; return; }
    msg.className = "msg ok";
    msg.textContent = "Listo. Revisa tu correo y abre el enlace en este navegador.";
  });

  sb.auth.onAuthStateChange((evento, session) => {
    if (evento === "SIGNED_IN" && session) entrar(session);
    if (evento === "SIGNED_OUT") { dentro = false; show("login"); }
  });
  sb.auth.getSession().then(({ data }) => {
    if (data.session) entrar(data.session);
    else show("login");
  });

  window.PanelBoomart = { estado, fichaOrigen: (f) => fichaOrigen(f), fichaProducto: (p) => fichaProducto(p) }; // pruebas locales
})();
