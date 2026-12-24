/*
 * Interfaz del carrito y del recorrido de pedido (datos -> resumen y pago ->
 * WhatsApp). Depende de window.BoomartCart (cart.js) y window.BOOMART_CHECKOUT
 * (checkout-config.js), ya cargados antes de este archivo. No modifica products.js/app.js
 * mas alla de los enganches ya agregados ahi (data-add-to-cart, etc.).
 */
(function () {
  "use strict";

  const CHECKOUT = window.BOOMART_CHECKOUT || {};
  const polos = document.body.classList.contains("polos-store");
  const money = (value) => `S/${Number(value || 0).toFixed(2)}`;
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  // Medicion propia (src/track.js). Siempre opcional: nunca debe romper el carrito.
  const trackEvt = (name, props) => {
    try {
      if (window.BoomartTrack) window.BoomartTrack.event(name, props);
      if (name === "pedido_whatsapp" && window.BoomartTrack?.flush) window.BoomartTrack.flush();
    } catch (e) { /* nada */ }
  };
  const trackCart = (name, extra) => {
    try {
      const totals = window.BoomartCart.getState().totals;
      trackEvt(name, Object.assign({ c: totals.itemCount, v: totals.total }, extra || {}));
    } catch (e) { /* nada */ }
  };

  // Mismo criterio que app.js: en pantalla se pide el .webp (mas liviano); el
  // .jpg original queda intacto para og:image. Ver scripts/optimize-images.mjs.
  // Con «/» delante para que la foto también cargue en las fichas /producto/<id>/ (12-dic-2026).
  const webpSrc = (src) =>
    src && src.startsWith("assets/products/") ? "/" + src.replace(/\.(jpe?g|png)$/i, ".webp") : src;

  // Recuerda nombre y destino del cliente en este mismo navegador/dispositivo
  // (localStorage), para autocompletar el formulario en su proxima visita. No
  // sincroniza entre dispositivos distintos: eso requeriria cuentas de usuario
  // y un servidor, que esta web no tiene.
  const CUSTOMER_STORAGE_KEY = "boomart_customer_v1";

  function safeCustomerStorage() {
    try {
      const testKey = "__boomart_storage_test__";
      window.localStorage.setItem(testKey, "1");
      window.localStorage.removeItem(testKey);
      return window.localStorage;
    } catch (err) {
      return null;
    }
  }

  const customerStorage = safeCustomerStorage();

  function loadSavedCustomer() {
    if (!customerStorage) return null;
    try {
      const raw = customerStorage.getItem(CUSTOMER_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch (err) {
      return null;
    }
  }

  function saveCustomer(data) {
    if (!customerStorage) return;
    try {
      // Fusiona en vez de reemplazar: account.js guarda aqui mismo datos que
      // este formulario no conoce (isAccountCustomer, docType, docNumber) --
      // sobrescribir todo el objeto los borraria sin querer.
      const existing = loadSavedCustomer() || {};
      customerStorage.setItem(CUSTOMER_STORAGE_KEY, JSON.stringify({ ...existing, ...data }));
    } catch (err) {
      // almacenamiento no disponible (modo privado, cuota llena, etc.) -- el
      // formulario sigue funcionando, solo no se recuerda para la proxima visita.
    }
  }

  const cartToggle = document.querySelector("#cartToggle");
  const cartFloatToggle = document.querySelector("#cartFloatToggle");
  const cartCountFloatEl = document.querySelector("#cartCountFloat");
  const cartDrawer = document.querySelector("#cartDrawer");
  const cartBackdrop = document.querySelector("#cartBackdrop");
  const closeCartBtn = document.querySelector("#closeCart");
  const cartLinesEl = document.querySelector("#cartLines");
  const cartCouponRow = document.querySelector("#cartCouponRow");
  const cartSubtotalDisplay = document.querySelector("#cartSubtotalDisplay");
  const cartDiscountRow = document.querySelector("#cartDiscountRow");
  const cartDiscountDisplay = document.querySelector("#cartDiscountDisplay");
  const cartTotalDisplay = document.querySelector("#cartTotalDisplay");
  const cartCountEl = document.querySelector("#cartCount");
  const startCheckoutBtn = document.querySelector("#startCheckout");
  const clearCartBtn = document.querySelector("#clearCartBtn");
  const cartToast = document.querySelector("#cartToast");

  const checkoutDialog = document.querySelector("#checkoutDialog");
  const closeCheckoutBtn = document.querySelector("#closeCheckout");
  const summaryLinesEl = document.querySelector("#summaryLines");
  const summaryCouponRow = document.querySelector("#summaryCouponRow");
  const summarySubtotalEl = document.querySelector("#summarySubtotal");
  const summaryDiscountRow = document.querySelector("#summaryDiscountRow");
  const summaryDiscountEl = document.querySelector("#summaryDiscount");
  const summaryTotalEl = document.querySelector("#summaryTotal");
  const summaryCustomerEl = document.querySelector("#summaryCustomer");
  const summaryShippingLabel = document.querySelector("#summaryShippingLabel");
  const summaryShippingValue = document.querySelector("#summaryShippingValue");
  const deliveryTermsEl = document.querySelector("#deliveryTerms");
  const paymentAdvanceAmountEl = document.querySelector("#paymentAdvanceAmount");
  const paymentDetailEl = document.querySelector("#paymentDetail");
  const confirmWhatsappBtn = document.querySelector("#confirmWhatsapp");
  const reopenWhatsappLink = document.querySelector("#reopenWhatsapp");

  const customer = {
    name: "",
    lastName: "",
    phone: "",
    email: "",
    destination: null,
    limaDistrict: "",
    provDepartment: "",
    provProvince: "",
    addressDetail: ""
  };
  let selectedPaymentMethod = null;
  // Al tocar un medio de pago se pasa directo a pagar (pedido de Adrián, 16-dic-2026).
  let pagoPendiente = null; // medio que espera a que termine la ruleta
  let esperaRuleta = null;
  // Desde el 23/12/2026 (pedido de Adrián) Yape, Plin y transferencia permiten adelantar el 50 % y
  // pagar el resto al envío. Con tarjeta (Culqi) se paga siempre el 100 %.
  let pagoAdelanto = false;

  // Ruleta de descuento (2026-12-01, reemplaza al cupon del 10%): texto de la
  // fila de descuento con el porcentaje ganado. En polos la fila no se toca.
  // Desde el cupón NAV- (2026-12-01): muestra el código del cupón cuando lo hay.
  const ruletaCode = () => {
    try {
      const r = window.BoomartRuleta;
      return (r && typeof r.codigo === "function" && r.codigo()) || "";
    } catch (err) {
      return "";
    }
  };
  const ruletaLabel = (totals) => {
    const code = ruletaCode();
    return code ? `Cupón ${code} (-${totals.ruletaPct}%)` : `Descuento ruleta (-${totals.ruletaPct}%)`;
  };
  function setRuletaLabel(row, totals) {
    if (polos || !row || !totals.ruletaPct) return;
    const label = row.querySelector("span");
    if (label) label.textContent = `🎁 ${ruletaLabel(totals)}`;
  }

  // ---------- Carrito: badge + panel lateral ----------

  const cartLineMarkup = (line) => `
    <div class="cart-line" data-line-product="${line.productId}" data-line-variant="${line.variantKey || ""}">
      <div class="cart-line-media">
        ${line.image ? `<img src="${webpSrc(line.image)}" alt="${line.name}" loading="lazy" decoding="async">` : ""}
      </div>
      <div class="cart-line-info">
        <p class="cart-line-name">${line.name}</p>
        ${line.variantLabel ? `<p class="cart-line-variant">${line.variantLabel}</p>` : ""}
        ${line.needsCut ? `<label class="cart-cut-label">Corte
          <select data-cart-cut><option value="">Elige el corte</option><option value="mujer">Mujer</option><option value="hombre">Hombre</option></select></label>` : ""}
        <p class="cart-line-price">${money(line.unitPrice)} c/u</p>
        ${line.fixedQuantity ? `<p class="cart-line-variant">Cantidad: ${line.quantity} · pedido personalizado</p>` : `<div class="qty-stepper small" role="group" aria-label="Cantidad de ${line.name}">
          <button type="button" class="qty-btn" data-cart-qty-decrease aria-label="Quitar una unidad">−</button>
          <span class="qty-value">${line.quantity}</span>
          <button type="button" class="qty-btn" data-cart-qty-increase aria-label="Agregar una unidad">+</button>
        </div>`}
      </div>
      <div class="cart-line-end">
        <strong>${money(line.subtotal)}</strong>
        <button type="button" class="link-button" data-cart-remove aria-label="Quitar ${line.name} del carrito">Quitar</button>
      </div>
    </div>
  `;

  const renderCart = (state) => {
    const cartState = state || window.BoomartCart.getState();

    cartCountEl.textContent = String(cartState.totals.itemCount);
    cartCountEl.hidden = cartState.totals.itemCount === 0;
    if (cartCountFloatEl) {
      cartCountFloatEl.textContent = String(cartState.totals.itemCount);
      cartCountFloatEl.hidden = cartState.totals.itemCount === 0;
    }

    if (!cartState.lines.length) {
      cartLinesEl.innerHTML = `<p class="cart-empty">Tu carrito está vacío. Agrega productos desde el catálogo.</p>`;
    } else {
      cartLinesEl.innerHTML = cartState.lines.map(cartLineMarkup).join("");
    }

    const couponApplied = cartState.totals.discount > 0;
    cartCouponRow.hidden = !couponApplied;
    cartDiscountRow.hidden = !couponApplied;
    if (couponApplied) {
      setRuletaLabel(cartDiscountRow, cartState.totals);
      cartSubtotalDisplay.textContent = money(cartState.totals.subtotal);
      cartDiscountDisplay.textContent = `-${money(cartState.totals.discount)}`;
    }
    cartTotalDisplay.textContent = money(cartState.totals.total);
    const pendingCut = cartState.lines.some(line => line.needsCut);
    startCheckoutBtn.disabled = cartState.lines.length === 0 || pendingCut;
    const cutHint = document.querySelector("#cartCutHint");
    if (cutHint) cutHint.hidden = !pendingCut;
    const packProgress = document.querySelector("#cartPackProgress");
    const promo = window.BOOMART_POLOS_PROMOTION;
    if (packProgress && promo) {
      const count = cartState.totals.itemCount;
      const remaining = promo.cantidad - count % promo.cantidad;
      packProgress.textContent = count === 0 || remaining === promo.cantidad
        ? `${promo.cantidad} polos por ${money(promo.precio)}`
        : `Agrega ${remaining} ${remaining === 1 ? "polo" : "polos"} para ${count >= promo.cantidad ? "otro pack" : "activar el pack"}.`;
    }
  };

  const openCart = () => {
    cartDrawer.hidden = false;
    cartBackdrop.hidden = false;
    cartToggle.setAttribute("aria-expanded", "true");
    cartFloatToggle?.setAttribute("aria-expanded", "true");
    closeCartBtn.focus();
  };

  const closeCart = () => {
    cartDrawer.hidden = true;
    cartBackdrop.hidden = true;
    cartToggle.setAttribute("aria-expanded", "false");
    cartFloatToggle?.setAttribute("aria-expanded", "false");
    cartToggle.focus();
  };

  // Aviso breve arriba al agregar un producto: NO abre el panel completo, para que
  // el cliente pueda seguir viendo y explorando todo el catalogo sin interrupcion.
  let toastHideTimer = null;
  let toastCollapseTimer = null;
  const showAddedToast = (addedQty, line, itemCount) => {
    clearTimeout(toastHideTimer);
    clearTimeout(toastCollapseTimer);
    const variantPart = line.variantLabel ? ` (${line.variantLabel})` : "";
    cartToast.innerHTML = `
      <span>Agregado: <strong>${addedQty}x ${line.name}${variantPart}</strong> · ${itemCount} producto${itemCount === 1 ? "" : "s"} en el carrito</span>
      <span class="cart-toast-actions">
        <button type="button" class="cart-toast-keep" data-toast-keep>Seguir comprando</button>
        <button type="button" class="cart-toast-view" data-toast-view-cart>Ver carrito</button>
      </span>
    `;
    cartToast.hidden = false;
    // doble via para que aparezca aunque rAF este pausado (pestana en 2do plano).
    requestAnimationFrame(() => cartToast.classList.add("is-visible"));
    setTimeout(() => cartToast.classList.add("is-visible"), 30);
    toastHideTimer = setTimeout(() => {
      cartToast.classList.remove("is-visible");
      toastCollapseTimer = setTimeout(() => {
        cartToast.hidden = true;
      }, 240);
    }, 4200);
  };

  // «Comprar» (pedido de Adrián, 3-dic-2026): al agregar se abre el carrito para que quede claro que el
  // producto pasó al carrito. El encabezado avisa «¡Listo! Se agregó a tu carrito» y la línea se ilumina.
  const estiloComprar = document.createElement("style");
  estiloComprar.textContent = `
    .cart-line.cart-line-nueva{animation:cartLineNueva 2.2s ease}
    @keyframes cartLineNueva{0%,35%{background:#FFF3C4;box-shadow:inset 4px 0 0 #E1132F}100%{background:transparent;box-shadow:none}}
    .brand-context .cart-recien{color:#B50F27 !important}
    @media (prefers-reduced-motion:reduce){.cart-line.cart-line-nueva{animation:none;background:#FFF3C4}}`;
  document.head.appendChild(estiloComprar);
  let avisoCarritoTimer = null;
  const showAddedInCart = (line) => {
    hideToast();
    // si se compró desde el asistente, se cierra para que el carrito quede a la vista
    const asistente = document.querySelector(".shopping-assistant.is-open .shopping-assistant-close");
    if (asistente) asistente.click();
    openCart();
    const kicker = cartDrawer.querySelector(".brand-context div > span");
    if (kicker) {
      if (!kicker.dataset.original) kicker.dataset.original = kicker.textContent;
      kicker.textContent = "¡LISTO! SE AGREGÓ A TU CARRITO";
      kicker.classList.add("cart-recien");
      clearTimeout(avisoCarritoTimer);
      avisoCarritoTimer = setTimeout(() => {
        kicker.textContent = kicker.dataset.original;
        kicker.classList.remove("cart-recien");
      }, 5000);
    }
    if (line && cartLinesEl) {
      const esc = (s) => (window.CSS && CSS.escape ? CSS.escape(s) : s);
      const row = cartLinesEl.querySelector(`[data-line-product="${esc(line.productId)}"][data-line-variant="${esc(line.variantKey || "")}"]`);
      if (row) {
        row.classList.remove("cart-line-nueva");
        void row.offsetWidth;
        row.classList.add("cart-line-nueva");
        row.scrollIntoView({ block: "nearest" });
      }
    }
  };

  const hideToast = () => {
    clearTimeout(toastHideTimer);
    clearTimeout(toastCollapseTimer);
    cartToast.classList.remove("is-visible");
    cartToast.hidden = true;
  };

  cartToast.addEventListener("click", (event) => {
    if (event.target.closest("[data-toast-view-cart]")) {
      hideToast();
      trackCart("abrir_carrito", { o: "aviso" });
      openCart();
    } else if (event.target.closest("[data-toast-keep]")) {
      hideToast();
    }
  });

  cartToggle.addEventListener("click", () => {
    if (cartDrawer.hidden) {
      trackCart("abrir_carrito", { o: "encabezado" });
      openCart();
    } else closeCart();
  });
  cartFloatToggle?.addEventListener("click", () => {
    if (cartDrawer.hidden) {
      trackCart("abrir_carrito", { o: "flotante" });
      openCart();
    } else closeCart();
  });
  closeCartBtn.addEventListener("click", closeCart);
  cartBackdrop.addEventListener("click", closeCart);

  clearCartBtn.addEventListener("click", () => {
    if (window.BoomartCart.getState().lines.length === 0) return;
    if (window.confirm("¿Vaciar todo el carrito?")) {
      window.BoomartCart.clear();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !cartDrawer.hidden) closeCart();
  });

  // Delegado: agregar al carrito desde cualquier tarjeta o el modal de producto.
  document.addEventListener("click", (event) => {
    const container = event.target.closest(".add-to-cart");
    if (!container) return;
    const productId = container.dataset.product;

    // Pandora Box solas: set completo o varios signos (2026-10-18).
    const modeBtn = event.target.closest("[data-pick-mode]");
    if (modeBtn) {
      setSignMode(container, modeBtn.dataset.pickMode);
      return;
    }
    const signBtn = event.target.closest("[data-sign]");
    if (signBtn) {
      const on = !signBtn.classList.contains("is-selected");
      signBtn.classList.toggle("is-selected", on);
      signBtn.setAttribute("aria-pressed", String(on));
      updateSigns(container);
      if (on) document.dispatchEvent(new CustomEvent("boomart:show-sign", { detail: { sign: signBtn.dataset.sign } }));
      return;
    }

    const modelOption = event.target.closest("[data-model-option]");
    if (modelOption) {
      const modelId = modelOption.dataset.modelOption;
      const basePrice = Number(modelOption.dataset.modelPrice);
      const currentSize = container.dataset.variant.split(":").pop() === "nino" ? "nino" : "adulto";
      const hasSizes = Boolean(container.querySelector("[data-variant-option]"));
      container.dataset.variant = hasSizes ? `${modelId}:${currentSize}` : modelId;
      container.querySelectorAll("[data-model-option]").forEach((button) => {
        button.classList.toggle("is-selected", button === modelOption);
        button.setAttribute("aria-pressed", String(button === modelOption));
      });
      container.querySelectorAll("[data-variant-option]").forEach((button) => {
        const size = button.dataset.variantOption.split(":").pop();
        button.dataset.variantOption = `${modelId}:${size}`;
        button.querySelector("strong").textContent = money(size === "nino" ? Math.round(basePrice * 0.9) : basePrice);
      });
      const selected = container.querySelector('[data-variant-option][aria-pressed="true"]');
      const addButton = container.querySelector("[data-add-to-cart]");
      if (addButton && selected) addButton.dataset.priceLabel = `${modelOption.querySelector("span").textContent} · ${selected.querySelector("span").textContent} · ${selected.querySelector("strong").textContent}`;
      if (addButton && !hasSizes) addButton.dataset.priceLabel = `${modelOption.querySelector("span").textContent} · ${money(basePrice)}`;
      document.dispatchEvent(new CustomEvent("boomart:show-model", { detail: { productId, modelId } }));
      return;
    }
    const variantOption = event.target.closest("[data-variant-option]");
    if (variantOption) {
      container.dataset.variant = variantOption.dataset.variantOption;
      container.querySelectorAll("[data-variant-option]").forEach((btn) => {
        const selected = btn === variantOption;
        btn.classList.toggle("is-selected", selected);
        btn.setAttribute("aria-pressed", String(selected));
      });
      const addBtn = container.querySelector("[data-add-to-cart]");
      if (addBtn) {
        addBtn.disabled = false;
        // Mantiene al dia el resumen "Opcion · precio" del boton (ver app.js).
        const optionName = variantOption.querySelector("span")?.textContent.trim();
        const optionPrice = variantOption.querySelector("strong")?.textContent.trim();
        const modelName = container.querySelector('[data-model-option][aria-pressed="true"] span')?.textContent;
        if (optionName && optionPrice) addBtn.dataset.priceLabel = `${modelName ? modelName + " · " : ""}${optionName} · ${optionPrice}`;
      }
      return;
    }

    const qtyValueEl = container.querySelector("[data-qty-value]");
    if (event.target.closest("[data-qty-increase]")) {
      qtyValueEl.textContent = String(Number(qtyValueEl.textContent) + 1);
      return;
    }
    if (event.target.closest("[data-qty-decrease]")) {
      qtyValueEl.textContent = String(Math.max(1, Number(qtyValueEl.textContent) - 1));
      return;
    }

    const addBtn = event.target.closest("[data-add-to-cart]");
    if (addBtn) {
      const keys = (container.dataset.variant || "").split(",").filter(Boolean);
      if (container.querySelector("[data-sign-chips]") && !keys.length) return; // eligió «signos» sin marcar ninguno
      const variantKey = keys.length ? keys.join(",") : null;
      const qty = Number(qtyValueEl.textContent) || 1;
      let state = null;
      if (container.dataset.skinPack) {
        state = window.BoomartCart.addSkinPack(productId, JSON.parse(container.dataset.skinPack), qty);
      } else {
        (keys.length ? keys : [null]).forEach((k) => {
          state = window.BoomartCart.add(productId, k, qty);
        });
      }
      qtyValueEl.textContent = "1";
      const addedLines = state.lines.filter(
        (line) => line.productId === productId && (keys.length ? keys.includes(line.variantKey) : !line.variantKey)
      );
      const addedLine = addedLines.length > 1
        ? { ...addedLines[0], variantLabel: addedLines.map((l) => l.variantLabel).join(", "),
            unitPrice: addedLines.reduce((sum, l) => sum + Number(l.unitPrice), 0) }
        : addedLines[0];

      const fromModal = Boolean(addBtn.closest("#productModal"));
      trackEvt("agregar_carrito", {
        p: productId,
        c: qty,
        v: addedLine ? Number(addedLine.unitPrice) * qty : 0,
        o: fromModal ? "ficha" : "tarjeta",
        d: variantKey ? { variante: variantKey } : undefined,
      });

      // Feedback inmediato en el propio boton: "Agregado ✓" y bloqueo breve.
      const originalLabel = addBtn.textContent.trim();
      addBtn.classList.add("is-added");
      addBtn.textContent = "Agregado ✓";
      addBtn.disabled = true;
      if (!fromModal) {
        setTimeout(() => {
          addBtn.classList.remove("is-added");
          addBtn.textContent = originalLabel;
          addBtn.disabled = false;
        }, 1500);
      }

      const productModal = document.querySelector("#productModal");
      if (fromModal && productModal && productModal.open) {
        // Se deja ver el "Agregado ✓" en la ficha, se cierra, y recién ahí
        // aparece el aviso (si no, queda tapado por la ficha abierta).
        setTimeout(() => {
          document.dispatchEvent(new CustomEvent("boomart:dismiss-product"));
          if (addedLine) showAddedInCart(addedLine);
        }, 850);
      } else if (addedLine) {
        // se deja ver un instante el «Agregado ✓» en la tarjeta y se abre el carrito
        setTimeout(() => showAddedInCart(addedLine), 450);
      }
    }
  });

  // Pandora Box solas: modo «set completo» o «elegir signos» y resumen del boton.
  function setSignMode(container, mode) {
    container.querySelectorAll("[data-pick-mode]").forEach((btn) => {
      const selected = btn.dataset.pickMode === mode;
      btn.classList.toggle("is-selected", selected);
      btn.setAttribute("aria-pressed", String(selected));
    });
    const chips = container.querySelector("[data-sign-chips]");
    const hint = container.querySelector("[data-sign-hint]");
    const addBtn = container.querySelector("[data-add-to-cart]");
    if (mode === "set") {
      document.dispatchEvent(new CustomEvent("boomart:show-sign", { detail: { sign: "set" } }));
      if (chips) chips.hidden = true;
      if (hint) hint.hidden = true;
      container.dataset.variant = "set12";
      if (addBtn) {
        addBtn.disabled = false;
        addBtn.dataset.priceLabel = `Set completo · S/${container.dataset.setPrice}`;
      }
      return;
    }
    if (chips) chips.hidden = false;
    updateSigns(container);
  }

  function updateSigns(container) {
    const picked = [...container.querySelectorAll("[data-sign].is-selected")].map((b) => b.dataset.sign);
    const unit = Number(container.dataset.unitPrice) || 0;
    const setPrice = Number(container.dataset.setPrice) || 0;
    container.dataset.variant = picked.join(",");
    const addBtn = container.querySelector("[data-add-to-cart]");
    if (addBtn) {
      addBtn.disabled = picked.length === 0;
      addBtn.dataset.priceLabel = picked.length
        ? `${picked.length} signo${picked.length === 1 ? "" : "s"} · S/${picked.length * unit}`
        : "Elige al menos un signo";
    }
    const hint = container.querySelector("[data-sign-hint]");
    if (hint) {
      const better = setPrice && picked.length * unit >= setPrice;
      hint.hidden = !better;
      hint.innerHTML = better
        ? `Te conviene el set completo: los 12 signos por S/${setPrice}. <button type="button" data-pick-mode="set">Cambiar al set</button>`
        : "";
    }
  }

  // Delegado: acciones dentro de las lineas del carrito (cantidad, quitar).
  cartLinesEl.addEventListener("click", (event) => {
    const line = event.target.closest("[data-line-product]");
    if (!line) return;
    const productId = line.dataset.lineProduct;
    const variantKey = line.dataset.lineVariant || null;

    if (event.target.closest("[data-cart-remove]")) {
      window.BoomartCart.remove(productId, variantKey);
      return;
    }
    if (event.target.closest("[data-cart-qty-increase]") || event.target.closest("[data-cart-qty-decrease]")) {
      const current = window.BoomartCart.getState().lines.find(
        (l) => l.productId === productId && (l.variantKey || null) === variantKey
      );
      if (!current) return;
      const delta = event.target.closest("[data-cart-qty-increase]") ? 1 : -1;
      window.BoomartCart.setQuantity(productId, variantKey, current.quantity + delta);
    }
  });

  if (polos) cartLinesEl.addEventListener("change", (event) => {
    const cut = event.target.closest("[data-cart-cut]");
    if (!cut?.value) return;
    const line = cut.closest("[data-line-product]");
    window.BoomartCart.choosePolosCut(line.dataset.lineProduct, line.dataset.lineVariant, cut.value);
    startCheckoutBtn.focus();
  });

  window.BoomartCart.subscribe(renderCart);
  renderCart();
  // El carrito puede traer productos guardados de una visita anterior antes de que
  // el catalogo (data/products.json) termine de cargar; se vuelve a pintar cuando
  // ya esta listo para no mostrar el carrito vacio por error.
  document.addEventListener("boomart:products-ready", () => renderCart());
  // Fichas /producto/<id>/ (12-dic-2026): agregan con BoomartCart y piden abrir el carrito aquí.
  document.addEventListener("boomart:show-added", (event) => showAddedInCart(event.detail));

  // ---------- Checkout: pasos ----------

  const steps = Array.from(document.querySelectorAll(".checkout-step"));
  const showStep = (name) => {
    steps.forEach((section) => {
      section.hidden = section.dataset.step !== name;
    });
    const progress = checkoutDialog.querySelector(".checkout-progress");
    if (progress) {
      progress.hidden = name === "done";
      progress.querySelectorAll("[data-checkout-progress]").forEach((item) => {
        const active = item.dataset.checkoutProgress === name;
        item.classList.toggle("is-active", active);
        item.classList.toggle("is-complete", name === "payment" && item.dataset.checkoutProgress === "customer");
        if (active) item.setAttribute("aria-current", "step");
        else item.removeAttribute("aria-current");
      });
    }
    const shell = checkoutDialog.querySelector(".checkout-shell");
    if (shell) shell.scrollTop = 0;
    const heading = checkoutDialog.querySelector(`.checkout-step[data-step="${name}"] h2`);
    if (checkoutDialog.open && heading) heading.focus();
  };

  // ---------- Paso 1: datos del pedido (registro operativo conservado) ----------
  // Pedido de Adrián (2026-10-15): el paso 1 es el formulario de registro de
  // src/registro-web.js (mismos datos que /registro-cliente/, con el buscador de
  // agencias Shalom). Si ya se registró en este navegador, aparece prellenado
  // para confirmar o corregir. Al guardar, el servidor genera el código para
  // Studio y envía los correos; aquí solo se pasan los datos al resumen.
  const checkoutRegTitle = document.querySelector("#checkoutRegTitle");
  const checkoutRegHint = document.querySelector("#checkoutRegHint");
  const checkoutRegistroEl = document.querySelector("#checkoutRegistro");

  function applyRegistration(perfil) {
    const reg = window.BoomartRegistro;
    const d = reg ? reg.deliveryFromProfile(perfil) : {};
    customer.name = perfil.full_name || "";
    customer.lastName = "";
    customer.phone = perfil.phone || "";
    customer.email = perfil.email || "";
    customer.destination = d.destination || null;
    customer.limaDistrict = d.limaDistrict || "";
    customer.provDepartment = d.provDepartment || "";
    customer.provProvince = d.provProvince || "";
    customer.addressDetail = d.addressDetail || "";
    customer.deliveryLabel = d.label || "";
    customer.deliveryMethod = d.method || "";
    customer.olvaKind = d.olvaKind || "";
    customer.docType = perfil.document_type || "";
    customer.docNumber = perfil.document_number || "";
  }

  function renderCustomerStep() {
    const reg = window.BoomartRegistro;
    if (!checkoutRegistroEl) return;
    if (!reg) {
      checkoutRegistroEl.innerHTML = `<p class="form-error">No pudimos cargar el registro en este momento. Revisa tu conexión o escríbenos por WhatsApp al 925 666 542 y te ayudamos con tu pedido.</p>`;
      return;
    }
    const registered = Boolean(reg.profile());
    checkoutRegTitle.textContent = registered ? "Revisa los datos de tu pedido" : "Completa los datos de tu pedido";
    checkoutRegHint.textContent = registered
      ? "Ya completamos tus datos guardados. Puedes corregirlos antes de revisar el pago."
      : "Los necesitamos para registrar tu pedido, preparar tu comprobante y coordinar la entrega. No necesitas crear una contraseña.";
    const cartContext = document.querySelector("#checkoutCartContext");
    if (cartContext) {
      const totals = window.BoomartCart.getState().totals;
      cartContext.textContent = `${totals.itemCount} producto${totals.itemCount === 1 ? "" : "s"} · Total de productos: ${money(totals.total)}${polos ? "" : " · En el siguiente paso verás el pago y podrás girar la ruleta de descuento."}`;
    }
    reg.render(checkoutRegistroEl, {
      context: "checkout",
      requireDelivery: true,
      submitLabel: "Revisar pedido y pago",
      onSaved: (result) => {
        applyRegistration(result.perfil || reg.profile() || {});
        renderPaymentStep();
        showStep("payment");
      }
    });
  }

  const openCheckout = async () => {
    if (window.BoomartCart.getState().lines.length === 0) return;
    trackCart("iniciar_compra");
    closeCart();
    showStep("customer");
    if (window.BoomartRegistro && !window.BoomartRegistro.isLoaded()) {
      checkoutRegistroEl.innerHTML = `<p class="field-hint">Cargando…</p>`;
      checkoutDialog.showModal();
      await window.BoomartRegistro.loadProfile();
    } else if (window.BoomartRegistro) {
      // Refresca el cupón desde el servidor (pudo usarse en otro dispositivo).
      window.BoomartRegistro.loadProfile();
    }
    renderCustomerStep();
    if (!checkoutDialog.open) checkoutDialog.showModal();
    const first = checkoutRegistroEl.querySelector("input");
    if (first) first.focus();
  };

  startCheckoutBtn.addEventListener("click", openCheckout);
  closeCheckoutBtn.addEventListener("click", () => checkoutDialog.close());
  // A diferencia del modal de producto, este dialogo de varios pasos NO se cierra al
  // hacer clic fuera de su contenido: un clic apenas desviado del boton no debe botar
  // los datos que el cliente ya lleno. Solo se cierra con la X o "Cerrar"/"Volver".
  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-close-checkout]")) checkoutDialog.close();
    if (event.target.closest("[data-back-to-cart]")) {
      checkoutDialog.close();
      openCart();
    }
    const backTo = event.target.closest("[data-back-to]");
    if (backTo) showStep(backTo.dataset.backTo);
  });

  function destinationLabel() {
    if (customer.deliveryLabel) return customer.deliveryLabel;
    if (!customer.destination) return "Por coordinar por WhatsApp";
    const base =
      customer.destination === "lima"
        ? `Lima y Callao — Distrito: ${customer.limaDistrict}`
        : `Provincias — ${customer.provDepartment} / ${customer.provProvince}`;
    return customer.addressDetail ? `${base} — ${customer.addressDetail}` : base;
  }

  function renderSummaryStep() {
    const state = window.BoomartCart.getState();
    const plan = paymentPlan(state);
    summaryLinesEl.innerHTML = state.lines
      .map(
        (line) => `
          <div class="summary-line">
            <span>${line.quantity}x ${esc(line.name)}${line.variantLabel ? ` (${esc(line.variantLabel)})` : ""}</span>
            <strong>${money(line.subtotal)}</strong>
          </div>
        `
      )
      .join("");
    const couponApplied = plan.couponApplied;
    const showDiscount = couponApplied || state.totals.packDiscount > 0;
    summaryCouponRow.hidden = !showDiscount;
    summaryDiscountRow.hidden = !showDiscount;
    if (showDiscount) {
      setRuletaLabel(summaryDiscountRow, state.totals);
      summarySubtotalEl.textContent = money(state.totals.subtotal);
      summaryDiscountEl.textContent = `-${money(state.totals.discount)}`;
    }
    summaryTotalEl.textContent = money(plan.base);
    if (summaryCustomerEl) {
      summaryCustomerEl.textContent = [customer.name, `WhatsApp: ${customer.phone}`, `Correo: ${customer.email}`].join(" · ");
    }
    const pickup = customer.deliveryMethod === "pickup";
    if (summaryShippingLabel) summaryShippingLabel.textContent = pickup ? "Recojo" : "Envío";
    if (summaryShippingValue) summaryShippingValue.textContent = pickup ? "Previa coordinación" : "Costo por coordinar, no incluido";

    // Olva tiene sus propias condiciones (mismo esquema que Shalom). Los agentes Olva no
    // aceptan pago del envío en destino: se avisa siempre que el punto no sea una tienda.
    const allTerms = CHECKOUT.deliveryTerms || {};
    const olva = customer.deliveryMethod === "olva" && allTerms.olva;
    const terms = olva ? allTerms.olva : allTerms[customer.destination];
    const agentNote = !olva || customer.olvaKind === "Tienda"
      ? ""
      : customer.olvaKind === "Agente" ? terms.agentNote : terms.agentNoteUnknown;
    deliveryTermsEl.innerHTML = pickup
      ? `<p class="delivery-terms-title">${esc(destinationLabel())}</p><p>Coordinaremos por WhatsApp la fecha y el horario de recojo.</p>`
      : terms
      ? `
        <p class="delivery-terms-title">${esc(destinationLabel())}</p>
        <p>${esc(terms.summary)}</p>
        ${polos ? "<p>Despacho dentro de las 24 horas de confirmado el pedido.</p>" : ""}
        <p>${esc(terms.balanceCondition)}</p>
        ${agentNote ? `<p><strong>${esc(agentNote)}</strong></p>` : ""}
      `
      : "";
  }

  const paymentDisclaimerEl = document.querySelector("#paymentDisclaimer");
  const doneTextEl = document.querySelector("#doneText");
  const DISCLAIMER_DEFAULT = paymentDisclaimerEl ? paymentDisclaimerEl.textContent : "";
  const CONFIRM_LABEL_DEFAULT = confirmWhatsappBtn.textContent;
  const DONE_TEXT_DEFAULT = doneTextEl ? doneTextEl.innerHTML : "";

  const selectedMethodConfig = () => (CHECKOUT.paymentMethods || {})[selectedPaymentMethod] || {};
  const isCardPayment = () => selectedMethodConfig().type === "culqi";

  // Monto según el método elegido; siempre el 100 % de los productos. Desde el 12/12/2026
  // (pedido de Adrián) la ruleta rige para los dos medios, pero el cupón queda atado al medio
  // con que se ganó: «manual» (Yape, Plin o transferencia) o «linea» (tarjeta o Yape en línea).
  // La ruleta (BoomartRuleta.setMedio) solo descuenta en el carrito si el cupón es del medio
  // elegido, así que aquí el total del carrito ya es el que corresponde.
  // El monto real de Culqi lo calcula el servidor; este es solo el que se muestra.
  function paymentPlan(state) {
    const t = state.totals;
    const card = isCardPayment();
    const baseCents = Math.round(t.total * 100);
    const cupon = ruletaCupon();
    const advance = pagoAdelanto && !card;
    const payCents = advance ? Math.round(baseCents / 2) : baseCents;
    return {
      card,
      advance,
      rest: (baseCents - payCents) / 100,
      couponApplied: Boolean(t.couponApplied),
      // Tiene un cupón vigente, pero es del otro medio de pago: no descuenta y se avisa.
      couponSkipped: !polos && Boolean(selectedPaymentMethod) && !t.couponApplied && Boolean(cupon) && cupon.medio !== "todos" && cupon.medio !== medioDelPago(),
      cupon,
      base: baseCents / 100,
      pay: payCents / 100
    };
  }
  const medioDelPago = () => (selectedPaymentMethod ? (isCardPayment() ? "linea" : "manual") : null);
  function ruletaCupon() {
    try {
      const r = window.BoomartRuleta;
      return (r && typeof r.cupon === "function" && r.cupon()) || null;
    } catch (err) {
      return null;
    }
  }
  const MEDIO_TEXTO = { manual: "Yape, Plin o transferencia", linea: "tarjeta o Yape en línea" };
  function couponSkippedNote(plan) {
    if (!plan.couponSkipped) return "";
    const c = plan.cupon;
    return `<p class="payment-coupon-note">🎁 Tu cupón ${esc(c.codigo)} (-${c.porcentaje}%) es para pagos con ${MEDIO_TEXTO[c.medio] || MEDIO_TEXTO.manual}. Con este medio se paga el precio sin descuento y tu cupón sigue disponible.</p>`;
  }
  function setRuletaMedio(medio) {
    try {
      const r = window.BoomartRuleta;
      if (r && typeof r.setMedio === "function") r.setMedio(medio);
    } catch (err) {}
  }

  function refreshPaymentAmounts() {
    const plan = paymentPlan(window.BoomartCart.getState());
    paymentAdvanceAmountEl.textContent = money(plan.pay);
    const hint = paymentAdvanceAmountEl.parentElement;
    if (hint && hint.firstChild && hint.firstChild.nodeType === 3) {
      hint.firstChild.textContent = plan.advance ? "Pagas ahora el adelanto del 50 %: " : "Pagas el total de tus productos: ";
    }
    renderSummaryStep();
  }

  function renderPaymentStep() {
    selectedPaymentMethod = null;
    pagoAdelanto = false;
    setRuletaMedio(null);
    pagoPendiente = null;
    clearTimeout(esperaRuleta);
    culqiBusy = false;
    refreshPaymentAmounts();
    paymentDisclaimerEl.textContent = DISCLAIMER_DEFAULT;
    confirmWhatsappBtn.textContent = CONFIRM_LABEL_DEFAULT;
    confirmWhatsappBtn.disabled = true;
    document.querySelectorAll("[data-payment-method]").forEach((btn) => {
      btn.classList.remove("is-selected");
      btn.setAttribute("aria-pressed", "false");
    });
    paymentDetailEl.innerHTML = "";

  }

  // Sin llave pública de Culqi el pago en línea no funciona: se oculta la opción.
  if (!(CHECKOUT.culqi || {}).publicKey) {
    document.querySelectorAll('[data-payment-method="culqi"]').forEach((btn) => { btn.hidden = true; });
  }

  document.querySelectorAll("[data-payment-method]").forEach((button) => {
    button.addEventListener("click", () => {
      selectedPaymentMethod = button.dataset.paymentMethod;
      document.querySelectorAll("[data-payment-method]").forEach((btn) => {
        const selected = btn === button;
        btn.classList.toggle("is-selected", selected);
        btn.setAttribute("aria-pressed", String(selected));
      });
      // La ruleta gira y descuenta con la tabla y el cupón de este medio de pago.
      setRuletaMedio(medioDelPago());
      renderPaymentDetail();
      avanzarAlPago(selectedPaymentMethod);
    });
  });

  function ruletaPorGirar() {
    if (polos) return false;
    const r = window.BoomartRuleta;
    if (!r || typeof r.estado !== "function") return false;
    const e = r.estado();
    return r.girando() || e === "disponible" || e === "regiro";
  }

  // Tarjeta o Yape en línea: abre la pantalla de pago. Yape, Plin o cuentas: muestra sus datos.
  function irAlPago(methodKey) {
    if (methodKey !== selectedPaymentMethod) return;
    if (isCardPayment()) {
      const state = window.BoomartCart.getState();
      if (state.lines.length) payWithCulqi(state);
      return;
    }
    if (paymentDetailEl.scrollIntoView) paymentDetailEl.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // Si la ruleta todavía se puede girar, se lleva al cliente a la rueda y, al terminar el giro,
  // sigue solo al pago. Si ya no se puede girar (ya tiene cupón, sin premio, error), va directo.
  function avanzarAlPago(methodKey, intentos = 0) {
    clearTimeout(esperaRuleta);
    pagoPendiente = null;
    if (methodKey !== selectedPaymentMethod) return;
    const r = polos ? null : window.BoomartRuleta;
    if (r && typeof r.estado === "function" && r.estado() === null && intentos < 12) {
      esperaRuleta = setTimeout(() => avanzarAlPago(methodKey, intentos + 1), 250); // la ruleta aún carga
      return;
    }
    if (ruletaPorGirar()) {
      pagoPendiente = methodKey;
      const rueda = checkoutDialog.querySelector(".ruleta");
      if (rueda && rueda.scrollIntoView) rueda.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    irAlPago(methodKey);
  }

  document.addEventListener("boomart:ruleta-cambio", () => {
    if (!pagoPendiente || ruletaPorGirar()) return;
    const methodKey = pagoPendiente;
    pagoPendiente = null;
    clearTimeout(esperaRuleta);
    esperaRuleta = setTimeout(() => irAlPago(methodKey), 2500); // deja ver el premio antes de seguir
  });

  function renderPaymentDetail() {
      refreshPaymentAmounts();
      const plan = paymentPlan(window.BoomartCart.getState());
      const methodKey = selectedPaymentMethod;
      const method = (CHECKOUT.paymentMethods || {})[methodKey] || {};
      const label = method.label || methodKey;
      const pendiente = (value) => typeof value === "string" && value.includes("[PEGAR");
      const holderHtml = method.holder ? `<p class="payment-holder">Titular: <strong>${method.holder}</strong></p>` : "";

      const copyRow = (rowLabel, value, copyLabel) => `
        <div class="payment-phone-box">
          <p>${rowLabel}</p>
          <div class="payment-phone-row">
            <strong class="payment-phone-number">${value}</strong>
            <button type="button" class="button secondary" data-copy-value="${value}">${copyLabel}</button>
          </div>
        </div>
      `;

      paymentDisclaimerEl.textContent = DISCLAIMER_DEFAULT;
      confirmWhatsappBtn.textContent = CONFIRM_LABEL_DEFAULT;

      const culqiCfg = CHECKOUT.culqi || {};
      if (method.type === "culqi" && method.available && culqiCfg.publicKey) {
        const couponNote = plan.couponApplied
          ? `<p class="payment-coupon-note">🎁 Incluye tu ${esc(ruletaLabel(window.BoomartCart.getState().totals)).replace(/^Cupón/, "cupón").replace(/^Descuento/, "descuento")}.</p>`
          : "";
        paymentDetailEl.innerHTML = `
          <div class="payment-qr payment-card-link">
            <p><strong>Pago con tarjeta de débito o crédito mediante Culqi</strong>, o con <strong>Yape en línea</strong>.</p>
            <p>Pagarás <strong>${money(plan.pay)}</strong>, el total de tus productos${plan.couponApplied ? " con tu descuento" : ""}. Al pulsar «Pagar» se abre una pantalla completa solo para pagar. BoomArt nunca ve ni guarda los datos de tu tarjeta.</p>
            ${couponNote}
            <p class="payment-culqi-error" id="culqiError" role="alert" hidden style="margin:10px 0 0;padding:10px 12px;border-left:4px solid var(--red, #e1132f);border-radius:6px;background:rgba(225,19,47,0.1);font-weight:700;"></p>
          </div>
          <div class="payment-culqi-container" id="culqiContainer" style="margin-top:12px;min-height:0;"></div>
        `;
        paymentDisclaimerEl.textContent = "Al pagar recibirás tu número de pedido y un correo de confirmación. El envío se coordina por WhatsApp y se paga aparte al courier.";
        confirmWhatsappBtn.textContent = "Pagar con tarjeta o Yape en línea";
      } else if (method.type === "account" && method.available && method.accountNumber && !pendiente(method.accountNumber)) {
        paymentDisclaimerEl.textContent = "La transferencia no confirma tu pago automáticamente. BoomArt valida cada pago de forma manual antes de iniciar la fabricación.";
        paymentDetailEl.innerHTML = `
          <div class="payment-qr payment-account">
            ${holderHtml}
            ${copyRow(`Número de cuenta ${method.accountType ? `de ${method.accountType} ` : ""}${label}:`, method.accountNumber, "Copiar cuenta")}
            ${method.cci && !pendiente(method.cci) ? copyRow("CCI (transferencia interbancaria):", method.cci, "Copiar CCI") : ""}
          </div>
        `;
      } else if (method.type === "qr" && method.available && method.qrPendiente && method.phone) {
        paymentDetailEl.innerHTML = `
          <div class="payment-qr">
            ${holderHtml}
            ${copyRow(`Búscanos en ${label} con este número:`, method.phone, "Copiar número")}
          </div>
        `;
      } else if (method.type !== "account" && method.available && method.qrImage && !method.qrPendiente) {
        paymentDetailEl.innerHTML = `
          <div class="payment-qr">
            <a href="${method.qrImage}" target="_blank" rel="noreferrer" aria-label="Ver código QR de ${label} en tamaño completo">
              <img src="${method.qrImage}" alt="Código QR de ${label} de BoomArt">
            </a>
            <a class="button secondary" href="${method.qrImage}" download="${label}-BoomArt-QR.jpg">Descargar código QR</a>
            <p class="payment-qr-hint">¿Pagas desde este mismo celular? Descarga el QR o mantenlo presionado para guardarlo, y ábrelo desde ${label}.</p>
            ${holderHtml}
            ${method.phone ? copyRow(`O búscala directamente en ${label} con este número:`, method.phone, "Copiar número") : ""}
          </div>
        `;
      } else {
        const missingWhat = method.type === "account" ? `El número de cuenta ${label}` : method.type === "culqi" ? "El pago en línea" : `El QR de ${label}`;
        paymentDetailEl.innerHTML = `
          <div class="payment-qr payment-qr-missing">
            <p>${missingWhat} todavía no está disponible en la web. Continúa y coordina tu pago directamente por WhatsApp.</p>
          </div>
        `;
      }
      const skippedNote = couponSkippedNote(plan);
      if (skippedNote) paymentDetailEl.insertAdjacentHTML("afterbegin", skippedNote);
      if (!plan.card) paymentDetailEl.insertAdjacentHTML("afterbegin", planChoiceHtml(plan));
      confirmWhatsappBtn.disabled = false;
  }

  function planChoiceHtml(plan) {
    const half = Math.round(plan.base * 50) / 100;
    const option = (value, title, note) => `
      <label style="display:flex;gap:10px;align-items:flex-start;padding:12px;margin:0 0 8px;border:2px solid ${pagoAdelanto === value ? "var(--red, #e1132f)" : "rgba(127,127,127,0.35)"};border-radius:10px;cursor:pointer;">
        <input type="radio" name="planPago" value="${value ? "adelanto" : "total"}"${pagoAdelanto === value ? " checked" : ""} style="margin-top:4px;">
        <span><strong>${title}</strong><br><small>${note}</small></span>
      </label>`;
    return `<div class="payment-plan" role="radiogroup" aria-label="Cuánto pagar ahora">
      ${option(false, `Pagar todo: ${money(plan.base)}`, "No queda saldo pendiente.")}
      ${option(true, `Adelanto del 50 %: ${money(half)}`, `El otro 50 % (${money((Math.round(plan.base * 100) - Math.round(half * 100)) / 100)}) lo pagas al envío.`)}
    </div>`;
  }

  paymentDetailEl.addEventListener("change", (event) => {
    if (event.target.name !== "planPago") return;
    pagoAdelanto = event.target.value === "adelanto";
    renderPaymentDetail();
  });

  paymentDetailEl.addEventListener("click", async (event) => {
    const copyBtn = event.target.closest("[data-copy-value]");
    if (!copyBtn) return;
    const value = copyBtn.dataset.copyValue;
    const originalLabel = copyBtn.textContent;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Respaldo para navegadores sin Clipboard API (o sin permiso): selecciona
      // el texto manualmente y usa el comando de copia clasico. El truco de
      // posicionarlo fuera de pantalla (en vez de opacity:0) es necesario para
      // que Safari/iOS permita seleccionarlo.
      const helper = document.createElement("textarea");
      helper.value = value;
      helper.setAttribute("readonly", "");
      helper.style.position = "absolute";
      helper.style.left = "-9999px";
      document.body.appendChild(helper);
      const range = document.createRange();
      range.selectNodeContents(helper);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      helper.setSelectionRange(0, value.length);
      document.execCommand("copy");
      selection.removeAllRanges();
      document.body.removeChild(helper);
    }
    copyBtn.textContent = "¡Copiado!";
    setTimeout(() => {
      copyBtn.textContent = originalLabel;
    }, 1800);
  });

  const DOC_TYPE_LABELS = { dni: "DNI", ce: "Carnet de Extranjería", pasaporte: "Pasaporte" };

  // Código del pedido web (W-XXXXX). Se genera AQUÍ, en el mismo clic, porque
  // WhatsApp tiene que abrirse sin esperar al servidor (si no, el navegador
  // bloquea la ventana). Sin I/O/0/1 para que se lea y dicte sin errores; el
  // servidor lo valida y no permite repetidos.
  const ORDER_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  function newOrderCode() {
    const bytes = new Uint32Array(5);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 1e9);
    }
    return "W-" + Array.from(bytes, (n) => ORDER_CODE_ALPHABET[n % ORDER_CODE_ALPHABET.length]).join("");
  }

  function orderPayload(state, plan, code) {
    const method = selectedMethodConfig();
    const promo = window.BOOMART_POLOS_PROMOTION;
    let packedUnits = state.totals.packDiscount
      ? Math.floor(state.totals.itemCount / promo.cantidad) * promo.cantidad
      : 0;
    const items = state.lines.flatMap((line) => {
      const item = {
        id: line.productId,
        nombre: line.name,
        variante: line.variantLabel || "",
        variante_clave: line.variantKey || "",
        cantidad: line.quantity,
        precio: line.unitPrice
      };
      const packed = Math.min(packedUnits, line.quantity);
      packedUnits -= packed;
      if (!packed) return [item];
      // Studio recalcula el total a partir de los precios unitarios enviados.
      const discounted = { ...item, cantidad: packed, precio: promo.precio / promo.cantidad };
      return packed === line.quantity
        ? [discounted]
        : [discounted, { ...item, cantidad: line.quantity - packed }];
    });
    return {
      codigo: code,
      metodo: selectedPaymentMethod || "",
      metodo_label: (method && (method.label || method.gateway)) || selectedPaymentMethod || "",
      modalidad: plan.advance ? "adelanto" : "total",
      tarjeta: Boolean(plan.card),
      destino: destinationLabel(),
      total: plan.base,
      monto_a_pagar: plan.pay,
      items
    };
  }

  function buildOrderMessage(state, code) {
    const plan = paymentPlan(state);
    const methodLabel = ((CHECKOUT.paymentMethods || {})[selectedPaymentMethod] || {}).label || selectedPaymentMethod || "el metodo elegido";

    const itemLines = state.lines
      .map((line) => {
        const variantPart = line.variantLabel ? ` (${line.variantLabel})` : "";
        return `- ${line.quantity}x ${line.name}${variantPart} — ${money(line.unitPrice)} c/u — Subtotal ${money(line.subtotal)}`;
      })
      .join("\n");

    const docType = customer.docType;
    const docNumber = customer.docNumber;
    const docLine = docType && docNumber ? [`Documento para boleta: ${DOC_TYPE_LABELS[docType] || docType} ${docNumber}`] : [];
    const couponLines = state.totals.discount > 0
      ? [
          `Subtotal: ${money(state.totals.subtotal)}`,
          `${polos ? "Descuento por packs" : ruletaLabel(state.totals)}: -${money(state.totals.discount)}`
        ]
      : [];

    return [
      `Hola, BoomArt. Soy ${`${customer.name} ${customer.lastName}`.trim()} y quiero realizar este pedido:`,
      `Código de pedido: ${code}`,
      "",
      itemLines,
      "",
      ...couponLines,
      `Total de productos: ${money(state.totals.total)}`,
      ...(plan.advance ? [`Adelanto del 50 %: ${money(plan.pay)}`, `Saldo al envío: ${money(plan.rest)}`] : [`Pago total: ${money(plan.pay)}`]),
      `He realizado el pago mediante ${methodLabel}.`,
      `Destino: ${destinationLabel()}`,
      `WhatsApp: ${customer.phone}`,
      `Correo: ${customer.email}`,
      ...docLine,
      "",
      `Ahora les comparto el voucher de mi pago por ${methodLabel}.`
    ].join("\n");
  }

  // ---------- Pago en línea con Culqi (tarjeta o Yape), 11/12/2026 ----------
  // 1) culqi-crear-pedido calcula el monto en el SERVIDOR con el catálogo publicado
  //    y devuelve el número de pedido W-XXXXX; 2) se abre Culqi Checkout con ese monto;
  // 3) culqi-cobrar cobra con el token y el monto guardado. Si el navegador cambia
  //    precios o montos, el servidor los ignora. La llave secreta nunca pasa por aquí.
  let culqiBusy = false;
  let culqiScript = null;
  const CULQI_SCRIPT_URL = "https://js.culqi.com/checkout-js";

  function loadCulqiScript() {
    if (window.CulqiCheckout) return Promise.resolve();
    if (culqiScript) return culqiScript;
    culqiScript = new Promise((resolve, reject) => {
      const tag = document.createElement("script");
      tag.src = CULQI_SCRIPT_URL;
      tag.async = true;
      tag.onload = () => (window.CulqiCheckout ? resolve() : reject(new Error("culqi")));
      tag.onerror = () => { culqiScript = null; reject(new Error("culqi")); };
      document.head.appendChild(tag);
    });
    return culqiScript;
  }

  async function culqiPost(fn, body) {
    const cfg = CHECKOUT.culqi || {};
    const res = await fetch(`${cfg.functionsUrl}/${fn}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    let data = null;
    try { data = await res.json(); } catch (err) { data = null; }
    return data || { ok: false, mensaje: "No pudimos conectar con el servidor. Revisa tu conexión e inténtalo otra vez." };
  }

  function culqiMessage(text) {
    const el = document.querySelector("#culqiError");
    if (!el) return;
    el.textContent = text || "";
    el.hidden = !text;
  }

  function culqiButton(label, disabled) {
    confirmWhatsappBtn.textContent = label;
    confirmWhatsappBtn.disabled = disabled;
  }

  function culqiPaid(code, state) {
    trackEvt("pedido_culqi_pagado", {
      c: state.totals.itemCount,
      v: paymentPlan(state).pay,
      d: { pedido: code, items: state.lines.slice(0, 20).map(l => ({ id: String(l.productId).slice(0, 80), cantidad: l.quantity })) }
    });
    try { window.BoomartCart.clear(); } catch (err) {}
    const page = (CHECKOUT.culqi && CHECKOUT.culqi.paidPage) || "/pedido-pagado/";
    window.location.href = `${page}?pedido=${encodeURIComponent(code)}`;
  }

  // Si el cliente vuelve desde la pantalla de pago (botón atrás), el botón se libera.
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted || !culqiBusy) return;
    culqiBusy = false;
    culqiButton("Pagar con tarjeta o Yape en línea", false);
  });

  async function payWithCulqi(state) {
    if (culqiBusy) return;
    const cfg = CHECKOUT.culqi || {};
    const reg = window.BoomartRegistro;
    if (!cfg.publicKey || !reg) return;
    culqiBusy = true;
    culqiMessage("");
    culqiButton("Preparando el pago…", true);
    const token = reg.token();
    let order;
    try {
      [order] = await Promise.all([
        culqiPost("culqi-crear-pedido", {
          token,
          tienda: polos ? "polos" : "principal",
          destino: destinationLabel(),
          items: state.lines.map((line) => ({ id: line.productId, variante: line.variantKey || null, cantidad: line.quantity }))
        }),
        loadCulqiScript()
      ]);
    } catch (err) {
      order = { ok: false, mensaje: "No pudimos abrir la ventana de pago. Revisa tu conexión e inténtalo otra vez." };
    }
    if (!order || !order.ok) {
      culqiBusy = false;
      culqiMessage(order && order.mensaje);
      culqiButton("Pagar con tarjeta o Yape en línea", false);
      return;
    }
    if (cfg.payPage) {
      // El pago se hace en una página completa propia (/pagar/): el pedido ya está creado en el servidor.
      try { window.sessionStorage.setItem("boomart_pago_carrito", polos ? "boomart_polos_cart_v1" : "boomart_cart_v1"); } catch (err) { /* nada */ }
      culqiButton("Abriendo la pantalla de pago…", true);
      window.location.href = `${cfg.payPage}?pedido=${encodeURIComponent(order.codigo)}`;
      return;
    }
    const shown = Math.round(paymentPlan(state).pay * 100);
    if (order.monto !== shown) {
      // El catálogo cambió entre la carga de la página y el pago: se avisa y se cobra el precio vigente.
      culqiMessage(`El precio de tu pedido se actualizó: el total a pagar es ${money(order.monto / 100)}.`);
    }

    const embedded = cfg.embedded !== false;
    const culqi = new window.CulqiCheckout(cfg.publicKey, {
      settings: { title: cfg.title || "BoomArt", currency: "PEN", amount: order.monto },
      client: { email: order.correo || customer.email },
      options: {
        lang: "auto",
        installments: false,
        modal: !embedded,
        ...(embedded ? { container: "#culqiContainer" } : {}),
        paymentMethods: { tarjeta: true, yape: true, billetera: false, bancaMovil: false, agente: false, cuotealo: false },
        paymentMethodsSort: ["tarjeta", "yape"]
      },
      appearance: { theme: "default", menuType: "sidebar", buttonCardPayText: "Pagar", defaultStyle: { buttonBackground: "#e1132f", menuColor: "#e1132f", linksColor: "#e1132f", priceColor: "#0b0b0b" } }
    });
    let culqiAtendido = false; // el token o el error ya llegó: la ventana se cerró por eso, no porque el cliente la cerró
    culqi.culqi = async () => {
      culqiAtendido = true;
      if (culqi.token && culqi.token.id) {
        const sourceId = culqi.token.id;
        try { culqi.close(); } catch (err) {}
        if (!embedded && !checkoutDialog.open) checkoutDialog.showModal();
        culqiButton("Confirmando tu pago…", true);
        const result = await culqiPost("culqi-cobrar", { token, codigo: order.codigo, source_id: sourceId });
        if (result.ok || result.error === "pagado") {
          culqiPaid(order.codigo, state);
          return;
        }
        culqiBusy = false;
        culqiMessage(result.mensaje);
        if (result.error === "cupon") {
          // El cupón se usó en otro pedido: se recarga la ruleta y el total vuelve a calcularse.
          // Al recargar se vuelve a dibujar el detalle del pago: el aviso se muestra después.
          const avisar = () => { culqiMessage(result.mensaje); culqiButton("Volver a abrir el pago", false); };
          let recarga = null;
          try { if (window.BoomartRuleta && window.BoomartRuleta.recargar) recarga = window.BoomartRuleta.recargar(); } catch (err) {}
          avisar();
          Promise.resolve(recarga).then(avisar, avisar);
          return;
        }
        if (result.error === "incierto") {
          // Puede haberse cobrado: no se ofrece pagar otra vez; la página del pedido confirma.
          culqiButton("Revisando tu pago…", true);
          setTimeout(() => culqiPaid(order.codigo, state), 6000);
          return;
        }
        culqiButton("Intentar de nuevo", false);
      } else if (culqi.error) {
        culqiBusy = false;
        try { culqi.close(); } catch (err) {}
        if (!embedded && !checkoutDialog.open) checkoutDialog.showModal();
        culqiMessage((culqi.error && culqi.error.user_message) || "No pudimos procesar el pago. No se hizo ningún cobro; puedes intentarlo otra vez.");
        culqiButton("Intentar de nuevo", false);
      }
    };
    // Con la ventana flotante, el diálogo del checkout (capa superior) la taparía.
    if (!embedded && checkoutDialog.open) checkoutDialog.close();
    culqi.open();
    culqiBusy = false;
    if (!embedded) {
      // Si el cliente cierra la ventana de Culqi sin pagar (X o fuera de la ventana), se devuelve el carrito.
      const abierta = () => (typeof culqi.isOpen === "boolean" ? culqi.isOpen : Boolean(document.getElementsByName("checkout_frame")[0]));
      let cerradas = 0;
      const vigilar = setInterval(() => {
        if (culqiAtendido) { clearInterval(vigilar); return; }
        cerradas = abierta() ? 0 : cerradas + 1;
        if (cerradas < 3) return;
        clearInterval(vigilar);
        setTimeout(() => {
          if (culqiAtendido) return;
          if (!checkoutDialog.open) checkoutDialog.showModal();
          culqiMessage("");
          culqiButton("Volver a abrir el pago", false);
        }, 1200);
      }, 500);
    }
    if (embedded) {
      culqiButton("Completa el pago en el formulario de Culqi", true);
      const box = document.querySelector("#culqiContainer");
      if (box && box.scrollIntoView) box.scrollIntoView({ behavior: "smooth", block: "start" });
      // Si el formulario no cargó o lo abandona, puede volver a abrirlo (el servidor reutiliza el mismo pedido).
      setTimeout(() => { if (!culqiBusy && confirmWhatsappBtn.disabled) culqiButton("Volver a abrir el pago", false); }, 5000);
    } else {
      culqiButton("Completa el pago en la ventana de Culqi", true);
    }
  }

  // La ruleta gano o cambio de estado: recalcula resumen, monto y aviso de tarjeta.
  document.addEventListener("boomart:ruleta-cambio", () => {
    if (polos || checkoutDialog.querySelector('[data-step="payment"]').hidden) return;
    if (selectedPaymentMethod) renderPaymentDetail();
    else refreshPaymentAmounts();
  });

  confirmWhatsappBtn.addEventListener("click", () => {
    if (!selectedPaymentMethod) return;
    // Mientras la rueda gira, el resultado aun no se refleja en el total.
    if (window.BoomartRuleta && window.BoomartRuleta.girando()) return;
    const state = window.BoomartCart.getState();
    if (!state.lines.length) return;
    if (isCardPayment()) {
      payWithCulqi(state);
      return;
    }

    const code = newOrderCode();
    const message = buildOrderMessage(state, code);
    const number = CHECKOUT.whatsappNumber || "";
    const url = `https://wa.me/${number}?text=${encodeURIComponent(message)}`;

    const plan = paymentPlan(state);
    if (doneTextEl) {
      const codeHtml = `<span class="order-code">Tu código de pedido: <strong>${code}</strong></span>`;
      doneTextEl.innerHTML = codeHtml + DONE_TEXT_DEFAULT;
    }
    reopenWhatsappLink.href = url;
    // Primero se guarda el pedido: en el celular, abrir WhatsApp puede congelar la página.
    document.dispatchEvent(
      new CustomEvent("boomart:order-sent", {
        detail: { couponApplied: plan.couponApplied, pedido: orderPayload(state, plan, code) }
      })
    );
    window.open(url, "_blank", "noopener");
    trackEvt("pedido_whatsapp", {
      c: state.totals.itemCount,
      v: state.totals.total,
      d: { metodo: selectedPaymentMethod, cupon: plan.couponApplied ? "si" : "no", pedido: code,
        items: state.lines.slice(0, 20).map(l => ({ id: String(l.productId).slice(0,80), cantidad: l.quantity, variante: String(l.variantLabel || "").slice(0,60) })),
        items_truncados: state.lines.length > 20 ? "si" : "no" },
    });
    showStep("done");

    // Reseñas de Clientes en Google: ofrece al comprador recibir la encuesta por correo (Google la envía).
    // Aislado en try/catch: si falla o está bloqueado, el pedido no se afecta.
    try {
      if (customer.email) {
        const eta = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
        window.renderOptIn = function () {
          window.gapi.load("surveyoptin", function () {
            window.gapi.surveyoptin.render({
              merchant_id: 5849118628,
              order_id: code,
              email: customer.email,
              delivery_country: "PE",
              estimated_delivery_date: eta
            });
          });
        };
        const s = document.createElement("script");
        s.src = "https://apis.google.com/js/platform.js?onload=renderOptIn";
        s.async = true;
        s.defer = true;
        document.head.appendChild(s);
      }
    } catch (_e) {}
  });
})();
