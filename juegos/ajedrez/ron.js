/* El rival: su imagen, su globo y su voz. Las frases son propias, de ajedrez. */
(function () {
  "use strict";
  const RUTA = (document.documentElement.dataset.raiz || "../../") + "assets/juegos/ajedrez/";
  const FRASES = {"bienvenida":["¡Al fin llegas! Te estaba esperando. ¿Te crees bueno en el ajedrez?"],"saludo":["¡Hola! Yo llevo las oscuras. Tú mueves primero, suerte.","¿Otra partida? Esta vez no te la voy a poner fácil.","Hoy vengo inspirado, te lo advierto.","¿Listo? Saqué el tablero especialmente para ti."],"pensando":["Mmm... déjame pensarlo bien.","A ver, a ver...","Ya lo tengo... creo.","Ajá. Interesante. Muy interesante.","Dame un segundo, esto es delicado.","Si muevo esto... no, mejor no.","Qué posición tan rara, ¿no?"],"como":["¡Esa ficha me la llevo!","¡Ja! No la viste venir.","Gracias por el regalo.","¡Sí! Justo donde quería.","No me mires así, así es el ajedrez.","Una menos en tu ejército.","¡Adentro!","Eso estaba suelto, no pude resistir."],"pierdo":["¡Oye, esa me gustaba!","Auch. Eso no estaba en el plan.","Ya... buena jugada.","Eso dolió un poquito.","¡Ay! Se me escapó esa.","Uy, esa me la hiciste bien.","¡Eh! Con esa contaba yo.","Vale, lo admito: no la vi."],"reina_suya":["¡Tu reina es mía! Hoy no me para nadie.","¡La reina cayó! Ahora sí me siento grande."],"reina_mia":["¡No, mi reina! ¡Mi reina!","Sin mi reina... ahora tendré que pensar de verdad."],"jaque":["¡Jaque! Cuida a tu rey.","¡Jaque! ¿Y ahora qué vas a hacer?","¡Jaque! Mi caballo no perdona.","¡Jaque! Corre, corre.","¡Jaque! Ese rey está muy solito."],"en_jaque":["¡Uy, uy! Me estás poniendo nervioso.","Tranquilo, tranquilo... puedo salir de esta.","¿Jaque a mí? Qué atrevimiento.","Vale, vale, me muevo."],"enroque":["Mi rey se va a esconder un ratito.","Me guardo en la torre, por si acaso."],"corona":["¿Coronaste un peón? Esto se está poniendo serio.","Ese peón llegó lejos. Lo respeto."],"gano":["¡Jaque mate! La revancha es gratis.","¡Gané! No te pongas triste, jugaste bien.","¡Sí! Esta la voy a contar en la cena."],"perdi":["Me ganaste. Bien jugado, en serio.","Está bien, está bien... hoy la suerte era tuya.","Uf, qué partida. Quiero la revancha."],"tablas":["Tablas. Nadie pierde... aunque yo casi gano.","Empate. Digamos que te perdoné."],"pista":["Yo movería esa. De nada.","Mira bien la ficha que brilla.","Entre tú y yo: esa es buena."],"deshacer":["¿Volver atrás? Bueno... solo esta vez.","Está bien, hacemos como que no pasó."],"rendicion":["¿Ya te rindes? Si recién estaba empezando.","Bueno, se acepta. Pero vuelve mañana."],"espera":["¿Sigues ahí? El tablero no se mueve solo.","Tómate tu tiempo... pero no todo el día.","¿Te quedaste pensando o dormido?"]};
  const GESTOS = ["base", "pensando", "confiado", "sorprendido", "nervioso", "jaque", "celebra", "frustrado", "asustado", "picaro", "felicita", "derrotado", "triunfo", "explica"];
  const PROFE = ["explica", "saluda", "senala", "pensando", "corrige", "sorprendido", "picaro", "secreto", "celebra", "orgulloso"];   // con su traje de profesor, para las clases
  const $ = (id) => document.getElementById(id);
  let op = { ctx: () => null, sonido: () => false, alHablar: () => {}, alCallar: () => {} };
  let actual = "base", cuando = 0, fuente = null, turno = 0, precargado = false;
  const ultima = {}, BUF = {};

  const retrato = (g) => RUTA + "ron/profe-" + g + ".webp?v=1";
  function gesto(g, url) {
    if (g === actual) return;
    actual = g;
    const img = $("ronImg");
    img.src = url || RUTA + "ron/ron-" + g + ".webp";
    img.classList.remove("cambia"); void img.offsetWidth; img.classList.add("cambia");
  }
  function carga(id, url) {
    const ctx = op.ctx();
    if (!ctx) return Promise.reject("sin audio");
    if (!BUF[id]) BUF[id] = fetch(url || RUTA + "voz/" + id + ".mp3?v=3").then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then((b) => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no)));
    return BUF[id];
  }
  function calla() {
    turno++;
    if (fuente) { try { fuente.stop(); } catch (_) {} fuente = null; op.alCallar(); }
  }
  // ---------- en las clases ----------
  let tope = 0;                                            // alto libre para el globo: si el texto no entra, la letra se achica
  function encoge() {
    const g = $("ronGlobo");
    g.style.fontSize = "";
    if (!tope) return;
    let t = parseFloat(getComputedStyle(g).fontSize);
    while (g.offsetHeight > tope && t > 11) { t -= 0.5; g.style.fontSize = t + "px"; }
  }
  function escribe(texto) {
    const globo = $("ronGlobo");
    globo.textContent = texto; encoge();
    globo.classList.remove("pop"); void globo.offsetWidth; globo.classList.add("pop");
  }
  const urlVoz = (id) => RUTA + "voz-escuela/" + id + ".mp3?v=1";
  // dice una frase de la clase; la promesa termina cuando acaba de hablar (true) o si algo lo interrumpe (false)
  function habla(o) {
    calla(); cuando = Date.now();
    if (o.gesto) gesto("profe-" + o.gesto, retrato(o.gesto));
    escribe(o.texto);
    const mio = turno, ctx = op.ctx(), lee = 900 + o.texto.length * 45;
    return new Promise((ok) => {
      const enSilencio = () => setTimeout(() => ok(mio === turno), lee);
      if (!op.sonido() || !ctx) { enSilencio(); return; }
      carga(o.voz, urlVoz(o.voz)).then((b) => {
        if (mio !== turno) { ok(false); return; }
        if (!op.sonido()) { enSilencio(); return; }
        const x = ctx.createBufferSource(); x.buffer = b; x.connect(ctx.destination);
        fuente = x; op.alHablar();
        x.onended = () => { if (fuente === x) { fuente = null; op.alCallar(); } ok(mio === turno); };
        x.start();
      }).catch(enSilencio);
    });
  }
  function prepara(id) { if (id && op.sonido()) carga(id, urlVoz(id)).catch(() => {}); }
  function precargaProfe() { if (precargado) return; precargado = true; PROFE.forEach((g) => { const i = new Image(); i.src = retrato(g); }); }

  // dice una frase del grupo (sin repetir la última) y pone el gesto
  function dice(grupo, g) {
    const lista = FRASES[grupo];
    if (!lista) return;
    let i = Math.floor(Math.random() * lista.length);
    if (lista.length > 1 && i === ultima[grupo]) i = (i + 1) % lista.length;
    ultima[grupo] = i; cuando = Date.now();
    if (g) gesto(g);
    const globo = $("ronGlobo");
    globo.textContent = lista[i];
    globo.classList.remove("pop"); void globo.offsetWidth; globo.classList.add("pop");
    calla();
    const mio = turno, ctx = op.ctx();
    if (!op.sonido() || !ctx) return;
    carga(grupo === "bienvenida" ? "intro-1" : grupo + "-" + (i + 1)).then((b) => {
      if (mio !== turno || !op.sonido()) return;
      const x = ctx.createBufferSource(); x.buffer = b; x.connect(ctx.destination);
      fuente = x; op.alHablar();
      x.onended = () => { if (fuente === x) { fuente = null; op.alCallar(); } };
      x.start();
    }).catch(() => {});
  }
  function precarga() {
    if (precargado) return;
    precargado = true;
    GESTOS.forEach((g) => { const i = new Image(); i.src = RUTA + "ron/ron-" + g + ".webp"; });
  }
  window.Rival = { inicia: (o) => Object.assign(op, o), dice, gesto, calla, precarga, hace: () => Date.now() - cuando,
    habla, escribe, retrato, prepara, precargaProfe, cabe: (alto) => { tope = Math.max(60, alto); encoge(); } };
})();
