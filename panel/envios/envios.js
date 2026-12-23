/* Envíos BoomArt (boomart.pe/panel/envios/) — Adrián, 2026-12-16.
 * Mónica ve qué falta despachar (InDrive/Yango, Shalom, Olva) y lo marca como enviado desde su iPhone.
 * Para marcarlo TIENE que leer la clave de 4 dígitos impresa en el rótulo del paquete (la web nunca la
 * muestra): si el paquete es de otro pedido o ya salió, la web la detiene. Shalom/Olva piden guía y foto
 * del voucher. Todo pasa por funciones de Supabase con permisos (envios_*); Studio recoge lo despachado.
 */
(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const cfg = window.BOOMART_SUPABASE;
  const sb = window.supabase.createClient(cfg.url, cfg.publishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  const BUCKET = "envios-vouchers";
  const CANAL = {
    indrive: { grupo: "local", nombre: "InDrive", largo: "Envío local por InDrive" },
    yango: { grupo: "local", nombre: "Yango", largo: "Envío local por Yango" },
    local: { grupo: "local", nombre: "Local", largo: "Envío local (Lima)" },
    shalom: { grupo: "shalom", nombre: "Shalom", largo: "Agencia Shalom (provincia)" },
    olva: { grupo: "olva", nombre: "Olva", largo: "Agencia Olva (provincia)" }
  };
  const GRUPOS = [
    { id: "local", titulo: "LOCAL · INDRIVE / YANGO" },
    { id: "shalom", titulo: "SHALOM" },
    { id: "olva", titulo: "OLVA" }
  ];
  let cobros = [], nuevos = [];
  // ?vista=envios|cobros (accesos desde Venta BA, 19-dic-2026) abre directo esa pestaña.
  const vistaUrl = new URLSearchParams(location.search).get("vista");
  let vista = ["inicio", "envios", "cobros"].includes(vistaUrl) ? vistaUrl : localStorage.getItem("envios_vista") || "inicio";
  let data = { envios: [] }, tab = localStorage.getItem("envios_tab") || "local", busy = false, timer = null;

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const show = (id) => ["loading", "login", "denied", "app"].forEach((x) => ($("#" + x).hidden = x !== id));
  const limaDate = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(d);
  const fmtWhen = (iso) => iso ? new Intl.DateTimeFormat("es-PE", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Lima" }).format(new Date(iso)) : "";
  const quien = (e) => (e.recibe_otro && e.recibe_nombre) ? e.recibe_nombre : e.cliente_nombre;
  const telRecibe = (e) => (e.recibe_otro && e.recibe_telefono) ? e.recibe_telefono : e.cliente_telefono;
  const prodTxt = (e) => (e.productos || []).map((p) => (p.cantidad > 1 ? `${p.cantidad} × ` : "") + (p.nombre || "Producto")).join(" + ") || "Pedido BoomArt";
  const grupo = (e) => (CANAL[e.canal] || CANAL.local).grupo;
  const telLink = (t, pais) => { const d = String(t || "").replace(/\D/g, ""); if (!d) return ""; return (d.length === 9 ? (pais || "51") : "") + d; };

  // ------------------------------------------------------------------ acceso (usuario y contraseña)
  // El usuario se escribe como «monica»; por dentro es una cuenta interna del equipo. La sesión queda guardada
  // en el teléfono, así que solo se pide una vez (también dentro del ícono de inicio).
  const clean = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  const emailDe = (u) => (u.includes("@") ? u : u + "@envios.boomart.pe");
  const savedUser = localStorage.getItem("envios_usuario");
  if (savedUser) $("#usuario").value = savedUser;
  $("#loginForm").onsubmit = async (ev) => {
    ev.preventDefault();
    const u = clean($("#usuario").value), pass = $("#contrasena").value;
    if (!u || !pass) return;
    const btn = $("#loginForm button"); btn.disabled = true;
    msg("Entrando…");
    const r = await sb.auth.signInWithPassword({ email: emailDe(u), password: pass });
    btn.disabled = false;
    if (r.error) { msg(/rate|too many/i.test(r.error.message) ? "Demasiados intentos. Espera un minuto." : "Usuario o contraseña incorrectos.", true); return; }
    localStorage.setItem("envios_usuario", u);
    msg("");
  };
  function msg(t, err) { const m = $("#loginMsg"); m.textContent = t; m.classList.toggle("err", !!err); }
  const salir = async () => { await sb.auth.signOut(); location.reload(); };
  $("#logout").onclick = salir; $("#deniedOut").onclick = salir;

  sb.auth.onAuthStateChange((evt, s) => { if (evt === "SIGNED_IN" && s) enter(); if (evt === "SIGNED_OUT") show("login"); });
  sb.auth.getSession().then((x) => (x.data.session ? enter() : show("login"))).catch(() => show("login"));

  let entered = false;
  async function enter() {
    if (entered) return;
    try {
      await load();
    } catch (e) {
      if (String(e.message || "").includes("No autorizado")) { show("denied"); $("#logout").hidden = false; return; }
      show("app"); $("#syncNote").textContent = "No se pudo cargar: " + e.message; $("#syncNote").classList.add("warn");
    }
    entered = true;
    $("#logout").hidden = false;
    show("app");
    installTip();
    clearInterval(timer);
    timer = setInterval(() => { if (document.visibilityState === "visible" && $("#sheet").hidden && !document.activeElement?.dataset?.retiro) load().catch(() => {}); }, 60000);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && $("#sheet").hidden && !document.activeElement?.dataset?.retiro) load().catch(() => {}); });
  }

  function installTip() {
    const standalone = window.navigator.standalone || matchMedia("(display-mode: standalone)").matches;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (ios && !standalone && !localStorage.getItem("envios_tip_ok")) $("#installTip").hidden = false;
    $("#installClose").onclick = () => { localStorage.setItem("envios_tip_ok", "1"); $("#installTip").hidden = true; };
  }

  // ------------------------------------------------------------------ datos
  let retiro = {};          // claves de retiro guardadas, por número de venta
  const borradores = {};    // lo escrito y todavía sin guardar (la lista se repinta sola)
  async function load() {
    const [r, rc, rn, rk] = await Promise.all([
      sb.rpc("envios_lista", { p_dias: 30 }), sb.rpc("envios_cobros"), sb.rpc("envios_nuevos", { p_dias: 3 }),
      sb.rpc("envios_retiro_lista")]);
    retiro = rk.error ? retiro : (rk.data || {});
    if (r.error) throw r.error;
    data = r.data || { envios: [] };
    cobros = rc.error ? [] : (rc.data || []);
    nuevos = rn.error ? [] : (rn.data || []);
    $("#who").textContent = data.quien ? "Hola, " + data.quien : "";
    render();
    renderInicio();
    renderCobros();
    mostrarVista();
  }

  const diaTxt = (f) => new Intl.DateTimeFormat("es-PE", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(f + "T12:00:00Z"));
  function urgency(e) {
    const f = (e.fecha_prometida || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return { orden: 3, cls: "", txt: "Sin fecha de entrega acordada" };
    const hoy = limaDate(new Date());
    const man = limaDate(new Date(Date.now() + 864e5));
    if (f < hoy) return { orden: 0, cls: "late", txt: "ATRASADO · era para el " + diaTxt(f) };
    if (f === hoy) return { orden: 1, cls: "today", txt: "ENTREGAR HOY" };
    if (f === man) return { orden: 2, cls: "soon", txt: "Entregar mañana · " + diaTxt(f) };
    return { orden: 2.5, cls: "", txt: "Entregar el " + diaTxt(f) };
  }

  function render() {
    const envios = data.envios || [];
    const pend = envios.filter((e) => !e.enviado);
    const locales = pend.filter((e) => grupo(e) === "local");
    const agencias = pend.filter((e) => grupo(e) !== "local");
    const done = envios.filter((e) => e.enviado && e.despacho).sort((a, b) => String(b.enviado_en).localeCompare(String(a.enviado_en)));
    $("#countLocal").textContent = locales.length;
    $("#countAgencia").textContent = agencias.length;
    $("#countDone").textContent = done.length;
    document.querySelectorAll(".tabs button").forEach((x) => x.setAttribute("aria-selected", String(x.dataset.tab === tab)));
    const sync = data.sincronizado_en ? new Date(data.sincronizado_en) : null;
    const note = $("#syncNote");
    const viejo = sync && (Date.now() - sync.getTime()) > 45 * 60e3;
    note.classList.toggle("warn", !!viejo);
    note.textContent = !sync ? "Aún no hay envíos cargados desde Studio."
      : viejo ? "Studio no se actualiza desde " + fmtWhen(sync) + ". Lo nuevo aparecerá cuando lo enciendan."
      : "Actualizado " + fmtWhen(new Date());
    const list = $("#list");
    // Orden: fecha acordada (lo más antiguo primero; vencidos arriba), sin fecha al final.
    const porFecha = (a, b) => (a.fecha_prometida || "9999").localeCompare(b.fecha_prometida || "9999") || String(a.nv).localeCompare(String(b.nv));
    if (tab === "done") {
      list.innerHTML = done.length ? done.map(cardDone).join("") : '<p class="empty">Aún no despachaste nada en los últimos 7 días.</p>';
      list.querySelectorAll("[data-voucher]").forEach(loadVoucher);
      return;
    }
    const base = (tab === "agencia" ? agencias : locales).slice().sort(porFecha);
    pintarFiltros(base);
    const items = base.filter((e) => pasaFiltro(e, filtroFecha));
    const nombre = tab === "agencia" ? "por agencia" : "locales";
    list.innerHTML = items.length ? items.map(cardPend).join("")
      : (base.length ? `<p class="empty">No hay envíos ${nombre} ${textoFiltro(filtroFecha)}.<br><button class="link" id="verTodos" type="button">Ver todos</button></p>`
                     : `<p class="empty">No hay envíos ${nombre} pendientes. 🎉</p>`);
    const vt = $("#verTodos"); if (vt) vt.onclick = () => ponerFiltro("todos");
  }

  // ------------------------------------------------------------------ filtro por fecha de entrega
  // Orden: atrasados (lo más antiguo primero), hoy, mañana y luego por fecha; sin fecha al final.
  let filtroFecha = localStorage.getItem("envios_filtro") || "todos";
  if (filtroFecha.startsWith("fecha:")) filtroFecha = "todos";  // una fecha elegida no se recuerda al volver
  const hoyStr = () => limaDate(new Date());
  const masDias = (n) => limaDate(new Date(Date.now() + n * 864e5));
  function pasaFiltro(e, f) {
    const d = (e.fecha_prometida || "").slice(0, 10), hoy = hoyStr();
    if (f === "todos") return true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return f === "sinfecha";
    if (f === "atrasados") return d < hoy;
    if (f === "hoy") return d <= hoy;   // lo de hoy + lo atrasado: todo hay que enviarlo hoy
    if (f === "urgente") return d <= hoy;
    if (f === "manana") return d === masDias(1);
    if (f === "semana") return d >= hoy && d <= masDias(6);
    if (f.startsWith("fecha:")) return d === f.slice(6);
    return true;
  }
  function textoFiltro(f) {
    return { atrasados: "atrasados", hoy: "para hoy", urgente: "para hoy ni atrasados", manana: "para mañana",
             semana: "para esta semana", sinfecha: "sin fecha" }[f]
      || (f.startsWith("fecha:") ? "para el " + diaTxt(f.slice(6)) : "");
  }
  function ponerFiltro(f) {
    filtroFecha = f; localStorage.setItem("envios_filtro", f); render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function pintarFiltros(base) {
    const box = $("#dateChips"); if (!box) return;
    box.hidden = tab === "done";
    const n = (f) => base.filter((e) => pasaFiltro(e, f)).length;
    const elegido = filtroFecha.startsWith("fecha:") ? filtroFecha.slice(6) : "";
    const chip = (f, txt, cls = "") => `<button type="button" class="chip ${cls} ${filtroFecha === f ? "on" : ""}" data-filtro="${f}">${txt} <span>${n(f)}</span></button>`;
    box.innerHTML = chip("hoy", "📦 Para hoy", "hoy")
      + (n("atrasados") ? chip("atrasados", "⚠ Atrasados", "late") : "")
      + chip("manana", "Mañana") + chip("semana", "Esta semana") + chip("todos", "Todos")
      + `<label class="chip fecha ${elegido ? "on" : ""}">📅 ${elegido ? esc(diaTxt(elegido)) + " <span>" + n(filtroFecha) + "</span>" : "Elegir fecha"}
           <input type="date" id="fechaElegida" value="${esc(elegido)}"></label>`;
    box.querySelectorAll("[data-filtro]").forEach((b) => b.onclick = () => ponerFiltro(b.dataset.filtro));
    $("#fechaElegida").onchange = (ev) => ponerFiltro(ev.target.value ? "fecha:" + ev.target.value : "todos");
  }

  function thumb(e) {
    const p = (e.productos || []).find((x) => x.foto);
    return p ? `<img class="thumb" src="${esc(p.foto)}" alt="" loading="lazy">` : '<div class="thumb" aria-hidden="true">📦</div>';
  }

  function destino(e) {
    if (e.canal === "shalom" || e.canal === "olva") {
      const lugar = [e.departamento, e.provincia, e.distrito].filter(Boolean).join(" / ");
      return `<div class="dest"><b>${esc(e.agencia || "Agencia por confirmar")}</b>${lugar ? `<small>${esc(lugar)}</small>` : ""}${e.agencia_direccion ? `<small>${esc(e.agencia_direccion)}</small>` : ""}</div>`;
    }
    const maps = e.direccion ? `https://maps.apple.com/?q=${encodeURIComponent(e.direccion + ", Lima, Perú")}` : "";
    const indrive = e.direccion && e.canal !== "yango"
      ? `<button class="indrive" type="button" data-indrive="${esc(e.direccion)}">🛵 Pedir InDrive <small>copia la dirección y abre la app</small></button>` : "";
    return `<div class="dest"><b>${esc(e.direccion || "Dirección por confirmar")}</b>${maps ? `<small><a href="${maps}" target="_blank" rel="noopener">Ver en el mapa</a></small>` : ""}</div>${indrive}`;
  }

  function contacto(e) {
    const tel = telLink(telRecibe(e), e.cliente_pais);
    if (!tel) return '<div class="meta">Sin número registrado</div>';
    const nombre = (quien(e) || "").split(" ")[0];
    const texto = `Hola ${nombre}`.trim(); // mensaje corto (Adrián, 22-dic-2026)
    return `<a class="wa" href="https://wa.me/${tel}?text=${encodeURIComponent(texto)}" target="_blank" rel="noopener">
        <span aria-hidden="true">💬</span> WhatsApp · ${esc(telRecibe(e))}</a>`;
  }

  function datosCliente(e) {
    const partes = [];
    if (e.recibe_otro) partes.push(`Compra: ${esc(e.cliente_nombre)}`);
    const doc = e.recibe_otro ? (e.recibe_documento ? `${esc(e.recibe_doc_tipo || "DNI")} ${esc(e.recibe_documento)}` : "") : "";
    if (doc) partes.push(doc);
    const tel = telRecibe(e); if (tel) partes.push("Cel. " + esc(tel));
    if (e.cliente_usuario) partes.push(esc(e.cliente_usuario));
    if (e.cliente_correo) partes.push(esc(e.cliente_correo));
    return partes.length ? `<div class="meta">${partes.join(" · ")}</div>` : "";
  }

  // Mismo producto en varios pedidos (p. ej. tres visores Cyclops): no bloquea, solo avisa para revisar a quién va cada uno.
  const normProd = (t) => clean(t).replace(/\s+/g, " ");
  function repetidos(e) {
    const mios = new Set((e.productos || []).map((p) => normProd(p.nombre)).filter(Boolean));
    return (data.envios || []).filter((o) => o.nv !== e.nv && (!o.enviado || o.despacho)
      && (o.productos || []).some((p) => mios.has(normProd(p.nombre))));
  }
  function avisoRepetido(e, largo) {
    const otros = repetidos(e);
    if (!otros.length) return "";
    const lista = otros.map((o) => `<li><b>${esc(quien(o))}</b> · ${esc((CANAL[o.canal] || CANAL.local).nombre)}`
      + (o.enviado ? ` · <b>ya enviado ${esc(fmtWhen(o.enviado_en))}</b>` : " · pendiente") + "</li>").join("");
    const prod = esc((e.productos || [])[0] ? e.productos[0].nombre : "este producto");
    return largo
      ? `<div class="warnline repe">⚠ Ojo: «${prod}» está en ${otros.length + 1} pedidos. Verifica que este paquete es el de <b>${esc(quien(e))}</b> y que no se haya enviado ya.<ul>${lista}</ul></div>`
      : `<div class="warnline repe">⚠ «${prod}» se repite en ${otros.length + 1} pedidos: revisa a quién va cada uno.</div>`;
  }

  // Montos (de la venta en Studio): total, pagado, saldo y precio por producto.
  const soles = (n) => "S/ " + Number(n || 0).toFixed(2);
  const tieneMontos = (e) => e.total !== null && e.total !== undefined;
  function montos(e) {
    if (!tieneMontos(e)) return "";
    const saldo = Number(e.saldo || 0);
    return saldo > 0.009
      ? `<div class="money debe"><span>Total <b>${soles(e.total)}</b></span><span>Pagó <b>${soles(e.pagado)}</b></span><span class="falta">Falta <b>${soles(saldo)}</b></span></div>`
      : `<div class="money ok"><span>✅ Pagado completo</span><span>Total <b>${soles(e.total)}</b></span></div>`;
  }
  function detalleProductos(e) {
    const vp = e.venta_productos || [];
    if (!vp.length) return "";
    const filas = vp.map((p) => `<tr><td>${p.cantidad > 1 ? esc(p.cantidad) + " × " : ""}${esc(p.nombre)}</td>`
      + `<td class="num">${p.cantidad > 1 ? soles(p.precio) + " c/u · " : ""}${soles(p.subtotal ?? p.precio)}</td></tr>`).join("");
    return `<table class="prods">${filas}<tr class="tot"><td>Total</td><td class="num">${soles(e.total)}</td></tr>`
      + `<tr><td>Pagó</td><td class="num">${soles(e.pagado)}</td></tr>`
      + `<tr class="${Number(e.saldo || 0) > 0.009 ? "falta" : ""}"><td>Falta pagar</td><td class="num">${soles(e.saldo)}</td></tr></table>`;
  }

  // Clave con la que el cliente recoge en la agencia. No es la clave interna del rótulo.
  function claveRetiro(e) {
    if (grupo(e) === "local") return "";
    const guardada = retiro[e.nv] || "", valor = borradores[e.nv] ?? guardada;
    const agencia = (CANAL[e.canal] || CANAL.local).nombre;
    return `<div class="retiro">
      <label for="retiro-${esc(e.nv)}">🔑 Clave para recoger en ${esc(agencia)}</label>
      <div class="retiro-fila"><input id="retiro-${esc(e.nv)}" data-retiro="${esc(e.nv)}" value="${esc(valor)}" maxlength="20" inputmode="numeric" autocomplete="off" placeholder="Escríbela aquí">
        <button type="button" data-retiro-guardar="${esc(e.nv)}">Guardar</button></div>
      ${guardada ? `<button class="retiro-wa" type="button" data-retiro-wa="${esc(e.nv)}">💬 Enviar clave por WhatsApp</button>` : ""}
    </div>`;
  }

  async function guardarRetiro(nv) {
    const clave = ($(`[data-retiro="${nv}"]`).value || "").trim();
    if (clave && !/^[A-Za-z0-9-]{3,20}$/.test(clave)) return toast("La clave debe tener de 3 a 20 letras o números.");
    const e = (data.envios || []).find((x) => x.nv === nv);
    const otro = clave && (data.envios || []).find((x) => x.nv !== nv && retiro[x.nv] === clave && x.cliente_telefono !== e.cliente_telefono);
    if (otro && !confirm(`La clave ${clave} ya la tiene ${quien(otro)} (${otro.nv}). ¿Usarla también aquí?`)) return;
    const r = await sb.rpc("envios_retiro_guardar", { p_nv: nv, p_clave: clave });
    if (r.error) return toast("No se guardó: " + r.error.message);
    if (clave) retiro[nv] = clave; else delete retiro[nv];
    delete borradores[nv];
    render();
    toast(clave ? "Clave guardada ✓" : "Clave borrada");
  }

  // Abre WhatsApp con el mensaje listo; lo envía Mónica.
  function enviarRetiro(nv) {
    const e = (data.envios || []).find((x) => x.nv === nv), clave = retiro[nv];
    if (!e || !clave) return;
    if (borradores[nv] !== undefined && borradores[nv].trim() !== clave) return toast("Primero toca «Guardar».");
    const tel = telLink(e.cliente_telefono, e.cliente_pais);
    if (!tel) return toast("Este cliente no tiene número registrado.");
    const saldo = Number(e.saldo || 0);
    const pregunta = tieneMontos(e) && saldo <= 0.009 ? ""
      : (saldo > 0.009 ? `Studio todavía muestra que falta ${soles(saldo)}.\n\n` : "") + "¿Ya verificaste que el cliente pagó?";
    if (pregunta && !confirm(pregunta)) return;
    const agencia = (CANAL[e.canal] || CANAL.local).nombre;
    const texto = `Hola ${(e.cliente_nombre || "").split(" ")[0]}, tu pedido de BoomArt va por ${agencia}`
      + (e.agencia ? ` (${e.agencia.replace(/^✈ POR AVIÓN · /, "")})` : "")
      + `.\nTu clave para recogerlo es: *${clave}*\nLleva tu documento y no compartas la clave con nadie.`;
    window.open(`https://wa.me/${tel}?text=${encodeURIComponent(texto)}`, "_blank", "noopener");
  }

  function cardPend(e) {
    const u = urgency(e), c = CANAL[e.canal] || CANAL.local;
    const taller = e.produccion && !/listo|entregado/i.test(e.produccion);
    return `<article class="card ${grupo(e)}">
      <div class="when ${u.cls}">${esc(u.txt)}</div>
      <div class="card-top">${thumb(e)}<div>
        <div class="to">${esc(quien(e))}</div>
        <div class="prod">${esc(prodTxt(e))}</div>
        <div class="buyer">${esc(e.nv)}${grupo(e) !== "local" ? " · " + esc(c.nombre) : ""}${taller ? " · <b>aún en taller</b>" : ""}</div>
      </div></div>
      ${montos(e)}
      ${avisoRepetido(e, false)}
      ${contacto(e)}
      ${destino(e)}
      ${e.cobrar_envio_antes ? '<div class="warnline">⚠ Agente Olva: cobra el envío al cliente ANTES de salir.</div>' : ""}
      ${e.notas_envio ? `<div class="meta">Nota: ${esc(e.notas_envio)}</div>` : ""}
      ${claveRetiro(e)}
      <button class="rotulo" type="button" data-rotulo="${esc(e.nv)}">🖨️ Imprimir rótulo</button>
      <button class="go" data-nv="${esc(e.nv)}">✓ Marcar como enviado</button>
    </article>`;
  }

  function cardDone(e) {
    const d = e.despacho, c = CANAL[e.canal] || CANAL.local;
    const pendStudio = d && d.estado === "pendiente";
    return `<article class="card ${grupo(e)}">
      <div class="card-top">${thumb(e)}<div>
        <div class="prod">${esc(prodTxt(e))}</div>
        <div class="to">${esc(quien(e))}</div>
        <div class="buyer">${esc(e.nv)} · ${esc(c.nombre)}</div>
      </div></div>
      <div class="done-line">✓ Enviado ${esc(fmtWhen(e.enviado_en))}${e.enviado_por ? " por " + esc(e.enviado_por) : ""}
        ${(d && d.guia) || e.guia ? `<small>Guía: ${esc((d && d.guia) || e.guia)}</small>` : ""}
        ${pendStudio ? "<small>Studio lo registrará en unos minutos.</small>" : ""}</div>
      ${claveRetiro(e)}
      ${d && d.voucher ? `<img class="voucher-img" data-voucher="${esc(d.voucher)}" alt="Voucher del envío">` : ""}
      ${d && d.deshacer ? `<button class="ghost" style="width:100%;margin-top:10px" data-undo="${esc(e.nv)}">Me equivoqué: deshacer</button>` : ""}
    </article>`;
  }

  async function loadVoucher(img) {
    const r = await sb.storage.from(BUCKET).createSignedUrl(img.dataset.voucher, 600);
    if (!r.error && r.data) img.src = r.data.signedUrl; else img.remove();
  }

  document.querySelectorAll(".tabs button").forEach((b) => b.onclick = () => {
    tab = b.dataset.tab; localStorage.setItem("envios_tab", tab);
    document.querySelectorAll(".tabs button").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
    render();
  });
  // InDrive no permite cargar el destino desde un enlace: se copia la dirección y se abre la app;
  // Mónica toca «¿A dónde?» y pega. Si la app no abre, va a su página en la App Store.
  async function pedirInDrive(dir) {
    let copiado = false;
    try { await navigator.clipboard.writeText(dir); copiado = true; } catch (_) {
      const t = document.createElement("textarea"); t.value = dir; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
      document.body.appendChild(t); t.select(); try { copiado = document.execCommand("copy"); } catch (__) {} t.remove();
    }
    toast(copiado ? "Dirección copiada ✓ En InDrive toca «¿A dónde?» y pega." : "Copia la dirección a mano: " + dir);
    const antes = Date.now();
    setTimeout(() => { if (document.visibilityState === "visible" && Date.now() - antes < 2600) location.href = "https://apps.apple.com/app/id780125801"; }, 2200);
    setTimeout(() => { location.href = "indriver://"; }, 900);
  }
  function toast(t) {
    let el = $("#toast");
    if (!el) { el = document.createElement("div"); el.id = "toast"; el.className = "toast"; document.body.appendChild(el); }
    el.textContent = t; el.hidden = false; clearTimeout(el._t); el._t = setTimeout(() => (el.hidden = true), 6000);
  }

  // El rótulo es el mismo PDF de Studio. Primero se descarga y después, con un segundo toque, se abre
  // el menú del teléfono (Safari solo permite compartir como respuesta directa a un toque).
  const rotulos = {};
  async function imprimirRotulo(btn) {
    const nv = btn.dataset.rotulo, listo = rotulos[nv];
    if (listo) {
      if (navigator.canShare && navigator.canShare({ files: [listo.file] })) {
        try { await navigator.share({ files: [listo.file] }); return; } catch (err) { if (err.name === "AbortError") return; }
      }
      window.open(listo.url, "_blank", "noopener");
      return;
    }
    btn.disabled = true; btn.textContent = "Buscando el rótulo…";
    try {
      const r = await sb.storage.from("envios-rotulos").createSignedUrl(nv + ".pdf", 600);
      if (r.error || !r.data) throw new Error("sin rótulo");
      const pdf = await withTimeout(fetch(r.data.signedUrl, { cache: "no-store" }), 20000);
      if (!pdf.ok) throw new Error("sin rótulo");
      rotulos[nv] = { url: r.data.signedUrl, file: new File([await pdf.blob()], "Rotulo " + nv + ".pdf", { type: "application/pdf" }) };
      btn.textContent = "🖨️ Listo: toca para imprimir";
    } catch (_) {
      btn.textContent = "🖨️ Imprimir rótulo";
      toast("El rótulo todavía no está disponible. Sube solo cuando Studio está abierto; prueba en unos minutos.");
    }
    btn.disabled = false;
  }

  $("#list").addEventListener("input", (ev) => {
    if (ev.target.dataset.retiro) borradores[ev.target.dataset.retiro] = ev.target.value;
  });

  $("#list").addEventListener("click", async (ev) => {
    const kg = ev.target.closest("[data-retiro-guardar]");
    if (kg) { guardarRetiro(kg.dataset.retiroGuardar); return; }
    const kw = ev.target.closest("[data-retiro-wa]");
    if (kw) { enviarRetiro(kw.dataset.retiroWa); return; }
    const rot = ev.target.closest("[data-rotulo]");
    if (rot) { imprimirRotulo(rot); return; }
    const ind = ev.target.closest("[data-indrive]");
    if (ind) { pedirInDrive(ind.dataset.indrive); return; }
    const go = ev.target.closest("[data-nv]");
    if (go) { const e = (data.envios || []).find((x) => x.nv === go.dataset.nv); if (e) flowDespacho(e); return; }
    const undo = ev.target.closest("[data-undo]");
    if (undo) {
      if (!confirm("¿Deshacer el envío de " + undo.dataset.undo + "? Vuelve a la lista de pendientes.")) return;
      const r = await sb.rpc("envios_deshacer", { p_nv: undo.dataset.undo });
      if (r.error || !r.data) alert("Ya no se puede deshacer (Studio ya lo registró o pasaron 30 minutos). Avisa a Adrián.");
      await load().catch(() => {});
    }
  });

  // ------------------------------------------------------------------ hoja de pantalla completa
  function openSheet(title, html) {
    $("#sheetTitle").textContent = title;
    $("#sheetBody").innerHTML = html;
    $("#sheet").hidden = false;
    document.body.style.overflow = "hidden";
    $("#sheet").scrollTop = 0;
  }
  function closeSheet() {
    stopScan();
    $("#sheet").hidden = true;
    document.body.style.overflow = "";
    load().catch(() => {});
  }
  $("#sheetClose").onclick = closeSheet;

  function claveForm(intro) {
    return `${intro}
      <div class="label-demo">Busca en el rótulo del paquete:<br><b>CLAVE DEL PAQUETE: ● ● ● ●</b></div>
      <form id="claveForm">
        <label for="clave">Clave del paquete (4 números)</label>
        <input id="clave" class="digits" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" required>
        <button class="primary" type="submit">Revisar paquete</button>
        ${scanAvailable() ? '<button class="ghost" type="button" id="scanBtn" style="width:100%;margin-top:10px">📷 Escanear el QR del rótulo</button><video id="scanVideo" playsinline muted hidden style="width:100%;border-radius:14px;margin-top:10px"></video>' : ""}
      </form>
      <p id="sheetMsg" class="msg err" role="alert"></p>`;
  }

  function bindClave(onCode) {
    const input = $("#clave");
    setTimeout(() => input.focus(), 150);
    $("#claveForm").onsubmit = (ev) => { ev.preventDefault(); const v = input.value.replace(/\D/g, ""); if (v.length === 4) onCode(v); };
    input.oninput = () => { input.value = input.value.replace(/\D/g, "").slice(0, 4); };
    const sbtn = $("#scanBtn");
    if (sbtn) sbtn.onclick = () => startScan((text) => onCode(text));
  }

  // «Tengo un paquete en la mano»: primero el paquete, luego la app dice a dónde va.
  $("#haveBox").onclick = () => {
    openSheet("Paquete en la mano", claveForm('<p class="step">PASO 1</p><p class="ask">¿Qué paquete tienes?</p>'));
    bindClave(async (code) => {
      const r = await sb.rpc("envios_paquete", { p_codigo: code });
      if (r.error) { $("#sheetMsg").textContent = r.error.message; return; }
      const res = r.data || {};
      if (!res.encontrado) {
        $("#sheetMsg").textContent = res.motivo === "ambigua"
          ? "Esa clave coincide con dos pedidos. Escanea el QR o busca el pedido en la lista."
          : "No encuentro esa clave. Revisa el número en el rótulo.";
        return;
      }
      const e = res.envio;
      if (e.enviado) {
        openSheet("¡ALTO!", `<div class="alert stop"><div class="big-icon">✋</div>
          <h2>ESTE PAQUETE YA SE ENVIÓ</h2>
          <p>${esc(prodTxt(e))} para <b>${esc(quien(e))}</b></p>
          <p class="where">Salió ${esc(fmtWhen(e.enviado_en))} por ${esc((CANAL[e.canal] || CANAL.local).nombre)}${e.enviado_por ? " · " + esc(e.enviado_por) : ""}</p></div>
          <p class="hint">No lo despaches otra vez. Si tienes este paquete en la mano, algo está mal: avisa a Adrián.</p>
          <button class="primary" id="okStop">Entendido</button>`);
        $("#okStop").onclick = closeSheet;
        return;
      }
      confirmPaquete(e, code);
    });
  };

  // Desde la tarjeta: el pedido está elegido, falta comprobar el paquete.
  // Marcar enviado (18-dic): sin clave ni foto obligatorias. Va directo a la confirmación.
  function flowDespacho(e) { confirmPaquete(e, ""); }

  function alertaOtro(otro, elegido) {
    const c = CANAL[otro.canal] || CANAL.local;
    openSheet("¡ALTO!", `<div class="alert stop"><div class="big-icon">✋</div>
      <h2>ESE PAQUETE NO ES DE ESTE PEDIDO</h2>
      <p>Tienes en la mano el paquete de <b>${esc(quien(otro))}</b> (${esc(prodTxt(otro))}).</p>
      <p class="where">${otro.enviado ? "¡Y ese YA SE ENVIÓ " + esc(fmtWhen(otro.enviado_en)) + "!" : "Ese va por " + esc(c.largo) + "."}</p></div>
      <p class="hint">El pedido que querías despachar es de <b>${esc(quien(elegido))}</b> por ${esc((CANAL[elegido.canal] || CANAL.local).nombre)}. Busca SU paquete.</p>
      <button class="primary" id="okStop">Entendido, busco el correcto</button>`);
    $("#okStop").onclick = closeSheet;
  }

  // Confirmación: a dónde va, estado de pago (obligatorio), agencia y foto (opcionales) y confirmación final.
  function confirmPaquete(e, code) {
    const c = CANAL[e.canal] || CANAL.local;
    const agencia = e.canal === "shalom" || e.canal === "olva";
    const lugar = agencia ? [e.agencia, e.departamento].filter(Boolean).join(" · ") : (e.direccion || "");
    openSheet("Marcar enviado " + e.nv, `<div class="alert goes ${grupo(e)}"><div class="big-icon">${agencia ? "🚚" : "🛵"}</div>
        <h2>VA POR ${esc(c.nombre.toUpperCase())}</h2>
        <p><b>${esc(quien(e))}</b></p><p>${esc(prodTxt(e))}</p>
        ${lugar ? `<p class="where">${esc(lugar)}</p>` : ""}</div>
      ${e.cobrar_envio_antes ? '<div class="warnline">⚠ Agente Olva: cobra el envío al cliente ANTES de salir.</div>' : ""}
      ${avisoRepetido(e, true)}
      ${detalleProductos(e)}
      <p class="step">¿EL CLIENTE YA PAGÓ TODO?</p>
      <div class="pay">
        <button type="button" class="pay-opt" data-pago="completo">✅ Pagado completo</button>
        <button type="button" class="pay-opt" data-pago="pendiente">⏳ Falta completar el pago</button>
      </div>
      ${agencia ? `<label for="agenciaEnvio">Agencia desde donde enviaste <span class="hint">(opcional)</span></label>
        <input id="agenciaEnvio" autocomplete="off" maxlength="120" placeholder="Ej.: Shalom Av. Abancay">
        <input id="foto" type="file" accept="image/*" capture="environment" hidden>
        <button class="photo-btn" type="button" id="fotoBtn">📷 Foto del voucher (opcional)</button>
        <img id="fotoPrev" class="photo-preview" alt="" hidden>` : ""}
      <button class="primary btn-ok" id="enviar" disabled>Marcar como ${agencia ? "ENVIADO" : "ENTREGADO AL CONDUCTOR"}</button>
      <p id="sheetMsg" class="msg err" role="alert"></p>`);
    let foto = null, pago = "";
    const btn = $("#enviar");
    const listo = () => { btn.disabled = !pago; };
    const elegir = (valor) => {
      pago = valor;
      document.querySelectorAll(".pay-opt").forEach((x) => x.classList.toggle("on", x.dataset.pago === valor));
      listo();
    };
    document.querySelectorAll(".pay-opt").forEach((o) => o.onclick = () => elegir(o.dataset.pago));
    // Se sugiere según lo que dice Studio; Mónica puede cambiarlo (p. ej. si el cliente pagó al recibir).
    if (tieneMontos(e)) elegir(Number(e.saldo || 0) > 0.009 ? "pendiente" : "completo");
    if (agencia) {
      $("#fotoBtn").onclick = () => $("#foto").click();
      $("#foto").onchange = async () => {
        const f = $("#foto").files[0];
        if (!f) return;
        $("#fotoBtn").textContent = "Preparando foto…";
        try {
          foto = await shrink(f);
          const prev = $("#fotoPrev"); prev.src = URL.createObjectURL(foto); prev.hidden = false;
          $("#fotoBtn").textContent = "📷 Cambiar foto";
        } catch (err) { foto = null; $("#fotoBtn").textContent = "📷 Foto del voucher (opcional)"; $("#sheetMsg").textContent = "No se pudo leer la foto. Tómala otra vez."; }
      };
    }
    // Segunda confirmación (evita marcar por error algo que no salió).
    btn.onclick = () => {
      const extra = { pago, foto, agencia: agencia ? $("#agenciaEnvio").value.trim() : "" };
      const pagoTxt = pago === "completo" ? "PAGADO COMPLETO" : "FALTA COMPLETAR EL PAGO";
      openSheet("¿Seguro?", `<div class="alert careful"><div class="big-icon">${agencia ? "🚚" : "🛵"}</div>
          <h2>${agencia ? "¿Ya lo dejaste en la agencia?" : "¿El conductor ya se llevó el paquete?"}</h2>
          <p><b>${esc(prodTxt(e))}</b> para <b>${esc(quien(e))}</b></p>
          <p class="where">${esc(c.nombre)} · ${pagoTxt}${extra.agencia ? " · " + esc(extra.agencia) : ""}</p></div>
        <p class="hint">Adrián recibirá el aviso en Studio para validarlo.</p>
        <div class="btn-row">
          <button class="big btn-ok" id="salioSi">Sí, ya se envió</button>
          <button class="big ghost" id="salioNo">No, todavía no</button>
        </div>
        <p id="sheetMsg" class="msg err" role="alert"></p>`);
      $("#salioNo").onclick = closeSheet;
      $("#salioSi").onclick = () => { $("#salioSi").disabled = true; enviar(e, code, extra, false); };
    };
  }

  async function enviar(e, code, extra, confirmo) {
    if (busy) return;
    busy = true;
    const btn = $("#enviar"); if (btn) { btn.disabled = true; btn.textContent = "Guardando…"; }
    const m = $("#sheetMsg"); if (m) m.textContent = "";
    try {
      let voucher = extra.voucher || "";
      if (extra.foto && !voucher) {
        const mes = limaDate(new Date()).slice(0, 7);
        const rnd = Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
        voucher = `${mes}/${e.nv}-${rnd}.jpg`;
        const up = await withTimeout(sb.storage.from(BUCKET).upload(voucher, extra.foto, { contentType: "image/jpeg", upsert: false }), 45000);
        if (up.error) throw new Error("No se pudo subir la foto. Revisa tu señal e intenta otra vez.");
        extra.voucher = voucher;
      }
      const r = await withTimeout(sb.rpc("envios_despachar", {
        p_nv: e.nv, p_codigo: code || "", p_guia: extra.guia || "", p_voucher: voucher, p_confirmo_duplicado: !!confirmo, p_nota: "", p_pago: extra.pago || "", p_agencia: extra.agencia || ""
      }), 25000);
      if (r.error) return errorDespacho(e, code, extra, r.error);
      openSheet("Listo", `<div class="alert good"><div class="big-icon">✓</div><h2>ENVIADO</h2>
        <p>${esc(prodTxt(e))} para <b>${esc(quien(e))}</b></p><p class="where">por ${esc((CANAL[e.canal] || CANAL.local).nombre)}${extra.guia ? " · guía " + esc(extra.guia) : ""}</p></div>
        <p class="hint">Adrián y Studio ya lo pueden ver. Si te equivocaste, tienes 30 minutos para deshacerlo en «Enviados».</p>
        <button class="primary" id="okDone">Volver a la lista</button>`);
      $("#okDone").onclick = closeSheet;
    } catch (err) {
      if (m) m.textContent = err.message || "Algo falló. Intenta otra vez.";
      if (btn) { btn.disabled = false; btn.textContent = "Marcar como ENVIADO"; }
    } finally { busy = false; }
  }

  function errorDespacho(e, code, extra, err) {
    const hint = err.hint || "";
    if (hint === "duplicado") {
      openSheet("¡OJO!", `<div class="alert careful"><div class="big-icon">⚠️</div><h2>¿ESTO YA SE ENVIÓ?</h2>
        <p>${esc(err.message)}</p></div>
        <p class="hint">Si el cliente compró dos veces lo mismo, está bien. Si no estás segura, NO lo envíes y pregunta a Adrián.</p>
        <div class="btn-row"><button class="big btn-stop" id="dupNo">No lo envío, voy a preguntar</button>
        <button class="big ghost" id="dupYes">Sí, es otro pedido distinto: enviar</button></div>
        <p id="sheetMsg" class="msg err" role="alert"></p>`);
      $("#dupNo").onclick = closeSheet;
      $("#dupYes").onclick = () => enviar(e, code, extra, true);
      return;
    }
    if (hint === "paquete_otro" || hint === "ya_enviado") {
      openSheet("¡ALTO!", `<div class="alert stop"><div class="big-icon">✋</div><h2>${hint === "ya_enviado" ? "YA SE ENVIÓ" : "PAQUETE EQUIVOCADO"}</h2>
        <p>${esc(err.message)}</p></div><button class="primary" id="okStop">Entendido</button>`);
      $("#okStop").onclick = closeSheet;
      return;
    }
    const m = $("#sheetMsg"); if (m) m.textContent = err.message || "No se pudo guardar.";
    const btn = $("#enviar"); if (btn) { btn.disabled = false; btn.textContent = "Marcar como ENVIADO"; }
  }

  function withTimeout(p, ms) {
    return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("La conexión está muy lenta. Intenta otra vez.")), ms))]);
  }

  // Foto del voucher: se reduce en el teléfono (≤1600 px, JPEG) para que suba rápido con datos móviles.
  function shrink(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const max = 1600, k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const cv = document.createElement("canvas");
        cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
        cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(img.src);
        cv.toBlob((b) => (b ? resolve(b) : reject(new Error("foto"))), "image/jpeg", 0.82);
      };
      img.onerror = () => reject(new Error("foto"));
      img.src = URL.createObjectURL(file);
    });
  }

  // ------------------------------------------------------------------ escáner QR (si el teléfono lo permite)
  // Con BarcodeDetector (Android/Chrome) o con jsQR si se agrega en vendor/. En iPhone sin jsQR se usa la clave.
  let stream = null, scanning = false;
  function scanAvailable() { return !!(navigator.mediaDevices && (window.BarcodeDetector || window.jsQR)); }
  async function startScan(onText) {
    const video = $("#scanVideo");
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
    } catch (err) { $("#sheetMsg").textContent = "No se pudo abrir la cámara. Escribe la clave."; return; }
    video.srcObject = stream; video.hidden = false; await video.play();
    scanning = true;
    const detector = window.BarcodeDetector ? new window.BarcodeDetector({ formats: ["qr_code"] }) : null;
    const cv = document.createElement("canvas"), ctx = cv.getContext("2d", { willReadFrequently: true });
    const tick = async () => {
      if (!scanning) return;
      try {
        let text = "";
        if (detector) { const codes = await detector.detect(video); text = codes[0] && codes[0].rawValue; }
        else if (video.videoWidth) {
          cv.width = video.videoWidth; cv.height = video.videoHeight; ctx.drawImage(video, 0, 0);
          const hit = window.jsQR(ctx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height);
          text = hit && hit.data;
        }
        if (text && /^BA-ENVIO\|NV-\d{5,}\|\d{4}$/.test(text)) { stopScan(); onText(text); return; }
      } catch (_) { /* siguiente cuadro */ }
      setTimeout(tick, 220);
    };
    tick();
  }
  function stopScan() {
    scanning = false;
    if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  }

  // ================================================================== Inicio y Cobros (19-dic)
  function mostrarVista() {
    ["inicio", "envios", "cobros"].forEach((v) => {
      $("#view" + v.charAt(0).toUpperCase() + v.slice(1)).hidden = v !== vista;
    });
    $("#bottomNav").hidden = false;
    document.querySelectorAll("#bottomNav [data-view]").forEach((b) => b.classList.toggle("on", b.dataset.view === vista));
  }
  function irA(v, filtro) {
    vista = v; localStorage.setItem("envios_vista", v);
    if (filtro) { tab = filtro.tab || tab; filtroFecha = filtro.fecha || filtroFecha; localStorage.setItem("envios_tab", tab); }
    render(); mostrarVista(); window.scrollTo({ top: 0 });
  }
  document.querySelectorAll("#bottomNav [data-view]").forEach((b) => b.onclick = () => irA(b.dataset.view));

  function renderInicio() {
    const pend = (data.envios || []).filter((e) => !e.enviado);
    const hoy = hoyStr();
    const paraHoy = pend.filter((e) => /^\d{4}-\d{2}-\d{2}$/.test((e.fecha_prometida || "").slice(0, 10)) && e.fecha_prometida.slice(0, 10) <= hoy);
    const atrasados = paraHoy.filter((e) => e.fecha_prometida.slice(0, 10) < hoy).length;
    const enTaller = pend.filter((e) => e.produccion && !/listo|entregado/i.test(e.produccion)).length;
    const porCobrar = cobros.filter((c) => !(c.reporte && ["pendiente", "recibido"].includes(c.reporte.estado)));
    const cobrarYa = porCobrar.filter((c) => c.enviado).length;
    const totalCobrar = porCobrar.reduce((a, c) => a + Number(c.saldo || 0), 0);
    $("#holaTxt").textContent = (data.quien ? "Hola, " + data.quien : "Hola") + " 👋";
    const card = (ir, icon, n, txt, sub, cls = "") => `<button type="button" class="rcard ${cls}" data-ir="${ir}">
        <span class="ricon">${icon}</span><b>${n}</b><span class="rtxt">${txt}</span>${sub ? `<small>${sub}</small>` : ""}</button>`;
    $("#resumen").innerHTML =
      card("envios:hoy", "📦", paraHoy.length, "Por enviar hoy", atrasados ? `⚠ ${atrasados} atrasado${atrasados > 1 ? "s" : ""}` : "", paraHoy.length ? "hot" : "")
      + card("envios:todos", "🛠", enTaller, "Aún en taller", "pedidos por terminar")
      + card("cobros", "💰", porCobrar.length, "Por cobrar", porCobrar.length ? `${soles(totalCobrar)} · ${cobrarYa} ya enviados` : "", cobrarYa ? "hot" : "")
      + card("nuevos", "🆕", nuevos.length, "Pedidos nuevos", "últimos 3 días");
    $("#resumen").querySelectorAll("[data-ir]").forEach((b) => b.onclick = () => {
      const ir = b.dataset.ir;
      if (ir === "cobros") return irA("cobros");
      if (ir === "nuevos") return $("#nuevosList").scrollIntoView({ behavior: "smooth" });
      const f = ir.split(":")[1];
      const primero = pend.some((e) => grupo(e) === "local" && pasaFiltro(e, f)) ? "local" : "agencia";
      irA("envios", { tab: primero, fecha: f });
    });
    const nav = (id, n) => { const d = $(id); d.hidden = !n; d.textContent = n; };
    nav("#navEnvios", paraHoy.length);
    nav("#navCobros", cobrarYa);
    $("#nuevosList").innerHTML = nuevos.length ? nuevos.map((n) => `<div class="nuevo">
        <div><b>${esc(n.cliente_nombre)}</b> <small>${esc(n.nv)} · ${esc(fmtWhen(n.vendido_en))}</small></div>
        <div class="prod">${esc((n.productos || []).map((p) => (p.cantidad > 1 ? p.cantidad + " × " : "") + p.nombre).join(" + "))}</div>
        <div class="meta">${esc(n.entrega || "Sin envío definido")}${n.fecha_prometida ? " · entrega " + esc(diaTxt(String(n.fecha_prometida).slice(0, 10))) : ""}
          ${Number(n.saldo || 0) > 0.009 ? ` · falta <b>${soles(n.saldo)}</b>` : " · pagado"}</div></div>`).join("")
      : '<p class="empty">No hay pedidos nuevos en los últimos 3 días.</p>';
  }

  // ------------------------------------------------------------------ Cobros
  function renderCobros() {
    const lista = cobros.slice();
    const total = lista.reduce((a, c) => a + Number(c.saldo || 0), 0);
    $("#cobrosResumen").innerHTML = lista.length
      ? `<b>${lista.length}</b> pedido${lista.length > 1 ? "s" : ""} con saldo · <b>${soles(total)}</b> por cobrar`
      : "";
    $("#cobrosList").innerHTML = lista.length ? lista.map(cardCobro).join("") : '<p class="empty">No hay saldos pendientes. 🎉</p>';
  }
  function estadoReporte(r) {
    if (!r) return "";
    if (r.estado === "pendiente" || r.estado === "recibido")
      return `<div class="rep wait">⏳ Reportaste ${soles(r.monto)}${r.medio ? " por " + esc(r.medio) : ""}: esperando que Adrián lo valide.
        ${r.deshacer ? '<button class="link" type="button" data-undopago="1">Me equivoqué: deshacer</button>' : ""}</div>`;
    if (r.estado === "aplicado") return `<div class="rep ok">✓ Adrián registró el pago de ${soles(r.monto)}.</div>`;
    return `<div class="rep no">✗ El reporte de ${soles(r.monto)} se descartó${r.detalle ? ": " + esc(r.detalle) : ""}.</div>`;
  }
  function cardCobro(c) {
    const tel = telLink(c.cliente_telefono, c.cliente_pais);
    const nombre = (c.cliente_nombre || "").split(" ")[0];
    const prods = (c.productos || []).map((p) => (p.cantidad > 1 ? p.cantidad + " × " : "") + p.nombre).join(" + ");
    const texto = c.enviado
      ? `Hola ${nombre}, te escribimos de BoomArt. Tu pedido (${prods}) ya fue enviado. El saldo pendiente es de ${soles(c.saldo)}. ¿Nos confirmas cuando realices el pago? ¡Gracias!`
      : `Hola ${nombre}, te escribimos de BoomArt por tu pedido (${prods}). El saldo pendiente es de ${soles(c.saldo)} antes del envío. ¿Nos confirmas cuando realices el pago? ¡Gracias!`;
    const vivo = c.reporte && ["pendiente", "recibido"].includes(c.reporte.estado);
    return `<article class="card cobro ${c.enviado ? "ya" : ""}" data-cobro="${esc(c.nv)}">
      <div class="when ${c.enviado ? "late" : ""}">${c.enviado ? "YA ENVIADO · COBRAR" : "Aún no enviado · cobrar antes de enviar"}</div>
      <div class="to">${esc(c.cliente_nombre)}</div>
      <div class="prod">${esc(prods)}</div>
      <div class="buyer">${esc(c.nv)}${c.canal ? " · " + esc((CANAL[c.canal] || CANAL.local).nombre) : ""} · vendido ${esc(fmtWhen(c.vendido_en))}</div>
      <div class="money debe"><span>Total <b>${soles(c.total)}</b></span><span>Pagó <b>${soles(c.pagado)}</b></span><span class="falta">Falta <b>${soles(c.saldo)}</b></span></div>
      ${estadoReporte(c.reporte)}
      ${tel ? `<a class="wa" href="https://wa.me/${tel}?text=${encodeURIComponent(texto)}" target="_blank" rel="noopener">💬 Cobrar por WhatsApp</a>` : '<div class="meta">Sin número registrado</div>'}
      ${vivo ? "" : `<button class="go" type="button" data-pagar="${esc(c.nv)}">💰 El cliente dice que pagó</button>`}
    </article>`;
  }
  $("#cobrosList").addEventListener("click", async (ev) => {
    const card = ev.target.closest("[data-cobro]");
    const c = card && cobros.find((x) => x.nv === card.dataset.cobro);
    if (!c) return;
    if (ev.target.closest("[data-pagar]")) return flowPago(c);
    if (ev.target.closest("[data-undopago]")) {
      if (!confirm("¿Deshacer el reporte de pago de " + c.nv + "?")) return;
      const r = await sb.rpc("envios_pago_deshacer", { p_nv: c.nv });
      if (r.error || !r.data) alert("Ya no se puede deshacer (Studio ya lo recibió o pasaron 30 minutos). Avisa a Adrián.");
      load().catch(() => {});
    }
  });

  function flowPago(c) {
    openSheet("Pago de " + c.nv, `<div class="alert goes local"><div class="big-icon">💰</div>
        <h2>${esc(c.cliente_nombre)}</h2><p>Falta pagar <b>${soles(c.saldo)}</b></p></div>
      <label for="montoPago">¿Cuánto pagó?</label>
      <input id="montoPago" inputmode="decimal" value="${Number(c.saldo || 0).toFixed(2)}">
      <p class="step">¿POR DÓNDE PAGÓ?</p>
      <div class="pay medios">${["Yape", "Plin", "Transferencia", "Efectivo"].map((m) => `<button type="button" class="pay-opt" data-medio="${m}">${m}</button>`).join("")}</div>
      <input id="fotoPago" type="file" accept="image/*" hidden>
      <button class="photo-btn" type="button" id="fotoPagoBtn">📷 Captura del pago (opcional)</button>
      <img id="fotoPagoPrev" class="photo-preview" alt="" hidden>
      <p class="hint">Esto NO registra el dinero: le llega a Adrián en Studio para que lo confirme en su Yape o banco.</p>
      <button class="primary btn-ok" id="enviarPago">Avisar a Adrián</button>
      <p id="sheetMsg" class="msg err" role="alert"></p>`);
    let medio = "", foto = null;
    document.querySelectorAll("[data-medio]").forEach((b) => b.onclick = () => {
      medio = b.dataset.medio; document.querySelectorAll("[data-medio]").forEach((x) => x.classList.toggle("on", x === b));
    });
    $("#fotoPagoBtn").onclick = () => $("#fotoPago").click();
    $("#fotoPago").onchange = async () => {
      const f = $("#fotoPago").files[0]; if (!f) return;
      try { foto = await shrink(f); const pv = $("#fotoPagoPrev"); pv.src = URL.createObjectURL(foto); pv.hidden = false; $("#fotoPagoBtn").textContent = "📷 Cambiar captura"; }
      catch (_) { foto = null; $("#sheetMsg").textContent = "No se pudo leer la foto."; }
    };
    $("#enviarPago").onclick = async () => {
      const monto = Number(String($("#montoPago").value).replace(",", "."));
      const m = $("#sheetMsg");
      if (!(monto > 0)) { m.textContent = "Escribe cuánto pagó."; return; }
      if (!medio) { m.textContent = "Elige por dónde pagó."; return; }
      if (monto > Number(c.saldo) + 0.009) { m.textContent = "Es más que el saldo pendiente (" + soles(c.saldo) + "). Revísalo."; return; }
      const btn = $("#enviarPago"); btn.disabled = true; btn.textContent = "Enviando…"; m.textContent = "";
      try {
        let ruta = "";
        if (foto) {
          const rnd = Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
          ruta = `${limaDate(new Date()).slice(0, 7)}/${c.nv}-c${rnd}.jpg`;
          const up = await withTimeout(sb.storage.from(BUCKET).upload(ruta, foto, { contentType: "image/jpeg", upsert: false }), 45000);
          if (up.error) throw new Error("No se pudo subir la captura. Revisa tu señal e intenta otra vez.");
        }
        const r = await withTimeout(sb.rpc("envios_reportar_pago", { p_nv: c.nv, p_monto: monto, p_medio: medio, p_foto: ruta, p_nota: "" }), 25000);
        if (r.error) throw new Error(r.error.message);
        openSheet("Listo", `<div class="alert good"><div class="big-icon">✓</div><h2>AVISO ENVIADO</h2>
          <p>${soles(monto)} por ${esc(medio)} de <b>${esc(c.cliente_nombre)}</b></p></div>
          <p class="hint">Adrián lo verá en Studio y lo confirmará. Tienes 30 minutos para deshacerlo si te equivocaste.</p>
          <button class="primary" id="okPago">Volver a Cobros</button>`);
        $("#okPago").onclick = closeSheet;
      } catch (err) { m.textContent = err.message || "No se pudo enviar."; btn.disabled = false; btn.textContent = "Avisar a Adrián"; }
    };
  }
})();
