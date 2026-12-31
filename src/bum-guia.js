/* Bum guía — el personaje de BoomArt (la impresora roja del «Diario de una impresora 3D») acompaña la
   compra dentro de la página, en lugares FIJOS, con mensajes que dan confianza. Pedido de Adrián, 3-dic-2026:
   - Nunca flotante ni encima de fotos o precios (en el celular hay poco espacio): va en el flujo de la página.
   - Ficha: debajo de los botones de compra. Categoría: al final de la lista de piezas. Carrito: debajo de los productos.
   - Mensajes por producto o categoría, sin tono de duda: fabricación a pedido en Lima, pago del 100 % en la web,
     envíos a todo el Perú, reposición por daño de transporte, coordinación por WhatsApp (datos de politicas.html).
   - Animado con los cuadros reales de la serie (assets/bum/bum-anim.json) solo mientras se ve en pantalla;
     con «reducir movimiento», imagen fija y sin rotar mensajes.
   Se carga desde src/shopping-assistant.js (presente en portada, categorías y fichas). */
(() => {
  if (window.__bumGuia) return;
  window.__bumGuia = true;
  if (/^\/(amigo-secreto|admin|panel)\b/.test(location.pathname)) return; // Amigo Secreto ya tiene su propio Bum

  const reducir = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const texto = (sel) => ((document.querySelector(sel) || {}).textContent || "").replace(/\s+/g, " ").trim();
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // Mensajes de confianza (datos reales de las políticas de BoomArt)
  const PAGO = "Pagas el <b>total de tus productos</b> en la web, con <b>tarjeta o Yape en línea</b>, o por Yape, Plin o transferencia. El envío se paga aparte al courier.";
  const ENVIO = "Enviamos a <b>todo el Perú</b> con Shalom u Olva, y si algo llega dañado en el camino, <b>te lo reponemos</b>.";
  const WHATSAPP = "Después de tu pedido <b>te escribimos por WhatsApp</b> para coordinar la fabricación y la entrega.";

  // ---------- estilos (van con el archivo para no tocar las hojas del sitio) ----------
  const estilo = document.createElement("style");
  estilo.textContent = `
  .bum-guia{display:flex;align-items:flex-end;gap:10px;margin:18px 0 6px;padding:12px 14px 12px 8px;border:1px solid #E2D6C3;
    border-radius:16px;background:#FBF8F2;color:#1F1A16}
  .bum-guia-personaje{flex:none;width:72px;height:92px;filter:drop-shadow(0 5px 6px rgba(74,58,35,.22));transform-origin:50% 100%}
  .bum-guia-personaje svg,.bum-guia-personaje img{width:100%;height:100%;display:block}
  .bum-guia-globo{position:relative;flex:1;min-width:0;margin-bottom:18px;padding:10px 13px;border:2.5px solid #1b1b1b;border-radius:16px;
    background:#fff;box-shadow:3px 4px 0 rgba(31,26,22,.14);font:500 14px/1.45 Inter,system-ui,sans-serif}
  .bum-guia-globo::before{content:"";position:absolute;left:-11px;bottom:14px;width:16px;height:16px;background:#fff;
    border:2.5px solid #1b1b1b;border-top:0;border-right:0;transform:skewY(-28deg) rotate(45deg)}
  .bum-guia-globo p{margin:0;transition:opacity .35s ease}
  .bum-guia-globo p.cambia{opacity:0}
  .bum-guia-globo b{font-weight:800;color:#B50F27}
  .bum-guia-nombre{display:block;margin-bottom:2px;font:800 11px/1.2 Inter,system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#5E5850}
  .bum-guia-puntos{display:flex;gap:5px;margin-top:7px}
  .bum-guia-puntos i{width:6px;height:6px;border-radius:50%;background:#D8CCBA}
  .bum-guia-puntos i.activo{background:#B50F27}
  .cart-drawer .bum-guia{margin:12px 16px 8px}
  @media (max-width:760px){.bum-guia-personaje{width:58px;height:74px}.bum-guia-globo{font-size:13.5px}}
  @media (prefers-reduced-motion:reduce){.bum-guia-globo p{transition:none}}`;
  document.head.appendChild(estilo);

  // En Año Nuevo (capa anio-nuevo.js activa) Bum sale con gorrito y lentes 2027
  const deFiesta = () => document.documentElement.classList.contains("temporada-anio-nuevo");
  const traje = () => (deFiesta() ? "/assets/anio-nuevo/bum/" : "/assets/bum/");

  // ---------- animación (se comparte entre tarjetas; solo corre mientras se ven) ----------
  let datosAnim = null, pidiendo = null;
  const pedirAnim = () => pidiendo || (pidiendo = fetch(traje() + "bum-anim.json?v=1")
    .then((r) => (r.ok ? r.json() : null)).then((d) => (datosAnim = d && d.tramos && d.tramos.length ? d : null)).catch(() => null));

  // Cada Bum animado lleva identificadores propios: con ids repetidos, si el primer Bum de la pagina
  // esta oculto, los degradados del otro no se pintan y el cuerpo se ve transparente.
  let nSvg = 0;
  const unicoSvg = (base, suf) => base.replace(/(?<![\w-])id="([^"]+)"/g, 'id="$1' + suf + '"').replace(/url\(#([^)]+)\)/g, 'url(#$1' + suf + ')');

  function animar(contenedor, enPantalla) {
    if (reducir) return;
    pedirAnim().then(() => {
      if (!datosAnim) return;
      const NS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(NS, "svg");
      svg.setAttribute("viewBox", deFiesta() ? "-370 -960 740 1010" : "-370 -900 740 950");
      svg.setAttribute("aria-hidden", "true");
      const suf = "-g" + (++nSvg);
      let tramo = 0, cuadro = 0, mapa = [];
      const poner = (i) => {
        tramo = i; cuadro = 0;
        svg.innerHTML = unicoSvg(datosAnim.tramos[i].base, suf);
        mapa = [];
        svg.querySelectorAll("[data-k]").forEach((el) => { mapa[+el.getAttribute("data-k")] = el; });
      };
      const paso = () => {
        const t = datosAnim.tramos[tramo];
        cuadro++;
        if (cuadro >= t.cuadros.length) { poner((tramo + 1) % datosAnim.tramos.length); return; }
        const cambios = t.cuadros[cuadro];
        if (!cambios) return;
        for (const [k, attr, valor] of cambios) {
          const el = mapa[k]; if (!el) continue;
          if (attr === "#") el.textContent = valor; else el.setAttribute(attr, valor);
        }
      };
      poner(0);
      contenedor.replaceChildren(svg);
      const intervalo = 1000 / (datosAnim.fps || 15);
      let ultimo = 0;
      const bucle = (ahora) => {
        if (enPantalla() && !document.hidden && ahora - ultimo >= intervalo) { ultimo = ahora; paso(); }
        requestAnimationFrame(bucle);
      };
      requestAnimationFrame(bucle);
    });
  }

  // ---------- tarjeta ----------
  function tarjeta(mensajes, pose) {
    const el = document.createElement("aside");
    el.className = "bum-guia";
    el.setAttribute("aria-label", "Bum, la impresora de BoomArt");
    el.innerHTML = `
      <div class="bum-guia-personaje"><img src="${traje()}bum-${pose || "saluda"}.svg" alt="" width="72" height="92" loading="lazy"></div>
      <div class="bum-guia-globo"><span class="bum-guia-nombre">Bum te cuenta</span><p></p>
        ${mensajes.length > 1 ? `<div class="bum-guia-puntos" aria-hidden="true">${mensajes.map(() => "<i></i>").join("")}</div>` : ""}</div>`;
    const p = el.querySelector("p");
    const puntos = [...el.querySelectorAll(".bum-guia-puntos i")];
    let i = 0, visible = false;
    const mostrar = (n) => {
      p.innerHTML = mensajes[n];
      puntos.forEach((d, k) => d.classList.toggle("activo", k === n));
    };
    mostrar(0);
    // la tarjeta mantiene la altura del mensaje más largo: al rotar no mueve la página
    requestAnimationFrame(() => {
      let alto = 0;
      mensajes.forEach((m) => { p.innerHTML = m; alto = Math.max(alto, p.offsetHeight); });
      p.style.minHeight = alto + "px";
      mostrar(0);
    });
    if ("IntersectionObserver" in window) {
      let iniciada = false;
      new IntersectionObserver((e) => {
        visible = e[0].isIntersecting;
        if (visible && !iniciada) { iniciada = true; animar(el.querySelector(".bum-guia-personaje"), () => visible); }
      }, { threshold: 0.2 }).observe(el);
    }
    if (mensajes.length > 1 && !reducir) {
      setInterval(() => {
        if (!visible || document.hidden) return;
        p.classList.add("cambia");
        setTimeout(() => { i = (i + 1) % mensajes.length; mostrar(i); p.classList.remove("cambia"); }, 350);
      }, 7000);
    }
    return el;
  }

  // ---------- ficha de producto: debajo de los botones de compra ----------
  const cta = document.querySelector(".pp-info .pp-cta");
  if (cta) {
    const hechos = [...document.querySelectorAll(".pp-facts")].map((n) => n.textContent.replace(/\s+/g, " ")).join(" · ");
    const tema = (hechos.match(/Tema: ([^·]+)/) || [])[1];
    const material = (hechos.match(/Material: ([^·]+)/) || [])[1];
    const plazo = (hechos.match(/Fabricación estimada: ([^.]+)/) || [])[1];
    const primero = (tema ? `¡Buena elección para tu colección de <b>${esc(tema.trim())}</b>! ` : "¡Buena elección! ")
      + `La imprimo <b>especialmente para ti en Lima</b>${material ? `, en ${esc(material.trim())}` : ""}`
      + (plazo ? `, y queda lista en <b>${esc(plazo.trim())}</b>.` : ".");
    cta.after(tarjeta([primero, PAGO, ENVIO, WHATSAPP], "orgulloso"));
  }

  // ---------- página de categoría: al final de la lista de piezas ----------
  const grilla = document.querySelector(".cat-grid");
  if (grilla) {
    // nombre de la colección: último paso del camino de navegación («Inicio › Dragon Ball»)
    const pasos = texto(".cat-crumbs").split("›").map((s) => s.trim()).filter(Boolean);
    const corto = pasos.length > 1 ? pasos[pasos.length - 1] : "";
    const mensajes = [
      `Todas las piezas de <b>${esc(corto || "esta colección")}</b> las imprimo <b>a pedido en Lima</b>, especialmente para quien las pide.`,
      PAGO, ENVIO,
    ];
    grilla.after(tarjeta(mensajes, "imprime"));
  }

  // ---------- carrito: debajo de los productos agregados ----------
  const lineas = document.querySelector("#cartLines");
  if (lineas) {
    const mensajes = [
      "¡Buena elección! Cuando confirmes tu pedido <b>empiezo a imprimir</b> y te escribimos por WhatsApp para coordinar.",
      PAGO,
      "Al pagar con <b>Yape, Plin o transferencia</b> giras la ruleta y ganas <b>hasta 25 % de descuento</b> en todo tu carrito (durante enero, no incluye polos).",
    ];
    const t = tarjeta(mensajes, "emocionado");
    lineas.after(t);
    // solo se muestra cuando hay algo en el carrito
    const actualizar = () => { t.hidden = !lineas.children.length || /vac[ií]o/i.test(lineas.textContent); };
    actualizar();
    new MutationObserver(actualizar).observe(lineas, { childList: true, subtree: true });
  }
})();
