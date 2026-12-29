/*
 * El Sombrero de Bum (boomart.pe/sombrero) — test de casas de Hogwarts.
 * Bum imprime el sombrero capa por capa; el sombrero hace 11 preguntas + el pedido al oído y anuncia la casa.
 * Puntuación (igual que sombrero/validar_puntuacion.py): +2 a la casa de la opción, +1 a su casa vecina («s»),
 * +3 a la casa pedida al oído; empate → la pedida, luego la más elegida como principal, luego sorteo según el nombre.
 * Las respuestas no salen del navegador. Medición: GA4 (test_*) y BoomartTrack (compartir / ver_producto, origen sombrero).
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const A = "../assets/sombrero/";
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const azar = (l) => l[Math.floor(Math.random() * l.length)];
  const barajar = (l) => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
  const mazos = {}; // las bromas salen como cartas: no se repite ninguna hasta usarlas todas
  const sinRepetirIdx = (clave, n) => { if (!mazos[clave] || !mazos[clave].length) mazos[clave] = barajar([...Array(n).keys()]); return mazos[clave].pop(); };
  const ga = (n, p) => { try { if (window.gtag) gtag("event", n, p || {}); } catch (_) {} };
  const bt = (n, p) => { try { if (window.BoomartTrack) window.BoomartTrack.event(n, p); } catch (_) {} };
  const reducido = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const CASAS = {
    G: {
      nombre: "Gryffindor", emoji: "🦁", c1: "#8a1015", c2: "#ffc94a", rasgo: "valor",
      rasgos: ["Valentía", "Arrojo", "Corazón grande"],
      desc: "Valiente, directo y con el corazón en la mano. Te metes donde otros retroceden y defiendes a los tuyos aunque te cueste. A veces actúas antes de pensar… pero por eso pasan cosas cuando tú estás.",
      sala: "Una torre altísima, chimenea encendida y sillones rojos. Para entrar hay que darle la contraseña a un retrato.",
      productos: ["figura-chibi-harry-potter", "figura-chibi-hermione-granger", "figura-chibi-ron-weasley", "figura-chibi-minerva-mcgonagall", "figura-chibi-albus-dumbledore", "figura-chibi-rubeus-hagrid", "figura-chibi-sirius-black"],
    },
    H: {
      nombre: "Hufflepuff", emoji: "🦡", c1: "#b8860b", c2: "#ffd84a", rasgo: "lealtad",
      rasgos: ["Lealtad", "Justicia", "Buena vibra"],
      desc: "Leal, justo y de buen corazón. Contigo todos se sienten en casa: no dejas a nadie atrás, no haces trampa y siempre tienes tiempo para tu gente. Subestimarte es el error favorito de los demás.",
      sala: "Junto a las cocinas, redondita y llena de plantas. Se entra tocando unos barriles con el ritmo correcto.",
      productos: [],
    },
    R: {
      nombre: "Ravenclaw", emoji: "🦅", c1: "#16255e", c2: "#c9a36a", rasgo: "ingenio",
      rasgos: ["Ingenio", "Curiosidad", "Creatividad"],
      desc: "Curioso, ingenioso y con una mente que nunca se apaga. Preguntas, investigas y ves soluciones donde otros ven problemas. Tu superpoder es pensar distinto.",
      sala: "Una torre con techo de estrellas y libros por todas partes. La puerta no tiene contraseña: te hace una adivinanza.",
      productos: ["figura-chibi-luna-lovegood", "lampara-lunar-hogwarts"],
    },
    S: {
      nombre: "Slytherin", emoji: "🐍", c1: "#14512d", c2: "#c9d1cf", rasgo: "ambición",
      rasgos: ["Ambición", "Astucia", "Liderazgo"],
      desc: "Ambicioso, astuto y con las metas clarísimas. Sabes lo que quieres y cómo conseguirlo, y no le temes a liderar. Con los tuyos eres leal hasta el final.",
      sala: "Bajo el lago, con luz verde que entra por las ventanas y peces que pasan mirando. Muy elegante, muy misteriosa.",
      productos: ["figura-chibi-severus-snape", "figura-chibi-draco-malfoy", "figura-chibi-voldemort"],
    },
  };
  const COMUNES = ["ajedrez-de-hogwarts-4-casas", "lampara-sombrero-seleccionador", "castillo-de-hogwarts", "fawkes-fenix-de-dumbledore"];
  const REACCION = {
    G: ["¡Uy, qué valiente! O qué loco. Es lo mismo.", "Anotado: no conoces el miedo… ni el peligro.", "Saltas primero y preguntas después, ¿no?", "Corazón de león. O de gato con mucha fe.", "Con esa respuesta ya te veo con bufanda roja.", "Valiente. Me gusta. Pero no te emociones todavía."],
    H: ["Ay, qué tierno. Me vas a hacer llorar el ala.", "Lealtad nivel: le guardas el sitio a tu pata en la cola.", "Tú compartes la cancha… y hasta el pan con chicharrón.", "Anotado: buena gente certificada.", "Si todos fueran como tú, no habría villanos. Qué aburrido.", "Qué noble. Así cualquiera quiere ser tu amigo."],
    R: ["Mmm… cerebrito detectado.", "Tú lees los términos y condiciones, ¿no?", "Pensaste antes de responder. Sospechoso… y brillante.", "Anotado: preguntas más que un niño de 5 años.", "Tu mente tiene más parches de sabiduría que yo.", "Interesante… muy interesante. Sigamos."],
    S: ["Ajá… interesante. Muy interesante. 🐍", "Uy, alguien vino a ganar.", "Ambición detectada. Me gusta, pero no me mires así.", "Tú no juegas: tú haces estrategia.", "Esa respuesta huele a jefe… o a villano. Ya veremos.", "Pícaro. Muy pícaro. Me caes bien (creo)."],
  };
  const CARA = { G: "sorpresa", H: "base", R: "piensa", S: "picaro" };
  const BUM = { G: "emocionado", H: "saluda", R: "curioso", S: "orgulloso" };
  const MUCHO = { G: "mucho", H: "mucha", R: "mucho", S: "mucha" }; // mucho valor / mucha lealtad

  // ---------- estado ----------
  let datos = null, nombre = "", respuestas = [], pedido = null, resultado = null, puntos = null, segunda = null;
  let modo = "completo", PREGS = [];   // cuántas preguntas eligió responder (corto / medio / completo) y cuáles son
  let escribiendo = 0;

  // ---------- sonido (solo después del primer toque) ----------
  // Todo pasa por Web Audio: en iPhone es lo único que deja sonar voz y efectos fuera del toque y bajar la música
  // mientras habla el sombrero. Si el navegador no lo tiene, se usa <audio> como antes.
  let sonido = true, musica = null, ctxA = null, gMus = null, vozFuente = null;
  const VOL = { tap: .5, pop: .6, magia: .55, impresora: .35, redoble: .7, fanfarria: .8, brillo: .4, ovacion: .55, lechuza: .7, hechizo: .6, pergamino: .7 };
  const MUSICA = .26, MUSICA_VOZ = .09;
  const BUF = {}, HTML = {};
  function cargaBuf(url) {
    if (!ctxA) return Promise.resolve(null);
    if (!BUF[url]) BUF[url] = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then((b) => new Promise((ok, no) => ctxA.decodeAudioData(b, ok, no))).catch(() => null);
    return BUF[url];
  }
  function tocarBuf(b, vol) {
    const s = ctxA.createBufferSource(); s.buffer = b;
    const g = ctxA.createGain(); g.gain.value = vol; s.connect(g); g.connect(ctxA.destination); s.start(); return s;
  }
  const sonUrl = (n) => A + "audio/" + n + ".mp3?v=2";
  const suena = (n) => {
    if (!sonido) return;
    if (ctxA) { cargaBuf(sonUrl(n)).then((b) => { if (b && sonido) tocarBuf(b, VOL[n] || .5); }); return; }
    try { if (!HTML[n]) { HTML[n] = new Audio(sonUrl(n)); HTML[n].volume = VOL[n] || .5; } const a = HTML[n].cloneNode(); a.volume = HTML[n].volume; a.play().catch(() => {}); } catch (_) {}
  };
  function prepararSonido() {
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (_) {}
    try { const AC = window.AudioContext || window.webkitAudioContext; if (AC && !ctxA) ctxA = new AC(); if (ctxA && ctxA.resume) ctxA.resume(); } catch (_) { ctxA = null; }
    Object.keys(VOL).forEach((n) => cargaBuf(sonUrl(n)));
    if (!musica) {
      try {
        musica = new Audio(A + "audio/musica.mp3?v=2"); musica.loop = true;
        if (ctxA && ctxA.createMediaElementSource) {
          const src = ctxA.createMediaElementSource(musica); gMus = ctxA.createGain(); gMus.gain.value = MUSICA;
          src.connect(gMus); gMus.connect(ctxA.destination);
        } else musica.volume = MUSICA;
        if (sonido) musica.play().catch(() => {});
      } catch (_) {}
    }
    fetch(A + "voz/voz.json?v=1").then((r) => r.json()).then((d) => { VOZ = d; precarga("intro", "nombre-0", "nombre-1", "nombre-2"); }).catch(() => {});
  }
  function musicaBaja(b) {
    const v = b ? MUSICA_VOZ : MUSICA;
    if (gMus && ctxA) { try { gMus.gain.setTargetAtTime(v, ctxA.currentTime, .12); } catch (_) { gMus.gain.value = v; } }
    else if (musica) musica.volume = v;
  }

  // ---------- voz del sombrero (ElevenLabs: una frase por archivo en assets/sombrero/voz) ----------
  let VOZ = {};
  const vozUrl = (id) => A + "voz/" + id + ".mp3?v=1";
  const precarga = (...ids) => ids.forEach((id) => { if (id && VOZ[id]) cargaBuf(vozUrl(id)); });
  function callaVoz() {
    if (!vozFuente) return;
    try { vozFuente.onended = null; vozFuente.stop ? vozFuente.stop() : vozFuente.pause(); } catch (_) {}
    vozFuente = null; musicaBaja(false);
  }
  // reproduce la frase y devuelve { dur, fin } (fin = promesa que se cumple al terminar), o null si no hay voz
  async function hablar(id) {
    if (!sonido || !id || !VOZ[id]) return null;
    callaVoz();
    if (ctxA) {
      const b = await Promise.race([cargaBuf(vozUrl(id)), espera(1500).then(() => null)]);
      if (!b || !sonido) return null;
      const s = tocarBuf(b, 1); vozFuente = s; musicaBaja(true);
      const fin = new Promise((ok) => { s.onended = () => { if (vozFuente === s) { vozFuente = null; musicaBaja(false); } ok(); }; });
      return { dur: b.duration, fin };
    }
    try {
      const a = new Audio(vozUrl(id)); vozFuente = a; musicaBaja(true);
      const fin = new Promise((ok) => { const c = () => { if (vozFuente === a) { vozFuente = null; musicaBaja(false); } ok(); }; a.onended = c; a.onerror = c; setTimeout(c, (VOZ[id] + 1.5) * 1000); });
      await a.play(); return { dur: VOZ[id], fin };
    } catch (_) { musicaBaja(false); return null; }
  }
  // la próxima broma de cada casa se elige antes, para tener su voz ya cargada cuando toque
  const proxima = {};
  function prepararReacciones() {
    Object.keys(REACCION).forEach((c) => {
      if (proxima[c] === undefined) proxima[c] = sinRepetirIdx("r" + c, REACCION[c].length);
      precarga("r-" + c + "-" + proxima[c]);
    });
  }
  $("sonido").addEventListener("click", () => {
    sonido = !sonido; $("sonido").textContent = sonido ? "🔊" : "🔇";
    $("sonido").setAttribute("aria-label", sonido ? "Silenciar" : "Activar sonido");
    if (!sonido) callaVoz();
    if (musica) sonido ? musica.play().catch(() => {}) : musica.pause();
  });

  // ---------- escena ----------
  const hat = $("hat"), hatImg = $("hatImg"), globo = $("globo"), panel = $("panel"), bum = $("bum"), bumImg = $("bumImg");
  const CARAS = ["base", "piensa", "sorpresa", "grito", "picaro"];
  CARAS.forEach((c) => { const i = new Image(); i.src = A + "sombrero-" + c + ".webp"; });
  function cara(c, anim) {
    hatImg.src = A + "sombrero-" + c + ".webp";
    if (anim) { hat.className = "sb-hat pop"; setTimeout(() => { if (hat.classList.contains("pop")) hat.className = "sb-hat idle"; }, 460); }
  }
  function estado(cls) { hat.className = "sb-hat " + cls; }
  function poseBum(p, salto) {
    bumImg.src = "../assets/bum/bum-" + p + ".svg";
    if (salto) { bum.classList.remove("salta"); void bum.offsetWidth; bum.classList.add("salta"); }
  }
  // velas del fondo
  (function velas() {
    const v = $("velas");
    for (let k = 0; k < 18; k++) {
      const i = document.createElement("i");
      i.style.left = (4 + Math.random() * 92) + "%"; i.style.top = (3 + Math.random() * 40) + "%";
      i.style.animationDelay = (-Math.random() * 6) + "s, " + (-Math.random() * 2) + "s";
      i.style.transform = "scale(" + (.6 + Math.random() * .8) + ")";
      v.appendChild(i);
    }
  })();

  // escribe en el globo letra por letra mientras el sombrero habla (con su voz, si el sonido está activo)
  async function decir(texto, opts) {
    const o = opts || {};
    const yo = ++escribiendo;
    callaVoz();
    globo.classList.remove("sb-hide");
    estado("habla");
    const html = texto.replace("{nombre}", '<span class="nom">' + esc(nombre || "mago") + "</span>");
    const v = await hablar(o.voz);
    if (yo !== escribiendo) return;
    if (reducido || o.rapido) { globo.innerHTML = html; }
    else {
      const plano = html.replace(/<[^>]+>/g, "");
      const paso = v ? Math.max(10, Math.min(70, (v.dur * 1000 * .82) / Math.ceil(plano.length / 2))) : 16;
      for (let k = 1; k <= plano.length; k += 2) {
        if (yo !== escribiendo) return;
        globo.innerHTML = esc(plano.slice(0, k)) + '<span class="cursor">▍</span>';
        await espera(paso);
      }
      globo.innerHTML = html;
    }
    const termina = () => { if (yo === escribiendo) estado(o.estado || "idle"); };
    if (v && o.noEsperar) { v.fin.then(termina); return; }   // las preguntas: las respuestas salen mientras termina de hablar
    if (v) await Promise.race([v.fin, espera((v.dur + 1) * 1000)]);
    if (yo !== escribiendo) return;
    termina();
    if (o.pausa) await espera(v ? Math.min(o.pausa, 450) : o.pausa);
  }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const limpiaNombre = (s) => String(s || "").replace(/[<>{}[\]\\/"]/g, "").replace(/\s+/g, " ").trim().slice(0, 18);

  // progreso con velas
  function velasProgreso(n, total) {
    const p = $("progreso");
    if (p.children.length !== total) { p.innerHTML = ""; for (let k = 0; k < total; k++) p.appendChild(document.createElement("span")); }
    [...p.children].forEach((s, k) => s.classList.toggle("on", k < n));
  }

  // ---------- reto de un amigo ----------
  const q = new URLSearchParams(location.search);
  const retoNom = limpiaNombre(q.get("reto")), retoCasa = CASAS[q.get("c")] ? q.get("c") : null;
  if (retoNom && retoCasa) {
    const r = $("reto");
    r.textContent = retoNom + " es " + CASAS[retoCasa].nombre + " " + CASAS[retoCasa].emoji + ". ¿Te atreves a ver la tuya?";
    r.classList.remove("sb-hide");
  }

  // ---------- 1 · portada ----------
  fetch("preguntas.json?v=2").then((r) => r.json()).then((d) => { datos = d; }).catch(() => {
    $("empezar").textContent = "Recarga la página"; $("empezar").disabled = true;
  });
  $("empezar").addEventListener("click", async () => {
    if (!datos) return;
    prepararSonido(); suena("lechuza"); suena("pergamino");
    ga("test_inicio", { test: "sombrero" });
    bt("juego_inicio", { o: "sombrero" });
    $("portada").classList.add("sb-hide");
    // el escenario arriba del todo: en celulares bajos el botón queda más abajo y se cortaría el sombrero
    window.scrollTo({ top: $("stage").getBoundingClientRect().top + window.scrollY, behavior: reducido ? "auto" : "smooth" });
    await imprimir();
  });

  // ---------- la snitch dorada: cruza volando de vez en cuando; si la atrapas, premio (sin puntos, solo gloria) ----------
  const snitch = $("snitch");
  let snitchReloj = null, snitchAtrapada = false;
  function vueloSnitch() {
    if (snitchAtrapada || reducido || !$("resultado").classList.contains("sb-hide")) return;
    const st = $("stage"), W = st.clientWidth, H = st.clientHeight;
    const desdeIzq = Math.random() < .5, y0 = H * (.12 + Math.random() * .3), y1 = H * (.1 + Math.random() * .35);
    snitch.style.setProperty("--x0", (desdeIzq ? -80 : W + 20) + "px"); snitch.style.setProperty("--x1", (desdeIzq ? W + 20 : -80) + "px");
    snitch.style.setProperty("--y0", y0 + "px"); snitch.style.setProperty("--y1", y1 + "px");
    snitch.style.setProperty("--ym", (Math.min(y0, y1) - 40 - Math.random() * 60) + "px");
    snitch.classList.remove("sb-hide", "vuela"); void snitch.offsetWidth; snitch.classList.add("vuela");
    snitchReloj = setTimeout(() => { snitch.classList.add("sb-hide"); snitchReloj = setTimeout(vueloSnitch, 22000 + Math.random() * 20000); }, 4200);
  }
  snitch.addEventListener("click", () => {
    if (snitchAtrapada) return;
    snitchAtrapada = true; clearTimeout(snitchReloj);
    snitch.classList.remove("vuela"); snitch.classList.add("atrapada");
    suena("hechizo"); suena("brillo");
    avisar("🏆 ¡Atrapaste la snitch dorada! 150 puntos para… nadie. Pero qué reflejos.");
    ga("sombrero_snitch", { test: "sombrero" });
    setTimeout(() => snitch.classList.add("sb-hide"), 900);
  });
  function avisar(t) {
    const a = $("aviso"); a.textContent = t; a.classList.remove("sb-hide", "on"); void a.offsetWidth; a.classList.add("on");
    setTimeout(() => a.classList.add("sb-hide"), 3600);
  }

  // ---------- 2 · Bum imprime el sombrero ----------
  async function imprimir() {
    const esc2 = $("escena");
    esc2.classList.remove("sb-hide");
    $("top").classList.remove("sb-hide");
    velasProgreso(0, 0);   // las velas aparecen cuando elige cuántas preguntas
    // Bum grande en el centro, imprimiendo
    const grande = $("bumGrande");
    grande.classList.remove("sb-hide");
    cara("base"); estado(""); hat.classList.add("sb-imprime");
    const boq = $("boquilla"), pct = $("pct");
    boq.classList.remove("sb-hide"); pct.classList.remove("sb-hide");
    suena("impresora");
    const dur = reducido ? 300 : 3200, t0 = performance.now();
    await new Promise((fin) => {
      const paso = (t) => {
        const k = Math.min(1, (t - t0) / dur);
        const capas = Math.floor(k * 40) / 40; // se ve por capas
        hat.style.setProperty("--corte", ((1 - capas) * 100).toFixed(1) + "%");
        pct.textContent = "Imprimiendo sombrero… " + Math.round(capas * 100) + " %";
        if (k < 1) requestAnimationFrame(paso); else fin();
      };
      requestAnimationFrame(paso);
    });
    boq.classList.add("sb-hide"); pct.classList.add("sb-hide");
    hat.classList.remove("sb-imprime"); hat.style.removeProperty("--corte");
    grande.classList.add("sb-hide");
    bum.classList.remove("sb-hide"); poseBum("orgulloso", true);
    suena("hechizo"); cara("sorpresa"); estado("salta");
    await espera(700);
    cara("base", true);
    await decir("¡Ah, otra cabeza! Soy el Sombrero de Bum: esta impresora me hizo en 47 minutos y medio, capa por capa. ¿Cómo te llamas?", { voz: "intro" });
    pedirNombre();
  }

  function pedirNombre() {
    panel.innerHTML = '<form class="sb-campo" id="fNombre"><input id="iNombre" maxlength="18" autocomplete="given-name" placeholder="Tu nombre" aria-label="Tu nombre"><button class="sb-boton" type="submit">Listo</button></form>';
    const f = $("fNombre"), i = $("iNombre");
    setTimeout(() => i.focus({ preventScroll: true }), 50);
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      nombre = limpiaNombre(i.value) || "Mago misterioso";
      suena("hechizo"); panel.innerHTML = "";
      poseBum("emocionado", true);
      precarga("modo-pregunta", "modo-corto", "modo-medio", "modo-completo"); prepararReacciones();
      const saludos = [
        "¿{nombre}? Mmm… tu cabeza se siente interesante. Empecemos.",
        "Mucho gusto, {nombre}. No te muevas, que leo pensamientos (y no se puede hacer trampa).",
        "{nombre}… lindo nombre. Veamos qué hay ahí adentro.",
      ];
      const ns = Math.floor(Math.random() * saludos.length);
      await decir(saludos[ns], { voz: "nombre-" + ns, pausa: 900 });
      elegirModo();
    });
  }

  // ---------- 3a · ¿cuántas preguntas? (pedido de Adrián: a algunos les parecían demasiadas) ----------
  const MODOS = [
    { id: "corto", icono: "⚡", nombre: "Rápido", frase: "¿Apurado? Bueno… pero si me equivoco, la culpa es tuya." },
    { id: "medio", icono: "🎯", nombre: "Normal", frase: "Buena elección. Ni muy flojo, ni muy intenso." },
    { id: "completo", icono: "🎩", nombre: "Completo", frase: "¡Así me gusta! Con todas, no se me escapa nada." },
  ];
  async function elegirModo() {
    poseBum("curioso");
    cara("picaro", true);
    await decir("Antes de empezar: ¿cuántas preguntas aguantas? Mientras más respondas, más seguro estaré de tu casa.", { voz: "modo-pregunta", noEsperar: true });
    panel.innerHTML = "";
    MODOS.forEach((m, n) => {
      const d = datos.modos[m.id];
      const b = document.createElement("button");
      b.type = "button"; b.className = "sb-opcion sb-modo"; b.style.animationDelay = (n * 70) + "ms";
      b.innerHTML = '<span class="e">' + m.icono + "</span><span><b>" + m.nombre + " · " + d.preguntas.length + " preguntas</b><small>Certeza del sombrero: " + d.certeza + " %</small></span>";
      b.addEventListener("click", async () => {
        if (panel.dataset.ocupado) return; panel.dataset.ocupado = "1";
        suena("tap"); [...panel.children].forEach((x) => x.classList.add(x === b ? "elegida" : "apaga"));
        modo = m.id;
        const porId = Object.fromEntries(datos.preguntas.map((q) => [q.id, q]));
        PREGS = d.preguntas.map((id) => porId[id]).filter(Boolean);
        respuestas = [];
        precarga("p-" + PREGS[0].id);
        ga("test_modo", { test: "sombrero", modo: m.id });
        await espera(250);
        cara(m.id === "corto" ? "picaro" : "sorpresa", true);
        await decir(m.frase, { voz: "modo-" + m.id, pausa: 600 });
        delete panel.dataset.ocupado;
        preguntar(0);
      }, { once: true });
      panel.appendChild(b);
    });
  }

  // ---------- 3 · preguntas ----------
  async function preguntar(k) {
    const total = PREGS.length;
    if (k === 1 && !snitchReloj && !snitchAtrapada) snitchReloj = setTimeout(vueloSnitch, 6000 + Math.random() * 6000);
    if (k >= total) return pedirAlOido();
    const p = PREGS[k];
    velasProgreso(k, total + 1);
    poseBum("curioso");
    cara(k % 3 === 2 ? "piensa" : "base");
    if (PREGS[k + 1]) precarga("p-" + PREGS[k + 1].id);
    await decir(p.texto, { voz: "p-" + p.id, noEsperar: true });
    const orden = barajar(p.opciones.map((o, i) => i));
    panel.innerHTML = "";
    orden.forEach((i, n) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "sb-opcion"; b.style.animationDelay = (n * 70) + "ms";
      b.textContent = p.opciones[i].t;
      b.addEventListener("click", () => elegir(k, i, b), { once: true });
      panel.appendChild(b);
    });
  }
  async function elegir(k, i, boton) {
    if (panel.dataset.ocupado) return;
    panel.dataset.ocupado = "1";
    suena("tap");
    [...panel.children].forEach((b) => b.classList.add(b === boton ? "elegida" : "apaga"));
    respuestas[k] = i;
    const casa = PREGS[k].opciones[i].c;
    cara(CARA[casa], true); poseBum(BUM[casa], true);
    await espera(250);
    const ir = proxima[casa] !== undefined ? proxima[casa] : sinRepetirIdx("r" + casa, REACCION[casa].length);
    delete proxima[casa];
    await decir(REACCION[casa][ir], { voz: "r-" + casa + "-" + ir, pausa: 800 });
    prepararReacciones();
    delete panel.dataset.ocupado;
    preguntar(k + 1);
  }

  // ---------- 4 · el pedido al oído ----------
  async function pedirAlOido() {
    const p = datos.pedido;
    velasProgreso(PREGS.length, PREGS.length + 1);
    cara("picaro", true); poseBum("curioso");
    precarga("d-inicio", "d-ya", "grito-G", "grito-H", "grito-R", "grito-S");
    await decir("Oye, {nombre}, acércate. Dicen que escucho lo que me piden. ¿Tienes una casa favorita?", { voz: "pedido" });
    panel.innerHTML = "";
    p.opciones.forEach((o, n) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "sb-opcion"; b.style.animationDelay = (n * 70) + "ms";
      b.innerHTML = (o.c ? '<span class="e">' + CASAS[o.c].emoji + "</span>" : '<span class="e">🎩</span>') + esc(o.t);
      b.addEventListener("click", async () => {
        if (panel.dataset.ocupado) return; panel.dataset.ocupado = "1";
        suena("tap"); [...panel.children].forEach((x) => x.classList.add(x === b ? "elegida" : "apaga"));
        pedido = o.c; delete panel.dataset.ocupado;
        await espera(300); deliberar();
      }, { once: true });
      panel.appendChild(b);
    });
  }

  // ---------- puntuación ----------
  function semilla(s) { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return Math.abs(h); }
  function calcular() {
    const pts = { G: 0, H: 0, R: 0, S: 0 }, prim = { G: 0, H: 0, R: 0, S: 0 };
    PREGS.forEach((p, k) => {
      const o = p.opciones[respuestas[k]];
      pts[o.c] += 2; prim[o.c] += 1; if (o.s) pts[o.s] += 1;
    });
    if (pedido) pts[pedido] += datos.modos[modo].peso;   // con menos preguntas el pedido pesa menos (validar_puntuacion.py)
    const orden = Object.keys(pts).sort((a, b) => pts[b] - pts[a]);
    let emp = orden.filter((c) => pts[c] === pts[orden[0]]);
    let gana;
    if (emp.length > 1 && pedido && emp.includes(pedido)) gana = pedido;
    else {
      if (emp.length > 1) { const m = Math.max(...emp.map((c) => prim[c])); emp = emp.filter((c) => prim[c] === m); }
      gana = emp.length === 1 ? emp[0] : emp[semilla(nombre + respuestas.join("")) % emp.length];
    }
    const resto = orden.filter((c) => c !== gana);
    return { pts, gana, segunda: resto[0], cerca: pts[gana] - pts[resto[0]] <= 1 };
  }

  // ---------- 5 · deliberación y anuncio ----------
  async function deliberar() {
    panel.innerHTML = "";
    velasProgreso(PREGS.length + 1, PREGS.length + 1);
    const r = calcular(); resultado = r.gana; segunda = r.segunda; puntos = r.pts;
    const C = CASAS[resultado], C2 = CASAS[segunda];
    poseBum("curioso");
    cara("piensa", true);
    precarga("d-veo-" + resultado, (r.cerca ? "d-tambien-" : "d-poquito-") + segunda, pedido ? "d-pedido-" + (pedido === resultado ? "si-" : "no-") + pedido : "");
    await decir("Mmm… {nombre}… a ver, a ver… no me apures, que soy un sombrero viejo…", { voz: "d-inicio", estado: "piensa", pausa: 1100 });
    await decir("Veo " + C.rasgo + "… " + MUCHO[resultado] + " " + C.rasgo + "…", { voz: "d-veo-" + resultado, estado: "piensa", pausa: 900 });
    if (r.cerca) {
      cara("sorpresa", true); estado("tiembla");
      await decir("¡Pero también hay " + C2.rasgo + "! ¡Qué difícil! ¡Me estás haciendo sudar el ala!", { voz: "d-tambien-" + segunda, estado: "tiembla", pausa: 1100 });
    } else {
      await decir("Y un poquito de " + C2.rasgo + "… pero no lo suficiente.", { voz: "d-poquito-" + segunda, estado: "piensa", pausa: 900 });
    }
    if (pedido && pedido === resultado) await decir("Y me pediste " + CASAS[pedido].nombre + "… sí, ya me lo imaginaba.", { voz: "d-pedido-si-" + pedido, estado: "piensa", pausa: 800 });
    else if (pedido) await decir("Me pediste " + CASAS[pedido].nombre + "… lo tomo en cuenta, pero…", { voz: "d-pedido-no-" + pedido, estado: "piensa", pausa: 900 });
    cara("sorpresa", true);
    await decir("¡Ya sé! Tú perteneces a…", { voz: "d-ya", estado: "tiembla" });
    suena("redoble");
    estado("tiembla");
    await espera(reducido ? 300 : 1900);
    anunciar(C);
  }

  async function anunciar(C) {
    clearTimeout(snitchReloj); snitchReloj = null; snitch.classList.add("sb-hide");
    globo.classList.add("sb-hide");
    cara("grito"); estado("pop");
    hablar("grito-" + resultado);              // ¡el sombrero grita la casa!
    suena("fanfarria"); suena("brillo");
    setTimeout(() => suena("ovacion"), 650);   // y la mesa de la casa estalla en aplausos
    const st = $("stage");
    st.style.setProperty("--c1", C.c1); st.style.setProperty("--c2", C.c2);
    st.style.backgroundImage = "url('" + A + "sala-" + resultado + ".webp')";
    st.classList.add("casa");
    const fl = $("flash"); fl.classList.remove("on"); void fl.offsetWidth; fl.classList.add("on");
    const an = $("anuncio"); an.innerHTML = '<img class="escudo" src="' + A + "escudo-" + resultado + '.webp" alt=""><b>¡' + C.nombre.toUpperCase() + "!</b>"; an.style.setProperty("--c2", C.c2); an.classList.remove("sb-hide");
    const m = $("mascota"); m.src = A + "mascota-" + resultado + ".webp"; m.classList.remove("sb-hide");
    poseBum("emocionado", true);
    confeti([C.c1, C.c2, "#ffffff"]);
    ga("test_resultado", { test: "sombrero", resultado: C.nombre, modo: modo });
    bt("juego_fin", { o: "sombrero", d: { r: C.nombre } });
    await espera(reducido ? 600 : 2600);
    mostrarResultado();
  }

  // confeti con los colores de la casa
  function confeti(colores) {
    if (reducido) return;
    const cv = $("confeti"), ctx = cv.getContext("2d");
    const W = cv.width = cv.offsetWidth * 2, H = cv.height = cv.offsetHeight * 2;
    const ps = Array.from({ length: 170 }, () => ({
      x: W / 2 + (Math.random() - .5) * 120, y: H * .45, vx: (Math.random() - .5) * 34, vy: -Math.random() * 38 - 10,
      r: 6 + Math.random() * 10, rot: Math.random() * 6, vr: (Math.random() - .5) * .4, c: azar(colores),
    }));
    const t0 = performance.now();
    const paso = (t) => {
      ctx.clearRect(0, 0, W, H);
      ps.forEach((p) => {
        p.vy += 1.15; p.vx *= .985; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore();
      });
      if (t - t0 < 4200) requestAnimationFrame(paso); else ctx.clearRect(0, 0, W, H);
    };
    requestAnimationFrame(paso);
  }

  // ---------- 6 · resultado ----------
  function porcentajes(pts) {
    const tot = Object.values(pts).reduce((a, b) => a + b, 0) || 1;
    const p = {}; let suma = 0;
    for (const c of "GHRS") { p[c] = Math.round(100 * pts[c] / tot); suma += p[c]; }
    p[resultado] += 100 - suma;
    return p;
  }
  function mostrarResultado() {
    const C = CASAS[resultado], pct = porcentajes(puntos);
    const res = $("resultado");
    res.style.setProperty("--c1", C.c1); res.style.setProperty("--c2", C.c2);
    $("rEscudo").src = A + "escudo-" + resultado + ".webp"; $("rEscudo").alt = "Escudo de " + C.nombre;
    $("rPre").textContent = "El Sombrero de Bum dice que " + nombre + " es de";
    $("rCasa").textContent = C.nombre.toUpperCase();
    $("rNombre").textContent = C.emoji + " " + nombre + " " + C.emoji;
    $("rMascota").src = A + "mascota-" + resultado + ".webp";
    $("rRasgos").innerHTML = C.rasgos.map((t) => "<span>" + esc(t) + "</span>").join("");
    $("rDesc").textContent = C.desc;
    let nota = "Tu segunda casa: " + CASAS[segunda].nombre + " " + CASAS[segunda].emoji + " (" + pct[segunda] + " %).";
    if (pedido && pedido !== resultado) nota = "Pediste " + CASAS[pedido].nombre + ", pero el sombrero no se equivoca (casi nunca). " + nota;
    if (modo !== "completo") nota += " Respondiste la versión " + (modo === "corto" ? "rápida" : "normal") + " (certeza " + datos.modos[modo].certeza + " %): para estar " + datos.modos.completo.certeza + " % seguro, vuelve a ponerte el sombrero con todas las preguntas.";
    $("rNota").textContent = nota;
    $("rSala").textContent = "Tu sala común: " + C.sala;
    $("rBarras").innerHTML = "GHRS".split("").sort((a, b) => pct[b] - pct[a]).map((c) =>
      '<div class="sb-barra"><span><img src="' + A + "escudo-" + c + '.webp" alt="">' + CASAS[c].nombre + '</span><i><b style="background:' + CASAS[c].c2 + '" data-w="' + pct[c] + '"></b></i><span>' + pct[c] + " %</span></div>").join("");
    res.classList.remove("sb-hide");
    $("info").classList.remove("sb-hide");
    setTimeout(() => res.querySelectorAll(".sb-barra b").forEach((b) => { b.style.width = b.dataset.w + "%"; }), 120);
    res.scrollIntoView({ behavior: reducido ? "auto" : "smooth", block: "start" });
    productos();
  }

  // productos de la casa («Tu casa en tu repisa»)
  // foto del ajedrez donde se ve mejor cada casa (galería real del producto)
  const FOTO_AJEDREZ = { G: "assets/products/ajedrez-de-hogwarts-4-casas-2.jpg", H: "assets/products/ajedrez-de-hogwarts-4-casas-hero-v2.webp",
    R: "assets/products/ajedrez-de-hogwarts-4-casas-6.jpg", S: "assets/products/ajedrez-de-hogwarts-4-casas-4.jpg" };
  async function productos() {
    const C = CASAS[resultado], cont = $("rProductos");
    let todos = [];
    try { todos = await (await fetch("../data/products.json")).json(); } catch (_) { todos = []; }
    const porId = Object.fromEntries((Array.isArray(todos) ? todos : []).map((p) => [p.id, p]));
    const ids = [COMUNES[0], ...C.productos, ...COMUNES.slice(1)].filter((id) => porId[id]).slice(0, 7);
    cont.innerHTML = ids.map((id, n) => {
      const p = porId[id];
      const nom = String(p.name || "").replace(/\s*[–-]\s*Harry Potter\s*$/i, "");
      const extra = n === 0 ? "<em>Las piezas de " + C.nombre + " están en el tablero. ¿Las armamos?</em>" : "";
      return '<a class="sb-prod' + (n === 0 ? " destacado" : "") + '" data-id="' + esc(id) + '" href="../producto/' + encodeURIComponent(id) + '/?src=sombrero-' + C.nombre.toLowerCase() + '">' +
        '<img loading="lazy" src="../' + esc(n === 0 && FOTO_AJEDREZ[resultado] && (p.gallery || []).includes(FOTO_AJEDREZ[resultado]) ? FOTO_AJEDREZ[resultado] : p.image) + '" alt="' + esc(nom) + '"><span>' + esc(nom) + "</span>" + extra + "</a>";
    }).join("");
    cont.querySelectorAll(".sb-prod").forEach((a) => a.addEventListener("click", () => {
      bt("ver_producto", { p: a.dataset.id, o: "sombrero", d: { casa: C.nombre } });
      ga("sombrero_producto", { producto: a.dataset.id, casa: C.nombre });
    }));
    $("rPedido").classList.toggle("sb-hide", C.productos.length > 0);
  }

  // ---------- compartir ----------
  const enlace = (src) => "https://boomart.pe/sombrero/?reto=" + encodeURIComponent(nombre) + "&c=" + resultado + "&src=" + src;
  const textoCompartir = () => "¡El Sombrero de Bum me mandó a " + CASAS[resultado].nombre.toUpperCase() + " " + CASAS[resultado].emoji + "! ¿Y a ti? Descúbrelo aquí 👉 ";
  function cargaImg(src) { return new Promise((ok) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; }); }
  async function tarjeta() {
    const C = CASAS[resultado], pct = porcentajes(puntos);
    const W = 1080, H = 1920, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const x = cv.getContext("2d");
    try { await Promise.all([document.fonts.load('900 120px "Barlow Condensed"'), document.fonts.load('800 60px "Barlow Condensed"'), document.fonts.load('900 120px "Cinzel"')]); } catch (_) {}
    const [fondo, sombrero, mascota, logo, escudo] = await Promise.all([cargaImg(A + "sala-" + resultado + ".webp"), cargaImg(A + "sombrero-grito.webp"), cargaImg(A + "mascota-" + resultado + ".webp"), cargaImg("../assets/boomart-logo.svg"), cargaImg(A + "escudo-" + resultado + ".webp")]);
    if (fondo) { const k = Math.max(W / fondo.width, H / fondo.height); x.drawImage(fondo, (W - fondo.width * k) / 2, (H - fondo.height * k) / 2, fondo.width * k, fondo.height * k); }
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "rgba(8,6,18,.55)"); g.addColorStop(.45, "rgba(8,6,18,.35)"); g.addColorStop(1, "rgba(8,6,18,.92)");
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    const txt = (t, y, tam, color, peso, borde, fam) => {
      const f = fam || '"Barlow Condensed", "Arial Narrow", sans-serif';
      x.font = (peso || 900) + " " + tam + "px " + f; x.textAlign = "center";
      let s = tam; while (x.measureText(t).width > W - 120 && s > 30) { s -= 4; x.font = (peso || 900) + " " + s + "px " + f; }
      if (borde) { x.lineWidth = borde; x.strokeStyle = "#0c0906"; x.lineJoin = "round"; x.strokeText(t, W / 2, y); }
      x.fillStyle = color; x.fillText(t, W / 2, y);
    };
    // todo entre y 220 y 1780: arriba y abajo las historias de IG/WhatsApp ponen su barra y la caja de respuesta
    txt("EL SOMBRERO DE BUM DICE:", 250, 70, "#ffffff", 900, 10);
    if (sombrero) { const w = 470, h = sombrero.height * w / sombrero.width; x.drawImage(sombrero, (W - w) / 2, 280, w, h); }
    txt(nombre.toUpperCase(), 850, 120, "#ffffff", 900, 14);
    txt("ES DE", 925, 60, "#e8e1d3", 800, 8);
    txt("¡" + C.nombre.toUpperCase() + "!", 1095, 170, C.c2, 900, 18, '"Cinzel", Georgia, serif');
    x.font = '800 54px "Barlow Condensed", sans-serif'; x.fillStyle = "#ffffff"; x.textAlign = "center";
    x.fillText(C.rasgos.join("  ·  "), W / 2, 1172);
    // escudo de la casa a la izquierda y su animal a la derecha
    if (escudo) x.drawImage(escudo, W / 2 - 330, 1215, 300, 300);
    if (mascota) { const k = Math.min(360 / mascota.width, 345 / mascota.height); const w = mascota.width * k, h = mascota.height * k; x.drawImage(mascota, W / 2 + 10, 1200 + (345 - h) / 2, w, h); }
    // porcentajes en una línea
    const orden = "GHRS".split("").sort((a, b) => pct[b] - pct[a]);
    x.font = '700 44px "Barlow Condensed", sans-serif'; x.fillStyle = "#e8e1d3";
    x.fillText(orden.map((c) => CASAS[c].emoji + " " + pct[c] + "%").join("    "), W / 2, 1590);
    txt("¿Y TÚ? DESCÚBRELO EN BOOMART.PE/SOMBRERO", 1662, 58, "#ffd27a", 900, 8);
    // el SVG del logo es un cuadrado de 500 px con el logo al centro: se recorta solo la parte con letras
    if (logo) { const h = 92, w = h * 335 / 172; x.drawImage(logo, 82, 160, 335, 172, (W - w) / 2, 1690, w, h); }
    return new Promise((ok) => cv.toBlob((b) => ok(b), "image/jpeg", .9));  // JPG: ~10 veces más liviano que PNG para WhatsApp
  }
  async function compartirImagen(btn) {
    const orig = btn.textContent; btn.disabled = true; btn.textContent = "Preparando tu imagen…";
    try {
      const blob = await tarjeta();
      const file = new File([blob], "sombrero-de-bum-" + CASAS[resultado].nombre.toLowerCase() + ".jpg", { type: "image/jpeg" });
      const url = enlace("wa-sombrero");
      let ok = false;
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], text: textoCompartir() + url }); ok = true; } catch (e) { ok = e && e.name === "AbortError"; }
      }
      if (!ok) {
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => window.open("https://wa.me/?text=" + encodeURIComponent(textoCompartir() + url), "_blank"), 600);
      }
      bt("compartir", { o: "sombrero", b: "sombrero_imagen", d: { casa: CASAS[resultado].nombre } });
      ga("test_compartir_imagen", { test: "sombrero", resultado: CASAS[resultado].nombre });
    } finally { btn.disabled = false; btn.textContent = orig; }
  }
  $("bImagen").addEventListener("click", (e) => compartirImagen(e.currentTarget));
  $("bReto").addEventListener("click", async () => {
    const url = enlace("reto-sombrero"), t = textoCompartir();
    bt("compartir", { o: "sombrero", b: "sombrero_reto", d: { casa: CASAS[resultado].nombre } });
    ga("test_reto", { test: "sombrero" });
    if (navigator.share) { try { await navigator.share({ text: t + url }); return; } catch (e) { if (e && e.name === "AbortError") return; } }
    window.open("https://wa.me/?text=" + encodeURIComponent(t + url), "_blank");
  });
  $("bRepetir").addEventListener("click", () => {
    respuestas = []; pedido = null; resultado = null;
    $("resultado").classList.add("sb-hide"); $("anuncio").classList.add("sb-hide"); $("mascota").classList.add("sb-hide");
    const st = $("stage"); st.style.backgroundImage = ""; st.classList.remove("casa");
    globo.classList.remove("sb-hide");
    st.scrollIntoView({ behavior: "smooth" });
    cara("base", true);
    ga("test_repetir", { test: "sombrero" });
    bt("juego_inicio", { o: "sombrero" });
    elegirModo();
  });
})();
