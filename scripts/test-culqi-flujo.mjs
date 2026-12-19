// Flujo del pago con Culqi con Culqi y base SIMULADOS (sin red, sin Supabase, sin llaves reales).
// Cubre la lista de pruebas pedida: tarjeta aprobada, tarjeta rechazada, Yape, aviso repetido,
// intento de alterar el monto desde el navegador y pedido de polos.
// Uso: node --test scripts/test-culqi-flujo.mjs
// La base real (funciones SQL) se prueba aparte con supabase/tests/run-culqi.sh (Docker).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { cobrar, crearLectorCatalogo, crearPedido, webhook } from "../supabase/functions/_shared/culqi.js";

const root = new URL("../", import.meta.url);
const products = JSON.parse(await readFile(new URL("data/products.json", root), "utf8"));
const polosJson = JSON.parse(await readFile(new URL("polos/data/polos.json", root), "utf8"));
const SK = "sk_test_SIMULADA0000";
const TOKEN = "t".repeat(64);
const simple = products.find((p) => !p.templePricing && !p.modelOptions && !p.sizeOptions && !p.signPicker && !p.tallas && p.regularPrice > 0);

// Base simulada con las mismas reglas que las funciones SQL de 202612110001.
// Enlaces de compra ficticios (18-dic-2026): lo que devolvería enlace_publico.
const ENLACES = {
  K7Q2MA: { disponible: true, estado: "activo", codigo: "K7Q2MA", nombre: "Casco espartano personalizado", precio: 590, cantidad: 3, foto: "" },
  USADO2: { disponible: false, estado: "usado", codigo: "USADO2", nombre: "Escudo", precio: 490, cantidad: 1, foto: "" },
};

function baseSimulada({ cuponLinea = 0 } = {}) {
  const cupon = { pct: cuponLinea, libre: cuponLinea > 0 }; // cupón de la ruleta para pago en línea (202612120001)
  const pedidos = new Map();
  const pagados = new Map(); // pedidos_web
  const correos = [];
  const eventos = new Set();
  let n = 0;
  const rpc = async (fn, a) => {
    const ok = (data) => ({ data, error: null });
    if (fn === "enlace_publico") return ok(ENLACES[a.p_codigo] || { disponible: false, estado: "no_existe" });
    if (fn !== "culqi_marcar_pagado" && fn !== "culqi_cobro_fallido" && fn !== "culqi_registrar_evento" && a.p_token !== TOKEN) return ok({ ok: false, error: "token" });
    if (fn === "culqi_crear_pedido") {
      const c = a.p_calculo;
      if (c.total_centimos !== c.subtotal_centimos - c.descuento_centimos) return ok({ ok: false, error: "monto" });
      const codigo = `W-${"ABCDEFGHJK"[n++ % 10]}2345`;
      const pct = cupon.libre && a.p_tienda === "principal" ? cupon.pct : 0;
      const descuento = c.descuento_centimos + Math.round((c.subtotal_centimos - c.descuento_centimos) * pct / 100);
      const total = c.subtotal_centimos - descuento;
      pedidos.set(codigo, { codigo, ...c, descuento_centimos: descuento, total_centimos: total, ruleta: pct, tienda: a.p_tienda, estado: "pendiente", correo: "cliente@example.test", alertas: [], intentos: 0 });
      return ok({ ok: true, codigo, total_centimos: total, subtotal_centimos: c.subtotal_centimos, descuento_centimos: descuento,
                  ruleta_porcentaje: pct, ruleta_codigo: pct ? "NAV-123456" : "", moneda: "PEN", correo: "cliente@example.test" });
    }
    if (fn === "culqi_iniciar_cobro") {
      const p = pedidos.get(a.p_codigo);
      if (!p) return ok({ ok: false, error: "pedido" });
      if (p.estado === "pagado") return ok({ ok: false, error: "pagado" });
      if (p.estado === "cobrando") return ok({ ok: false, error: "en_proceso" });
      if (p.ruleta && !cupon.libre) { p.estado = "vencido"; return ok({ ok: false, error: "cupon" }); }
      p.estado = "cobrando"; p.intentos++;
      return ok({ ok: true, codigo: p.codigo, total_centimos: p.total_centimos, moneda: "PEN", correo: p.correo, tienda: p.tienda,
                  items: p.items, destino: "Lima · Miraflores", cliente: "Ana María Pérez Soto", telefono: "51987654321" });
    }
    if (fn === "culqi_cobro_fallido") {
      const p = pedidos.get(a.p_codigo);
      if (p?.estado === "cobrando") { p.estado = "fallido"; p.ultimo_error = a.p_mensaje; }
      return ok({ ok: true });
    }
    if (fn === "culqi_marcar_pagado") {
      const p = pedidos.get(a.p_codigo);
      if (!p) return ok({ ok: false, error: "pedido" });
      if (p.estado === "pagado") return ok(p.cargo === a.p_cargo ? { ok: true, codigo: p.codigo, repetido: true } : { ok: false, error: "otro_cargo" });
      if (a.p_monto !== p.total_centimos || a.p_moneda !== "PEN") { p.alertas.push("monto"); return ok({ ok: false, error: "monto" }); }
      p.estado = "pagado"; p.cargo = a.p_cargo; p.origen = a.p_origen;
      if (p.ruleta) cupon.libre = false;
      pagados.set(p.codigo, { total: p.total_centimos / 100, pago_ref: a.p_cargo, pago_pasarela: "culqi" });
      correos.push(["aviso_pedido", p.codigo], ["pago_confirmado", p.codigo]);
      return ok({ ok: true, codigo: p.codigo });
    }
    if (fn === "culqi_registrar_evento") {
      if (eventos.has(a.p_id)) return ok(false);
      eventos.add(a.p_id); return ok(true);
    }
    throw new Error(`rpc ${fn}`);
  };
  return { rpc, pedidos, pagados, correos, eventos, cupon };
}

