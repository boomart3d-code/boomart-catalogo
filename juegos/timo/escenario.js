/* La torre de los exámenes: el fondo del TIMO (vertical u horizontal) con todo lo que se mueve encima.
   Escenario.monta(stage, trueno) · reloj(fraccion, corriendo) · tension(si) · acierto() · fallo() · fiesta() · rayo() · fondo() */
(function (raiz) {
  "use strict";
  const RUTA = "../../assets/juegos/timo/";
  const n = (v) => Math.round(v * 10) / 10;

  // medidas tomadas sobre cada fondo (en píxeles de la imagen)
  const FONDOS = {
    v: {
      w: 756, h: 1344, dy: 100, vent: [378, 474, 150], herr: 160,
      arriba: "M180 675 C162 682 157 700 161 714 C167 740 200 756 205 774 L205 786 L217 786 L217 774 C222 756 255 740 261 714 C265 700 260 682 242 675 Z",
      abajo: "M205 784 C200 806 168 818 161 850 C154 880 170 892 188 897 Q211 902 234 897 C252 892 268 880 261 850 C254 818 222 806 217 784 Z",
      arena: { x: 211, izq: 150, der: 272, tope: 698, cuello: 783, fondo: 899, monton: 62 },
      cara: [539, 703, 29, 34],
      pend: { clip: "M513 800 C515 784 522 782 527 779 C532 764 548 764 553 779 C558 782 565 784 567 800 V933 H513 Z", x: 540, y: 772, largo: 126, r: 17, caja: [513, 767, 54, 166] },
      faroles: [[98, 305], [658, 305]], tintero: [701, 860], aves: [530, 760], k: 1.2,
    },
    h: {
      w: 1344, h: 756, dy: 50, vent: [878, 267, 150], herr: 160,
      arriba: "M655 358 C640 365 637 385 642 398 C649 418 672 430 677 443 L677 451 L689 451 L689 443 C694 430 717 418 724 398 C729 385 726 365 711 358 Z",
      abajo: "M677 449 C672 464 650 476 643 495 C635 520 645 534 662 539 Q683 544 704 539 C721 534 731 520 723 495 C716 476 694 464 689 449 Z",
      arena: { x: 683, izq: 634, der: 732, tope: 372, cuello: 449, fondo: 542, monton: 52 },
      cara: [1072.5, 379, 27, 30],
      pend: { clip: "M1050 466 C1052 453 1058 452 1062 450 C1066 438 1082 438 1086 450 C1091 452 1096 453 1098 466 V578 H1050 Z", x: 1074, y: 444, largo: 105, r: 13, caja: [1050, 437, 48, 141] },
      faroles: [[499, 150], [1212, 137]], tintero: [1264, 518], aves: [250, 520], k: 1,
    },
  };

  // Manchita: la criatura de tinta de la torre (asoma del tintero cuando fallas)
  function manchita(F) {
    const [x, y] = F.tintero, k = F.k;
    return '<clipPath id="boca"><rect x="' + (x - 90) + '" y="' + (y - 140) + '" width="180" height="140"/></clipPath><g clip-path="url(#boca)"><g class="te-manchita">' +
      '<g transform="translate(' + x + " " + y + ") scale(" + k + ')">' +
      '<path d="M-26 8 C-40 -12 -36 -46 -20 -58 C-12 -68 -18 -82 -6 -84 C0 -70 14 -80 22 -62 C40 -48 42 -10 26 8 Z" fill="#161c38" stroke="#05070f" stroke-width="3.5"/>' +
      '<g class="te-ojos"><ellipse cx="-11" cy="-36" rx="10" ry="13" fill="#fff"/><ellipse cx="14" cy="-36" rx="10" ry="13" fill="#fff"/><circle cx="-9" cy="-33" r="5" fill="#0b0f1f"/><circle cx="12" cy="-33" r="5" fill="#0b0f1f"/></g>' +
      '<path d="M-9 -12 q10 9 21 0" fill="none" stroke="#8ff0df" stroke-width="3.5" stroke-linecap="round"/></g></g></g>';
  }

  function arena(F) {
    const a = F.arena;
    let s = '<clipPath id="bulboA"><path d="' + F.arriba + '"/></clipPath><clipPath id="bulboB"><path d="' + F.abajo + '"/></clipPath>';
    s += '<g clip-path="url(#bulboA)"><path id="arenaArriba" fill="url(#oro)"/></g><g clip-path="url(#bulboB)"><path id="arenaAbajo" fill="url(#oro)"/></g>';
    s += '<g id="chorro" opacity="0"><path class="te-chorro" d="M' + a.x + " " + (a.cuello - 6) + " V" + (a.fondo - 6) + '" stroke="#ffd77a" stroke-width="' + n(3.4 * F.k) + '" stroke-dasharray="7 4" fill="none"/></g>';
    // el brillo del vidrio queda por delante de la arena
    s += '<path d="' + F.arriba + '" fill="none" stroke="#e8f7ff" stroke-width="2" opacity=".35"/><path d="' + F.abajo + '" fill="none" stroke="#e8f7ff" stroke-width="2" opacity=".35"/>';
    return s;
  }

  function reloj(F) {
    const [cx, cy, rx, ry] = F.cara, p = F.pend;
    let s = "";
    const aguja = (cls, largo, ancho, color) => '<g class="' + cls + '" style="transform-origin:' + cx + "px " + cy + 'px"><path d="M' + cx + " " + n(cy + largo * 0.18) + " V" + n(cy - largo) + '" stroke="' + color + '" stroke-width="' + ancho + '" stroke-linecap="round"/></g>';
    s += aguja("te-aguja hora", ry * 0.5, 5, "#2a1608") + aguja("te-aguja minuto", ry * 0.74, 3.4, "#2a1608") + aguja("te-aguja seg", ry * 0.82, 1.8, "#a42b2b") +
      '<circle cx="' + cx + '" cy="' + cy + '" r="3.6" fill="#7a4f22"/>';
    s += '<clipPath id="cajaPendulo"><path d="' + p.clip + '"/></clipPath><g clip-path="url(#cajaPendulo)">' +
      '<g class="te-pendulo" style="transform-origin:' + p.x + "px " + p.y + 'px"><path d="M' + p.x + " " + p.y + " v" + p.largo + '" stroke="#c99a52" stroke-width="3.5"/>' +
      '<circle cx="' + p.x + '" cy="' + (p.y + p.largo) + '" r="' + p.r + '" fill="url(#laton)" stroke="#3a240e" stroke-width="2.5"/></g>' +
      '<path d="M' + p.caja[0] + " " + (p.caja[1] + p.caja[3] * 0.62) + " l" + p.caja[2] + " " + -p.caja[3] * 0.42 + " v" + p.caja[3] * 0.12 + " l" + -p.caja[2] + " " + p.caja[3] * 0.42 + ' z" fill="#fff" opacity=".13"/></g>';
    return s;
  }

  function cielo(F) {
    const [cx, cy, r] = F.vent;
    let s = '<clipPath id="ojo"><circle cx="' + cx + '" cy="' + cy + '" r="' + (r - 2) + '"/></clipPath><g clip-path="url(#ojo)">';
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4, d = 28 + ((i * 37) % (r - 40));
      s += '<circle class="te-estrella" cx="' + n(cx + d * Math.cos(a)) + '" cy="' + n(cy + d * Math.sin(a) - 20) + '" r="' + (i % 3 ? 1.6 : 2.6) + '" fill="#fff7da" style="animation-delay:' + n(-i * 0.45) + 's"/>';
    }
    const nube = (x, y, k, cls) => '<g class="te-nube ' + cls + '"><g transform="translate(' + x + " " + y + ") scale(" + k + ')" fill="url(#vapor)"><ellipse rx="92" ry="24"/><ellipse cx="-34" cy="-14" rx="44" ry="24"/><ellipse cx="30" cy="-18" rx="50" ry="28"/></g></g>';
    s += nube(cx - 70, cy + 8, 1, "a") + nube(cx + 50, cy + 84, 1.2, "b") + nube(cx - 10, cy - 76, 0.7, "c");
    s += '<g class="te-lluvia" stroke="#cfe6ff" stroke-width="1.8" opacity=".42">';
    for (let i = 0; i < 54; i++) { const x = cx - r + ((i * 53) % (2 * r)), y = cy - r - 30 + ((i * 97) % (2 * r + 40)); s += '<path d="M' + x + " " + y + 'l-8 24"/>'; }
    s += "</g>";
    s += '<g class="te-rayo" opacity="0"><rect x="' + (cx - r) + '" y="' + (cy - r) + '" width="' + 2 * r + '" height="' + 2 * r + '" fill="#d6ecff" opacity=".62"/>' +
      '<path transform="translate(' + (cx - 52) + " " + cy + ')" d="M0 -148 L-34 -20 L4 -26 L-30 96 L-10 94 L-44 150 L40 40 L6 46 L44 -60 L10 -54 L34 -148 Z" fill="#fffef4" stroke="#8fd0ff" stroke-width="5"/></g>';
    return s + "</g>";
  }

  function dibujo(clave) {
    const F = FONDOS[clave], [cx, cy] = F.vent;
    let s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ' + F.dy + " " + F.w + " " + F.h + '" preserveAspectRatio="xMidYMid slice"><defs>' +
      '<linearGradient id="oro" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe7a6"/><stop offset="1" stop-color="#d9932f"/></linearGradient>' +
      '<radialGradient id="laton" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#ffe6a8"/><stop offset=".6" stop-color="#d79c48"/><stop offset="1" stop-color="#8a5a24"/></radialGradient>' +
      '<radialGradient id="vapor"><stop offset="0" stop-color="#e6e2ff" stop-opacity=".34"/><stop offset="1" stop-color="#e6e2ff" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="halo"><stop offset="0" stop-color="#ffd584" stop-opacity=".75"/><stop offset=".45" stop-color="#ffb347" stop-opacity=".24"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="frio"><stop offset="0" stop-color="#9fd2ff" stop-opacity=".7"/><stop offset="1" stop-color="#5aa0ff" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="piso" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#101a24" stop-opacity="0"/><stop offset="1" stop-color="#101a24"/></linearGradient></defs>' +
      '<rect x="0" y="' + (F.h - 2) + '" width="' + F.w + '" height="' + (F.dy + 4) + '" fill="#101a24"/>' +
      '<image href="' + RUTA + "fondo-" + clave + '.webp" x="0" y="0" width="' + F.w + '" height="' + F.h + '"/>' +
      '<rect x="0" y="' + (F.h - 90) + '" width="' + F.w + '" height="92" fill="url(#piso)"/>' +
      cielo(F) + '<image href="' + RUTA + "rejilla-" + clave + '.webp" x="' + (cx - F.herr) + '" y="' + (cy - F.herr) + '" width="' + 2 * F.herr + '" height="' + 2 * F.herr + '"/>' +
      arena(F) + reloj(F);
    F.faroles.forEach(([x, y], i) => {
      const k = F.k;
      s += '<g class="te-halo" style="animation-delay:' + n(-i * 1.3) + 's;transform-origin:' + x + "px " + y + 'px"><circle cx="' + x + '" cy="' + y + '" r="' + n(96 * k) + '" fill="url(#halo)"/></g>' +
        '<circle class="te-frio" cx="' + x + '" cy="' + y + '" r="' + n(100 * k) + '" fill="url(#frio)" opacity="0"/>' +
        '<ellipse class="te-llama" cx="' + x + '" cy="' + y + '" rx="' + n(6 * k) + '" ry="' + n(13 * k) + '" fill="#fff6cf" style="animation-delay:' + n(-i * 0.3) + 's"/>';
    });
    for (let i = 0; i < 18; i++) s += '<circle class="te-polvo" cx="' + n(((i * 131) % F.w)) + '" cy="' + n(F.aves[0] + ((i * 89) % (F.aves[1] - F.aves[0] + 160)) - 60) + '" r="' + (i % 4 ? 1.6 : 2.6) + '" fill="#ffe7a3" style="animation-delay:' + n(-i * 0.7) + 's"/>';
    return s + manchita(F) + '<g id="aves"></g></svg>';
  }

  // ---------- vida ----------
  let caja = null, svg = null, clave = "v", temporizadores = [], arenaAhora = [1, false], alTronar = null;
  const quieto = () => raiz.matchMedia && raiz.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const orientacion = () => (raiz.innerWidth > raiz.innerHeight ? "h" : "v");
  const q = (s) => svg && svg.querySelector(s);
  function clase(nombre, ms) {
    if (!caja) return;
    caja.classList.remove(nombre); void caja.offsetWidth; caja.classList.add(nombre);
    if (ms) setTimeout(() => caja.classList.remove(nombre), ms);
  }
  function relampago() { clase("rayo", 900); if (alTronar) alTronar(); }

  // fraccion = tiempo que queda (1 = toda la arena arriba)
  function ponArena(fraccion, corriendo) {
    arenaAhora = [fraccion, corriendo];
    const F = FONDOS[clave], a = F.arena, f = Math.max(0, Math.min(1, fraccion));
    const arriba = q("#arenaArriba"), abajo = q("#arenaAbajo"), chorro = q("#chorro");
    if (!arriba) return;
    const y = a.cuello - (a.cuello - a.tope) * Math.pow(f, 0.75), hondo = f > 0.02 && f < 0.98 ? (a.cuello - a.tope) * 0.1 : 0;
    arriba.setAttribute("d", f <= 0.001 ? "M0 0" : "M" + a.izq + " " + n(y) + " Q" + a.x + " " + n(y + hondo * 2) + " " + a.der + " " + n(y) + " V" + (a.cuello + 6) + " H" + a.izq + " Z");
    const alto = a.monton * Math.pow(1 - f, 0.8), base = a.fondo + 6;
    abajo.setAttribute("d", alto < 1 ? "M0 0" : "M" + a.izq + " " + n(a.fondo - alto * 0.45) + " Q" + a.x + " " + n(a.fondo - alto * 1.55) + " " + a.der + " " + n(a.fondo - alto * 0.45) + " V" + base + " H" + a.izq + " Z");
    chorro.setAttribute("opacity", corriendo && f > 0 ? "1" : "0");
  }

  // ave de papel: un examen plegado que cruza la torre
  function ave(haciaIzq, tam) {
    const g = q("#aves"); if (!g) return;
    const F = FONDOS[clave], y = F.aves[0] + Math.random() * (F.aves[1] - F.aves[0]), t = tam * F.k;
    const a = document.createElementNS("http://www.w3.org/2000/svg", "g");
    a.setAttribute("class", "te-ave");
    a.style.setProperty("--de", (haciaIzq ? F.w + 60 : -60) + "px");
    a.style.setProperty("--a", (haciaIzq ? -60 : F.w + 60) + "px");
    a.innerHTML = '<g transform="translate(0 ' + n(y) + ") scale(" + (haciaIzq ? -t : t) + " " + t + ')"><g class="te-vuela"><path class="te-ala" d="M-4 -2 L-26 -34 L14 -6 Z" fill="#d8ccab" stroke="#3a2c14" stroke-width="2.5"/>' +
      '<path d="M-34 6 L-8 -4 L30 -8 L44 -16 L34 2 L-6 10 Z" fill="#f4ecd2" stroke="#3a2c14" stroke-width="2.5"/>' +
      '<path class="te-ala" d="M-10 0 L-16 -30 L18 -4 Z" fill="#fff8e4" stroke="#3a2c14" stroke-width="2.5"/><path d="M-12 -18 L2 -12 M-8 -12 L6 -7" stroke="#8a7a58" stroke-width="1.6"/></g></g>';
    g.appendChild(a); setTimeout(() => a.remove(), 6200);
  }
  function bandada(cuantas) { for (let i = 0; i < cuantas; i++) setTimeout(() => ave(Math.random() < 0.5, 0.7 + Math.random() * 0.6), i * 160); }

  function ciclo(fn, min, max) {
    const paso = () => { temporizadores.push(setTimeout(() => { if (!document.hidden) fn(); paso(); }, min + Math.random() * (max - min))); };
    paso();
  }

  function pinta() {
    clave = orientacion();
    caja.innerHTML = dibujo(clave); svg = caja.querySelector("svg");
    ponArena(arenaAhora[0], arenaAhora[1]);
  }

  raiz.Escenario = {
    fondo: () => RUTA + "fondo-v.webp",
    monta(stage, trueno) {
      alTronar = trueno || null;
      caja = document.createElement("div"); caja.className = "t-escena"; caja.setAttribute("aria-hidden", "true");
      stage.insertBefore(caja, stage.firstChild);
      pinta();
      raiz.addEventListener("resize", () => { if (orientacion() !== clave) pinta(); });
      temporizadores.forEach(clearTimeout); temporizadores = [];
      if (quieto()) return;
      ciclo(relampago, 7000, 15000);
      ciclo(() => ave(Math.random() < 0.5, 0.65 + Math.random() * 0.5), 3500, 8000);
      ciclo(() => clase("asoma", 2200), 11000, 22000);
      setTimeout(() => ave(false, 1), 900);
    },
    reloj: ponArena,
    tension(si) { if (caja) caja.classList.toggle("tenso", !!si); },
    acierto() { clase("bien", 1500); bandada(4); },
    fallo() { clase("mal", 1800); clase("asoma", 2200); relampago(); },
    fiesta() { clase("bien", 3000); bandada(14); },
    rayo: relampago,
  };
})(window);
