/* El reto del día: un mate distinto cada día, con Ron. El tablero lo pone ajedrez.js (window.Mesa), los problemas retos.js,
   la comprobación mate.js y la racha nivel.js. Vale cualquier jugada que de verdad lleve al mate, no solo la prevista. */
(function () {
  "use strict";
  const { banco, FRASES, SUELTAS } = window.RETOS;
  const $ = (id) => document.getElementById(id), raiz = document.documentElement.dataset.raiz;
  const ga = (n, p) => { try { window.gtag && window.gtag("event", n, p || {}); } catch (_) {} };
  const bt = (n, p) => { try { window.BoomartTrack && window.BoomartTrack.event(n, p); } catch (_) {} };
  const ver = (id, si) => $(id).classList.toggle("aj-oculto", !si);
  const azar = (l) => l[Math.floor(Math.random() * l.length)];
  const casilla = (x) => "abcdefgh"[x % 8] + ((x >> 3) + 1), texto = (m) => casilla(m.desde) + casilla(m.hasta);
  const sq = (t) => (+t[1] - 1) * 8 + t.charCodeAt(0) - 97;
  const DIFICULTAD = { m1: ["Mate en 1", "fácil"], m2: ["Mate en 2", "medio"], d2: ["Mate en 2", "difícil"], m3: ["Mate en 3", "experto"] };
  const reto = Nivel.retoDe(Nivel.hoy(), banco), [QUE, NIVEL] = DIFICULTAD[reto.tipo];
  let quedan = reto.n, turno = 0, errores = 0, fallos = 0, hechas = [], hablo = Promise.resolve(true);

  const di = (frase, gesto) => (hablo = Rival.habla({ texto: frase[0], voz: frase[1], gesto }));
  const botones = (pista) => { $("clPista").disabled = !pista; };

  // ---------- la portada: hoy, lo ya resuelto y cuánto falta para el siguiente ----------
  const estrellas = (n) => "⭐".repeat(n);
  function falta() {
    const ms = Date.parse(Nivel.otroDia(reto.fecha, 1) + "T05:00:00Z") - Date.now();      // medianoche de Lima
    if (ms <= 0) return "¡Ya hay un reto nuevo! Vuelve a cargar la página.";
    const min = Math.ceil(ms / 60e3), h = Math.floor(min / 60), m = min % 60;
    return "Próximo reto en " + (h ? h + " h " : "") + (m || !h ? m + " min" : "").trim();
  }
  function portada() {
    const p = Nivel.lee(), hecho = p.reto.dias[reto.fecha], seguidos = Nivel.racha(p.reto.dias, reto.fecha);
    const cuando = new Date(reto.fecha + "T12:00:00Z").toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
    $("retoCuando").textContent = "Reto n.º " + reto.numero + " · " + cuando;
    $("retoDato").textContent = QUE + " · juegan las blancas · nivel " + NIVEL;
    $("retoHecho").textContent = hecho ? "✓ Resuelto hoy " + estrellas(hecho) : "";
    $("retoRacha").textContent = seguidos ? "🔥 " + seguidos + (seguidos === 1 ? " día seguido" : " días seguidos") + (hecho ? "" : ": no la pierdas") : "Resuélvelo cada día y arma tu racha";
    ver("retoHecho", !!hecho); ver("retoComparte", !!hecho); ver("retoCuenta", !!hecho);
    $("retoEmpieza").textContent = hecho ? "Volver a jugarlo" : "Resolver el reto de hoy";
    $("retoEmpieza").classList.toggle("sec", !!hecho);
    $("retoCuenta").textContent = falta();
  }
  async function comparte() {
    const p = Nivel.lee(), hecho = p.reto.dias[reto.fecha] || 0, seguidos = Nivel.racha(p.reto.dias, reto.fecha);
    const t = "♟ Reto de ajedrez de Ron n.º " + reto.numero + " · " + QUE.toLowerCase() + "\n" + estrellas(hecho) + (seguidos > 1 ? " · racha 🔥" + seguidos : "") + "\n¿Puedes resolverlo? https://boomart.pe/juegos/ajedrez/reto/?src=compartir";
    ga("reto_compartir", { numero: reto.numero }); bt("compartir", { o: "reto", t: "enlace" });
    if (navigator.share) { try { await navigator.share({ text: t }); } catch (_) {} return; }
    window.open("https://wa.me/?text=" + encodeURIComponent(t), "_blank", "noopener");
  }

  // ---------- jugar ----------
  async function empieza() {
    const mio = ++turno;
    quedan = reto.n; errores = 0; fallos = 0; hechas = [];
    Rival.precargaProfe(); Mesa.abre(); avance(); botones(false);
    ga("reto_inicio", { numero: reto.numero }); bt("juego_inicio", { o: "reto", d: { c: reto.tipo } });
    await Mesa.pon(reto.fen, "", "w");
    if (mio !== turno) return;
    di(FRASES[reto.tipo], reto.tipo === "m1" ? "saluda" : "senala"); botones(true); Mesa.libre(true);
  }
  function avance() {
    $("turno").innerHTML = "<span>" + QUE + "</span>";
    $("pasos").innerHTML = Array.from({ length: reto.n }, (_, i) => '<i class="' + (i < reto.n - quedan ? "ya" : i === reto.n - quedan ? "va" : "") + '"></i>').join("");
  }
  const vale = (ops) => ops.some((m) => Mate.sirve(Mesa.juego(), m, quedan));
  // ¿la jugada recién hecha mantiene el mate? (al coronar se puede elegir una pieza que no sirve)
  function sigueEnPie(g) {
    return g.legales().every((x) => { g.prueba(x); const f = Mate.hay(g, quedan - 1); g.vuelve(); return f; });
  }
  async function hecha(mv) {
    const mio = turno, g = Mesa.juego(), fin = g.estado().fin;
    botones(false);
    if (fin === "mate") return gana();
    if (quedan === 1 || fin || !sigueEnPie(g)) {
      await Mesa.espera(500); if (mio !== turno) return;
      await Mesa.pon(reto.fen, hechas.join(" "), "w"); if (mio !== turno) return;
      mal(); botones(true); Mesa.libre(true); return;
    }
    hechas.push(texto(mv)); quedan--; fallos = 0; avance();
    Mesa.avisa("¡Bien!"); Mesa.suena("brillo", 0.45);
    di(quedan === 1 ? FRASES.remata : FRASES.faltan, "picaro");
    await Mesa.espera(750); if (mio !== turno) return;
    const r = texto(Mate.defensa(Mesa.juego(), quedan));
    await Mesa.juega(r); if (mio !== turno) return;
    hechas.push(r); botones(true); Mesa.libre(true);
  }
  function mal() {
    errores++; fallos++;
    if (fallos === 1) di(SUELTAS.mal[(errores - 1) % SUELTAS.mal.length], "corrige");
    else { senala(fallos - 1); di(SUELTAS.pista[fallos === 2 ? 0 : 1], "secreto"); }
  }
  function rumbo() {
    const g = Mesa.juego();
    const m = quedan === reto.n ? g.legales(sq(reto.clave)).find((x) => x.hasta === sq(reto.clave.slice(2))) : Mate.claves(g, quedan)[0];
    return m && [m.desde, m.hasta];
  }
  function senala(nivel) {
    const r = rumbo();
    if (r) Mesa.apunta(nivel > 1 ? { pista: r, fl: [r], ca: [] } : { pista: [r[0]] });
  }
  $("clPista").addEventListener("click", () => {
    errores++; fallos = Math.max(fallos, 1) + 1;
    const nivel = Math.min(2, fallos - 1);
    senala(nivel); Mesa.suena("tap", 0.4); di(SUELTAS.pista[nivel - 1], "secreto");
  });
  $("clRepite").addEventListener("click", () => { Mesa.suena("tap", 0.4); empiezaOtraVez(); });
  async function empiezaOtraVez() {
    const mio = ++turno, con = errores;
    quedan = reto.n; fallos = 0; hechas = []; errores = con; avance();
    await Mesa.pon(reto.fen, "", "w"); if (mio !== turno) return;
    botones(true); Mesa.libre(true);
  }

  // ---------- resuelto ----------
  async function gana() {
    const mio = ++turno, nota = errores === 0 ? 3 : errores === 1 ? 2 : 1;
    const p = Nivel.lee(), primera = !p.reto.dias[reto.fecha];
    let marco = 0;
    if (primera) {
      p.reto.dias[reto.fecha] = nota;
      marco = Nivel.premioDe(Nivel.racha(p.reto.dias, reto.fecha));
      if (marco) p.reto.premios[reto.fecha] = marco;
      Nivel.guarda(p);                                           // antes de dar el cromo, que guarda lo suyo
      ga("reto_fin", { numero: reto.numero, estrellas: nota }); bt("juego_fin", { o: "reto", d: { r: String(nota) } });
    }
    quedan = 0; avance(); botones(false); Mesa.libre(false); Mesa.suena("fanfarria", 0.55); Mesa.aviva(2);
    di(FRASES["gana" + nota], "celebra");
    let premio = "";
    if (marco) try {
      const c = await Cromos.otorga(marco);
      premio = Cromos.html(c.cromo, c.marco) + '<p class="aj-gana">' + (c.nuevo ? "¡Cromo nuevo por tu racha!" : c.mejora ? "¡Tu cromo subió de nivel!" : "Cromo repetido") + " (" + c.total + " de " + c.de + ")</p>";
    } catch (_) {}
    await hablo; await Mesa.espera(600);
    if (mio !== turno) return;
    if (marco) di(FRASES.premio, "orgulloso");
    const r = Nivel.resumen(Nivel.lee(), reto.fecha);
    Mesa.dialogo((premio || '<img class="aj-dialogo-ron" src="' + Rival.retrato("celebra") + '" alt="">') +
      "<h2>¡Jaque mate!</h2><p class=\"re-estrellas\">" + estrellas(nota) + "</p>" +
      "<p>" + (primera ? "" : "Este ya lo tenías resuelto. ") + "🔥 " + r.racha + (r.racha === 1 ? " día seguido" : " días seguidos") + " · " + falta().replace("Próximo reto", "otro reto") + "</p>" +
      '<button type="button" class="j-boton" data-a="comparte">Compartir mi resultado</button>' +
      '<a class="j-boton sec" href="' + raiz + 'juegos/carnet/?src=reto">♞ Mi nivel: ' + r.nivel + "</a>" +
      '<div class="cl-fila"><button type="button" class="aj-enlace" data-a="salir">Volver</button><a class="aj-enlace" href="../aprender/?src=reto">Aprender mates con Ron</a></div>' +
      '<a class="aj-producto" href="' + raiz + 'producto/ajedrez-de-hogwarts-4-casas/?src=reto">♟ ¿Quieres un ajedrez de verdad? Lo fabricamos en BoomArt →</a>',
      { comparte: () => { Mesa.dialogoAbierto(); comparte(); }, salir: () => { Mesa.cierra(); portada(); } });
  }

  function sale() { turno++; Rival.calla(); Mesa.cierra(); portada(); }
  Mesa.dirige({ vale, hecha, mal, sale });
  window.Clase = { rumbo };                                  // la usa la prueba que resuelve los retos
  $("retoEmpieza").addEventListener("click", empieza);
  $("retoComparte").addEventListener("click", comparte);
  setInterval(() => { $("retoCuenta").textContent = falta(); }, 20000);
  portada();
})();
