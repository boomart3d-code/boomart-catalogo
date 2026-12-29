/*
 * Dumbledore adivina tu personaje (boomart.pe/adivina) — 29-dic-2026.
 * Motor: igual que adivina/personajes.py (que también lo simula). Cada personaje tiene un valor por pregunta
 * (1 sí, 0,5 dudoso, 0 no); cada respuesta multiplica la probabilidad de cada personaje por la verosimilitud de esa
 * respuesta, y la siguiente pregunta es la que más reduce la incertidumbre (ganancia de información).
 * Nada se descarta por una respuesta equivocada: solo baja su probabilidad.
 * Medición: GA4 (adivina_*) y BoomartTrack (compartir / ver_producto, origen adivina). Las respuestas no salen del
 * navegador; solo si el director pierde se manda el nombre del personaje que escribió el jugador (anónimo).
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const AS = "../assets/sombrero/", AA = "../assets/adivina/";
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const azar = (l) => l[Math.floor(Math.random() * l.length)];
  const ga = (n, p) => { try { if (window.gtag) gtag("event", n, p || {}); } catch (_) {} };
  const bt = (n, p) => { try { if (window.BoomartTrack) window.BoomartTrack.event(n, p); } catch (_) {} };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const reducido = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const UMBRAL = 0.85, MIN_PREG = 5, MAX_PRIMERA = 25, MAS_TRAS_FALLO = 6, MAX_INTENTOS = 3, MAX_TOTAL = 40;
  const RESP = { si: 0, psi: 1, nose: 2, pno: 3, no: 4 };

  // ---------- gestos del director ----------
  const GESTOS = ["base", "pensando", "intrigado", "sorprendido", "picaro", "leyendo", "senala", "triunfo", "riendo", "confundido", "derrotado", "guino", "escucha", "dudoso", "emocionado", "legeremens"];
  const imgs = {};
  function precargaGestos() { GESTOS.forEach((g) => { const i = new Image(); i.src = AA + "director-" + g + ".webp"; imgs[g] = i; }); }
  let gestoActual = "base";
  function gesto(g) {
    if (g === "derrotado" && imgs.derrotado && imgs.derrotado.complete && !imgs.derrotado.naturalWidth) g = "guino";
    if (g === gestoActual) return;
    gestoActual = g;
    const el = $("merlinImg");
    el.src = AA + "director-" + g + ".webp";
    el.classList.remove("cambia"); void el.offsetWidth; el.classList.add("cambia");
  }

  // ---------- frases ----------
  const FR = {
    bienvenida: ["Muy bien… piensa en tu personaje, no me digas cuál. Yo usaré Legeremancia.", "Cien años adivinando secretos en este castillo. Veamos qué escondes en esa cabeza.", "Siéntate, joven mago. El fénix no muerde… casi nunca."],
    normal: ["Mmm…", "Interesante…", "Ajá…", "Ya veo, ya veo…", "Sigue, sigue…", "Lo anoto en mi pergamino…", "Mis barbas presienten algo…", "El pensadero se está agitando…", "Los retratos ya están murmurando…", "Esto me lo diría el Sombrero Seleccionador…", "Hmm, que no se entere Peeves…", "Fawkes, toma nota…"],
    nose: ["¿No sabes? Tranquilo: yo sí sabré.", "Hasta los magos dudan a veces…", "Bah, ni Hermione lo sabría todo.", "No importa: tengo más preguntas que libros la biblioteca."],
    cerca: ["¡Ya casi lo tengo!", "Lo estoy viendo en tu mente…", "Uy, uy, uy… caliente, caliente.", "¡Por las barbas de Merlín!", "El pensadero ya muestra una silueta…", "Ni con un giratiempo llegarías tan rápido como yo."],
    sorpresa: ["¡Eso no me lo esperaba!", "¡Vaya! Me cambiaste los planes.", "¡Ajá! Eso descarta a mi favorito.", "¡Cáspita! Eso no lo vio venir ni Trelawney."],
    fallo: ["¿¡No!? Imposible… Déjame preguntarte un poco más.", "Me despisté. Hasta los mejores magos fallan un hechizo.", "Ese era mi primer instinto… pero un mago de Gryffindor no se rinde."],
  };
  const usadas = {};
  function frase(tipo) {
    const l = FR[tipo];
    usadas[tipo] = usadas[tipo] || [];
    if (usadas[tipo].length >= l.length) usadas[tipo] = [];
    let f;
    do { f = azar(l); } while (usadas[tipo].includes(f) && usadas[tipo].length < l.length);
    usadas[tipo].push(f);
    return f;
  }

  // ---------- sonido ----------
  let sonido = true, ctxA = null, musica = null, gMus = null;
  const BUF = {};
  function cargaBuf(url) {
    if (!ctxA) return Promise.reject("sin audio");
    if (!BUF[url]) BUF[url] = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then((b) => new Promise((ok, no) => ctxA.decodeAudioData(b, ok, no)));
    return BUF[url];
  }
  function suena(nombre, vol = 0.7) {
    if (!sonido || !ctxA) return;
    cargaBuf(AS + "audio/" + nombre + ".mp3").then((b) => {
      const s = ctxA.createBufferSource(), g = ctxA.createGain();
      s.buffer = b; g.gain.value = vol; s.connect(g); g.connect(ctxA.destination); s.start();
    }).catch(() => {});
  }
  function iniciaAudio() {
    try {
      if (!ctxA) { const C = window.AudioContext || window.webkitAudioContext; if (C) ctxA = new C(); }
      if (ctxA && ctxA.state === "suspended") ctxA.resume();
      ["tap", "magia", "brillo", "hechizo", "pop", "redoble", "fanfarria", "ovacion", "pergamino"].forEach((n) => cargaBuf(AS + "audio/" + n + ".mp3").catch(() => {}));
      Object.keys(FR).forEach((t) => FR[t].forEach((_, i) => cargaBuf(rutaVoz(t + "-" + (i + 1))).catch(() => {})));
      if (!musica) {
        musica = new Audio(AS + "audio/musica.mp3"); musica.loop = true; musica.crossOrigin = "anonymous";
        if (ctxA && ctxA.createMediaElementSource) {
          const src = ctxA.createMediaElementSource(musica); gMus = ctxA.createGain(); gMus.gain.value = 0.2;
          src.connect(gMus); gMus.connect(ctxA.destination);
        } else musica.volume = 0.2;
      }
      if (sonido) musica.play().catch(() => {});
    } catch (_) {}
  }
  $("sonido").addEventListener("click", () => {
    sonido = !sonido;
    $("sonido").textContent = sonido ? "🔊" : "🔇";
    $("sonido").setAttribute("aria-label", sonido ? "Silenciar" : "Activar sonido");
    if (!sonido) calla();
    if (musica) { if (sonido) musica.play().catch(() => {}); else musica.pause(); }
  });

  // ---------- voz del director ----------
  // Una sola voz a la vez: di() pone la frase en la cola y calla() corta todo (al responder, salir o silenciar).
  // Mientras habla, la música baja. Si no hay audio, nada se detiene: el juego sigue con el texto.
  const VOZ = AA + "voz/";
  let turnoVoz = 0, colaVoz = Promise.resolve(), fuenteVoz = null;
  const rutaVoz = (id) => VOZ + id + ".mp3?v=1";
  function volumenMusica(v) { if (gMus) gMus.gain.setTargetAtTime(v, ctxA.currentTime, 0.12); else if (musica) musica.volume = v; }
  function calla() {
    turnoVoz++; colaVoz = Promise.resolve();
    if (fuenteVoz) { try { fuenteVoz.stop(); } catch (_) {} fuenteVoz = null; volumenMusica(0.2); }
  }
  function di(id) {
    const mio = turnoVoz;
    colaVoz = colaVoz.then(async () => {
      if (mio !== turnoVoz || !sonido || !ctxA) return;
      const b = await cargaBuf(rutaVoz(id));
      if (mio !== turnoVoz || !sonido) return;
      await new Promise((fin) => {
        const s = ctxA.createBufferSource(); s.buffer = b; s.connect(ctxA.destination); s.onended = fin;
        fuenteVoz = s; volumenMusica(0.07); s.start();
      });
      if (mio === turnoVoz) { fuenteVoz = null; volumenMusica(0.2); }
    }).catch(() => {});
    return colaVoz;
  }
  const vozDe = (tipo, f) => tipo + "-" + (FR[tipo].indexOf(f) + 1);
  // frase de reacción: se escribe en el globo y el director la dice
  function reacciona(tipo) { const f = frase(tipo); $("reac").textContent = f; di(vozDe(tipo, f)); }
  // espera a que termine la bienvenida (entre 1,5 y 7 segundos); un toque en el globo o en un botón la salta
  let saltar = null, partida = 0;
  function oyeBienvenida(voz) {
    return new Promise((ok) => {
      let hecho = false;
      const fin = () => { if (!hecho) { hecho = true; saltar = null; ok(); } };
      saltar = () => { calla(); fin(); };
      Promise.all([voz, espera(1500)]).then(fin);
      setTimeout(fin, 7000);
    });
  }
  $("globo").addEventListener("click", () => { if (saltar) saltar(); });

  // ---------- efectos (chispas) ----------
  const cv = $("fx"), cx = cv.getContext("2d");
  let parts = [], anim = 0;
  let pantallaCompleta = false;
  // la cabecera de la web: en celular se va al bajar; en computadora queda fija y hay que descontarla siempre
  const cabecera = () => { const h = document.querySelector(".site-header"); if (!h) return { alto: 0, fija: false };
    const p = getComputedStyle(h).position; return { alto: h.offsetHeight, fija: p === "sticky" || p === "fixed" }; };
  // alto visible real (en celular descuenta las barras del navegador, por ejemplo la de abajo de Samsung Internet)
  const altoVisible = () => Math.round((window.visualViewport && window.visualViewport.height) || window.innerHeight);
  function alto() {
    const s = $("stage");
    if (pantallaCompleta) { s.style.height = altoVisible() + "px"; return; }
    s.style.height = Math.max(560, Math.min(altoVisible() - cabecera().alto, window.innerWidth >= 900 ? 900 : 980)) + "px";
  }
  // durante la partida el juego ocupa toda la pantalla, fijo, como una aplicación: no depende de que la página baje
  function modoJuego(on) {
    pantallaCompleta = on;
    document.documentElement.classList.toggle("mago-jugando", on);
    $("stage").classList.toggle("jugando", on);
    if (on) window.scrollTo(0, 0);
    ajusta();
  }
  function ajusta() { alto(); const r = $("stage").getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1); cv.width = r.width * d; cv.height = r.height * d; cx.setTransform(d, 0, 0, d, 0, 0); }
  window.addEventListener("resize", ajusta);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", ajusta);
  function posEn(el, fy = 0.5) { const s = $("stage").getBoundingClientRect(), r = el.getBoundingClientRect(); return { x: r.left - s.left + r.width / 2, y: r.top - s.top + r.height * fy }; }
  function chispa(o) { parts.push(Object.assign({ t: 0, vida: 60, tam: 3, color: "#ffe7a3", vx: 0, vy: 0, g: 0.05 }, o)); if (!anim) anim = requestAnimationFrame(dibuja); }
  function estallido(x, y, n = 26, colores = ["#ffe7a3", "#f2c96b", "#ffffff", "#c9a7ff"]) {
    if (reducido) return;
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = 1.5 + Math.random() * 4.5;
      chispa({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.5, vida: 40 + Math.random() * 30, tam: 1.5 + Math.random() * 3, color: azar(colores) }); }
  }
  function vuela(de, a, n = 16, al = null) {
    if (reducido) { if (al) al(); return; }
    let llegadas = 0;
    for (let i = 0; i < n; i++) {
      const cx1 = (de.x + a.x) / 2 + (Math.random() - 0.5) * 220, cy1 = Math.min(de.y, a.y) - 80 - Math.random() * 120;
      chispa({ ruta: { de, a, c: { x: cx1, y: cy1 } }, vida: 34 + i * 1.6, tam: 2.5 + Math.random() * 2.5, color: azar(["#ffe7a3", "#ffffff", "#f2c96b", "#d9c2ff"]),
        fin: () => { llegadas++; if (llegadas === 1 && al) al(); } });
    }
  }
  function dibuja() {
    const r = $("stage").getBoundingClientRect();
    cx.clearRect(0, 0, r.width, r.height);
    parts = parts.filter((p) => p.t < p.vida);
    for (const p of parts) {
      p.t++;
      let x, y;
      if (p.ruta) {
        const k = Math.min(1, p.t / p.vida), e = k * k * (3 - 2 * k), q = p.ruta;
        x = (1 - e) * (1 - e) * q.de.x + 2 * (1 - e) * e * q.c.x + e * e * q.a.x;
        y = (1 - e) * (1 - e) * q.de.y + 2 * (1 - e) * e * q.c.y + e * e * q.a.y;
        if (p.t >= p.vida && p.fin) { p.fin(); p.fin = null; }
        // estela
        cx.globalAlpha = 0.35; cx.fillStyle = p.color; cx.beginPath(); cx.arc(x, y, p.tam * 2.2, 0, 7); cx.fill();
      } else {
        p.vy += p.g; p.x += p.vx; p.y += p.vy; p.vx *= 0.985; x = p.x; y = p.y;
      }
      cx.globalAlpha = Math.max(0, 1 - p.t / p.vida) * 0.9 + 0.1;
      cx.fillStyle = p.color;
      cx.beginPath();
      if (p.estrella) { for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; cx.lineTo(x + Math.cos(a) * p.tam * 2.4, y + Math.sin(a) * p.tam * 2.4); cx.lineTo(x + Math.cos(a + .78) * p.tam * .6, y + Math.sin(a + .78) * p.tam * .6); } }
      else cx.arc(x, y, p.tam, 0, 7);
      cx.fill();
    }
    cx.globalAlpha = 1;
    anim = parts.length ? requestAnimationFrame(dibuja) : 0;
  }
  function polvo() { // brillitos sueltos en el aire, siempre
    if (reducido) return;
    const r = $("stage").getBoundingClientRect();
    chispa({ x: Math.random() * r.width, y: r.height * (0.2 + Math.random() * 0.7), vx: (Math.random() - 0.5) * 0.3, vy: -0.25 - Math.random() * 0.3, g: 0,
      vida: 160, tam: 1 + Math.random() * 1.6, color: azar(["#fff3c4", "#d9c2ff", "#ffffff"]), estrella: Math.random() < 0.3 });
  }
  setInterval(polvo, 380);
  function confeti() {
    if (reducido) return;
    const r = $("stage").getBoundingClientRect();
    for (let i = 0; i < 140; i++) chispa({ x: r.width / 2 + (Math.random() - 0.5) * 60, y: r.height * 0.45, vx: (Math.random() - 0.5) * 14, vy: -6 - Math.random() * 9, g: 0.22,
      vida: 90 + Math.random() * 40, tam: 2.5 + Math.random() * 3, color: azar(["#f2c96b", "#ffffff", "#c9a7ff", "#ff6b6b", "#6bd4ff"]), estrella: Math.random() < 0.4 });
  }
  const HECHIZOS = { si: ["¡Accio!", "¡Lumos!", "¡Revelio!", "¡Expecto pistas!"], psi: ["¡Lumos!", "¡Revelio!"], no: ["¡Finite!", "¡Evanesco!", "¡Expelliarmus!"], pno: ["¡Finite!", "¡Nox!"], nose: ["¡Confundus!", "¿Lumos?"] };
  function hechizo(texto, x, y) {
    if (reducido) return;
    const d = document.createElement("span"); d.className = "mago-hechizo"; d.textContent = texto;
    d.style.left = x + "px"; d.style.top = y + "px";
    $("stage").appendChild(d);
    setTimeout(() => d.remove(), 1500);
  }
  // la snitch dorada cruza el despacho de vez en cuando
  function snitch() {
    if (reducido || document.hidden) return;
    const s = document.createElement("img"); s.className = "mago-snitch"; s.src = AS + "snitch.webp"; s.alt = "";
    const r = $("stage").getBoundingClientRect(), izq = Math.random() < 0.5;
    s.style.setProperty("--y0", (r.height * (0.12 + Math.random() * 0.3)) + "px");
    s.style.setProperty("--y1", (r.height * (0.1 + Math.random() * 0.45)) + "px");
    s.style.setProperty("--x0", izq ? "-80px" : (r.width + 80) + "px");
    s.style.setProperty("--x1", izq ? (r.width + 80) + "px" : "-80px");
    $("stage").appendChild(s);
    setTimeout(() => s.remove(), 4200);
  }
  setTimeout(snitch, 2500); setInterval(snitch, 21000);
  function destello() { const f = $("flash"); f.classList.remove("on"); void f.offsetWidth; f.classList.add("on"); }
  function aura() { const a = $("aura"); a.classList.remove("on"); void a.offsetWidth; a.classList.add("on"); }
  function aviva() { const s = $("stage"); s.classList.add("aviva"); setTimeout(() => s.classList.remove("aviva"), 700); }

  // velas
  (function velas() {
    const v = $("velas"), n = window.innerWidth > 900 ? 18 : 11;
    for (let i = 0; i < n; i++) {
      const d = document.createElement("span"); d.className = "mago-vela";
      d.style.left = (4 + Math.random() * 92) + "%"; d.style.top = (3 + Math.random() * 34) + "%";
      d.style.animationDelay = (-Math.random() * 6) + "s"; d.style.transform = "scale(" + (0.6 + Math.random() * 0.6) + ")";
      v.appendChild(d);
    }
  })();

  // ---------- texto del globo (se escribe solo) ----------
  let escribiendo = 0;
  async function decir(reac, preg) {
    const id = ++escribiendo;
    const g = $("globo");
    g.classList.remove("pop"); void g.offsetWidth; g.classList.add("pop");
    $("reac").textContent = reac || "";
    $("preg").textContent = "";
    if (!preg) return;
    if (reac) await espera(reducido ? 0 : 450);
    if (reducido) { $("preg").textContent = preg; return; }
    for (let i = 1; i <= preg.length; i++) {
      if (id !== escribiendo) return;
      $("preg").textContent = preg.slice(0, i);
      await espera(preg[i - 1] === " " ? 8 : 18);
    }
  }

  // ---------- datos y motor ----------
  let D = null, LIK = null, NQ = 0, NC = 0;
  const cargar = fetch("personajes.json?v=1").then((r) => r.json()).then((d) => {
    D = d; NQ = d.preguntas.length; NC = d.personajes.length;
    const fila = { 1: d.verosimilitud["1.0"], 0.5: d.verosimilitud["0.5"], 0: d.verosimilitud["0.0"] };
    LIK = d.personajes.map((c) => d.preguntas.map((q) => fila[c.v[q.id] || 0]));
    $("listaPersonajes").innerHTML = d.personajes.map((c) => '<option value="' + esc(c.n) + '">').join("");
  });

  let post = [], hechas = [], historial = [], descartados = new Set(), intentos = 0, limite = MAX_PRIMERA, preguntaActual = -1, ocupado = false, inicioMs = 0;
  let mejorAntes = -1;

  function reinicia() {
    post = D.personajes.map((c) => c.peso);
    hechas = []; historial = []; descartados = new Set(); intentos = 0; limite = MAX_PRIMERA; preguntaActual = -1; mejorAntes = -1;
  }
  function recalcula() { // desde cero con el historial (para «Corregir»)
    post = D.personajes.map((c, i) => (descartados.has(i) ? 0 : c.peso));
    hechas = historial.map((h) => h.q);
    for (const h of historial) aplica(h.q, h.r);
  }
  function aplica(q, r) {
    let m = 0;
    for (let c = 0; c < NC; c++) { post[c] *= LIK[c][q][r]; if (post[c] > m) m = post[c]; }
    if (m > 0) for (let c = 0; c < NC; c++) post[c] /= m;
  }
  function probs() { const t = post.reduce((a, b) => a + b, 0) || 1; return post.map((p) => p / t); }
  function mejor() { let b = -1, v = -1; post.forEach((p, i) => { if (!descartados.has(i) && p > v) { v = p; b = i; } }); return b; }
  function siguientePregunta() {
    const p = probs();
    let h0 = 0; for (const x of p) if (x > 0) h0 -= x * Math.log(x);
    const cand = [];
    for (let q = 0; q < NQ; q++) {
      if (hechas.includes(q)) continue;
      let hc = 0;
      for (let r = 0; r < 5; r++) {
        let s = 0, wl = 0;
        for (let c = 0; c < NC; c++) { const w = p[c] * LIK[c][q][r]; if (w > 0) { s += w; wl += w * Math.log(w); } }
        if (s > 0) hc += s * Math.log(s) - wl;
      }
      if (!hechas.length && !(D.primeras || []).includes(D.preguntas[q].id)) continue;   // la primera, una fácil
      cand.push([(h0 - hc) * (D.preguntas[q].f || 1), q]);
    }
    if (!cand.length) return -1;
    cand.sort((a, b) => b[0] - a[0]);
    // un poco de variedad (las dos mejores casi siempre valen lo mismo)
    return cand.length > 1 && Math.random() < 0.3 && cand[1][0] > cand[0][0] * 0.85 ? cand[1][1] : cand[0][1];
  }

  // ---------- flujo ----------
  const nombreReto = new URLSearchParams(location.search).get("r");
  if (nombreReto && /^\d{1,2}$/.test(nombreReto)) {
    $("reto").textContent = "Tu amigo pensó en un personaje y Dumbledore lo adivinó en " + nombreReto + " preguntas. ¿Podrás ponérsela más difícil?";
    $("reto").classList.remove("mago-oculto");
  }
  precargaGestos();
  ajusta();
  decir("", "¡Bienvenido a mi despacho, joven mago!");

  $("empezar").addEventListener("click", async () => {
    iniciaAudio();
    suena("hechizo", 0.6);
    estallido(posEn($("empezar")).x, posEn($("empezar")).y, 40);
    await cargar;
    reinicia();
    inicioMs = Date.now();
    $("portada").classList.add("mago-oculto");
    modoJuego(true);
    $("top").classList.remove("mago-oculto");
    $("panel").classList.remove("mago-oculto");
    ajusta();
    gesto("guino");
    destello();
    ga("adivina_inicio", { reto: nombreReto ? 1 : 0 });
    bt("juego_inicio", { o: "adivina" });
    const mia = ++partida, saludo = frase("bienvenida");
    calla();
    decir(saludo, "");
    await oyeBienvenida(di(vozDe("bienvenida", saludo)));
    if (mia === partida) preguntar();
  });

  function preguntar() {
    if (!pantallaCompleta) return;                 // salió del juego mientras tanto
    const n = hechas.length;
    const p = probs(), b = mejor();
    const seguro = b >= 0 ? p[b] : 0;
    if (b >= 0 && ((seguro >= UMBRAL && n >= MIN_PREG) || n >= limite || n >= MAX_TOTAL)) return adivinar(b);
    const q = siguientePregunta();
    if (q < 0) return adivinar(b);
    preguntaActual = q;
    $("num").textContent = "Pregunta " + (n + 1);
    $("corregir").disabled = !historial.length;
    decir($("reac").textContent, D.preguntas[q].t);
    di("q-" + D.preguntas[q].id);
    ocupado = false;
    $("panel").classList.remove("espera");
  }

  function medidor() {
    const p = probs(), b = mejor();
    const pct = b >= 0 ? Math.round(p[b] * 100) : 0;
    $("orbeLuz").style.height = Math.max(6, pct) + "%";
    $("orbePct").textContent = pct + " %";
    return { pct, b };
  }

  async function responder(r, boton) {
    if (saltar) return saltar();
    if (ocupado || preguntaActual < 0) return;
    ocupado = true;
    calla();
    $("panel").classList.add("espera");
    const antes = medidor().pct;
    const q = preguntaActual;
    historial.push({ q, r: RESP[r] });
    hechas.push(q);
    aplica(q, RESP[r]);
    // efectos: el botón brilla, las chispas vuelan hasta el director y él reacciona
    boton.classList.remove("toca"); void boton.offsetWidth; boton.classList.add("toca");
    suena(r === "no" || r === "pno" ? "pop" : "tap", 0.8);
    const de = posEn(boton), a = posEn($("merlinImg"), 0.32);
    estallido(de.x, de.y, 22, r === "no" || r === "pno" ? ["#ff9aa2", "#ffffff", "#c9a7ff"] : ["#ffe7a3", "#f2c96b", "#ffffff"]);
    hechizo(azar(HECHIZOS[r]), de.x, de.y - 30);
    // las chispas marcan el ritmo, pero si el navegador pausa las animaciones (pestaña oculta) el juego sigue igual
    await Promise.race([new Promise((ok) => vuela(de, a, 16, ok)), espera(1000)]);
    if (!pantallaCompleta) return;
    const { pct, b } = medidor();
    aura(); aviva();
    suena(pct - antes >= 18 ? "hechizo" : "magia", 0.45);
    if (pct - antes >= 18) { const o = $("orbe"); o.classList.remove("brilla"); void o.offsetWidth; o.classList.add("brilla"); estallido(a.x, a.y, 30); }
    // gesto y frase según cómo va
    let tipo = "normal", g = azar(["escucha", "intrigado", "pensando"]);
    if (r === "nose") { tipo = "nose"; g = azar(["confundido", "dudoso"]); }
    else if (mejorAntes >= 0 && b !== mejorAntes && antes >= 45) { tipo = "sorpresa"; g = "sorprendido"; }
    else if (pct >= 55) { tipo = "cerca"; g = azar(["emocionado", "leyendo", "picaro"]); }
    else if (pct >= 25) g = azar(["picaro", "intrigado", "pensando", "dudoso"]);
    mejorAntes = b;
    gesto(g);
    reacciona(tipo);
    ga("adivina_respuesta", { n: hechas.length });
    await espera(reducido ? 100 : 650);
    preguntar();
  }
  document.querySelectorAll(".mago-r").forEach((b) => b.addEventListener("click", () => responder(b.dataset.r, b)));

  $("corregir").addEventListener("click", () => {
    if (ocupado || !historial.length) return;
    historial.pop();
    recalcula();
    medidor();
    gesto("guino");
    $("reac").textContent = "Corregido. Los magos también se equivocan.";
    calla(); di("corregido");
    suena("pergamino", 0.5);
    preguntar();
  });
  $("reiniciar").addEventListener("click", () => {
    if (saltar) return saltar();
    if (ocupado) return;
    reinicia(); medidor(); gesto("base");
    $("reac").textContent = "Empecemos de nuevo. Piensa en otro… o en el mismo.";
    calla(); di("reinicio");
    preguntar();
  });

  $("salir").addEventListener("click", () => {
    escribiendo++;
    partida++; saltar = null; calla();
    modoJuego(false);
    ["top", "panel", "carta", "perdi", "final"].forEach((id) => $(id).classList.add("mago-oculto"));
    $("globo").classList.remove("mago-oculto");
    $("portada").classList.remove("mago-oculto");
    gesto("base");
    if (D) { reinicia(); medidor(); }
    ocupado = false;
    decir("", "¡Vuelve cuando quieras, joven mago!");
    ga("adivina_salir", { n: hechas.length });
  });

  // ---------- adivinar ----------
  let candidato = -1;
  const s0 = () => posEn($("merlinImg"), 0.3);
  async function adivinar(c) {
    ocupado = true;
    candidato = c;
    $("panel").classList.add("mago-oculto");
    gesto("legeremens");
    decir("¡Legeremens!", "Estoy leyendo tu mente…");
    calla(); di("legeremens");
    hechizo("¡Legeremens!", s0().x, s0().y - 60);
    suena("redoble", 0.6);
    const s = posEn($("merlinImg"), 0.3);
    for (let i = 0; i < 4; i++) { estallido(s.x, s.y, 14, ["#ffffff", "#d9c2ff", "#b0c8ff"]); await espera(reducido ? 50 : 420); }
    if (!pantallaCompleta) return;                 // salió del juego mientras el director leía la mente
    gesto("senala");
    destello(); aura();
    suena("hechizo", 0.7);
    const P = D.personajes[c];
    $("cNombre").textContent = P.n;
    $("cFrase").textContent = P.frase;
    $("cIcono").innerHTML = icono(P);
    $("carta").classList.remove("mago-oculto");
    $("globo").classList.add("mago-oculto");
    di("n-" + P.id);
    intentos++;
  }
  // el objeto que cualquier fan reconoce de cada personaje (junto al escudo de su casa, si tiene)
  const OBJETO = { harry: "⚡", ron: "♟️", hermione: "📚", ginny: "🧹", neville: "🌱", luna: "🌙", fred: "🎆", george: "🎆", percy: "📜", bill: "💰",
    charlie: "🐉", arthur: "🔌", molly: "🧶", dean: "🎨", seamus: "💥", lee: "🎙️", cho: "🧹", cedric: "🏆", wood: "🧹", lavender: "💘", parvati: "🔮",
    padma: "📘", colin: "📷", draco: "🐉", lucius: "🦚", narcissa: "💐", crabbe: "🔥", goyle: "🧱", pansy: "💅", voldemort: "🐍", bellatrix: "🗡️",
    snape: "🧪", slughorn: "🍍", umbridge: "🐱", dumbledore: "🍬", mcgonagall: "🐈", hagrid: "🔑", flitwick: "🪶", sprout: "🌿", lupin: "🌕",
    lockhart: "✨", quirrell: "👳", trelawney: "🔮", moody: "👁️", barty_jr: "🧪", filch: "🧹", pomfrey: "🩹", hooch: "🧹", firenze: "🏹", binns: "📜",
    sirius: "🐕", james: "🦌", lily: "🌸", pettigrew: "🐀", tonks: "💗", kingsley: "🛡️", mundungus: "💰", aberforth: "🐐", fleur: "🦢", krum: "🧹",
    maxime: "🏰", karkaroff: "❄️", fudge: "🎩", scrimgeour: "🦁", crouch_sr: "📜", rita: "🪲", xenophilius: "📰", grindelwald: "🔺", greyback: "🐺",
    ollivander: "🪄", figg: "🐈", newt: "🧳", vernon: "🏠", petunia: "🌷", dudley: "🐷", dobby: "🧦", kreacher: "🧝", winky: "🧝", hedwig: "🦉",
    fawkes: "🔥", buckbeak: "🦅", crookshanks: "🐈", nagini: "🐍", aragog: "🕷️", fluffy: "🐕", norbert: "🐉", basilisco: "🐍", griphook: "💰",
    grawp: "🗿", fang: "🐕", norris: "🐈", trevor: "🐸", dementor: "🌫️", nick: "👻", myrtle: "🚽", peeves: "🤡", baron: "👻", dama_gris: "👻", sombrero: "🎩" };
  function icono(P) {
    const e = OBJETO[P.id] || "🪄";
    return (P.casa ? '<img src="' + AS + "escudo-" + P.casa + '.webp" alt="">' : "") + '<span class="mago-objeto' + (P.casa ? " con-escudo" : "") + '">' + e + "</span>";
  }
  $("acierto").addEventListener("click", async () => {
    $("carta").classList.add("mago-oculto");
    $("globo").classList.remove("mago-oculto");
    gesto("triunfo");
    confeti(); destello();
    suena("fanfarria", 0.7); setTimeout(() => suena("ovacion", 0.5), 400);
    const P = D.personajes[candidato], n = hechas.length;
    decir("¡Lo sabía!", "Adiviné a " + P.n + " en " + n + " preguntas. ¡Nadie le gana a este viejo director!");
    calla(); di("losabia");
    ga("adivina_acierto", { personaje: P.id, preguntas: n, intento: intentos, segundos: Math.round((Date.now() - inicioMs) / 1000) });
    await espera(2600);
    gesto("riendo");
    termina(true);
  });
  $("fallo").addEventListener("click", async () => {
    $("carta").classList.add("mago-oculto");
    $("globo").classList.remove("mago-oculto");
    const P = D.personajes[candidato];
    descartados.add(candidato);
    post[candidato] = 0;
    calla();
    ga("adivina_fallo", { personaje: P.id, preguntas: hechas.length, intento: intentos });
    if (intentos >= MAX_INTENTOS || hechas.length >= MAX_TOTAL) return pierde();
    gesto("sorprendido");
    suena("pop", 0.7);
    limite = hechas.length + MAS_TRAS_FALLO;
    $("panel").classList.remove("mago-oculto");
    reacciona("fallo");
    await espera(900);
    gesto("confundido");
    preguntar();
  });

  // ---------- el director pierde ----------
  let personajePerdido = "";
  function pierde() {
    gesto("derrotado");
    suena("pergamino", 0.6);
    $("panel").classList.add("mago-oculto");
    $("globo").classList.add("mago-oculto");
    $("perdi").classList.remove("mago-oculto");
    calla(); di("meganaste"); di("enquien");
    setTimeout(() => $("pNombre").focus(), 300);
  }
  $("pEnviar").addEventListener("click", () => {
    const t = $("pNombre").value.replace(/[^\p{L}\p{N} .'-]/gu, "").trim().slice(0, 40);
    personajePerdido = t;
    const conocido = D.personajes.find((c) => c.n.toLowerCase() === t.toLowerCase());
    ga("adivina_derrota", { personaje: conocido ? conocido.id : "otro", nombre: t.toLowerCase(), preguntas: hechas.length });
    $("perdi").classList.add("mago-oculto");
    $("globo").classList.remove("mago-oculto");
    gesto("guino");
    calla(); di("aprendido");
    decir("¡Aprendido!", t ? "La próxima vez que alguien piense en " + t + ", no se me escapa." : "La próxima vez no se me escapa.");
    termina(false);
  });

  // ---------- final ----------
  let gano = true;
  function termina(g) {
    gano = g;
    const P = D.personajes[candidato], n = hechas.length;
    $("fTitulo").textContent = g ? (P.id === "dumbledore" ? "Dumbledore se adivinó a sí mismo" : "Dumbledore adivinó a " + P.n) : "¡Le ganaste a Dumbledore!";
    $("fSub").textContent = g ? "Y solo necesitó " + n + " preguntas. ¿Crees que tus amigos le pueden ganar?" : "Pocos magos lo logran. Presume tu victoria y reta a tus amigos.";
    $("final").classList.remove("mago-oculto");
    bt("juego_fin", { o: "adivina", d: { r: g ? "adivinado" : "no_adivinado" } });
    productos(g ? P.id : "");
    setTimeout(() => { modoJuego(false); $("final").scrollIntoView({ behavior: reducido ? "auto" : "smooth", block: "start" }); }, 1200);
  }
  $("bOtra").addEventListener("click", () => {
    $("final").classList.add("mago-oculto");
    modoJuego(true);
    reinicia(); medidor();
    gesto("base");
    $("panel").classList.remove("mago-oculto");
    $("reac").textContent = "Empecemos de nuevo. Piensa en otro… o en el mismo.";
    partida++; calla(); di("reinicio");
    inicioMs = Date.now();
    ga("adivina_otra", {});
    bt("juego_inicio", { o: "adivina" });
    setTimeout(preguntar, 900);
  });

  // productos de Harry Potter (y la figura del personaje si la tenemos)
  const FIGURA = { harry: "figura-chibi-harry-potter", hermione: "figura-chibi-hermione-granger", ron: "figura-chibi-ron-weasley", snape: "figura-chibi-severus-snape",
    luna: "figura-chibi-luna-lovegood", mcgonagall: "figura-chibi-minerva-mcgonagall", dumbledore: "figura-chibi-albus-dumbledore", hagrid: "figura-chibi-rubeus-hagrid",
    draco: "figura-chibi-draco-malfoy", voldemort: "figura-chibi-voldemort", dobby: "figura-chibi-dobby", sirius: "figura-chibi-sirius-black",
    fawkes: "fawkes-fenix-de-dumbledore", sombrero: "lampara-sombrero-seleccionador" };
  const COMUNES = ["castillo-de-hogwarts", "ajedrez-de-hogwarts-4-casas", "lampara-sombrero-seleccionador", "lampara-lunar-hogwarts", "fawkes-fenix-de-dumbledore", "figura-chibi-dobby", "ajedrez-harry-potter-modular-40x40"];
  async function productos(pid) {
    let todos = [];
    try { todos = await (await fetch("../data/products.json")).json(); } catch (_) { todos = []; }
    const porId = Object.fromEntries((Array.isArray(todos) ? todos : []).map((p) => [p.id, p]));
    const prop = FIGURA[pid] && porId[FIGURA[pid]] ? FIGURA[pid] : "";
    const ids = [prop, ...COMUNES.filter((x) => x !== prop)].filter((id) => id && porId[id]).slice(0, prop ? 5 : 6);
    const P = pid ? D.personajes.find((c) => c.id === pid) : null;
    $("fProdTitulo").textContent = prop && P ? "¿Te gusta " + P.n.split(" (")[0] + "? Tenlo en tu repisa" : "La magia, en tu repisa";
    $("fProductos").innerHTML = ids.map((id, n) => {
      const p = porId[id], nom = String(p.name || "").replace(/\s*[–-]\s*Harry Potter\s*$/i, "");
      return '<a class="mago-prod' + (prop && n === 0 ? " destacado" : "") + '" data-id="' + esc(id) + '" href="../producto/' + encodeURIComponent(id) + '/?src=adivina">' +
        '<img loading="lazy" src="../' + esc(p.image) + '" alt="' + esc(nom) + '"><span>' + esc(nom) + (prop && n === 0 ? "<em>Dumbledore lo adivinó… y nosotros lo imprimimos.</em>" : "") + "</span></a>";
    }).join("");
    $("fProductos").querySelectorAll(".mago-prod").forEach((a) => a.addEventListener("click", () => {
      bt("ver_producto", { p: a.dataset.id, o: "adivina" });
      ga("adivina_producto", { producto: a.dataset.id });
    }));
  }

  // ---------- compartir ----------
  const enlace = (src) => "https://boomart.pe/adivina/?" + (gano ? "r=" + hechas.length + "&" : "") + "src=" + src;
  const textoCompartir = () => gano
    ? "Pensé en un personaje de Harry Potter y Dumbledore lo adivinó en " + hechas.length + " preguntas 🧙‍♂️✨ ¿Podrás ganarle? 👉 "
    : "¡Le gané a Dumbledore! 🧙‍♂️ Pensé en un personaje de Harry Potter y no lo pudo adivinar. ¿Y tú? 👉 ";
  function cargaImg(src) { return new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; }); }
  function envuelve(x, t, cxm, y, ancho, alto) {
    const pal = t.split(" "); let linea = "", lineas = [];
    for (const p of pal) { const prueba = linea ? linea + " " + p : p; if (x.measureText(prueba).width > ancho && linea) { lineas.push(linea); linea = p; } else linea = prueba; }
    lineas.push(linea);
    lineas.forEach((l, i) => x.fillText(l, cxm, y + i * alto));
    return y + lineas.length * alto;
  }
  async function tarjeta() {
    const W = 1080, H = 1920, c = document.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d");
    try { await Promise.all([document.fonts.load('900 100px "Cinzel"'), document.fonts.load('900 80px "Barlow Condensed"'), document.fonts.load('italic 60px "IM Fell English"')]); } catch (_) {}
    const [fondo, mago, logo] = await Promise.all([cargaImg(AA + "fondo-vertical.webp"), cargaImg(AA + "director-" + (gano ? "triunfo" : "derrotado") + ".webp"), cargaImg("../assets/boomart-logo.svg")]);
    if (fondo) { const k = Math.max(W / fondo.width, H / fondo.height); x.drawImage(fondo, (W - fondo.width * k) / 2, (H - fondo.height * k) / 2, fondo.width * k, fondo.height * k); }
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "rgba(8,6,18,.75)"); g.addColorStop(.4, "rgba(8,6,18,.35)"); g.addColorStop(1, "rgba(8,6,18,.95)");
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.textAlign = "center"; x.fillStyle = "#cfc4ee"; x.font = '700 40px "Cinzel", serif'; x.fillText("DUMBLEDORE ADIVINA TU PERSONAJE", W / 2, 150);
    x.fillStyle = "#f2c96b"; x.font = '900 104px "Cinzel", serif';
    let y = envuelve(x, gano ? "¡ME LEYÓ LA MENTE!" : "¡LE GANÉ A DUMBLEDORE!", W / 2, 290, 960, 112);
    x.fillStyle = "#ffffff"; x.font = 'italic 58px "IM Fell English", serif';
    const P = D.personajes[candidato];
    y = envuelve(x, gano ? "Pensé en " + P.n + " y lo adivinó en " + hechas.length + " preguntas." : "Pensé en " + (personajePerdido || "un personaje") + " y no lo adivinó.", W / 2, y + 30, 900, 70);
    if (mago) { const w = 900, h = mago.height * w / mago.width; x.drawImage(mago, (W - w) / 2, H - h - 330, w, h); }
    x.fillStyle = "rgba(8,6,18,.88)"; x.fillRect(0, H - 330, W, 330);
    x.fillStyle = "#ffffff"; x.font = '900 70px "Barlow Condensed", sans-serif'; x.fillText("¿PODRÁS GANARLE?", W / 2, H - 220);
    x.fillStyle = "#f2c96b"; x.font = '800 60px "Barlow Condensed", sans-serif'; x.fillText("BOOMART.PE/ADIVINA", W / 2, H - 140);
    if (logo) x.drawImage(logo, W / 2 - 90, H - 105, 180, 180 * logo.height / logo.width);
    return new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.9));
  }
  $("bImagen").addEventListener("click", async () => {
    const b = await tarjeta();
    const f = new File([b], "dumbledore-adivina.jpg", { type: "image/jpeg" });
    const texto = textoCompartir() + enlace("tarjeta");
    ga("adivina_compartir", { tipo: "imagen", gano: gano ? 1 : 0 });
    bt("compartir", { o: "adivina", t: "imagen" });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], text: texto }); return; } catch (_) { return; } }
    const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "dumbledore-adivina.jpg"; a.click();
  });
  $("bReto").addEventListener("click", async () => {
    const texto = textoCompartir() + enlace("reto");
    ga("adivina_compartir", { tipo: "enlace", gano: gano ? 1 : 0 });
    bt("compartir", { o: "adivina", t: "enlace" });
    if (navigator.share) { try { await navigator.share({ text: texto }); return; } catch (_) { return; } }
    location.href = "https://wa.me/?text=" + encodeURIComponent(texto);
  });
})();
