/* El ajedrez de las cuatro casas: pantalla, fichas, animaciones y sonido. Las reglas están en reglas.js.
   En las clases de la escuela (aprender/) el mismo tablero sirve de pizarra: lo dirige escuela.js con window.Mesa. */
(function () {
  "use strict";
  const RAIZ = document.documentElement.dataset.raiz || "../../", ESCUELA = "escuela" in document.documentElement.dataset;
  const RUTA = RAIZ + "assets/juegos/ajedrez/", AUDIO = RAIZ + "assets/sombrero/audio/";
  const $ = (id) => document.getElementById(id);
  const al = (id, evento, fn) => { const e = $(id); if (e) e.addEventListener(evento, fn); };      // en las clases faltan algunos botones
  const oculta = (id, si) => { const e = $(id); if (e) e.classList.toggle("aj-oculto", si); };
  const ga = (n, p) => { try { window.gtag && window.gtag("event", n, p || {}); } catch (_) {} };
  const bt = (n, p) => { try { window.BoomartTrack && window.BoomartTrack.event(n, p); } catch (_) {} };
  const NOMBRE = { p: "peon", r: "torre", n: "caballo", b: "alfil", q: "reina", k: "rey" };
  const ROTULO = { q: "Reina", r: "Torre", b: "Alfil", n: "Caballo" };
  const LETRA = { p: "", r: "T", n: "C", b: "A", q: "D", k: "R" };     // notación en español
  const VALOR = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  // cada ficha tiene dos dibujos: f = de frente (el rival te mira) y e = de espaldas (las tuyas miran al rival)
  // medidas en casillas: ficha-lado = [x, y, ancho, alto] desde el centro de su base
  const FICHA = {"peon-f":[-0.4735,-0.7293,0.9149,1.0141],"peon-e":[-0.4758,-0.8483,0.9149,1.185],"torre-f":[-0.5049,-1.0734,0.9921,1.3834],"torre-e":[-0.5046,-1.1519,0.9866,1.4826],"caballo-f":[-0.4731,-1.4726,1.0086,1.681],"caballo-e":[-0.4535,-1.1378,1.1023,1.5157],"alfil-f":[-0.4588,-1.0819,1.0747,1.3944],"alfil-e":[-0.6146,-1.1962,1.0692,1.5046],"reina-f":[-0.4939,-1.0978,0.9866,1.433],"reina-e":[-0.4905,-1.1643,0.981,1.4936],"rey-f":[-0.496,-1.2461,0.9921,1.5763],"rey-e":[-0.4944,-1.1075,0.9866,1.4385]};
  const TALLA = { peon: 1.02, torre: 0.97, caballo: 0.94, alfil: 0.94, reina: 0.96, rey: 0.99 };
  const TAB = { q: 0.017045, ay: 1.01136, w: 9.1591, h: 8.5758, oy: 7.5564 };   // proyección del tablero (ligera perspectiva)
  const MESA = { w: 19.4773, h: 11.3295, top: 8.0887 };
  const quieto = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const conRon = () => modo === "ron" || modo === "clase";       // Ron está del otro lado de la mesa
  const nombre = (p) => NOMBRE[p.toLowerCase()];
  const bandoDe = (p) => (p === p.toUpperCase() ? "w" : "b");
  const CONSULTA = new URLSearchParams(location.search);
  // ---------- aspecto: tablero y estilo de fichas (los dibujos están en aspecto.js) ----------
  const CLAVE_FICHAS = "bm_ajedrez_fichas", CLAVE_TABLERO = "bm_ajedrez_tablero";
  let estilo = Math.min(window.innerWidth, window.innerHeight) < 600 ? "magicas2d" : "magicas", tablero = "casa";     // en celular empiezan las planas; en computadora, las mágicas
  try { const x = localStorage.getItem(CLAVE_FICHAS), t = localStorage.getItem(CLAVE_TABLERO); if (Aspecto.ESTILOS[x]) estilo = x; if (Aspecto.TABLEROS[t]) tablero = t; } catch (_) {}
  const plana = () => estilo !== "magicas";
  const dibujo = (p, lado) => plana() ? Aspecto.ficha(estilo, p, casas[bandoDe(p)]) : RUTA + "fichas/" + casas[bandoDe(p)] + "-" + nombre(p) + "-" + (bandoDe(p) === "w" ? "b" : "n") + "-" + (lado || "f") + ".webp?v=1";
  const ladoDe = (p) => (bandoDe(p) === (volteado ? "b" : "w") ? "e" : "f");
  // lo que se cuenta de cada personaje al tocarlo
  const PERSONAJE = {
    p: ["Peón", "Avanza de frente y captura en diagonal."], r: ["Torre", "Avanza recto: de frente o de lado."], n: ["Caballo", "Salta en forma de L sobre las demás."],
    b: ["Alfil", "Se desliza en diagonal."], q: ["Reina", "La más poderosa: va en cualquier dirección."], k: ["Rey", "Un paso a cualquier lado. ¡Protégelo!"],
  };

  // ---------- las cuatro casas (nombres y escudos propios) ----------
  // las cuatro casas, con los escudos del test del Sombrero
  const CASAS = {
    gryffindor: { n: "Gryffindor", e: "G" },
    hufflepuff: { n: "Hufflepuff", e: "H" },
    ravenclaw: { n: "Ravenclaw", e: "R" },
    slytherin: { n: "Slytherin", e: "S" },
  };
  function escudo(id, cls) {
    return '<img class="aj-esc ' + (cls || "") + '" src="' + RAIZ + 'assets/sombrero/escudo-' + CASAS[id].e + '.webp" alt="">';
  }

  // ---------- estado ----------
  let g = null, jugadas = [], notas = [], casas = { w: "gryffindor", b: "slytherin" }, girar = true, volteado = false, elegida = null, posibles = [];
  let jugando = false, ocupado = false, s = 1, ancha = false, echado = false, piezas = new Map(), partida = 0;
  let modo = ESCUELA ? "clase" : "ron", online = null, menu = true, nivel = 2, motor = null, pedido = 0, ocio = 0;
  let clase = null, extra = null, oros = new Set();         // solo en las clases: quién dirige, flechas y casillas marcadas, snitches por atrapar
  const CLAVE = "bm_ajedrez_v1";
  const guarda = () => { if (modo === "online") return; try { localStorage.setItem(CLAVE, JSON.stringify({ casas, girar, jugadas, modo, nivel })); } catch (_) {} };
  const guardado = () => { try { const x = JSON.parse(localStorage.getItem(CLAVE)); return x && x.jugadas && x.jugadas.length && CASAS[x.casas.w] ? x : null; } catch (_) { return null; } };
  const olvida = () => { if (modo === "online") return; try { localStorage.removeItem(CLAVE); } catch (_) {} };

  // ---------- sonido ----------
  // dos controles: la voz de Ron y, aparte, los efectos con la música
  const CLAVE_EFECTOS = "bm_ajedrez_efectos", CLAVE_VOZ = "bm_ajedrez_voz", prendido = (k) => { try { return localStorage.getItem(k) !== "0"; } catch (_) { return true; } };
  let sonido = prendido(CLAVE_EFECTOS), voz = prendido(CLAVE_VOZ), ctx = null, gMus = null, musica = null;
  const BUF = {};
  const carga = (url) => {
    if (!ctx) return Promise.reject("sin audio");
    if (!BUF[url]) BUF[url] = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then((b) => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no)));
    return BUF[url];
  };
  const efecto = (n) => RUTA + "efectos/" + n + ".mp3?v=1";          // los emojis y las capturas
  function suena(nombre, vol, url) {
    if (!sonido || !ctx) return;
    carga(url || AUDIO + nombre + ".mp3").then((b) => { const x = ctx.createBufferSource(), v = ctx.createGain(); x.buffer = b; v.gain.value = vol || 0.6; x.connect(v); v.connect(ctx.destination); x.start(); }).catch(() => {});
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
      ["cap_peon", "cap_pieza", "cap_reina"].forEach((n) => carga(efecto(n)).catch(() => {}));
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
  Rival.inicia({ ctx: () => ctx, sonido: () => voz, alHablar: bajaMusica, alCallar: subeMusica });
  Cromos.inicia({ datos: RAIZ + "juegos/datos/cromos-hp.json", arte: RAIZ + "assets/juegos/cromos/" });
  const casaDeRon = () => "gryffindor"; // Ron es de Gryffindor

  // la jugada se piensa aparte para que la pantalla no se trabe
  function piensa(n) {
    const id = ++pedido, hechas = jugadas.slice();
    return new Promise((ok) => {
      const aqui = () => setTimeout(() => { const mv = IA.elige(g, n); ok(mv ? [mv.desde, mv.hasta, mv.corona || ""] : null); }, 40);
      try {
        if (!motor) motor = new Worker("ron-motor.js?v=3");
        motor.onmessage = (e) => { if (e.data.id === id) ok(e.data.mv); };
        motor.onerror = () => { motor = null; aqui(); };
        motor.postMessage({ id, jugadas: hechas, nivel: n });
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
  // proy: (columna, fila) del tablero, de 0 a 8, a la posición en el dibujo; k = tamaño según la distancia
  function proy(u, v) {
    const k = 1 / (1 + TAB.q * v);
    return { x: ((u - 4) * k + TAB.w / 2) * s, y: (TAB.oy - TAB.ay * v * k) * s, k };
  }
  const pon = (el, x, y, w, h) => { el.style.left = x + "px"; el.style.top = y + "px"; el.style.width = w + "px"; el.style.height = h + "px"; };
  const limita = (x, a, b) => Math.max(a, Math.min(b, x));
  function mide() {
    const st = $("stage"), W = st.clientWidth, H = st.clientHeight, ron = conRon(), red = modo === "online", aula = modo === "clase";
    if (!W || !H) return false;
    echado = red && jugando && H <= 520 && W > H * 1.35 && deVertical() === giro;   // celular echado: el tablero ocupa todo el alto y lo demás va a los costados
    ancha = echado || (W >= 900 && W > H * 1.15);
    st.classList.toggle("ancha", ancha); st.classList.toggle("echado", echado);
    st.style.setProperty("--u", limita(H / 660, 1, 1.45).toFixed(3));   // en pantallas grandes, letras y botones crecen
    if (!jugando) { Sala.encuadra({ W, H, partida: false }); return true; }
    ["capRon", "capArriba", "capAbajo", "acciones", "lista", "ficha"].forEach((id) => { $(id).style.cssText = ""; });
    const seguro = parseFloat(getComputedStyle($("acciones")).bottom) || 10;
    const barra = $("top").offsetHeight || 50, abajo = echado ? 8 : ancha ? 14 : $("acciones").offsetHeight + seguro + (aula ? 12 : red ? 64 : 40);
    const borde = MESA.top - TAB.oy;                        // lo que la mesa asoma por detrás del tablero
    const aire = echado ? limita(H * 0.07, 18, 34) : ancha ? limita(H * (aula ? 0.25 : ron ? 0.215 : 0.16), 84, 290) : barra + (aula ? limita(H * 0.2, 104, 200) : ron ? limita(H * 0.12, 66, 150) : red ? 60 : 40);
    s = Math.min((W + (echado ? -310 : ancha ? -40 : 8)) / TAB.w, (H - abajo - aire) / (TAB.h + (echado ? 0 : borde)));
    const anchoT = TAB.w * s, altoT = TAB.h * s, x0 = (W - anchoT) / 2;
    let y0 = H - abajo - altoT;
    if (!ancha && !ron) y0 = Math.min(y0, Math.max(aire + (red ? 0 : borde * s), (barra + H - abajo - altoT) / 2 + 20));
    if (red && !ancha) {                                   // el sitio libre va arriba, para Ron comentarista
      const libre = H - abajo - altoT - barra - 60, franja = limita(libre, 0, 80);
      y0 = barra + 60 + franja + Math.max(0, libre - franja) / 2;
    }
    pon($("zona"), x0, y0, anchoT, altoT);
    const e = ancha ? s : s * 1.42, orilla = y0 - borde * s;
    pon($("mesa"), W / 2 - (MESA.w * e) / 2, orilla, MESA.w * e, MESA.h * e);
    Sala.encuadra({ W, H, partida: true, ancha, solo: ron, mesa: orilla });
    if (ron) {
      // Ron está de pie detrás de la mesa: su cintura queda tapada por el borde
      const libre = orilla - (ancha ? 4 : barra - 6), alto = Math.min(libre / 0.6, ancha ? 460 : W * 0.86, 470), an = (alto * 460) / 609;
      const x = ancha ? W / 2 - an * 0.47 : W * (aula ? 0.2 : 0.255) - an * 0.45, ve = Math.min(libre, alto * 0.9);
      pon($("ronCaja"), x, orilla - ve - alto * 0.035, an, alto);
      const h = $("habla"), hx = ancha ? W / 2 + an * 0.47 : W * (aula ? 0.4 : 0.5);
      h.style.left = hx + "px"; h.style.top = (ancha ? 16 : barra + 4) + "px"; h.style.width = (ancha ? Math.min(limita(W * 0.25, 320, 480), W - hx - 170) : W - hx - 8) + "px";
      if (aula) Rival.cabe(orilla - (ancha ? 16 : barra + 4) - 6);
    }
    acomodaLados(W, H, x0, y0, anchoT, altoT, ron, barra);
    if (red) online.sitio({ ancha, echado, orilla: echado ? ["Left", "Right"].map((l) => parseFloat(getComputedStyle($("top"))["padding" + l]) || 10) : null, W, H, x0, y0, anchoT, altoT, barra });
    const f = $("fondoTab"), [, claro, oscuro, orla] = tablero === "casa" ? ["", "#d9dcdf", "#4d4a55", "#26222c"] : Aspecto.TABLEROS[tablero];   // tableros lisos, y respaldo si la imagen no carga
    f.innerHTML = '<rect x="0" y="0" width="100%" height="100%" rx="6" fill="' + orla + '"/>' + Array.from({ length: 64 }, (_, i) => '<polygon points="' + esquinas(i % 8, i >> 3, 0) + '" fill="' + ((i % 8 + (i >> 3)) % 2 ? claro : oscuro) + '"/>').join("");
    return true;
  }
  // lo que va alrededor del tablero: fichas capturadas, jugadas y botones
  function acomodaLados(W, H, x0, y0, anchoT, altoT, ron, barra) {
    const arriba = $(ron ? "capRon" : "capArriba"), ab = $("capAbajo"), ac = $("acciones"), li = $("lista"), fi = $("ficha");
    if (echado) return;                                    // lo acomoda online.js
    if (ancha) {
      const an = Math.min(limita(W * 0.15, 200, 300), x0 - 34), izq = x0 - an - 14, der = x0 + anchoT + 14, y = y0 + altoT * 0.1, alto = altoT * 0.42;
      if (an < 90) { li.style.display = "none"; } else li.style.display = "";
      arriba.style.left = izq + an * 0.27 + "px"; arriba.style.top = y + "px"; arriba.style.width = an * 0.73 + "px";
      ab.style.left = der + "px"; ab.style.top = y + "px"; ab.style.width = an + "px";
      li.style.left = izq - 6 + "px"; li.style.width = an + "px";
      if (modo === "clase") { li.style.maxHeight = altoT * 0.8 + "px"; li.style.bottom = "22px"; }
      else { li.style.height = altoT * 0.42 + "px"; li.style.top = H - 22 - altoT * 0.42 + "px"; }
      ac.style.left = der + 4 + "px"; ac.style.width = Math.min(an, limita(W * 0.125, 170, 240)) + "px"; ac.style.top = H - 22 - ac.offsetHeight + "px"; ac.style.bottom = "auto";
      fi.style.left = der + "px"; fi.style.width = Math.min(an, limita(W * 0.125, 170, 240) + 8) + "px"; fi.style.bottom = 22 + ac.offsetHeight + 12 + "px";
      return;
    }
    if (ron) { arriba.style.left = W * 0.5 - 2 + "px"; arriba.style.width = W * 0.5 + "px"; arriba.style.top = y0 - (MESA.top - TAB.oy) * s - 32 + "px"; }
    else { arriba.style.left = "0"; arriba.style.width = "100%"; arriba.style.top = Math.max(barra + 2, y0 - (MESA.top - TAB.oy) * s - 38) + "px"; }
    ab.style.left = "0"; ab.style.width = "100%"; ab.style.top = y0 + altoT + 2 + "px";
    fi.style.left = fi.style.right = "8px"; fi.style.top = y0 + altoT + 1 + "px";
  }
  const vista = (sq) => { const c = sq % 8, f = sq >> 3; return volteado ? [7 - c, 7 - f] : [c, f]; };
  function centro(sq) { const [c, f] = vista(sq), p = proy(c + 0.5, f + 0.5); return { x: p.x, y: p.y + 0.06 * s, k: p.k, fila: f }; }
  function esquinas(c, f, m) {
    return [[c + m, f + m], [c + 1 - m, f + m], [c + 1 - m, f + 1 - m], [c + m, f + 1 - m]].map(([a, b]) => { const p = proy(a, b); return p.x.toFixed(1) + "," + p.y.toFixed(1); }).join(" ");
  }
  function casillaEn(px, py) {
    const t = (TAB.oy - py / s) / TAB.ay, v = t / (1 - TAB.q * t), u = (px / s - TAB.w / 2) * (1 + TAB.q * v) + 4;
    let c = Math.floor(u), f = Math.floor(v);
    if (c < 0 || c > 7 || f < 0 || f > 7) return -1;
    if (volteado) { c = 7 - c; f = 7 - f; }
    return f * 8 + c;
  }

  // si la imagen del tablero no carga, se pide otra vez; si vuelve a fallar, quedan las casillas de respaldo
  $("base").addEventListener("load", () => { if (tablero === "casa") $("fondoTab").style.display = "none"; });
  $("base").addEventListener("error", () => { const b = $("base"); if (tablero !== "casa") return; if (b.getAttribute("src") === b.dataset.url) b.src = b.dataset.url + "&r=1"; else { b.hidden = true; $("fondoTab").style.display = ""; } });

  // ---------- fichas ----------
  const SPR = {};                                          // para saber si se tocó el dibujo de una ficha
  function cargaSprites() {
    const dos = modo === "amigo";                          // con un amigo el tablero gira: hacen falta los dos lados
    "PRNBQKprnbqk".split("").flatMap((p) => (dos ? [dibujo(p, "f"), dibujo(p, "e")] : [dibujo(p, ladoDe(p))])).forEach((url) => {
      if (SPR[url]) return;
      SPR[url] = { c: null };
      const im = new Image();
      im.onload = () => { const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(im, 0, 0); SPR[url] = { c: x, w: im.width, h: im.height }; };
      im.src = url;
    });
  }
  function situa(el, x, y, k) { el._x = x; el._y = y; el._k = k; el.style.transform = "translate3d(" + x.toFixed(1) + "px," + y.toFixed(1) + "px,0) scale(" + k.toFixed(4) + ")"; }
  function coloca(el, sq) { const p = centro(sq); situa(el, p.x, p.y, p.k); el.style.zIndex = 20 - p.fila; }
  function viste(el, pieza) {
    const n = nombre(pieza), lado = ladoDe(pieza), lisa = plana(), e = lisa ? s : TALLA[n] * s, m = lisa ? [-0.5, -0.62, 1, 1] : FICHA[n + "-" + lado], img = el.querySelector("img"), sombra = el.querySelector(".aj-sombra");
    el.dataset.p = pieza; el._url = dibujo(pieza, lado); img.src = el._url;
    el._m = [m[0] * e, m[1] * e, m[2] * e, m[3] * e];
    pon(img, el._m[0], el._m[1], el._m[2], el._m[3]);
    const w = (lisa ? 0.8 : 0.96) * e, h = w * (lisa ? 0.26 : 0.5);
    pon(sombra, -w / 2 + (lisa ? 0.02 : 0.07) * s, -h / 2 + (lisa ? 0.27 : 0.02) * s, w, h);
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
  // cambia el dibujo de las fichas sin tocar la partida (también si una va en el aire)
  function botonFichas() {
    const b = $("fichas"), t = "Cambiar tablero y fichas";
    stage().classList.toggle("clasicas", plana()); stage().classList.toggle("liso", tablero !== "casa");
    b.setAttribute("aria-label", t); b.title = t;
  }
  function cambiaFichas(nuevo) {
    estilo = nuevo;
    try { localStorage.setItem(CLAVE_FICHAS, estilo); } catch (_) {}
    botonFichas(); iniciaAudio(); suena("brillo", 0.4);
    if (g && jugando) {
      cargaSprites();
      document.querySelectorAll("#piezas .aj-pieza").forEach((el) => viste(el, el.dataset.p));
      if (modo !== "clase") capturas();
      if (elegida !== null) presenta(elegida);
    }
    ga("ajedrez_fichas", { tipo: estilo });
  }
  function cambiaTablero(nuevo) {
    tablero = nuevo;
    try { localStorage.setItem(CLAVE_TABLERO, tablero); } catch (_) {}
    botonFichas(); iniciaAudio(); suena("tap", 0.4);
    if (g && jugando) { mide(); tableroDeCasa(); marcas(); }
    ga("ajedrez_tablero", { tipo: tablero });
  }
  // cuadro para escoger: se ve el cambio al instante; la partida no se detiene
  function eligeAspecto() {
    if (!$("velo").classList.contains("aj-oculto")) return;
    const casa = casas[volteado ? "b" : "w"], R = RUTA + "escena/tablero-" + casa + ".webp?v=1";
    const mini = ([n, c, o, m]) => c ? '<i style="border-color:' + m + ";background:conic-gradient(" + o + " 25%," + c + " 0 50%," + o + " 0 75%," + c + ' 0) 0 0/50% 50%"></i>' : '<i style="border:0;background:url(' + R + ') center/cover"></i>';
    const pinta = () => {
      dialogo('<h2>Tablero y fichas</h2><b class="aj-rotulo">Tablero</b><div class="aj-tableros">' + Object.keys(Aspecto.TABLEROS).map((t) => '<button type="button" data-tab="' + t + '" aria-pressed="' + (t === tablero) + '">' + mini(Aspecto.TABLEROS[t]) + Aspecto.TABLEROS[t][0] + "</button>").join("") +
        '</div><b class="aj-rotulo">Fichas</b><div class="aj-estilos">' + Object.keys(Aspecto.ESTILOS).map((t) => '<button type="button" data-est="' + t + '" aria-pressed="' + (t === estilo) + '"><span>' + ["Q", "n"].map((p) => '<img src="' + (t === "magicas" ? RUTA + "fichas/" + casas[bandoDe(p)] + "-" + nombre(p) + "-" + (p === "Q" ? "b" : "n") + "-f.webp?v=1" : Aspecto.ficha(t, p, casas[bandoDe(p)])) + '" alt="">').join("") + "</span>" + Aspecto.ESTILOS[t] + "</button>").join("") + "</div>" +
        (estilo === "neon" && tablero !== "noche" ? '<button type="button" class="aj-enlace" data-tab="noche">El Neón brilla más en el tablero Noche: usarlo</button>' : "") +
        '<button type="button" class="j-boton" data-a="listo">Listo</button>', {});
      const d = $("dialogo");
      d.classList.add("aj-aspecto");
      d.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { cambiaTablero(b.dataset.tab); pinta(); }));
      d.querySelectorAll("[data-est]").forEach((b) => b.addEventListener("click", () => { cambiaFichas(b.dataset.est); pinta(); }));
    };
    pinta();
  }
  function dibujaFichas() {
    $("piezas").textContent = ""; piezas = new Map();
    g.tablero.forEach((p, sq) => { if (p) piezas.set(sq, crea(p, sq)); });
    oros.forEach((sq) => {                                 // snitches que el alumno tiene que atrapar
      const d = document.createElement("div"), a = 1.05 * s;
      d.className = "aj-oro"; d.dataset.sq = sq; d.innerHTML = '<span class="aj-sombra"></span><img src="' + RAIZ + 'assets/sombrero/snitch.webp" alt="">';
      pon(d.firstChild, -a * 0.2, -a * 0.08, a * 0.4, a * 0.18); pon(d.lastChild, -a / 2, -a * 0.86, a, a);
      coloca(d, sq); $("piezas").appendChild(d);
    });
  }
  function capturas() {
    const orden = "qrbnp", bajo = volteado ? "b" : "w";
    const comidas = { w: [], b: [] }, suma = { w: 0, b: 0 };   // fichas que capturó cada bando y material en el tablero
    g.historia.forEach(({ mv }) => { if (mv.captura) comidas[Ajedrez.color(mv.pieza)].push(mv.captura); });
    g.tablero.forEach((p) => { if (p) suma[bandoDe(p)] += VALOR[p.toLowerCase()]; });
    const pinta = (id, bando) => {
      const de = suma[bando] - suma[bando === "w" ? "b" : "w"];
      $(id).innerHTML = comidas[bando].sort((a, b) => orden.indexOf(a.toLowerCase()) - orden.indexOf(b.toLowerCase())).map((p) => '<img src="' + dibujo(p) + '" alt="">').join("") + (de > 0 ? "<b>+" + de + "</b>" : "");
    };
    if (modo === "online") { pinta("onCapYo", bajo); pinta("onCapRival", bajo === "w" ? "b" : "w"); return; }
    pinta("capAbajo", bajo);
    if (modo === "ron") { pinta("capRon", "b"); $("capArriba").textContent = ""; } else { pinta("capArriba", bajo === "w" ? "b" : "w"); $("capRon").textContent = ""; }
  }
  // jugadas escritas como en un torneo (en español): se anota antes de mover y se completa con jaque o mate
  function anota(mv) {
    const casilla = (x) => "abcdefgh"[x % 8] + ((x >> 3) + 1), t = mv.pieza.toLowerCase();
    if (mv.enroque) return mv.enroque === "corto" ? "O-O" : "O-O-O";
    let de = "";
    if (t === "p") de = mv.captura ? "abcdefgh"[mv.desde % 8] : "";
    else {
      const otras = g.legales().filter((m) => m.pieza === mv.pieza && m.hasta === mv.hasta && m.desde !== mv.desde);
      if (otras.length) de = otras.every((m) => m.desde % 8 !== mv.desde % 8) ? "abcdefgh"[mv.desde % 8] : otras.every((m) => m.desde >> 3 !== mv.desde >> 3) ? String((mv.desde >> 3) + 1) : casilla(mv.desde);
    }
    return LETRA[t] + de + (mv.captura ? "x" : "") + casilla(mv.hasta) + (mv.corona ? "=" + LETRA[mv.corona.toLowerCase()] : "");
  }
  function juega(mv) { const n = anota(mv); g.mover(mv); notas.push(n + (g.enJaque() ? (g.legales().length ? "+" : "#") : "")); }
  function lista() {
    const ol = $("listaJugadas"); let h = "";
    for (let i = 0; i < notas.length; i += 2) h += "<li><i>" + (i / 2 + 1) + ".</i><span" + (i === notas.length - 1 ? ' class="ya"' : "") + ">" + notas[i] + "</span><span" + (i + 1 === notas.length - 1 ? ' class="ya"' : "") + ">" + (notas[i + 1] || "") + "</span></li>";
    ol.innerHTML = h || '<li class="nada">Aquí se anota cada jugada.</li>';
    ol.scrollTop = ol.scrollHeight;
  }
  function coords() {
    const c = $("coords"), px = Math.max(10, Math.min(19, s * 0.25)); let h = "";
    for (let i = 0; i < 8; i++) {
      const a = proy(i + 0.5, -0.27), b = proy(-0.27, i + 0.5), n = volteado ? 7 - i : i;
      h += '<span style="left:' + a.x.toFixed(1) + "px;top:" + a.y.toFixed(1) + "px;font-size:" + px + 'px">' + "abcdefgh"[n] + '</span><span style="left:' + b.x.toFixed(1) + "px;top:" + b.y.toFixed(1) + "px;font-size:" + px + 'px">' + (n + 1) + "</span>";
    }
    c.innerHTML = h;
  }
  const cuadro = (cls, sq, m) => { const [c, f] = vista(sq); return '<polygon class="' + cls + '" points="' + esquinas(c, f, m) + '"/>'; };
  const redondo = (cls, sq, r) => { const [c, f] = vista(sq), p = proy(c + 0.5, f + 0.5); return '<ellipse class="' + cls + '" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" rx="' + (r * s * p.k).toFixed(1) + '" ry="' + (r * s * p.k * 0.86).toFixed(1) + '"/>'; };
  function marcas(meta) {
    const ult = g.historia.length && g.historia[g.historia.length - 1].mv;
    let a = '<defs><radialGradient id="ajRojo"><stop offset="0" stop-color="#ff3b30"/><stop offset=".55" stop-color="#ff3b30" stop-opacity=".75"/><stop offset="1" stop-color="#ff3b30" stop-opacity="0"/></radialGradient></defs>', b = "";
    piezas.forEach((el, sq) => el.classList.toggle("elegida", sq === elegida));
    if (elegida === null) stage().classList.remove("presenta");
    if (ult) a += cuadro("aj-ultima", ult.desde, 0.01) + cuadro("aj-ultima", ult.hasta, 0.01);
    if (g.enJaque()) a += redondo("aj-jaque", g.rey(g.turno), 0.72);
    if (elegida !== null) {
      a += cuadro("aj-cuadroA", elegida, 0.03);
      if (meta !== undefined && meta !== null) a += cuadro("aj-meta", meta, 0.03);
      const ya = {};
      posibles.forEach((mv) => { if (ya[mv.hasta]) return; ya[mv.hasta] = 1; b += mv.captura ? redondo("aj-come", mv.hasta, 0.43) : redondo("aj-punto", mv.hasta, 0.14); });
    }
    if (extra) {
      a += (extra.ca || []).map((sq) => cuadro("aj-luz", sq, 0.03)).join("") + (extra.pista || []).map((sq) => cuadro("aj-pista", sq, 0.03)).join("");
      b += '<g class="aj-flechas' + (elegida === null ? "" : " tenue") + '">' + (extra.fl || []).map(flecha).join("") + "</g>";
    }
    $("marcas").innerHTML = a; $("puntos").innerHTML = b;
  }
  // flecha dibujada sobre el tablero, de casilla a casilla
  function flecha([de, a]) {
    const p = centro(de), q = centro(a), L = Math.hypot(q.x - p.x, q.y - p.y) || 1, ux = (q.x - p.x) / L, uy = (q.y - p.y) / L, r = s * 0.075, t = s * 0.21, h = s * 0.34;
    const x0 = p.x + ux * s * 0.3, y0 = p.y + uy * s * 0.26, x1 = q.x - ux * s * 0.08, y1 = q.y - uy * s * 0.08, mx = x1 - ux * h, my = y1 - uy * h;
    const P = (x, y, d) => (x - uy * d).toFixed(1) + "," + (y + ux * d).toFixed(1);
    return '<polygon class="aj-flecha" points="' + [P(x0, y0, r * 0.6), P(mx, my, r), P(mx, my, t), x1.toFixed(1) + "," + y1.toFixed(1), P(mx, my, -t), P(mx, my, -r), P(x0, y0, -r * 0.6)].join(" ") + '"/>';
  }
  function chip() {
    const id = casas[g.turno];
    $("turno").innerHTML = escudo(id) + (modo === "online" ? online.turno() : modo === "ron" ? (g.turno === "w" ? "Te toca" : "Turno de Ron") : "Turno de " + CASAS[id].n);
    $("deshacer").disabled = !jugadas.length;
  }
  function tableroDeCasa() {
    if (tablero !== "casa") { const b = $("base"); b.hidden = true; b.dataset.url = ""; $("fondoTab").style.display = ""; return; }
    const url = RUTA + "escena/tablero-" + casas[volteado ? "b" : "w"] + ".webp?v=1", base = $("base");
    if (base.dataset.url !== url) { base.dataset.url = url; base.hidden = false; base.src = url; }
  }
  function todo() {
    if (!mide() || !jugando) return;
    tableroDeCasa(); coords(); dibujaFichas(); marcas();
    if (modo !== "clase") { capturas(); lista(); chip(); }
  }
  // desde qué lado se mira: con un amigo gira en cada turno; online, siempre desde el tuyo
  const deNegras = () => modo === "online" ? online.lado() === "b" : modo === "amigo" && girar && g.turno === "b";
  async function acomoda() {
    const quiere = deNegras();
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
    const img = el.querySelector("img"), k = el._k, x0 = el._x + el._m[0] * k, y0 = el._y + el._m[1] * k, w = el._m[2] * k, h = el._m[3] * k, fx = $("efectos");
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
    const bx = el._x, by = el._y;
    for (let i = 0; i < 14; i++) {
      const d = document.createElement("span"), r = s * (0.05 + Math.random() * 0.09);
      d.className = "aj-polvo";
      d.style.cssText = "width:" + r + "px;height:" + r + "px;left:" + (bx - r / 2) + "px;top:" + (by - r) + "px";
      d.style.setProperty("--x", (Math.random() - 0.5) * s * 1.3 + "px");
      d.style.setProperty("--y", (-Math.random() * s * 0.6 + s * 0.1) + "px");
      fx.appendChild(d); setTimeout(() => d.remove(), 850);
    }
    // el filo del arma: un tajo de luz sobre la ficha
    const tajo = document.createElement("div"), d = s * 1.25 * k;
    tajo.className = "aj-tajo"; tajo.style.cssText = "left:" + (bx - d / 2) + "px;top:" + (by - d * 0.95) + "px;width:" + d + "px;height:" + d + "px;border-width:" + Math.max(3, s * 0.09) + "px";
    fx.appendChild(tajo); setTimeout(() => tajo.remove(), 320);
    el.remove(); Sala.aviva(1);
    const t = $("tablero"); t.classList.remove("golpe"); void t.offsetWidth; t.classList.add("golpe");
    // cada captura suena según la ficha: el peón cruje, las demás se quiebran y la reina se derrumba
    const cual = nombre(el.dataset.p);
    piedra(cual === "peon" ? 0.3 : 0.5, 0, 0.22); suena("", cual === "peon" ? 0.95 : 0.8, efecto(cual === "peon" ? "cap_peon" : cual === "reina" ? "cap_reina" : "cap_pieza"));
  }

  // ---------- jugar ----------
  // la ficha se levanta, se inclina hacia donde va y deja una estela dorada
  function vuela(el, a, ataca) {
    const x0 = el._x, y0 = el._y, dx = a.x - x0, dy = a.y - y0, lejos = Math.hypot(dx, dy) / s, ms = quieto ? 0 : Math.round(limita(300 + lejos * 42, 330, 560) + (ataca ? 90 : 0));
    el.style.transitionDuration = ms + "ms"; el.style.zIndex = 60; situa(el, a.x, a.y, a.k);
    const img = el.querySelector("img"), giro = limita(dx / s, -1, 1) * 9, alza = ataca ? -44 : -24;
    if (ms && img.animate) {
      img.animate([{ transform: "translateY(0) rotate(0)" }, { transform: "translateY(" + alza + "%) rotate(" + giro + "deg) scale(1.08)", offset: 0.45 }, { transform: "translateY(" + alza * 0.8 + "%) rotate(" + (ataca ? -giro * 1.6 : giro * 0.4) + "deg) scale(1.08)", offset: ataca ? 0.78 : 0.7 }, { transform: "translateY(0) rotate(0)" }], { duration: ms, easing: "ease-in-out" });
      const fx = $("efectos"), n = Math.round(limita(lejos * 3, 4, 14));
      for (let i = 0; i < n; i++) setTimeout(() => {
        const t = i / n, q = t * t * (3 - 2 * t), r = s * (0.16 + Math.random() * 0.16), d = document.createElement("span");
        d.className = "aj-estela"; d.style.cssText = "left:" + (x0 + dx * q - r / 2 + (Math.random() - 0.5) * s * 0.25) + "px;top:" + (y0 + dy * q - s * 0.3 * Math.sin(Math.PI * q) - r) + "px;width:" + r + "px;height:" + r + "px";
        fx.appendChild(d); setTimeout(() => d.remove(), 560);
      }, (ms * i) / n);
    }
    return ms;
  }
  async function mueve(mv, suelta, sola) {                   // sola: la hace Ron o la clase, no el alumno
    ocupado = true;
    const mia = partida;
    elegida = null; posibles = [];
    const el = piezas.get(mv.desde);
    juega(mv);
    jugadas.push([mv.desde, mv.hasta, mv.corona || ""]);
    if (modo === "clase") extra = null; else { guarda(); lista(); }
    marcas();
    piezas.delete(mv.desde);
    const comida = mv.alPaso ? mv.hasta + (Ajedrez.color(mv.pieza) === "w" ? -8 : 8) : mv.hasta;
    const victima = mv.captura ? piezas.get(comida) : null;
    if (victima) piezas.delete(comida);
    suena("tap", 0.5);
    let ms = 90;
    if (suelta) { el.style.transitionDuration = "90ms"; coloca(el, mv.hasta); el.style.zIndex = 60; } else ms = vuela(el, centro(mv.hasta), !!victima);
    if (mv.enroque) {
      const base = mv.desde - 4, de = mv.enroque === "corto" ? base + 7 : base, a = mv.enroque === "corto" ? base + 5 : base + 3;
      const torre = piezas.get(de); piezas.delete(de); piezas.set(a, torre); vuela(torre, centro(a), false); setTimeout(() => { if (mia === partida) coloca(torre, a); }, 600);
    }
    await espera(Math.max(60, ms - 40));
    if (mia !== partida) return;
    if (victima) rompe(victima);
    piedra(0.4, 0, 0.14);
    await espera(60);
    if (mia !== partida) return;
    piezas.set(mv.hasta, el); coloca(el, mv.hasta); el.style.transitionDuration = "";
    if (mv.corona) { viste(el, mv.corona); el.classList.add("nueva"); suena("brillo", 0.6); Sala.aviva(1); setTimeout(() => el.classList.remove("nueva"), 520); }
    if (modo !== "clase") capturas();
    const e = g.estado();
    marcas();
    if (modo === "clase") {
      const r = g.rey(g.turno);
      if (e.fin === "mate") {
        avisa("¡Jaque mate!"); suena("redoble", 0.45); Sala.aviva(1);
        await espera(500);
        if (mia !== partida) return;
        piezas.get(r).classList.add("cae"); setTimeout(() => piedra(0.6, 0, 0.3), 850);
        await espera(1100);
      } else if (e.jaque) { avisa("¡Jaque!"); suena("redoble", 0.3); Sala.aviva(1); }
      if (mia === partida && !sola) clase.hecha(mv);
      return;
    }
    if (e.fin && modo !== "online") { await termina(e); return; }
    if (e.jaque && !e.fin) { avisa("¡Jaque!"); suena("redoble", 0.35); Sala.aviva(1); }
    chip();
    if (modo === "online") {                                 // el final lo confirma el servidor
      ocupado = !!e.fin;
      if (!sola) online.jugada(jugadas.length, mv);
      return;
    }
    if (modo === "ron") {
      reacciona(mv);
      if (g.turno === "b") { await espera(victima ? 500 : 180); if (mia === partida) turnoRon(); }
      else { await espera(120); if (mia === partida) { ocupado = false; esperaAlgo(); } }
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
    $("turno").textContent = e.fin === "mate" ? "Jaque mate" : e.ganador ? "Fin" : "Tablas";
    if (modo === "online") {
      if (e.fin === "mate") {
        avisa("¡Jaque mate!"); suena("redoble", 0.5); await espera(900);
        const rey = piezas.get(g.rey(e.ganador === "w" ? "b" : "w"));
        if (rey) { rey.classList.add("cae"); setTimeout(() => piedra(0.6, 0, 0.3), 850); }
        await espera(1600);
      }
      if (mia === partida) online.final(e);
      return;
    }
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
      try { Nivel.gana(nivel); } catch (_) {}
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
      (contra && e.ganador === "w" ? '<a class="aj-enlace" href="../carnet/?src=ajedrez">♞ Mi nivel de ajedrecista</a>' : "") +
      (contra && e.ganador === "b" ? '<a class="aj-enlace" href="aprender/?src=ajedrez">Tomar clases gratis con Ron</a>' : "") +
      '<a class="aj-producto" href="../../producto/ajedrez-de-hogwarts-4-casas/?src=ajedrez">♟ ¿Quieres un ajedrez de verdad? Lo fabricamos en BoomArt →</a>',
      { revancha: () => empieza(), salir: () => portada() });
  }

  function dialogo(html, acciones) {
    const d = $("dialogo");
    d.classList.remove("aj-aspecto"); d.innerHTML = html; $("velo").classList.remove("aj-oculto");
    d.querySelectorAll("[data-a]").forEach((b) => b.addEventListener("click", () => { $("velo").classList.add("aj-oculto"); acciones[b.dataset.a] && acciones[b.dataset.a](b.dataset.v); }));
  }
  function pideCorona(opciones, suelta) {
    const bando = Ajedrez.color(opciones[0].pieza);
    dialogo('<h2>¡Coronación!</h2><p>Elige en qué se convierte tu peón.</p><div class="aj-corona">' + "QRBN".split("").map((x) => {
      const p = bando === "w" ? x : x.toLowerCase();
      return '<button type="button" data-a="elige" data-v="' + p + '"><img src="' + dibujo(p) + '" alt="">' + ROTULO[x.toLowerCase()] + "</button>";
    }).join("") + "</div>", { elige: (p) => mueve(opciones.find((m) => m.corona === p), suelta) });
  }

  // ---------- tocar y arrastrar ----------
  // manda la casilla tocada; el dibujo de una ficha alta solo cuenta si esa casilla no sirve
  function buscaFicha(px, py) {
    let tocada = null, delante = 99;
    piezas.forEach((el, x) => {
      const spr = SPR[el._url];
      if (!spr || !spr.c) return;
      const u = (px - (el._x + el._m[0] * el._k)) / (el._m[2] * el._k), v = (py - (el._y + el._m[1] * el._k)) / (el._m[3] * el._k);
      if (u < 0 || u >= 1 || v < 0 || v >= 1) return;
      const fila = vista(x)[1];
      if (fila < delante && spr.c.getImageData(Math.floor(u * spr.w), Math.floor(v * spr.h), 1, 1).data[3] > 90) { tocada = x; delante = fila; }
    });
    return tocada;
  }
  const esMia = (x) => x !== null && x >= 0 && Ajedrez.color(g.tablero[x]) === g.turno && (modo !== "online" || online.puedo());
  const punto = (ev) => { const r = $("tablero").getBoundingClientRect(); return giro ? [ev.clientY - r.top, r.right - ev.clientX] : [ev.clientX - r.left, ev.clientY - r.top]; };   // con la pantalla girada por el botón, los ejes van cruzados
  let dedo = null;                                         // { id, x, y, sq, el, antes, lleva, meta }
  function elegir(sq) {
    elegida = sq; posibles = sq === null ? [] : g.legales(sq);
    if (sq !== null) suena("tap", 0.35);
    marcas(); presenta(sq);
  }
  // al tocar una ficha aparece quién es: placa dorada en su base y tarjeta con su figura y cómo se mueve
  let seVa = 0;
  function sigue(el) { $("placa").style.transform = "translate3d(" + el._x.toFixed(1) + "px," + (el._y + 0.3 * s * el._k).toFixed(1) + "px,0)"; }
  function presenta(sq, rato) {
    clearTimeout(seVa);
    const el = sq === null ? null : piezas.get(sq), pl = $("placa"), t = $("ficha");
    stage().classList.toggle("presenta", !!el);
    if (!el) return;
    const p = el.dataset.p, [quien, como] = PERSONAJE[p.toLowerCase()], c = casas[bandoDe(p)];
    pl.innerHTML = "<b>" + quien + "</b>"; pl.style.fontSize = limita(s * 0.21, 10, 22) + "px"; sigue(el);
    if (!t) return;
    t.innerHTML = '<span class="aj-figura"><img src="' + dibujo(p) + '" alt=""></span><p><b>' + quien + "</b><small>de " + c[0].toUpperCase() + c.slice(1) + "</small><span>" + como + "</span></p>";
    if (!quieto) {
      const fx = $("efectos");
      for (let i = 0; i < 9; i++) {
        const d = document.createElement("span"), a = (i / 9) * Math.PI * 2, r = s * 0.46, z = s * (0.07 + Math.random() * 0.07);
        d.className = "aj-brillo"; d.style.cssText = "left:" + (el._x + Math.cos(a) * r) + "px;top:" + (el._y + Math.sin(a) * r * 0.5) + "px;width:" + z + "px;height:" + z + "px;--s:" + -(s * (0.7 + Math.random() * 0.7)) + "px;animation-delay:" + (Math.random() * 160).toFixed(0) + "ms";
        fx.appendChild(d); setTimeout(() => d.remove(), 1000);
      }
    }
    if (rato) seVa = setTimeout(() => presenta(null), rato);
  }
  // en las clases, una jugada que no era: la ficha va, no puede quedarse y vuelve a su sitio
  async function noEra(mv, enMano) {
    const mia = partida, el = piezas.get(mv.desde);
    ocupado = true; elegida = null; posibles = []; marcas();
    if (enMano) { el.style.transitionDuration = "90ms"; coloca(el, mv.hasta); el.style.zIndex = 60; await espera(110); } else await espera(vuela(el, centro(mv.hasta), false));
    if (mia !== partida) return;
    suena("pop", 0.5); el.classList.add("no"); await espera(330);
    if (mia !== partida) return;
    el.classList.remove("no"); await espera(vuela(el, centro(mv.desde), false));
    if (mia !== partida) return;
    coloca(el, mv.desde); el.style.transitionDuration = ""; ocupado = false; clase.mal(mv);
  }
  function hazJugada(meta, suelta) {
    const ops = posibles.filter((m) => m.hasta === meta);
    if (modo === "clase" && !clase.vale(ops)) { noEra(ops[0], suelta); return; }
    if (ops.length > 1) pideCorona(ops, suelta); else mueve(ops[0], suelta);
  }
  function baja(ev) {
    if (!jugando || ocupado || dedo || (ev.button && ev.button !== 0)) return;
    if (ctx && ctx.state === "suspended") ctx.resume();
    esperaAlgo();
    const [px, py] = punto(ev), sq = casillaEn(px, py), tocada = buscaFicha(px, py);
    if (elegida !== null) {
      const vale = (x) => x !== null && posibles.some((m) => m.hasta === x);
      const meta = vale(sq) ? sq : !esMia(sq) && vale(tocada) ? tocada : null;
      if (meta !== null) { hazJugada(meta); return; }
    }
    const nueva = esMia(sq) ? sq : esMia(tocada) ? tocada : null, antes = elegida;
    if (nueva === null) {                                  // una ficha del rival también se presenta, sin elegirla
      const otra = sq >= 0 && g.tablero[sq] ? sq : tocada;
      elegir(null); if (otra !== null && otra >= 0) presenta(otra, 2600);
      return;
    }
    if (nueva !== antes) elegir(nueva);
    dedo = { id: ev.pointerId, x: px, y: py, ux: px, sq: nueva, el: piezas.get(nueva), antes, lleva: false, meta: null, tactil: ev.pointerType !== "mouse" };
    try { $("tablero").setPointerCapture(ev.pointerId); } catch (_) {}
  }
  function arrastra(ev) {
    if (!dedo || ev.pointerId !== dedo.id) return;
    const [px, py] = punto(ev);
    if (!dedo.lleva) {
      if (Math.hypot(px - dedo.x, py - dedo.y) < (dedo.tactil ? 9 : 5)) return;
      dedo.lleva = true; dedo.el.classList.add("lleva");
    }
    const sq = casillaEn(px, py), meta = posibles.some((m) => m.hasta === sq) ? sq : null, k = proy(4, limita((TAB.oy - py / s) / TAB.ay, 0, 8)).k;
    dedo.giro = limita((dedo.giro || 0) * 0.7 + (px - dedo.ux) * 0.9, -14, 14); dedo.ux = px;
    dedo.el.style.setProperty("--gira", dedo.giro.toFixed(1) + "deg");
    situa(dedo.el, px, py + (dedo.tactil ? -0.12 : 0.34) * s, k); sigue(dedo.el);   // con el dedo, la ficha va un poco más arriba para que se vea
    if (meta !== dedo.meta) { dedo.meta = meta; marcas(meta); }
  }
  function suelta(ev) {
    if (!dedo || ev.pointerId !== dedo.id) return;
    const d = dedo; dedo = null;
    if (!d.lleva) { if (d.antes === d.sq) elegir(null); return; }   // tocar otra vez la misma ficha la suelta
    d.el.classList.remove("lleva"); d.el.style.removeProperty("--gira");
    if (ev.type !== "pointercancel" && d.meta !== null && !ocupado) { hazJugada(d.meta, true); if (elegida !== null) coloca(d.el, d.sq); return; }
    coloca(d.el, d.sq); marcas(); sigue(d.el);
  }

  // ---------- pantalla completa al jugar ----------
  const stage = () => $("stage");
  // Girar la pantalla (partidas online en el celular): gira sola con el teléfono; con el botón, aunque el giro esté bloqueado.
  // Se gira la escena con CSS porque el iPhone no deja a una web cambiar la orientación.
  let giro = false, quiere = false, erguido = null;         // giro: puesto ahora; quiere: lo pidió el jugador con el botón
  function deVertical() { const o = window.screen && screen.orientation; return o && o.type ? /portrait/.test(o.type) : window.matchMedia("(orientation: portrait)").matches; }
  const esCelular = () => window.matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) <= 600;
  function ponGiro(si) { giro = si; stage().classList.toggle("girado", si); if (jugando) { ajusta(); todo(); } }
  function pintaGiro() { const b = $("pantalla"); if (b) b.setAttribute("aria-label", deVertical() === quiere ? "Poner la pantalla en vertical" : "Poner la pantalla en horizontal"); }
  function ajusta() {
    const v = window.visualViewport, ahora = deVertical();
    if (erguido !== ahora) { erguido = ahora; if (quiere || giro) { quiere = giro = false; stage().classList.remove("girado"); } pintaGiro(); }   // giraron el teléfono: manda el teléfono
    stage().style.width = "";
    if (!jugando) {                                        // portada: que quepa bajo la cabecera del sitio
      const cab = document.querySelector(".site-header"), alto = window.innerHeight - (cab ? cab.offsetHeight : 64);
      stage().style.height = Math.max(440, alto) + "px"; stage().style.top = "";
      return;
    }
    const alto = v ? v.height : window.innerHeight;
    stage().style.height = (giro ? window.innerWidth : alto) + "px"; stage().style.width = giro ? alto + "px" : "";
    stage().style.top = (v ? v.offsetTop : 0) + "px";
    stage().classList.toggle("bajito", !giro && modo === "online" && alto < 250);      // celular echado con su teclado: el chat usa todo el espacio que queda
  }
  function modoJuego(si) {
    jugando = si;
    document.documentElement.classList.toggle("aj-jugando", si);
    stage().classList.toggle("jugando", si);
    ["top", "acciones"].forEach((id) => oculta(id, !si));
    const ron = conRon(), red = modo === "online";
    stage().classList.toggle("online", si && red); if (online) online.visible(si && red);
    ["deshacer", "rendirse"].forEach((id) => oculta(id, red));
    oculta("rival", !(si && ron)); oculta("capArriba", si && ron); oculta("girar", modo !== "amigo"); oculta("pista", !ron); oculta("portada", si);
    if (!si) quitaMusica();
    const gira = si && red && esCelular(); oculta("pantalla", !gira); stage().classList.toggle("congiro", gira);
    if (!gira) { quiere = giro = false; stage().classList.remove("girado"); } pintaGiro();
    window.scrollTo(0, 0); ajusta();
  }
  function arranca(previas) {
    partida++; pedido++; ocupado = false; elegida = null; posibles = []; volteado = false;
    clearTimeout(ocio); Rival.calla();
    g = Ajedrez.nuevo(); jugadas = []; notas = []; dedo = null;
    (previas || []).forEach(([d, h, c]) => { const mv = g.legales(d).find((m) => m.hasta === h && (m.corona || "") === c); if (mv) { juega(mv); jugadas.push([d, h, c]); } });
    cargaSprites();
    if (modo === "ron") { casas.b = casaDeRon(); Rival.precarga(); Rival.gesto("base"); }
    volteado = deNegras();
    $("velo").classList.add("aj-oculto");
    modoJuego(true); iniciaAudio(); todo(); ajusta(); todo();
    requestAnimationFrame(() => { todo(); ponMusica(); });
    if (modo === "ron") { if (g.turno === "b") turnoRon(); else esperaAlgo(); }
  }
  // la primera vez en este teléfono, Ron da la bienvenida con el tablero ya a la vista
  function nuevo() { try { const si = !localStorage.getItem("bm_ajedrez_visto"); localStorage.setItem("bm_ajedrez_visto", "1"); return si; } catch (_) { return false; } }
  function empieza() {
    arranca([]); guarda();
    suena("magia", 0.5); avisa("¡A jugar!");
    if (modo === "ron") { if (nuevo()) Rival.dice("bienvenida", "confiado"); else Rival.dice("saludo", "explica"); }
    ga("ajedrez_inicio", { casa1: casas.w, casa2: casas.b, modo, nivel: modo === "ron" ? nivel : 0 });
    bt("juego_inicio", { o: "ajedrez", d: { modo } });
  }
  function portada() {
    partida++; pedido++; ocupado = false; elegida = null; posibles = [];
    clearTimeout(ocio); Rival.calla();
    $("velo").classList.add("aj-oculto");
    modoJuego(false);
    g = Ajedrez.nuevo(); volteado = false;
    if (modo !== "clase") {
      ["capArriba", "capAbajo", "capRon"].forEach((id) => { $(id).textContent = ""; });
      menu = true; elige();
    }
    todo();
  }
  const TITULO_MODO = { ron: "Contra Ron", online: "Online con un amigo", amigo: "En el mismo celular" };
  function elige() {
    const ron = modo === "ron";
    oculta("menu", !menu); oculta("ajustes", menu); oculta("saludo", !menu); oculta("continuar", !menu || !guardado());
    $("tituloModo").textContent = TITULO_MODO[modo]; $("portada").scrollTop = 0;
    oculta("portadaRon", !menu && modo === "amigo");
    if (ron) casas.b = casaDeRon();
    else if (modo !== "online" && casas.b === casas.w) casas.b = casas.w === "slytherin" ? "gryffindor" : "slytherin";
    $("tituloW").textContent = ron || modo === "online" ? "Tu casa" : "Jugador 1 · piezas claras";
    $("filaB").classList.toggle("aj-oculto", ron || modo === "online");
    if (online) online.portada(!menu && modo === "online", menu);
    $("filaNivel").classList.toggle("aj-oculto", !ron);
    document.querySelectorAll(".aj-nivel").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.nivel === nivel));
    ["w", "b"].forEach((bando) => {
      const cont = $(bando === "w" ? "casasW" : "casasB"), otro = casas[bando === "w" ? "b" : "w"];
      cont.innerHTML = Object.keys(CASAS).map((id) => '<button type="button" class="aj-casa" data-id="' + id + '" aria-pressed="' + (casas[bando] === id) + '"' + (modo === "amigo" && otro === id ? " disabled" : "") + ">" + escudo(id) + CASAS[id].n + "</button>").join("");
      cont.querySelectorAll(".aj-casa").forEach((b) => b.addEventListener("click", () => { casas[bando] = b.dataset.id; iniciaAudio(); suena("tap", 0.4); elige(); }));
    });
  }
  document.querySelectorAll(".aj-modo").forEach((b) => b.addEventListener("click", () => { modo = b.dataset.modo; menu = false; iniciaAudio(); suena("tap", 0.4); elige(); ga("ajedrez_opcion", { modo }); }));
  al("atras", "click", () => { menu = true; suena("tap", 0.4); elige(); });
  document.querySelectorAll("#menu [data-f]").forEach((x) => { x.src = Aspecto.ficha("magicas2d", x.dataset.f, x.dataset.c); });
  document.querySelectorAll(".aj-nivel").forEach((b) => b.addEventListener("click", () => { nivel = +b.dataset.nivel; iniciaAudio(); suena("tap", 0.4); elige(); }));
  al("pista", "click", async () => {
    if (ocupado || !jugando || g.turno !== "w") return;
    const mia = partida;
    ocupado = true; elegida = null; posibles = []; marcas(); esperaAlgo();
    Rival.gesto("pensando");
    const r = await piensa(2);
    if (mia !== partida) return;
    ocupado = false;
    if (!r) return;
    $("marcas").insertAdjacentHTML("beforeend", cuadro("aj-pista", r[0], 0.03) + cuadro("aj-pista", r[1], 0.03));
    Rival.dice("pista", "explica");
  });

  al("empezar", "click", () => { if (modo !== "online") empieza(); else if (online) online.crea(); });
  al("continuar", "click", () => { const x = guardado(); if (!x) return; casas = x.casas; girar = x.girar; modo = x.modo || "amigo"; nivel = x.nivel || 2; $("girar").setAttribute("aria-pressed", girar); arranca(x.jugadas); });
  const tb = $("tablero");
  if (window.PointerEvent) { tb.addEventListener("pointerdown", baja); tb.addEventListener("pointermove", arrastra); tb.addEventListener("pointerup", suelta); tb.addEventListener("pointercancel", suelta); }
  else tb.addEventListener("click", baja);
  al("salir", "click", () => { suena("tap", 0.5); if (clase) clase.sale(); else if (modo === "online") online.sale(); else portada(); });
  // el botón de sonido abre dos interruptores: la voz de Ron y los efectos con la música
  function pintaSonido() {
    $("sonido").textContent = sonido && voz ? "🔊" : sonido || voz ? "🔉" : "🔇";
    [["swVoz", voz], ["swEfectos", sonido]].forEach(([id, si]) => { const b = $(id); if (b) b.setAttribute("aria-checked", si); });
    if (online) online.voz();
  }
  function cambiaVoz() { voz = !voz; try { localStorage.setItem(CLAVE_VOZ, voz ? "1" : "0"); } catch (_) {} if (!voz) Rival.calla(); pintaSonido(); }
  function cambiaEfectos() {
    sonido = !sonido; try { localStorage.setItem(CLAVE_EFECTOS, sonido ? "1" : "0"); } catch (_) {}
    if (sonido) { ponMusica(); suena("brillo", 0.4); } else quitaMusica();
    pintaSonido();
  }
  if ($("sonido")) {
    const b = $("sonido"), abre = (si) => { oculta("sonidos", !si); b.setAttribute("aria-expanded", si); };
    b.setAttribute("aria-label", "Sonido"); b.setAttribute("aria-expanded", "false");
    stage().insertAdjacentHTML("beforeend", '<div class="aj-sonidos aj-oculto" id="sonidos"><button type="button" role="switch" id="swVoz">Voz de Ron<i></i></button><button type="button" role="switch" id="swEfectos">Efectos y música<i></i></button></div>');
    b.addEventListener("click", () => { iniciaAudio(); abre($("sonidos").classList.contains("aj-oculto")); });
    $("swVoz").addEventListener("click", cambiaVoz); $("swEfectos").addEventListener("click", cambiaEfectos);
    document.addEventListener("pointerdown", (ev) => { if (ev.target !== b && !$("sonidos").contains(ev.target)) abre(false); }, true);
    document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") abre(false); });
    pintaSonido();
  }
  al("girar", "click", async () => {
    if (ocupado) return;
    girar = !girar; $("girar").setAttribute("aria-pressed", girar); guarda();
    ocupado = true; await acomoda(); ocupado = false;
  });
  al("deshacer", "click", async () => {
    if (ocupado || !jugadas.length) return;
    ocupado = true; elegida = null; posibles = [];
    // contra Ron se deshacen su jugada y la tuya
    for (let k = modo === "ron" && g.turno === "w" && jugadas.length > 1 ? 2 : 1; k > 0; k--) { g.deshacer(); jugadas.pop(); notas.pop(); }
    guarda(); suena("pop", 0.5);
    todo(); await acomoda(); ocupado = false;
    if (modo === "ron") { Rival.dice("deshacer", "sorprendido"); esperaAlgo(); }
  });
  al("rendirse", "click", () => {
    if (ocupado) return;
    dialogo("<h2>¿Te rindes?</h2><p>La casa " + CASAS[casas[g.turno]].n + " entrega la partida.</p>" +
      '<button type="button" class="j-boton" data-a="si">Sí, me rindo</button><button type="button" class="aj-enlace" data-a="no">Seguir jugando</button>',
      { si: () => termina({ fin: "rendicion", ganador: modo === "ron" ? "b" : g.turno === "w" ? "b" : "w" }) });
  });
  let tAjuste = 0;
  const alCambiar = () => { clearTimeout(tAjuste); tAjuste = setTimeout(() => { ajusta(); if (g && !(online && online.escribe())) todo(); }, 120); };
  window.addEventListener("resize", alCambiar);
  if (window.visualViewport) {
    // al salir el teclado, el navegador desplaza la vista: el juego la sigue al instante, para no quedar arriba y a medias
    const sigueVista = () => { if (!jugando) return; ajusta(); const l = $("onLista"); if (l) l.scrollTop = l.scrollHeight; };
    window.visualViewport.addEventListener("resize", () => { sigueVista(); alCambiar(); });
    window.visualViewport.addEventListener("scroll", sigueVista);
  }

  // con mala señal, una imagen que falla se vuelve a pedir una vez
  stage().addEventListener("error", (ev) => {
    const im = ev.target;
    if (im.tagName !== "IMG" || im.id === "base" || im.dataset.otra) return;
    im.dataset.otra = "1"; const url = im.src;
    setTimeout(() => { if (im.src === url) im.src = url + (url.includes("?") ? "&" : "?") + "r=1"; }, 900);
  }, true);
  Sala.inicia($("sala"));

  // ---------- la escuela: lo que escuela.js puede hacer con el tablero ----------
  if (ESCUELA) window.Mesa = {
    RAIZ, dibujo: (p) => dibujo(p, "f"), dialogo, avisa, suena, aviva: Sala.aviva, espera,
    dirige: (c) => { clase = c; },
    abre() {
      partida++; g = Ajedrez.nuevo("8/8/8/8/8/8/8/8 w - - 0 1"); jugadas = []; notas = []; extra = null; oros = new Set(); elegida = null; posibles = []; dedo = null; ocupado = true;
      oculta("velo", true); modoJuego(true); iniciaAudio(); todo(); ajusta(); todo();
      requestAnimationFrame(() => { todo(); ponMusica(); });
    },
    cierra: portada,
    dialogoAbierto: () => oculta("velo", false),             // para acciones que no cierran el cuadro (compartir, diploma)
    juego: () => g, donde: centro,
    async pon(fen, previas, lado) {
      partida++;
      const mia = partida, t = $("tablero"), nuevo = Ajedrez.nuevo(fen), antes = g.tablero.join("."), giro = lado === "b";
      ocupado = true; elegida = null; posibles = []; dedo = null; extra = null; oros = new Set(); presenta(null);
      (previas || "").split(" ").filter(Boolean).forEach((j) => { const [d, h] = casillas(j); nuevo.mover(nuevo.legales(d).find((m) => m.hasta === h)); });
      const igual = antes === nuevo.tablero.join(".") && giro === volteado;
      if (!igual) { t.classList.add("girando"); await espera(230); if (mia !== partida) return; }
      g = nuevo; jugadas = []; volteado = giro; cargaSprites(); todo();
      if (!igual) { t.classList.remove("girando"); await espera(230); }
    },
    async juega(j) { const [d, h] = casillas(j), mv = g.legales(d).find((m) => m.hasta === h); if (mv) await mueve(mv, false, true); },
    marca(o) { extra = o; oros = new Set((o && o.sn) || []); if (o && o.sn) dibujaFichas(); marcas(); },
    apunta(o) { extra = Object.assign({}, extra, o); marcas(); },
    atrapa(sq) {                                             // la snitch estalla en brillos
      const el = document.querySelector('.aj-oro[data-sq="' + sq + '"]'); oros.delete(sq);
      if (!el) return;
      const fx = $("efectos");
      for (let i = 0; i < 16; i++) {
        const d = document.createElement("span"), a = (i / 16) * Math.PI * 2, r = s * (0.1 + Math.random() * 0.4), z = s * (0.08 + Math.random() * 0.1);
        d.className = "aj-brillo"; d.style.cssText = "left:" + (el._x + Math.cos(a) * r) + "px;top:" + (el._y - s * 0.3 + Math.sin(a) * r) + "px;width:" + z + "px;height:" + z + "px;--s:" + -(s * (0.4 + Math.random())) + "px;animation-delay:" + (Math.random() * 120).toFixed(0) + "ms";
        fx.appendChild(d); setTimeout(() => d.remove(), 1000);
      }
      el.remove(); suena("brillo", 0.6); Sala.aviva(1);
    },
    turno(lado) { g.turno = lado; g.paso = -1; marcas(); },
    libre(si) { ocupado = !si; },
  };
  function casillas(j) { return [0, 2].map((i) => (+j[i + 1] - 1) * 8 + j.charCodeAt(i) - 97); }

  // desde una clase se puede venir a practicar una apertura: ?linea=e2e4-e7e5…&n=Apertura%20italiana
  function practica() {
    const q = new URLSearchParams(location.search), previas = [], gg = Ajedrez.nuevo();
    for (const j of (q.get("linea") || "").split("-")) {
      if (!/^[a-h][1-8][a-h][1-8]$/.test(j)) return false;
      const [d, h] = casillas(j), mv = gg.legales(d).find((m) => m.hasta === h);
      if (!mv) return false;
      gg.mover(mv); previas.push([d, h, mv.corona || ""]);
    }
    if (gg.turno !== "w") return false;
    modo = "ron"; menu = false; elige();
    const n = (q.get("n") || "").replace(/[<>&"]/g, "").slice(0, 40);
    dialogo('<img class="aj-dialogo-ron" src="' + RUTA + 'ron/ron-explica.webp" alt=""><h2>' + (n || "A practicar") + "</h2><p>El tablero ya tiene las primeras jugadas. Sigue tú, contra Ron. ¿Qué tan difícil?</p>" +
      '<div class="aj-niveles">' + [["1", "Aprendiz"], ["2", "Prefecto"], ["3", "Su mejor día"]].map(([v, t]) => '<button type="button" class="aj-nivel" data-a="va" data-v="' + v + '">' + t + "</button>").join("") + "</div>",
      { va: (v) => { nivel = +v; arranca(previas); guarda(); Rival.dice("saludo", "explica"); suena("magia", 0.5); avisa("¡A jugar!"); ga("ajedrez_inicio", { modo, nivel, linea: n }); bt("juego_inicio", { o: "ajedrez", d: { modo, linea: n } }); } });
    return true;
  }

  // botón para cambiar de fichas: en la partida, las clases y el reto
  (function () {
    const b = document.createElement("button");
    b.type = "button"; b.id = "fichas"; b.className = "aj-redondo aj-cambia"; b.innerHTML = "<i>♞</i><span>Fichas</span>";
    $("sonido").before(b); b.addEventListener("click", eligeAspecto); botonFichas();
    // botón para girar la pantalla
    b.insertAdjacentHTML("afterend", '<button type="button" class="aj-redondo aj-pantalla aj-oculto" id="pantalla"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="8" height="13" rx="2"/><path d="M14 13h5a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H8"/><path d="M14.5 4.5A6 6 0 0 1 20 9.5M20.2 6v3.6h-3.6"/></svg></button>');
    $("pantalla").addEventListener("click", () => { if (dedo) return; quiere = !quiere; ponGiro(quiere); pintaGiro(); suena("tap", 0.5); ga("ajedrez_gira", { a: deVertical() === quiere ? "horizontal" : "vertical" }); });
  })();
  portada();
  if (!ESCUELA && !practica() && ["ron", "online", "amigo"].includes(CONSULTA.get("modo"))) { modo = CONSULTA.get("modo"); menu = false; elige(); }

  // ---------- partidas online (online.js): lo que puede hacer con el tablero ----------
  if (!ESCUELA) {
    const trae = (f) => new Promise((ok, no) => { const x = document.createElement("script"); x.src = f; x.onload = ok; x.onerror = no; document.head.appendChild(x); });
    Promise.all([trae("emojis.js?v=1"), trae("narrador.js?v=2"), trae("online.js?v=4")]).then(() => {
      online = Online.inicia({
        RUTA, ctx: () => ctx, carga, efecto, voz: () => voz, cambiaVoz, bajaMusica, subeMusica,
        CASAS, escudo, dialogo, avisa, suena, piedra, espera, ga, bt, iniciaAudio, portada, marcas, chip, casillas,
        casa: () => casas.w, casaMia: (c) => { casas.w = c; }, jugadas: () => jugadas, juego: () => g, ocupado: () => ocupado, enPartida: () => jugando && modo === "online", girado: () => giro,
        cierraDialogo: () => oculta("velo", true),
        entra(blancas, negras, previas) { modo = "online"; casas = { w: blancas, b: negras }; arranca(previas); },
        async rival(j) { const mv = g.legales(j[0]).find((m) => m.hasta === j[1] && (m.corona || "") === j[2]); if (!mv) return false; if (dedo) { dedo.el.classList.remove("lleva"); coloca(dedo.el, dedo.sq); dedo = null; } await mueve(mv, false, true); return true; },
        termina, eligeModo(m) { modo = m; menu = false; elige(); },
      });
      if (!jugando) elige();
      if (CONSULTA.get("sala")) online.abre(CONSULTA.get("sala"));
    }).catch(() => { $("menu").querySelector('[data-modo="online"]').disabled = true; });
  }
})();
