/* La clase: Ron habla, propone un ejercicio, corrige y da pistas. El tablero lo pone ajedrez.js (window.Mesa) y los textos, clases.js.
   Cada paso: d = lo que dice, v = su grabación, g = gesto · fen / jugadas = posición · fl = flechas · ca = casillas que brillan ·
   auto = jugadas que se ven solas · j = jugadas válidas · r = respuesta del rival · sn = snitches · q = preguntas. */
(function () {
  "use strict";
  const { CURSOS, RESULTADOS, SUELTAS } = window.ESCUELA;
  const $ = (id) => document.getElementById(id), raiz = document.documentElement;
  const ga = (n, p) => { try { window.gtag && window.gtag("event", n, p || {}); } catch (_) {} };
  const bt = (n, p) => { try { window.BoomartTrack && window.BoomartTrack.event(n, p); } catch (_) {} };
  const LISTA = CURSOS.flatMap((c) => c.lecciones.map((l, i) => Object.assign({ curso: c, num: i + 1 }, l)));
  const sq = (t) => (+t[1] - 1) * 8 + t.charCodeAt(0) - 97, casillas = (t) => (t || "").split(" ").filter(Boolean).map(sq);
  const azar = (l) => l[Math.floor(Math.random() * l.length)];
  let l = LISTA.find((x) => x.s === raiz.dataset.escuela), n = -1, turno = 0, lado = "w", fallos = 0, pistas = 0, malas = 0;
  let hablo = Promise.resolve(true), faltan = new Set(), votos = [], cambiada = false;

  const di = (frase, gesto) => (hablo = Rival.habla({ texto: frase[0], voz: frase[1], gesto }));
  const repite = () => { const p = l.pasos[n]; if (p && p.d) di([p.d, p.v], p.g); };

  // ---------- botones ----------
  function botones(o) {
    const ultimo = n >= l.pasos.length - 1;
    $("clPista").disabled = !o.pista; $("clSigue").disabled = !o.sigue;
    $("clSigue").classList.toggle("lista", !!o.sigue);
    $("clSigue").textContent = ultimo ? "Terminar ✓" : "Siguiente ›";
  }
  function avance() {
    $("turno").innerHTML = "<span>" + l.t + "</span>";
    $("pasos").innerHTML = l.pasos.map((_, i) => '<i class="' + (i < n ? "ya" : i === n ? "va" : "") + '"></i>').join("");
  }

  // ---------- un paso de la clase ----------
  async function paso(i) {
    const mio = ++turno, p = l.pasos[i];
    n = i; fallos = 0; pistas = 0; avance(); botones({}); opciones(null);
    if (p.resultado) { resultado(); return; }
    if (p.lado) lado = p.lado;
    if (p.fen || p.jugadas) await Mesa.pon(p.fen, p.jugadas, lado); else Mesa.marca(null);
    if (mio !== turno) return;
    for (const j of (p.auto || "").split(" ").filter(Boolean)) { await Mesa.espera(300); if (mio !== turno) return; await Mesa.juega(j); if (mio !== turno) return; }
    faltan = new Set(casillas(p.sn));
    Mesa.marca({ fl: (p.fl || "").split(" ").filter(Boolean).map((f) => [sq(f), sq(f.slice(2))]), ca: casillas(p.ca), sn: [...faltan] });
    di([p.d, p.v], p.g);
    const luego = l.pasos[i + 1]; if (luego) Rival.prepara(luego.v);
    if (p.q) opciones(p.q);
    else if (p.j || p.sn) { botones({ pista: true }); Mesa.libre(true); }
    else botones({ sigue: true });
  }
  function sigue() { if (n + 1 < l.pasos.length) paso(n + 1); else fin(); }
  // el alumno ya cumplió: se pasa solo al paso siguiente, pero recién cuando Ron termina la frase
  async function cumplido(rato) {
    const mio = turno;
    botones({ sigue: true });
    await hablo;
    await Mesa.espera(rato);
    if (mio === turno) sigue();
  }

  // ---------- lo que hace el alumno en el tablero ----------
  const texto = (m) => [m.desde, m.hasta].map((x) => "abcdefgh"[x % 8] + ((x >> 3) + 1)).join("");
  function esMate(m) { const g = Mesa.juego(); g.mover(m); const f = g.estado().fin; g.deshacer(); return f === "mate"; }
  const correcta = (p, m) => p.j === "*" || (p.j === "mate" ? esMate(m) : p.j.includes(texto(m)));
  const vale = (ops) => { const p = l.pasos[n]; return !!p.sn || ops.some((m) => correcta(p, m)); };
  async function hecha(mv) {
    const p = l.pasos[n], mio = turno;
    if (p.sn) {
      if (faltan.delete(mv.hasta)) Mesa.atrapa(mv.hasta);
      Mesa.turno(lado);
      if (faltan.size) { Mesa.libre(true); return; }
      Mesa.avisa("¡Las tienes!".replace("Las", casillas(p.sn).length > 1 ? "Las" : "La"));
    } else {
      const g = Mesa.juego();
      if (!g.enJaque()) Mesa.avisa(azar(["¡Bien!", "¡Eso es!", "¡Muy bien!", "¡Perfecto!"]));
      Mesa.suena("brillo", 0.45);
    }
    botones({});
    if (p.r) { await Mesa.espera(650); if (mio !== turno) return; await Mesa.juega(p.r); if (mio !== turno) return; }
    cumplido(p.r ? 800 : 1000);
  }
  function mal() {
    const mio = turno; let h;
    fallos++;
    if (fallos === 1) h = di(SUELTAS.mal[malas++ % SUELTAS.mal.length], "corrige");
    else { senala(fallos - 1); h = di(SUELTAS.pista[fallos === 2 ? 0 : 1], "secreto"); }
    // después de corregir, vuelve a verse lo que hay que hacer
    h.then((ok) => { if (ok) setTimeout(() => { if (mio === turno && h === hablo) Rival.escribe(l.pasos[n].d); }, 700); });
  }

  // ---------- pistas: primero brilla la ficha, luego aparece la flecha ----------
  function rumbo() {
    const p = l.pasos[n], g = Mesa.juego();
    if (!p.sn) { const m = g.legales().find((x) => correcta(p, x)); return m && [m.desde, m.hasta]; }
    const mia = g.tablero.findIndex((x) => x !== ""), previo = new Map([[mia, null]]);   // camino más corto a una snitch
    for (const cola = [mia]; cola.length;) {
      const x = cola.shift();
      if (faltan.has(x)) { let y = x; while (previo.get(y) !== mia) y = previo.get(y); return [mia, y]; }
      const c = Ajedrez.nuevo("8/8/8/8/8/8/8/8 " + lado + " - - 0 1"); c.tablero[x] = g.tablero[mia];
      c.legales(x).forEach((m) => { if (!previo.has(m.hasta)) { previo.set(m.hasta, x); cola.push(m.hasta); } });
    }
    return null;
  }
  function senala(nivel) {
    const r = rumbo();
    if (r) Mesa.apunta(nivel > 1 ? { pista: r, fl: [r], ca: [] } : { pista: [r[0]] });
  }
  $("clPista").addEventListener("click", () => {
    pistas = Math.min(2, pistas + 1); senala(pistas); Mesa.suena("tap", 0.4);
    const mio = turno, h = di(SUELTAS.pista[pistas - 1], "secreto");
    h.then((ok) => { if (ok) setTimeout(() => { if (mio === turno && h === hablo) Rival.escribe(l.pasos[n].d); }, 700); });
  });
  $("clRepite").addEventListener("click", () => { Mesa.suena("tap", 0.4); repite(); });
  $("clSigue").addEventListener("click", () => { Mesa.suena("tap", 0.4); sigue(); });

  // ---------- preguntas ----------
  function opciones(q) {
    const o = $("opciones");
    o.classList.toggle("aj-oculto", !q);
    if (!q) return;
    o.innerHTML = q.map((x, k) => '<button type="button" data-k="' + k + '">' + x[0] + "</button>").join("");
    o.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
      const v = q[+b.dataset.k][1];
      if (l.test) { votos.push(v); b.classList.add("si"); Mesa.suena("pop", 0.5); o.querySelectorAll("button").forEach((x) => { x.disabled = true; }); setTimeout(sigue, 350); return; }
      if (!v) { b.classList.add("no"); b.disabled = true; Mesa.suena("pop", 0.5); mal(); return; }
      b.classList.add("si"); o.querySelectorAll("button").forEach((x) => { x.disabled = true; });
      Mesa.avisa("¡Bien!"); Mesa.suena("brillo", 0.45); cumplido(700);
    }));
  }
  async function resultado() {
    const mio = turno, suma = {};
    votos.forEach((v, i) => { suma[v] = (suma[v] || 0) + 1 + i * 0.01; });     // si hay empate, pesan más las últimas
    const k = Object.keys(suma).sort((a, b) => suma[b] - suma[a])[0] || "r", r = RESULTADOS[k];
    Mesa.suena("fanfarria", 0.5); Mesa.aviva(2);
    di([r.d, r.v], r.g);
    await hablo; await Mesa.espera(500);
    if (mio === turno) fin(k);
  }

  // ---------- fin de la clase ----------
  async function fin(k) {
    const mio = ++turno, av = Avance.lee();
    av.hechas[l.s] = 1; if (k) av.estilo = k;
    const cursoListo = !av.cursos[l.curso.id] && l.curso.lecciones.every((x) => av.hechas[x.s]);
    if (cursoListo) av.cursos[l.curso.id] = 1;
    const hechas = LISTA.filter((x) => av.hechas[x.s]).length, todas = hechas === LISTA.length, gradua = todas && !av.diploma;
    if (gradua) av.diploma = Date.now();
    Avance.guarda(av);
    ga("escuela_fin", { clase: l.s, hechas }); bt("juego_fin", { o: "escuela", d: { r: l.s } });
    avance(); botones({}); opciones(null); Mesa.libre(false);
    if (!k) {
      Mesa.suena("fanfarria", 0.5); Mesa.aviva(2);
      if (gradua) di(SUELTAS.diploma[0], "orgulloso"); else if (cursoListo) di(SUELTAS.curso[0], "celebra"); else di(azar(SUELTAS.fin), "celebra");
    }
    let premio = "";
    if (cursoListo) try {
      const p = await Cromos.otorga(l.curso.marco);
      premio = Cromos.html(p.cromo, p.marco) + '<p class="aj-gana">' + (p.nuevo ? "¡Cromo nuevo!" : p.mejora ? "¡Tu cromo subió de nivel!" : "Cromo repetido") + " (" + p.total + " de " + p.de + ")</p>";
    } catch (_) {}
    if (mio !== turno) return;
    const i = LISTA.indexOf(l), prox = LISTA.slice(i + 1).concat(LISTA.slice(0, i)).find((x) => !av.hechas[x.s]) || null, r = k && RESULTADOS[k];
    const titulo = r ? "Eres " + r.n.toLowerCase() : gradua ? "¡Escuela terminada!" : cursoListo ? "¡Curso terminado!" : "¡Lección aprendida!";
    const sub = r ? "Juegas como " + r.maestro + "." : cursoListo && !gradua ? "Completaste «" + l.curso.titulo + "»." : "Clase: " + l.t + ".";
    Mesa.dialogo((premio || '<img class="aj-dialogo-ron" src="' + Rival.retrato(gradua ? "orgulloso" : "celebra") + '" alt="">') + "<h2>" + titulo + "</h2><p>" + sub + "</p>" +
      '<div class="cl-avance"><i style="width:' + (hechas / LISTA.length) * 100 + '%"></i></div><p class="cl-cuenta">' + hechas + " de " + LISTA.length + " clases</p>" +
      (todas ? '<button type="button" class="j-boton" data-a="diploma">🎓 Ver mi diploma</button>' : "") +
      (r ? '<button type="button" class="j-boton" data-a="comparte">Compartir mi estilo</button><a class="aj-enlace" href="../' + r.clase + '/">Ver la clase de mi estilo</a>' : "") +
      (l.practica ? '<a class="j-boton' + (prox ? " sec" : "") + '" href="' + raiz.dataset.raiz + "juegos/ajedrez/?linea=" + l.practica.replace(/ /g, "-") + "&n=" + encodeURIComponent(l.t) + '&src=escuela">⚔ Practicar contra Ron</a>' : "") +
      (prox && !r ? '<button type="button" class="j-boton" data-a="sigue">Siguiente: ' + prox.t + "</button>" : "") +
      '<div class="cl-fila"><button type="button" class="aj-enlace" data-a="otra">↻ Repetir</button><a class="aj-enlace" href="../">Todas las clases</a></div>' +
      '<a class="aj-producto" href="' + raiz.dataset.raiz + 'producto/ajedrez-de-hogwarts-4-casas/?src=escuela">♟ ¿Quieres un ajedrez de verdad? Lo fabricamos en BoomArt →</a>',
      { sigue: () => cambia(prox), otra: () => empieza(), diploma: () => { Mesa.dialogoAbierto(); Avance.diploma(); }, comparte: () => { Mesa.dialogoAbierto(); comparte(r); } });
  }
  async function comparte(r) {
    const t = "Según Ron, mi estilo de ajedrez es «" + r.n.toLowerCase() + "», como " + r.maestro + " ♟ ¿Y el tuyo? 👉 https://boomart.pe/juegos/ajedrez/aprender/cual-es-tu-estilo/?src=reto";
    ga("escuela_compartir", { tipo: "estilo" }); bt("compartir", { o: "escuela", t: "enlace" });
    if (navigator.share) { try { await navigator.share({ text: t }); } catch (_) {} return; }
    window.open("https://wa.me/?text=" + encodeURIComponent(t), "_blank", "noopener");
  }

  // ---------- entrar, salir y cambiar de clase ----------
  function claves() { const c = $("claves"); if (c) c.innerHTML = l.claves.map((x) => "<li>" + x + "</li>").join(""); }
  function empieza() {
    votos = []; lado = l.lado || "w"; n = 0;
    Rival.precargaProfe(); claves(); avance(); Mesa.abre(); paso(0);
    ga("escuela_inicio", { clase: l.s }); bt("juego_inicio", { o: "escuela", d: { c: l.s } });
  }
  function cambia(x) {
    l = x; cambiada = true;
    history.pushState({}, "", "../" + l.s + "/"); document.title = l.titulo;
    empieza();
  }
  function sale() {
    turno++; Rival.calla();
    if (cambiada) { location.reload(); return; }                     // la página de abajo es de otra clase: se carga la que corresponde
    Mesa.cierra();
  }
  window.addEventListener("popstate", () => location.reload());
  Mesa.dirige({ vale, hecha, mal, sale });
  window.Clase = { rumbo };                                  // la usa la prueba que da todas las clases
  if (Avance.lee().hechas[l.s]) $("yaHecha").classList.remove("aj-oculto");
  $("claseEmpieza").addEventListener("click", empieza);
})();
