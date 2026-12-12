/* Bum guía el registro paso a paso (pedido de Adrián, 12-dic-2026).
   - Nada flotante ni fijo: una tarjeta al inicio de cada paso y una pista corta DEBAJO del campo
     que se está llenando. Así nunca tapa un campo, un botón ni el teclado del celular.
   - Solo lee el formulario: guardar, validar y enviar siguen en app.js, sin cambios.
   - Con «reducir movimiento» no hay saltitos. */
(() => {
  "use strict";
  const form = document.getElementById("form");
  if (!form) return;
  const $ = (s, r = document) => r.querySelector(s);
  const reducir = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const IMG = (pose) => `/assets/bum/bum-${pose}.svg`;

  // ---------- mensajes ----------
  const CAMPOS = {
    full_name: "Tu <b>nombre y apellidos</b>, como en tu documento: así sale tu nota de venta.",
    phone: "Tu <b>WhatsApp</b> de 9 dígitos. Por ahí te escribimos para coordinar tu pedido.",
    email: "Tu <b>correo</b>: ahí te llega la confirmación. Revisa que esté bien escrito.",
    document_type: "Elige <b>DNI</b>, carné de extranjería o pasaporte.",
    document_number: "El <b>número de tu documento</b>. Solo lo usamos para tu nota de venta.",
    local_district: "Tu <b>distrito</b> de Lima o Callao, por ejemplo <b>Surco</b> o <b>Bellavista</b>.",
    local_address: "Calle o avenida, <b>número</b> y, si tienes, dpto. o interior.",
    local_reference: "Una referencia ayuda al repartidor: <b>frente al parque</b>, <b>casa verde</b>…",
    agencySearch: "Escribe tu distrito o ciudad (por ejemplo <b>Arequipa</b>) y <b>toca tu agencia</b> en la lista.",
    recipient_name: "El <b>nombre completo</b> de quien recibirá el pedido.",
    recipient_phone: "Su número, para que el courier pueda llamarle.",
    recipient_email: "Su correo es opcional: puedes dejarlo en blanco.",
    recipient_document_type: "El tipo de documento de quien recibe.",
    recipient_document_number: "El número de documento de quien recibe: se lo pedirán al entregar.",
  };
  const METODO = {
    indriver: "<b>Envío local</b> en Lima y Callao. Escribe tu distrito y dirección: el envío lo coordinamos por WhatsApp y se paga aparte.",
    shalom: "<b>Shalom</b>: busca tu ciudad y toca tu agencia. El envío lo coordinamos por WhatsApp y se paga aparte.",
    olva: "<b>Olva</b>: busca tu ciudad y toca la tienda o agente más cercano.",
    pickup: "<b>Recojo</b> en nuestro taller de Bellavista, Callao, siempre coordinando antes por WhatsApp.",
  };
  const ETIQUETA = { full_name: "tu nombre", phone: "tu WhatsApp", email: "tu correo", document_number: "tu número de documento",
    delivery_method: "cómo recibirás tu pedido", local_district: "tu distrito", local_address: "tu dirección",
    recipient_name: "el nombre de quien recibe", recipient_phone: "el teléfono de quien recibe", recipient_document_number: "el documento de quien recibe" };

  // ---------- tarjeta de Bum (en el flujo) ----------
  function tarjeta(pose) {
    const el = document.createElement("aside");
    el.className = "bum";
    el.setAttribute("aria-label", "Bum, la impresora de BoomArt, te guía");
    el.innerHTML = `<div class="bum-cuerpo"><img src="${IMG(pose)}" alt="" width="60" height="76"></div>
      <div class="bum-globo"><span class="bum-nombre">Bum te guía</span><p aria-live="polite"></p></div>`;
    el.decir = (html, estado, nuevaPose) => {
      const p = $("p", el);
      if (p.innerHTML === html && el.dataset.estado === (estado || "")) return;
      el.classList.toggle("alerta", estado === "alerta");
      el.classList.toggle("listo", estado === "listo");
      el.dataset.estado = estado || "";
      if (nuevaPose) $("img", el).src = IMG(nuevaPose);
      if (reducir || !p.innerHTML) { p.innerHTML = html; }
      else {
        p.classList.add("cambia");
        setTimeout(() => { p.innerHTML = html; p.classList.remove("cambia"); }, 200);
      }
      if (!reducir && estado) { el.classList.remove("salta"); void el.offsetWidth; el.classList.add("salta"); }
    };
    return el;
  }

  const sec1 = $('[data-seccion="1"]'), sec2 = $('[data-seccion="2"]');
  const bum1 = tarjeta("saluda"), bum2 = tarjeta("curioso"), bum3 = tarjeta("emocionado");
  $("h2", sec1).after(bum1);
  $("h2", sec2).after(bum2);
  $("#bumFinal").append(bum3);
  bum1.decir("¡Hola! Soy <b>Bum</b> 👋 Te ayudo a registrarte en un minuto. Empieza por tu <b>nombre completo</b>.");
  bum2.decir("Ahora dime <b>cómo te llega tu pedido</b>: elige una opción 👇");
  bum3.decir("Cuando termines los pasos 1 y 2, pulsa el botón rojo. Te daré un <b>código</b> para enviarlo por WhatsApp.");

  // ---------- pista bajo el campo activo ----------
  const pista = document.createElement("span");
  pista.className = "bum-tip";
  pista.setAttribute("aria-live", "polite");
  const estiloPista = document.createElement("style");
  estiloPista.textContent = `.bum-tip{display:flex;align-items:flex-start;gap:7px;margin:7px 0 0;padding:7px 10px;border-radius:10px;background:#FFF4D6;border:1px solid #EBCB7A;font-size:.84rem;font-weight:500;line-height:1.4;color:#1F1A16}
  .bum-tip img{flex:none;width:22px;height:28px;margin-top:-2px}.bum-tip b{color:#B50F27;font-weight:800}`;
  document.head.appendChild(estiloPista);
  function mostrarPista(campo) {
    const html = CAMPOS[campo.name || campo.id];
    if (!html) { pista.remove(); return; }
    pista.innerHTML = `<img src="${IMG("curioso")}" alt="">${'<span>' + html + "</span>"}`;
    campo.after(pista); // siempre DEBAJO del campo: nunca lo tapa
  }
  form.addEventListener("focusin", (e) => {
    const c = e.target;
    if (c.matches("input:not([type=radio]):not([type=checkbox]), select")) mostrarPista(c);
  });

  // ---------- avance ----------
  const visibles = (root) => [...root.querySelectorAll("input,select")].filter((c) => c.offsetParent !== null || c.type === "radio");
  const val = (n) => (form.elements[n] && form.elements[n].value || "").trim();
  const completo1 = () => visibles(sec1).every((c) => !c.required || c.validity.valid) && val("phone").replace(/\D/g, "").length >= 9;
  const agenciaElegida = () => !$("#agencyChosen").hidden;
  function completo2() {
    const m = val("delivery_method");
    if (!m) return false;
    if ((m === "shalom" || m === "olva") && !agenciaElegida()) return false;
    return visibles(sec2).every((c) => c.type === "radio" || !c.required || c.validity.valid);
  }
  const pasos = [...document.querySelectorAll("#pasos li")];
  const marcar = (n, clase) => pasos.forEach((li) => { if (+li.dataset.paso === n) { li.classList.remove("activo", "hecho"); if (clase) li.classList.add(clase); } });

  let antes1 = false, antes2 = false, ultimoMetodo = "", ultimaAgencia = false;
  function revisar() {
    const ok1 = completo1(), ok2 = completo2(), m = val("delivery_method");
    marcar(1, ok1 ? "hecho" : "activo");
    marcar(2, ok2 ? "hecho" : ok1 ? "activo" : "");
    marcar(3, ok1 && ok2 ? "activo" : "");
    if (ok1 && !antes1) bum1.decir("¡Perfecto! ✅ Tus datos están listos. Sigue con el <b>paso 2</b>, aquí abajo.", "listo", "emocionado");
    else if (!ok1 && antes1) bum1.decir("Completa los campos que faltan y seguimos 💪", "", "saluda");
    antes1 = ok1;
    const agencia = agenciaElegida();
    if (agencia && pista.previousElementSibling && pista.previousElementSibling.id === "agencySearch") pista.remove();
    if (ok2 && (!antes2 || m !== ultimoMetodo)) {
      bum2.decir(m === "pickup" ? "¡Listo! ✅ Te escribiremos por WhatsApp para coordinar el día del recojo."
        : agencia ? "¡Agencia elegida! ✅ Si el envío es para otra persona, marca la casilla. Si no, baja al botón rojo."
        : "¡Listo el envío! ✅ El costo lo coordinamos por WhatsApp y se paga aparte. Baja al botón rojo.", "listo", "emocionado");
    } else if (!ok2 && m && (m !== ultimoMetodo || antes2 || (ultimaAgencia && !agencia))) {
      bum2.decir(METODO[m] || "", "", "curioso");
    }
    antes2 = ok2; ultimoMetodo = m; ultimaAgencia = agencia;
    if (!tocado) return;
    if (ok1 && ok2) bum3.decir("¡Todo listo! 🎉 Pulsa <b>«Validar y terminar mi registro»</b> y te doy tu código.", "listo", "emocionado");
    else bum3.decir(!ok1 ? "Cuando completes tus datos (<b>paso 1</b>) y la entrega (<b>paso 2</b>), pulsa el botón rojo."
      : "Ya casi 💪 Completa la entrega del <b>paso 2</b> y luego pulsa el botón rojo.", "", "curioso");
  }
  let tocado = false;
  form.addEventListener("input", () => { tocado = true; });
  form.addEventListener("change", () => { tocado = true; });
  // Se revisa después de que app.js muestre u oculte los bloques de entrega (y marque qué es obligatorio).
  const revisarLuego = () => setTimeout(revisar, 0);
  form.addEventListener("input", revisarLuego);
  form.addEventListener("change", revisarLuego);
  new MutationObserver(revisar).observe($("#agencyChosen"), { attributes: true, attributeFilter: ["hidden"] });

  // ---------- al pulsar el botón con algo pendiente ----------
  let avisado = false;
  form.addEventListener("invalid", (e) => {
    if (avisado) return;
    avisado = true; setTimeout(() => { avisado = false; }, 600);
    const c = e.target, nombre = ETIQUETA[c.name] || "este dato";
    const destino = sec1.contains(c) ? bum1 : bum2;
    destino.decir(`Falta completar <b>${nombre}</b> 👀 Te lo marqué en rojo.`, "alerta", "curioso");
    bum3.decir("Falta un dato: revisa el campo marcado en rojo y vuelve a pulsar el botón.", "alerta", "curioso");
  }, true);
  const error = $("#error");
  new MutationObserver(() => {
    if (!error.hidden) bum3.decir(`Ojo con el aviso de aquí abajo: ${error.textContent.replace(/[<>]/g, "")}`, "alerta", "curioso");
  }).observe(error, { attributes: true, attributeFilter: ["hidden"], childList: true });

  // ---------- registro terminado ----------
  const done = $("#done");
  new MutationObserver(() => {
    if (done.hidden) return;
    pasos.forEach((li) => { li.classList.remove("activo"); li.classList.add("hecho"); });
    const fin = tarjeta("orgulloso");
    $("#bumDone").replaceChildren(fin);
    fin.decir("¡Lo lograste! 🎉 Ahora toca el botón <b>verde</b>: se abre WhatsApp con tu código ya escrito. Solo pulsa <b>Enviar</b>.", "listo");
  }).observe(done, { attributes: true, attributeFilter: ["hidden"] });

  revisar();
})();
