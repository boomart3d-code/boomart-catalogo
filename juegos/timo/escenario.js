/* La torre de los exámenes: escenario original del TIMO, dibujado en SVG y con vida propia.
   Escenario.monta(stage) · reloj(fraccion, corriendo) · tension(si) · acierto() · fallo() · fiesta() · xml() */
(function (raiz) {
  "use strict";
  // azar fijo: la torre se ve igual en cada visita
  let semilla = 41;
  const r = () => ((semilla = (semilla * 9301 + 49297) % 233280) / 233280);
  const n = (v) => Math.round(v * 10) / 10;

  function muro() {
    let s = '<rect width="1200" height="800" fill="url(#muro)"/>';
    for (let f = 0; f < 17; f++) {
      const y = f * 48, des = f % 2 ? 0 : 55;
      for (let x = -des; x < 1200; x += 110) s += '<rect x="' + (x + 2) + '" y="' + (y + 2) + '" width="106" height="44" rx="7" fill="#ffffff" opacity="' + n(0.012 + r() * 0.03) + '"/>';
    }
    return s;
  }

  function estante(x0, ancho) {
    let s = '<rect x="' + x0 + '" y="70" width="' + ancho + '" height="660" rx="10" fill="#241610" stroke="#8a5a34" stroke-width="6"/>';
    const colores = ["#1f6f73", "#8c3b2e", "#c08a3e", "#33507a", "#5b7a3a", "#6d3f63", "#a9672f", "#2d5b55"];
    for (let fila = 0; fila < 5; fila++) {
      const base = 190 + fila * 130;
      let x = x0 + 14;
      while (x < x0 + ancho - 30) {
        const w = 13 + r() * 17, h = 62 + r() * 44, c = colores[Math.floor(r() * colores.length)];
        if (r() < 0.07) { x += w; continue; }
        s += '<rect x="' + n(x) + '" y="' + n(base - h) + '" width="' + n(w) + '" height="' + n(h) + '" rx="3" fill="' + c + '" stroke="#0c0806" stroke-width="2.5"/>' +
             '<rect x="' + n(x + 2) + '" y="' + n(base - h + 12) + '" width="' + n(w - 4) + '" height="4" fill="#e8c57a" opacity=".55"/>';
        x += w + 2;
      }
      s += '<rect x="' + (x0 + 4) + '" y="' + base + '" width="' + (ancho - 8) + '" height="13" fill="#6b4226" stroke="#0c0806" stroke-width="2.5"/>';
    }
    return s;
  }

  function ventana() {
    let s = '<g><circle cx="600" cy="300" r="184" fill="#120c0a"/><circle cx="600" cy="300" r="170" fill="url(#cielo)"/><g clip-path="url(#ojo)">';
    for (let i = 0; i < 40; i++) s += '<circle class="te-estrella" cx="' + n(440 + r() * 320) + '" cy="' + n(140 + r() * 320) + '" r="' + n(0.8 + r() * 1.8) + '" fill="#fdf6d8" style="animation-delay:' + n(-r() * 4) + 's"/>';
    s += '<circle cx="668" cy="232" r="34" fill="#f4ecc4"/><circle cx="656" cy="224" r="7" fill="#d9cf9e"/><circle cx="680" cy="244" r="5" fill="#d9cf9e"/>';
    const nube = (x, y, k, cls, color) => '<g class="' + cls + '"><g transform="translate(' + x + ' ' + y + ') scale(' + k + ')" fill="' + color + '"><ellipse cx="0" cy="0" rx="78" ry="24"/><ellipse cx="-30" cy="-15" rx="36" ry="24"/><ellipse cx="22" cy="-20" rx="44" ry="30"/></g></g>';
    s += nube(470, 260, 1, "te-nube a", "#1c3440") + nube(690, 350, 1.2, "te-nube b", "#24424e") + nube(560, 440, 1.5, "te-nube c", "#14262f");
    s += '<g class="te-rayo" opacity="0"><rect x="420" y="120" width="360" height="360" fill="#cfeaff" opacity=".5"/><path d="M560 130 L528 250 L566 246 L530 372 L548 372 L516 462 L598 330 L566 334 L604 224 L570 228 L592 130 Z" fill="#fffdf0" stroke="#9fd6ff" stroke-width="5"/></g>';
    s += '<g class="te-lluvia" stroke="#bfe4ee" stroke-width="1.6" opacity=".35">';
    for (let i = 0; i < 46; i++) { const x = 430 + r() * 360, y = 60 + r() * 420; s += '<path d="M' + n(x) + " " + n(y) + "l-9 26\"/>"; }
    s += "</g></g>";
    // herrería de la ventana: anillos y estrella de ocho puntas
    s += '<g fill="none" stroke="#b7793f" stroke-width="9"><circle cx="600" cy="300" r="170"/><circle cx="600" cy="300" r="62" stroke-width="6"/>';
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; s += '<path stroke-width="5" d="M' + n(600 + 62 * Math.cos(a)) + " " + n(300 + 62 * Math.sin(a)) + " L" + n(600 + 170 * Math.cos(a)) + " " + n(300 + 170 * Math.sin(a)) + '"/>'; }
    s += '</g><circle cx="600" cy="300" r="184" fill="none" stroke="#5a3a22" stroke-width="16"/><circle cx="600" cy="300" r="192" fill="none" stroke="#d9a25c" stroke-width="3"/>';
    for (let i = 0; i < 16; i++) { const a = (i * Math.PI) / 8; s += '<circle cx="' + n(600 + 184 * Math.cos(a)) + '" cy="' + n(300 + 184 * Math.sin(a)) + '" r="4.5" fill="#e8c57a"/>'; }
    return s + "</g>";
  }

  function farol(x, y, k, demora) {
    return '<g class="te-farol" style="transform-origin:' + x + 'px 0px;animation-delay:' + demora + 's">' +
      '<path d="M' + x + " 0V" + (y - 40 * k) + '" stroke="#8a6a45" stroke-width="3" stroke-dasharray="9 4"/>' +
      '<g transform="translate(' + x + " " + y + ") scale(" + k + ')"><circle class="te-halo" r="92" fill="url(#halo)"/>' +
      '<path d="M-22 -34 L0 -52 L22 -34 Z" fill="#8a5a34" stroke="#140d09" stroke-width="3"/>' +
      '<path d="M-24 -34 H24 L18 26 H-18 Z" fill="#f7c65a" class="te-vidrio" stroke="#3a2414" stroke-width="5"/>' +
      '<path d="M0 -34 V26 M-22 -8 H22" stroke="#3a2414" stroke-width="3.5"/>' +
      '<path d="M-20 26 H20 L10 40 H-10 Z" fill="#8a5a34" stroke="#140d09" stroke-width="3"/>' +
      '<path class="te-llama" d="M0 -20 C 9 -6 8 8 0 10 C -8 8 -9 -6 0 -20 Z" fill="#fff4c2"/></g></g>';
  }

  // reloj de arena gigante: su arena es el tiempo que te queda
  function relojArena() {
    const vidrio = "M398 332 C398 376 438 388 440 408 C438 428 398 440 398 484 L502 484 C502 440 462 428 460 408 C462 388 502 376 502 332 Z";
    return '<g class="te-arenero"><ellipse cx="450" cy="514" rx="78" ry="12" fill="#000" opacity=".4"/>' +
      '<clipPath id="bulbos"><path d="' + vidrio + '"/></clipPath>' +
      '<path d="' + vidrio + '" fill="#bfe8ee" opacity=".16"/>' +
      '<g clip-path="url(#bulbos)"><rect id="arenaArriba" x="390" y="340" width="120" height="68" fill="url(#arena)"/>' +
      '<path id="arenaAbajo" d="M390 484 Q450 484 510 484 V500 H390 Z" fill="url(#arena)"/>' +
      '<path id="chorro" class="te-chorro" d="M450 406 V484" stroke="#ffd77a" stroke-width="4" stroke-dasharray="6 4" opacity="0"/></g>' +
      '<path d="' + vidrio + '" fill="none" stroke="#d9f3f5" stroke-width="3" opacity=".8"/>' +
      '<path d="M408 340 C410 370 428 382 432 396" fill="none" stroke="#fff" stroke-width="5" opacity=".45" stroke-linecap="round"/>' +
      '<g fill="#a9672f" stroke="#1b0f08" stroke-width="4"><rect x="380" y="312" width="140" height="22" rx="8"/><rect x="380" y="482" width="140" height="24" rx="8"/></g>' +
      '<g stroke="#c58a46" stroke-width="10" stroke-linecap="round"><path d="M390 336 V480 M510 336 V480"/></g>' +
      '<g fill="#e8c57a"><circle cx="390" cy="323" r="5"/><circle cx="510" cy="323" r="5"/><circle cx="390" cy="494" r="5"/><circle cx="510" cy="494" r="5"/></g></g>';
  }

  function relojPendulo() {
    let s = '<g><rect x="722" y="250" width="100" height="262" rx="16" fill="#4a2c1a" stroke="#150c07" stroke-width="5"/>' +
      '<path d="M722 262 Q772 208 822 262 Z" fill="#5e3a22" stroke="#150c07" stroke-width="5"/><circle cx="772" cy="228" r="8" fill="#e8c57a"/>' +
      '<rect x="740" y="362" width="64" height="134" rx="10" fill="#1b100a" stroke="#b7793f" stroke-width="3"/>' +
      '<g class="te-pendulo" style="transform-origin:772px 366px"><path d="M772 366 V458" stroke="#d9a25c" stroke-width="5"/><circle cx="772" cy="464" r="19" fill="#e8b45c" stroke="#7a4f22" stroke-width="4"/></g>' +
      '<circle cx="772" cy="308" r="40" fill="#f6ecd2" stroke="#b7793f" stroke-width="7"/>';
    for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; s += '<circle cx="' + n(772 + 31 * Math.cos(a)) + '" cy="' + n(308 + 31 * Math.sin(a)) + '" r="' + (i % 3 ? 1.6 : 3) + '" fill="#4a2c1a"/>'; }
    s += '<g class="te-aguja lenta" style="transform-origin:772px 308px"><path d="M772 308 V290" stroke="#2a1608" stroke-width="5" stroke-linecap="round"/></g>' +
      '<g class="te-aguja" style="transform-origin:772px 308px"><path d="M772 308 V280" stroke="#a02c2c" stroke-width="3" stroke-linecap="round"/></g><circle cx="772" cy="308" r="4.5" fill="#2a1608"/></g>';
    return s;
  }

  // atril con una pluma que escribe sola
  function atril() {
    return '<g><path d="M300 640 L322 560 H386 L408 640 Z" fill="#5e3a22" stroke="#150c07" stroke-width="5"/>' +
      '<path d="M286 566 L300 506 L418 494 L424 556 Z" fill="#f1e3bd" stroke="#5a3a1c" stroke-width="4"/>' +
      '<path class="te-tinta" d="M308 520 q14 -8 26 0 t26 -2 t26 -2 t20 -1 M310 536 q14 -8 26 0 t26 -2 t26 -2" fill="none" stroke="#2b3550" stroke-width="3" stroke-linecap="round"/>' +
      '<g class="te-pluma"><path d="M372 532 C 392 500 420 470 452 462 C 446 488 420 520 376 534 Z" fill="#e9f1f4" stroke="#27434c" stroke-width="3"/><path d="M366 540 L440 470" stroke="#27434c" stroke-width="3"/></g></g>';
  }

  // Manchita: la criatura de tinta de la torre (asoma del tintero cuando fallas)
  function manchita() {
    return '<g><g class="te-manchita"><path d="M806 560 C 790 560 788 524 800 508 C 806 496 802 484 812 482 C 818 492 830 486 838 500 C 856 516 856 556 840 560 Z" fill="#141b33" stroke="#05070f" stroke-width="3"/>' +
      '<g class="te-ojos"><ellipse cx="813" cy="522" rx="9" ry="12" fill="#fff"/><ellipse cx="835" cy="522" rx="9" ry="12" fill="#fff"/><circle cx="815" cy="525" r="4.5" fill="#0b0f1f"/><circle cx="833" cy="525" r="4.5" fill="#0b0f1f"/></g>' +
      '<path d="M815 543 q9 8 18 0" fill="none" stroke="#7fe3d4" stroke-width="3" stroke-linecap="round"/></g>' +
      '<path d="M792 548 H852 L846 596 Q822 608 798 596 Z" fill="#2c6b73" stroke="#08181b" stroke-width="4"/><rect x="796" y="538" width="52" height="13" rx="5" fill="#3f8d94" stroke="#08181b" stroke-width="4"/>' +
      '<path d="M804 560 q-3 16 2 26" fill="none" stroke="#bfeee8" stroke-width="4" opacity=".6" stroke-linecap="round"/></g>';
  }

  function dibujo() {
    semilla = 41;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice"><defs>' +
      '<linearGradient id="muro" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1d25"/><stop offset=".55" stop-color="#153541"/><stop offset="1" stop-color="#0a151b"/></linearGradient>' +
      '<linearGradient id="cielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a1b33"/><stop offset="1" stop-color="#2f6d74"/></linearGradient>' +
      '<linearGradient id="arena" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe29a"/><stop offset="1" stop-color="#e3a33c"/></linearGradient>' +
      '<radialGradient id="halo"><stop offset="0" stop-color="#ffd27a" stop-opacity=".55"/><stop offset=".5" stop-color="#ffb347" stop-opacity=".16"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient>' +
      '<clipPath id="ojo"><circle cx="600" cy="300" r="170"/></clipPath></defs>' +
      muro() + estante(14, 292) + estante(894, 292) + ventana() +
      '<rect y="700" width="1200" height="100" fill="#1d120c"/><path d="M0 702 H1200" stroke="#6b4226" stroke-width="8"/>' +
      relojArena() + relojPendulo() + atril() + manchita() +
      farol(380, 190, 0.8, -0.4) + farol(826, 168, 0.9, -1.7) + farol(330, 330, 0.55, -2.6) + farol(886, 320, 0.55, -1.1) +
      '<g id="aves"></g></svg>';
  }

  // ---------- vida ----------
  let caja = null, svg = null, temporizadores = [];
  const quieto = () => raiz.matchMedia && raiz.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const q = (s) => svg && svg.querySelector(s);
  function clase(nombre, ms) {
    if (!caja) return;
    caja.classList.remove(nombre); void caja.offsetWidth; caja.classList.add(nombre);
    if (ms) setTimeout(() => caja.classList.remove(nombre), ms);
  }
  let alTronar = null;
  function relampago() { clase("rayo", 900); if (alTronar) alTronar(); }

  // ave de papel: un examen plegado que cruza la torre
  function ave(y, haciaIzq, tam) {
    const g = q("#aves"); if (!g) return;
    const a = document.createElementNS("http://www.w3.org/2000/svg", "g");
    a.setAttribute("class", "te-ave" + (haciaIzq ? " izq" : ""));
    a.innerHTML = '<g transform="translate(0 ' + n(y) + ") scale(" + (haciaIzq ? -tam : tam) + " " + tam + ')"><g class="te-vuela"><path class="te-ala" d="M-4 -2 L-26 -34 L14 -6 Z" fill="#d8ccab" stroke="#4a3a20" stroke-width="2"/>' +
      '<path d="M-34 6 L-8 -4 L30 -8 L44 -16 L34 2 L-6 10 Z" fill="#f4ecd2" stroke="#4a3a20" stroke-width="2"/>' +
      '<path class="te-ala" d="M-10 0 L-16 -30 L18 -4 Z" fill="#fff8e4" stroke="#4a3a20" stroke-width="2"/><path d="M-12 -18 L2 -12 M-8 -12 L6 -7" stroke="#8a7a58" stroke-width="1.5"/></g></g>';
    g.appendChild(a); setTimeout(() => a.remove(), 5200);
  }
  function bandada(cuantas) { for (let i = 0; i < cuantas; i++) setTimeout(() => ave(220 + Math.random() * 260, Math.random() < 0.5, 0.7 + Math.random() * 0.6), i * 160); }

  function ciclo(fn, min, max) {
    const paso = () => { temporizadores.push(setTimeout(() => { if (!document.hidden) fn(); paso(); }, min + Math.random() * (max - min))); };
    paso();
  }

  const API = {
    xml: () => dibujo(),
    monta(stage, trueno) {
      alTronar = trueno || null;
      caja = document.createElement("div"); caja.className = "t-escena"; caja.setAttribute("aria-hidden", "true");
      caja.innerHTML = dibujo(); svg = caja.querySelector("svg");
      stage.insertBefore(caja, stage.firstChild);
      temporizadores.forEach(clearTimeout); temporizadores = [];
      if (quieto()) return;
      ciclo(relampago, 7000, 15000);
      ciclo(() => ave(220 + Math.random() * 240, Math.random() < 0.5, 0.65 + Math.random() * 0.5), 3500, 8000);
      ciclo(() => clase("asoma", 2200), 11000, 22000);
      setTimeout(() => ave(260, false, 1), 900);
    },
    // fraccion = tiempo que queda (1 = todo arriba)
    reloj(fraccion, corriendo) {
      const f = Math.max(0, Math.min(1, fraccion)), arriba = q("#arenaArriba"), abajo = q("#arenaAbajo"), chorro = q("#chorro");
      if (!arriba) return;
      const h = 68 * f; arriba.setAttribute("y", n(408 - h)); arriba.setAttribute("height", n(h));
      const alto = 66 * (1 - f);
      abajo.setAttribute("d", "M390 " + n(484 - alto * 0.55) + " Q450 " + n(484 - alto * 1.45) + " 510 " + n(484 - alto * 0.55) + " V500 H390 Z");
      chorro.setAttribute("opacity", corriendo && f > 0 ? "1" : "0");
    },
    tension(si) { if (caja) caja.classList.toggle("tenso", !!si); },
    acierto() { clase("bien", 1500); bandada(4); },
    fallo() { clase("mal", 1800); clase("asoma", 2200); relampago(); },
    fiesta() { clase("bien", 3000); bandada(14); },
    rayo: relampago,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.Escenario = API;
})(typeof window !== "undefined" ? window : globalThis);
