/* Ron comenta las partidas online: solo habla en los momentos importantes y nunca da pistas (cuenta lo que ya pasó).
   A cada jugador le habla desde su lado. Las voces están en assets/juegos/ajedrez/voz-online/<grupo>-<n>.mp3 */
(function () {
  "use strict";
  // grupo: [gesto, frases…]; el número de la voz es el orden de la frase
  const FRASES = {
    inicio: ["explica", "¡Bienvenidos al duelo! Yo solo miro... y comento. Mucho.", "Dos valientes, un tablero. ¡Que empiece el duelo!", "Prometo ser imparcial. Bueno... casi."],
    revancha: ["picaro", "¿Otra vez ustedes dos? ¡Me encanta!", "¡Revancha! Esto ya es personal."],
    primera: ["sorprendido", "¡Cayó la primera ficha! Esto ya empezó."],
    capturo: ["celebra", "¡Zas! Esa ficha ya es tuya.", "¡Toma! Eso tuvo que doler.", "¡Buena! Una menos del otro lado.", "¡Qué golpe! Hasta a mí me dolió."],
    pierdo: ["sorprendido", "¡Auch! Esa te hacía falta.", "Se llevó una tuya. Yo no lo dejaría así.", "Uy, esa dolió hasta aquí.", "¡Oye! ¿Vas a permitir eso?"],
    cambio: ["picaro", "Ojo por ojo, ficha por ficha.", "¡Se la devolvió! Esto es una guerra."],
    peon: ["picaro", "¡Un peón menos!", "Pobre peón. Era muy joven."],
    reina_yo: ["triunfo", "¡Le quitaste la reina! Yo estaría temblando.", "¡La reina rival, hecha pedazos! ¡Eso fue magia!"],
    reina_mia: ["asustado", "Uy, tu reina... Respira. Todavía se puede.", "¡Tu reina, no! Bueno... a luchar con lo que queda."],
    jaque_yo: ["jaque", "¡Jaque! ¡Esto se puso buenísimo!", "¡Jaque! ¡Que tiemble ese rey!", "¡Jaque! Eso no se lo esperaba."],
    jaque_mio: ["asustado", "¡Jaque a tu rey! ¡Que no cunda el pánico!", "¡Cuidado, te dieron jaque!", "¡Jaque! Tu rey está sudando."],
    enroque: ["confiado", "¡Enroque! El rey se fue a esconder.", "Rey guardado, torre lista. Muy elegante."],
    corona_yo: ["celebra", "¡Tu peón llegó al final! ¡Qué orgullo!"],
    corona_rival: ["sorprendido", "¡Su peón coronó! Esto se complicó."],
    tablas_ofrece: ["pensando", "Te ofrecen tablas. ¿Paz o guerra?"],
    reloj_yo: ["nervioso", "¡El reloj, el reloj! ¡Te queda menos de un minuto!", "¡Corre, corre, que se acaba el tiempo!"],
    reloj_rival: ["picaro", "¡A tu rival se le acaba el tiempo!"],
    tardo: ["pensando", "¿Sigues ahí? Ya me comí dos sándwiches.", "Piensa con calma... pero piensa, ¿eh?"],
    tarda_rival: ["picaro", "Tu rival está pensando mucho. Interesante.", "¿Tu rival se fue a comer algo?"],
    senal: ["explica", "Tu rival se quedó sin señal. Dale un momento."],
    silencio: ["pensando", "Qué silencio... se escucha hasta respirar al caballo.", "Esto está más tenso que un examen de pociones.", "Yo no digo nada... pero qué partida.", "Nadie parpadea. Ni yo."],
    mate: ["felicita", "¡Jaque mate! ¡Qué partidazo! Yo pido la revancha por ustedes."],
    gano_mate: ["felicita", "¡Jaque mate! ¡Ganaste! ¡Eso fue brillante!", "¡Mate! ¡Yo sabía que podías! Bueno... casi."],
    pierdo_mate: ["derrotado", "¡Jaque mate! Esta vez no se pudo. ¡Pide la revancha!", "Te dieron mate... pero jugaste con valor."],
    gano_tiempo: ["felicita", "¡Se le acabó el tiempo! ¡Ganaste!"],
    pierdo_tiempo: ["derrotado", "¡Se acabó tu tiempo! El reloj no perdona."],
    gano_rinde: ["felicita", "¡Se rindió! ¡La victoria es tuya!"],
    pierdo_rinde: ["confiado", "Te rendiste. No pasa nada, ya habrá revancha."],
    tablas: ["base", "¡Empate! Nadie gana, nadie llora.", "Tablas. ¡Qué duelo tan parejo!"],
  };

  window.NarradorAj = { FRASES, inicia({ M, padre }) {
    const RUTA = M.RUTA;
    padre.insertAdjacentHTML("beforeend", '<div class="aj-narra" id="onNarra"><button type="button" class="aj-narra-ron" id="onRon"><span><img src="' + RUTA + 'ron/ron-base.webp" alt=""></span><i aria-hidden="true">🔇</i></button><p class="aj-globo" id="onDice"></p></div>');
    const caja = document.getElementById("onNarra"), boton = document.getElementById("onRon"), cara = boton.querySelector("img"), globo = document.getElementById("onDice");
    const bolsa = {}, ya = {};
    let actual = "base", fuente = null, turno = 0, cuando = -1e9, ocupadoHasta = 0, reloj = 0, espera = 0, callado = 0;

    function gesto(g) {
      if (g === actual) return;
      actual = g; cara.src = RUTA + "ron/ron-" + g + ".webp";
      cara.classList.remove("cambia"); void cara.offsetWidth; cara.classList.add("cambia");
    }
    function calla() {
      turno++; clearTimeout(reloj); clearTimeout(espera); ocupadoHasta = 0; caja.classList.remove("habla");
      if (fuente) { try { fuente.stop(); } catch (_) {} fuente = null; M.subeMusica(); }
    }
    const suelta = (ms) => { clearTimeout(reloj); const mio = turno; ocupadoHasta = Math.max(ocupadoHasta, performance.now() + ms - 400); reloj = setTimeout(() => { if (mio !== turno) return; caja.classList.remove("habla"); ocupadoHasta = 0; gesto("base"); }, ms); };
    // las frases salen de una bolsa: no se repite ninguna hasta decirlas todas, ni la última al volver a llenarla
    function saca(grupo) {
      const n = FRASES[grupo].length - 1; let b = bolsa[grupo];
      if (!b || !b.length) {
        b = bolsa[grupo] = Array.from({ length: n }, (_, i) => i + 1).sort(() => Math.random() - 0.5);
        if (n > 1 && b[b.length - 1] === ya[grupo]) b.unshift(b.pop());
      }
      return (ya[grupo] = b.pop());
    }
    function di(grupo, cual) {
      const n = cual || saca(grupo), texto = FRASES[grupo][n], t0 = performance.now();
      calla(); cuando = t0; callado = 0;
      const mio = turno, ctx = M.ctx(); caja.dataset.voz = grupo + "-" + n;
      gesto(FRASES[grupo][0]); globo.textContent = texto; caja.classList.add("habla");
      globo.classList.remove("pop"); void globo.offsetWidth; globo.classList.add("pop");
      suelta(1500 + texto.length * 48);
      if (!M.voz() || !ctx || ctx.state !== "running") return;
      M.carga(RUTA + "voz-online/" + grupo + "-" + n + ".mp3?v=1").then((b) => {
        if (mio !== turno || !M.voz() || performance.now() - t0 > 2500) return;      // si la voz llega tarde, basta con el texto
        const x = ctx.createBufferSource(); x.buffer = b; x.connect(ctx.destination); fuente = x; M.bajaMusica();
        x.onended = () => { if (fuente === x) { fuente = null; M.subeMusica(); } };
        x.start(); suelta(Math.max(b.duration * 1000 + 700, 1500 + texto.length * 48 - (performance.now() - t0)));
      }).catch(() => {});
    }
    const hace = () => performance.now() - cuando, hablando = () => performance.now() < ocupadoHasta;
    const luego = (ms, grupo, cual) => { clearTimeout(espera); espera = setTimeout(() => di(grupo, cual), ms); };
    const quiza = (p) => Math.random() < p;

    // ---------- lo que pasó en el tablero ----------
    function jugada(propia) {
      const g = M.juego(), h = g.historia, mv = h.length && h[h.length - 1].mv;
      if (!mv || document.hidden || g.estado().fin) return;                          // el final se comenta aparte
      const cap = (mv.captura || "").toLowerCase(), previa = h.length > 1 ? h[h.length - 2].mv : null, yo = propia ? "_yo" : "_mio";
      const comidas = h.reduce((n, x) => n + (x.mv.captura ? 1 : 0), 0), cambio = cap && previa && previa.captura && previa.hasta === mv.hasta;
      callado++;
      if (cap === "q") return luego(500, propia ? "reina_yo" : "reina_mia");
      if (mv.corona) return luego(500, propia ? "corona_yo" : "corona_rival");
      if (g.enJaque()) { if (hace() > 7000 || quiza(0.5)) luego(600, "jaque" + yo); return; }
      if (hablando()) return;
      if (comidas === 1 && cap) return luego(450, "primera");
      if (cap && cap !== "p") { if (hace() > 7000) luego(450, cambio && quiza(0.5) ? "cambio" : propia ? "capturo" : "pierdo"); return; }
      if (cap) { if (hace() > 16000 && quiza(0.4)) luego(450, cambio ? "cambio" : "peon"); return; }
      if (mv.enroque) { if (hace() > 9000) luego(400, "enroque"); return; }
      if (callado >= 10 && hace() > 60000 && quiza(0.3)) luego(500, "silencio");
    }

    // ---------- el reloj y las demoras ----------
    let clave = "", desde = 0, tarde = -1e9, corte = -1e9, estaba = true, dichas = {};
    const unaVez = (k, f) => { if (!dichas[k]) { dichas[k] = 1; f(); } };
    function tiempo(d) {                                   // { partida, n, corre, mio, rival, total, enlinea, soy }
      const k = d.partida + ":" + d.n, t = performance.now();
      if (k !== clave) { if (!clave || clave.split(":")[0] !== String(d.partida)) { dichas = {}; estaba = true; tarde = -1e9; } clave = k; desde = t; }
      if (document.hidden) { desde = t; return; }
      if (estaba && !d.enlinea && t - corte > 60000 && !hablando()) { corte = t; di("senal"); }
      estaba = d.enlinea;
      if (!d.corre) return;
      const largo = d.total > 60000;
      if (d.soy) {
        if (d.mio < 20000 && d.mio > 9000) unaVez("corre", () => di("reloj_yo", 2));
        else if (largo && d.mio < 60000 && d.mio > 45000) unaVez("minuto", () => di("reloj_yo", 1));
      } else if (d.rival < (largo ? 60000 : 20000) && d.rival > 8000 && !hablando()) unaVez("rival", () => di("reloj_rival"));
      if (t - desde > (d.soy ? 45000 : 50000) && t - tarde > 100000 && !hablando() && hace() > 12000 && (d.soy ? d.mio : d.rival) > 75000 && d.enlinea) { tarde = t; di(d.soy ? "tardo" : "tarda_rival"); }
    }

    function pintaVoz() { const v = M.voz(), t = v ? "Silenciar la voz de Ron" : "Activar la voz de Ron"; caja.classList.toggle("mudo", !v); boton.setAttribute("aria-label", t); boton.title = t; }
    boton.addEventListener("click", () => { M.cambiaVoz(); M.avisa(M.voz() ? "Ron habla" : "Ron en silencio"); });
    pintaVoz();
    return {
      di, jugada, tiempo, calla, pintaVoz,
      callaVoz: () => { if (fuente) { try { fuente.stop(); } catch (_) {} fuente = null; M.subeMusica(); } },
      empieza: (revancha) => { callado = 0; luego(900, revancha ? "revancha" : "inicio"); },
      fin(motivo, gane) {
        const r = gane === null ? "tablas" : (gane ? "gano_" : "pierdo_") + ({ mate: "mate", rendicion: "rinde", tiempo: "tiempo" }[motivo] || "mate");
        luego(motivo === "mate" ? 700 : 250, motivo === "mate" && quiza(0.25) ? "mate" : r);
      },
      // en el celular va en una franja sobre el rival; en computadora, en la columna izquierda. Nunca tapa el tablero
      sitio(p) {
        caja.className = caja.className.replace(/ ?(grande|sobre)\b/g, "");
        if (p.ancha) {
          const alto = p.piso - p.techo - 16, an = p.ancho;
          caja.classList.add("grande"); caja.style.cssText = "left:" + p.izq + "px;top:" + (p.techo + 8) + "px;width:" + an + "px;height:" + alto + "px;--n:" + Math.round(Math.max(p.echado ? 44 : 58, Math.min(alto - (an < 215 ? 126 : Math.max(96, alto * 0.55)), an * 0.72, 210))) + "px";
          caja.classList.toggle("aj-oculto", alto < 120);
          return;
        }
        const libre = p.techo - p.barra; caja.classList.remove("aj-oculto");
        if (libre >= 50) { const n = Math.min(74, libre - 6); caja.style.cssText = "left:10px;right:10px;top:" + (p.techo - n - 4) + "px;height:" + n + "px;--n:" + n + "px"; }
        else { caja.classList.add("sobre"); caja.style.cssText = "left:8px;right:8px;top:" + Math.max(2, p.techo - 58) + "px;height:54px;--n:52px"; }
      },
    };
  } };
})();
