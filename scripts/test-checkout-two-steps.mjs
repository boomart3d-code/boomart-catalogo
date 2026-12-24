import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const read = name => readFile(new URL(name, root), "utf8").then(text => text.replace(/\r\n/g, "\n"));
const checkout = await read("src/checkout.js");
const registration = await read("src/registro-web.js");
const products = JSON.parse(await read("data/products.json"));

test("portada y campañas tienen dos pantallas de compra y una confirmación", async () => {
  for (const file of ["index.html", "Halloween/index.html", "saintseiya/index.html"]) {
    const html = await read(file);
    const steps = [...html.matchAll(/class="checkout-step" data-step="([^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(steps, ["customer", "payment", "done"], file);
    assert.match(html, /Paso 1 de 2/);
    assert.match(html, /Paso 2 de 2/);
    assert.doesNotMatch(html, /Paso [123] de 3|data-back-to="summary"|data-go-to="payment"|id="documentFields"/);
    const payment = html.slice(html.indexOf('data-step="payment"'), html.indexOf('data-step="done"'));
    for (const id of ["summaryLines", "summaryTotal", "paymentAdvanceAmount", "summaryCustomer", "confirmWhatsapp"]) {
      assert.ok(payment.includes(`id="${id}"`), `${file}/${id}`);
    }
    // Venta web al 100 % (11/12/2026): sin reserva del 50 % ni saldo, y con pago en línea con Culqi.
    assert.doesNotMatch(payment, /summaryAdvance|summaryBalance|data-pay-mode|Reserva 50%|Saldo pendiente/, file);
    assert.match(payment, /data-payment-method="culqi"[^>]*>Tarjeta de débito o crédito \(Culqi\) o Yape en línea</, file);
    assert.doesNotMatch(payment, /data-payment-method="tarjeta"/, file);
    assert.match(payment, /data-back-to="customer"/);
    assert.match(html, /valida cada pago de forma manual/);
  }
});

test("se conservan contacto, correo, documento y campos de entrega condicionales", () => {
  for (const field of ["full_name", "phone", "email", "document_type", "document_number"]) {
    assert.match(registration, new RegExp(`name="${field}"[^>]*required`), field);
  }
  for (const method of ["indriver", "shalom", "pickup"]) {
    assert.ok(registration.includes(`data-delivery="${method}" hidden`));
  }
  assert.match(registration, /requireDelivery/);
  assert.match(registration, /aria-describedby="reg-document-hint-/);
  assert.match(checkout, /No necesitas crear una contraseña/);
  assert.match(checkout, /submitLabel: "Revisar pedido y pago"/);
});

const phoneSource = registration.slice(registration.indexOf("const normalizePhone ="), registration.indexOf("// ---------- Perfil"));
const validateSource = registration.slice(registration.indexOf("function validate("), registration.indexOf("  /*\n   * Pinta", registration.indexOf("function validate(")));
const validation = vm.createContext({});
vm.runInContext(`${phoneSource}\n${validateSource}`, validation);
const valid = { full_name: "Cliente de Prueba", phone: "900000001", email: "cliente@example.test", document_type: "dni", document_number: "00000001", delivery_method: "pickup" };

test("validaciones: datos obligatorios, DNI, CE, pasaporte y modalidad de entrega", () => {
  assert.equal(validation.validate(valid, true), null);
  for (const [field, value] of [["full_name", "a"], ["phone", "123"], ["email", "sin-correo"], ["document_number", "123"], ["delivery_method", ""]]) {
    assert.equal(validation.validate({ ...valid, [field]: value }, true)[0], field);
  }
  for (const [document_type, document_number] of [["ce", "123456789"], ["pasaporte", "AB123456"]]) {
    assert.equal(validation.validate({ ...valid, document_type, document_number }, true), null);
    assert.equal(validation.validate({ ...valid, document_type, document_number: "123" }, true)[0], "document_number");
  }
  assert.equal(validation.validate({ ...valid, phone: "+51 900 000 001" }, true), null);
  assert.equal(validation.validate({ ...valid, delivery_method: "" }, false), null, "Mi cuenta conserva entrega opcional");
});

const cartSource = await read("src/cart.js");
const planSource = checkout.slice(checkout.indexOf("function paymentPlan("), checkout.indexOf("function refreshPaymentAmounts("));
const summarySource = checkout.slice(checkout.indexOf("function renderSummaryStep("), checkout.indexOf("  const paymentDisclaimerEl"));
const refreshSource = checkout.slice(checkout.indexOf("function refreshPaymentAmounts("), checkout.indexOf("function renderPaymentStep("));
const ruletaLabelSource = checkout.slice(checkout.indexOf("const ruletaCode ="), checkout.indexOf("// ---------- Carrito: badge"));
// pct: porcentaje del cupón de la ruleta (0 = sin cupón). Reemplaza al cupón del 10 % (2026-12-01).
// code: código NAV- del cupón (opcional).
// medioCupon: medio con que se ganó el cupón ("manual" o "linea"); la ruleta solo descuenta con ese medio.
function paymentContext(pct, code = "", medioCupon = "manual") {
  const storage = new Map();
  const window = { BOOMART_PRODUCTS: products, localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) } };
  vm.runInNewContext(cartSource, { window, document: { body: { classList: { contains: () => false } } } });
  const ctxRef = {};
  const aplica = () => pct > 0 && (!ctxRef.ctx || ctxRef.ctx.selectedPaymentMethod === null || (ctxRef.ctx.card ? "linea" : "manual") === medioCupon);
  window.BoomartRuleta = {
    porcentaje: () => (aplica() ? pct : 0), codigo: () => (aplica() ? code : ""),
    cupon: () => (pct > 0 ? { codigo: code || "NAV-000001", porcentaje: pct, medio: medioCupon } : null)
  };
  // El cupón antiguo ya no da descuento aunque el navegador lo tenga guardado.
  storage.set("boomart_customer_v1", JSON.stringify({ couponEligible: true }));
  window.BoomartCart.add("castillo-de-hogwarts", null, 1);
  window.BoomartCart.add("templo-aries", "combo", 1);
  const ctx = { window, polos: false, card: false, selectedPaymentMethod: "yape", customer: { name: "Cliente de Prueba", phone: "900000001", email: "cliente@example.test", destination: "lima", deliveryMethod: "indriver" },
    CHECKOUT: { deliveryTerms: { lima: { summary: "Entrega local", balanceCondition: "Saldo pendiente de validación" } } },
    destinationLabel: () => 'Destino <img src=x onerror="alert(1)">',
    money: n => `S/${Number(n || 0).toFixed(2)}`,
    esc: s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]),
    document: { querySelectorAll: () => [] },
  };
  for (const key of ["summaryLinesEl", "summaryCouponRow", "summaryDiscountRow", "summarySubtotalEl", "summaryDiscountEl", "summaryTotalEl", "summaryCustomerEl", "summaryShippingLabel", "summaryShippingValue", "deliveryTermsEl", "paymentAdvanceAmountEl"]) ctx[key] = { textContent: "", innerHTML: "", hidden: false, label: { textContent: "🎁 Descuento ruleta" }, querySelector() { return this.label; } };
  ctx.isCardPayment = () => ctx.card;
  ctx.pagoAdelanto = false;
  ctxRef.ctx = ctx;
  vm.createContext(ctx);
  vm.runInContext(`${ruletaLabelSource}\n${planSource}\n${summarySource}\n${refreshSource}`, ctx);
  return ctx;
}

