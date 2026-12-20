/*
 * Seguimiento publico de pedidos (proyecto "seguimiento web de pedidos",
 * Etapa 5). Pagina standalone (seguimiento/index.html): NO usa el cliente
 * de Supabase ni ninguna clave -- solo hace un GET normal a la Edge
 * Function "seguimiento", que ya decide del lado del servidor que campos
 * son seguros de mostrar (nunca dinero, telefono, direccion ni la clave de
 * Shalom). Un token inventado, vencido o revocado da SIEMPRE el mismo
 * mensaje generico "ya no esta disponible" -- nunca se distingue el motivo,
 * a proposito, para no dar pistas de que existio una venta.
 */
(function () {
  "use strict";

  const FUNCTION_URL = "https://sasqusmvysbvqiggdmuj.supabase.co/functions/v1/seguimiento";

  const ETAPAS = {
    tomado: "Pedido recibido, en espera de producción",
    fabricacion: "En fabricación",
    postproduccion: "En postproducción",
    pintado: "En pintado",
    empaquetado: "En empaquetado",
    listo_envio: "Listo para envío",
    listo_recojo: "Listo para recojo",
    enviado_shalom: "Enviado por Shalom",
    enviado_olva: "Enviado por Olva",
  };

  // Bum cuenta la etapa del pedido en un globo (pedido de Adrian, 12-dic-2026):
  // pose ya exportada en assets/bum/, titulo corto y mensaje con su voz. El
  // mensaje usa singular o plural segun cuantas piezas trae el pedido. Sin
  // precios ni montos de envio.
  const BUM = {
    tomado: { pose: "saluda", titulo: "Pedido recibido",
      msg: () => "¡Tu pedido ya está en mi taller! Está en la fila y pronto empiezo a imprimirlo." },
    fabricacion: { pose: "imprime", titulo: "En fabricación",
      msg: (v) => v("Estoy imprimiendo tu pieza capa por capa. Toma su tiempo, pero vale la pena.",
        "Estoy imprimiendo tus piezas capa por capa. Toma su tiempo, pero vale la pena.") },
    postproduccion: { pose: "curioso", titulo: "En postproducción",
      msg: (v) => v("Tu pieza ya salió de mi cama de impresión. Ahora le quitamos los soportes y la lijamos para que quede lisita.",
        "Tus piezas ya salieron de mi cama de impresión. Ahora les quitamos los soportes y las lijamos para que queden lisitas.") },
    pintado: { pose: "emocionado", titulo: "En pintado",
      msg: (v) => v("¡Hora del color! Tu pieza se está pintando a mano, con paciencia.",
        "¡Hora del color! Tus piezas se están pintando a mano, con paciencia.") },
    empaquetado: { pose: "orgulloso", titulo: "En empaquetado",
      msg: (v) => v("La estoy empacando bien protegida para que te llegue perfecta.",
        "Las estoy empacando bien protegidas para que te lleguen perfectas.") },
    listo_envio: { pose: "orgulloso", titulo: "¡Listo para envío!",
      msg: () => "¡Tu pedido está listo! Te escribimos por WhatsApp para coordinar el envío." },
    listo_recojo: { pose: "orgulloso", titulo: "¡Listo para recojo!",
      msg: () => "¡Tu pedido está listo para que pases por él! Coordinamos tu recojo por WhatsApp." },
    enviado_shalom: { pose: "emocionado", titulo: "Enviado por Shalom",
      msg: (v) => v("¡Ya va en camino! Me despedí de tu pieza con orgullo: que la disfrutes.",
        "¡Ya van en camino! Me despedí de tus piezas con orgullo: que las disfrutes.") },
    enviado_olva: { pose: "emocionado", titulo: "Enviado por Olva",
      msg: (v) => v("¡Ya va en camino! Me despedí de tu pieza con orgullo: que la disfrutes.",
        "¡Ya van en camino! Me despedí de tus piezas con orgullo: que las disfrutes.") },
  };
  const BUM_OTRO = { pose: "saluda", titulo: "Tu pedido está en proceso",
    msg: () => "Tu pedido está en mi taller. Cualquier novedad te la contamos por WhatsApp." };

  // Iconos por etapa (trazo simple, heredan color via currentColor) y check
  // de "listo" para los pasos ya cumplidos. Cadenas fijas definidas aca
  // mismo (no vienen de datos externos), por eso es seguro usarlas con
  // innerHTML.
  const ICONO_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7"/></svg>';
  const ICONOS = {
    tomado: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="12" height="16" rx="2"/><path d="M9 4V3a1 1 0 011-1h4a1 1 0 011 1v1"/><path d="M9 10h6M9 14h6M9 18h3"/></svg>',
    fabricacion: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9V3h12v6"/><rect x="4" y="9" width="16" height="8" rx="1"/><rect x="7" y="14" width="10" height="7"/></svg>',
    postproduccion: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a4 4 0 00-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 005.4-5.4l-2.5 2.5-2-2 2.5-2.5z"/></svg>',
    pintado: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="13" height="6" rx="1"/><path d="M8 10v4a2 2 0 002 2h1v4"/></svg>',
    empaquetado: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>',
    listo_envio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="7" width="13" height="9"/><path d="M14 10h4l3 3v3h-7z"/><circle cx="6" cy="18" r="1.6"/><circle cx="17" cy="18" r="1.6"/></svg>',
    listo_recojo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10l9-7 9 7"/><path d="M5 9v10h14V9"/></svg>',
    enviado_shalom: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="7" width="13" height="9"/><path d="M14 10h4l3 3v3h-7z"/><circle cx="6" cy="18" r="1.6"/><circle cx="17" cy="18" r="1.6"/></svg>',
    enviado_olva: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="7" width="13" height="9"/><path d="M14 10h4l3 3v3h-7z"/><circle cx="6" cy="18" r="1.6"/><circle cx="17" cy="18" r="1.6"/></svg>',
  };

  // Que pasos mostrar segun el metodo de envio -- local nunca muestra un
  // paso "enviado" aparte (es transitorio, se cierra casi al toque); Shalom
  // si, porque ahi el envio dura dias y el cliente quiere verlo.
  const STEPS_BY_METODO = {
    local: ["tomado", "fabricacion", "postproduccion", "pintado", "empaquetado", "listo_envio"],
    recojo: ["tomado", "fabricacion", "postproduccion", "pintado", "empaquetado", "listo_recojo"],
    shalom: ["tomado", "fabricacion", "postproduccion", "pintado", "empaquetado", "listo_envio", "enviado_shalom"],
    olva: ["tomado", "fabricacion", "postproduccion", "pintado", "empaquetado", "listo_envio", "enviado_olva"],
  };

  const loadingEl = document.querySelector("#trackerLoading");
  const notFoundEl = document.querySelector("#trackerNotFound");
  const contentEl = document.querySelector("#trackerContent");
  const saludoEl = document.querySelector("#trackerSaludo");
  const headlineEl = document.querySelector("#trackerHeadline");
  const bumEl = document.querySelector("#trackerBum");
  const bumMsgEl = document.querySelector("#trackerBumMsg");
  const updatedEl = document.querySelector("#trackerUpdated");
  const stepsEl = document.querySelector("#trackerSteps");
  const shalomNoteEl = document.querySelector("#trackerShalomNote");
  const olvaNoteEl = document.querySelector("#trackerOlvaNote");
  const direccionWrapEl = document.querySelector("#trackerDireccion");
  const direccionTextoEl = document.querySelector("#trackerDireccionTexto");
  const productsWrapEl = document.querySelector("#trackerProducts");
  const productsListEl = document.querySelector("#trackerProductsList");
  const pagoWrapEl = document.querySelector("#trackerPago");
  const pagoTotalEl = document.querySelector("#trackerPagoTotal");
  const pagoAbonadoEl = document.querySelector("#trackerPagoAbonado");
  const pagoPendienteEl = document.querySelector("#trackerPagoPendiente");

  const errorEl = document.querySelector("#trackerError");
  const retryBtn = document.querySelector("#trackerRetry");

  function showNotFound() {
    loadingEl.hidden = true;
    contentEl.hidden = true;
    if (errorEl) errorEl.hidden = true;
    notFoundEl.hidden = false;
  }

  // Falla de carga (sin internet, el servidor tarda o responde mal): se
  // avisa distinto de "no disponible" para que el cliente no crea que su
  // pedido se perdio cuando solo fallo la conexion (pedido de Adrian,
  // 20-dic-2026).
  function showError() {
    loadingEl.hidden = true;
    contentEl.hidden = true;
    notFoundEl.hidden = true;
    if (!errorEl) {
      showNotFound();
      return;
    }
    errorEl.hidden = false;
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // Una consulta con tope de tiempo. Devuelve:
  //   { estado: "ok", data }          -> el seguimiento existe
  //   { estado: "no_disponible" }     -> la funcion contesto que el token no
  //                                      existe o fue revocado (respuesta
  //                                      {"disponible": false})
  //   { estado: "falla" }             -> cualquier otra cosa: sin red, tiempo
  //                                      agotado, error 5xx/429, cuerpo que no
  //                                      es JSON, etc.
  async function consultar(token) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 12000) : null;
    try {
      const resp = await fetch(`${FUNCTION_URL}?t=${encodeURIComponent(token)}`, {
        headers: { Accept: "application/json" },
        signal: controller ? controller.signal : undefined,
      });
      let body = null;
      try {
        body = await resp.json();
      } catch (err) {
        body = null;
      }
      if (body && body.disponible === true && resp.ok) return { estado: "ok", data: body };
      // Solo la respuesta propia de la funcion ({"disponible": false}) cuenta
      // como "no disponible". Un 404 del gateway, un 500 o una pagina de
      // error no traen ese cuerpo y se tratan como falla de carga.
      if (body && body.disponible === false) return { estado: "no_disponible" };
      return { estado: "falla" };
    } catch (err) {
      return { estado: "falla" };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // Hasta 3 intentos automaticos (0, 1.5 y 4 s de espera) antes de mostrar
  // el aviso de falla; un tropiezo momentaneo no se le muestra al cliente.
  async function consultarConReintentos(token) {
    const esperas = [0, 1500, 4000];
    let ultimo = { estado: "falla" };
    for (const espera of esperas) {
      if (espera) await sleep(espera);
      ultimo = await consultar(token);
      if (ultimo.estado !== "falla") return ultimo;
    }
    return ultimo;
  }

  function formatUpdated(iso) {
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return "";
      return d.toLocaleString("es-PE", { dateStyle: "medium", timeStyle: "short" });
    } catch (err) {
      return "";
    }
  }

  function money(value) {
    return `S/ ${Number(value || 0).toFixed(2)}`;
  }

  function renderSteps(metodo, etapaActual, pintadoAplica) {
    let steps = STEPS_BY_METODO[metodo] || STEPS_BY_METODO.local;
    // Si ninguna pieza del pedido lleva pintura, el paso "En pintado" se
    // omite del todo en vez de mostrar un texto de excepcion confuso.
    if (pintadoAplica === false) steps = steps.filter((code) => code !== "pintado");
    const currentIndex = steps.indexOf(etapaActual);
    stepsEl.innerHTML = "";
    steps.forEach((code, index) => {
      const li = document.createElement("li");
      li.className = "tracker-step";
      const done = currentIndex >= 0 && index < currentIndex;
      if (done) li.classList.add("is-done");
      if (index === currentIndex) li.classList.add("is-current");

      const dot = document.createElement("span");
      dot.className = "tracker-step__dot";
      dot.setAttribute("aria-hidden", "true");
      dot.innerHTML = done ? ICONO_CHECK : (ICONOS[code] || "");

      const label = document.createElement("span");
      label.className = "tracker-step__label";
      label.textContent = ETAPAS[code] || code;

      li.appendChild(dot);
      li.appendChild(label);
      stepsEl.appendChild(li);
    });
  }

  function renderProducts(productos) {
    if (!Array.isArray(productos) || productos.length < 1) {
      productsWrapEl.hidden = true;
      return;
    }
    productsListEl.innerHTML = "";
    productos.forEach((p) => {
      const li = document.createElement("li");
      li.className = "tracker-products__item";

      // Solo se agrega la foto si vino una URL https valida -- si el
      // producto no esta sincronizado con el catalogo web se omite, nunca
      // se inventa una imagen.
      const imagen = (p && typeof p.imagen === "string" && p.imagen.startsWith("https://")) ? p.imagen : "";
      if (imagen) {
        const img = document.createElement("img");
        img.className = "tracker-products__img";
        img.src = imagen;
        img.alt = "";
        img.loading = "lazy";
        li.appendChild(img);
      }

      const info = document.createElement("div");
      info.className = "tracker-products__info";
      const nombre = document.createElement("span");
      nombre.className = "tracker-products__nombre";
      nombre.textContent = (p && p.nombre) || "Producto";
      const etapa = document.createElement("span");
      etapa.className = "tracker-products__etapa";
      etapa.textContent = (p && ETAPAS[p.etapa]) || (p && p.etapa) || "";
      info.appendChild(nombre);
      info.appendChild(etapa);

      li.appendChild(info);
      productsListEl.appendChild(li);
    });
    productsWrapEl.hidden = false;
  }

  async function init() {
    const params = new URLSearchParams(window.location.search);
    const token = (params.get("t") || "").trim();
    if (!token) {
      showNotFound();
      return;
    }

    // Mientras se (re)intenta se vuelve a mostrar "Bum esta buscando...".
    loadingEl.hidden = false;
    notFoundEl.hidden = true;
    contentEl.hidden = true;
    if (errorEl) errorEl.hidden = true;

    const resultado = await consultarConReintentos(token);
    if (resultado.estado === "falla") {
      showError();
      return;
    }
    if (resultado.estado !== "ok") {
      showNotFound();
      return;
    }
    const data = resultado.data;

    // Solo el nombre de pila en el saludo -- el nombre completo se ve
    // formal/impersonal aqui, a pedido explicito de Adrian (2026-09-24).
    const nombreCliente = (data.nombre_cliente || "").trim();
    const primerNombre = nombreCliente.split(/\s+/)[0] || "";
    saludoEl.textContent = primerNombre ? `Hola ${primerNombre},` : "";
    saludoEl.hidden = !primerNombre;

    const bum = BUM[data.etapa] || BUM_OTRO;
    const variasPiezas = Array.isArray(data.productos) && data.productos.length > 1;
    const v = (una, varias) => (variasPiezas ? varias : una);
    headlineEl.textContent = bum.titulo;
    if (bumMsgEl) bumMsgEl.textContent = bum.msg(v);
    if (bumEl) bumEl.src = `../assets/bum/bum-${bum.pose}.svg`;
    updatedEl.textContent = data.actualizado_en
      ? `Última actualización: ${formatUpdated(data.actualizado_en)}`
      : "";
    renderSteps(data.metodo_envio, data.etapa, data.pintado_aplica !== false);
    renderProducts(data.productos);
    shalomNoteEl.hidden = data.etapa !== "enviado_shalom";
    if (olvaNoteEl) olvaNoteEl.hidden = data.etapa !== "enviado_olva";

    const precioTotal = Number(data.precio_total || 0);
    if (precioTotal > 0) {
      pagoTotalEl.textContent = money(data.precio_total);
      pagoAbonadoEl.textContent = money(data.precio_abonado);
      pagoPendienteEl.textContent = money(data.precio_pendiente);
      pagoWrapEl.hidden = false;
    } else {
      pagoWrapEl.hidden = true;
    }

    const direccionEnvio = (data.direccion_envio || "").trim();
    direccionTextoEl.textContent = direccionEnvio;
    direccionWrapEl.hidden = !direccionEnvio;

    loadingEl.hidden = true;
    notFoundEl.hidden = true;
    contentEl.hidden = false;
  }

  if (retryBtn) retryBtn.addEventListener("click", () => { init(); });
  // Si el telefono recupera internet con el aviso de falla a la vista, se
  // vuelve a intentar solo.
  window.addEventListener("online", () => {
    if (errorEl && !errorEl.hidden) init();
  });

  init();
})();