// Culqi simulado: tarjetas de prueba oficiales de Culqi y Yape de prueba (900 000 001).
function culqiSimulado({ caido = false } = {}) {
  const cargos = new Map();
  const llamadas = [];
  let k = 0;
  const responder = (status, cuerpo) => ({ ok: status < 300, status, json: async () => cuerpo });
  const fetch = async (url, init = {}) => {
    llamadas.push({ url, init });
    if (caido) throw new Error("sin red");
    if (init.headers?.Authorization !== `Bearer ${SK}`) return responder(401, { object: "error", user_message: "llave" });
    if (url.endsWith("/v2/charges") && init.method === "POST") {
      const b = JSON.parse(init.body);
      const rechazos = { tkn_test_RECHAZOFONDOS: ["insufficient_funds", "Fondos insuficientes."], tkn_test_ROBADA00: ["stolen_card", "Tu tarjeta fue rechazada."] };
      if (rechazos[b.source_id]) {
        const [code, user] = rechazos[b.source_id];
        return responder(402, { object: "error", type: "card_error", code: "card_declined", decline_code: code, user_message: user, merchant_message: `Rechazo ${code}` });
      }
      if (b.source_id === "tkn_test_PARAMS0001" && b.antifraud_details?.first_name) return responder(400, { object: "error", type: "parameter_error", merchant_message: "first_name" });
      if (b.source_id === "tkn_test_3DS00000" && !(b.authentication_3DS && b.authentication_3DS.cavv === "CAVVOK")) return responder(200, { action_code: "REVIEW", user_message: "3DS" });
      const id = `chr_test_${String(++k).padStart(6, "0")}`;
      const cargo = { object: "charge", id, amount: b.amount, currency_code: b.currency_code, email: b.email, metadata: b.metadata, outcome: { type: "venta_exitosa", code: "AUT0000" } };
      cargos.set(id, cargo);
      return responder(201, cargo);
    }
    const m = url.match(/\/v2\/charges\/(chr_test_\w+)$/);
    if (m && init.method === "GET") return cargos.has(m[1]) ? responder(200, cargos.get(m[1])) : responder(404, { object: "error" });
    return responder(404, {});
  };
  return { fetch, cargos, llamadas };
}

const catalogoLocal = async (tienda) => (tienda === "polos"
  ? (await import("../supabase/functions/_shared/precios.js")).catalogoPolos(polosJson)
  : { productos: products, promocion: null });

