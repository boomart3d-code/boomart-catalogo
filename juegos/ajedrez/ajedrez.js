/* El ajedrez de las cuatro casas: pantalla, fichas, animaciones y sonido. Las reglas están en reglas.js. */
(function () {
  "use strict";
  const RUTA = "../../assets/juegos/ajedrez/", AUDIO = "../../assets/sombrero/audio/";
  const $ = (id) => document.getElementById(id);
  const ga = (n, p) => { try { window.gtag && window.gtag("event", n, p || {}); } catch (_) {} };
  const bt = (n, p) => { try { window.BoomartTrack && window.BoomartTrack.event(n, p); } catch (_) {} };
  const NOMBRE = { p: "peon", r: "torre", n: "caballo", b: "alfil", q: "reina", k: "rey" };
  const ROTULO = { q: "Reina", r: "Torre", b: "Alfil", n: "Caballo" };
  const BASE = { peon: 0.68, torre: 0.82, caballo: 0.82, alfil: 0.76, reina: 0.8, rey: 0.86 };
  const MARGEN = 1.25;                                    // sitio por encima del tablero para las fichas del fondo
  const clave = (p) => NOMBRE[p.toLowerCase()] + "_" + (p === p.toUpperCase() ? "b" : "n");

  // ---------- las cuatro casas (nombres y escudos propios) ----------
  // las cuatro casas, con los escudos del test del Sombrero
  const CASAS = {
    gryffindor: { n: "Gryffindor", e: "G" },
    hufflepuff: { n: "Hufflepuff", e: "H" },
    ravenclaw: { n: "Ravenclaw", e: "R" },
    slytherin: { n: "Slytherin", e: "S" },
  };
  function escudo(id, cls) {
    return '<img class="aj-esc ' + (cls || "") + '" src="../../assets/sombrero/escudo-' + CASAS[id].e + '.webp" alt="">';
  }

  // ---------- estado ----------
  let D = null, g = null, jugadas = [], casas = { w: "gryffindor", b: "slytherin" }, girar = true, volteado = false, elegida = null, posibles = [];
  let jugando = false, ocupado = false, s = 1, aum = 1, piezas = new Map(), partida = 0;
  let modo = "ron", nivel = 2, motor = null, pedido = 0, ocio = 0;
  const CLAVE = "bm_ajedrez_v1";
  const guarda = () => { try { localStorage.setItem(CLAVE, JSON.stringify({ casas, girar, jugadas, modo, nivel })); } catch (_) {} };
  const guardado = () => { try { const x = JSON.parse(localStorage.getItem(CLAVE)); return x && x.jugadas && x.jugadas.length && CASAS[x.casas.w] ? x : null; } catch (_) { return null; } };
  const olvida = () => { try { localStorage.removeItem(CLAVE); } catch (_) {} };

  // ---------- sonido ----------
  let sonido = true, ctx = null, gMus = null, musica = null;
  const BUF = {};
  const carga = (url) => {
    if (!ctx) return Promise.reject("sin audio");
    if (!BUF[url]) BUF[url] = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then((b) => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no)));
    return BUF[url];
  };
  function suena(nombre, vol) {
    if (!sonido || !ctx) return;
    carga(AUDIO + nombre + ".mp3").then((b) => { const x = ctx.createBufferSource(), v = ctx.createGain(); x.buffer = b; v.gain.value = vol || 0.6; x.connect(v); v.connect(ctx.destination); x.start(); }).catch(() => {});
  }
  // golpe de piedra sobre el tablero (sintetizado): un impacto grave con un chasquido
  function piedra(vol, cuando, largo) {
    if (!sonido || !ctx) return;
    const t = ctx.currentTime + (cuando || 0), dur = largo || 0.16;
    const o = ctx.createOscillator(), v = ctx.createGain();
    o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(48, t + dur);
    v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(v); v.connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
    const n = Math.floor(ctx.sampleRate * dur), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    const r = ctx.createBufferSource(), f = ctx.createBiquadFilter(), v2 = ctx.createGain();
    r.buffer = b; f.type = "bandpass"; f.frequency.value = 900; f.Q.value = 0.7; v2.gain.value = vol * 1.1;
    r.connect(f); f.connect(v2); v2.connect(ctx.destination); r.start(t);
  }
  function iniciaAudio() {
    try {
      if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (C) ctx = new C(); }
      if (!ctx) return;
      if (ctx.state === "suspended") ctx.resume();
      ["tap", "pop", "brillo", "magia", "fanfarria", "redoble", "ovacion"].forEach((n) => carga(AUDIO + n + ".mp3").catch(() => {}));
      if (!gMus) { gMus = ctx.createGain(); gMus.gain.value = 0.2; gMus.connect(ctx.destination); }
      ponMusica();
    } catch (_) {}
  }
  function ponMusica() {
    if (!ctx || !sonido || musica || !jugando) return;
    musica = "cargando";
    carga(RUTA + "musica.mp3").then((b) => {
      if (musica !== "cargando") return;
      musica = ctx.createBufferSource(); musica.buffer = b; musica.loop = true; musica.connect(gMus); musica.start();
    }).catch(() => { musica = null; });
  }
  function quitaMusica() { if (musica && musica.stop) { try { musica.stop(); } catch (_) {} } musica = null; }

  // ---------- contra Ron ----------
  const bajaMusica = () => { if (gMus && ctx) gMus.gain.setTargetAtTime(0.06, ctx.currentTime, 0.12); };
  const subeMusica = () => { if (gMus && ctx) gMus.gain.setTargetAtTime(0.2, ctx.currentTime, 0.4); };
  Rival.inicia({ ctx: () => ctx, sonido: () => sonido, alHablar: bajaMusica, alCallar: subeMusica });
  Cromos.inicia({ datos: "../datos/cromos-hp.json", arte: "../../assets/juegos/cromos/" });
  const casaDeRon = () => "gryffindor"; // Ron es de Gryffindor

  // la jugada se piensa aparte para que la pantalla no se trabe
  function piensa(n) {
    const id = ++pedido, lista = jugadas.slice();
    return new Promise((ok) => {
      const aqui = () => setTimeout(() => { const mv = IA.elige(g, n); ok(mv ? [mv.desde, mv.hasta, mv.corona || ""] : null); }, 40);
      try {
        if (!motor) motor = new Worker("ron-motor.js?v=1");
        motor.onmessage = (e) => { if (e.data.id === id) ok(e.data.mv); };
        motor.onerror = () => { motor = null; aqui(); };
        motor.postMessage({ id, jugadas: lista, nivel: n });
      } catch (_) { aqui(); }
    });
  }
  async function turnoRon() {
    const mia = partida, t0 = Date.now();
    ocupado = true; chip();
    if (Rival.hace() > 9000 && Math.random() < 0.35) Rival.dice("pensando", "pensando");
    else if (Rival.hace() > 2500) Rival.gesto("pensando");
    const r = await piensa(nivel);
    await espera(Math.max(0, 1000 - (Date.now() - t0)));
    if (mia !== partida || !jugando || !r) return;
    const mv = g.legales(r[0]).find((m) => m.hasta === r[1] && (m.corona || "") === r[2]);
    if (mv) mueve(mv);
  }
  // sin nada que celebrar, el gesto sigue el estado de la partida
  function animo() {
    const v = IA.evalua(g) * (g.turno === "b" ? 1 : -1);
    Rival.gesto(v > 180 ? "confiado" : v < -180 ? "nervioso" : "base");
  }
  function reacciona(mv) {
    const deRon = Ajedrez.color(mv.pieza) === "b", cap = (mv.captura || "").toLowerCase(), jaque = g.enJaque();
    if (deRon) {
      if (jaque) Rival.dice("jaque", "jaque");
      else if (cap === "q") Rival.dice("reina_suya", "celebra");
      else if (cap && cap !== "p") Rival.dice("como", "celebra");
      else if (cap && Math.random() < 0.6) Rival.dice("como", "picaro");
      else if (mv.enroque) Rival.dice("enroque", "confiado");
      else animo();
    } else {
      if (jaque) Rival.dice("en_jaque", "asustado");
      else if (cap === "q") Rival.dice("reina_mia", "frustrado");
      else if (mv.corona) Rival.dice("corona", "sorprendido");
      else if (cap && cap !== "p") Rival.dice("pierdo", "frustrado");
      else if (cap && Math.random() < 0.6) Rival.dice("pierdo", "sorprendido");
    }
  }
  function esperaAlgo() {
    clearTimeout(ocio);
    if (modo === "ron" && jugando) ocio = setTimeout(() => { if (jugando && !ocupado && g.turno === "w") Rival.dice("espera", "explica"); }, 30000);
  }

  // ---------- geometría ----------
  const elev = () => (D.elev * Math.PI) / 180;
  const altoBase = () => D.h / D.ppu;
  function mide() {
    const z = $("zona"), W = z.clientWidth, H = z.clientHeight;
    if (!W || !H || !D) return false;
    const anchoU = D.w / D.ppu, altoU = altoBase() + MARGEN;
    s = Math.min(W / (anchoU - 0.22), H / altoU);
    aum = s < 50 ? 1.22 : 1.06;                             // en pantallas chicas las fichas van un poco más grandes
    const t = $("tablero"), base = $("base");
    t.style.width = anchoU * s + "px"; t.style.height = altoU * s + "px";
    base.style.top = MARGEN * s + "px"; base.style.width = anchoU * s + "px"; base.style.height = altoBase() * s + "px";
    const fondo = $("fondoTab"), alto = s * Math.sin(elev());        // casillas de respaldo, con la misma geometría
    fondo.style.left = (D.w / D.ppu / 2 - 4) * s + "px"; fondo.style.width = 8 * s + "px"; fondo.style.height = 8 * alto + "px";
    fondo.style.top = (MARGEN + altoBase() / 2 - 4 * Math.sin(elev()) + D.z0 * Math.cos(elev())) * s + "px";
    fondo.style.backgroundSize = 2 * s + "px " + 2 * alto + "px";
    return true;
  }
  const vista = (sq) => { const c = sq % 8, f = sq >> 3; return volteado ? [7 - c, 7 - f] : [c, f]; };
  function centro(sq) {
    const [c, f] = vista(sq);
    return { x: (D.w / D.ppu / 2 + (-3.5 + c)) * s, y: (MARGEN + altoBase() / 2 - ((-3.5 + f) * Math.sin(elev()) - D.z0 * Math.cos(elev()))) * s, fila: f };
  }
  function casillaEn(px, py) {
    const x = px / s - D.w / D.ppu / 2, y = ((MARGEN + altoBase() / 2 - py / s) + D.z0 * Math.cos(elev())) / Math.sin(elev());
    let c = Math.floor(x + 4), f = Math.floor(y + 4);
    if (c < 0 || c > 7 || f < 0 || f > 7) return -1;
    if (volteado) { c = 7 - c; f = 7 - f; }
    return f * 8 + c;
  }

  // si la imagen del tablero no carga, se pide otra vez; si vuelve a fallar, quedan las casillas de respaldo
  $("base").addEventListener("error", () => { const b = $("base"); if (b.getAttribute("src") === b.dataset.url) b.src = b.dataset.url + "&r=1"; else b.hidden = true; });

  // ---------- fichas ----------
  const SPR = {};                                          // para saber si se tocó el dibujo de una ficha
  function cargaSprites() {
    Object.keys(D.piezas).forEach((k) => {
      const im = new Image();
      im.onload = () => { const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const x = c.getContext("2d"); x.drawImage(im, 0, 0); SPR[k] = { c: x, w: im.width, h: im.height }; };
      im.src = RUTA + "p-" + k + ".webp?v=3";
    });
  }
  function coloca(el, sq) {
    const p = centro(sq);
    el.style.left = p.x + "px"; el.style.top = p.y + "px"; el.style.zIndex = 20 - p.fila;
  }
  function viste(el, pieza) {
    const k = clave(pieza), m = D.piezas[k], img = el.querySelector("img"), sombra = el.querySelector(".aj-sombra");
    el.dataset.p = pieza;
    img.src = RUTA + "p-" + k + ".webp?v=3";
    img.style.left = m.x * s * aum + "px"; img.style.top = m.y * s * aum + "px"; img.style.width = m.w * s * aum + "px"; img.style.height = m.h * s * aum + "px";
    const w = BASE[k.slice(0, -2)] * 1.12 * D.escala * s * aum * 1.08, h = w * Math.sin(elev());
    sombra.style.width = w + "px"; sombra.style.height = h + "px"; sombra.style.left = -w / 2 + 0.09 * s + "px"; sombra.style.top = -h / 2 - 0.06 * s + "px";
  }
  function crea(pieza, sq) {
    const el = document.createElement("div");
    el.className = "aj-pieza"; el.style.transition = "none";
    el.innerHTML = '<span class="aj-sombra"></span><img alt="" draggable="false">';
    viste(el, pieza); coloca(el, sq);
    $("piezas").appendChild(el);
    requestAnimationFrame(() => { el.style.transition = ""; });
    return el;
  }
  function dibujaFichas() {
    $("piezas").textContent = ""; piezas = new Map();
    g.tablero.forEach((p, sq) => { if (p) piezas.set(sq, crea(p, sq)); });
  }
  function capturas() {
    const orden = "qrbnp", bajo = volteado ? "b" : "w";
    const comidas = { w: [], b: [] };                      // fichas que capturó cada bando
    g.historia.forEach(({ mv }) => { if (mv.captura) comidas[Ajedrez.color(mv.pieza)].push(mv.captura); });
    const pinta = (id, bando) => {
      $(id).innerHTML = comidas[bando].sort((a, b) => orden.indexOf(a.toLowerCase()) - orden.indexOf(b.toLowerCase())).map((p) => '<img src="' + RUTA + "p-" + clave(p) + '.webp" alt="">').join("");
    };
    pinta("capAbajo", bajo);
    if (modo === "ron") { pinta("capRon", "b"); $("capArriba").textContent = ""; } else pinta("capArriba", bajo === "w" ? "b" : "w");
  }
  function marca(cls, sq, ancho, alto, capa) {
    const p = centro(sq), d = document.createElement("div");
    d.className = cls;
    const w = ancho * s, h = alto * s * Math.sin(elev());
    d.style.width = w + "px"; d.style.height = h + "px"; d.style.left = p.x - w / 2 + "px"; d.style.top = p.y - h / 2 + "px";
    $(capa || "marcas").appendChild(d);
  }
  function marcas() {
    $("marcas").textContent = ""; $("puntos").textContent = "";
    piezas.forEach((el) => el.classList.remove("elegida"));
    const ult = g.historia.length && g.historia[g.historia.length - 1].mv;
    if (ult) { marca("aj-cuadro ultima", ult.desde, 0.98, 0.98); marca("aj-cuadro ultima", ult.hasta, 0.98, 0.98); }
    if (g.enJaque()) marca("aj-jaque", g.rey(g.turno), 1.25, 1.25);
    if (elegida === null) return;
    marca("aj-cuadro", elegida, 0.98, 0.98);
    piezas.get(elegida).classList.add("elegida");
    posibles.forEach((mv) => { if (mv.captura) marca("aj-punto come", mv.hasta, 0.82, 0.82, "puntos"); else marca("aj-punto", mv.hasta, 0.28, 0.28, "puntos"); });
  }
  function chip() {
    const id = casas[g.turno];
    $("turno").innerHTML = escudo(id) + (modo === "ron" ? (g.turno === "w" ? "Te toca" : "Turno de Ron") : "Turno de " + CASAS[id].n);
    $("deshacer").disabled = !jugadas.length;
  }
  function tableroDeCasa() {
    const url = RUTA + "tablero-" + casas[volteado ? "b" : "w"] + ".webp?v=3";
    const base = $("base");
    if (base.dataset.url !== url) { base.dataset.url = url; base.hidden = false; base.src = url; }
  }
  function todo() { if (!mide()) return; tableroDeCasa(); dibujaFichas(); marcas(); capturas(); if (jugando) chip(); }
  async function acomoda() {
    const quiere = modo === "amigo" && girar ? g.turno === "b" : false;
    if (quiere === volteado) return;
    const t = $("tablero");
    t.classList.add("girando"); await espera(240);
    volteado = quiere; todo();
    t.classList.remove("girando"); await espera(220);
  }
  const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
  function avisa(texto) { const a = $("aviso"); a.textContent = texto; a.classList.remove("ver"); void a.offsetWidth; a.classList.add("ver"); }

  // la ficha capturada se parte en trozos
  function rompe(el) {
    const img = el.querySelector("img"), x0 = parseFloat(el.style.left) + parseFloat(img.style.left), y0 = parseFloat(el.style.top) + parseFloat(img.style.top);
    const w = parseFloat(img.style.width), h = parseFloat(img.style.height), fx = $("efectos");
    const cortes = [[0, 0, 50, 0, 46, 34, 0, 28], [50, 0, 100, 0, 100, 32, 46, 34], [0, 28, 46, 34, 38, 62, 0, 66], [46, 34, 100, 32, 100, 58, 62, 66], [46, 34, 62, 66, 38, 62], [0, 66, 38, 62, 46, 100, 0, 100], [38, 62, 62, 66, 66, 100, 46, 100], [62, 66, 100, 58, 100, 100, 66, 100]];
    cortes.forEach((c) => {
      const t = document.createElement("div"), pts = [];
      let cx = 0, cy = 0;
      for (let i = 0; i < c.length; i += 2) { pts.push(c[i] + "% " + c[i + 1] + "%"); cx += c[i]; cy += c[i + 1]; }
      cx /= pts.length; cy /= pts.length;
      t.className = "aj-trozo";
      t.style.cssText = "left:" + x0 + "px;top:" + y0 + "px;width:" + w + "px;height:" + h + "px;background-image:url(" + img.src + ");background-size:" + w + "px " + h + "px;clip-path:polygon(" + pts.join(",") + ")";
      t.style.setProperty("--x", ((cx - 50) / 50) * s * (0.7 + Math.random() * 0.7) + "px");
      t.style.setProperty("--y", (s * (0.35 + Math.random() * 0.6) + ((cy - 50) / 100) * s * 0.3) + "px");
      t.style.setProperty("--r", (Math.random() - 0.5) * 160 + "deg");
      fx.appendChild(t); setTimeout(() => t.remove(), 950);
    });
    const bx = parseFloat(el.style.left), by = parseFloat(el.style.top);
    for (let i = 0; i < 14; i++) {
      const d = document.createElement("span"), r = s * (0.05 + Math.random() * 0.09);
      d.className = "aj-polvo";
      d.style.cssText = "width:" + r + "px;height:" + r + "px;left:" + (bx - r / 2) + "px;top:" + (by - r) + "px";
      d.style.setProperty("--x", (Math.random() - 0.5) * s * 1.3 + "px");
      d.style.setProperty("--y", (-Math.random() * s * 0.6 + s * 0.1) + "px");
      fx.appendChild(d); setTimeout(() => d.remove(), 850);
    }
    el.remove();
    piedra(0.55, 0, 0.22); piedra(0.3, 0.12); piedra(0.2, 0.22); suena("magia", 0.25);
  }

  // ---------- jugar ----------
  async function mueve(mv) {
    ocupado = true;
    const mia = partida;
    elegida = null; posibles = [];
    g.mover(mv);
    jugadas.push([mv.desde, mv.hasta, mv.corona || ""]); guarda();
    marcas();
    const el = piezas.get(mv.desde);
    piezas.delete(mv.desde);
    const comida = mv.alPaso ? mv.hasta + (Ajedrez.color(mv.pieza) === "w" ? -8 : 8) : mv.hasta;
    const victima = mv.captura ? piezas.get(comida) : null;
    if (victima) piezas.delete(comida);
    el.classList.remove("vuela"); void el.offsetWidth; el.classList.add("vuela");
    coloca(el, mv.hasta); el.style.zIndex = 40;
    suena("tap", 0.5);
    if (mv.enroque) {
      const base = mv.desde - 4, de = mv.enroque === "corto" ? base + 7 : base, a = mv.enroque === "corto" ? base + 5 : base + 3;
      const torre = piezas.get(de); piezas.delete(de); piezas.set(a, torre); coloca(torre, a);
    }
    await espera(340);
    if (mia !== partida) return;
    if (victima) rompe(victima);
    await espera(100);
    piedra(0.4, 0, 0.14);
    piezas.set(mv.hasta, el); coloca(el, mv.hasta);
    if (mv.corona) { viste(el, mv.corona); el.classList.add("nueva"); suena("brillo", 0.6); setTimeout(() => el.classList.remove("nueva"), 520); }
    capturas();
    const e = g.estado();
    marcas();
    if (e.fin) { await termina(e); return; }
    if (e.jaque) { avisa("¡Jaque!"); suena("redoble", 0.35); }
    chip();
    if (modo === "ron") {
      reacciona(mv);
      if (g.turno === "b") { await espera(victima ? 700 : 250); if (mia === partida) turnoRon(); }
      else { await espera(150); ocupado = false; esperaAlgo(); }
      return;
    }
    await espera(victima ? 800 : 420);
    if (mia !== partida) return;
    await acomoda();
    ocupado = false;
  }

  async function termina(e) {
    const mia = partida;
    ocupado = true; elegida = null; posibles = []; marcas();
    olvida(); clearTimeout(ocio);
    $("turno").textContent = e.fin === "mate" ? "Jaque mate" : e.fin === "rendicion" ? "Fin" : "Tablas";
    ga("ajedrez_fin", { motivo: e.fin, jugadas: jugadas.length, modo, nivel: modo === "ron" ? nivel : 0, ganador: e.ganador || "" });
    bt("juego_fin", { o: "ajedrez", d: { r: e.fin, modo } });
    const contra = modo === "ron";
    let titulo, texto, id = null;
    if (e.fin === "mate" || e.fin === "rendicion") {
      id = casas[e.ganador];
      titulo = contra ? (e.ganador === "w" ? "¡Le ganaste a Ron!" : "Gana Ron") : (e.fin === "mate" ? "¡Jaque mate!" : "Partida terminada");
      texto = contra ? (e.fin === "mate" ? "Jaque mate en " + Math.ceil(jugadas.length / 2) + " jugadas." : "Entregaste la partida.")
        : "Gana la casa " + CASAS[id].n + " (" + (e.ganador === "w" ? "Jugador 1" : "Jugador 2") + ").";
      if (e.fin === "mate") {
        avisa("¡Jaque mate!"); suena("redoble", 0.5);
        if (contra) { if (e.ganador === "w") Rival.dice("perdi", "derrotado"); else Rival.dice("gano", "triunfo"); }
        await espera(900);
        const rey = piezas.get(g.rey(e.ganador === "w" ? "b" : "w"));
        if (rey) { rey.classList.add("cae"); setTimeout(() => piedra(0.6, 0, 0.3), 850); }
        await espera(1600);
      } else if (contra) { Rival.dice("rendicion", "confiado"); await espera(1200); }
    } else {
      titulo = "Tablas";
      texto = { ahogado: "Rey ahogado: no queda ninguna jugada.", material: "No queda material para dar mate.", cincuenta: "Cincuenta jugadas sin capturas ni peones.", repeticion: "La misma posición se repitió tres veces." }[e.fin];
      if (contra) Rival.dice("tablas", "base");
    }
    if (mia !== partida) return;
    let premio = "";
    if (contra && e.ganador === "w") {
      try {
        const p = await Cromos.otorga(nivel);
        premio = Cromos.html(p.cromo, p.marco) + '<p class="aj-gana">' + (p.nuevo ? "¡Cromo nuevo!" : p.mejora ? "¡Tu cromo subió de nivel!" : "Cromo repetido") + " (" + p.total + " de " + p.de + ")</p>";
        Rival.gesto("felicita");
      } catch (_) {}
    }
    if (mia !== partida) return;
    if (id && !(contra && e.ganador === "b")) suena("fanfarria", 0.6); else suena("pop", 0.6);
    dialogo((premio || (id ? escudo(id, "aj-escudo") : "")) + "<h2>" + titulo + "</h2><p>" + texto + "</p>" +
      '<button type="button" class="j-boton" data-a="revancha">Revancha</button><button type="button" class="aj-enlace" data-a="salir">Volver al inicio</button>' +
      (premio ? '<a class="aj-enlace" href="../album/?src=ajedrez">Ver mi álbum de cromos</a>' : "") +
      '<a class="aj-producto" href="../../producto/ajedrez-de-hogwarts-4-casas/?src=ajedrez">♟ ¿Quieres un ajedrez de verdad? Lo fabricamos en BoomArt →</a>',
      { revancha: () => empieza(), salir: () => portada() });
  }

  function dialogo(html, acciones) {
    const d = $("dialogo");
    d.innerHTML = html; $("velo").classList.remove("aj-oculto");
    d.querySelectorAll("[data-a]").forEach((b) => b.addEventListener("click", () => { $("velo").classList.add("aj-oculto"); acciones[b.dataset.a] && acciones[b.dataset.a](b.dataset.v); }));
  }
  function pideCorona(opciones) {
    const bando = Ajedrez.color(opciones[0].pieza);
    dialogo('<h2>¡Coronación!</h2><p>Elige en qué se convierte tu peón.</p><div class="aj-corona">' + "QRBN".split("").map((x) => {
      const p = bando === "w" ? x : x.toLowerCase();
      return '<button type="button" data-a="elige" data-v="' + p + '"><img src="' + RUTA + "p-" + clave(p) + '.webp" alt="">' + ROTULO[x.toLowerCase()] + "</button>";
    }).join("") + "</div>", { elige: (p) => mueve(opciones.find((m) => m.corona === p)) });
  }

  function tocaEn(ev) {
    if (!jugando || ocupado) return;
    esperaAlgo();
    const r = $("tablero").getBoundingClientRect(), px = ev.clientX - r.left, py = ev.clientY - r.top, sq = casillaEn(px, py);
    // ¿se tocó el dibujo de alguna ficha? (las altas tapan la casilla de atrás)
    let tocada = null, delante = 99;
    piezas.forEach((el, x) => {
      const m = D.piezas[clave(el.dataset.p)], spr = SPR[clave(el.dataset.p)];
      if (!spr) return;
      const u = (px - (parseFloat(el.style.left) + m.x * s * aum)) / (m.w * s * aum), v = (py - (parseFloat(el.style.top) + m.y * s * aum)) / (m.h * s * aum);
      if (u < 0 || u >= 1 || v < 0 || v >= 1) return;
      const fila = vista(x)[1];
      if (fila < delante && spr.c.getImageData(Math.floor(u * spr.w), Math.floor(v * spr.h), 1, 1).data[3] > 90) { tocada = x; delante = fila; }
    });
    // manda la casilla tocada; el dibujo de una ficha alta solo cuenta si esa casilla no sirve
    const mia = (x) => x !== null && x >= 0 && Ajedrez.color(g.tablero[x]) === g.turno;
    if (elegida !== null) {
      const vale = (x) => posibles.some((m) => m.hasta === x);
      const meta = vale(sq) ? sq : !mia(sq) && vale(tocada) ? tocada : null;
      if (meta !== null) {
        const ops = posibles.filter((m) => m.hasta === meta);
        if (ops.length > 1) pideCorona(ops); else mueve(ops[0]);
        return;
      }
    }
    const nueva = mia(sq) ? sq : mia(tocada) ? tocada : null;
    elegida = nueva === elegida ? null : nueva;
    posibles = elegida === null ? [] : g.legales(elegida);
    if (elegida !== null) suena("tap", 0.35);
    marcas();
  }

  // ---------- pantalla completa al jugar ----------
  const stage = () => $("stage");
  function ajusta() {
    const v = window.visualViewport;
    if (!jugando) {                                        // portada: que quepa bajo la cabecera del sitio
      const cab = document.querySelector(".site-header"), alto = window.innerHeight - (cab ? cab.offsetHeight : 64);
      stage().style.height = Math.max(440, alto) + "px"; stage().style.top = "";
      return;
    }
    stage().style.height = (v ? v.height : window.innerHeight) + "px";
    stage().style.top = (v ? v.offsetTop : 0) + "px";
  }
  function modoJuego(si) {
    jugando = si;
    document.documentElement.classList.toggle("aj-jugando", si);
    stage().classList.toggle("jugando", si);
    ["top", "acciones"].forEach((id) => $(id).classList.toggle("aj-oculto", !si));
    const ron = modo === "ron";
    $("rival").classList.toggle("aj-oculto", !(si && ron));
    $("capArriba").classList.toggle("aj-oculto", si && ron);
    $("girar").classList.toggle("aj-oculto", ron);
    $("pista").classList.toggle("aj-oculto", !ron);
    $("portada").classList.toggle("aj-oculto", si);
    if (!si) quitaMusica();
    window.scrollTo(0, 0); ajusta();
  }
  function arranca(lista) {
    partida++; pedido++; ocupado = false; elegida = null; posibles = []; volteado = false;
    clearTimeout(ocio); Rival.calla();
    g = Ajedrez.nuevo(); jugadas = [];
    (lista || []).forEach(([d, h, c]) => { const mv = g.legales(d).find((m) => m.hasta === h && (m.corona || "") === c); if (mv) { g.mover(mv); jugadas.push([d, h, c]); } });
    if (modo === "ron") { casas.b = casaDeRon(); Rival.precarga(); Rival.gesto("base"); }
    volteado = modo === "amigo" && girar && g.turno === "b";
    $("velo").classList.add("aj-oculto");
    modoJuego(true); iniciaAudio(); todo(); ajusta(); todo();
    requestAnimationFrame(() => { todo(); ponMusica(); });
    if (modo === "ron") { if (g.turno === "b") turnoRon(); else esperaAlgo(); }
  }
  function empieza() {
    arranca([]); guarda();
    suena("magia", 0.5); avisa("¡A jugar!");
    if (modo === "ron") Rival.dice("saludo", "explica");
    ga("ajedrez_inicio", { casa1: casas.w, casa2: casas.b, modo, nivel: modo === "ron" ? nivel : 0 });
    bt("juego_inicio", { o: "ajedrez", d: { modo } });
  }
  function portada() {
    partida++; pedido++; ocupado = false; elegida = null; posibles = [];
    clearTimeout(ocio); Rival.calla();
    $("velo").classList.add("aj-oculto");
    modoJuego(false);
    g = Ajedrez.nuevo(); volteado = false;
    $("capArriba").textContent = ""; $("capAbajo").textContent = ""; $("capRon").textContent = "";
    $("continuar").classList.toggle("aj-oculto", !guardado());
    elige();
    todo();
  }
  function elige() {
    const ron = modo === "ron";
    $("portadaRon").classList.toggle("aj-oculto", !ron);
    if (ron) casas.b = casaDeRon();
    else if (casas.b === casas.w) casas.b = casas.w === "slytherin" ? "gryffindor" : "slytherin";
    $("tituloW").textContent = ron ? "Tu casa" : "Jugador 1 · piezas claras";
    $("filaB").classList.toggle("aj-oculto", ron);
    $("filaNivel").classList.toggle("aj-oculto", !ron);
    document.querySelectorAll(".aj-modo").forEach((b) => b.setAttribute("aria-pressed", b.dataset.modo === modo));
    document.querySelectorAll(".aj-nivel").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.nivel === nivel));
    ["w", "b"].forEach((bando) => {
      const cont = $(bando === "w" ? "casasW" : "casasB"), otro = casas[bando === "w" ? "b" : "w"];
      cont.innerHTML = Object.keys(CASAS).map((id) => '<button type="button" class="aj-casa" data-id="' + id + '" aria-pressed="' + (casas[bando] === id) + '"' + (!ron && otro === id ? " disabled" : "") + ">" + escudo(id) + CASAS[id].n + "</button>").join("");
      cont.querySelectorAll(".aj-casa").forEach((b) => b.addEventListener("click", () => { casas[bando] = b.dataset.id; iniciaAudio(); suena("tap", 0.4); elige(); if (D) tableroDeCasa(); }));
    });
  }
  document.querySelectorAll(".aj-modo").forEach((b) => b.addEventListener("click", () => { modo = b.dataset.modo; iniciaAudio(); suena("tap", 0.4); elige(); if (D) tableroDeCasa(); }));
  document.querySelectorAll(".aj-nivel").forEach((b) => b.addEventListener("click", () => { nivel = +b.dataset.nivel; iniciaAudio(); suena("tap", 0.4); elige(); }));
  $("pista").addEventListener("click", async () => {
    if (ocupado || !jugando || g.turno !== "w") return;
    const mia = partida;
    ocupado = true; elegida = null; posibles = []; marcas(); esperaAlgo();
    Rival.gesto("pensando");
    const r = await piensa(2);
    if (mia !== partida) return;
    ocupado = false;
    if (!r) return;
    marca("aj-cuadro pista", r[0], 0.98, 0.98); marca("aj-cuadro pista", r[1], 0.98, 0.98);
    Rival.dice("pista", "explica");
  });

  // ---------- preludio: Ron presenta el duelo antes de que aparezca el tablero ----------
  const PRELUDIO = [
    { t: "¡Al fin llegas! Te estaba esperando. ¿Te crees bueno en el ajedrez?", g: "confiado", dur: 4.8 },
    { t: "Elige tu casa y enfréntate a mí. Tengo tres niveles, y el último es mi mejor día.", g: "explica", dur: 6.4, ver: "casas" },
    { t: "Si me ganas, te llevas un cromo para tu álbum: bronce, plata u oro. ¿Aceptas el reto?", g: "picaro", dur: 6.5, ver: "premio" },
  ];
  let paso = -1, reloj = 0, vozIntro = null;
  function callaIntro() {
    clearTimeout(reloj);
    if (vozIntro) { vozIntro.onended = null; try { vozIntro.stop(); } catch (_) {} vozIntro = null; }
  }
  function dicePaso(n) {
    callaIntro(); paso = n;
    const f = PRELUDIO[n], ultimo = n === PRELUDIO.length - 1, ron = $("introRon");
    ron.src = RUTA + "ron/ron-" + f.g + ".webp";
    ron.classList.remove("cambia"); void ron.offsetWidth; ron.classList.add("cambia");
    $("introTitulo").classList.add("aj-oculto");
    $("introDice").textContent = f.t;
    $("introCasas").classList.toggle("aj-oculto", f.ver !== "casas");
    $("introPremio").classList.toggle("aj-oculto", f.ver !== "premio");
    document.querySelectorAll("#introPuntos i").forEach((p, i) => p.classList.toggle("ya", i <= n));
    $("introBoton").textContent = ultimo ? "¡Acepto el reto!" : "Siguiente ›";
    const sigue = (ms) => { if (ultimo) return; clearTimeout(reloj); reloj = setTimeout(() => dicePaso(n + 1), ms); };
    if (!sonido || !ctx) { sigue(f.dur * 1000 + 600); return; }
    sigue(f.dur * 1000 + 3500);                              // por si la voz no llega a sonar
    carga(RUTA + "voz/intro-" + (n + 1) + ".mp3?v=1").then((b) => {
      if (paso !== n || !sonido) return;
      vozIntro = ctx.createBufferSource(); vozIntro.buffer = b; vozIntro.connect(ctx.destination);
      vozIntro.onended = () => { vozIntro = null; sigue(700); };
      sigue(b.duration * 1000 + 3500);
      vozIntro.start();
    }).catch(() => {});
  }
  function cierraIntro(accion) {
    callaIntro(); paso = -2;
    const el = $("intro");
    el.classList.add("sale");
    document.documentElement.classList.remove("aj-intro-on");
    setTimeout(() => el.classList.add("aj-oculto"), 360);
    ajusta();
    ga("ajedrez_preludio", { accion });
  }
  function preparaIntro() {
    $("introCasas").innerHTML = Object.keys(CASAS).map((id) => escudo(id)).join("");
    Cromos.datos().then((l) => {
      $("introPremio").innerHTML = [["Bronce", "Aprendiz", l[18]], ["Plata", "Prefecto", l[1]], ["Oro", "Su mejor día", l[10]]]
        .map(([metal, nivelRon, c], i) => "<div>" + Cromos.html(c, i + 1) + "<b>" + metal + "<small>" + nivelRon + "</small></b></div>").join("");
    }).catch(() => {});
    Rival.precarga();
  }
  $("introBoton").addEventListener("click", () => {
    iniciaAudio();
    if (paso === -1) { suena("magia", 0.45); dicePaso(0); }
    else if (paso >= 0 && paso < PRELUDIO.length - 1) { suena("tap", 0.4); dicePaso(paso + 1); }
    else if (paso >= 0) { suena("pop", 0.6); cierraIntro("reto"); }
  });
  $("saltar").addEventListener("click", () => { iniciaAudio(); suena("tap", 0.4); cierraIntro("saltar"); });
  document.documentElement.classList.add("aj-intro-on");
  preparaIntro();

  $("empezar").addEventListener("click", empieza);
  $("continuar").addEventListener("click", () => { const x = guardado(); if (!x) return; casas = x.casas; girar = x.girar; modo = x.modo || "amigo"; nivel = x.nivel || 2; $("girar").setAttribute("aria-pressed", girar); arranca(x.jugadas); });
  $("tablero").addEventListener("click", tocaEn);
  $("salir").addEventListener("click", () => { suena("tap", 0.5); portada(); });
  $("sonido").addEventListener("click", () => {
    sonido = !sonido; $("sonido").textContent = sonido ? "🔊" : "🔇";
    if (sonido) ponMusica(); else { quitaMusica(); Rival.calla(); }
  });
  $("girar").addEventListener("click", async () => {
    if (ocupado) return;
    girar = !girar; $("girar").setAttribute("aria-pressed", girar); guarda();
    ocupado = true; await acomoda(); ocupado = false;
  });
  $("deshacer").addEventListener("click", async () => {
    if (ocupado || !jugadas.length) return;
    ocupado = true; elegida = null; posibles = [];
    // contra Ron se deshacen su jugada y la tuya
    for (let k = modo === "ron" && g.turno === "w" && jugadas.length > 1 ? 2 : 1; k > 0; k--) { g.deshacer(); jugadas.pop(); }
    guarda(); suena("pop", 0.5);
    todo(); await acomoda(); ocupado = false;
    if (modo === "ron") { Rival.dice("deshacer", "sorprendido"); esperaAlgo(); }
  });
  $("rendirse").addEventListener("click", () => {
    if (ocupado) return;
    dialogo("<h2>¿Te rindes?</h2><p>La casa " + CASAS[casas[g.turno]].n + " entrega la partida.</p>" +
      '<button type="button" class="j-boton" data-a="si">Sí, me rindo</button><button type="button" class="aj-enlace" data-a="no">Seguir jugando</button>',
      { si: () => termina({ fin: "rendicion", ganador: modo === "ron" ? "b" : g.turno === "w" ? "b" : "w" }) });
  });
  let tAjuste = 0;
  const alCambiar = () => { clearTimeout(tAjuste); tAjuste = setTimeout(() => { ajusta(); if (g) todo(); }, 120); };
  window.addEventListener("resize", alCambiar);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", alCambiar);

  fetch(RUTA + "datos.json?v=3").then((r) => r.json()).then((d) => { D = d; cargaSprites(); portada(); });
})();
