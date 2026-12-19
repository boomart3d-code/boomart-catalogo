/* Nueva venta desde el teléfono (boomart.pe/panel/venta/) — Adrián, 19-dic-2026.
 * Elige el registro del cliente, productos del catálogo de boomart.pe (o uno personalizado con foto),
 * descuento, pago y plazo. Se guarda como PEDIDO WEB (W-XXXXX) para validarlo en Studio, y genera al
 * instante la nota de venta en PDF (misma estructura que Studio) y el mensaje de WhatsApp de Studio. */
(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const cfg = window.BOOMART_SUPABASE;
  const sb = window.supabase.createClient(cfg.url, cfg.publishableKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  const N = window.NotaVentaPDF;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const plain = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const num = (v) => { const n = Number(String(v ?? "").replace(",", ".").replace(/[^\d.]/g, "")); return isFinite(n) ? n : 0; };
  const r2 = (n) => Math.round(n * 100) / 100;
  const soles = (n) => N.money(n);
  const show = (id) => ["loading", "login", "denied", "app"].forEach((x) => ($("#" + x).hidden = x !== id));
  const REDES = [["Web", "https://boomart3d.myshopify.com/"], ["Instagram", "https://www.instagram.com/boomart_3d/"],
    ["TikTok", "https://www.tiktok.com/@boomart.3d"], ["Facebook", "https://www.facebook.com/boom.art.873521/"], ["WhatsApp", "https://wa.me/51925666542"]];
  const CUENTAS = "Cuentas a nombre de Monica Molina. Yape/Plin: 928026092. Interbank: 2893430503921 (CCI: 00328901343050392163) | BCP: 19194306650040 (CCI: 00219119430665004056).";
  const MEDIOS = { yape: "Yape", plin: "Plin", bcp: "Transferencia BCP", interbank: "Transferencia IBK", efectivo: "Efectivo" };
  const DOCS = { dni: "DNI", ce: "Carné de extranjería", pasaporte: "Pasaporte", ruc: "RUC", ptp: "PTP", otro: "Documento" };
  const METODOS = { indriver: "Envio local - InDrive", shalom: "Envio provincia - Shalom", olva: "Envio provincia - Olva", pickup: "Recojo en tienda" };

  let catalogo = [], cliente = null, lineas = [], medio = "";

  // ------------------------------------------------------------------ acceso
  $("#loginForm").onsubmit = async (ev) => {
    ev.preventDefault();
    $("#loginMsg").textContent = "Enviando…";
    const r = await sb.auth.signInWithOtp({ email: $("#email").value.trim().toLowerCase(),
      options: { emailRedirectTo: location.origin + "/panel/venta/", shouldCreateUser: false } });
    $("#loginMsg").textContent = r.error ? "No se pudo enviar." : "Listo. Abre el enlace que te llegó al correo.";
  };
  $("#logout").onclick = async () => { await sb.auth.signOut(); location.reload(); };
  sb.auth.onAuthStateChange((e, s) => { if (e === "SIGNED_IN" && s) entrar(); });
  sb.auth.getSession().then((x) => (x.data.session ? entrar() : show("login"))).catch(() => show("login"));

  let dentro = false;
  async function entrar() {
    if (dentro) return; dentro = true;
    const r = await sb.rpc("panel_registros", { p_buscar: "" });
    if (r.error) { show(String(r.error.message).includes("No autorizado") ? "denied" : "login"); $("#logout").hidden = false; return; }
    $("#logout").hidden = false; show("app");
    cargarResumen();
    pintarClientes(r.data || []);
    fechaPorPlazo();
    cargarCatalogo();
    resumen();
  }

  // ------------------------------------------------------------------ 1. cliente
  let tCli;
  $("#buscarCliente").oninput = () => { clearTimeout(tCli); tCli = setTimeout(async () => {
    const q = $("#buscarCliente").value.trim();
    const r = await sb.rpc("panel_registros", { p_buscar: q });
    $("#clientesHint").textContent = q ? "Resultados:" : "Registros de los últimos 30 días:";
    pintarClientes(r.data || []);
  }, 300); };
  function pintarClientes(lista) {
    $("#clientesLista").innerHTML = lista.length ? lista.map((c, i) => `<button type="button" class="item" data-i="${i}">
        <div class="ph">👤</div><div><b>${esc(titulo(c.full_name))}</b>
        <small>${esc(c.import_code)} · ${esc(N.phoneText(c.phone))} · ${esc(METODOS[c.delivery_method] || "Sin envío")}${c.imported_at ? " · ya importado" : ""}</small></div></button>`).join("")
      : '<p class="empty">No hay registros. Revisa el código.</p>';
    $("#clientesLista").querySelectorAll("[data-i]").forEach((b) => b.onclick = () => elegirCliente(lista[+b.dataset.i]));
  }
  function elegirCliente(c) {
    cliente = c;
    $("#clienteBuscar").hidden = true; $("#clienteElegido").hidden = false;
    $("#clienteElegido").innerHTML = `<div class="elegido"><b>${esc(titulo(c.full_name))}</b>
      <small>${esc(c.import_code)} · ${esc(DOCS[c.document_type] || "DNI")} ${esc(c.document_number || "")} · ${esc(N.phoneText(c.phone))}</small>
      <small>${esc(METODOS[c.delivery_method] || "Sin envío")}${c.ship_to_other && c.recipient_name ? " · recibe " + esc(titulo(c.recipient_name)) : ""}</small>
      <button type="button" class="link" id="cambiarCliente">Cambiar cliente</button></div>`;
    $("#cambiarCliente").onclick = () => { cliente = null; $("#clienteBuscar").hidden = false; $("#clienteElegido").hidden = true; resumen(); };
    resumen();
  }
  function titulo(t) { return String(t || "").toLowerCase().replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toUpperCase()); }

  // ------------------------------------------------------------------ 2. productos
  async function cargarCatalogo() {
    try { const r = await fetch("/data/products.json", { cache: "no-store" }); catalogo = await r.json(); }
    catch (_) { catalogo = []; $("#productosLista").innerHTML = '<p class="empty">No se pudo cargar el catálogo. Usa «Producto personalizado».</p>'; }
  }
  const img = (p) => { const s = p.image || (p.gallery || [])[0] || ""; return s ? (s.startsWith("http") ? s : "/" + s.replace(/^\/+/, "")) : ""; };
  // Opciones de precio de cada producto, con las mismas reglas que el carrito de la web (src/cart.js).
  function opciones(p) {
    if (p.templePricing) {
      const lab = { combo: "Combo (templo + Pandora Box + pedestal)", temple: "Templo solo", pandora: "Pandora Box + pedestal", pedestal: "Pedestal solo", "pandora-sola": "Pandora Box sola" };
      return Object.keys(lab).filter((k) => p.templePricing[k] != null).map((k) => ({ clave: k, etiqueta: lab[k], precio: +p.templePricing[k] }));
    }
    if (p.modelOptions?.length) {
      return p.modelOptions.flatMap((m) => p.sizeOptions
        ? [{ clave: `${m.id}:adulto`, etiqueta: `${m.name} · Tamaño adulto`, precio: +m.regularPrice || 0, foto: m.gallery?.[0] },
           { clave: `${m.id}:nino`, etiqueta: `${m.name} · Tamaño niño`, precio: Math.round((+m.regularPrice || 0) * 0.9), foto: m.gallery?.[0] }]
        : [{ clave: m.id, etiqueta: m.name, precio: +m.regularPrice || 0, foto: m.gallery?.[0] }]);
    }
    if (p.signPicker) {
      const signos = ["aries", "tauro", "geminis", "cancer", "leo", "virgo", "libra", "escorpio", "sagitario", "capricornio", "acuario", "piscis"];
      return [{ clave: "set12", etiqueta: "Set completo (12 signos)", precio: +p.signPicker.setPrice || 0 },
        ...signos.map((s) => ({ clave: s, etiqueta: titulo(s.replace("geminis", "géminis").replace("cancer", "cáncer")), precio: +p.signPicker.unitPrice || 0 }))];
    }
    if (p.sizeOptions) return [{ clave: "adulto", etiqueta: "Tamaño adulto", precio: +p.regularPrice || 0 },
      { clave: "nino", etiqueta: "Tamaño niño", precio: Math.round((+p.regularPrice || 0) * 0.9) }];
    return [{ clave: "", etiqueta: "", precio: +p.regularPrice || 0 }];
  }
  let tProd;
  $("#buscarProducto").oninput = () => { clearTimeout(tProd); tProd = setTimeout(() => {
    const q = plain($("#buscarProducto").value).trim();
    if (q.length < 2) { $("#productosLista").innerHTML = ""; return; }
    const palabras = q.split(/\s+/);
    const res = catalogo.filter((p) => { const t = plain(p.name + " " + (p.category || "") + " " + (p.tags || []).join(" ")); return palabras.every((w) => t.includes(w)); }).slice(0, 25);
    $("#productosLista").innerHTML = res.length ? res.map((p, i) => {
      const ops = opciones(p);
      const desde = Math.min(...ops.map((o) => o.precio));
      return `<div><button type="button" class="item" data-p="${i}">${img(p) ? `<img src="${esc(img(p))}" alt="" loading="lazy">` : '<div class="ph">📦</div>'}
        <div><b>${esc(p.name)}</b><small>${ops.length > 1 ? "desde " : ""}${soles(desde)}${ops.length > 1 ? " · " + ops.length + " opciones" : ""}</small></div></button>
        <div class="opciones" id="ops${i}" hidden>${ops.map((o, j) => `<button type="button" data-p="${i}" data-o="${j}">${esc(o.etiqueta)} · ${soles(o.precio)}</button>`).join("")}</div></div>`;
    }).join("") : '<p class="empty">No encontré ese producto. Usa «Producto personalizado».</p>';
    $("#productosLista").querySelectorAll("button[data-p]").forEach((b) => b.onclick = () => {
      const p = res[+b.dataset.p], ops = opciones(p);
      if (b.dataset.o === undefined && ops.length > 1) { const box = $("#ops" + b.dataset.p); box.hidden = !box.hidden; return; }
      const o = ops[b.dataset.o === undefined ? 0 : +b.dataset.o];
      lineas.push({ id: p.id, nombre: p.name, variante: o.etiqueta, variante_clave: o.clave, precio: o.precio, cantidad: 1,
                    foto: o.foto ? "/" + o.foto.replace(/^\/+/, "") : img(p) });
      $("#buscarProducto").value = ""; $("#productosLista").innerHTML = "";
      pintarLineas();
    });
  }, 250); };

  $("#btnPersonalizado").onclick = () => {
    abrir("Producto personalizado", `<label for="pNombre">Nombre del producto</label><input id="pNombre" maxlength="150" placeholder="Ej.: Figura personalizada de mascota">
      <label for="pPrecio">Precio (S/)</label><input id="pPrecio" inputmode="decimal" placeholder="0.00">
      <label for="pCant">Cantidad</label><input id="pCant" inputmode="numeric" value="1">
      <input id="pFoto" type="file" accept="image/*" hidden>
      <button class="photo-btn" type="button" id="pFotoBtn">📷 Foto del producto (opcional)</button>
      <img id="pFotoPrev" class="photo-preview" alt="" hidden>
      <p class="hint">Studio lo carga como producto nuevo (costo estimado como siempre).</p>
      <button class="primary" id="pOk">Agregar</button><p id="sheetMsg" class="msg err"></p>`);
    let blob = null;
    $("#pFotoBtn").onclick = () => $("#pFoto").click();
    $("#pFoto").onchange = async () => { const f = $("#pFoto").files[0]; if (!f) return;
      try { blob = await reducir(f); const pv = $("#pFotoPrev"); pv.src = URL.createObjectURL(blob); pv.hidden = false; } catch (_) { $("#sheetMsg").textContent = "No se pudo leer la foto."; } };
    $("#pOk").onclick = () => {
      const nombre = $("#pNombre").value.trim(), precio = num($("#pPrecio").value), cant = Math.max(1, Math.floor(num($("#pCant").value) || 1));
      if (nombre.length < 2) { $("#sheetMsg").textContent = "Escribe el nombre."; return; }
      if (!(precio > 0)) { $("#sheetMsg").textContent = "Escribe el precio."; return; }
      lineas.push({ id: "", nombre, variante: "", variante_clave: "", precio, cantidad: cant, fotoBlob: blob });
      cerrar(); pintarLineas();
    };
  };

  function pintarLineas() {
    $("#lineas").innerHTML = lineas.map((l, i) => `<div class="linea">
      <div class="ln-top"><b>${esc(l.nombre)}${l.variante ? ` <small>· ${esc(l.variante)}</small>` : ""}${l.id ? "" : " <small>(personalizado)</small>"}</b>
        <button type="button" class="quitar" data-q="${i}">Quitar</button></div>
      <div class="ln-row"><div><label>Precio c/u</label><input inputmode="decimal" data-precio="${i}" value="${l.precio.toFixed(2)}"></div>
        <div><label>Cantidad</label><input inputmode="numeric" data-cant="${i}" value="${l.cantidad}"></div>
        <div><label>Subtotal</label><b>${soles(l.precio * l.cantidad)}</b></div></div></div>`).join("");
    $("#lineas").querySelectorAll("[data-q]").forEach((b) => b.onclick = () => { lineas.splice(+b.dataset.q, 1); pintarLineas(); });
    $("#lineas").querySelectorAll("[data-precio]").forEach((inp) => inp.onchange = () => { lineas[+inp.dataset.precio].precio = r2(num(inp.value)); pintarLineas(); });
    $("#lineas").querySelectorAll("[data-cant]").forEach((inp) => inp.onchange = () => { lineas[+inp.dataset.cant].cantidad = Math.max(1, Math.floor(num(inp.value) || 1)); pintarLineas(); });
    resumen();
  }

  // ------------------------------------------------------------------ 3. condiciones
  document.querySelectorAll("#medios [data-medio]").forEach((b) => b.onclick = () => {
    medio = b.dataset.medio; document.querySelectorAll("#medios [data-medio]").forEach((x) => x.classList.toggle("on", x === b)); resumen();
  });
  ["#descuento", "#pagoMonto"].forEach((s) => $(s).oninput = resumen);
  $("#plazo").onchange = fechaPorPlazo;
  function fechaPorPlazo() {
    const dias = +$("#plazo").selectedOptions[0].dataset.dias || 3;
    const d = new Date(); let n = 0;
    while (n < dias) { d.setDate(d.getDate() + 1); if (d.getDay() !== 0 && d.getDay() !== 6) n++; }
    $("#fechaEntrega").value = d.toISOString().slice(0, 10);
  }
  function totales() {
    const subtotal = r2(lineas.reduce((a, l) => a + l.precio * l.cantidad, 0));
    const descuento = r2(Math.min(num($("#descuento").value), subtotal));
    const total = r2(subtotal - descuento);
    const pagado = r2(num($("#pagoMonto").value));
    return { subtotal, descuento, total, pagado, saldo: r2(Math.max(0, total - pagado)) };
  }
  function resumen() {
    const t = totales();
    $("#resumenVenta").innerHTML = `<div><span>Total${t.descuento ? " (con descuento)" : ""}</span><span class="grande-n">${soles(t.total)}</span></div>
      <div><span>Pagó</span><span>${soles(t.pagado)}</span></div><div><span>Saldo</span><span>${soles(t.saldo)}</span></div>`;
    let falta = "";
    if (!cliente) falta = "Elige el cliente.";
    else if (!lineas.length) falta = "Agrega al menos un producto.";
    else if (t.pagado > t.total + 0.009) falta = "El pago es mayor que el total.";
    else if (t.pagado > 0 && !medio) falta = "Elige por dónde te pagó.";
    $("#registrar").disabled = !!falta;
    $("#msg").textContent = falta && (cliente || lineas.length) ? falta : "";
  }

  // ------------------------------------------------------------------ registrar
  $("#registrar").onclick = async () => {
    const btn = $("#registrar"); btn.disabled = true; btn.textContent = "Registrando…"; $("#msg").textContent = "";
    try {
      // Fotos de productos personalizados → almacenamiento público (van en el PDF y Studio las ve).
      for (const l of lineas) {
        if (l.fotoBlob && !l.fotoUrl) {
          const ruta = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID().slice(0, 18)}.jpg`;
          const up = await sb.storage.from("panel-productos").upload(ruta, l.fotoBlob, { contentType: "image/jpeg", upsert: false });
          if (!up.error) l.fotoUrl = sb.storage.from("panel-productos").getPublicUrl(ruta).data.publicUrl;
        }
      }
      const t = totales();
      const r = await sb.rpc("panel_venta_crear", { p: {
        registro: cliente.import_code,
        items: lineas.map((l) => ({ id: l.id, nombre: l.nombre, variante: l.variante, variante_clave: l.variante_clave,
                                    precio: l.precio, cantidad: l.cantidad, foto: l.fotoUrl || (l.foto ? location.origin + l.foto : "") })),
        descuento: t.descuento, pago_monto: t.pagado, pago_medio: medio, plazo: $("#plazo").value,
        fecha_entrega: $("#fechaEntrega").value, nota: $("#nota").value } });
      if (r.error) throw new Error(r.error.message);
      await resultado(r.data);
    } catch (err) {
      btn.textContent = "Registrar pedido"; resumen();
      $("#msg").textContent = err.message || "No se pudo registrar.";
      return;
    }
    btn.textContent = "Registrar pedido"; resumen();
  };

  async function resultado(p) {
    abrir("Pedido " + p.codigo, `<div class="alert good"><div class="big-icon">✓</div><h2>PEDIDO ${esc(p.codigo)}</h2>
      <p>${esc(titulo(cliente.full_name))} · ${soles(p.total)}</p><p class="where">Ya está en Studio, en «Pedidos web por validar».</p></div>
      <p class="hint" id="pdfEstado">Preparando la nota en PDF…</p><div class="acciones" id="acciones"></div>`);
    let v, blob;
    try { v = await armarNota(p); blob = N.generar(v); }
    catch (err) { $("#pdfEstado").textContent = "El pedido quedó registrado, pero no se pudo armar el PDF (" + (err.message || err) + "). Puedes generarlo desde Studio."; return; }
    const file = new File([blob], `Nota de venta ${p.codigo}.pdf`, { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const texto = mensajeWhatsApp(p, v);
    const tel = String(cliente.phone || "").replace(/\D/g, "");
    const wa = `https://wa.me/${tel.length === 9 ? "51" + tel : tel}?text=${encodeURIComponent(texto)}`;
    $("#pdfEstado").textContent = "Listo. Envía la nota y el mensaje al cliente:";
    $("#acciones").innerHTML = `<button class="btn-ok" id="compartir">💬 Enviar nota PDF + mensaje</button>
      <a class="ghost" href="${wa}" target="_blank" rel="noopener">Enviar solo el mensaje por WhatsApp</a>
      <a class="ghost" href="${url}" download="Nota de venta ${esc(p.codigo)}.pdf" target="_blank">📄 Ver / descargar PDF</a>
      <button class="ghost" id="nuevo">Registrar otra venta</button>`;
    $("#compartir").onclick = async () => {
      try { await navigator.clipboard.writeText(texto); } catch (_) { /* sin portapapeles */ }
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], text: texto }); return; } catch (err) { if (err.name === "AbortError") return; }
      }
      window.open(wa, "_blank");
    };
    $("#nuevo").onclick = () => location.reload();
  }

  // Datos de la nota (mismos textos y etiquetas que Studio).
  async function armarNota(p) {
    const c = p.cliente, metodo = (c.delivery_method || "").toLowerCase();
    const esEnvio = !!METODOS[metodo] && metodo !== "pickup";
    const carrier = metodo === "olva" ? "Olva" : "Shalom";
    const rcp = c.ship_to_other && c.recipient_name
      ? { nombre: titulo(c.recipient_name), doc: c.recipient_document_number, tipo: DOCS[c.recipient_document_type] || "DNI", tel: c.recipient_phone }
      : { nombre: titulo(c.full_name), doc: c.document_number, tipo: DOCS[c.document_type] || "DNI", tel: c.phone };
    const det = [rcp.doc ? `${rcp.tipo} ${rcp.doc}` : "", N.phoneText(rcp.tel)].filter(Boolean).join(" · ");
    const direccion = [c.local_district, [c.local_address, c.local_reference].filter(Boolean).join(" - ")].filter(Boolean).join(" - ");
    const fotos = [];
    for (const l of lineas) {
      const src = l.fotoBlob || l.foto;
      if (!src) continue;
      try { fotos.push({ nombre: l.nombre + (l.variante ? " · " + l.variante : ""), ...(await aJpeg(src, 1600)) }); } catch (_) { /* sin foto */ }
    }
    return {
      codigo: "Pedido " + p.codigo, fechaISO: new Date().toISOString().slice(0, 10),
      cliente: { nombre: titulo(c.full_name), telefono: c.phone, docTipo: DOCS[c.document_type] || "DNI", doc: c.document_number, correo: c.email },
      items: p.items.map((it) => ({ nombre: it.nombre + (it.variante ? ` (${it.variante})` : ""), cantidad: it.cantidad, precio: it.precio, subtotal: it.subtotal })),
      subtotal: +p.subtotal, descuento: +p.descuento, total: +p.total, pagado: +p.pagado, saldo: +p.saldo,
      medioPago: MEDIOS[medio] || "-", metodoEnvio: METODOS[metodo] || "", esEnvio, direccion,
      envioFilas: metodo === "shalom" || metodo === "olva"
        ? [["Destino", `${carrier} ${c.shalom_department || "Por confirmar"}`], [`Agencia ${carrier}`, c.shalom_name || "Por confirmar"], ["Direccion de la agencia", c.shalom_address || "Por confirmar"]]
        : (direccion ? [["Direccion de envio", direccion]] : []),
      fechaEntrega: $("#fechaEntrega").value,
      recibeEtiqueta: metodo === "shalom" || metodo === "olva" ? "Recogera" : "Recibira",
      recibe: det ? `${rcp.nombre} (${det})` : rcp.nombre,
      plazo: $("#plazo").value, logo: await aJpeg("/panel/venta/logo-nota.jpg", 1200).catch(() => null), fotos, redes: REDES, cuentas: CUENTAS
    };
  }

  // Mensaje de «pedido recibido» de Studio (build_order_confirmation_message), sin enlace de seguimiento.
  function mensajeWhatsApp(p, v) {
    const nombre = (titulo(cliente.full_name).split(" ")[0]) || "";
    const nombres = [...new Set(p.items.map((i) => i.nombre))];
    const resumenP = nombres.length <= 3 ? nombres.join(" / ") : nombres.slice(0, 3).join(" / ") + ` / +${nombres.length - 3} mas`;
    const metodo = (p.cliente.delivery_method || "").toLowerCase();
    const destino = metodo === "pickup" ? "Recojo en tienda"
      : metodo === "shalom" || metodo === "olva" ? `Envío por ${metodo === "olva" ? "Olva" : "Shalom"}${p.cliente.shalom_department ? " a " + p.cliente.shalom_department : ""}`
      : metodo === "indriver" ? "Envío local por InDrive" : "";
    const lines = [nombre ? `Hola ${nombre}:\n` : "Hola:\n", "Tu pedido ha sido recibido ✅\n", `🧾 Pedido: ${resumenP}`,
      `💰 Precio: ${soles(p.total)}`, `✅ Abonado: ${soles(p.pagado)}`, `🕒 Pendiente por abonar: ${soles(p.saldo)}`];
    if (destino) lines.push(`🚚 ${destino}`);
    if (v.fechaEntrega) {
      const d = new Date(v.fechaEntrega + "T12:00:00");
      const dia = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"][d.getDay()];
      lines.push(`📅 Entrega tentativa, a más tardar: ${dia} ${N.fechaCorta(v.fechaEntrega)}`);
    }
    lines.push("", "📎 Te adjunto el PDF con la nota de venta parcial.", "", "Cualquier consulta me la haces saber. Gracias por confiar en BoomArt.");
    return lines.join("\n");
  }

  // ------------------------------------------------------------------ resumen del día (19-dic-2026)
  // Ventas y cobros (de lo que Studio sincroniza), envíos de Mónica (misma regla que su app), pedidos web por
  // validar y enlaces de compra usados. Avisa en grande los enlaces nuevos desde la última vez que se vio.
  const limaHoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());
  const hora = (iso) => new Date(iso).toLocaleString("es-PE", { timeZone: "America/Lima", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const waCli = (tel) => { const d = String(tel || "").replace(/\D/g, ""); return /^9\d{8}$/.test(d) ? "51" + d : d; };
  let cargandoRes = false;
  const vistoAlAbrir = localStorage.getItem("venta_enlaces_visto") || ""; // los avisos se quedan hasta la próxima apertura
  async function cargarResumen() {
    if (cargandoRes) return; cargandoRes = true;
    try {
      const [r, re] = await Promise.all([sb.rpc("panel_resumen"), sb.rpc("envios_lista", { p_dias: 7 })]);
      if (r.error) throw r.error;
      pintarResumen(r.data || {}, re.error ? null : (re.data || {}));
    } catch (_) {
      $("#resGrid").innerHTML = `<p class="msg err">No se pudo cargar el resumen.</p>`;
    } finally { cargandoRes = false; }
  }
  function pintarResumen(d, env) {
    const hoy = limaHoy();
    const pend = env ? (env.envios || []).filter((e) => !e.enviado) : [];
    const conFecha = pend.filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(String(e.fecha_prometida || "").slice(0, 10)));
    const paraHoy = conFecha.filter((e) => e.fecha_prometida.slice(0, 10) <= hoy);
    const atrasados = paraHoy.filter((e) => e.fecha_prometida.slice(0, 10) < hoy).length;
    const pv = d.por_validar || [], pc = d.por_cobrar || {};
    const card = (icono, valor, etiqueta, extra, hot, href) => `<${href ? `a href="${href}"` : "div"} class="res-card${hot ? " hot" : ""}">
        <span>${icono} ${etiqueta}</span><b>${valor}</b>${extra ? `<small>${extra}</small>` : ""}</${href ? "a" : "div"}>`;
    $("#resGrid").innerHTML = [
      card("💵", soles(d.ventas_hoy?.total || 0), "Vendido hoy", `${d.ventas_hoy?.n || 0} venta${d.ventas_hoy?.n === 1 ? "" : "s"}`),
      card("💰", soles(d.cobrado_hoy || 0), "Cobrado hoy", ""),
      card("📦", env ? String(paraHoy.length) : "—", "Envíos para hoy", env ? (atrasados ? `⚠ ${atrasados} atrasado${atrasados > 1 ? "s" : ""}` : `${pend.length} pendiente${pend.length === 1 ? "" : "s"} en total`) : "",
           atrasados > 0, "/panel/envios/?vista=envios"),
      card("🧾", String(pv.length), "Pedidos web por validar", pv.length ? "Valídalos en Studio" : "", pv.length > 0),
      card("⏳", soles(pc.total || 0), "Por cobrar", `${pc.n || 0} venta${pc.n === 1 ? "" : "s"}${pc.enviados ? ` · ${pc.enviados} ya enviada${pc.enviados > 1 ? "s" : ""}` : ""}`, false, "/panel/envios/?vista=cobros"),
      card("📅", soles(d.ventas_mes?.total || 0), "Vendido este mes", `${d.ventas_mes?.n || 0} ventas`),
    ].join("");

    // Avisos: enlaces usados que todavía no viste, y pagos que Mónica reportó.
    const usados = d.enlaces_usados || [];
    const nuevos = usados.filter((e) => String(e.usado_en) > vistoAlAbrir);
    $("#resAvisos").innerHTML = nuevos.map((e) => `<div class="res-aviso${e.pagado ? " pagado" : ""}">
        <b>🔗 ${e.pagado ? "¡Enlace PAGADO!" : "Enlace usado (pago por revisar)"} · ${esc(e.nombre)}</b>
        ${esc(e.cliente || "Cliente")} · ${esc(e.pedido)} · ${soles(e.total || 0)} · ${esc(hora(e.usado_en))}</div>`).join("")
      + (d.pagos_reportados ? `<div class="res-aviso"><b>💬 Mónica reportó ${d.pagos_reportados} pago${d.pagos_reportados > 1 ? "s" : ""}</b>Regístralo${d.pagos_reportados > 1 ? "s" : ""} en Studio → Pagos del celular.</div>` : "");
    if (usados.length) localStorage.setItem("venta_enlaces_visto", String(usados[0].usado_en));

    // Listas cortas: pedidos por validar (con WhatsApp al cliente) y enlaces usados de la semana.
    const filaPv = (p) => `<div class="res-fila"><div><b>${esc(p.codigo)}</b>${p.pagado ? '<span class="res-tag ok">PAGADO</span>' : ""}${p.enlaces?.length ? '<span class="res-tag">🔗 enlace</span>' : ""}
        <small>${esc(p.cliente || "—")} · ${soles(p.total || 0)} · ${esc(p.medio)} · ${esc(hora(p.creado_en))}</small></div>
        ${waCli(p.telefono) ? `<a href="https://wa.me/${waCli(p.telefono)}" target="_blank" rel="noopener">WhatsApp</a>` : ""}</div>`;
    const filaEnl = (e) => `<div class="res-fila"><div><b>${esc(e.nombre)}</b>${e.pagado ? '<span class="res-tag ok">PAGADO</span>' : `<span class="res-tag">${esc(e.estado_pedido || "")}</span>`}
        <small>${esc(e.cliente || "—")} · ${esc(e.pedido)} · ${soles(e.total || 0)} · ${esc(hora(e.usado_en))}</small></div></div>`;
    $("#resListas").innerHTML = (pv.length ? `<div class="res-lista"><h3>🧾 Por validar en Studio</h3>${pv.slice(0, 8).map(filaPv).join("")}</div>` : "")
      + (usados.length ? `<div class="res-lista"><h3>🔗 Enlaces usados esta semana</h3>${usados.slice(0, 8).map(filaEnl).join("")}</div>` : "");

    const sync = d.sincronizado_en ? new Date(d.sincronizado_en) : null;
    const viejo = sync && Date.now() - sync.getTime() > 45 * 60e3;
    $("#resNota").textContent = (d.enlaces_activos ? `${d.enlaces_activos} enlace${d.enlaces_activos > 1 ? "s" : ""} activo${d.enlaces_activos > 1 ? "s" : ""}. ` : "")
      + (!sync ? "" : viejo ? `⚠ Studio no se sincroniza desde ${hora(sync)}: ventas y cobros pueden estar atrasados.` : `Ventas y cobros de Studio al ${hora(sync)}`);
  }
  $("#resRefrescar").onclick = cargarResumen;
  document.addEventListener("visibilitychange", () => { if (!document.hidden && dentro) cargarResumen(); });

  // ------------------------------------------------------------------ enlaces de compra (18-dic-2026)
  // Producto personalizado que el cliente compra solo en boomart.pe/pedido/?p=CODIGO, con la ruleta y el pago
  // normal de la web (Yape/Plin o Culqi). Un solo uso; vence a los días elegidos. Llega a Studio como pedido web.
  const urlEnlace = (c) => `https://boomart.pe/pedido/?p=${c}`;
  const ESTADOS = { activo: "Activo", usado: "Usado", anulado: "Anulado", vencido: "Vencido" };
  const textoEnlace = (e) => [`¡Hola! Te comparto el enlace para tu pedido personalizado en BoomArt:`, "",
    `🛠️ ${e.nombre}${e.cantidad > 1 ? ` (${e.cantidad} unidades)` : ""}`, `💰 ${soles(e.precio * e.cantidad)}`, "",
    `👉 ${urlEnlace(e.codigo)}`, "",
    "Ahí eliges tu medio de pago (Yape, Plin, transferencia o tarjeta), registras tus datos y giras la ruleta de descuento. 🎡",
    `El enlace es válido hasta el ${new Date(e.vence_en).toLocaleDateString("es-PE", { day: "numeric", month: "long" })}.`].join("\n");
  const waEnlace = (e) => "https://wa.me/?text=" + encodeURIComponent(textoEnlace(e));
  async function copiar(t, btn) {
    try { await navigator.clipboard.writeText(t); if (btn) { const o = btn.textContent; btn.textContent = "¡Copiado!"; setTimeout(() => (btn.textContent = o), 1500); } }
    catch (_) { prompt("Copia el enlace:", t); }
  }
  function verEnlace(e) {
    abrir("Enlace listo", `<p class="hint">${esc(e.nombre)} · ${e.cantidad > 1 ? `${e.cantidad} × ${soles(e.precio)} = ` : ""}<b>${soles(e.precio * e.cantidad)}</b></p>
      <div class="enlace-url">${esc(urlEnlace(e.codigo))}</div>
      <div class="acciones">
        <a class="primary" href="${esc(waEnlace(e))}" target="_blank" rel="noopener">Enviar por WhatsApp</a>
        <button type="button" class="ghost" id="eCopiar">Copiar enlace</button>
        <button type="button" class="ghost" id="eCopiarMsj">Copiar mensaje completo</button>
        <a class="ghost" href="${esc(urlEnlace(e.codigo))}" target="_blank" rel="noopener">Ver como el cliente</a>
      </div>
      <p class="hint">Un solo uso. Válido hasta el ${esc(new Date(e.vence_en).toLocaleDateString("es-PE", { day: "numeric", month: "long" }))}. Puedes anularlo en «Mis enlaces».</p>`);
    $("#eCopiar").onclick = (ev) => copiar(urlEnlace(e.codigo), ev.currentTarget);
    $("#eCopiarMsj").onclick = (ev) => copiar(textoEnlace(e), ev.currentTarget);
  }

  $("#btnEnlace").onclick = () => {
    abrir("Crear enlace de compra", `<label for="eNombre">Nombre del producto</label><input id="eNombre" maxlength="150" placeholder="Ej.: Casco espartano personalizado">
      <label for="ePrecio">Precio por unidad (S/)</label><input id="ePrecio" inputmode="decimal" placeholder="0.00">
      <label for="eCant">Cantidad</label><input id="eCant" inputmode="numeric" value="1">
      <label for="eDesc">Detalle para el cliente (opcional)</label><input id="eDesc" maxlength="500" placeholder="Ej.: acabado dorado envejecido, talla adulto">
      <label for="eDias">Válido por</label><select id="eDias"><option value="3">3 días</option><option value="7" selected>7 días</option><option value="15">15 días</option><option value="30">30 días</option></select>
      <input id="eFoto" type="file" accept="image/*" hidden>
      <button class="photo-btn" type="button" id="eFotoBtn">📷 Foto del producto (opcional)</button>
      <img id="eFotoPrev" class="photo-preview" alt="" hidden>
      <p class="hint" id="eTotal"></p>
      <button class="primary" id="eOk">Crear enlace</button><p id="sheetMsg" class="msg err"></p>`);
    let blob = null;
    const total = () => { const p = num($("#ePrecio").value), c = Math.max(1, Math.floor(num($("#eCant").value) || 1));
      $("#eTotal").textContent = p > 0 ? `El cliente verá: ${c > 1 ? `${c} × ${soles(p)} = ` : ""}${soles(p * c)} (antes de la ruleta).` : ""; };
    $("#ePrecio").oninput = total; $("#eCant").oninput = total;
    $("#eFotoBtn").onclick = () => $("#eFoto").click();
    $("#eFoto").onchange = async () => { const f = $("#eFoto").files[0]; if (!f) return;
      try { blob = await reducir(f); const pv = $("#eFotoPrev"); pv.src = URL.createObjectURL(blob); pv.hidden = false; } catch (_) { $("#sheetMsg").textContent = "No se pudo leer la foto."; } };
    $("#eOk").onclick = async () => {
      const nombre = $("#eNombre").value.trim(), precio = r2(num($("#ePrecio").value)), cantidad = Math.min(20, Math.max(1, Math.floor(num($("#eCant").value) || 1)));
      if (nombre.length < 2) { $("#sheetMsg").textContent = "Escribe el nombre."; return; }
      if (!(precio >= 1)) { $("#sheetMsg").textContent = "Escribe el precio."; return; }
      const btn = $("#eOk"); btn.disabled = true; btn.textContent = "Creando…"; $("#sheetMsg").textContent = "";
      try {
        let foto = "";
        if (blob) {
          const ruta = `${new Date().toISOString().slice(0, 7)}/enlace-${crypto.randomUUID().slice(0, 18)}.jpg`;
          const up = await sb.storage.from("panel-productos").upload(ruta, blob, { contentType: "image/jpeg", upsert: false });
          if (up.error) throw new Error("No se pudo subir la foto. Inténtalo otra vez o créalo sin foto.");
          foto = sb.storage.from("panel-productos").getPublicUrl(ruta).data.publicUrl;
        }
        const r = await sb.rpc("panel_enlace_crear", { p: { nombre, precio, cantidad, foto, descripcion: $("#eDesc").value.trim(), dias: +$("#eDias").value } });
        if (r.error) throw new Error(r.error.message || "No se pudo crear el enlace.");
        verEnlace(r.data);
      } catch (err) {
        $("#sheetMsg").textContent = err.message || "No se pudo crear el enlace.";
        btn.disabled = false; btn.textContent = "Crear enlace";
      }
    };
  };

  $("#btnMisEnlaces").onclick = async () => {
    abrir("Mis enlaces", `<p class="hint">Cargando…</p>`);
    const r = await sb.rpc("panel_enlaces");
    if (r.error) { $("#sheetBody").innerHTML = `<p class="msg err">No se pudo cargar la lista.</p>`; return; }
    const lista = r.data || [];
    $("#sheetBody").innerHTML = lista.length ? `<div class="lista" style="max-height:none">${lista.map((e, i) => `<div class="enl">
        <div class="fila"><b>${esc(e.nombre)}</b><span class="estado ${esc(e.estado)}">${esc(ESTADOS[e.estado] || e.estado)}</span></div>
        <small>${e.cantidad > 1 ? `${e.cantidad} × ${soles(e.precio)} = ` : ""}${soles(e.precio * e.cantidad)} · ${esc(e.codigo)}
          ${e.estado === "usado" ? ` · pedido <b>${esc(e.pedido_codigo)}</b>` : ` · vence ${esc(new Date(e.vence_en).toLocaleDateString("es-PE", { day: "numeric", month: "short" }))}`}</small>
        ${e.estado === "activo" ? `<div class="botones"><button type="button" data-ver="${i}">Compartir</button>
          <button type="button" data-anular="${i}" style="color:var(--red)">Anular</button></div>` : ""}
      </div>`).join("")}</div>` : `<p class="hint">Todavía no creaste enlaces.</p>`;
    $("#sheetBody").querySelectorAll("[data-ver]").forEach((b) => b.onclick = () => verEnlace(lista[+b.dataset.ver]));
    $("#sheetBody").querySelectorAll("[data-anular]").forEach((b) => b.onclick = async () => {
      const e = lista[+b.dataset.anular];
      if (!confirm(`¿Anular el enlace de «${e.nombre}»? El cliente ya no podrá pagarlo.`)) return;
      b.disabled = true;
      const a = await sb.rpc("panel_enlace_anular", { p_codigo: e.codigo });
      if (a.error) { alert("No se pudo anular."); b.disabled = false; return; }
      $("#btnMisEnlaces").onclick();
    });
  };

  // ------------------------------------------------------------------ imágenes → JPEG
  function aJpeg(src, max) {
    return new Promise((resolve, reject) => {
      const im = new Image();
      im.crossOrigin = "anonymous";
      im.onload = () => {
        const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
        const cv = document.createElement("canvas"); cv.width = Math.round(im.naturalWidth * k); cv.height = Math.round(im.naturalHeight * k);
        const ctx = cv.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(im, 0, 0, cv.width, cv.height);
        cv.toBlob(async (b) => { if (!b) return reject(new Error("jpeg")); resolve({ bytes: new Uint8Array(await b.arrayBuffer()), w: cv.width, h: cv.height }); }, "image/jpeg", 0.85);
      };
      im.onerror = () => reject(new Error("img"));
      im.src = src instanceof Blob ? URL.createObjectURL(src) : src;
    });
  }
  function reducir(file) { return aJpeg(file, 1600).then((j) => new Blob([j.bytes], { type: "image/jpeg" })); }

  // ------------------------------------------------------------------ hoja
  function abrir(t, html) { $("#sheetTitle").textContent = t; $("#sheetBody").innerHTML = html; $("#sheet").hidden = false; document.body.style.overflow = "hidden"; }
  function cerrar() { $("#sheet").hidden = true; document.body.style.overflow = ""; }
  $("#sheetClose").onclick = cerrar;

  // ------------------------------------------------------------------ instalar como app (Android)
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/panel/venta/sw.js", { scope: "/panel/venta/" }).catch(() => {});
  let aviso = null;
  window.addEventListener("beforeinstallprompt", (ev) => {
    ev.preventDefault(); aviso = ev;
    if (!localStorage.getItem("venta_instalar_no")) $("#instalar").hidden = false;
  });
  window.addEventListener("appinstalled", () => { $("#instalar").hidden = true; });
  $("#btnInstalar").onclick = async () => { if (!aviso) return; aviso.prompt(); await aviso.userChoice.catch(() => {}); aviso = null; $("#instalar").hidden = true; };
  $("#instalarNo").onclick = () => { localStorage.setItem("venta_instalar_no", "1"); $("#instalar").hidden = true; };
})();