test("resumen y monto a pagar (100 %) coinciden con cada premio de la ruleta, sin premio y con cada medio de pago", () => {
  // Subtotal 210: Castillo (80) + Templo combo (130). Desde el 12/12/2026 el cupón descuenta
  // solo con el medio con que se ganó: manual (Yape/Plin/transferencia) o en línea (Culqi).
  const expected = { 0: 210, 5: 199.5, 10: 189, 15: 178.5, 20: 168, 25: 157.5 };
  for (const medioCupon of ["manual", "linea"]) {
    for (const pct of [0, 5, 10, 15, 20, 25]) {
      const ctx = paymentContext(pct, "", medioCupon);
      for (const card of [false, true, false]) {
        ctx.card = card;
        ctx.refreshPaymentAmounts();
        const descuenta = pct > 0 && (card ? "linea" : "manual") === medioCupon;
        const total = descuenta ? expected[pct] : 210;
        assert.equal(ctx.summaryTotalEl.textContent, ctx.money(total), `${medioCupon} ${pct} ${card}`);
        assert.equal(ctx.paymentAdvanceAmountEl.textContent, ctx.money(total), "se paga el total");
        assert.equal(ctx.summaryDiscountRow.hidden, !descuenta);
        assert.equal(ctx.summaryCouponRow.hidden, !descuenta);
        if (descuenta) assert.equal(ctx.summaryDiscountRow.label.textContent, `🎁 Descuento ruleta (-${pct}%)`);
        const plan = ctx.paymentPlan(ctx.window.BoomartCart.getState());
        assert.equal(plan.couponSkipped, pct > 0 && !descuenta, "aviso cuando el cupón es del otro medio");
      }
    }
  }
});

