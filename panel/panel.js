/*
 * Panel de visitas BoomArt v2 (boomart.pe/panel/).
 *
 * Lee la medición propia y anónima con funciones privadas de Supabase que solo
 * responden al correo del administrador: panel_resumen, panel_entradas y
 * panel_detalle (esta última agrega orígenes con dominio, tiempo por producto,
 * páginas y acciones). Si panel_detalle todavía no está activada, el panel
 * funciona igual con lo que ya existía y lo avisa.
 *
 * No escribe nada: solo consulta y dibuja. No muestra nombres, correos,
 * teléfonos ni IP (no se guardan).
 */
(function () {
  "use strict";

  const ADMIN_EMAIL = "boomart.3d@gmail.com";
  const O = window.BoomartOrigenes;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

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
    return s >= 60 ? `${Math.floor(s / 60)} min ${s % 60 ? `${s % 60} s` : ""}`.trim() : `${s} s`;
  };
  const plural = (n, uno, varios) => `${fmt(n)} ${num(n) === 1 ? uno : varios}`;

  // ---------- Vistas de acceso ----------
  const vistas = { cargando: $("#vistaCargando"), login: $("#vistaLogin"), sin: $("#vistaSinAcceso"), panel: $("#vistaPanel") };
  const show = (name) => {
    Object.entries(vistas).forEach(([k, el]) => { el.hidden = k !== name; });
    $("#topActions").hidden = !(name === "panel" || name === "sin");
  };

  // Vista previa local con datos sintéticos: la define un archivo de prueba que
  // no se publica. En producción no existe y se usa Supabase.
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
  const prodImg = (id, cls) => {
    const c = catalogo[id];
    return c && c.img ? `<img class="${cls || "thumb"}" src="${esc(c.img)}" alt="" loading="lazy" decoding="async">` : `<span class="${cls || "thumb"}" aria-hidden="true"></span>`;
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
    if (m) return { t: `Enlace a producto: ${prodNombre(m[1])}`, s: `boomart.pe/?producto=${m[1]}` };
    if (/^\/halloween\/?$/i.test(land)) return { t: "Página Halloween", s: "boomart.pe/Halloween/" };
    m = land.match(/^\/producto\/([^/?]+)/);
    if (m) return { t: `Producto: ${prodNombre(m[1])}`, s: land };
    m = land.match(/^\/categoria\/([^/?]+)/);
    if (m) return { t: `Categoría: ${catNombre(m[1])}`, s: land };
    if (/^\/polos\/diseno\//.test(land)) return { t: `Polo: ${land.split("/")[3] || ""}`.replace(/-/g, " "), s: land };
    if (land.startsWith("/polos")) return { t: "Polos", s: land };
    if (land.startsWith("/saintseiya")) return { t: "Saint Seiya", s: land };
    if (land.startsWith("/nosotros")) return { t: "Nosotros", s: land };
    if (land.startsWith("/politicas")) return { t: "Políticas de compra", s: land };
    if (land.startsWith("/opinion")) return { t: "Reseñas", s: land };
    if (land.startsWith("/seguimiento")) return { t: "Seguimiento de pedido", s: land };
    if (land.startsWith("/registro-cliente")) return { t: "Registro de cliente", s: land };
    if (land.startsWith("/radar")) return { t: "Radar", s: land };
    return { t: land, s: "" };
  };
  const BOTONES = {
    flotante: "Botón verde flotante", ficha: "Ficha del producto (tienda)", producto: "Página del producto · botón",
    producto_texto: "Página del producto · enlace del texto", pie: "Pie de página", ofertas: "Franja de ofertas",
    categoria: "Páginas de categoría", medida: "Pedido a medida", menu: "Menú superior", redes: "Franja «Síguenos»", otro: "Otros enlaces (sin clasificar)",
  };
  const ACCIONES = {
    ver_producto: "Abrieron un producto", filtrar: "Filtraron por categoría", buscar: "Buscaron en la tienda",
    agregar_carrito: "Agregaron al carrito", abrir_carrito: "Abrieron el carrito", iniciar_compra: "Iniciaron la compra",
    pedido_whatsapp: "Enviaron el pedido a WhatsApp", clic_whatsapp: "Clic en un botón de WhatsApp", compartir: "Compartieron un producto",
    me_gusta: "Marcaron corazón (polos)", quitar_me_gusta: "Quitaron un corazón (polos)",
  };
  const DIAS = ["", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
  const DIAS_LARGO = ["", "lunes", "martes", "miércoles", "jueves", "viernes", "sábados", "domingos"];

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
    else if (rango === "7d") r = { desde: inicioLima(ymd(sumaDias(hoy, -6))), hasta: inicioLima(manana), etiqueta: "Últimos 7 días (con hoy)", comp: "los 7 días anteriores", dias: 7 };
    else if (rango === "30d") r = { desde: inicioLima(ymd(sumaDias(hoy, -29))), hasta: inicioLima(manana), etiqueta: "Últimos 30 días (con hoy)", comp: "los 30 días anteriores", dias: 30 };
    else if (rango === "todo") r = { desde: inicioLima("2026-10-01"), hasta: inicioLima(manana), etiqueta: "Histórico completo", comp: null, dias: 999 };
    else if (rango === "custom") {
      const d = $("#inDesde").value || h;
      const a = $("#inHasta").value < d ? d : ($("#inHasta").value || d);
      const finExcl = ymd(sumaDias(new Date(`${a}T00:00:00Z`), 1));
      const dias = Math.round((new Date(`${finExcl}T00:00:00Z`) - new Date(`${d}T00:00:00Z`)) / 86400000);
      r = { desde: inicioLima(d), hasta: inicioLima(finExcl), etiqueta: `Del ${fechaCorta(d)} al ${fechaCorta(a)}`, comp: `los ${dias} días anteriores`, dias };
    } else r = { desde: inicioLima(h), hasta: inicioLima(manana), etiqueta: "Hoy hasta ahora", comp: "ayer a la misma hora", dias: 1 };
    const ahora = Date.now();
    r.incluyeHoy = new Date(r.hasta).getTime() > ahora;
    if (r.comp) {
      // Período anterior de la misma duración. Si el rango incluye hoy, se corta a la
      // misma hora para comparar parejo (hoy hasta las 15:00 vs. ayer hasta las 15:00).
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

  // ---------- Piezas de dibujo ----------
  const kpi = (valor, etiqueta, sub, delta, destacado) =>
    `<div class="card kpi${destacado ? " destacado" : ""}"><div class="l">${etiqueta}</div><div class="v">${valor}</div><div class="s">${sub || ""}</div>${delta || ""}</div>`;

  // Cambio contra el período anterior: flecha + texto (nunca solo color).
  const delta = (cur, prev, opts) => {
    const o = opts || {};
    if (prev == null || !estado.rango.comp) return "";
    cur = num(cur); prev = num(prev);
    const etiqueta = o.corto ? "" : `<small>vs. ${esc(estado.rango.comp)}</small>`;
    if (cur === prev) return `<div class="delta igual">= sin cambios ${etiqueta}</div>`;
    if (prev === 0) return `<div class="delta ${o.inverso ? "down" : "up"}">▲ nuevo (antes 0) ${etiqueta}</div>`;
    const cambio = ((cur - prev) / prev) * 100;
    const sube = cambio > 0;
    const bien = o.inverso ? !sube : sube;
    return `<div class="delta ${bien ? "up" : "down"}">${sube ? "▲" : "▼"} ${decimal(Math.abs(cambio))}% ${etiqueta}</div>`;
  };
  const cambioTexto = (cur, prev) => {
    cur = num(cur); prev = num(prev);
    if (prev === 0) return cur ? "cuando antes no hubo ninguna" : "igual que antes";
    const c = ((cur - prev) / prev) * 100;
    if (Math.abs(c) < 3) return "casi igual que";
    return `${decimal(Math.abs(c))}% ${c > 0 ? "más" : "menos"} que`;
  };

  const barras = (filas, opts) => {
    const o = opts || {};
    if (!filas.length) return `<p class="vacio">${o.vacio || "Sin datos en este período."}</p>`;
    const max = Math.max(1, ...filas.map((f) => num(f.n)));
    return `<div class="bars">${filas.map((f) => `
      <div class="bar-row${f.attr ? " link" : ""}"${f.attr || ""}${f.tip ? ` data-tip="${esc(f.tip)}"` : ""}>
        <div class="lab">${f.lab}${f.sub ? `<small>${f.sub}</small>` : ""}</div>
        <div class="track"><div class="fill${f.rojo ? " rojo" : ""}" style="width:${Math.max(0.5, (num(f.n) / max) * 100)}%"></div></div>
        <div class="num"><strong>${fmt(f.n)}</strong>${f.extra != null ? `<small>${f.extra}</small>` : ""}</div>
      </div>`).join("")}</div>`;
  };

  // Columnas verticales (por día o por hora) con la parte "intención real" en rojo.
  const columnas = (items) => {
    if (!items.length) return '<p class="vacio">Sin datos en este período.</p>';
    const max = Math.max(1, ...items.map((i) => num(i.v)));
    const tope = max <= 5 ? max : Math.ceil(max / 5) * 5;
    const salto = Math.max(1, Math.ceil(items.length / 12));
    let html = `<div class="cols" role="img" aria-label="Gráfico de entradas">`;
    [tope, tope / 2].forEach((g) => { html += `<div class="grid-l" style="bottom:${(g / tope) * 100 * 0.955}%"><span>${fmt(Math.round(g))}</span></div>`; });
    items.forEach((i) => {
      const alto = (num(i.v) / tope) * 100;
      const rojo = num(i.v) ? (num(i.r) / num(i.v)) * 100 : 0;
      html += `<div class="col" data-tip="<strong>${esc(i.titulo)}</strong><br>${plural(i.v, "entrada", "entradas")}${i.r ? `<br>${plural(i.r, "con intención real", "con intención real")}` : ""}"><div class="b" style="height:${alto}%"><i style="height:${rojo}%"></i></div></div>`;
    });
    html += `</div><div class="cols-x">${items.map((i, k) => `<span>${k % salto === 0 ? esc(i.x) : ""}</span>`).join("")}</div>`;
    html += `<div class="leyenda"><span><i style="background:var(--dato)"></i>Entradas</span>${items.some((i) => num(i.r)) ? '<span><i style="background:var(--accent)"></i>De ellas, con intención real</span>' : ""}</div>`;
    return html;
  };

  const tabla = (cabeceras, filas, vacio) => `<div class="tbl-wrap"><table><thead><tr>${cabeceras.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${
    filas.length ? filas.join("") : `<tr><td colspan="${cabeceras.length}" style="text-align:center;color:var(--muted)">${vacio || "Sin datos en este período"}</td></tr>`
  }</tbody></table></div>`;

  // ---------- Estado ----------
  let datos = null; // { resumen, entradas, detalle, prev: { resumen, detalle } }
  const estado = { tab: "resumen", fam: null, ordenProd: "vistas", rango: calcularRango(), modulos: new Set() };

  // Familias de origen del período actual y del anterior.
  const filasOrigen = (det, res) => {
    if (det && Array.isArray(det.origenes)) return det.origenes;
    // Sin panel_detalle: se usa la tabla de fuentes de panel_resumen (sin dominio).
    return ((res && res.fuentes) || []).map((r) => ({ ...r, ref: "", seg_total: num(r.seg_promedio) * num(r.interaccion), rebote: null }));
  };
  const familias = () => O.agrupar(filasOrigen(datos.detalle, datos.resumen));
  const familiasPrev = () => (datos.prev ? O.agrupar(filasOrigen(datos.prev.detalle, datos.prev.resumen)) : null);
  const productos = () => {
    if (datos.detalle && Array.isArray(datos.detalle.productos)) return datos.detalle.productos;
    return ((datos.resumen && datos.resumen.productos) || []).map((p) => ({ ...p, seg_promedio: 0, vistas_medidas: 0, en_pedido: 0 }));
  };
  const colorCanal = (k) => (O.CANALES.find((c) => c.k === k) || {}).color || "var(--line)";
  const nombreCanal = (k) => (O.CANALES.find((c) => c.k === k) || {}).t || k;

  // ======================================================================
  // RESUMEN
  // ======================================================================
  const generarHallazgos = () => {
    const r = datos.resumen; const k = r.kpi || {}; const e = r.embudo || {};
    const pr = datos.prev && datos.prev.resumen; const pk = (pr && pr.kpi) || null;
    const agr = familias(); const agrP = familiasPrev();
    const tot = num(k.sesiones);
    const out = [];
    if (!tot) return out;

    // Tráfico
    out.push({
      tag: "Tráfico", cls: pk && num(k.sesiones) < num(pk.sesiones) * 0.9 ? "alerta" : (pk && num(k.sesiones) > num(pk.sesiones) * 1.1 ? "bueno" : ""),
      txt: `Entraron <b>${plural(tot, "visita", "visitas")}</b> de ${plural(k.visitantes, "persona distinta", "personas distintas")}${pk ? `, ${cambioTexto(k.sesiones, pk.sesiones)} ${esc(estado.rango.comp)} (${fmt(pk.sesiones)})` : ""}. ${fmtPct(k.con_interaccion, tot)} interactuó con la página.`,
    });

    // Origen principal
    const fams = agr.familias.filter((f) => f.sesiones > 0);
    if (fams.length) {
      const [a, b] = fams;
      out.push({ tag: "Origen", txt: `Tu principal origen fue <b>${esc(a.nombre)}</b> con ${fmtPct(a.sesiones, tot)} de las visitas${b ? `, seguido de <b>${esc(b.nombre)}</b> (${fmtPct(b.sesiones, tot)})` : ""}.` });
    }

    // Asistentes de IA
    const ia = fams.filter((f) => f.canal === "ia");
    const iaTot = ia.reduce((s, f) => s + f.sesiones, 0);
    const iaPrev = agrP ? agrP.familias.filter((f) => f.canal === "ia").reduce((s, f) => s + f.sesiones, 0) : null;
    if (iaTot) {
      out.push({
        tag: "IA", cls: iaPrev != null && iaTot > iaPrev ? "bueno" : "",
        txt: `Los asistentes de IA trajeron <b>${plural(iaTot, "visita", "visitas")}</b> (${fmtPct(iaTot, tot)}): ${ia.map((f) => `${esc(f.nombre)} ${fmt(f.sesiones)}`).join(" · ")}${iaPrev != null ? `. Antes: ${fmt(iaPrev)}` : ""}.`,
      });
    } else {
      out.push({ tag: "IA", txt: "Ningún asistente de IA envió visitas identificables en este período. Claude y algunas apps abren los enlaces sin decir de dónde vienen: esas visitas quedan en «Directo»." });
    }
    const ads = fams.find((f) => f.familia === "chatgpt_ads");
    if (ads) out.push({ tag: "IA", txt: `<b>ChatGPT Ads</b>: ${plural(ads.sesiones, "visita", "visitas")}, ${fmtPct(ads.interaccion, ads.sesiones)} interactuó y ${plural(ads.intencion, "mostró", "mostraron")} intención real.` });

    // Calidad por origen
    const minimo = Math.max(8, tot * 0.02);
    const conVolumen = fams.filter((f) => f.sesiones >= minimo && f.familia !== "otros");
    const mejor = conVolumen.slice().sort((x, y) => pctN(y.intencion, y.sesiones) - pctN(x.intencion, x.sesiones) || y.sesiones - x.sesiones)[0];
    if (mejor && mejor.intencion > 0) {
      out.push({ tag: "Calidad", cls: "bueno", txt: `Las visitas de <b>${esc(mejor.nombre)}</b> son las de más intención: ${fmtPct(mejor.intencion, mejor.sesiones)} agregó al carrito, inició compra o escribió por un producto.` });
    }
    const rebotes = conVolumen.filter((f) => f.rebote != null && f.sesiones >= 20 && pctN(f.rebote, f.sesiones) >= 50)
      .sort((x, y) => pctN(y.rebote, y.sesiones) - pctN(x.rebote, x.sesiones));
    if (rebotes[0]) {
      const f = rebotes[0];
      out.push({ tag: "Atención", cls: "alerta", txt: `${fmtPct(f.rebote, f.sesiones)} de las visitas de <b>${esc(f.nombre)}</b> se fue en menos de 10 segundos sin abrir nada. Revisa a qué página llegan o si el anuncio atrae al público correcto.` });
    }

    // Productos
    const ps = productos().filter((p) => p.producto);
    const visto = ps.slice().sort((x, y) => num(y.vistas) - num(x.vistas))[0];
    const agregado = ps.slice().sort((x, y) => num(y.agregados) - num(x.agregados))[0];
    if (visto && num(visto.vistas)) {
      out.push({ tag: "Productos", txt: `Lo más visto: <b>${esc(prodNombre(visto.producto))}</b> (${plural(visto.vistas, "visita", "visitas")})${agregado && num(agregado.agregados) ? `. Lo más agregado al carrito: <b>${esc(prodNombre(agregado.producto))}</b> (${fmt(agregado.agregados)})` : ""}.` });
    }
    const atrapa = ps.filter((p) => num(p.vistas_medidas) >= 3).sort((x, y) => num(y.seg_promedio) - num(x.seg_promedio))[0];
    if (atrapa && num(atrapa.seg_promedio) >= 20) {
      out.push({ tag: "Productos", txt: `El que más retiene: <b>${esc(prodNombre(atrapa.producto))}</b>, con ${fmtSeg(atrapa.seg_promedio)} de promedio en su página.` });
    }

    // Ventas
    if (num(e.wa_clic) || num(e.agregaron)) {
      out.push({
        tag: "Ventas", cls: num(e.pedido) ? "bueno" : "",
        txt: `${plural(e.agregaron, "visita agregó", "visitas agregaron")} al carrito, ${plural(e.pedido, "envió", "enviaron")} el pedido a WhatsApp y ${plural(e.wa_clic, "tocó", "tocaron")} algún botón de WhatsApp${pr && pr.embudo ? ` (antes: ${fmt(pr.embudo.wa_clic)} clics)` : ""}. El clic no confirma el pago.`,
      });
    }

    // Horario
    const horas = (r.horas || []).slice().sort((x, y) => num(y.sesiones) - num(x.sesiones));
    const dh = (datos.detalle && datos.detalle.dia_hora) || [];
    const porDia = {}; dh.forEach((x) => { porDia[x.dow] = (porDia[x.dow] || 0) + num(x.sesiones); });
    const diaTop = Object.entries(porDia).sort((x, y) => y[1] - x[1])[0];
    if (horas[0]) {
      const h = num(horas[0].hora);
      out.push({ tag: "Horario", txt: `La hora con más entradas fue de <b>${h}:00 a ${h + 1}:00</b>${diaTop && estado.rango.dias >= 7 ? ` y el día más fuerte, los <b>${DIAS_LARGO[diaTop[0]]}</b>` : ""}. Buen momento para publicar o activar anuncios.` });
    }

    // Búsquedas y equipo
    const busq = (r.busquedas || [])[0];
    if (busq) out.push({ tag: "Búsquedas", txt: `Lo que más buscan en la tienda: <b>«${esc(busq.texto)}»</b> (${plural(busq.veces, "vez", "veces")}).` });
    const disp = r.dispositivos || {};
    const dtot = Object.values(disp).reduce((a, b) => a + num(b), 0);
    if (dtot) out.push({ tag: "Equipo", txt: `${fmtPct(disp.movil, dtot)} entró desde el celular. Revisa siempre cómo se ve la web en el teléfono.` });
    return out;
  };

  const dibujarResumen = () => {
    const r = datos.resumen; const k = r.kpi || {}; const e = r.embudo || {}; const c = r.clases || {};
    const pr = datos.prev && datos.prev.resumen; const pk = (pr && pr.kpi) || {}; const pe = (pr && pr.embudo) || {}; const pc = (pr && pr.clases) || {};
    const tienePrev = Boolean(pr);
    const P = (v) => (tienePrev ? v : null);
    let html = "";

    const hall = generarHallazgos();
    html += `<div class="hero"><h2>Lo más importante <small>${esc(estado.rango.etiqueta)}${estado.rango.comp ? ` · comparado con ${esc(estado.rango.comp)}` : ""}</small></h2>`;
    html += hall.length
      ? `<ul class="insights">${hall.map((h) => `<li class="${h.cls || ""}"><span class="tag">${esc(h.tag)}</span><span>${h.txt}</span></li>`).join("")}</ul>`
      : `<p class="vacio">Todavía no hay visitas registradas en este período${r.solo_peru && r.fuera_peru ? ` (hay ${fmt(r.fuera_peru)} fuera de Perú ocultas)` : ""}.</p>`;
    html += `</div>`;

    html += `<div class="grid kpis">
      ${kpi(fmt(k.sesiones), "Entraron", `${plural(k.visitantes, "persona distinta", "personas distintas")}`, delta(k.sesiones, P(pk.sesiones)), true)}
      ${kpi(fmtPct(k.con_interaccion, k.sesiones), "Personas reales", `${fmt(k.con_interaccion)} tocaron, deslizaron o escribieron`, delta(k.con_interaccion, P(pk.con_interaccion)))}
      ${kpi(fmtSeg(k.seg_promedio), "Tiempo promedio", `mediana ${fmtSeg(k.seg_mediana)} · de quienes interactuaron`, delta(k.seg_promedio, P(pk.seg_promedio)))}
      ${kpi(fmt(e.vieron_producto), "Vieron productos", `${fmtPct(e.vieron_producto, k.sesiones)} de las visitas abrió alguno`, delta(e.vieron_producto, P(pe.vieron_producto)))}
      ${kpi(fmt(c.intencion), "Intención real", `${fmtPct(c.intencion, k.sesiones)} carrito, compra o WhatsApp por un producto`, delta(c.intencion, P(pc.intencion)), true)}
      ${kpi(fmt(e.wa_clic), "Clics a WhatsApp", `${plural(e.pedido, "pedido enviado", "pedidos enviados")} desde el carrito`, delta(e.wa_clic, P(pe.wa_clic)))}
    </div>`;
    if (r.solo_peru && num(r.fuera_peru)) html += `<p class="note">Hay ${plural(r.fuera_peru, "visita", "visitas")} de otros países ocultas por el filtro «Solo Perú» (míralas en «Quiénes y cuándo»).</p>`;

    // Evolución
    const porHora = estado.rango.dias <= 1;
    let items;
    if (porHora) {
      const hs = {}; (r.horas || []).forEach((x) => { hs[x.hora] = x; });
      items = Array.from({ length: 24 }, (_, h) => ({ x: String(h), titulo: `${h}:00 a ${h + 1}:00`, v: num(hs[h] && hs[h].sesiones), r: 0 }));
    } else {
      items = (r.dias || []).map((d) => ({ x: fechaCorta(d.dia).replace(/\.$/, ""), titulo: fechaCorta(d.dia), v: num(d.sesiones), r: num(d.intencion) }));
    }
    html += `<h2>${porHora ? "Entradas por hora" : "Entradas por día"} <small>${porHora ? "hora de Lima" : "pasa el cursor o toca una barra para ver el detalle"}</small></h2><div class="card">${columnas(items)}</div>`;

    // Orígenes y productos principales
    const agr = familias();
    const tot = num(k.sesiones);
    const filasFam = agr.familias.slice(0, 7).map((f) => ({
      lab: `<span class="sigla" style="border-left:3px solid ${colorCanal(f.canal)}">${esc(f.sigla)}</span> ${esc(f.nombre)}`,
      n: f.sesiones, extra: fmtPct(f.sesiones, tot), attr: ` data-ir-fam="${esc(f.familia)}" role="button" tabindex="0"`,
      tip: `${esc(f.nombre)} · ${esc(nombreCanal(f.canal))}<br>${fmtPct(f.interaccion, f.sesiones)} interactuó · ${fmt(f.intencion)} con intención`,
    }));
    const ps = productos().filter((p) => num(p.vistas)).slice().sort((x, y) => num(y.vistas) - num(x.vistas)).slice(0, 7);
    const filasProd = ps.map((p) => ({
      lab: `<span class="prod-cell">${prodImg(p.producto)}<span>${esc(prodNombre(p.producto))}</span></span>`,
      n: p.vistas, extra: num(p.agregados) ? `${fmt(p.agregados)} al carrito` : "",
    }));
    html += `<div class="grid g2" style="margin-top:14px">
      <div><h2>De dónde vienen <small>toca un origen para ver su detalle</small></h2><div class="card">${barras(filasFam)}</div></div>
      <div><h2>Productos más vistos <small>visitas que abrieron cada producto</small></h2><div class="card">${barras(filasProd, { vacio: "Todavía nadie abrió un producto en este período." })}</div></div>
    </div>`;

    // Embudo resumido
    html += `<h2>Del interés a la compra <small>cuántas visitas llegan a cada paso</small></h2><div class="card">${embudo(e)}</div>`;
    return html;
  };

  const embudo = (e) => {
    const base = num(e.entraron);
    const pasos = [
      ["Entraron a la web", e.entraron, ""],
      ["Interactuaron", e.interaccion, "tocaron, deslizaron o escribieron"],
      ["Abrieron un producto", e.vieron_producto, ""],
      ["Agregaron al carrito", e.agregaron, ""],
      ["Iniciaron la compra", e.iniciaron, "llenaron los datos del pedido"],
      ["Enviaron el pedido a WhatsApp", e.pedido, "el clic no confirma el pago"],
    ];
    let html = '<div class="embudo">';
    pasos.forEach(([t, v, s], i) => {
      html += `<div class="paso${i === pasos.length - 1 ? " final" : ""}"><div class="lab">${t}${s ? `<small>${s}</small>` : ""}</div>
        <div class="track"><div class="fill" style="width:${base ? Math.max(0.4, (num(v) / base) * 100) : 0}%"></div></div>
        <div class="num"><strong>${fmt(v)}</strong><small>${fmtPct(v, base)} del total</small></div></div>`;
      if (i < pasos.length - 1 && num(v)) html += `<div class="caida">↓ ${fmtPct(pasos[i + 1][1], v)} pasa al siguiente paso</div>`;
    });
    html += `</div><p class="note" style="margin-top:12px">Aparte del carrito: ${plural(e.wa_clic, "visita tocó", "visitas tocaron")} algún botón de WhatsApp (${fmt(e.wa_producto)} desde un producto concreto).</p>`;
    return html;
  };

  // ======================================================================
  // DE DÓNDE VIENEN
  // ======================================================================
  const dibujarOrigen = () => {
    const tot = num((datos.resumen.kpi || {}).sesiones);
    const agr = familias(); const agrP = familiasPrev();
    const prevFam = new Map(((agrP && agrP.familias) || []).map((f) => [f.familia, f]));
    const prevCan = new Map(((agrP && agrP.canales) || []).map((c) => [c.k, c]));
    let html = "";

    if (!datos.detalle) html += `<div class="aviso">El detalle por sitio o app de procedencia se activa con la función <strong>panel_detalle</strong>. Mientras tanto se muestran los orígenes por enlace y campaña.</div>`;

    // Reparto por canal
    const canales = agr.canales.filter((c) => c.sesiones > 0);
    html += `<h2>Reparto por canal <small>en qué tipo de sitio estaban antes de entrar</small></h2><div class="card">
      <div class="stack" role="img" aria-label="Reparto de visitas por canal">${canales.map((c) => `<span style="width:${pctN(c.sesiones, tot)}%;background:${c.color}" data-tip="<strong>${esc(c.t)}</strong><br>${plural(c.sesiones, "visita", "visitas")} · ${fmtPct(c.sesiones, tot)}"></span>`).join("")}</div>
      <ul class="canales">${canales.map((c) => `<li><i style="background:${c.color}"></i><span>${esc(c.t)}<span class="note">${esc(c.familias.map((f) => (O.FAMILIAS[f] || {}).t || f).join(" · "))}</span></span><span class="n"><strong>${fmt(c.sesiones)}</strong><small>${fmtPct(c.sesiones, tot)}</small>${delta(c.sesiones, agrP ? (prevCan.get(c.k) || { sesiones: 0 }).sesiones : null, { corto: true }).replace('class="delta', 'style="display:block;margin:0" class="delta')}</span></li>`).join("")}</ul>
      ${agrP ? `<p class="note" style="margin:10px 0 0">Flechas: cambio contra ${esc(estado.rango.comp)}.</p>` : ""}
    </div>`;

    // Familias
    html += `<h2>Cada origen por separado <small>toca una tarjeta para ver cómo llegaron, desde qué sitio y a qué página</small></h2>`;
    html += `<div class="grid fams">${agr.familias.map((f) => {
      const p = prevFam.get(f.familia);
      const segProm = f.interaccion ? f.seg_total / f.interaccion : 0;
      return `<button type="button" class="fam-card${estado.fam === f.familia ? " on" : ""}" data-fam="${esc(f.familia)}" style="--c:${colorCanal(f.canal)}">
        <span class="h"><span class="sigla">${esc(f.sigla)}</span><span><span class="nom">${esc(f.nombre)}</span>${nombreCanal(f.canal) !== f.nombre ? `<br><span class="can">${esc(nombreCanal(f.canal))}</span>` : ""}</span></span>
        <span class="v">${fmt(f.sesiones)}<small>${fmtPct(f.sesiones, tot)} del total</small></span>
        ${delta(f.sesiones, agrP ? (p ? p.sesiones : 0) : null)}
        <span class="mini">${fmtPct(f.interaccion, f.sesiones)} interactuó · ${fmtSeg(segProm)} · ${plural(f.intencion, "con intención", "con intención")}</span>
      </button>`;
    }).join("") || '<p class="vacio">Sin visitas en este período.</p>'}</div>`;
    html += `<div id="famDetalle"></div>`;

    // Entradas de ChatGPT (módulo existente)
    html += `<section id="visitasChatgpt"></section>`;

    // Todas las filas
    const filas = filasOrigen(datos.detalle, datos.resumen).map((row) => ({ row, k: O.clasificar(row) }));
    html += `<details class="plegable"><summary>Ver todos los enlaces, campañas y sitios de procedencia (${fmt(filas.length)})</summary><div class="in">
      ${tabla(["Origen", "Entradas", "Interactuó", "Vieron prod.", "Carrito", "WhatsApp", "Intención"], filas.map(({ row, k }) => `<tr>
        <td><strong>${esc(k.nombre)}</strong><span class="sub">${esc(k.detalle)}</span><span class="cod">${esc(k.crudo)}</span></td>
        <td><strong>${fmt(row.sesiones)}</strong></td><td>${fmtPct(row.interaccion, row.sesiones)}</td><td>${fmt(row.vieron)}</td>
        <td>${fmt(row.agregaron)}</td><td>${fmt(row.wa)}</td><td>${fmt(row.intencion)}</td></tr>`))}
      <p class="note">Para medir un enlace nuevo agrégale <strong>?src=nombre</strong> (por ejemplo boomart.pe/?src=ig-historia-navidad). Si empieza con ig-, fb-, tt-, yt- o wa- se agrupa solo en Instagram, Facebook, TikTok, YouTube o WhatsApp.</p>
    </div></details>`;

    html += `<details class="plegable"><summary>¿Por qué hay tantas visitas en «Directo»?</summary><div class="in ayuda"><ul>
      <li>Son visitas que llegaron <strong>sin decir de dónde venían</strong>: escribieron boomart.pe, usaron favoritos, o abrieron el enlace desde una app que no lo informa.</li>
      <li>Muchas apps (WhatsApp, Instagram dentro de su navegador, <strong>Claude</strong>, algunas versiones de ChatGPT y Gemini) abren los enlaces sin referencia. Por eso parte de lo que viene de IA o de chats cae aquí.</li>
      <li>Para saber exactamente de dónde viene un enlace que tú compartes, márcalo con <strong>?src=</strong>. ChatGPT ya marca sus enlaces solo (utm_source=chatgpt.com).</li>
      <li>Los navegadores solo entregan el <strong>dominio</strong> de procedencia (por ejemplo google.com), nunca la dirección completa ni lo que la persona buscó.</li>
    </ul></div></details>`;
    return html;
  };

  const dibujarFamDetalle = () => {
    const box = $("#famDetalle");
    if (!box) return;
    if (!estado.fam) { box.innerHTML = ""; return; }
    const agr = familias();
    const f = agr.familias.find((x) => x.familia === estado.fam);
    if (!f) { box.innerHTML = ""; return; }
    const entradas = ((datos.detalle && datos.detalle.origen_entradas) || []).filter((r) => O.clasificar(r).familia === f.familia);
    const porPagina = new Map();
    entradas.forEach((r) => {
      const g = porPagina.get(r.landing) || { landing: r.landing, sesiones: 0, intencion: 0 };
      g.sesiones += num(r.sesiones); g.intencion += num(r.intencion);
      porPagina.set(r.landing, g);
    });
    const paginas = Array.from(porPagina.values()).sort((a, b) => b.sesiones - a.sesiones).slice(0, 10);
    const segProm = f.interaccion ? f.seg_total / f.interaccion : 0;
    box.innerHTML = `<div class="card fam-detalle" style="--c:${colorCanal(f.canal)}">
      <div class="cab"><span class="sigla">${esc(f.sigla)}</span><h3>${esc(f.nombre)}</h3><span class="pill">${esc(nombreCanal(f.canal))}</span><span class="sp" style="flex:1"></span><button class="btn small ghost" type="button" data-cerrar-fam>Cerrar</button></div>
      <p class="note">${plural(f.sesiones, "visita", "visitas")} · ${plural(f.visitantes, "persona", "personas")} · ${fmtPct(f.interaccion, f.sesiones)} interactuó · tiempo promedio ${fmtSeg(segProm)} · ${fmt(f.vieron)} vieron productos · ${fmt(f.agregaron)} al carrito · ${fmt(f.wa)} WhatsApp · ${fmt(f.intencion)} con intención real</p>
      <h3 style="margin-top:16px">Cómo llegaron</h3>
      ${tabla(["Enlace o forma de llegada", "Entradas", "Interactuó", "Tiempo", "Vieron prod.", "Carrito", "WhatsApp", "Intención"], f.detalles.map((d) => `<tr>
        <td><strong>${esc(d.detalle)}</strong><span class="cod">${esc(d.crudos.slice(0, 4).join(" · "))}${d.crudos.length > 4 ? " …" : ""}</span></td>
        <td><strong>${fmt(d.sesiones)}</strong></td><td>${fmtPct(d.interaccion, d.sesiones)}</td><td>${fmtSeg(d.interaccion ? d.seg_total / d.interaccion : 0)}</td>
        <td>${fmt(d.vieron)}</td><td>${fmt(d.agregaron)}</td><td>${fmt(d.wa)}</td><td>${fmt(d.intencion)}</td></tr>`))}
      <div class="grid g2" style="margin-top:16px">
        <div><h3>Desde qué sitio o app</h3>${datos.detalle ? barras(f.refs.slice(0, 8).map(([lab, n]) => ({ lab: esc(lab), n, extra: fmtPct(n, f.sesiones) }))) : '<p class="vacio">Se activa con panel_detalle.</p>'}</div>
        <div><h3>A qué página llegaron</h3>${datos.detalle ? barras(paginas.map((p) => { const L = paginaLabel(p.landing); return { lab: esc(L.t), sub: esc(L.s), n: p.sesiones, extra: p.intencion ? `${fmt(p.intencion)} con intención` : fmtPct(p.sesiones, f.sesiones) }; })) : '<p class="vacio">Se activa con panel_detalle.</p>'}</div>
      </div>
    </div>`;
  };

  // ======================================================================
  // PRODUCTOS
  // ======================================================================
  const ORDENES = {
    vistas: (p) => num(p.vistas), seg_promedio: (p) => num(p.seg_promedio), agregados: (p) => num(p.agregados),
    conv: (p) => (num(p.vistas) >= 3 ? pctN(p.agregados, p.vistas) : -1), wa: (p) => num(p.wa), compartidos: (p) => num(p.compartidos), en_pedido: (p) => num(p.en_pedido),
  };
  const filasProductos = () => {
    const f = ORDENES[estado.ordenProd] || ORDENES.vistas;
    return productos().filter((p) => p.producto && (num(p.vistas) || num(p.agregados) || num(p.vistas_medidas)))
      .slice().sort((a, b) => f(b) - f(a) || num(b.vistas) - num(a.vistas));
  };
  const cuerpoProductos = () => filasProductos().slice(0, 80).map((p) => `<tr>
      <td><span class="prod-cell">${prodImg(p.producto)}<span><strong>${esc(prodNombre(p.producto))}</strong>${catalogo[p.producto] ? `<span class="sub">${esc(catalogo[p.producto].cat)}</span>` : '<span class="sub">ya no está en el catálogo</span>'}</span></span></td>
      <td><strong>${fmt(p.vistas)}</strong>${p.vistas_tienda != null ? `<span class="sub">${fmt(p.vistas_tienda)} tienda · ${fmt(p.vistas_pagina)} página</span>` : ""}</td>
      <td>${num(p.vistas_medidas) ? `${fmtSeg(p.seg_promedio)}<span class="sub">${plural(p.vistas_medidas, "medición", "mediciones")}</span>` : "—"}</td>
      <td>${fmt(p.agregados)}${num(p.unidades) ? `<span class="sub">${fmt(p.unidades)} u.</span>` : ""}</td>
      <td>${num(p.vistas) ? fmtPct(p.agregados, p.vistas) : "—"}</td>
      <td>${fmt(p.wa)}</td><td>${fmt(p.compartidos)}</td><td>${fmt(p.en_pedido)}</td></tr>`);

  const dibujarProductos = () => {
    const r = datos.resumen;
    const ps = productos().filter((p) => p.producto);
    let html = "";
    const top = (fn, filtro) => ps.filter(filtro || (() => true)).slice().sort((a, b) => fn(b) - fn(a))[0];
    const dest = [
      ["Más visto", top((p) => num(p.vistas)), (p) => `${fmt(p.vistas)} <small>visitas</small>`, (p) => num(p.vistas)],
      ["Más tiempo en su página", top((p) => num(p.seg_promedio), (p) => num(p.vistas_medidas) >= 3), (p) => `${fmtSeg(p.seg_promedio)} <small>promedio</small>`, (p) => num(p.seg_promedio)],
      ["Más agregado al carrito", top((p) => num(p.agregados)), (p) => `${fmt(p.agregados)} <small>carritos</small>`, (p) => num(p.agregados)],
      ["Mejor conversión", top((p) => pctN(p.agregados, p.vistas), (p) => num(p.vistas) >= 5 && num(p.agregados) > 0), (p) => `${fmtPct(p.agregados, p.vistas)} <small>de vistas a carrito</small>`, (p) => num(p.agregados)],
      ["Más compartido", top((p) => num(p.compartidos)), (p) => `${fmt(p.compartidos)} <small>veces</small>`, (p) => num(p.compartidos)],
    ].filter(([, p, , ok]) => p && ok(p) > 0);
    html += `<h2>Lo que más llama la atención <small>los productos que destacan en este período</small></h2>`;
    html += dest.length ? `<div class="grid destacados">${dest.map(([et, p, cifra]) => `<div class="card dest"><span class="et">${et}</span>${prodImg(p.producto, "")}<span class="nom">${esc(prodNombre(p.producto))}</span><span class="cifra">${cifra(p)}</span></div>`).join("")}</div>`
      : '<p class="vacio">Todavía nadie abrió un producto en este período.</p>';

    const cab = [["vistas", "Vistas"], ["seg_promedio", "Tiempo en su página"], ["agregados", "Carrito"], ["conv", "Vista → carrito"], ["wa", "WhatsApp"], ["compartidos", "Compartido"], ["en_pedido", "En pedido"]];
    html += `<h2>Todos los productos <small>toca un encabezado para ordenar · cada número cuenta visitas distintas</small></h2>
      <div class="tbl-wrap"><table id="tablaProductos"><thead><tr><th>Producto</th>${cab.map(([k, t]) => `<th><button type="button" class="th-sort${estado.ordenProd === k ? " on" : ""}" data-orden="${k}">${t}</button></th>`).join("")}</tr></thead>
      <tbody>${cuerpoProductos().join("") || '<tr><td colspan="8" style="text-align:center;color:var(--muted)">Sin datos en este período</td></tr>'}</tbody></table></div>
      <p class="note">«Tiempo en su página» se mide en la página propia de cada producto (boomart.pe/producto/…). Cuando lo abren como ventana dentro de la tienda, el tiempo todavía no se mide por producto.${datos.detalle ? "" : " Esta columna y «En pedido» se activan con panel_detalle."}</p>`;

    html += `<div class="grid g2" style="margin-top:6px">
      <div><h2>Qué buscan en la tienda <small>palabras escritas en el buscador</small></h2><div class="card">${barras((r.busquedas || []).map((b) => ({ lab: `«${esc(b.texto)}»`, n: b.veces })), { vacio: "Nadie usó el buscador en este período." })}</div></div>
      <div><h2>Categorías que abren <small>filtros usados en la tienda</small></h2><div class="card">${barras((r.categorias || []).map((b) => ({ lab: esc(catNombre(b.categoria)), n: b.veces })), { vacio: "Sin filtros usados en este período." })}</div></div>
    </div>`;
    html += `<section id="polosGustan"></section>`;
    return html;
  };

  // ======================================================================
  // QUÉ HACEN
  // ======================================================================
  const dibujarComportamiento = () => {
    const r = datos.resumen; const k = r.kpi || {}; const c = r.clases || {}; const t = r.tiempo || {};
    const tot = num(k.sesiones);
    let html = `<h2>Del interés a la compra <small>cuántas visitas llegan a cada paso</small></h2><div class="card">${embudo(r.embudo || {})}</div>`;

    const clases = [
      ["rebote", "Se fueron enseguida", "menos de 10 s y sin abrir ningún producto"],
      ["curioso", "Curiosos", "miraron un producto o se quedaron, pero no agregaron ni escribieron"],
      ["interesado", "Interesados", "abrieron 2 o más productos, compartieron o tocaron WhatsApp general"],
      ["intencion", "Intención real", "agregaron al carrito, iniciaron compra o escribieron por un producto"],
    ];
    html += `<h2>¿Curiosos o compradores? <small>cada visita cae en una sola categoría</small></h2><div class="grid clases">${clases.map(([key, tt, d]) => `
      <div class="card clase ${key}"><div class="t">${tt}</div><div class="v">${fmt(c[key])}<small>${fmtPct(c[key], tot)}</small></div><p>${d}.</p><div class="track"><div class="fill" style="width:${pctN(c[key], tot)}%"></div></div></div>`).join("")}</div>`;

    const tiempos = [["Menos de 10 segundos", t.menos10], ["10 a 30 segundos", t.de10a30], ["30 a 60 segundos", t.de30a60], ["1 a 3 minutos", t.de1a3], ["Más de 3 minutos", t.mas3]];
    const acc = ((datos.detalle && datos.detalle.acciones) || []).filter((a) => ACCIONES[a.tipo]);
    html += `<div class="grid g2">
      <div><h2>Cuánto tiempo se quedan <small>tiempo activo: no cuenta pestañas abiertas sin usar</small></h2><div class="card">${barras(tiempos.map(([l, v]) => ({ lab: l, n: v, extra: fmtPct(v, tot) })))}</div></div>
      <div><h2>Qué tocan <small>veces que pasó cada acción y en cuántas visitas</small></h2><div class="card">${datos.detalle
        ? barras(acc.map((a) => ({ lab: esc(ACCIONES[a.tipo]), n: a.veces, extra: `en ${plural(a.sesiones, "visita", "visitas")}` })), { vacio: "Sin acciones registradas." })
        : '<p class="vacio">Se activa con panel_detalle.</p>'}</div></div>
    </div>`;

    const wb = r.whatsapp_botones || [];
    html += `<h2>Botones de WhatsApp más usados <small>dónde estaba el botón que tocaron</small></h2><div class="card">${barras(wb.map((b) => ({ lab: esc(BOTONES[b.boton] || b.boton), n: b.clics, extra: `clics · ${plural(b.sesiones, "visita", "visitas")}` })), { vacio: "Sin clics a WhatsApp en este período." })}</div>`;

    const pg = (datos.detalle && datos.detalle.paginas) || [];
    html += `<h2>Páginas más vistas <small>cuántas veces se abrió cada página, cuánto tiempo y hasta dónde bajaron</small></h2>`;
    html += datos.detalle ? tabla(["Página", "Vistas", "Visitas", "Tiempo promedio", "Bajaron hasta"], pg.map((p) => {
      const L = paginaLabel(p.pagina);
      return `<tr><td><strong>${esc(L.t)}</strong>${L.s ? `<span class="sub">${esc(L.s)}</span>` : ""}</td><td><strong>${fmt(p.vistas)}</strong></td><td>${fmt(p.sesiones)}</td><td>${fmtSeg(p.seg_promedio)}</td><td>${p.scroll_promedio != null ? `${fmt(p.scroll_promedio)}% de la página` : "—"}</td></tr>`;
    })) : '<p class="vacio">Se activa con panel_detalle.</p>';

    const en = datos.entradas || [];
    html += `<h2>Por qué página entraron <small>la primera página de cada visita</small></h2>`;
    html += tabla(["Página o enlace de entrada", "Entradas", "Interactuó", "Tiempo", "Vieron prod.", "Carrito", "WhatsApp", "Intención"], en.map((x) => {
      const L = paginaLabel(x.landing);
      return `<tr><td><strong>${esc(L.t)}</strong>${L.s ? `<span class="sub">${esc(L.s)}</span>` : ""}</td><td><strong>${fmt(x.sesiones)}</strong></td><td>${fmtPct(x.interaccion, x.sesiones)}</td><td>${fmtSeg(x.seg_promedio)}</td><td>${fmt(x.vieron)}</td><td>${fmt(x.agregaron)}</td><td>${fmt(x.wa)}</td><td>${fmt(x.intencion)}</td></tr>`;
    }));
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
    let html = `<div class="grid kpis" style="margin-top:0">
      ${kpi(fmt(k.nuevos), "Visitantes nuevos", "primera vez en la web")}
      ${kpi(fmt(recurrentes), "Ya habían venido", `${fmtPct(recurrentes, k.visitantes)} de las personas`)}
      ${kpi(fmtPct(disp.movil, dtot), "Desde el celular", `${fmtPct(disp.pc, dtot)} computadora · ${fmtPct(disp.tablet, dtot)} tablet`)}
      ${kpi(pa[0] ? esc(paisNombre(pa[0].pais)) : "—", "País principal", pa[0] ? `${fmtPct(pa[0].sesiones, pa.reduce((s, x) => s + num(x.sesiones), 0))} de las visitas` : "")}
    </div>`;

    // Mapa de calor
    const dh = (datos.detalle && datos.detalle.dia_hora) || [];
    html += `<h2>Cuándo entran <small>día de la semana y hora de Lima · más oscuro = más entradas</small></h2><div class="card">`;
    if (datos.detalle && dh.length) {
      const m = {}; dh.forEach((x) => { m[`${x.dow}-${x.hora}`] = x; });
      const max = Math.max(1, ...dh.map((x) => num(x.sesiones)));
      let g = `<div class="heat" role="img" aria-label="Entradas por día de la semana y hora"><span></span>${Array.from({ length: 24 }, (_, h) => `<span class="h">${h % 3 === 0 ? h : ""}</span>`).join("")}`;
      for (let d = 1; d <= 7; d += 1) {
        g += `<span class="d">${DIAS[d]}</span>`;
        for (let h = 0; h < 24; h += 1) {
          const x = m[`${d}-${h}`]; const v = x ? num(x.sesiones) : 0;
          const color = v ? RAMPA[Math.min(RAMPA.length - 1, Math.floor((v / max) * RAMPA.length - 0.0001))] : "";
          g += `<span class="c"${color ? ` style="background:${color}"` : ""} data-tip="<strong>${DIAS_LARGO[d]} ${h}:00</strong><br>${plural(v, "entrada", "entradas")}${x && x.intencion ? `<br>${fmt(x.intencion)} con intención real` : ""}"></span>`;
        }
      }
      g += `</div><div class="escala">Menos ${RAMPA.map((c) => `<i style="background:${c}"></i>`).join("")} Más</div>`;
      html += g;
    } else {
      const horas = {}; (r.horas || []).forEach((x) => { horas[x.hora] = num(x.sesiones); });
      html += columnas(Array.from({ length: 24 }, (_, h) => ({ x: String(h), titulo: `${h}:00 a ${h + 1}:00`, v: horas[h] || 0, r: 0 })));
    }
    html += `</div>`;

    // Países
    const ptot = pa.reduce((a, x) => a + num(x.sesiones), 0);
    html += `<h2>¿De dónde nos ven? <small>todos los países, aunque «Solo Perú» esté marcado</small></h2>`;
    html += tabla(["País", "Entradas", "% del total", "Interactuó", "Interesados", "Intención", "Tiempo"], pa.map((x) => {
      const aprox = num(x.exactas) < num(x.sesiones);
      return `<tr><td><strong>${esc(paisNombre(x.pais))}</strong>${aprox ? `<span class="sub">${x.pais ? `${fmt(num(x.sesiones) - num(x.exactas))} estimadas por zona horaria (≈)` : "zona horaria no reconocida"}</span>` : ""}</td>
        <td><strong>${fmt(x.sesiones)}</strong></td><td>${fmtPct(x.sesiones, ptot)}</td><td>${fmtPct(x.interaccion, x.sesiones)}</td><td>${fmt(x.interesados)}</td><td>${fmt(x.intencion)}</td><td>${fmtSeg(x.seg_promedio)}</td></tr>`;
    }));
    html += `<p class="note">Si un país tiene muchas entradas y casi nadie interactuó, suelen ser robots (de Meta o Google), no personas.</p>`;

    // Perú por región
    const lug = (r.lugares || []).filter((l) => l.pais === "PE");
    const reg = new Map();
    lug.forEach((l) => {
      const key = regionLabel(l.region);
      const g = reg.get(key) || { region: key, sesiones: 0, interaccion: 0, intencion: 0, ciudades: new Map() };
      g.sesiones += num(l.sesiones); g.interaccion += num(l.interaccion); g.intencion += num(l.intencion);
      if (l.ciudad) g.ciudades.set(l.ciudad, (g.ciudades.get(l.ciudad) || 0) + num(l.sesiones));
      reg.set(key, g);
    });
    const regiones = Array.from(reg.values()).sort((a, b) => b.sesiones - a.sesiones);
    html += `<div class="grid g2">
      <div><h2>Perú por región <small>según la IP; en celulares suele salir Lima aunque estén en provincia</small></h2><div class="card">${barras(regiones.slice(0, 12).map((g) => ({
        lab: esc(g.region), sub: esc(Array.from(g.ciudades.entries()).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c, n]) => `${c} ${n}`).join(" · ")),
        n: g.sesiones, extra: g.intencion ? `${fmt(g.intencion)} con intención` : "",
      })), { vacio: "Todavía sin visitas de Perú con región." })}</div></div>
      <div><h2>Equipo <small>desde qué tipo de dispositivo entran</small></h2><div class="card">${barras(Object.entries(disp).sort((a, b) => b[1] - a[1]).map(([n, v]) => ({
        lab: n === "movil" ? "Celular" : n === "pc" ? "Computadora" : n === "tablet" ? "Tablet" : "Sin dato", n: v, extra: fmtPct(v, dtot),
      })))}</div></div>
    </div>`;
    return html;
  };

  // ======================================================================
  // CÓMO SE MIDE
  // ======================================================================
  const dibujarAyuda = () => {
    const r = datos.resumen;
    return `<h2>Cómo se calcula cada número</h2><div class="card ayuda"><ul>
      <li><strong>Visita (entrada)</strong>: cada sesión. Termina tras 30 minutos sin actividad. <strong>Persona distinta</strong>: código anónimo del navegador (no sabemos quién es).</li>
      <li><strong>Interactuó / persona real</strong>: tocó, deslizó o escribió algo. Los robots casi nunca lo hacen.</li>
      <li><strong>Tiempo</strong>: solo cuenta mientras la pestaña está visible y la persona la usa; deja de contar tras 30 s sin tocar nada.</li>
      <li><strong>Intención real</strong>: agregó al carrito, inició la compra, envió el pedido o escribió por WhatsApp desde un producto.</li>
      <li><strong>Origen</strong>: se toma del primer contacto de la visita. Primero cuenta la marca del enlace (?src= o utm_source); si no hay, el sitio de procedencia que entrega el navegador; si tampoco, «Directo».</li>
      <li><strong>Asistentes de IA</strong>: ChatGPT se reconoce por su marca en los enlaces. Claude, Gemini, Perplexity, Copilot y otros, por su dominio cuando el navegador lo informa.</li>
      <li><strong>Comparación</strong>: contra el período anterior de igual duración. Si el período incluye hoy, se compara hasta la misma hora.</li>
      <li><strong>Desde Perú</strong>: por el país de la IP; si no existe, por la zona horaria del equipo. Las visitas de otros países se ven en «Quiénes y cuándo».</li>
      <li>Estos números no coinciden exactamente con Google Analytics: cada sistema filtra robots y cuenta sesiones a su manera. Aquí importa el comportamiento (carritos, clics, tiempo).</li>
      <li>No se guardan nombres, correos, teléfonos ni IP; solo códigos aleatorios del navegador.</li>
    </ul></div>
    <h2>Desde cuándo hay datos</h2><div class="card"><p style="margin:0">${r.desde_datos ? `Medición propia desde <strong>${esc(fechaHora(r.desde_datos))}</strong> (hora de Lima).` : "Todavía no hay visitas guardadas."} ${r.geo_desde ? `El país exacto por IP se guarda desde ${esc(fechaHora(r.geo_desde))}.` : ""}</p></div>
    <h2>Tus propias visitas</h2><div class="card">
      <label class="switch" style="color:var(--text)"><input type="checkbox" id="chkExcluir"> No contar mis visitas desde este dispositivo</label>
      <p class="note">Para tu celular u otro equipo, abre una vez <strong>boomart.pe/?excluir=1</strong> (y <strong>?excluir=0</strong> para volver a contar).</p>
      <p class="note">Ubicación por IP: <a href="https://db-ip.com" target="_blank" rel="noopener">IP Geolocation by DB-IP</a> (licencia CC BY 4.0). La IP no se guarda.</p>
    </div>`;
  };

  // ======================================================================
  // Orquestación
  // ======================================================================
  const DIBUJOS = { resumen: dibujarResumen, origen: dibujarOrigen, productos: dibujarProductos, comportamiento: dibujarComportamiento, audiencia: dibujarAudiencia, ayuda: dibujarAyuda };
  const sucio = new Set();

  const argsActuales = () => ({ p_desde: estado.rango.desde, p_hasta: estado.rango.hasta, p_solo_peru: $("#chkPeru").checked });
  const cargarModulos = (tab) => {
    const args = argsActuales();
    if (tab === "origen" && !estado.modulos.has("chatgpt") && $("#visitasChatgpt") && window.BoomartVisitasChatgpt) {
      estado.modulos.add("chatgpt"); window.BoomartVisitasChatgpt(sb, args, $("#visitasChatgpt"), paginaLabel);
    }
    if (tab === "productos" && !estado.modulos.has("polos") && $("#polosGustan") && window.BoomartPolosGustan) {
      estado.modulos.add("polos"); window.BoomartPolosGustan(sb, args, $("#polosGustan"));
    }
    if (tab === "recorridos" && !estado.modulos.has("recorridos") && window.BoomartRecorridos) {
      estado.modulos.add("recorridos"); window.BoomartRecorridos(sb, args, $("#recorridos"), prodNombre);
    }
  };

  const dibujarTab = (tab) => {
    const sec = $(`[data-vista="${tab}"]`);
    if (!sec || !datos) return;
    if (DIBUJOS[tab] && sucio.has(tab)) {
      sec.innerHTML = DIBUJOS[tab]();
      sucio.delete(tab);
      if (tab === "origen") { estado.modulos.delete("chatgpt"); dibujarFamDetalle(); }
      if (tab === "productos") estado.modulos.delete("polos");
      if (tab === "ayuda") {
        const chk = $("#chkExcluir");
        chk.checked = (() => { try { return localStorage.getItem(K_EXC) === "1"; } catch (e) { return false; } })();
        chk.addEventListener("change", (ev) => exclSet(ev.target.checked));
      }
    }
    cargarModulos(tab);
  };
  const dibujarTodo = () => {
    Object.keys(DIBUJOS).forEach((t) => sucio.add(t));
    dibujarTab(estado.tab);
  };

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

  // Clics dentro del contenido (delegados).
  document.addEventListener("click", (ev) => {
    const ir = ev.target.closest("[data-ir-fam]");
    if (ir) { estado.fam = ir.getAttribute("data-ir-fam"); sucio.add("origen"); irTab("origen"); const d = $("#famDetalle"); if (d) d.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    const card = ev.target.closest(".fam-card");
    if (card) {
      const f = card.getAttribute("data-fam");
      estado.fam = estado.fam === f ? null : f;
      $$(".fam-card").forEach((c) => c.classList.toggle("on", c.getAttribute("data-fam") === estado.fam));
      dibujarFamDetalle();
      if (estado.fam) $("#famDetalle").scrollIntoView({ behavior: "smooth", block: "nearest" });
      return;
    }
    if (ev.target.closest("[data-cerrar-fam]")) { estado.fam = null; $$(".fam-card").forEach((c) => c.classList.remove("on")); dibujarFamDetalle(); return; }
    const ord = ev.target.closest("[data-orden]");
    if (ord) {
      estado.ordenProd = ord.getAttribute("data-orden");
      $$("#tablaProductos .th-sort").forEach((b) => b.classList.toggle("on", b === ord));
      $("#tablaProductos tbody").innerHTML = cuerpoProductos().join("");
    }
  });
  document.addEventListener("keydown", (ev) => {
    if ((ev.key === "Enter" || ev.key === " ") && ev.target.closest && ev.target.closest("[data-ir-fam]")) { ev.preventDefault(); ev.target.click(); }
  });

  // ---------- Carga de datos ----------
  let cargando = false;
  const rpc = async (nombre, args) => {
    try { return await sb.rpc(nombre, args); } catch (error) { return { error }; }
  };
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
      const [resumen, entradas, detalle, prevRes, prevDet] = await Promise.all([
        rpc("panel_resumen", a), rpc("panel_entradas", a), rpc("panel_detalle", a),
        b ? rpc("panel_resumen", b) : null, b ? rpc("panel_detalle", b) : null,
      ]);
      if (resumen.error) {
        if (String(resumen.error.message || "").includes("No autorizado")) { mostrarSinAcceso(); return; }
        throw resumen.error;
      }
      datos = {
        resumen: resumen.data || {},
        entradas: entradas && !entradas.error ? entradas.data || [] : [],
        detalle: detalle && !detalle.error ? detalle.data : null,
        prev: prevRes && !prevRes.error ? { resumen: prevRes.data || {}, detalle: prevDet && !prevDet.error ? prevDet.data : null } : null,
      };
      estado.modulos.clear();
      dibujarTodo();
      const ahora = new Date().toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", timeZone: "America/Lima" });
      st.textContent = `${R.etiqueta}${R.comp ? ` · comparado con ${R.comp}` : ""} · actualizado a las ${ahora} (hora de Lima)`;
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
    if (!vistas.panel.hidden && estado.rango.incluyeHoy && document.visibilityState === "visible") cargar();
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

  window.PanelBoomart = { generarHallazgos: () => (datos ? generarHallazgos() : []), estado }; // solo para pruebas locales
})();
