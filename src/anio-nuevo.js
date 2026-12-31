/* Año Nuevo 2027 BoomArt — decoración de TEMPORADA (31-dic-2026, pedido de Adrián; reemplaza a la de Navidad).
   Solo agrega adornos decorativos (aria-hidden) y la tarjeta del «Diario de una impresora 3D».
   No toca carrito, checkout, ruleta ni datos. Para retirarla: ver docs/IDENTIDAD_VISUAL_BOOMART.md.
   Bum R1 es el personaje de la serie de Instagram. */
(() => {
  const script = document.currentScript;
  const BASE = script ? script.src.replace(/src\/anio-nuevo\.js.*$/, "") : "/";
  const asset = (ruta) => BASE + "assets/" + ruta;
  const NS = "http://www.w3.org/2000/svg";
  const raiz = document.documentElement;
  raiz.classList.add("temporada-anio-nuevo"); // bum-guia.js lo lee para usar a Bum con su traje de fiesta
  const quieto = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const COLORES = ["#F2C94C", "#E1132F", "#5B8DEF", "#FFF1C9"];

  // ---------- Guirnalda de foquitos bajo la cabecera ----------
  const PERIODO = 56, CAIDA = 11;
  function dibujarGuirnalda(caja) {
    const ancho = Math.ceil(caja.parentElement.getBoundingClientRect().width) || window.innerWidth;
    const n = Math.ceil(ancho / PERIODO) + 1;
    let alambre = "M0 2", focos = "";
    for (let i = 0; i < n; i++) {
      const x0 = i * PERIODO;
      alambre += ` Q${x0 + PERIODO / 2} ${2 + CAIDA * 2} ${x0 + PERIODO} 2`;
      [0.3, 0.7].forEach((t, j) => {
        const x = x0 + PERIODO * t;
        const y = 2 + 2 * t * (1 - t) * CAIDA * 2;
        const ang = (j ? -1 : 1) * 14;
        const k = (i * 2 + j) % COLORES.length;
        const d = (((i * 7 + j * 3) % 11) / 11) * 2.4;
        focos += `<g class="an-foco" style="--c:${COLORES[k]};--d:-${d.toFixed(2)}s" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${ang})">` +
          `<rect x="-2.6" y="-1" width="5.2" height="4.6" rx="1" fill="#3b3631"/>` +
          `<path d="M0 3.2 C4.6 3.2 5.4 8.6 3.6 12 C2.6 14 1.2 15.4 0 15.4 C-1.2 15.4 -2.6 14 -3.6 12 C-5.4 8.6 -4.6 3.2 0 3.2Z" fill="${COLORES[k]}" stroke="rgba(31,26,22,.55)" stroke-width=".8"/>` +
          `<ellipse cx="-1.4" cy="7.4" rx="1" ry="2.2" fill="#fff" opacity=".7"/></g>`;
      });
    }
    caja.innerHTML = `<svg xmlns="${NS}" width="${n * PERIODO}" height="34" viewBox="0 0 ${n * PERIODO} 34"><path d="${alambre}" fill="none" stroke="#3b3631" stroke-width="1.4"/>${focos}</svg>`;
  }
  const guirnaldas = [];
  document.querySelectorAll(".quick-nav, .site-header").forEach((cab) => {
    if (cab.querySelector(":scope > .an-guirnalda")) return;
    const caja = document.createElement("div");
    caja.className = "an-guirnalda";
    caja.setAttribute("aria-hidden", "true");
    cab.appendChild(caja);
    guirnaldas.push(caja);
    dibujarGuirnalda(caja);
  });
  const alDesplazar = () => raiz.classList.toggle("an-bajando", window.scrollY > 140);
  window.addEventListener("scroll", alDesplazar, { passive: true });
  alDesplazar();
  let espera;
  window.addEventListener("resize", () => { clearTimeout(espera); espera = setTimeout(() => guirnaldas.forEach(dibujarGuirnalda), 200); });

  // ---------- Papel picado: estalla desde un punto y desaparece solo ----------
  const PAPELES = ["#FFD21F", "#E1132F", "#5B8DEF", "#FFF6E0", "#FFB020", "#3FA653"];
  const FLOR = `<svg viewBox="-12 -12 24 24" aria-hidden="true"><g fill="#FFD21F" stroke="#8A5A00" stroke-width="1">${[0, 72, 144, 216, 288].map((a) => `<circle cx="0" cy="-6" r="4.6" transform="rotate(${a})"/>`).join("")}</g><circle r="3.2" fill="#F08A1C"/></svg>`;
  function estallar(x, y, cuantos) {
    if (quieto || !document.body.animate) return;
    const capa = document.createElement("div");
    capa.className = "an-estallido";
    capa.setAttribute("aria-hidden", "true");
    document.body.appendChild(capa);
    let ultimo = 0;
    for (let i = 0; i < cuantos; i++) {
      const p = document.createElement("i");
      if (i % 5 === 0) { p.className = "an-flor"; p.innerHTML = FLOR; } else p.style.background = PAPELES[i % PAPELES.length];
      p.style.left = x + "px"; p.style.top = y + "px";
      capa.appendChild(p);
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, fuerza = 70 + Math.random() * 130;
      const dx = Math.cos(ang) * fuerza, dy = Math.sin(ang) * fuerza, giro = (Math.random() - 0.5) * 900;
      const dura = 1100 + Math.random() * 900; ultimo = Math.max(ultimo, dura);
      p.animate([
        { transform: "translate(0,0) rotate(0)", opacity: 1, easing: "cubic-bezier(.15,.7,.4,1)" },
        { transform: `translate(${dx}px,${dy}px) rotate(${giro * 0.5}deg)`, opacity: 1, offset: 0.4, easing: "ease-in" },
        { transform: `translate(${dx * 1.25}px,${dy + 230}px) rotate(${giro}deg)`, opacity: 0 },
      ], { duration: dura, fill: "forwards" });
    }
    setTimeout(() => capa.remove(), ultimo + 100);
  }

  // Al sumar una pieza al carrito, un estallido chiquito sobre el contador (no tapa ni bloquea nada)
  const contador = document.querySelector("#cartCount");
  if (contador && "MutationObserver" in window) {
    let antes = parseInt(contador.textContent, 10) || 0, listo = false;
    setTimeout(() => { antes = parseInt(contador.textContent, 10) || 0; listo = true; }, 2500);
    new MutationObserver(() => {
      const ahora = parseInt(contador.textContent, 10) || 0;
      if (listo && ahora > antes) {
        // Se espera a que abra el cajón: el ícono de la cabecera se oculta y el festejo sale de «Tu carrito»
        setTimeout(() => {
          const icono = (contador.closest("button, a") || contador).getBoundingClientRect();
          if (icono.width) { estallar(icono.left + icono.width / 2, icono.top + icono.height / 2, 16); return; }
          const cajon = document.querySelector("#cartDrawer");
          const c = cajon && cajon.getBoundingClientRect();
          if (c && c.width && c.left < window.innerWidth) estallar(c.left + c.width * 0.42, c.top + 46, 16);
        }, 380);
      }
      antes = ahora;
    }).observe(contador, { childList: true, characterData: true, subtree: true });
  }

  // ---------- Lo que dice Bum: saludo, cuenta regresiva (hora de Lima) y cábalas ----------
  const MEDIANOCHE = Date.UTC(2027, 0, 1, 5); // 00:00 en Lima
  function mensajesBum() {
    const falta = MEDIANOCHE - Date.now();
    const lista = [["¡Feliz año 2027!", "Que venga con muchas piezas nuevas."]];
    if (falta > 0 && falta < 86400000) {
      const min = Math.ceil(falta / 60000), h = Math.floor(min / 60);
      lista.push(["¡Ya casi es 2027!", `Faltan ${h ? h + " h " : ""}${min % 60} min. ¿Ya tienes tus uvas?`]);
    }
    return lista.concat([
      ["Doce uvas, doce deseos", "Yo pedí doce rollos de filamento."],
      ["Algo amarillo, siempre", "Mis lentes ya cumplen. ¡Buena suerte para ti!"],
      ["Gracias por estar aquí", "Cada pieza la hacemos con mucho cariño."],
      ["Maleta lista", "Una vuelta a la manzana y a viajar en 2027."],
    ]);
  }

  // ---------- Banderines «FELIZ AÑO 2027» en la portada ----------
  const portada = document.querySelector("#portada.v2-hero");
  if (portada && !portada.querySelector(".an-banderines")) {
    const letras = "FELIZ★AÑO★2027".split("");
    const W = 40 * letras.length + 20, sag = 18;
    const fondo = ["#E1132F", "#FFF6E0", "#14213D"];
    let g = "";
    letras.forEach((l, i) => {
      const t = (i + 0.5) / letras.length;
      const x = 10 + (W - 20) * t;
      const y = 6 + 4 * sag * t * (1 - t);
      const pend = (4 * sag * (1 - 2 * t)) / (W - 20);
      const ang = (Math.atan(pend) * 180) / Math.PI;
      const f = l === "★" ? "#F2C94C" : fondo[i % 3];
      const tinta = f === "#FFF6E0" || f === "#F2C94C" ? "#B50F27" : "#FFF6E0";
      g += `<g class="an-bandera" style="--d:-${((i * 0.37) % 2.2).toFixed(2)}s" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${ang.toFixed(1)})">` +
        `<g class="an-bandera-mueve"><path d="M-17 0 L17 0 L17 30 L0 44 L-17 30 Z" fill="${f}" stroke="#1b1b1b" stroke-width="2.6" stroke-linejoin="round"/>` +
        `<path d="M-17 4 L17 4" stroke="rgba(0,0,0,.12)" stroke-width="2"/>` +
        `<text x="0" y="27" text-anchor="middle" fill="${tinta}">${l}</text></g></g>`;
    });
    const caja = document.createElement("div");
    caja.className = "an-banderines";
    caja.setAttribute("aria-hidden", "true");
    caja.innerHTML = `<svg xmlns="${NS}" viewBox="0 0 ${W} ${sag + 56}"><path d="M0 4 Q${W / 2} ${4 + sag * 2} ${W} 4" fill="none" stroke="#7A4A26" stroke-width="2.2"/>${g}</svg>`;
    portada.appendChild(caja);

    // Fuegos artificiales en las esquinas
    const fuegos = document.createElement("div");
    fuegos.className = "an-fuegos";
    fuegos.setAttribute("aria-hidden", "true");
    fuegos.innerHTML = ["oro", "rojo", "oro", "rojo"].map((c, i) =>
      `<img class="an-fuego an-fuego-${i + 1}" src="${asset(`anio-nuevo/estallido-${c}.svg`)}" alt="" width="120" height="120">`).join("");
    portada.appendChild(fuegos);

    // Pétalos y papel picado que caen suave por detrás del texto y de las piezas
    if (!quieto) {
      const lluvia = document.createElement("div");
      lluvia.className = "an-lluvia";
      lluvia.setAttribute("aria-hidden", "true");
      lluvia.innerHTML = Array.from({ length: 18 }, (_, i) => {
        const estilo = `left:${(i * 37 + 5) % 100}%;--t:${9 + (i * 5) % 7}s;--r:-${((i * 2.7) % 14).toFixed(1)}s;--v:${(i % 2 ? 1 : -1) * (18 + (i * 7) % 26)}px`;
        return i % 3 === 0 ? `<i class="an-flor" style="${estilo}">${FLOR}</i>` : `<i style="${estilo};background:${PAPELES[i % PAPELES.length]}"></i>`;
      }).join("");
      portada.appendChild(lluvia);
      if ("IntersectionObserver" in window) new IntersectionObserver((e) => lluvia.classList.toggle("an-pausa", !e[0].isIntersecting)).observe(portada);
    }

    // Bum saluda y felicita el año nuevo
    const escena = document.createElement("div");
    escena.className = "an-escena";
    escena.innerHTML = `<button type="button" class="an-bum-boton" aria-label="Bum, la impresora de BoomArt, te desea feliz año 2027. Toca para celebrar">` +
      `<img class="an-escena-bum" src="${asset("anio-nuevo/bum/bum-saluda.svg")}" alt="" width="682" height="986"></button>` +
      `<p class="an-globo"><strong></strong><span></span></p>`;
    portada.appendChild(escena);
    const boton = escena.querySelector(".an-bum-boton"), globo = escena.querySelector(".an-globo");
    let turno = 0;
    const decir = (n) => {
      const lista = mensajesBum(); turno = n % lista.length;
      globo.firstChild.textContent = lista[turno][0]; globo.lastChild.textContent = lista[turno][1];
      if (!quieto && globo.animate && n) globo.animate([{ transform: "scale(.86)", opacity: 0.2 }, { transform: "scale(1.04)", opacity: 1, offset: 0.6 }, { transform: "scale(1)" }], { duration: 320, easing: "ease-out" });
    };
    decir(0);
    let reloj;
    const programar = () => { clearInterval(reloj); if (!quieto) reloj = setInterval(() => { if (!document.hidden && window.scrollY < window.innerHeight * 1.4) decir(turno + 1); }, 6500); };
    programar();
    boton.addEventListener("click", () => {
      const c = boton.getBoundingClientRect();
      estallar(c.left + c.width / 2, c.top + c.height * 0.25, 40);
      if (!quieto && boton.animate) boton.animate([{ transform: "translateY(0)" }, { transform: "translateY(-24px) rotate(-4deg)" }, { transform: "translateY(0)" }, { transform: "translateY(-12px) rotate(3deg)" }, { transform: "translateY(0)" }], { duration: 650, easing: "ease-out" });
      decir(turno + 1); programar();
    });
    animarBum(escena);
  }

  // ---------- Bum vivo: parpadea, saluda, señala e imprime una estrella en bucle ----------
  // Los cuadros salen del componente original de la serie (assets/anio-nuevo/bum/, generado por scripts/bum/vestir-anio-nuevo.py): cada tramo
  // trae un SVG base y, por cuadro, solo los atributos que cambian. Mientras carga se ve el SVG fijo.
  // Ids propios por Bum animado (con ids repetidos, el Bum visible puede verse transparente).
  let nBumVivo = 0;
  const unicoSvg = (base, suf) => base.replace(/(?<![\w-])id="([^"]+)"/g, 'id="$1' + suf + '"').replace(/url\(#([^)]+)\)/g, 'url(#$1' + suf + ')');

  function animarBum(escena) {
    if (quieto) return;
    const fijo = escena.querySelector(".an-escena-bum");
    fetch(asset("anio-nuevo/bum/bum-anim.json?v=1")).then((r) => (r.ok ? r.json() : null)).then((datos) => {
      if (!datos || !datos.tramos || !datos.tramos.length) return;
      const svg = document.createElementNS(NS, "svg");
      svg.setAttribute("viewBox", "-370 -960 740 1010");
      svg.setAttribute("class", "an-escena-bum an-bum-vivo");
      svg.setAttribute("aria-hidden", "true");
      const suf = "-n" + (++nBumVivo);
      let tramo = -1, cuadro = 0, mapa = [];
      const ponerTramo = (i) => {
        tramo = i; cuadro = 0;
        svg.innerHTML = unicoSvg(datos.tramos[i].base, suf);
        mapa = [];
        svg.querySelectorAll("[data-k]").forEach((el) => { mapa[+el.getAttribute("data-k")] = el; });
      };
      const paso = () => {
        const t = datos.tramos[tramo];
        cuadro++;
        if (cuadro >= t.cuadros.length) { ponerTramo((tramo + 1) % datos.tramos.length); return; }
        const cambios = t.cuadros[cuadro];
        if (!cambios) return;
        for (const [k, attr, valor] of cambios) {
          const el = mapa[k]; if (!el) continue;
          if (attr === "#") el.textContent = valor; else el.setAttribute(attr, valor);
        }
      };
      ponerTramo(0);
      fijo.replaceWith(svg);
      const intervalo = 1000 / (datos.fps || 15);
      let visible = true, ultimo = 0;
      if ("IntersectionObserver" in window) {
        new IntersectionObserver((e) => { visible = e[0].isIntersecting; }).observe(svg);
      }
      const bucle = (ahora) => {
        if (visible && !document.hidden && ahora - ultimo >= intervalo) { ultimo = ahora; paso(); }
        requestAnimationFrame(bucle);
      };
      requestAnimationFrame(bucle);
    }).catch(() => { /* si falla, queda el Bum fijo */ });
  }

  // ---------- Amigo Secreto: el Bum de cada paso también va de fiesta ----------
  const vestir = (img) => {
    const src = img.getAttribute("src") || "";
    if (/assets\/bum\/bum-[\w-]+\.svg/.test(src)) { img.removeAttribute("height"); img.src = src.replace("assets/bum/", "assets/anio-nuevo/bum/"); }
  };
  document.querySelectorAll('.bum-guia img[src*="assets/bum/"]').forEach((img) => {
    vestir(img);
    if ("MutationObserver" in window) new MutationObserver(() => vestir(img)).observe(img, { attributes: true, attributeFilter: ["src"] });
  });

  // ---------- Pie: tarjeta del «Diario de una impresora 3D» ----------
  const pie = document.querySelector("footer.footer");
  if (pie && !pie.querySelector(".an-diario")) {
    const tarjeta = document.createElement("a");
    tarjeta.className = "an-diario";
    tarjeta.href = "https://www.instagram.com/boomart_3d/";
    tarjeta.target = "_blank";
    tarjeta.rel = "noopener noreferrer";
    tarjeta.setAttribute("aria-label", "Diario de una impresora 3D: mira los episodios de Bum en Instagram (se abre en otra pestaña)");
    tarjeta.innerHTML = `<img src="${asset("anio-nuevo/bum/bum-emocionado.svg")}" alt="" width="624" height="986">` +
      `<span class="an-diario-texto"><span class="an-diario-kicker">Diario de una impresora 3D</span>` +
      `<strong>¡Feliz 2027! Bum arranca el año imprimiendo.</strong>` +
      `<span class="an-diario-cta">Mira sus episodios en Instagram ↗</span></span>`;
    const boton = pie.querySelector(":scope > .button, :scope > a.button");
    if (boton) pie.insertBefore(tarjeta, boton); else pie.appendChild(tarjeta);
  }
})();