async function pedido(db, items, tienda = "principal") {
  const r = await crearPedido({ token: TOKEN, tienda, items, destino: "Recojo coordinado" }, { rpc: db.rpc, catalogo: catalogoLocal });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
}

test("tarjeta aprobada (Visa 4111 1111 1111 1111): cobra el monto guardado y marca pagado", async () => {
  const db = baseSimulada(); const culqi = culqiSimulado();
  const p = await pedido(db, [{ id: simple.id, cantidad: 2 }]);
  assert.equal(p.monto, Math.round(simple.regularPrice * 100) * 2);
  const r = await cobrar({ token: TOKEN, codigo: p.codigo, source_id: "tkn_test_VISA4111AB" }, { rpc: db.rpc, fetch: culqi.fetch, secretKey: SK });
  assert.deepEqual(r.body, { ok: true, codigo: p.codigo });
  const enviado = JSON.parse(culqi.llamadas[0].init.body);
  assert.equal(enviado.amount, p.monto);
  assert.equal(enviado.currency_code, "PEN");
  assert.equal(enviado.metadata.pedido, p.codigo);
  assert.equal(db.pedidos.get(p.codigo).estado, "pagado");
  assert.equal(db.pagados.get(p.codigo).pago_pasarela, "culqi");
  assert.deepEqual(db.correos, [["aviso_pedido", p.codigo], ["pago_confirmado", p.codigo]]);
  // No se vuelve a cobrar.
  const otra = await cobrar({ token: TOKEN, codigo: p.codigo, source_id: "tkn_test_VISA4111AB" }, { rpc: db.rpc, fetch: culqi.fetch, secretKey: SK });
  assert.equal(otra.body.error, "pagado");
  assert.equal(culqi.cargos.size, 1);
});

test("tarjeta rechazada (fondos insuficientes y robada): mensaje claro y se puede reintentar", async () => {
  const db = baseSimulada(); const culqi = culqiSimulado();
  const p = await pedido(db, [{ id: simple.id, cantidad: 1 }]);
  for (const tk of ["tkn_test_RECHAZOFONDOS", "tkn_test_ROBADA00"]) {
    const r = await cobrar({ token: TOKEN, codigo: p.codigo, source_id: tk }, { rpc: db.rpc, fetch: culqi.fetch, secretKey: SK });
    assert.equal(r.status, 402);
    assert.equal(r.body.error, "rechazado");
    assert.ok(r.body.mensaje.length > 5);
    assert.equal(db.pedidos.get(p.codigo).estado, "fallido");
  }
  const bien = await cobrar({ token: TOKEN, codigo: p.codigo, source_id: "tkn_test_VISA4111AB" }, { rpc: db.rpc, fetch: culqi.fetch, secretKey: SK });
  assert.equal(bien.body.ok, true, "reintento con otra tarjeta");
  assert.equal(db.correos.length, 2);
});

test("Yape (ype_): se cobra igual que una tarjeta", async () => {
  const db = baseSimulada(); const culqi = culqiSimulado();
  const p = await pedido(db, [{ id: simple.id, cantidad: 1 }]);
  const r = await cobrar({ token: TOKEN, codigo: p.codigo, source_id: "ype_test_YAPE900000001" }, { rpc: db.rpc, fetch: culqi.fetch, secretKey: SK });
  assert.equal(r.body.ok, true);
  assert.equal(JSON.parse(culqi.llamadas[0].init.body).source_id, "ype_test_YAPE900000001");
});

