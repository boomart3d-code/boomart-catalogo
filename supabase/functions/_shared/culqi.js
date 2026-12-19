// Lógica del pago con Culqi (11/12/2026), común a las tres Edge Functions:
//   culqi-crear-pedido, culqi-cobrar y culqi-webhook.
// Módulo ESM sin dependencias: las funciones (Deno) le pasan `rpc` (Supabase con service role),
// `fetch` y la configuración; scripts/test-culqi-flujo.mjs lo prueba en Node con un Culqi simulado.
//
// La llave secreta de Culqi (sk_test_... / sk_live_...) llega SOLO por la variable secreta
// CULQI_SECRET_KEY del servidor; nunca va en el código, en el navegador ni en el repositorio.
//
// Contrato de Culqi (documentación oficial de Culqi, revisada el 11/12/2026):
//   POST {api}/v2/charges   {amount (céntimos), currency_code, email, source_id, description, metadata}
//   GET  {api}/v2/charges/{id}
//   Cargo aprobado: object "charge", id "chr_...", outcome.type "venta_exitosa".
//   Error: object "error", user_message (para el cliente), merchant_message, type, code.
//   El token de tarjeta empieza con "tkn_"; el de Yape con "ype_" (se cobran igual).

import { calcularPedido, catalogoPolos } from "./precios.js";

export const CULQI_API = "https://api.culqi.com";
const TOKEN_RE = /^(tkn|ype)_(test|live)_[A-Za-z0-9]{6,64}$/;
const CODIGO_RE = /^W-[A-HJ-NP-Z2-9]{5}$/;
const DISPOSITIVO_RE = /^[A-Za-z0-9-]{8,80}$/;
const VALOR_3DS_RE = /^[A-Za-z0-9+\/=._:-]{1,128}$/;

/** Datos de la verificación 3D Secure que entrega Culqi3DS en el navegador (16/12/2026). */
function limpiar3ds(a) {
  if (!a || typeof a !== "object") return null;
  const out = {};
  for (const k of ["eci", "xid", "cavv", "protocolVersion", "directoryServerTransactionId"]) {
    if (typeof a[k] === "string" && VALOR_3DS_RE.test(a[k])) out[k] = a[k];
  }
  return out.cavv || out.xid || out.eci ? out : null;
}

const MENSAJES = {
  token: "Tu sesión de compra venció. Vuelve a llenar tus datos para continuar.",
  correo: "Necesitamos un correo válido para enviarte la confirmación del pago.",
  pedido: "No encontramos tu pedido. Vuelve a abrir el carrito e inténtalo otra vez.",
  producto: "Uno de los productos ya no está disponible. Revisa tu carrito.",
  enlace: "Este enlace de compra ya no está disponible (se usó, venció o fue anulado). Escríbenos por WhatsApp.",
  variante: "Una de las opciones elegidas ya no está disponible. Revisa tu carrito.",
  cantidad: "Revisa las cantidades de tu carrito.",
  items: "Revisa tu carrito.",
  tienda: "Revisa tu carrito.",
  precio: "Uno de los productos no tiene precio publicado. Escríbenos por WhatsApp.",
  monto: "El monto del pedido no es válido. Revisa tu carrito.",
  demasiados: "Hiciste muchos intentos seguidos. Espera unos minutos o escríbenos por WhatsApp.",
  pagado: "Este pedido ya está pagado.",
  cupon: "Tu cupón de la ruleta ya se usó en otro pedido. Vuelve a abrir el pago para ver el total actualizado.",
  vencido: "Este pedido venció. Vuelve a abrir el carrito para generar uno nuevo.",
  en_proceso: "Estamos procesando tu pago. Espera un momento antes de volver a intentar.",
  intentos: "Hiciste muchos intentos con este pedido. Escríbenos por WhatsApp para ayudarte.",
  culqi: "No pudimos procesar el pago. No se hizo ningún cobro; puedes intentarlo otra vez.",
  incierto: "No pudimos confirmar tu pago todavía. No vuelvas a pagar: revisa tu correo en unos minutos o escríbenos por WhatsApp con tu número de pedido.",
  verificacion: "Tu banco pide confirmar que eres tú. Sigue los pasos en la ventana de tu banco para terminar el pago.",
  verificacion_fallida: "Tu banco no pudo confirmar la verificación, así que no se hizo ningún cobro. Inténtalo otra vez, con otra tarjeta o paga con Yape.",
  interno: "Tuvimos un problema al registrar tu pedido. Inténtalo otra vez en un momento.",
};
export const mensaje = (codigo) => MENSAJES[codigo] || MENSAJES.interno;

