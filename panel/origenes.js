/*
 * Panel de visitas: agrupa cada origen registrado (fuente / medio / campana /
 * dominio de referencia) en una FAMILIA legible (ChatGPT, Claude, Gemini,
 * Google, Bing, Instagram, Anuncios de Meta...) y cada familia en un CANAL
 * (asistentes de IA, buscadores, redes, anuncios...).
 *
 * Solo traduce etiquetas en el navegador: no cambia lo que se mide ni lo que
 * se guarda. Se usa en el panel (window.BoomartOrigenes) y en las pruebas de
 * Node (module.exports).
 */
(function (global) {
  "use strict";

  const CANALES = [
    { k: "ia", t: "Asistentes de IA", color: "var(--c-ia)" },
    { k: "buscadores", t: "Buscadores", color: "var(--c-buscadores)" },
    { k: "redes", t: "Redes sociales", color: "var(--c-redes)" },
    { k: "anuncios", t: "Anuncios pagados", color: "var(--c-anuncios)" },
    { k: "mensajes", t: "WhatsApp, correo y compartidos", color: "var(--c-mensajes)" },
    { k: "directo", t: "Directo (sin origen)", color: "var(--c-directo)" },
    { k: "otros", t: "Otros sitios", color: "var(--c-otros)" },
  ];

  // Familia -> nombre, canal y una sigla corta para su insignia.
  const FAMILIAS = {
    chatgpt: { t: "ChatGPT", canal: "ia", s: "GPT" },
    claude: { t: "Claude", canal: "ia", s: "CL" },
    gemini: { t: "Gemini", canal: "ia", s: "GE" },
    perplexity: { t: "Perplexity", canal: "ia", s: "PX" },
    copilot: { t: "Copilot", canal: "ia", s: "CP" },
    grok: { t: "Grok", canal: "ia", s: "GK" },
    deepseek: { t: "DeepSeek", canal: "ia", s: "DS" },
    meta_ai: { t: "Meta AI", canal: "ia", s: "MI" },
    otras_ia: { t: "Otras IA", canal: "ia", s: "IA" },
    google: { t: "Google", canal: "buscadores", s: "G" },
    bing: { t: "Bing", canal: "buscadores", s: "B" },
    otros_buscadores: { t: "Otros buscadores", canal: "buscadores", s: "BU" },
    instagram: { t: "Instagram", canal: "redes", s: "IG" },
    facebook: { t: "Facebook", canal: "redes", s: "FB" },
    tiktok: { t: "TikTok", canal: "redes", s: "TT" },
    youtube: { t: "YouTube", canal: "redes", s: "YT" },
    otras_redes: { t: "Otras redes", canal: "redes", s: "RS" },
    meta_ads: { t: "Anuncios de Meta", canal: "anuncios", s: "MA" },
    chatgpt_ads: { t: "ChatGPT Ads", canal: "anuncios", s: "GA" },
    google_ads: { t: "Google Ads", canal: "anuncios", s: "GD" },
    tiktok_ads: { t: "TikTok Ads", canal: "anuncios", s: "TA" },
    whatsapp: { t: "WhatsApp", canal: "mensajes", s: "WA" },
    correo: { t: "Correo", canal: "mensajes", s: "@" },
    compartidos: { t: "Enlaces compartidos", canal: "mensajes", s: "CO" },
    directo: { t: "Directo (sin origen)", canal: "directo", s: "DI" },
    otros: { t: "Otros sitios", canal: "otros", s: "OT" },
  };

  // Dominio o app de Android -> familia. El orden importa: Gemini y Gmail van
  // antes que Google; las IA antes que todo lo demas.
  const HOSTS = [
    [/(^|\.)(chatgpt\.com|chat\.openai\.com|openai\.com)$|^com\.openai\./, "chatgpt"],
    [/(^|\.)(claude\.ai|claude\.com|anthropic\.com)$|^com\.anthropic\./, "claude"],
    [/(^|\.)(gemini\.google\.com|bard\.google\.com|aistudio\.google\.com)$|^com\.google\.android\.apps\.bard/, "gemini"],
    [/(^|\.)perplexity\.ai$|^ai\.perplexity\./, "perplexity"],
    [/(^|\.)(copilot\.microsoft\.com|copilot\.cloud\.microsoft|copilot\.com)$|^com\.microsoft\.copilot/, "copilot"],
    [/(^|\.)(grok\.com|x\.ai)$|^ai\.x\.grok/, "grok"],
    [/(^|\.)deepseek\.com$|^com\.deepseek\./, "deepseek"],
    [/(^|\.)meta\.ai$|^com\.meta\.ai/, "meta_ai"],
    [/(^|\.)(mistral\.ai|poe\.com|you\.com|phind\.com|kimi\.ai|kimi\.com|qwen\.ai|z\.ai|manus\.im|duck\.ai)$/, "otras_ia"],
    [/^(mail\.google\.com|com\.google\.android\.gm|outlook\.live\.com|outlook\.office\.com|outlook\.office365\.com)$|(^|\.)mail\.[a-z0-9-]+\.[a-z.]+$/, "correo"],
    [/(^|\.)google\.[a-z.]+$|^com\.google\.android\.googlequicksearchbox/, "google"],
    [/(^|\.)bing\.com$/, "bing"],
    [/(^|\.)(yahoo\.com|duckduckgo\.com|ecosia\.org|search\.brave\.com|petalsearch\.com|yandex\.[a-z]+|baidu\.com|qwant\.com|startpage\.com|aol\.com)$/, "otros_buscadores"],
    [/(^|\.)instagram\.com$|^com\.instagram\./, "instagram"],
    [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$|^com\.facebook\./, "facebook"],
    [/(^|\.)tiktok\.com$|^com\.zhiliaoapp|^com\.ss\.android/, "tiktok"],
    [/(^|\.)(youtube\.com|youtu\.be)$|^com\.google\.android\.youtube/, "youtube"],
    [/(^|\.)(wa\.me|whatsapp\.com|wl\.co)$|^com\.whatsapp/, "whatsapp"],
    [/(^|\.)(t\.co|x\.com|twitter\.com|linkedin\.com|reddit\.com|threads\.net|threads\.com)$|(^|\.)pinterest\.[a-z.]+$/, "otras_redes"],
  ];

  const PAGO = /^(paid|cpc|ppc|anuncio|ads?|paid_social|paid_search|display)$/;
  const META = /^(fb|facebook|ig|instagram|meta)$/;
  const CHATGPT = /^(chatgpt|chatgpt\.com|chat\.openai\.com|openai|openai\.com)$/;

  const limpio = (v) => String(v == null ? "" : v).trim().toLowerCase();
  const porHost = (h) => {
    if (!h) return "";
    for (const [re, fam] of HOSTS) if (re.test(h)) return fam;
    return "";
  };

  // Referencias conocidas en palabras.
  const REFS = {
    "com.openai.chatgpt": "App de ChatGPT (Android)",
    "com.google.android.googlequicksearchbox": "App de Google (Android)",
    "com.google.android.gm": "Gmail (Android)",
    "com.anthropic.claude": "App de Claude (Android)",
    "com.google.android.apps.bard": "App de Gemini (Android)",
    "l.instagram.com": "Instagram · enlace externo (bio, historia o mensaje)",
    "instagram.com": "Instagram",
    "l.facebook.com": "Facebook · enlace externo",
    "lm.facebook.com": "Facebook · enlace externo (Messenger o móvil)",
    "m.facebook.com": "Facebook móvil",
    "web.facebook.com": "Facebook web",
    "facebook.com": "Facebook",
    "web.whatsapp.com": "WhatsApp Web",
    "l.wl.co": "Enlace acortado l.wl.co (suele venir de WhatsApp)",
    "google.com": "Búsqueda de Google",
    "google.com.pe": "Búsqueda de Google Perú",
    "bing.com": "Búsqueda de Bing",
    "chatgpt.com": "ChatGPT web",
    "gemini.google.com": "Gemini web",
    "claude.ai": "Claude web",
    "perplexity.ai": "Perplexity web",
    "tiktok.com": "TikTok",
    "youtube.com": "YouTube",
  };
  const refLabel = (ref) => {
    const r = limpio(ref);
    if (!r) return "Sin dato de referencia";
    if (REFS[r]) return REFS[r];
    if (/^(com|org|net|ai)\.[a-z0-9_.]+$/.test(r) && !/\.(com|org|net|pe)$/.test(r)) return `App de Android (${r})`;
    return r;
  };

  const MEDIOS = {
    bio: "Enlace de la bio",
    social: "Publicación o perfil",
    historia: "Historia",
    mensaje: "Mensaje",
    "post-venta": "Post-venta",
    email: "Correo",
    paid: "Anuncio",
    cpc: "Anuncio",
    ppc: "Anuncio",
    paid_social: "Anuncio",
    paid_search: "Anuncio de búsqueda",
    anuncio: "Anuncio (detectado por el clic)",
    organico: "Búsqueda orgánica",
    referido: "Enlace desde su sitio o app",
    enlace: "Enlace marcado",
    ninguno: "Escribieron la dirección, favoritos o app sin referencia",
  };
  // Nombres de fuente estandar: cualquier otra cosa es un enlace propio (?src=...).
  const ESTANDAR = /^(directo|chatgpt|chatgpt_ads|chatgpt\.com|chat\.openai\.com|openai|ia|google|bing|yahoo|ecosia|duckduckgo|facebook|fb|instagram|ig|meta|tiktok|whatsapp|wa|youtube|compartir)$/;

  const plataformaMeta = (f, r) => {
    if (/^(ig|instagram)$/.test(f) || /instagram/.test(r)) return "Instagram";
    if (/^(fb|facebook)$/.test(f) || /facebook|messenger/.test(r)) return "Facebook";
    return "Facebook o Instagram";
  };

  /** Devuelve { familia, canal, detalle, crudo } para una fila de origen. */
  const clasificar = (row) => {
    const f = limpio(row && row.fuente) || "directo";
    const m = limpio(row && row.medio);
    const c = limpio(row && row.campana);
    const r = limpio(row && row.ref);
    let fam = "";
    let det = "";

    if (/^(chatgpt|openai)[_-]ads$/.test(f) || (CHATGPT.test(f) && PAGO.test(m))) fam = "chatgpt_ads";
    else if (META.test(f) && PAGO.test(m)) { fam = "meta_ads"; det = plataformaMeta(f, r) + (c ? ` · Campaña ${c}` : ""); }
    else if (f === "google" && PAGO.test(m)) fam = "google_ads";
    else if (f === "tiktok" && PAGO.test(m)) fam = "tiktok_ads";
    else if (f === "directo") fam = "directo";
    else if (f === "compartir") { fam = "compartidos"; det = r ? `Abierto desde ${refLabel(r)}` : "Abierto sin dato de referencia"; }
    // Retos, tarjetas y cromos que la gente comparte desde los juegos.
    else if (/^(reto|tarjeta|cromo|reto-sombrero|wa-sombrero)$/.test(f)) { fam = "compartidos"; det = "Compartido desde un juego"; }
    else if (CHATGPT.test(f)) fam = "chatgpt";
    else if (f === "ia") fam = porHost(m) || porHost(r) || "otras_ia";
    else if (r === "com.google.android.gm" || r === "mail.google.com") fam = "correo";
    else if (m === "email" || /^(email|correo|newsletter|mail)$/.test(f)) fam = "correo";
    else if (f === "google") fam = "google";
    else if (f === "bing") fam = "bing";
    else if (/^(yahoo|ecosia|duckduckgo|brave|yandex|baidu|qwant)$/.test(f)) fam = "otros_buscadores";
    else if (/^(ig|instagram)([-_].*)?$/.test(f)) fam = "instagram";
    else if (/^(fb|facebook)([-_].*)?$/.test(f)) fam = "facebook";
    else if (/^(tiktok|tt)([-_].*)?$/.test(f)) fam = "tiktok";
    else if (/^(youtube|yt)([-_].*)?$/.test(f)) fam = "youtube";
    else if (/^(whatsapp|wa)([-_].*)?$/.test(f)) fam = "whatsapp";
    else if (/^(claude|anthropic)$/.test(f)) fam = "claude";
    else if (/^(gemini|bard)$/.test(f)) fam = "gemini";
    else if (f === "perplexity") fam = "perplexity";
    else if (f === "copilot") fam = "copilot";
    else if (f === "grok") fam = "grok";
    else if (f === "deepseek") fam = "deepseek";
    else if (/^meta[-_ ]?ai$/.test(f)) fam = "meta_ai";
    else if (/^(mistral|le-chat|poe|phind|kimi|qwen|manus|duckai)$/.test(f)) fam = "otras_ia";
    else fam = porHost(f) || porHost(r) || "otros";

    if (!det && fam === "chatgpt") {
      // ChatGPT agrega ?utm_source=chatgpt.com a los enlaces de sus respuestas.
      det = ["Enlace en una respuesta de ChatGPT", c ? `Campaña ${c}` : "", r && r !== "chatgpt.com" ? refLabel(r) : ""].filter(Boolean).join(" · ");
    }
    if (!det) {
      const partes = [];
      const propio = !ESTANDAR.test(f) && !porHost(f);
      const canal = (FAMILIAS[fam] || FAMILIAS.otros).canal;
      if (propio) partes.push(`Enlace «${f}»`);
      if (c) partes.push(`Campaña ${c}`);
      const medioUtil = MEDIOS[m] && !["referido", "ninguno"].includes(m)
        && !(m === "enlace" && propio) && !(m === "organico" && canal !== "buscadores");
      if (medioUtil && fam !== "directo") partes.push(MEDIOS[m]);
      if (fam === "directo") partes.push(MEDIOS.ninguno);
      else if (r) partes.push(refLabel(r));
      det = partes.join(" · ") || (f !== fam ? refLabel(f) : "Sin más detalle");
    }

    const info = FAMILIAS[fam] || FAMILIAS.otros;
    return {
      familia: fam,
      canal: info.canal,
      nombre: info.t,
      detalle: det,
      crudo: [f, m, c, r ? `ref ${r}` : ""].filter(Boolean).join(" / "),
    };
  };

  const METRICAS = ["sesiones", "visitantes", "nuevos", "interaccion", "seg_total", "vieron", "agregaron", "wa", "pedido", "interesados", "intencion", "rebote"];
  const vacio = () => METRICAS.reduce((o, k) => { o[k] = 0; return o; }, {});
  const sumar = (a, b) => { METRICAS.forEach((k) => { a[k] += Number(b[k] || 0); }); return a; };

  /**
   * Agrupa las filas de panel_detalle.origenes por familia y por canal.
   * Cada familia trae sus filas de detalle (ya clasificadas) y sus dominios.
   */
  const agrupar = (filas) => {
    const familias = new Map();
    const canales = new Map(CANALES.map((c) => [c.k, { ...c, ...vacio(), familias: [] }]));
    (Array.isArray(filas) ? filas : []).forEach((row) => {
      const k = clasificar(row);
      let g = familias.get(k.familia);
      if (!g) {
        g = { familia: k.familia, nombre: k.nombre, canal: k.canal, sigla: (FAMILIAS[k.familia] || FAMILIAS.otros).s, ...vacio(), detalles: new Map(), refs: new Map() };
        familias.set(k.familia, g);
      }
      sumar(g, row);
      const d = g.detalles.get(k.detalle) || { detalle: k.detalle, crudos: new Set(), ...vacio() };
      d.crudos.add(k.crudo);
      sumar(d, row);
      g.detalles.set(k.detalle, d);
      const rk = refLabel(row.ref);
      g.refs.set(rk, (g.refs.get(rk) || 0) + Number(row.sesiones || 0));
      sumar(canales.get(k.canal), row);
    });
    const lista = Array.from(familias.values()).map((g) => ({
      ...g,
      detalles: Array.from(g.detalles.values())
        .map((d) => ({ ...d, crudos: Array.from(d.crudos) }))
        .sort((a, b) => b.sesiones - a.sesiones),
      refs: Array.from(g.refs.entries()).sort((a, b) => b[1] - a[1]),
    })).sort((a, b) => b.sesiones - a.sesiones);
    lista.forEach((g) => canales.get(g.canal).familias.push(g.familia));
    return { familias: lista, canales: Array.from(canales.values()) };
  };

  const api = { CANALES, FAMILIAS, clasificar, refLabel, agrupar };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else global.BoomartOrigenes = api;
})(typeof window !== "undefined" ? window : globalThis);
