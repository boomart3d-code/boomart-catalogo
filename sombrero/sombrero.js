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
  const sinRepetir = (clave, l) => { if (!mazos[clave] || !mazos[clave].length) mazos[clave] = barajar(l.slice()); return mazos[clave].pop(); };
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

  // ---------- estado ----------
  let datos = null, nombre = "", respuestas = [], pedido = null, resultado = null, puntos = null, segunda = null;
  let escribiendo = 0;

  // ---------- sonido (solo después del primer toque) ----------
  const SON = {}; let sonido = true, musica = null;
  const cargaSon = (n, vol) => { try { const a = new Audio(A + "audio/" + n + ".mp3"); a.preload = "auto"; a.volume = vol; SON[n] = a; } catch (_) {} };
  const suena = (n) => { if (!sonido || !SON[n]) return; try { const a = SON[n].cloneNode(); a.volume = SON[n].volume; a.play().catch(() => {}); } catch (_) {} };
  function prepararSonido() {
    [["tap", .5], ["pop", .6], ["magia", .55], ["impresora", .35], ["redoble", .7], ["fanfarria", .7], ["brillo", .5]].forEach(([n, v]) => cargaSon(n, v));
    try { musica = new Audio(A + "audio/musica.mp3"); musica.loop = true; musica.volume = .22; if (sonido) musica.play().catch(() => {}); } catch (_) {}
  }
  $("sonido").addEventListener("click", () => {
    sonido = !sonido; $("sonido").textContent = sonido ? "🔊" : "🔇";
    $("sonido").setAttribute("aria-label", sonido ? "Silenciar" : "Activar sonido");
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

  // escribe en el globo letra por letra mientras el sombrero «habla»
  async function decir(texto, opts) {
    const o = opts || {};
    const yo = ++escribiendo;
    globo.classList.remove("sb-hide");
    estado("habla");
    const html = texto.replace("{nombre}", '<span class="nom">' + esc(nombre || "mago") + "</span>");
    if (reducido || o.rapido) { globo.innerHTML = html; }
    else {
      const plano = html.replace(/<[^>]+>/g, "");
      for (let k = 1; k <= plano.length; k += 2) {
        if (yo !== escribiendo) return;
        globo.innerHTML = esc(plano.slice(0, k)) + '<span class="cursor">▍</span>';
        await espera(16);
      }
      globo.innerHTML = html;
    }
    if (yo === escribiendo) estado(o.estado || "idle");
    if (o.pausa) await espera(o.pausa);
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
  fetch("preguntas.json?v=1").then((r) => r.json()).then((d) => { datos = d; }).catch(() => {
    $("empezar").textContent = "Recarga la página"; $("empezar").disabled = true;
  });
  $("empezar").addEventListener("click", async () => {
    if (!datos) return;
    prepararSonido(); suena("tap");
    ga("test_inicio", { test: "sombrero" });
    $("portada").classList.add("sb-hide");
    // el escenario arriba del todo: en celulares bajos el botón queda más abajo y se cortaría el sombrero
    window.scrollTo({ top: $("stage").getBoundingClientRect().top + window.scrollY, behavior: reducido ? "auto" : "smooth" });
    await imprimir();
  });

  // ---------- 2 · Bum imprime el sombrero ----------
  async function imprimir() {
    const esc2 = $("escena");
    esc2.classList.remove("sb-hide");
    $("top").classList.remove("sb-hide");
    velasProgreso(0, datos.preguntas.length + 1);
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
    suena("magia"); cara("sorpresa"); estado("salta");
    await espera(700);
    cara("base", true);
    await decir("¡Ah, otra cabeza! Soy el Sombrero de Bum: esta impresora me hizo en 47 minutos y medio, capa por capa. ¿Cómo te llamas?");
    pedirNombre();
  }

  function pedirNombre() {
    panel.innerHTML = '<form class="sb-campo" id="fNombre"><input id="iNombre" maxlength="18" autocomplete="given-name" placeholder="Tu nombre" aria-label="Tu nombre"><button class="sb-boton" type="submit">Listo</button></form>';
    const f = $("fNombre"), i = $("iNombre");
    setTimeout(() => i.focus({ preventScroll: true }), 50);
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      nombre = limpiaNombre(i.value) || "Mago misterioso";
      suena("tap"); panel.innerHTML = "";
      poseBum("emocionado", true);
      await decir(azar([
        "¿{nombre}? Mmm… tu cabeza se siente interesante. Empecemos.",
        "Mucho gusto, {nombre}. No te muevas, que leo pensamientos (y no se puede hacer trampa).",
        "{nombre}… lindo nombre. Veamos qué hay ahí adentro.",
      ]), { pausa: 900 });
      preguntar(0);
    });
  }

  // ---------- 3 · preguntas ----------
  async function preguntar(k) {
    const total = datos.preguntas.length;
    if (k >= total) return pedirAlOido();
    const p = datos.preguntas[k];
    velasProgreso(k, total + 1);
    poseBum("curioso");
    cara(k % 3 === 2 ? "piensa" : "base");
    await decir(p.texto);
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
    const casa = datos.preguntas[k].opciones[i].c;
    cara(CARA[casa], true); poseBum(BUM[casa], true);
    await espera(250);
    await decir(sinRepetir("r" + casa, REACCION[casa]), { pausa: 800 });
    delete panel.dataset.ocupado;
    preguntar(k + 1);
  }

  // ---------- 4 · el pedido al oído ----------
  async function pedirAlOido() {
    const p = datos.pedido;
    velasProgreso(datos.preguntas.length, datos.preguntas.length + 1);
    cara("picaro", true); poseBum("curioso");
    await decir("Psst… {nombre}… acércate. Dicen que escucho lo que me piden. ¿Tienes una casa favorita?");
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
    datos.preguntas.forEach((p, k) => {
      const o = p.opciones[respuestas[k]];
      pts[o.c] += 2; prim[o.c] += 1; if (o.s) pts[o.s] += 1;
    });
    if (pedido) pts[pedido] += datos.pedido.peso;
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
    velasProgreso(datos.preguntas.length + 1, datos.preguntas.length + 1);
    const r = calcular(); resultado = r.gana; segunda = r.segunda; puntos = r.pts;
    const C = CASAS[resultado], C2 = CASAS[segunda];
    poseBum("curioso");
    cara("piensa", true);
    await decir("Mmm… {nombre}… a ver, a ver… no me apures, que soy un sombrero viejo…", { estado: "piensa", pausa: 1100 });
    await decir("Veo " + C.rasgo + "… mucho " + C.rasgo + "…", { estado: "piensa", pausa: 900 });
    if (r.cerca) {
      cara("sorpresa", true); estado("tiembla");
      await decir("¡Pero también hay " + C2.rasgo + "! ¡Qué difícil! ¡Me estás haciendo sudar el ala!", { estado: "tiembla", pausa: 1100 });
    } else {
      await decir("Y un poquito de " + C2.rasgo + "… pero no lo suficiente.", { estado: "piensa", pausa: 900 });
    }
    if (pedido && pedido === resultado) await decir("Y me pediste " + CASAS[pedido].nombre + "… sí, ya me lo imaginaba.", { estado: "piensa", pausa: 800 });
    else if (pedido) await decir("Me pediste " + CASAS[pedido].nombre + "… lo tomo en cuenta, pero…", { estado: "piensa", pausa: 900 });
    cara("sorpresa", true);
    await decir("¡Ya sé! Tú perteneces a…", { estado: "tiembla" });
    suena("redoble");
    estado("tiembla");
    await espera(reducido ? 300 : 1900);
    anunciar(C);
  }

  async function anunciar(C) {
    globo.classList.add("sb-hide");
    cara("grito"); estado("pop");
    suena("fanfarria"); suena("brillo");
    const st = $("stage");
    st.style.setProperty("--c1", C.c1); st.style.setProperty("--c2", C.c2);
    st.style.backgroundImage = "url('" + A + "sala-" + resultado + ".webp')";
    st.classList.add("casa");
    const fl = $("flash"); fl.classList.remove("on"); void fl.offsetWidth; fl.classList.add("on");
    const an = $("anuncio"); an.innerHTML = "<b>¡" + C.nombre.toUpperCase() + "!</b>"; an.style.setProperty("--c2", C.c2); an.classList.remove("sb-hide");
    const m = $("mascota"); m.src = A + "mascota-" + resultado + ".webp"; m.classList.remove("sb-hide");
    poseBum("emocionado", true);
    confeti([C.c1, C.c2, "#ffffff"]);
    ga("test_resultado", { test: "sombrero", resultado: C.nombre });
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
    $("rPre").textContent = "El Sombrero de Bum dice que " + nombre + " es de";
    $("rCasa").textContent = C.nombre.toUpperCase();
    $("rNombre").textContent = C.emoji + " " + nombre + " " + C.emoji;
    $("rMascota").src = A + "mascota-" + resultado + ".webp";
    $("rRasgos").innerHTML = C.rasgos.map((t) => "<span>" + esc(t) + "</span>").join("");
    $("rDesc").textContent = C.desc;
    let nota = "Tu segunda casa: " + CASAS[segunda].nombre + " " + CASAS[segunda].emoji + " (" + pct[segunda] + " %).";
    if (pedido && pedido !== resultado) nota = "Pediste " + CASAS[pedido].nombre + ", pero el sombrero no se equivoca (casi nunca). " + nota;
    $("rNota").textContent = nota;
    $("rSala").textContent = "Tu sala común: " + C.sala;
    $("rBarras").innerHTML = "GHRS".split("").sort((a, b) => pct[b] - pct[a]).map((c) =>
      '<div class="sb-barra"><span>' + CASAS[c].emoji + " " + CASAS[c].nombre + '</span><i><b style="background:' + CASAS[c].c2 + '" data-w="' + pct[c] + '"></b></i><span>' + pct[c] + " %</span></div>").join("");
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
    try { await Promise.all([document.fonts.load('900 120px "Barlow Condensed"'), document.fonts.load('800 60px "Barlow Condensed"')]); } catch (_) {}
    const [fondo, sombrero, mascota, logo] = await Promise.all([cargaImg(A + "sala-" + resultado + ".webp"), cargaImg(A + "sombrero-grito.webp"), cargaImg(A + "mascota-" + resultado + ".webp"), cargaImg("../assets/boomart-logo.svg")]);
    if (fondo) { const k = Math.max(W / fondo.width, H / fondo.height); x.drawImage(fondo, (W - fondo.width * k) / 2, (H - fondo.height * k) / 2, fondo.width * k, fondo.height * k); }
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "rgba(8,6,18,.55)"); g.addColorStop(.45, "rgba(8,6,18,.35)"); g.addColorStop(1, "rgba(8,6,18,.92)");
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    const txt = (t, y, tam, color, peso, borde) => {
      x.font = (peso || 900) + " " + tam + 'px "Barlow Condensed", "Arial Narrow", sans-serif'; x.textAlign = "center";
      let s = tam; while (x.measureText(t).width > W - 120 && s > 30) { s -= 4; x.font = (peso || 900) + " " + s + 'px "Barlow Condensed", "Arial Narrow", sans-serif'; }
      if (borde) { x.lineWidth = borde; x.strokeStyle = "#0c0906"; x.lineJoin = "round"; x.strokeText(t, W / 2, y); }
      x.fillStyle = color; x.fillText(t, W / 2, y);
    };
    // todo entre y 220 y 1780: arriba y abajo las historias de IG/WhatsApp ponen su barra y la caja de respuesta
    txt("EL SOMBRERO DE BUM DICE:", 250, 70, "#ffffff", 900, 10);
    if (sombrero) { const w = 470, h = sombrero.height * w / sombrero.width; x.drawImage(sombrero, (W - w) / 2, 280, w, h); }
    txt(nombre.toUpperCase(), 850, 120, "#ffffff", 900, 14);
    txt("ES DE", 925, 60, "#e8e1d3", 800, 8);
    txt("¡" + C.nombre.toUpperCase() + "!", 1095, 200, C.c2, 900, 18);
    x.font = '800 54px "Barlow Condensed", sans-serif'; x.fillStyle = "#ffffff"; x.textAlign = "center";
    x.fillText(C.rasgos.join("  ·  "), W / 2, 1172);
    if (mascota) { const k = Math.min(460 / mascota.width, 345 / mascota.height); const w = mascota.width * k, h = mascota.height * k; x.drawImage(mascota, (W - w) / 2, 1200, w, h); }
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
      bt("compartir", { b: "sombrero_imagen", d: { casa: CASAS[resultado].nombre } });
      ga("test_compartir_imagen", { test: "sombrero", resultado: CASAS[resultado].nombre });
    } finally { btn.disabled = false; btn.textContent = orig; }
  }
  $("bImagen").addEventListener("click", (e) => compartirImagen(e.currentTarget));
  $("bReto").addEventListener("click", async () => {
    const url = enlace("reto-sombrero"), t = textoCompartir();
    bt("compartir", { b: "sombrero_reto", d: { casa: CASAS[resultado].nombre } });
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
    preguntar(0);
  });
})();