/** Catálogo publicado (mismo que usa el carrito), con caché corta en memoria. */
export function crearLectorCatalogo({ fetch, base, segundos = 300 }) {
  const cache = new Map();
  return async function catalogo(tienda) {
    const previo = cache.get(tienda);
    if (previo && previo.hasta > Date.now()) return previo.valor;
    const ruta = tienda === "polos" ? "/polos/data/polos.json" : "/data/products.json";
    const res = await fetch(`${base}${ruta}?culqi=${Math.floor(Date.now() / 60000)}`, { headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`catalogo ${tienda} ${res.status}`);
    const data = await res.json();
    const valor = tienda === "polos" ? catalogoPolos(data) : { productos: Array.isArray(data) ? data : [], promocion: null };
    cache.set(tienda, { valor, hasta: Date.now() + segundos * 1000 });
    return valor;
  };
}

const texto = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

// Texto seguro para Culqi (descripción y datos de la venta): sin tildes ni símbolos raros.
const plano = (v, max) => texto(String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[×]/g, "x").replace(/[^A-Za-z0-9 .,()#:\/+-]/g, " "), max);

/**
 * Detalle de la venta para el panel de Culqi (16/12/2026, pedido de Adrián): en «Ventas» se ve qué
 * se compró (descripción) y, en el detalle, cliente, WhatsApp, entrega y productos (metadata).
 * Nombre y teléfono van además en antifraud_details, que Culqi muestra como datos del comprador.
 */
export function detalleVenta(pedido) {
  const items = Array.isArray(pedido?.items) ? pedido.items : [];
  const resumen = items.map((it) => `${Number(it?.cantidad) || 1}x ${it?.nombre || ""}${it?.variante ? ` (${it.variante})` : ""}`).join(", ");
  const descripcion = plano(`${pedido?.codigo || ""} ${resumen}`, 80);
  const metadata = { pedido: String(pedido?.codigo || ""), tienda: String(pedido?.tienda || "") };
  const extra = { cliente: plano(pedido?.cliente, 120), whatsapp: plano(pedido?.telefono, 30), entrega: plano(pedido?.destino, 200), productos: plano(resumen, 200) };
  for (const [k, v] of Object.entries(extra)) if (v) metadata[k] = v;
  const partes = plano(pedido?.cliente, 100).split(" ").filter(Boolean);
  const nombreOk = (v) => /^[A-Za-z][A-Za-z .'-]{1,49}$/.test(v);
  const nombre = partes.slice(0, Math.max(1, Math.ceil(partes.length / 2))).join(" ");
  const apellido = partes.slice(Math.max(1, Math.ceil(partes.length / 2))).join(" ");
  const telefono = String(pedido?.telefono || "").replace(/\D/g, "").replace(/^51(?=9\d{8}$)/, "");
  const comprador = {};
  if (nombreOk(nombre)) comprador.first_name = nombre;
  if (nombreOk(apellido)) comprador.last_name = apellido;
  if (/^\d{6,15}$/.test(telefono)) comprador.phone_number = telefono;
  return { descripcion: descripcion.length >= 5 ? descripcion : `BoomArt pedido ${pedido?.codigo || ""}`.slice(0, 80), metadata, comprador };
}

/** 1. Crear el pedido pendiente con precios del servidor. */
export async function crearPedido(cuerpo, { rpc, catalogo }) {
  const token = typeof cuerpo?.token === "string" ? cuerpo.token : "";
  const tienda = cuerpo?.tienda === "polos" ? "polos" : cuerpo?.tienda === "principal" ? "principal" : "";
  if (!tienda) return { status: 400, body: { ok: false, error: "tienda", mensaje: mensaje("tienda") } };
  let cat;
  try {
    cat = await catalogo(tienda);
  } catch (_e) {
    return { status: 502, body: { ok: false, error: "catalogo", mensaje: mensaje("interno") } };
  }
  // Enlaces de compra (productos personalizados, 18-dic-2026): el precio y la cantidad salen de la base
  // (enlace_publico), nunca del navegador. Se agregan al catálogo como un producto más, así la ruleta y el
  // resto del cálculo no cambian. Al guardarse el pedido, la base vuelve a verificar y cierra el enlace.
  let lineas = cuerpo?.items;
  if (Array.isArray(lineas) && lineas.some((l) => typeof l?.id === "string" && l.id.startsWith("enlace:"))) {
    if (tienda !== "principal") return { status: 400, body: { ok: false, error: "tienda", mensaje: mensaje("tienda") } };
    const extra = [];
    lineas = [];
    for (const l of cuerpo.items) {
      if (typeof l?.id !== "string" || !l.id.startsWith("enlace:")) { lineas.push(l); continue; }
      const { data, error } = await rpc("enlace_publico", { p_codigo: l.id.slice(7, 20) });
      if (error || !data) return { status: 500, body: { ok: false, error: "interno", mensaje: mensaje("interno") } };
      if (!data.disponible) return { status: 400, body: { ok: false, error: "enlace", mensaje: mensaje("enlace") } };
      const id = `enlace:${data.codigo}`;
      if (extra.some((p) => p.id === id)) continue; // el mismo enlace dos veces: se cobra una sola vez
      extra.push({ id, name: data.nombre, regularPrice: Number(data.precio), image: data.foto || "" });
      lineas.push({ id, variante: null, cantidad: Number(data.cantidad) || 1 });
    }
    cat = { ...cat, productos: [...(cat?.productos || []), ...extra] };
  }
  const calculo = calcularPedido(cat, tienda, lineas);
  if (!calculo.ok) return { status: 400, body: { ok: false, error: calculo.error, mensaje: mensaje(calculo.error) } };
  const { ok: _ok, ...guardar } = calculo;
  const { data, error } = await rpc("culqi_crear_pedido", {
    p_token: token, p_tienda: tienda, p_calculo: guardar, p_destino: texto(cuerpo?.destino, 400),
  });
  if (error || !data) return { status: 500, body: { ok: false, error: "interno", mensaje: mensaje("interno") } };
  if (!data.ok) return { status: data.error === "token" ? 401 : 400, body: { ok: false, error: data.error, mensaje: mensaje(data.error) } };
  return {
    status: 200,
    body: {
      ok: true, codigo: data.codigo, monto: data.total_centimos, moneda: "PEN", correo: data.correo,
      items: calculo.items, subtotal: data.subtotal_centimos ?? calculo.subtotal_centimos,
      descuento: data.descuento_centimos ?? calculo.descuento_centimos,
      // Cupón de la ruleta ganado para pago en línea: lo aplica la base (culqi_crear_pedido).
      ruleta_porcentaje: data.ruleta_porcentaje || 0, ruleta_codigo: data.ruleta_codigo || "",
    },
  };
}

const cargoAprobado = (c) =>
  c && c.object === "charge" && typeof c.id === "string" &&
  (c.outcome?.type === "venta_exitosa" || c.outcome?.code === "AUT0000" || c.response_code === "venta_exitosa");
const monedaDe = (c) => c?.currency_code || c?.currency || "";

async function llamarCulqi(fetch, url, init, ms = 25000) {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), ms);
  try {
    const res = await fetch(url, { ...init, signal: control.signal });
    let cuerpo = null;
    try { cuerpo = await res.json(); } catch (_e) { cuerpo = null; }
    return { status: res.status, cuerpo };
  } finally {
    clearTimeout(reloj);
  }
}

/** 2. Cobrar el pedido con el token que dio Culqi Checkout. El monto sale de la base, no del navegador. */
export async function cobrar(cuerpo, { rpc, fetch, secretKey, api = CULQI_API, log = () => {} }) {
  const token = typeof cuerpo?.token === "string" ? cuerpo.token : "";
  const codigo = String(cuerpo?.codigo || "").toUpperCase();
  const sourceId = typeof cuerpo?.source_id === "string" ? cuerpo.source_id : "";
  const dispositivo = typeof cuerpo?.device_id === "string" && DISPOSITIVO_RE.test(cuerpo.device_id) ? cuerpo.device_id : "";
  const auth3ds = limpiar3ds(cuerpo?.auth3ds);
  if (!CODIGO_RE.test(codigo)) return { status: 400, body: { ok: false, error: "pedido", mensaje: mensaje("pedido") } };
  if (!TOKEN_RE.test(sourceId)) return { status: 400, body: { ok: false, error: "culqi", mensaje: mensaje("culqi") } };
  if (!secretKey) return { status: 500, body: { ok: false, error: "interno", mensaje: mensaje("interno") } };
  // Modo de prueba: una llave de prueba solo acepta tokens de prueba (y al revés).
  const modo = secretKey.startsWith("sk_live_") ? "live" : "test";
  if (!sourceId.includes(`_${modo}_`)) return { status: 400, body: { ok: false, error: "culqi", mensaje: mensaje("culqi") } };

  const ini = await rpc("culqi_iniciar_cobro", { p_token: token, p_codigo: codigo });
  if (ini.error || !ini.data) return { status: 500, body: { ok: false, error: "interno", mensaje: mensaje("interno") } };
  if (!ini.data.ok) {
    const e = ini.data.error;
    return { status: e === "token" ? 401 : e === "pagado" ? 409 : 400, body: { ok: false, error: e, mensaje: mensaje(e), codigo: e === "pagado" ? codigo : undefined } };
  }
  const pedido = ini.data;
  const det = detalleVenta(pedido);
  const cargo = (conDetalle) => {
    const antifraude = { ...(conDetalle ? det.comprador : {}), ...(dispositivo ? { device_finger_print_id: dispositivo } : {}) };
    return {
      amount: pedido.total_centimos,
      currency_code: pedido.moneda,
      email: pedido.correo,
      source_id: sourceId,
      description: conDetalle ? det.descripcion : `BoomArt pedido ${pedido.codigo}`.slice(0, 80),
      metadata: conDetalle ? det.metadata : { pedido: pedido.codigo, tienda: pedido.tienda },
      ...(Object.keys(antifraude).length ? { antifraud_details: antifraude } : {}),
      ...(auth3ds ? { authentication_3DS: auth3ds } : {}),
    };
  };
  const pedirCargo = (conDetalle) => llamarCulqi(fetch, `${api}/v2/charges`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secretKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(cargo(conDetalle)),
  });

  let r;
  try {
    r = await pedirCargo(true);
    // Resguardo: si Culqi rechaza solo por los datos de detalle (parámetros), se cobra sin ellos.
    if (r.status === 400 && /param/i.test(String(r.cuerpo?.type || ""))) {
      log("culqi rechazó el detalle de la venta; se reintenta sin él", codigo, r.cuerpo?.merchant_message || r.cuerpo?.code);
      r = await pedirCargo(false);
    }
  } catch (e) {
    // Sin respuesta: el cargo pudo haberse hecho. No se libera el candado; el webhook decide.
    log("culqi sin respuesta", codigo, String(e));
    return { status: 202, body: { ok: false, error: "incierto", mensaje: mensaje("incierto"), codigo } };
  }

  const c = r.cuerpo;
  if (r.status >= 200 && r.status < 300 && cargoAprobado(c)) {
    const m = await rpc("culqi_marcar_pagado", {
      p_codigo: codigo, p_cargo: c.id, p_monto: Number(c.amount), p_moneda: monedaDe(c), p_origen: "cobro",
    });
    if (m.error || !m.data?.ok) {
      // Culqi cobró pero no cuadró (monto/moneda) o la base falló: queda la alerta, no se reintenta.
      log("cargo aprobado sin registrar", codigo, c.id, m.error || m.data);
      return { status: 202, body: { ok: false, error: "incierto", mensaje: mensaje("incierto"), codigo } };
    }
    return { status: 200, body: { ok: true, codigo } };
  }
  if (r.status >= 200 && r.status < 300 && c?.action_code === "REVIEW") {
    // Verificación 3D Secure pedida por el banco (16/12/2026): el navegador la hace con Culqi3DS y
    // vuelve a llamar con los datos (auth3ds). Se libera el candado para ese segundo intento.
    await rpc("culqi_cobro_fallido", { p_codigo: codigo, p_mensaje: auth3ds ? "3DS no aceptado" : "Pide verificación 3DS" });
    if (auth3ds) return { status: 402, body: { ok: false, error: "verificacion_fallida", mensaje: mensaje("verificacion_fallida"), codigo } };
    return { status: 402, body: { ok: false, error: "verificacion", requiere3ds: true, mensaje: mensaje("verificacion"), codigo } };
  }
  if (r.status >= 500 || !c) {
    log("culqi error de servidor", codigo, r.status);
    return { status: 202, body: { ok: false, error: "incierto", mensaje: mensaje("incierto"), codigo } };
  }
  // Rechazo claro (tarjeta, fondos, código de Yape, etc.): se libera para reintentar.
  const paraCliente = texto(c.user_message, 200) || mensaje("culqi");
  await rpc("culqi_cobro_fallido", { p_codigo: codigo, p_mensaje: texto(c.merchant_message || c.user_message || c.code || r.status, 300) });
  return { status: 402, body: { ok: false, error: "rechazado", mensaje: paraCliente, codigo } };
}

/** Comparación en tiempo constante para la clave del aviso. */
function igual(a, b) {
  const x = new TextEncoder().encode(String(a));
  const y = new TextEncoder().encode(String(b));
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] || 0) ^ (y[i] || 0);
  return d === 0;
}

