// El servidor (supabase/functions/_shared/precios.js) cobra con Culqi exactamente lo que el
// carrito (src/cart.js) muestra, en todo el catálogo y en polos. Uso: node --test scripts/test-culqi-precios.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { calcularPedido, catalogoPolos, resolverVariante } from "../supabase/functions/_shared/precios.js";

const root = new URL("../", import.meta.url);
const read = (name) => readFile(new URL(name, root), "utf8");
const cartSource = await read("src/cart.js");
const products = JSON.parse(await read("data/products.json"));
const polosData = JSON.parse(await read("polos/data/polos.json"));
const polos = catalogoPolos(polosData);

function carrito(catalog, esPolos, promo) {
  const storage = new Map();
  const window = { BOOMART_PRODUCTS: catalog, BOOMART_POLOS_PROMOTION: promo,
    localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: (k) => storage.delete(k) } };
  vm.runInNewContext(cartSource, { window, document: { body: { classList: { contains: (c) => esPolos && c === "polos-store" } } } });
  return window.BoomartCart;
}

// Todas las variantes que el carrito puede guardar para un producto.
function variantesDe(p) {
  if (p.tallas) {
    const out = [...p.tallas];
    for (const [cut, sizes] of Object.entries(p.cortes || {})) for (const s of sizes) out.push(`${cut}:${s}`);
    return out;
  }
  if (p.modelOptions?.length) {
    return p.modelOptions.flatMap((m) => (p.sizeOptions ? [`${m.id}:adulto`, `${m.id}:nino`] : [m.id]));
  }
  if (p.signPicker) return ["set12", "aries", "piscis"];
  if (p.sizeOptions) return ["adulto", "nino"];
  if (p.templePricing) return Object.keys(p.templePricing);
  return [null];
}

test("cada producto y variante de la tienda principal: mismo precio en carrito y servidor", () => {
  let revisadas = 0;
  for (const p of products) {
    for (const variante of variantesDe(p)) {
      const cart = carrito(products, false);
      cart.add(p.id, variante, 2);
      const lineas = cart.getState().lines;
      if (!lineas.length) continue; // el carrito tampoco la acepta (p. ej. skin adicional suelta)
      const r = calcularPedido({ productos: products }, "principal", lineas.map((l) => ({ id: l.productId, variante: l.variantKey, cantidad: l.quantity })));
      assert.equal(r.ok, true, `${p.id}:${variante} ${r.error || ""}`);
      assert.equal(r.total_centimos, Math.round(cart.getState().totals.subtotal * 100), `${p.id}:${variante}`);
      assert.equal(r.items[0].variante, lineas[0].variantLabel || "", `${p.id}:${variante}`);
      revisadas++;
    }
  }
  assert.ok(revisadas > products.length, `revisadas ${revisadas}`);
});

test("polos: mismo precio por talla y corte, con la promoción por packs", () => {
  const promo = polos.promocion;
  assert.ok(promo && promo.cantidad > 0, "polos.json trae promoción");
  for (const unidades of [1, promo.cantidad - 1, promo.cantidad, promo.cantidad * 2 + 1]) {
    const cart = carrito(polos.productos, true, promo);
    const p = polos.productos[0];
    const v = variantesDe(p).find((x) => x.includes(":"));
    cart.add(p.id, v, unidades);
    const lineas = cart.getState().lines.map((l) => ({ id: l.productId, variante: l.variantKey, cantidad: l.quantity }));
    const r = calcularPedido(polos, "polos", lineas);
    assert.equal(r.ok, true, r.error);
    const t = cart.getState().totals;
    assert.equal(r.total_centimos, Math.round(t.total * 100), `unidades ${unidades}`);
    assert.equal(r.descuento_centimos, Math.round(t.packDiscount * 100), `unidades ${unidades}`);
  }
  for (const p of polos.productos) {
    for (const v of variantesDe(p)) {
      const cart = carrito(polos.productos, true, null);
      cart.add(p.id, v, 1);
      const r = calcularPedido({ productos: polos.productos }, "polos", [{ id: p.id, variante: v, cantidad: 1 }]);
      assert.equal(r.ok, true, `${p.id}:${v}`);
      assert.equal(r.total_centimos, Math.round(cart.getState().totals.total * 100), `${p.id}:${v}`);
    }
  }
});

test("rechaza lo que el navegador no debería poder mandar", () => {
  const cat = { productos: products };
  const conTemplo = products.find((p) => p.templePricing);
  const simple = products.find((p) => !p.templePricing && !p.modelOptions && !p.sizeOptions && !p.signPicker && !p.tallas);
  const casos = [
    [[], "items"],
    [[{ id: "no-existe", cantidad: 1 }], "producto"],
    [[{ id: conTemplo.id, variante: "inventada", cantidad: 1 }], "variante"],
    [[{ id: conTemplo.id, variante: null, cantidad: 1 }], "variante"],
    [[{ id: simple.id, cantidad: 0 }], "cantidad"],
    [[{ id: simple.id, cantidad: 1.5 }], "cantidad"],
    [[{ id: simple.id, cantidad: 1000 }], "cantidad"],
    [Array.from({ length: 61 }, () => ({ id: simple.id, cantidad: 1 })), "items"],
  ];
  for (const [lineas, error] of casos) assert.equal(calcularPedido(cat, "principal", lineas).error, error, JSON.stringify(lineas).slice(0, 80));
  assert.equal(calcularPedido(cat, "otra", [{ id: simple.id, cantidad: 1 }]).error, "tienda");
  // Un precio enviado por el navegador se ignora: manda el catálogo.
  const r = calcularPedido(cat, "principal", [{ id: simple.id, cantidad: 1, precio: 1, total: 1 }]);
  assert.equal(r.total_centimos, Math.round(simple.regularPrice * 100));
  // La tienda principal no tiene descuento por packs ni ruleta en Culqi.
  assert.equal(r.descuento_centimos, 0);
  // Líneas repetidas se suman en una.
  const dos = calcularPedido(cat, "principal", [{ id: simple.id, cantidad: 1 }, { id: simple.id, cantidad: 2 }]);
  assert.equal(dos.items.length, 1);
  assert.equal(dos.items[0].cantidad, 3);
});

test("skins de Zelda: la adicional sola no se vende", () => {
  const skins = products.find((p) => p.id === "skins-zelda-nintendo-switch-2");
  if (!skins) return;
  const addon = skins.modelOptions.find((m) => m.addon);
  const base = skins.modelOptions.find((m) => !m.addon);
  if (!addon || !base) return;
  const cat = { productos: products };
  assert.equal(calcularPedido(cat, "principal", [{ id: skins.id, variante: addon.id, cantidad: 1 }]).error, "variante");
  assert.equal(calcularPedido(cat, "principal", [{ id: skins.id, variante: base.id, cantidad: 1 }, { id: skins.id, variante: addon.id, cantidad: 1 }]).ok, true);
  assert.ok(resolverVariante(skins, addon.id).addon);
});
