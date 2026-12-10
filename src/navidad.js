/* Navidad BoomArt — decoración de TEMPORADA (dirección B «Hogar navideño», 2026-12-01).
   Solo agrega adornos decorativos (aria-hidden) y la tarjeta del «Diario de una impresora 3D».
   No toca carrito, checkout, ruleta ni datos. Para retirarla en enero: quitar el <script> de este
   archivo y el <link> de navidad.css. Bum R1 es el personaje de la serie de Instagram. */
(() => {
  const script = document.currentScript;
  const BASE = script ? script.src.replace(/src\/navidad\.js.*$/, "") : "/";
  const asset = (ruta) => BASE + "assets/" + ruta;
  const NS = "http://www.w3.org/2000/svg";
  const COLORES = ["#F2C94C", "#E1132F", "#2E8A57", "#FFF1C9"];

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
        focos += `<g class="nv-foco" style="--c:${COLORES[k]};--d:-${d.toFixed(2)}s" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${ang})">` +
          `<rect x="-2.6" y="-1" width="5.2" height="4.6" rx="1" fill="#3b3631"/>` +
          `<path d="M0 3.2 C4.6 3.2 5.4 8.6 3.6 12 C2.6 14 1.2 15.4 0 15.4 C-1.2 15.4 -2.6 14 -3.6 12 C-5.4 8.6 -4.6 3.2 0 3.2Z" fill="${COLORES[k]}" stroke="rgba(31,26,22,.55)" stroke-width=".8"/>` +
          `<ellipse cx="-1.4" cy="7.4" rx="1" ry="2.2" fill="#fff" opacity=".7"/></g>`;
      });
    }
    caja.innerHTML = `<svg xmlns="${NS}" width="${n * PERIODO}" height="34" viewBox="0 0 ${n * PERIODO} 34"><path d="${alambre}" fill="none" stroke="#3b3631" stroke-width="1.4"/>${focos}</svg>`;
  }
  const guirnaldas = [];
  document.querySelectorAll(".quick-nav, .site-header").forEach((cab) => {
    if (cab.querySelector(":scope > .nv-guirnalda")) return;
    const caja = document.createElement("div");
    caja.className = "nv-guirnalda";
    caja.setAttribute("aria-hidden", "true");
    cab.appendChild(caja);
    guirnaldas.push(caja);
    dibujarGuirnalda(caja);
  });
  const raiz = document.documentElement;
  const alDesplazar = () => raiz.classList.toggle("nv-bajando", window.scrollY > 140);
  window.addEventListener("scroll", alDesplazar, { passive: true });
  alDesplazar();
  let espera;
  window.addEventListener("resize", () => { clearTimeout(espera); espera = setTimeout(() => guirnaldas.forEach(dibujarGuirnalda), 200); });

  // ---------- Banderines «FELIZ NAVIDAD» en la portada ----------
  const portada = document.querySelector("#portada.v2-hero");
  if (portada && !portada.querySelector(".nv-banderines")) {
    const letras = "FELIZ★NAVIDAD".split("");
    const W = 40 * letras.length + 20, sag = 18;
    const fondo = ["#E1132F", "#FFF6E0", "#1F5136"];
    let g = "";
    letras.forEach((l, i) => {
      const t = (i + 0.5) / letras.length;
      const x = 10 + (W - 20) * t;
      const y = 6 + 4 * sag * t * (1 - t);
      const pend = (4 * sag * (1 - 2 * t)) / (W - 20);
      const ang = (Math.atan(pend) * 180) / Math.PI;
      const f = l === "★" ? "#F2C94C" : fondo[i % 3];
      const tinta = f === "#FFF6E0" || f === "#F2C94C" ? "#B50F27" : "#FFF6E0";
      g += `<g class="nv-bandera" style="--d:-${((i * 0.37) % 2.2).toFixed(2)}s" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${ang.toFixed(1)})">` +
        `<g class="nv-bandera-mueve"><path d="M-17 0 L17 0 L17 30 L0 44 L-17 30 Z" fill="${f}" stroke="#1b1b1b" stroke-width="2.6" stroke-linejoin="round"/>` +
        `<path d="M-17 4 L17 4" stroke="rgba(0,0,0,.12)" stroke-width="2"/>` +
        `<text x="0" y="27" text-anchor="middle" fill="${tinta}">${l}</text></g></g>`;
    });
    const caja = document.createElement("div");
    caja.className = "nv-banderines";
    caja.setAttribute("aria-hidden", "true");
    caja.innerHTML = `<svg xmlns="${NS}" viewBox="0 0 ${W} ${sag + 56}"><path d="M0 4 Q${W / 2} ${4 + sag * 2} ${W} 4" fill="none" stroke="#7A4A26" stroke-width="2.2"/>${g}</svg>`;
    portada.appendChild(caja);

    // Escarcha de spray en las esquinas (como la ventana del taller de Bum)
    const escarcha = document.createElement("div");
    escarcha.className = "nv-escarcha";
    escarcha.setAttribute("aria-hidden", "true");
    portada.appendChild(escarcha);

    // Bum saluda junto al arbolito del taller
    const escena = document.createElement("div");
    escena.className = "nv-escena";
    escena.setAttribute("aria-hidden", "true");
    escena.innerHTML = `<img class="nv-escena-arbol" src="${asset("navidad/arbolito.svg")}" alt="" width="260" height="342" loading="lazy">` +
      `<img class="nv-escena-bum" src="${asset("bum/bum-saluda.svg")}" alt="" width="682" height="860">` +
      `<p class="nv-globo">¡Feliz Navidad!<br>Ya estoy imprimiendo regalos.</p>`;
    portada.appendChild(escena);
    animarBum(escena);
  }

  // ---------- Bum vivo: parpadea, saluda, señala e imprime una estrella en bucle ----------
  // Los cuadros salen del componente original de la serie (assets/bum/bum-anim.json): cada tramo
  // trae un SVG base y, por cuadro, solo los atributos que cambian. Mientras carga se ve el SVG fijo.
  // Ids propios por Bum animado (con ids repetidos, el Bum visible puede verse transparente).
  let nBumVivo = 0;
  const unicoSvg = (base, suf) => base.replace(/(?<![\w-])id="([^"]+)"/g, 'id="$1' + suf + '"').replace(/url\(#([^)]+)\)/g, 'url(#$1' + suf + ')');

  function animarBum(escena) {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const fijo = escena.querySelector(".nv-escena-bum");
    fetch(asset("bum/bum-anim.json?v=1")).then((r) => (r.ok ? r.json() : null)).then((datos) => {
      if (!datos || !datos.tramos || !datos.tramos.length) return;
      const svg = document.createElementNS(NS, "svg");
      svg.setAttribute("viewBox", "-370 -900 740 950");
      svg.setAttribute("class", "nv-escena-bum nv-bum-vivo");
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

  // ---------- Pie: tarjeta del «Diario de una impresora 3D» ----------
  const pie = document.querySelector("footer.footer");
  if (pie && !pie.querySelector(".nv-diario")) {
    const tarjeta = document.createElement("a");
    tarjeta.className = "nv-diario";
    tarjeta.href = "https://www.instagram.com/boomart_3d/";
    tarjeta.target = "_blank";
    tarjeta.rel = "noopener noreferrer";
    tarjeta.setAttribute("aria-label", "Diario de una impresora 3D: mira los episodios de Bum en Instagram (se abre en otra pestaña)");
    tarjeta.innerHTML = `<img src="${asset("bum/bum-3am.svg")}" alt="" width="624" height="860">` +
      `<span class="nv-diario-texto"><span class="nv-diario-kicker">Diario de una impresora 3D</span>` +
      `<strong>Son las 3 a. m. y Bum sigue imprimiendo regalos.</strong>` +
      `<span class="nv-diario-cta">Mira sus episodios en Instagram ↗</span></span>`;
    const boton = pie.querySelector(":scope > .button, :scope > a.button");
    if (boton) pie.insertBefore(tarjeta, boton); else pie.appendChild(tarjeta);
  }

  document.documentElement.classList.add("temporada-navidad");
})();