test("pago en línea: la web manda solo producto, variante y cantidad; la llave secreta no está en el navegador", async () => {
  const config = await read("src/checkout-config.js");
  assert.match(config, /advanceRate: 1,/);
  assert.match(config, /culqi: \{\s*publicKey: "(pk_(?:test|live)_[A-Za-z0-9]+)?"/);
  assert.doesNotMatch(config + checkout, /sk_(test|live)_/);
  assert.doesNotMatch(config, /SumUp"|cardPaymentMessage/);
  const pay = checkout.slice(checkout.indexOf("async function payWithCulqi("), checkout.indexOf("// La ruleta gano o cambio de estado"));
  assert.match(pay, /items: state\.lines\.map\(\(line\) => \(\{ id: line\.productId, variante: line\.variantKey \|\| null, cantidad: line\.quantity \}\)\)/);
  assert.doesNotMatch(pay.slice(pay.indexOf('culqiPost("culqi-crear-pedido"'), pay.indexOf("loadCulqiScript()")), /unitPrice|subtotal|total|precio/);
  assert.match(pay, /culqiPost\("culqi-cobrar", \{ token, codigo: order\.codigo, source_id: sourceId \}\)/);
  assert.match(pay, /amount: order\.monto/, "el monto de Culqi viene del servidor");
  assert.match(pay, /currency: "PEN"/);
  assert.match(pay, /tarjeta: true, yape: true/);
  assert.match(checkout, /https:\/\/js\.culqi\.com\/checkout-js/);
});

test("el resumen muestra el código del cupón NAV de la ruleta", () => {
  const ctx = paymentContext(15, "NAV-482915");
  ctx.refreshPaymentAmounts();
  assert.equal(ctx.summaryTotalEl.textContent, "S/178.50");
  assert.equal(ctx.summaryDiscountRow.label.textContent, "🎁 Cupón NAV-482915 (-15%)");
  ctx.card = true;
  ctx.refreshPaymentAmounts();
  assert.equal(ctx.summaryTotalEl.textContent, "S/210.00", "con tarjeta no se aplica");
});

test("la ruleta reemplaza al cupón del 10 %: sin textos del cupón y con su script en las páginas con checkout", async () => {
  for (const file of ["index.html", "Halloween/index.html", "saintseiya/index.html"]) {
    const html = await read(file);
    assert.doesNotMatch(html, /cupón de bienvenida|10% de bienvenida|10%<\/strong> para tu primera compra/i, file);
    assert.match(html, /src\/registro-web\.js\?v=\d+"><\/script>\n\s*<script src="src\/ruleta\.js\?v=\d+"><\/script>/, file);
  }
  assert.doesNotMatch(checkout, /Cupón de bienvenida \(-10%\)/);
  assert.doesNotMatch(registration, /10 % de bienvenida|activar mi 10 %/);
  assert.match(checkout, /window\.BoomartRuleta && window\.BoomartRuleta\.girando\(\)/, "no envía el pedido mientras gira");
});

test("en polos la ruleta no aplica y el descuento por packs sigue igual", () => {
  const storage = new Map();
  const window = { BOOMART_PRODUCTS: products, BOOMART_POLOS_PROMOTION: { cantidad: 5, precio: 200 }, BoomartRuleta: { porcentaje: () => 20 },
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) } };
  vm.runInNewContext(cartSource, { window, document: { body: { classList: { contains: c => c === "polos-store" } } } });
  const t = window.BoomartCart.getTotals([{ unitPrice: 50, quantity: 5 }]);
  assert.equal(t.couponApplied, false);
  assert.equal(t.ruletaPct, 0);
  assert.equal(t.packDiscount, 50);
  assert.equal(t.total, 200);
});

test("el resumen trata el destino como texto y no describe envío cuando se elige recojo", () => {
  const ctx = paymentContext(false);
  ctx.refreshPaymentAmounts();
  assert.ok(ctx.deliveryTermsEl.innerHTML.includes("&lt;img"));
  assert.equal(ctx.deliveryTermsEl.innerHTML.includes("<img"), false);
  ctx.customer.deliveryMethod = "pickup";
  ctx.refreshPaymentAmounts();
  assert.equal(ctx.summaryShippingLabel.textContent, "Recojo");
  assert.equal(ctx.summaryShippingValue.textContent, "Previa coordinación");
  assert.match(ctx.deliveryTermsEl.innerHTML, /horario de recojo/);
  assert.doesNotMatch(ctx.deliveryTermsEl.innerHTML, /Entrega local/);
});

test("Olva: opción de entrega propia que comparte el bloque de agencia con Shalom", () => {
  assert.ok(registration.includes('name="delivery_method" value="olva"'));
  assert.match(registration, /olva-agencias\.json/);
  assert.match(registration, /const block = m === "olva" \? "shalom" : m;/);
  // deliveryFromProfile traduce un perfil Olva a destino provincias, con su tipo de punto.
  const fn = registration.slice(registration.indexOf("function deliveryFromProfile("), registration.indexOf("  async function loadProfile("));
  const ctx = vm.createContext({ kind: "" });
  vm.runInContext(`function olvaKind() { return kind; }\n${fn}`, ctx);
  const perfil = { delivery_method: "olva", shalom_name: "AGENTE CARAVELI", shalom_address: "AV. PERU NRO 104", shalom_department: "Arequipa", shalom_province: "Caraveli", shalom_district: "Caraveli" };
  ctx.kind = "Agente";
  const agente = ctx.deliveryFromProfile(perfil);
  assert.equal(agente.method, "olva");
  assert.equal(agente.destination, "provincias");
  assert.equal(agente.olvaKind, "Agente");
  assert.equal(agente.provDepartment, "Arequipa");
  assert.match(agente.label, /^Olva \(agente\) — AGENTE CARAVELI — Caraveli, Caraveli, Arequipa$/);
  ctx.kind = "";
  assert.match(ctx.deliveryFromProfile(perfil).label, /^Olva — AGENTE CARAVELI/);
  assert.equal(ctx.deliveryFromProfile({ ...perfil, delivery_method: "shalom" }).method, "shalom");
  assert.match(ctx.deliveryFromProfile({ ...perfil, delivery_method: "shalom" }).label, /^Shalom — /);
});

test("Olva: condiciones propias y aviso de pago del envío antes del despacho con agentes", async () => {
  const config = {};
  vm.runInNewContext(await read("src/checkout-config.js"), { window: config });
  const terms = config.BOOMART_CHECKOUT.deliveryTerms;
  assert.match(terms.olva.summary, /por Olva/);
  assert.match(terms.olva.balanceCondition, /clave de recojo/);
  assert.doesNotMatch(JSON.stringify(terms.olva), /Shalom|S\/\s*\d/, "sin mencionar Shalom ni montos de envío");
  assert.match(terms.provincias.summary, /por Shalom/, "Shalom conserva sus condiciones");

  const ctx = paymentContext(false);
  ctx.CHECKOUT = { deliveryTerms: terms };
  ctx.destinationLabel = () => "Olva — punto de prueba";
  const html = (deliveryMethod, olvaKind, destination = "provincias") => {
    Object.assign(ctx.customer, { deliveryMethod, olvaKind, destination });
    ctx.refreshPaymentAmounts();
    return ctx.deliveryTermsEl.innerHTML;
  };
  const agente = html("olva", "Agente");
  assert.ok(agente.includes(ctx.esc(terms.olva.summary)));
  assert.ok(agente.includes(ctx.esc(terms.olva.agentNote)), "con agente se avisa el pago previo del envío");
  const tienda = html("olva", "Tienda");
  assert.ok(tienda.includes(ctx.esc(terms.olva.balanceCondition)));
  assert.equal(tienda.includes("agente Olva: los agentes"), false, "con tienda no hay aviso de agente");
  assert.equal(tienda.includes(ctx.esc(terms.olva.agentNoteUnknown)), false);
  assert.ok(html("olva", "").includes(ctx.esc(terms.olva.agentNoteUnknown)), "sin saber el tipo, aviso general");
  const shalom = html("shalom", "");
  assert.ok(shalom.includes(ctx.esc(terms.provincias.summary)));
  assert.equal(/Olva/.test(shalom.replace("Olva — punto de prueba", "")), false, "Shalom no muestra textos de Olva");
});

test("no se crea una compra confirmada desde el checkout; los pedidos siguen por validar", () => {
  assert.match(checkout, /boomart:order-sent/);
  assert.doesNotMatch(checkout, /event_name\s*:\s*["']Purchase|confirmado_en|meta_compra_confirmar/);
  assert.match(registration, /registro_web_pedido_enviar/);
  assert.match(registration, /registro_web_guardar/);
});

test("pago en línea: pantalla completa /pagar/ sin ventana emergente, con el nombre claro de la opción", async () => {
  const config = await read("src/checkout-config.js");
  const checkout = await read("src/checkout.js");
  const page = await read("pagar/index.html");
  const code = await read("src/pagar.js");
  assert.match(config, /payPage: "\/pagar\/"/);
  assert.match(checkout, /window\.location\.href = `\$\{cfg\.payPage\}\?pedido=/, "el carrito abre la pantalla de pago");
  assert.match(page, /name="robots" content="noindex/);
  assert.match(page, /Tarjeta de débito o crédito \(Culqi\) o Yape en línea/);
  assert.match(code, /modal: false,\s*container: "#culqiContainer"/, "Culqi incrustado en la página, no emergente");
  assert.match(code, /culqi-cobrar/);
  assert.match(code, /culqi_estado_pedido/);
  assert.doesNotMatch(config + code + page, /sk_(test|live)_/);
});

test("al tocar el medio de pago se pasa directo a pagar (tras la ruleta si aún se puede girar)", async () => {
  const checkout = await read("src/checkout.js");
  const click = checkout.slice(checkout.indexOf('document.querySelectorAll("[data-payment-method]").forEach((button) => {'), checkout.indexOf("function ruletaPorGirar"));
  assert.match(click, /renderPaymentDetail\(\);\s*avanzarAlPago\(selectedPaymentMethod\);/);
  assert.match(checkout, /function irAlPago\(methodKey\) \{[\s\S]*?if \(isCardPayment\(\)\) \{[\s\S]*?payWithCulqi\(state\)/);
  assert.match(checkout, /if \(ruletaPorGirar\(\)\) \{\s*pagoPendiente = methodKey;/);
  assert.match(checkout, /e === "disponible" \|\| e === "regiro"/);
  assert.match(checkout, /if \(!pagoPendiente \|\| ruletaPorGirar\(\)\) return;/);
});


test("adelanto del 50 %: solo sin tarjeta, y las dos mitades suman el total", () => {
  for (const [card, total, pay, rest] of [[false, 225, 112.5, 112.5], [false, 99.99, 50, 49.99], [true, 225, 225, 0]]) {
    const ctx = { card, pagoAdelanto: true, polos: false, selectedPaymentMethod: card ? "culqi" : "yape", isCardPayment: () => card,
      medioDelPago: () => (card ? "linea" : "manual"), ruletaCupon: () => null, window: {} };
    vm.createContext(ctx);
    vm.runInContext(planSource.slice(0, planSource.indexOf("const medioDelPago")), ctx);
    const plan = ctx.paymentPlan({ totals: { total, couponApplied: false } });
    assert.deepEqual([plan.pay, plan.rest, plan.advance], [pay, rest, !card]);
  }
});
