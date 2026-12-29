/*
 * El TIMO de Harry Potter (boomart.pe/juegos/timo) — 29-dic-2026.
 * 10 preguntas (3 fáciles, 3 medias, 3 difíciles, 1 legendaria) del banco preguntas-hp.json, 20 s cada una.
 * Nota por aciertos: 0-3 Troll · 4-5 Aceptable (cromo de bronce) · 6-8 Supera las expectativas (plata) · 9-10 Extraordinario (oro).
 * Puntos: 100 × dificultad (1 · 1,2 · 1,5 · 2) + rapidez (hasta 50) + racha (25 por cada acierto seguido desde el tercero).
 * Para reciclar con otro tema: cambiar TEMA (preguntas, cromos, textos e imágenes).
 * Medición: GA4 (timo_*) y BoomartTrack (compartir / ver_producto, origen timo).
 */
(function () {
  "use strict";
  const TEMA = {
    preguntas: "preguntas-hp.json?v=1", cromos: "../datos/cromos-hp.json", arte: "../../assets/juegos/cromos/",
    mago: "../../assets/juegos/timo/mcgonagall-", voz: "../../assets/juegos/timo/voz/", sfx: "../../assets/juegos/timo/sfx/", musica: "../../assets/juegos/timo/musica.mp3?v=2", audio: "../../assets/sombrero/audio/", fondoTarjeta: "../../assets/sombrero/gran-salon.webp",
    claveVistas: "bm_timo_hp_vistas", enlace: "https://boomart.pe/juegos/timo/",
  };
  const PLAN = [1, 1, 1, 2, 2, 2, 3, 3, 3, 4];
  const SEG = 20, MULT = { 1: 1, 2: 1.2, 3: 1.5, 4: 2 };
  const NOMBRE_DIF = { 1: "Fácil", 2: "Media", 3: "Difícil", 4: "Legendaria" };
  const NOTAS = [
    { min: 9, letra: "E", n: "Extraordinario", marco: 3, mago: "triunfo", frase: "¡Diez puntos para tu casa! Hasta yo estoy impresionada." },
    { min: 6, letra: "S", n: "Supera las expectativas", marco: 2, mago: "emocionado", frase: "Muy bien… aunque sé que puedes dar más." },
    { min: 4, letra: "A", n: "Aceptable", marco: 1, mago: "guino", frase: "Aprobaste… pero te convendría abrir más los libros." },
    { min: 0, letra: "T", n: "Troll", marco: 0, mago: "riendo", frase: "¿Estuviste durmiendo en mis clases? Inténtalo otra vez." },
  ];
  const BIEN = ["¡Correcto!", "¡Brillante!", "¡Diez puntos para tu casa!", "¡Exacto!", "¡Así se hace!", "¡Impecable!"];
  const MAL = ["¡Uy! No era esa…", "¡Casi!", "Mmm, no…", "¡Error de principiante!"];
  const HECHIZO_BIEN = ["¡Lumos!", "¡Accio puntos!", "¡Brillante!", "¡Correcto!"];

  const $ = (id) => document.getElementById(id);
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const azar = (l) => l[Math.floor(Math.random() * l.length)];
  const barajar = (l) => { l = l.slice(); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
  const ga = (n, p) => { try { if (window.gtag) gtag("event", n, p || {}); } catch (_) {} };
  const bt = (n, p) => { try { if (window.BoomartTrack) window.BoomartTrack.event(n, p); } catch (_) {} };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const reducido = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  Cromos.inicia({ datos: TEMA.cromos, arte: TEMA.arte });

  // ---------- la examinadora (McGonagall) ----------
  let gestoActual = "base";
  ["base", "pensando", "intrigado", "sorprendido", "picaro", "leyendo", "senala", "triunfo", "riendo", "confundido", "derrotado", "guino", "escucha", "dudoso", "emocionado", "saluda"]
    .forEach((g) => { const i = new Image(); i.src = TEMA.mago + g + ".webp"; });
  function gesto(g) {
    if (g === gestoActual) return;
    gestoActual = g;
    const el = $("merlinImg"); el.src = TEMA.mago + g + ".webp";
    el.classList.remove("cambia"); void el.offsetWidth; el.classList.add("cambia");
  }

  // ---------- sonido ----------
  let sonido = true, ctxA = null, musica = null, gMus = null;
  const BUF = {};
  function cargaBuf(url) {
    if (!ctxA) return Promise.reject("sin audio");
    if (!BUF[url]) BUF[url] = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then((b) => new Promise((ok, no) => ctxA.decodeAudioData(b, ok, no)));
    return BUF[url];
  }
  function suena(n, vol = 0.7) {
    if (!sonido || !ctxA) return;
    cargaBuf(TEMA.audio + n + ".mp3").then((b) => { const s = ctxA.createBufferSource(), g = ctxA.createGain(); s.buffer = b; g.gain.value = vol; s.connect(g); g.connect(ctxA.destination); s.start(); }).catch(() => {});
  }
  function sfx(n, vol) {
    if (!sonido || !ctxA) return;
    cargaBuf(TEMA.sfx + n + ".mp3").then((b) => { const s = ctxA.createBufferSource(), g = ctxA.createGain(); s.buffer = b; g.gain.value = vol; s.connect(g); g.connect(ctxA.destination); s.start(); }).catch(() => {});
  }
  function golpe(frec, seg, vol, cuando) {
    if (!sonido || !ctxA) return;
    const t = ctxA.currentTime + (cuando || 0), o = ctxA.createOscillator(), g = ctxA.createGain();
    o.type = "sine"; o.frequency.setValueAtTime(frec, t); o.frequency.exponentialRampToValueAtTime(frec * 0.6, t + seg);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + seg);
    o.connect(g); g.connect(ctxA.destination); o.start(t); o.stop(t + seg + 0.02);
  }
  const latido = () => { golpe(78, 0.16, 0.5); golpe(66, 0.2, 0.36, 0.2); };
  // música en bucle sin cortes (con <audio> el mp3 deja un hueco en cada vuelta)
  function musicaEnBucle() {
    let fuente = null, quiere = false;
    return {
      play() {
        quiere = true;
        cargaBuf(TEMA.musica).then((b) => {
          if (!quiere || fuente) return;
          fuente = ctxA.createBufferSource(); fuente.buffer = b; fuente.loop = true; fuente.connect(gMus); fuente.start();
        }).catch(() => {});
      },
      pause() { quiere = false; if (fuente) { try { fuente.stop(); } catch (_) {} fuente = null; } },
    };
  }
  function iniciaAudio() {
    try {
      if (!ctxA) { const C = window.AudioContext || window.webkitAudioContext; if (C) ctxA = new C(); }
      if (ctxA && ctxA.state === "suspended") ctxA.resume();
      ["tap", "magia", "brillo", "hechizo", "pop", "redoble", "fanfarria", "ovacion", "pergamino"].forEach((n) => cargaBuf(TEMA.audio + n + ".mp3").catch(() => {}));
      if (!musica && ctxA) {
        gMus = ctxA.createGain(); gMus.gain.value = 0.18; gMus.connect(ctxA.destination);
        musica = musicaEnBucle();
      }
      if (sonido && musica) musica.play();
    } catch (_) {}
  }
  $("sonido").addEventListener("click", () => {
    sonido = !sonido; $("sonido").textContent = sonido ? "🔊" : "🔇";
    if (!sonido) callaVoz();
    if (musica) { if (sonido) musica.play(); else musica.pause(); }
  });

  // ---------- voz de la profesora (ElevenLabs; los subtítulos y gestos siguen los tiempos de cada palabra) ----------
  const VOZ = {
    intro: [[0, "¡Silencio, por favor!", "senala"], [1.84, "Soy la profesora McGonagall.", "saluda"], [4.0, "Diez preguntas, veinte segundos para cada una…", "leyendo"],
      [7.36, "…y nada de copiar con la varita.", "picaro"], [9.6, "¡Que comience el examen!", "triunfo"]],
    otra: [[0, "¿Otra vez por aquí?", "dudoso"], [1.84, "Muy bien. Veamos si esta vez estudiaste.", "guino"]],
  };
  const CRUDO = {}, DEC = {};
  function pide(n) {
    if (!CRUDO[n]) CRUDO[n] = fetch(TEMA.voz + n + ".mp3").then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    return CRUDO[n];
  }
  ["intro", "otra", "revisa", "nota-e", "nota-s", "nota-a", "nota-t"].forEach(pide);
  function bufVoz(n) {
    if (!ctxA) return Promise.resolve(null);
    pide(n);
    if (!DEC[n]) DEC[n] = CRUDO[n].then((b) => (b ? new Promise((ok) => ctxA.decodeAudioData(b.slice(0), ok, () => ok(null))) : null));
    return DEC[n];
  }
  let vozActual = null;
  function bajaMusica() { if (gMus && ctxA) gMus.gain.setTargetAtTime(0.05, ctxA.currentTime, 0.12); }
  function subeMusica() { if (gMus && ctxA) gMus.gain.setTargetAtTime(0.18, ctxA.currentTime, 0.4); }
  function callaVoz() { const s = vozActual; vozActual = null; if (s) { try { s.stop(); } catch (_) {} } subeMusica(); }
  // dice una frase; resuelve true al terminar, false si no hay sonido o no cargó a tiempo
  function habla(n, alEmpezar) {
    return new Promise(async (fin) => {
      if (!sonido || !ctxA) return fin(false);
      const b = await Promise.race([bufVoz(n), espera(2500).then(() => null)]);
      if (!b || !sonido) return fin(false);
      callaVoz();
      const s = ctxA.createBufferSource(); s.buffer = b; s.connect(ctxA.destination);
      vozActual = s; bajaMusica();
      s.onended = () => { if (vozActual === s) { vozActual = null; subeMusica(); } fin(true); };
      if (alEmpezar) alEmpezar();
      s.start();
    });
  }
  // frase larga con subtítulos y gestos al ritmo de la voz; se puede saltar
  async function presenta(n) {
    const timers = [], btn = $("saltar");
    let corta;
    const saltado = new Promise((ok) => (corta = ok));
    btn.onclick = () => { timers.forEach(clearTimeout); callaVoz(); corta("saltado"); };
    const r = await Promise.race([habla(n, () => {
      btn.classList.remove("t-oculto");
      VOZ[n].forEach(([t, txt, g]) => timers.push(setTimeout(() => { gesto(g); decir("", txt); }, t * 1000)));
    }), saltado]);
    btn.classList.add("t-oculto"); timers.forEach(clearTimeout);
    return r;
  }

  // ---------- pantalla completa al jugar (como en el juego de Merlín: no depende de que la página baje) ----------
  let jugando = false;
  const altoVisible = () => Math.round((window.visualViewport && window.visualViewport.height) || window.innerHeight);
  function alto() {
    const s = $("stage"), h = document.querySelector(".site-header");
    s.style.height = jugando ? altoVisible() + "px" : Math.max(560, Math.min(altoVisible() - (h ? h.offsetHeight : 0), window.innerWidth >= 900 ? 900 : 980)) + "px";
  }
  function modoJuego(on) {
    jugando = on;
    document.documentElement.classList.toggle("t-jugando", on);
    $("stage").classList.toggle("jugando", on);
    if (on) window.scrollTo(0, 0);
    ajusta();
  }

  // ---------- chispas ----------
  const cv = $("fx"), cx = cv.getContext("2d");
  let parts = [], anim = 0;
  function ajusta() { alto(); const r = $("stage").getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1); cv.width = r.width * d; cv.height = r.height * d; cx.setTransform(d, 0, 0, d, 0, 0); }
  window.addEventListener("resize", ajusta);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", ajusta);
  function posEn(el, fy = 0.5) { const s = $("stage").getBoundingClientRect(), r = el.getBoundingClientRect(); return { x: r.left - s.left + r.width / 2, y: r.top - s.top + r.height * fy }; }
  function chispa(o) { parts.push(Object.assign({ t: 0, vida: 60, tam: 3, color: "#ffe7a3", vx: 0, vy: 0, g: 0.05 }, o)); if (!anim) anim = requestAnimationFrame(dibuja); }
  function estallido(x, y, n = 26, colores = ["#ffe7a3", "#f2c96b", "#ffffff", "#c9a7ff"]) {
    if (reducido) return;
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = 1.5 + Math.random() * 4.5; chispa({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.5, vida: 40 + Math.random() * 30, tam: 1.5 + Math.random() * 3, color: azar(colores), estrella: Math.random() < 0.3 }); }
  }
  function confeti() {
    if (reducido) return;
    const r = $("stage").getBoundingClientRect();
    for (let i = 0; i < 150; i++) chispa({ x: r.width / 2 + (Math.random() - 0.5) * 80, y: r.height * 0.45, vx: (Math.random() - 0.5) * 14, vy: -6 - Math.random() * 9, g: 0.22, vida: 90 + Math.random() * 40, tam: 2.5 + Math.random() * 3, color: azar(["#f2c96b", "#ffffff", "#c9a7ff", "#ff6b6b", "#6bd4ff"]), estrella: Math.random() < 0.4 });
  }
  function dibuja() {
    const r = $("stage").getBoundingClientRect();
    cx.clearRect(0, 0, r.width, r.height);
    parts = parts.filter((p) => p.t < p.vida);
    for (const p of parts) {
      p.t++; p.vy += p.g; p.x += p.vx; p.y += p.vy; p.vx *= 0.985;
      cx.globalAlpha = Math.max(0, 1 - p.t / p.vida) * 0.9 + 0.1; cx.fillStyle = p.color; cx.beginPath();
      if (p.estrella) { for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; cx.lineTo(p.x + Math.cos(a) * p.tam * 2.4, p.y + Math.sin(a) * p.tam * 2.4); cx.lineTo(p.x + Math.cos(a + .78) * p.tam * .6, p.y + Math.sin(a + .78) * p.tam * .6); } }
      else cx.arc(p.x, p.y, p.tam, 0, 7);
      cx.fill();
    }
    cx.globalAlpha = 1;
    anim = parts.length ? requestAnimationFrame(dibuja) : 0;
  }
  setInterval(() => { if (reducido) return; const r = $("stage").getBoundingClientRect(); chispa({ x: Math.random() * r.width, y: r.height * (0.25 + Math.random() * 0.6), vy: -0.3, g: 0, vida: 150, tam: 1 + Math.random() * 1.5, color: azar(["#fff3c4", "#d9c2ff"]), estrella: Math.random() < 0.3 }); }, 420);
  function destello() { const f = $("flash"); f.classList.remove("on"); void f.offsetWidth; f.classList.add("on"); }
  function hechizo(texto, x, y, malo) {
    if (reducido) return;
    const d = document.createElement("span"); d.className = "t-hechizo" + (malo ? " malo" : ""); d.textContent = texto; d.style.left = x + "px"; d.style.top = y + "px";
    $("stage").appendChild(d); setTimeout(() => d.remove(), 1500);
  }

  // ---------- globo ----------
  let escribiendo = 0;
  async function decir(reac, preg, dato) {
    const id = ++escribiendo, g = $("globo");
    g.classList.remove("pop"); void g.offsetWidth; g.classList.add("pop");
    $("reac").textContent = reac || ""; $("dato").textContent = dato || ""; $("preg").textContent = "";
    if (!preg) return;
    if (reducido) { $("preg").textContent = preg; return; }
    for (let i = 1; i <= preg.length; i++) { if (id !== escribiendo) return; $("preg").textContent = preg.slice(0, i); await espera(preg[i - 1] === " " ? 4 : 9); }
  }

  // ---------- datos ----------
  let BANCO = null;
  const cargar = fetch(TEMA.preguntas).then((r) => r.json()).then((d) => { BANCO = d.preguntas; });
  function vistas() { try { return JSON.parse(localStorage.getItem(TEMA.claveVistas) || "[]"); } catch (_) { return []; } }
  function eligeExamen() {
    const v = new Set(vistas()), usadas = new Set();
    return PLAN.map((dif) => {
      const todas = BANCO.filter((q) => q.d === dif && !usadas.has(q.id));
      const nuevas = todas.filter((q) => !v.has(q.id));
      const q = azar(nuevas.length ? nuevas : todas);
      usadas.add(q.id);
      return q;
    });
  }
  function recuerda(ids) { try { const l = vistas().concat(ids).slice(-90); localStorage.setItem(TEMA.claveVistas, JSON.stringify(l)); } catch (_) {} }

  // ---------- examen ----------
  let examen = [], i = 0, aciertos = 0, puntos = 0, racha = 0, mejorRacha = 0, reloj = 0, inicioQ = 0, respondida = false, inicioMs = 0;

  let sesion = 0, primeraVez = true;
  Escenario.monta($("stage"), () => sfx("trueno", 0.35));
  $("empezar").addEventListener("click", async () => {
    iniciaAudio(); suena("pergamino", 0.6);
    const b = posEn($("empezar")); estallido(b.x, b.y, 40);
    await cargar;
    examen = eligeExamen(); i = 0; aciertos = 0; puntos = 0; racha = 0; mejorRacha = 0; inicioMs = Date.now();
    $("puntos").textContent = "0";
    $("portada").classList.add("t-oculto");
    ["top", "reloj", "panel"].forEach((id) => $(id).classList.remove("t-oculto"));
    modoJuego(true);
    gesto("guino"); destello();
    ga("timo_inicio", {});
    const mia = ++sesion, cual = primeraVez ? "intro" : "otra"; primeraVez = false;
    const dijo = await presenta(cual);
    if (mia !== sesion) return;
    if (dijo === false) { await decir("Silencio en la torre…", "¡Que empiece el examen! Pluma en mano."); await espera(1300); }
    else await espera(350);
    if (mia !== sesion) return;
    pregunta();
  });

  function pregunta() {
    const q = examen[i];
    respondida = false;
    $("num").textContent = (i + 1) + "/10";
    $("dif").textContent = NOMBRE_DIF[q.d]; $("dif").className = "t-chip d" + q.d;
    gesto(q.d === 4 ? "picaro" : azar(["escucha", "intrigado", "pensando"]));
    $("siguiente").classList.add("t-oculto");
    const ops = barajar([q.ok, ...q.no]);
    $("opciones").innerHTML = ops.map((t, k) => '<button type="button" class="t-op" data-t="' + esc(t) + '"><b>' + "ABCD"[k] + "</b><span>" + esc(t) + "</span></button>").join("");
    $("opciones").querySelectorAll(".t-op").forEach((b) => b.addEventListener("click", () => responde(b)));
    decir(q.d === 4 ? "Pregunta legendaria… solo para fans de verdad." : "", q.q);
    if (q.d === 4) { suena("redoble", 0.4); Escenario.rayo(); }
    sfx("hoja", 0.5);
    inicioQ = 0;
    clearInterval(reloj);
    $("reloj").classList.remove("poco");
    $("arena").style.transform = "scaleX(1)";
    Escenario.reloj(1, false); Escenario.tension(false);
    pide("d/" + q.id); if (examen[i + 1]) pide("q/" + examen[i + 1].id);
    const mia = sesion, num = i;
    habla("q/" + q.id).then(() => { if (mia === sesion && num === i && !respondida && !inicioQ) arrancaReloj(); });
  }
  // reloj de arena: cuenta con la hora real (sigue bien aunque el navegador frene la página)
  function arrancaReloj() {
    inicioQ = Date.now();
    let ultimoLatido = 0;
    clearInterval(reloj);
    reloj = setInterval(() => {
      const quedan = Math.max(0, SEG - (Date.now() - inicioQ) / 1000);
      $("arena").style.transform = "scaleX(" + (quedan / SEG) + ")";
      $("reloj").classList.toggle("poco", quedan <= 7);
      Escenario.reloj(quedan / SEG, true); Escenario.tension(quedan <= 7);
      if (quedan <= 7 && quedan > 0 && Date.now() - ultimoLatido > (quedan <= 3 ? 550 : 1000)) { ultimoLatido = Date.now(); latido(); }
      if (quedan <= 0) { clearInterval(reloj); responde(null); }
    }, 100);
  }

  function responde(boton) {
    if (respondida) return;
    respondida = true;
    clearInterval(reloj);
    const q = examen[i], quedan = inicioQ ? Math.max(0, SEG - (Date.now() - inicioQ) / 1000) : SEG;
    callaVoz(); Escenario.tension(false); Escenario.reloj(quedan / SEG, false);
    const botones = [...$("opciones").querySelectorAll(".t-op")];
    botones.forEach((b) => { b.disabled = true; });
    const correcto = botones.find((b) => b.dataset.t === q.ok);
    const bien = !!boton && boton === correcto;
    const de = boton ? posEn(boton) : posEn($("reloj"));
    if (bien) {
      aciertos++; racha++; mejorRacha = Math.max(mejorRacha, racha);
      const gana = Math.round(100 * MULT[q.d] + Math.min(50, quedan * 2.5) + (racha >= 3 ? 25 * (racha - 2) : 0));
      puntos += gana;
      boton.classList.add("bien");
      estallido(de.x, de.y, 30);
      hechizo(racha >= 3 ? "¡Racha x" + racha + "!" : azar(HECHIZO_BIEN), de.x, de.y - 34);
      const p = $("puntos"); p.textContent = puntos.toLocaleString("es-PE"); p.classList.remove("sube"); void p.offsetWidth; p.classList.add("sube");
      suena(racha >= 3 ? "hechizo" : "brillo", 0.55);
      Escenario.acierto();
      if (racha >= 3) destello();
      gesto(q.d >= 3 ? azar(["emocionado", "sorprendido"]) : azar(["emocionado", "riendo", "picaro"]));
      decir(azar(BIEN) + " +" + gana, "", q.dato);
    } else {
      racha = 0;
      if (boton) boton.classList.add("mal");
      correcto.classList.add("bien");
      botones.forEach((b) => { if (b !== boton && b !== correcto) b.classList.add("apaga"); });
      hechizo(boton ? "¡Finite!" : "¡Se acabó el tiempo!", de.x, de.y - 34, true);
      suena("pop", 0.7);
      Escenario.fallo();
      gesto(boton ? azar(["confundido", "dudoso", "sorprendido"]) : "dudoso");
      decir((boton ? azar(MAL) : "¡Se acabó el tiempo!") + " Era: «" + q.ok + "».", "", q.dato);
    }
    const mia = sesion, num = i;
    setTimeout(() => { if (mia === sesion && num === i && respondida && !$("panel").classList.contains("t-oculto")) habla("d/" + q.id); }, 650);
    ga("timo_respuesta", { n: i + 1, d: q.d, bien: bien ? 1 : 0 });
    $("siguiente").textContent = i === examen.length - 1 ? "Ver mi nota ▶" : "Siguiente ▶";
    $("siguiente").classList.remove("t-oculto");
  }

  $("siguiente").addEventListener("click", () => {
    suena("tap", 0.6); callaVoz();
    i++;
    if (i < examen.length) pregunta(); else nota();
  });

  // ---------- nota final ----------
  let resultado = null, premio = null;
  async function nota() {
    clearInterval(reloj);
    recuerda(examen.map((q) => q.id));
    const N = NOTAS.find((x) => aciertos >= x.min);
    resultado = N;
    $("panel").classList.add("t-oculto");
    gesto("leyendo");
    decir("Veamos tu examen…", "");
    suena("redoble", 0.6); habla("revisa");
    await espera(reducido ? 100 : 1800);
    gesto(N.mago);
    destello();
    setTimeout(() => habla("nota-" + N.letra.toLowerCase()), N.marco === 3 ? 700 : 150);
    if (N.marco === 3) { Escenario.fiesta(); confeti(); suena("fanfarria", 0.7); setTimeout(() => suena("ovacion", 0.5), 400); }
    else if (N.marco) { suena("hechizo", 0.6); estallido(posEn($("merlinImg"), 0.3).x, posEn($("merlinImg"), 0.3).y, 40); }
    else suena("pop", 0.7);
    $("notaLetra").textContent = N.letra;
    $("notaTitulo").textContent = N.n;
    $("notaDatos").textContent = aciertos + " de 10 aciertos · " + puntos.toLocaleString("es-PE") + " puntos" + (mejorRacha >= 3 ? " · racha de " + mejorRacha : "");
    $("notaFrase").textContent = N.frase;
    $("cromoZona").classList.add("t-oculto"); $("cromoTxt").classList.add("t-oculto");
    $("globo").classList.add("t-oculto");
    $("nota").classList.remove("t-oculto");
    Cromos.registraPartida(puntos);
    ga("timo_nota", { nota: N.letra, aciertos, puntos, segundos: Math.round((Date.now() - inicioMs) / 1000) });
    premio = null;
    if (N.marco) {
      premio = await Cromos.otorga(N.marco);
      $("giro").className = "t-giro";
      $("giro").innerHTML = Cromos.reverso() + Cromos.html(premio.cromo, premio.marco);
      $("cromoZona").classList.remove("t-oculto");
      await espera(reducido ? 50 : 900);
      $("giro").classList.add("vuelta");
      suena("brillo", 0.6);
      $("cromoTxt").textContent = premio.completo ? "¡Completaste el álbum! 🏆" : premio.nuevo ? "¡Cromo nuevo! (" + premio.total + " de " + premio.de + ")" : premio.mejora ? "¡Mejoraste tu cromo a " + Cromos.MARCO[premio.marco].toLowerCase() + "!" : "Repetido… ¡pero suma a tu colección!";
      $("cromoTxt").classList.remove("t-oculto");
      ga("timo_cromo", { cromo: premio.cromo.id, marco: premio.marco, nuevo: premio.nuevo ? 1 : 0 });
    }
  }
  $("notaSeguir").addEventListener("click", () => {
    $("nota").classList.add("t-oculto");
    $("globo").classList.remove("t-oculto");
    decir("¡Gracias por rendir el TIMO!", resultado.marco ? "Tu cromo ya está en tu álbum." : "La próxima seguro apruebas.");
    modoJuego(false);
    ["top", "reloj"].forEach((id) => $(id).classList.add("t-oculto"));
    $("fTitulo").textContent = "Sacaste «" + resultado.n + "»";
    $("fSub").textContent = aciertos + " de 10 aciertos y " + puntos.toLocaleString("es-PE") + " puntos. " + (resultado.marco ? "¿Tus amigos sacarán más?" : "¡Revancha!");
    $("final").classList.remove("t-oculto");
    productos();
    setTimeout(() => $("final").scrollIntoView({ behavior: reducido ? "auto" : "smooth", block: "start" }), 300);
  });
  $("salir").addEventListener("click", () => {
    clearInterval(reloj); escribiendo++; sesion++; callaVoz(); Escenario.tension(false); Escenario.reloj(1, false); $("saltar").classList.add("t-oculto");
    modoJuego(false);
    ["top", "reloj", "panel", "nota", "final"].forEach((id) => $(id).classList.add("t-oculto"));
    $("globo").classList.remove("t-oculto");
    $("portada").classList.remove("t-oculto");
    gesto("base");
    decir("", "¡Vuelve cuando quieras, joven mago!");
    ga("timo_salir", { n: i + 1 });
  });
  $("bOtra").addEventListener("click", () => {
    $("final").classList.add("t-oculto");
    $("portada").classList.remove("t-oculto");
    window.scrollTo(0, 0);
    $("empezar").click();
    ga("timo_otra", {});
  });

  // ---------- productos ----------
  const COMUNES = ["castillo-de-hogwarts", "ajedrez-de-hogwarts-4-casas", "lampara-sombrero-seleccionador", "fawkes-fenix-de-dumbledore", "lampara-lunar-hogwarts", "figura-chibi-dobby"];
  async function productos() {
    let todos = [];
    try { todos = await (await fetch("../../data/products.json")).json(); } catch (_) {}
    const porId = Object.fromEntries((Array.isArray(todos) ? todos : []).map((p) => [p.id, p]));
    $("fProductos").innerHTML = COMUNES.filter((id) => porId[id]).map((id) => {
      const p = porId[id], nom = String(p.name || "").replace(/\s*[–-]\s*Harry Potter\s*$/i, "");
      return '<a class="t-prod" data-id="' + esc(id) + '" href="../../producto/' + encodeURIComponent(id) + '/?src=timo"><img loading="lazy" src="../../' + esc(p.image) + '" alt="' + esc(nom) + '"><span>' + esc(nom) + "</span></a>";
    }).join("");
    $("fProductos").querySelectorAll(".t-prod").forEach((a) => a.addEventListener("click", () => { bt("ver_producto", { p: a.dataset.id, o: "timo" }); ga("timo_producto", { producto: a.dataset.id }); }));
  }

  // ---------- compartir ----------
  const texto = () => "Saqué «" + resultado.n.toUpperCase() + "» en el TIMO de Harry Potter (" + aciertos + "/10) 🧙✨ ¿Qué tan fan eres tú? 👉 ";
  function cargaImg(src) { return new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src; }); }
  function envuelve(x, t, cxm, y, ancho, a) { const pal = t.split(" "); let l = "", ls = []; for (const p of pal) { const pr = l ? l + " " + p : p; if (x.measureText(pr).width > ancho && l) { ls.push(l); l = p; } else l = pr; } ls.push(l); ls.forEach((s, k) => x.fillText(s, cxm, y + k * a)); return y + ls.length * a; }
  async function tarjeta() {
    const W = 1080, H = 1920, c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d");
    try { await Promise.all([document.fonts.load('900 100px "Cinzel"'), document.fonts.load('900 80px "Barlow Condensed"'), document.fonts.load('italic 60px "IM Fell English"')]); } catch (_) {}
    const [fondo, mago, logo, arte] = await Promise.all([cargaImg("data:image/svg+xml;charset=utf-8," + encodeURIComponent(Escenario.xml().replace("<svg ", '<svg width="1200" height="800" '))), cargaImg(TEMA.mago + resultado.mago + ".webp"), cargaImg("../../assets/boomart-logo.svg"), premio ? cargaImg(TEMA.arte + premio.cromo.id + ".webp") : null]);
    if (fondo) { const k = Math.max(W / fondo.width, H / fondo.height); x.drawImage(fondo, (W - fondo.width * k) / 2, (H - fondo.height * k) / 2, fondo.width * k, fondo.height * k); }
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "rgba(8,6,18,.82)"); g.addColorStop(.45, "rgba(8,6,18,.45)"); g.addColorStop(1, "rgba(8,6,18,.95)"); x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.textAlign = "center";
    x.fillStyle = "#cfc4ee"; x.font = '700 44px "Cinzel", serif'; x.fillText("EL TIMO DE HARRY POTTER", W / 2, 140);
    x.fillStyle = "#ffffff"; x.font = 'italic 54px "IM Fell English", serif'; x.fillText("Mi nota fue…", W / 2, 230);
    x.fillStyle = "#f2c96b"; x.font = '900 112px "Cinzel", serif';
    let y = envuelve(x, resultado.n.toUpperCase(), W / 2, 360, 980, 118);
    x.fillStyle = "#ffffff"; x.font = '800 60px "Barlow Condensed", sans-serif'; x.fillText(aciertos + " DE 10 · " + puntos.toLocaleString("es-PE") + " PUNTOS", W / 2, y + 20);
    if (arte && premio) {
      const cw = 420, ch = 588, cx0 = (W - cw) / 2, cy0 = y + 80;
      const col = { 1: ["#8a5a2b", "#e3a96b"], 2: ["#8d97a8", "#f4f7fb"], 3: ["#b8862b", "#fff1b8"] }[premio.marco];
      const gm = x.createLinearGradient(cx0, cy0, cx0 + cw, cy0 + ch); gm.addColorStop(0, col[0]); gm.addColorStop(.4, col[1]); gm.addColorStop(1, col[0]);
      x.fillStyle = gm; x.fillRect(cx0, cy0, cw, ch);
      x.fillStyle = "#1a1230"; x.fillRect(cx0 + 22, cy0 + 22, cw - 44, ch - 44);
      x.drawImage(arte, cx0 + 22, cy0 + 22, cw - 44, cw - 44);
      x.fillStyle = "#fff3d0"; x.font = '900 40px "Cinzel", serif'; envuelve(x, premio.cromo.n, W / 2, cy0 + cw + 30, cw - 70, 44);
    } else if (mago) { const w = 760, h = mago.height * w / mago.width; x.drawImage(mago, (W - w) / 2, y + 60, w, h); }
    x.fillStyle = "rgba(8,6,18,.9)"; x.fillRect(0, H - 320, W, 320);
    x.fillStyle = "#ffffff"; x.font = '900 70px "Barlow Condensed", sans-serif'; x.fillText("¿QUÉ TAN FAN ERES TÚ?", W / 2, H - 210);
    x.fillStyle = "#f2c96b"; x.font = '800 58px "Barlow Condensed", sans-serif'; x.fillText("BOOMART.PE/JUEGOS", W / 2, H - 132);
    if (logo) x.drawImage(logo, W / 2 - 90, H - 100, 180, 180 * logo.height / logo.width);
    return new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.9));
  }
  $("bImagen").addEventListener("click", async () => {
    const b = await tarjeta(), f = new File([b], "timo-harry-potter.jpg", { type: "image/jpeg" });
    ga("timo_compartir", { tipo: "imagen", nota: resultado.letra }); bt("compartir", { o: "timo", t: "imagen" });
    const t = texto() + TEMA.enlace + "?src=tarjeta";
    if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], text: t }); } catch (_) {} return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "timo-harry-potter.jpg"; a.click();
  });
  $("bReto").addEventListener("click", async () => {
    const t = texto() + TEMA.enlace + "?src=reto";
    ga("timo_compartir", { tipo: "enlace", nota: resultado.letra }); bt("compartir", { o: "timo", t: "enlace" });
    if (navigator.share) { try { await navigator.share({ text: t }); } catch (_) {} return; }
    location.href = "https://wa.me/?text=" + encodeURIComponent(t);
  });

  // portada: cuántos cromos tiene ya
  Cromos.progreso().then((p) => { if (p.tiene) $("linkAlbum").textContent = "🃏 Mi álbum: " + p.tiene + " de " + p.de + " cromos"; }).catch(() => {});
  ajusta();
})();