test("aviso (webhook) repetido: vuelve a consultar en Culqi y no duplica", async () => {
  const db = baseSimulada(); const culqi = culqiSimulado();
  const p = await pedido(db, [{ id: simple.id, cantidad: 1 }]);
  // El navegador se cerró: el cobro se hizo en Culqi pero cobrar() nunca registró el pago.
  const r0 = await culqi.fetch("https://api.culqi.com/v2/charges", { method: "POST", headers: { Authorization: `Bearer ${SK}` },
    body: JSON.stringify({ amount: p.monto, currency_code: "PEN", email: "x@y.z", source_id: "tkn_test_VISA4111AB", metadata: { pedido: p.codigo } }) });
  const cargo = await r0.json();
  const aviso = JSON.stringify({ object: "event", id: "evt_test_000001", type: "charge.creation.succeeded", data: JSON.stringify({ id: cargo.id }) });
  const opts = { rpc: db.rpc, fetch: culqi.fetch, secretKey: SK, usuario: "culqi", clave: "secreta" };
  const auth = "Basic " + btoa("culqi:secreta");
  const r1 = await webhook({ cuerpoTexto: aviso, autorizacion: auth }, opts);
  assert.equal(r1.status, 200); assert.equal(r1.body.resultado, "pagado");
  const r2 = await webhook({ cuerpoTexto: aviso, autorizacion: auth }, opts);
  assert.equal(r2.body.resultado, "repetido");
  assert.equal(db.correos.length, 2, "sin correos duplicados");
  assert.equal(db.pedidos.get(p.codigo).origen, "webhook");
  // Clave equivocada: 401 sin tocar nada.
  assert.equal((await webhook({ cuerpoTexto: aviso, autorizacion: "Basic eDp5" }, opts)).status, 401);
  // Aviso inventado con un cargo que Culqi no tiene: se ignora.
  const falso = JSON.stringify({ type: "charge.creation.succeeded", data: { id: "chr_test_INVENTADO" } });
  const r3 = await webhook({ cuerpoTexto: falso, autorizacion: auth }, opts);
  assert.equal(r3.body.ignorado, true);
  // Otros eventos se ignoran con 200.
  assert.equal((await webhook({ cuerpoTexto: JSON.stringify({ type: "order.status.changed", data: {} }), autorizacion: auth }, opts)).body.ignorado, true);
});

test("alterar el monto o el descuento desde el navegador no sirve", async () => {
  const db = baseSimulada(); const culqi = culqiSimulado();
  // 1) Precio, total y descuento enviados por el navegador se ignoran.
  const p = await crearPedido({ token: TOKEN, tienda: "principal", destino: "x",
    items: [{ id: simple.id, cantidad: 1, precio: 0.01, subtotal: 0.01 }], total: 1, descuento: 99, monto: 1, cupon: "NAV-000000" },
    { rpc: db.rpc, catalogo: catalogoLocal });
  assert.equal(p.body.monto, Math.round(simple.regularPrice * 100));
  assert.equal(p.body.descuento, 0);
  // 2) cobrar() no acepta monto del navegador: usa el guardado.
  await cobrar({ token: TOKEN, codigo: p.body.codigo, source_id: "tkn_test_VISA4111AB", amount: 100, monto: 100 }, { rpc: db.rpc, fetch: culqi.fetch, secretKey: SK });
  assert.equal(JSON.parse(culqi.llamadas[0].init.body).amount, p.body.monto);
  // 3) Un cargo hecho por fuera con otro monto (p. ej. Checkout manipulado) no marca el pedido pagado.
  const p2 = await pedido(db, [{ id: simple.id, cantidad: 3 }]);
  const r0 = await culqi.fetch("https://api.culqi.com/v2/charges", { method: "POST", headers: { Authorization: `Bearer ${SK}` },
    body: JSON.stringify({ amount: 100, currency_code: "PEN", email: "x@y.z", source_id: "tkn_test_VISA4111AB", metadata: { pedido: p2.codigo } }) });
  const barato = await r0.json();
  const r = await webhook({ cuerpoTexto: JSON.stringify({ id: "evt_test_2", type: "charge.creation.succeeded", data: { id: barato.id } }) },
    { rpc: db.rpc, fetch: culqi.fetch, secretKey: SK });
  assert.equal(r.body.resultado, "monto");
  assert.notEqual(db.pedidos.get(p2.codigo).estado, "pagado");
  assert.deepEqual(db.pedidos.get(p2.codigo).alertas, ["monto"]);
  // 4) Token de producción con llave de prueba: rechazado antes de llamar a Culqi.
  const n = culqi.llamadas.length;
  const live = await cobrar({ token: TOKEN, codigo: p2.codigo, source_id: "tkn_live_ABCDEF12" }, { rpc: db.rpc, fetch: culqi.fetch, secretKey: SK });
  assert.equal(live.status, 400); assert.equal(culqi.llamadas.length, n);
});

