/*
 * Estado del carrito de compra. Sin dependencias externas, guarda en localStorage
 * cuando esta disponible (si no, el carrito sigue funcionando solo durante la sesion).
 * Los precios NUNCA se guardan en el carrito: cada linea solo guarda productId +
 * variante + cantidad, y el precio se resuelve siempre contra el catalogo vigente
 * (window.BOOMART_PRODUCTS) al momento de mostrarlo o calcular totales.
 */
(function () {
  "use strict";

  const polos = document.body.classList.contains("polos-store");
  const STORAGE_KEY = polos ? "boomart_polos_cart_v1" : "boomart_cart_v1";
  // Ruleta de descuento (pedido de Adrian, 2026-12-01; reemplaza al cupon de
  // bienvenida del 10%): el porcentaje ganado lo decide y guarda el servidor;
  // src/ruleta.js lo expone en window.BoomartRuleta.porcentaje(). Si ese
  // archivo no esta cargado (polos u otra pagina), no hay descuento.
  const RULETA_PCTS = [5, 10, 15, 20, 25];
  const listeners = new Set();

  function safeStorage() {
    try {
      const testKey = "__boomart_storage_test__";
      window.localStorage.setItem(testKey, "1");
      window.localStorage.removeItem(testKey);
      return window.localStorage;
    } catch (err) {
      return null;
    }
  }

  const storage = safeStorage();
  let items = loadFromStorage();

  function loadFromStorage() {
    if (!storage) return [];
    try {
      const raw = storage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((line) => line && typeof line.productId === "string")
        .map((line) => ({
          productId: line.productId,
          variant: line.variant || null,
          quantity: Math.max(1, Math.floor(Number(line.quantity) || 1))
        }));
    } catch (err) {
      return [];
    }
  }

  function persist() {
    if (!storage) return;
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch (err) {
      // almacenamiento no disponible (modo privado, cuota llena, etc.) -- el carrito
      // sigue funcionando en memoria durante la sesion actual.
    }
  }

  function notify() {
    listeners.forEach((fn) => {
      try {
        fn(getState());
      } catch (err) {
        /* un listener roto no debe tumbar el resto */
      }
    });
  }

  // Enlaces de compra (18-dic-2026): producto personalizado que Adrián crea en Venta BA y envía como
  // boomart.pe/pedido/?p=CODIGO. Esa página lo guarda aquí; no entra al catálogo público. Precio y
  // cantidad son fijos y el servidor los vuelve a imponer al cobrar (enlace_publico + control en la base).
  const ENLACES_KEY = "boomart_enlaces_v1";
  function enlaces() {
    if (!storage || polos) return [];
    try {
      const lista = JSON.parse(storage.getItem(ENLACES_KEY) || "[]");
      const ahora = Date.now();
      return Array.isArray(lista)
        ? lista.filter((p) => p && /^enlace:[A-Z0-9]{6}$/.test(p.id) && Number(p.regularPrice) > 0 && !(Date.parse(p.vence) < ahora))
        : [];
    } catch (err) {
      return [];
    }
  }

  function findProduct(productId) {
    if (String(productId).startsWith("enlace:")) return enlaces().find((product) => product.id === productId) || null;
    const catalog = window.BOOMART_PRODUCTS || [];
    return catalog.find((product) => product.id === productId) || null;
  }

  function cantidadFija(product) {
    const n = Math.floor(Number(product && product.cantidadFija));
    return n >= 1 ? n : 0;
  }

  // Tamaños de máscaras y cascos (pedido de Adrián, 2026-10-18): adulto por defecto;
  // niño cuesta 10 % menos que adulto (precio propio, no descuento), redondeado al sol.
  // Un producto los ofrece con "sizeOptions": true. Misma regla en app.js (sizePrice).
  const SIZE_LABELS = { adulto: "Tamaño adulto", nino: "Tamaño niño" };
  const CHILD_PRICE_FACTOR = 0.9;
  // Pandora Box solas (2026-10-18): set completo o signos sueltos ("signPicker").
  const SIGN_LABELS = { aries: "Aries", tauro: "Tauro", geminis: "Géminis", cancer: "Cáncer", leo: "Leo", virgo: "Virgo", libra: "Libra", escorpio: "Escorpio", sagitario: "Sagitario", capricornio: "Capricornio", acuario: "Acuario", piscis: "Piscis" };

  // Resuelve nombre, imagen y precio unitario vigente para una variante de producto.
  // variantKey: null para productos simples; "combo" | "temple" | "pandora" | "pedestal" | "pandora-sola" para templos;
  // "adulto" | "nino" para productos con tamaños.
  function resolveVariant(product, variantKey) {
    if (!product) return null;
    if (product.tallas) {
      const [cut, size, extra] = String(variantKey || "").split(":");
      const label = {mujer: "Mujer", hombre: "Hombre"}[cut];
      const unitPrice = Number(product.regularPrice);
      if (product.tallas.includes(variantKey)) {
        return { variantKey, variantLabel: `Talla ${variantKey} · Corte pendiente`, unitPrice, needsCut: true };
      }
      if (!label || extra !== undefined || !product.cortes?.[cut]?.includes(size)) return null;
      return { variantKey, variantLabel: `${label} · Talla ${size}`, unitPrice };
    }
    if (product.modelOptions?.length) {
      const parts = String(variantKey || "").split(":");
      // Los carritos existentes con adulto/nino conservan la máscara clásica.
      const legacySize = SIZE_LABELS[parts[0]] ? parts[0] : null;
      const model = legacySize || !variantKey ? product.modelOptions[0]
        : product.modelOptions.find((option) => option.id === parts[0]);
      if (!model) return null;
      if (!product.sizeOptions) {
        return {
          variantKey: model.id,
          variantLabel: model.name,
          image: model.gallery?.[0] || product.image,
          unitPrice: Number(model.regularPrice) || 0
        };
      }
      const size = legacySize || (SIZE_LABELS[parts[1]] ? parts[1] : "adulto");
      const base = Number(model.regularPrice) || 0;
      return {
        variantKey: `${model.id}:${size}`,
        variantLabel: `${model.name} · ${SIZE_LABELS[size]}`,
        image: model.gallery?.[0] || product.image,
        unitPrice: size === "nino" ? Math.round(base * CHILD_PRICE_FACTOR) : base
      };
    }
    if (product.signPicker) {
      const sp = product.signPicker;
      if (variantKey && SIGN_LABELS[variantKey]) {
        return { variantKey, variantLabel: SIGN_LABELS[variantKey], unitPrice: Number(sp.unitPrice) || 0 };
      }
      return { variantKey: "set12", variantLabel: "Set completo (12 signos)", unitPrice: Number(sp.setPrice) || 0 };
    }
    if (product.sizeOptions) {
      const key = SIZE_LABELS[variantKey] ? variantKey : "adulto";
      return {
        variantKey: key,
        variantLabel: SIZE_LABELS[key],
        unitPrice: key === "nino"
          ? Math.round((Number(product.regularPrice) || 0) * CHILD_PRICE_FACTOR)
          : Number(product.regularPrice) || 0
      };
    }
    if (product.templePricing) {
      const key = variantKey && product.templePricing[variantKey] != null ? variantKey : null;
      if (!key) return null;
      const labels = { combo: "Combo (templo + Pandora Box + pedestal)", temple: "Templo solo", pandora: "Pandora Box + pedestal", pedestal: "Pedestal solo", "pandora-sola": "Pandora Box sola" };
      return {
        variantKey: key,
        variantLabel: labels[key],
        unitPrice: Number(product.templePricing[key])
      };
    }
    return {
      variantKey: null,
      variantLabel: null,
      unitPrice: Number(product.regularPrice) || 0
    };
  }

  function toCents(soles) {
    return Math.round(Number(soles || 0) * 100);
  }

  function fromCents(cents) {
    return Number((cents / 100).toFixed(2));
  }

  function lineKey(productId, variantKey) {
    return `${productId}::${variantKey || "-"}`;
  }

  function readRuletaPct() {
    try {
      const ruleta = window.BoomartRuleta;
      const pct = ruleta && typeof ruleta.porcentaje === "function" ? Number(ruleta.porcentaje()) : 0;
      return RULETA_PCTS.includes(pct) ? pct : 0;
    } catch (err) {
      return 0;
    }
  }

  // Devuelve las lineas del carrito ya resueltas contra el catalogo vigente,
  // descartando silenciosamente productos/variantes que ya no existan.
  function getResolvedLines() {
    // Las skins de S/20 son componentes de un pack, nunca una compra suelta.
    // También limpia carritos antiguos si se quitó su última base.
    const skins = findProduct("skins-zelda-nintendo-switch-2");
    if (skins) {
      const hasBase = items.some(line => line.productId === skins.id && skins.modelOptions.some(model => model.id === String(line.variant || skins.modelOptions[0].id).split(":")[0] && !model.addon));
      if (!hasBase) {
        const valid = items.filter(line => line.productId !== skins.id || !skins.modelOptions.some(model => model.id === String(line.variant || "").split(":")[0] && model.addon));
        if (valid.length !== items.length) { items = valid; persist(); }
      }
    }
    const resolved = [];
    items.forEach((line) => {
      const product = findProduct(line.productId);
      if (!product) return;
      const variant = resolveVariant(product, line.variant);
      if (!variant) return;
      // Línea guardada antes de que el producto tuviera tamaños: queda como adulto.
      if (line.variant !== variant.variantKey) line.variant = variant.variantKey;
      const unitCents = toCents(variant.unitPrice);
      const fija = cantidadFija(product);
      if (fija && line.quantity !== fija) line.quantity = fija;
      const quantity = Math.max(1, Math.floor(line.quantity));
      resolved.push({
        productId: product.id,
        name: product.name,
        category: product.category,
        image: variant.image || product.image || "",
        variantKey: variant.variantKey,
        variantLabel: variant.variantLabel,
        ...(variant.needsCut && { needsCut: true }),
        ...(cantidadFija(product) && { fixedQuantity: true }),
        unitPrice: variant.unitPrice,
        quantity,
        subtotal: fromCents(unitCents * quantity)
      });
    });
    return resolved;
  }

  function getTotals(lines) {
    const resolvedLines = lines || getResolvedLines();
    const subtotalCents = resolvedLines.reduce((sum, line) => sum + toCents(line.unitPrice) * line.quantity, 0);
    const itemCount = resolvedLines.reduce((sum, line) => sum + line.quantity, 0);
    const promo = window.BOOMART_POLOS_PROMOTION;
    const ruletaPct = polos ? 0 : readRuletaPct();
    const couponApplied = !polos && itemCount > 0 && ruletaPct > 0;
    const packDiscountCents = polos && promo
      ? Math.floor(itemCount / promo.cantidad) * Math.max(0, toCents(50 * promo.cantidad - promo.precio))
      : 0;
    const discountCents = couponApplied ? Math.round(subtotalCents * ruletaPct / 100) : packDiscountCents;
    const totalCents = subtotalCents - discountCents;
    const rate = Number((window.BOOMART_CHECKOUT && window.BOOMART_CHECKOUT.advanceRate) || 0.5);
    const advanceCents = Math.round(totalCents * rate);
    const balanceCents = totalCents - advanceCents;
    return {
      itemCount,
      packDiscount: fromCents(packDiscountCents),
      subtotal: fromCents(subtotalCents),
      couponApplied,
      ruletaPct: couponApplied ? ruletaPct : 0,
      discount: fromCents(discountCents),
      total: fromCents(totalCents),
      advance: fromCents(advanceCents),
      balance: fromCents(balanceCents),
      advanceRate: rate
    };
  }

  function getState() {
    const lines = getResolvedLines();
    return { lines, totals: getTotals(lines) };
  }

  function add(productId, variantKey, quantity) {
    const product = findProduct(productId);
    if (!product) return getState();
    getResolvedLines(); // No reactivar adicionales huérfanas de un carrito viejo.
    const variant = resolveVariant(product, variantKey || null);
    if (!variant) return getState();
    if (product.id === "skins-zelda-nintendo-switch-2" && product.modelOptions.find(model => model.id === variant.variantKey)?.addon &&
        !getResolvedLines().some(line => line.productId === productId && product.modelOptions.some(model => model.id === line.variantKey && !model.addon))) return getState();
    const fija = cantidadFija(product);
    const qty = fija || Math.max(1, Math.floor(Number(quantity) || 1));
    const key = lineKey(productId, variant.variantKey);
    const existing = items.find((line) => lineKey(line.productId, line.variant) === key);
    if (existing) {
      existing.quantity = fija || existing.quantity + qty;
    } else {
      items.push({ productId, variant: variant.variantKey, quantity: qty });
    }
    persist();
    notify();
    return getState();
  }

  // Una sola operación para el pack configurado. Precios siempre del catálogo;
  // once diseños distintos aplican la colección completa de S/200.
  function addSkinPack(productId, selection, quantity) {
    const product = findProduct(productId);
    if (product?.id !== "skins-zelda-nintendo-switch-2") return getState();
    getResolvedLines();
    const base = product.modelOptions.find(model => model.id === selection?.base && !model.addon);
    if (!base || !Array.isArray(selection.extras)) return getState();
    const ids = [...new Set(selection.extras)].filter(id => id !== base.id);
    const extras = ids.map(id => product.modelOptions.find(model => model.id === `extra-${id}` && model.addon));
    if (extras.some(model => !model)) return getState();
    const skinCount = product.modelOptions.filter(model => !model.addon && model.id !== "set-11").length;
    const keys = base.id === "set-11" || extras.length === skinCount - 1 ? ["set-11"] : [base.id, ...extras.map(model => model.id)];
    const qty = Math.max(1, Math.floor(Number(quantity) || 1));
    keys.forEach(variant => {
      const existing = items.find(line => line.productId === productId && line.variant === variant);
      if (existing) existing.quantity += qty;
      else items.push({ productId, variant, quantity: qty });
    });
    persist(); notify();
    return getState();
  }

  function setQuantity(productId, variantKey, quantity) {
    const key = lineKey(productId, variantKey || null);
    const qty = Math.floor(Number(quantity) || 0);
    if (qty <= 0) {
      items = items.filter((line) => lineKey(line.productId, line.variant) !== key);
    } else {
      const existing = items.find((line) => lineKey(line.productId, line.variant) === key);
      if (existing) existing.quantity = cantidadFija(findProduct(productId)) || qty;
    }
    persist();
    notify();
    return getState();
  }

  function choosePolosCut(productId, size, cut) {
    const product = findProduct(productId);
    const pending = items.find(line => line.productId === productId && line.variant === size);
    const variant = cut + ":" + size;
    if (!pending || !product?.cortes?.[cut]?.includes(size)) return;
    const existing = items.find(line => line.productId === productId && line.variant === variant);
    if (existing) {
      existing.quantity += pending.quantity;
      items = items.filter(line => line !== pending);
    } else {
      pending.variant = variant;
    }
    persist();
    notify();
  }

  function remove(productId, variantKey) {
    const key = lineKey(productId, variantKey || null);
    items = items.filter((line) => lineKey(line.productId, line.variant) !== key);
    persist();
    notify();
    return getState();
  }

  function clear() {
    items = [];
    persist();
    notify();
    return getState();
  }

  function subscribe(fn) {
    if (typeof fn !== "function") return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  // Fuerza a los suscriptores a repintar con el estado actual, sin cambiar
  // nada del carrito -- lo usa account.js cuando cambia la elegibilidad del
  // cupon de bienvenida (login/registro) para que un carrito ya abierto en
  // pantalla actualice sus totales sin esperar a que se agregue/quite algo.
  function refresh() {
    notify();
  }

  window.BoomartCart = {
    getState,
    getTotals,
    add,
    addSkinPack,
    setQuantity,
    choosePolosCut,
    remove,
    clear,
    subscribe,
    refresh,
    // utilidades expuestas para checkout.js (mensaje de WhatsApp, formularios, etc.)
    toCents,
    fromCents
  };
})();
