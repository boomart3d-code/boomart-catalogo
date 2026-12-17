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
    timer = setInterval(() => { if (document.visibilityState === "visible" && $("#sheet").hidden) load().catch(() => {}); }, 60000);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && $("#sheet").hidden) load().catch(() => {}); });
  }

  function installTip() {
    const standalone = window.navigator.standalone || matchMedia("(display-mode: standalone)").matches;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (ios && !standalone && !localStorage.getItem("envios_tip_ok")) $("#installTip").hidden = false;
    $("#installClose").onclick = () => { localStorage.setItem("envios_tip_ok", "1"); $("#installTip").hidden = true; };
  }

  // ------------------------------------------------------------------ datos
  async function load() {
    const r = await sb.rpc("envios_lista", { p_dias: 7 });
    if (r.error) throw r.error;
    data = r.data || { envios: [] };
    $("#who").textContent = data.quien ? "Hola, " + data.quien : "";
    render();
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
    const items = (tab === "agencia" ? agencias : locales).slice().sort(porFecha);
    list.innerHTML = items.length ? items.map(cardPend).join("")
      : `<p class="empty">No hay envíos ${tab === "agencia" ? "por agencia" : "locales"} pendientes. 🎉</p>`;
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
    const texto = `Hola ${nombre}, te escribimos de BoomArt por tu pedido: ${prodTxt(e)}.`;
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
      ${contacto(e)}
      ${destino(e)}
      ${e.cobrar_envio_antes ? '<div class="warnline">⚠ Agente Olva: cobra el envío al cliente ANTES de salir.</div>' : ""}
      ${e.notas_envio ? `<div class="meta">Nota: ${esc(e.notas_envio)}</div>` : ""}
      <button class="go" data-nv="${esc(e.nv)}">Despachar este pedido</button>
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

  $("#list").addEventListener("click", async (ev) => {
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
  function flowDespacho(e) {
    const c = CANAL[e.canal] || CANAL.local;
    openSheet("Despachar " + e.nv, claveForm(`<p class="step">PASO 1 · COMPRUEBA EL PAQUETE</p>
      <p class="ask">${esc(prodTxt(e))} para ${esc(quien(e))}</p>
      <p class="hint">${esc(c.largo)}. Toma el paquete y mira su rótulo.</p>`));
    bindClave(async (code) => {
      const r = await sb.rpc("envios_paquete", { p_codigo: code });
      if (r.error) { $("#sheetMsg").textContent = r.error.message; return; }
      const res = r.data || {};
      if (res.encontrado && res.nv !== e.nv) return alertaOtro(res.envio, e);
      if (!res.encontrado) { $("#sheetMsg").textContent = res.motivo === "ambigua" ? "Escanea el QR del rótulo, por favor." : "Esa clave no es de ningún pedido. Revisa el rótulo."; return; }
      confirmPaquete(res.envio || e, code);
    });
  }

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

  // PASO 2: el paquete es el correcto. Se muestra en grande a dónde va y se completa el despacho.
  function confirmPaquete(e, code) {
    const c = CANAL[e.canal] || CANAL.local;
    const agencia = e.canal === "shalom" || e.canal === "olva";
    const lugar = agencia ? [e.agencia, e.departamento].filter(Boolean).join(" · ") : (e.direccion || "");
    openSheet("Despachar " + e.nv, `<div class="alert goes ${grupo(e)}"><div class="big-icon">${agencia ? "🚚" : "🛵"}</div>
        <h2>VA POR ${esc(c.nombre.toUpperCase())}</h2>
        <p><b>${esc(quien(e))}</b></p><p>${esc(prodTxt(e))}</p>
        ${lugar ? `<p class="where">${esc(lugar)}</p>` : ""}</div>
      ${e.cobrar_envio_antes ? '<div class="warnline">⚠ Agente Olva: cobra el envío al cliente ANTES de salir.</div>' : ""}
      <p class="step">PASO 2 · ${agencia ? "FOTO DEL VOUCHER" : "CONFIRMA"}</p>
      ${agencia ? `<p class="hint">Toma una foto clara del voucher de ${esc(c.nombre)}, donde se vean los datos del envío y el código QR.</p>
        <input id="foto" type="file" accept="image/*" capture="environment" hidden>
        <button class="photo-btn" type="button" id="fotoBtn">📷 Tomar foto del voucher</button>
        <img id="fotoPrev" class="photo-preview" alt="" hidden>
        <label for="guia">Número de guía <span class="hint">(opcional, ya va en la foto)</span></label>
        <input id="guia" autocomplete="off" autocapitalize="characters" maxlength="60">` : ""}
      <label class="check"><input type="checkbox" id="seguro">
        <span>Revisé el paquete: es <b>${esc(prodTxt(e))}</b> para <b>${esc(quien(e))}</b> y va por <b>${esc(c.nombre)}</b>.</span></label>
      <button class="primary" id="enviar" disabled>Marcar como ENVIADO</button>
      <p id="sheetMsg" class="msg err" role="alert"></p>`);
    let foto = null;
    const btn = $("#enviar");
    const listo = () => { btn.disabled = !($("#seguro").checked && (!agencia || foto)); };
    $("#seguro").onchange = listo;
    if (agencia) {
      $("#guia").oninput = listo;
      $("#fotoBtn").onclick = () => $("#foto").click();
      $("#foto").onchange = async () => {
        const f = $("#foto").files[0];
        if (!f) return;
        $("#fotoBtn").textContent = "Preparando foto…";
        try {
          foto = await shrink(f);
          const prev = $("#fotoPrev"); prev.src = URL.createObjectURL(foto); prev.hidden = false;
          $("#fotoBtn").textContent = "📷 Cambiar foto";
        } catch (err) { foto = null; $("#fotoBtn").textContent = "📷 Tomar foto del voucher"; $("#sheetMsg").textContent = "No se pudo leer la foto. Tómala otra vez."; }
        listo();
      };
    }
    if (agencia) {
      btn.onclick = () => enviar(e, code, { guia: $("#guia").value.trim(), foto }, false);
      return;
    }
    // Envío local: segunda confirmación, para no marcar por error algo que no salió.
    btn.onclick = () => {
      const tel = telLink(telRecibe(e), e.cliente_pais);
      openSheet("¿Ya salió?", `<div class="alert careful"><div class="big-icon">🛵</div>
          <h2>¿El conductor ya se llevó el paquete?</h2>
          <p><b>${esc(prodTxt(e))}</b> para <b>${esc(quien(e))}</b></p>
          <p class="where">${esc(e.direccion || "")}</p></div>
        <p class="hint">Confírmalo solo cuando el paquete ya esté en manos del conductor de ${esc(c.nombre)}.
          Adrián recibirá el aviso en Studio para validarlo.</p>
        <div class="btn-row">
          <button class="big btn-ok" id="salioSi">Sí, ya se lo llevó el conductor</button>
          <button class="big ghost" id="salioNo">No, todavía no salió</button>
        </div>
        ${tel ? `<p class="hint" style="margin-top:14px">Después puedes avisarle al cliente por <a href="https://wa.me/${tel}" target="_blank" rel="noopener">WhatsApp</a>.</p>` : ""}
        <p id="sheetMsg" class="msg err" role="alert"></p>`);
      $("#salioNo").onclick = closeSheet;
      $("#salioSi").onclick = () => { $("#salioSi").disabled = true; enviar(e, code, {}, false); };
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
        p_nv: e.nv, p_codigo: code, p_guia: extra.guia || "", p_voucher: voucher, p_confirmo_duplicado: !!confirmo, p_nota: ""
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
})();