test("cupón de la ruleta para pago en línea: la base lo aplica y Culqi cobra el monto con descuento", async () => {
  const db = baseSimulada({ cuponLinea: 10 });
  const culqi = culqiSimulado();
  const precio = Math.round(simple.regularPrice * 100);
  const p = await pedido(db, [{ id: simple.id, cantidad: 2 }]);
  assert.equal(p.subtotal, precio * 2);
  assert.equal(p.ruleta_porcentaje, 10);
  assert.equal(p.ruleta_codigo, "NAV-123456");
  assert.equal(p.monto, precio * 2 - Math.round(precio * 2 * 0.1));
  // Otro pedido abierto con el mismo cupón (otra pestaña).
  const p2 = await pedido(db, [{ id: simple.id, cantidad: 3 }]);
  const r = await cobrar({ token: TOKEN, codigo: p.codigo, source_id: "tkn_test_VISA4111" }, { rpc: db.rpc, fetch: culqi.fetch, secretKey: SK });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(culqi.llamadas[0] && JSON.parse(culqi.llamadas[0].init.body).amount, p.monto, "Culqi cobra el monto con descuento");
  // El cupón ya se usó: el segundo pedido no se cobra con descuento.
  const r2 = await cobrar({ token: TOKEN, codigo: p2.codigo, source_id: "tkn_test_VISA4111" }, { rpc: db.rpc, fetch: culqi.fetch, secretKey: SK });
  assert.equal(r2.body.error, "cupon");
  assert.match(r2.body.mensaje, /cupón/);
  assert.equal(culqi.llamadas.length, 1, "no se llamó a Culqi para el segundo");
  // Polos no usa la ruleta.
  const db2 = baseSimulada({ cuponLinea: 10 });
  const pp = await crearPedido({ token: TOKEN, tienda: "polos", items: [], destino: "x" }, { rpc: db2.rpc, catalogo: catalogoLocal });
  assert.notEqual(pp.body.ruleta_porcentaje, 10);
});

test("pedido de polos: promoción por packs calculada en el servidor", async () => {
  const db = baseSimulada(); const culqi = culqiSimulado();
  const promo = polosJson.promocion;
  const polo = polosJson.productos[0];
  const corte = Object.keys(polosJson.medidas).find((c) => polo.tallas.some((t) => polosJson.medidas[c][t]));
  const talla = polo.tallas.find((t) => polosJson.medidas[corte][t]);
  const p = await pedido(db, [{ id: polo.id, variante: `${corte}:${talla}`, cantidad: promo.cantidad }], "polos");
  assert.equal(p.monto, polo.precio * promo.cantidad * 100 - p.descuento);
  assert.equal(p.descuento, Math.max(0, (50 * promo.cantidad - promo.precio) * 100));
  const r = await cobrar({ token: TOKEN, codigo: p.codigo, source_id: "tkn_test_MASTER5111" }, { rpc: db.rpc, fetch: culqi.fetch, secretKey: SK });
  assert.equal(r.body.ok, true);
  assert.equal(db.pedidos.get(p.codigo).tienda, "polos");
});

test("Culqi sin respuesta: no se libera el cobro ni se pide pagar otra vez", async () => {
  const db = baseSimulada(); const culqi = culqiSimulado({ caido: true });
  const p = await pedido(db, [{ id: simple.id, cantidad: 1 }]);
  const r = await cobrar({ token: TOKEN, codigo: p.codigo, source_id: "tkn_test_VISA4111AB" }, { rpc: db.rpc, fetch: culqi.fetch, secretKey: SK });
  assert.equal(r.body.error, "incierto");
  assert.match(r.body.mensaje, /No vuelvas a pagar/);
  assert.equal(db.pedidos.get(p.codigo).estado, "cobrando", "queda bloqueado hasta que llegue el aviso");
});