/**
 * 3. Aviso (webhook) de Culqi. No confía en el contenido: vuelve a consultar el cargo en la API.
 * Responde 200 a todo lo que no sea un error nuestro, para que Culqi no reintente sin sentido.
 */
export async function webhook({ cuerpoTexto, autorizacion }, { rpc, fetch, secretKey, usuario, clave, api = CULQI_API, log = () => {} }) {
  if (usuario && clave) {
    const esperado = "Basic " + btoa(`${usuario}:${clave}`);
    if (!igual(autorizacion || "", esperado)) return { status: 401, body: { ok: false } };
  }
  if (!secretKey) return { status: 500, body: { ok: false } };
  let evento;
  try {
    evento = JSON.parse(cuerpoTexto);
  } catch (_e) {
    return { status: 400, body: { ok: false } };
  }
  let data = evento?.data;
  if (typeof data === "string") {
    try { data = JSON.parse(data); } catch (_e) { data = null; }
  }
  const tipo = String(evento?.type || "");
  const cargoId = typeof data?.id === "string" ? data.id : "";
  if (!/^charge\./.test(tipo) || !/^chr_(test|live)_[A-Za-z0-9]+$/.test(cargoId)) {
    return { status: 200, body: { ok: true, ignorado: true } };
  }
  const eventoId = typeof evento?.id === "string" && evento.id ? evento.id : `${tipo}:${cargoId}`;

  let r;
  try {
    r = await llamarCulqi(fetch, `${api}/v2/charges/${encodeURIComponent(cargoId)}`, {
      method: "GET", headers: { Authorization: `Bearer ${secretKey}` },
    });
  } catch (e) {
    log("webhook: culqi sin respuesta", cargoId, String(e));
    return { status: 503, body: { ok: false } }; // Culqi reintenta
  }
  if (r.status >= 500) return { status: 503, body: { ok: false } };
  const c = r.cuerpo;
  if (r.status !== 200 || !c || c.id !== cargoId) return { status: 200, body: { ok: true, ignorado: true } };
  if (!cargoAprobado(c)) return { status: 200, body: { ok: true, ignorado: true, motivo: "no_aprobado" } };
  const codigo = String(c.metadata?.pedido || "").toUpperCase();
  if (!CODIGO_RE.test(codigo)) return { status: 200, body: { ok: true, ignorado: true, motivo: "sin_pedido" } };

  const m = await rpc("culqi_marcar_pagado", {
    p_codigo: codigo, p_cargo: c.id, p_monto: Number(c.amount), p_moneda: monedaDe(c), p_origen: "webhook",
  });
  if (m.error) return { status: 503, body: { ok: false } };
  await rpc("culqi_registrar_evento", { p_id: eventoId.slice(0, 120), p_tipo: tipo, p_cargo: cargoId });
  if (!m.data?.ok) log("webhook: no se marcó", codigo, cargoId, m.data);
  return { status: 200, body: { ok: true, codigo, resultado: m.data?.ok ? (m.data.repetido ? "repetido" : "pagado") : m.data?.error } };
}