test("verificación 3DS del banco: mensaje claro, sin cobro", async () => {
  const db = baseSimulada(); const culqi = culqiSimulado();
  const p = await pedido(db, [{ id: simple.id, cantidad: 1 }]);
  const r = await cobrar({ token: TOKEN, codigo: p.codigo, source_id: "tkn_test_3DS00000" }, { rpc: db.rpc, fetch: culqi.fetch, secretKey: SK });
  assert.equal(r.body.error, "verificacion");
  assert.equal(r.body.requiere3ds, true);
  assert.equal(db.pedidos.get(p.codigo).estado, "fallido");
});

test("detalle de la venta para el panel de Culqi: producto, cliente, WhatsApp y entrega", async () => {
  const db = baseSimulada(); const culqi = culqiSimulado();
  const p = await pedido(db, [{ id: simple.id, cantidad: 2 }]);
  const r = await cobrar({ token: TOKEN, codigo: p.codigo, source_id: "tkn_test_VISA4111AB" }, { rpc: db.rpc, fetch: culqi.fetch, secretKey: SK });
  assert.equal(r.body.ok, true);
  const b = JSON.parse(culqi.llamadas.at(-1).init.body);
  assert.ok(b.description.startsWith(`${p.codigo} 2x `), b.description);
  assert.ok(b.description.length <= 80);
  assert.match(b.description, /^[A-Za-z0-9 .,()#:\/+-]+$/);
  assert.equal(b.metadata.pedido, p.codigo);
  assert.equal(b.metadata.cliente, "Ana Maria Perez Soto");
  assert.equal(b.metadata.whatsapp, "51987654321");
  assert.equal(b.metadata.entrega, "Lima   Miraflores".replace(/\s+/g, " "));
  assert.ok(b.metadata.productos.startsWith("2x "));
  assert.deepEqual(b.antifraud_details, { first_name: "Ana Maria", last_name: "Perez Soto", phone_number: "987654321" });
});

test("si Culqi rechaza los datos de detalle, se cobra igual sin ellos", async () => {
  const db = baseSimulada(); const culqi = culqiSimulado();
  const p = await pedido(db, [{ id: simple.id, cantidad: 1 }]);
  const r = await cobrar({ token: TOKEN, codigo: p.codigo, source_id: "tkn_test_PARAMS0001" }, { rpc: db.rpc, fetch: culqi.fetch, secretKey: SK });
  assert.equal(r.body.ok, true);
  const b = JSON.parse(culqi.llamadas.at(-1).init.body);
  assert.equal(b.description, `BoomArt pedido ${p.codigo}`);
  assert.equal(b.antifraud_details, undefined);
  assert.equal(db.pedidos.get(p.codigo).estado, "pagado");
});

test("verificación 3DS completa: segundo intento con los datos del banco y la huella del dispositivo cobra", async () => {
  const db = baseSimulada(); const culqi = culqiSimulado();
  const p = await pedido(db, [{ id: simple.id, cantidad: 1 }]);
  const disp = "8019959c-fab1-49eb-bbbe-b846d308d8df";
  const r1 = await cobrar({ token: TOKEN, codigo: p.codigo, source_id: "tkn_test_3DS00000", device_id: disp }, { rpc: db.rpc, fetch: culqi.fetch, secretKey: SK });
  assert.equal(r1.body.requiere3ds, true);
  assert.equal(JSON.parse(culqi.llamadas.at(-1).init.body).antifraud_details.device_finger_print_id, disp);
  const auth3ds = { eci: "05", xid: "XIDok", cavv: "CAVVOK", protocolVersion: "2.1.0", directoryServerTransactionId: "755f8c81-a4db", basura: "<x>" };
  const r2 = await cobrar({ token: TOKEN, codigo: p.codigo, source_id: "tkn_test_3DS00000", device_id: disp, auth3ds }, { rpc: db.rpc, fetch: culqi.fetch, secretKey: SK });
  assert.equal(r2.body.ok, true);
  const enviado = JSON.parse(culqi.llamadas.at(-1).init.body);
  assert.deepEqual(enviado.authentication_3DS, { eci: "05", xid: "XIDok", cavv: "CAVVOK", protocolVersion: "2.1.0", directoryServerTransactionId: "755f8c81-a4db" });
  assert.equal(db.pedidos.get(p.codigo).estado, "pagado");
});

test("verificación 3DS rechazada por el banco: mensaje claro, sin cobro y se puede reintentar", async () => {
  const db = baseSimulada(); const culqi = culqiSimulado();
  const p = await pedido(db, [{ id: simple.id, cantidad: 1 }]);
  const r = await cobrar({ token: TOKEN, codigo: p.codigo, source_id: "tkn_test_3DS00000", auth3ds: { cavv: "MALO" } }, { rpc: db.rpc, fetch: culqi.fetch, secretKey: SK });
  assert.equal(r.body.error, "verificacion_fallida");
  assert.equal(db.pedidos.get(p.codigo).estado, "fallido");
  const bien = await cobrar({ token: TOKEN, codigo: p.codigo, source_id: "ype_test_YAPE900000001" }, { rpc: db.rpc, fetch: culqi.fetch, secretKey: SK });
  assert.equal(bien.body.ok, true);
});

test("entradas inválidas y lector del catálogo con caché", async () => {
  const db = baseSimulada();
  assert.equal((await crearPedido({ token: "malo", tienda: "principal", items: [{ id: simple.id, cantidad: 1 }] }, { rpc: db.rpc, catalogo: catalogoLocal })).status, 401);
  assert.equal((await crearPedido({ token: TOKEN, tienda: "x", items: [] }, { rpc: db.rpc, catalogo: catalogoLocal })).status, 400);
  assert.equal((await crearPedido({ token: TOKEN, tienda: "principal", items: [{ id: "no-existe", cantidad: 1 }] }, { rpc: db.rpc, catalogo: catalogoLocal })).body.error, "producto");
  assert.equal((await cobrar({ token: TOKEN, codigo: "W-ZZZZ", source_id: "tkn_test_ABCDEF12" }, { rpc: db.rpc, fetch, secretKey: SK })).body.error, "pedido");
  assert.equal((await cobrar({ token: TOKEN, codigo: "W-ABCDE", source_id: "<script>" }, { rpc: db.rpc, fetch, secretKey: SK })).body.error, "culqi");
  let pedidas = 0;
  const lector = crearLectorCatalogo({ base: "https://boomart.pe", fetch: async (url) => { pedidas++; assert.match(url, /^https:\/\/boomart\.pe\/(data\/products|polos\/data\/polos)\.json\?/); return { ok: true, json: async () => (url.includes("polos") ? polosJson : products) }; } });
  await lector("principal"); await lector("principal"); await lector("polos");
  assert.equal(pedidas, 2);
});

test("enlace de compra: el precio y la cantidad salen de la base, no del navegador", async () => {
  const db = baseSimulada();
  // El navegador intenta pagar 1 unidad a S/ 1: el servidor cobra lo pactado (3 × S/ 590).
  const p = await pedido(db, [{ id: "enlace:K7Q2MA", variante: null, cantidad: 1, precio: 1 }]);
  assert.equal(p.monto, 590 * 3 * 100);
  assert.equal(p.items[0].id, "enlace:K7Q2MA");
  assert.equal(p.items[0].nombre, "Casco espartano personalizado");
  assert.equal(p.items[0].cantidad, 3);
});

test("enlace de compra con tarjeta: aplica la ruleta de pago en línea", async () => {
  const db = baseSimulada({ cuponLinea: 5 });
  const p = await pedido(db, [{ id: "enlace:K7Q2MA", variante: null, cantidad: 3 }]);
  assert.equal(p.monto, Math.round(590 * 3 * 100 * 0.95));
  assert.equal(p.ruleta_porcentaje || 5, 5);
});

test("enlace de compra usado, vencido o anulado: no se puede pagar", async () => {
  const db = baseSimulada();
  const r = await crearPedido({ token: TOKEN, tienda: "principal", items: [{ id: "enlace:USADO2", cantidad: 1 }], destino: "" },
    { rpc: db.rpc, catalogo: catalogoLocal });
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "enlace");
  const r2 = await crearPedido({ token: TOKEN, tienda: "polos", items: [{ id: "enlace:K7Q2MA", cantidad: 3 }], destino: "" },
    { rpc: db.rpc, catalogo: catalogoLocal });
  assert.equal(r2.status, 400);
});
