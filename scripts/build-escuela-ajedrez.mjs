/* Arma la escuela de ajedrez con Ron a partir de scripts/escuela/: la portada, una página por clase y los datos del juego.
   Uso: node scripts/build-escuela-ajedrez.mjs   (después de cambiar una clase o de subir una versión) */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CURSOS, RESULTADOS, SUELTAS, voz } from "./escuela/lecciones.mjs";
import { RETO } from "./escuela/reto-textos.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), DEST = path.join(RAIZ, "juegos/ajedrez/aprender");
const SITE = "https://boomart.pe", URL_ESCUELA = SITE + "/juegos/ajedrez/aprender/";
const V = { css: 16, juegos: 2, estilos: 78, reglas: 3, ron: 5, sala: 2, ajedrez: 21, aspecto: 1, cromos: 1, track: 8, escuela: 2, clases: 1, foto: 1, nivel: 1, cuenta: 3, mate: 1, reto: 1, retos: 1 };
const URL_RETO = SITE + "/juegos/ajedrez/reto/";
const LISTA = CURSOS.flatMap((c, k) => c.lecciones.map((l, i) => ({ ...l, curso: c, nc: k + 1, num: i + 1 })));
const e = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ld = (o) => `    <script type="application/ld+json">\n    ${JSON.stringify(o).replace(/</g, "\\u003c")}\n    </script>`;
const titulo = (l) => { for (const cola of [" | Clase gratis con Ron", " | Clase gratis", " | BoomArt"]) if ((l.h1 + cola).length <= 65) return l.h1 + cola; return l.h1; };
const EDITOR = { "@type": "Organization", name: "BoomArt", url: SITE + "/" };
const preguntas = (faq) => ({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([q, r]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: r } })) });
const migas = (l) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [["Sala de juegos", SITE + "/juegos/"], ["Ajedrez mágico con Ron", SITE + "/juegos/ajedrez/"], ["Aprender ajedrez", URL_ESCUELA]].concat(l ? [[l.t, URL_ESCUELA + l.s + "/"]] : []).map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })) });
// duración aproximada: lo que habla Ron (mp3 a 48 kb/s) más un rato por ejercicio
const segundos = (d) => { const f = path.join(RAIZ, "assets/juegos/ajedrez/voz-escuela", voz(d) + ".mp3"); return fs.existsSync(f) ? fs.statSync(f).size / 6000 : 4; };
const minutos = (l) => Math.max(2, Math.round(l.pasos.reduce((s, p) => s + (p.d ? segundos(p.d) : 0) + (p.sn ? 20 : p.j || p.q ? 10 : 2), 0) / 60));
const ejercicios = (l) => l.pasos.filter((p) => p.j || p.sn || p.q).length;

const cabeza = ({ titulo: t, desc, url, foto, r, datos, extra }) => `<!doctype html>
<html lang="es-PE" data-raiz="${r}"${extra || ""}>
  <head>
    <!-- Página armada por scripts/build-escuela-ajedrez.mjs: no editar a mano. -->
    <script async src="https://www.googletagmanager.com/gtag/js?id=G-HM5C8Q1394"></script>
    <script>
      window.dataLayer = window.dataLayer || [];
      function gtag(){dataLayer.push(arguments);}
      gtag('js', new Date());
      gtag('config', 'G-HM5C8Q1394');
    </script>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="color-scheme" content="dark">
    <title>${e(t)}</title>
    <meta name="description" content="${e(desc)}">
    <link rel="canonical" href="${url}">
    <link rel="icon" type="image/svg+xml" href="${r}assets/boomart-mark.svg?v=8">
    <link rel="apple-touch-icon" sizes="180x180" href="${r}assets/app-icon-180.png">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="BoomArt">
    <meta property="og:title" content="${e(t)}">
    <meta property="og:description" content="${e(desc)}">
    <meta property="og:url" content="${url}">
    <meta property="og:image" content="${foto}">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:locale" content="es_PE">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:image" content="${foto}">
${datos.map(ld).join("\n")}
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800;900&family=Inter:wght@400;500;600;700;800&family=Cinzel:wght@600;700;900&family=IM+Fell+English:ital@0;1&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="${r}src/styles.css?v=${V.estilos}">
    <link rel="stylesheet" href="${r}juegos/juegos.css?v=${V.juegos}">
    <link rel="stylesheet" href="${r}juegos/ajedrez/ajedrez.css?v=${V.css}">
    <link rel="stylesheet" href="${r}juegos/ajedrez/aprender/escuela.css?v=${V.escuela}">
  </head>
  <body>
    <header class="site-header">
      <a class="brand" href="${r}index.html" aria-label="BoomArt inicio">
        <img class="brand-logo" src="${r}assets/boomart-logo.svg" alt="BoomArt">
        <span><strong>BOOM ART</strong><small>Catálogo 3D</small></span>
      </a>
      <nav aria-label="Secciones del sitio">
        <a href="${r}juegos/">Sala de juegos</a>
        <a href="${r}juegos/ajedrez/">Ajedrez mágico</a>
        <a href="https://wa.me/51925666542" target="_blank" rel="noreferrer">WhatsApp</a>
      </nav>
    </header>
    <main>
`;
const FUENTE = `<p class="j-fuente">Escuela de fans hecha por BoomArt. Harry Potter y sus nombres pertenecen a sus dueños.</p>`;
const fotoUrl = (s) => `${SITE}/assets/juegos/ajedrez/escuela/${s}.jpg?v=${V.foto}`;

// ---------- una página por clase ----------
function pagina(l, i) {
  const r = "../../../../", url = URL_ESCUELA + l.s + "/", antes = LISTA[i - 1], luego = LISTA[i + 1], min = minutos(l), n = ejercicios(l);
  const clase = {
    "@context": "https://schema.org", "@type": "LearningResource", name: l.h1, description: l.desc, url, image: fotoUrl(l.s), inLanguage: "es", learningResourceType: "Clase interactiva",
    educationalLevel: l.curso.marco === 1 ? "Principiante" : l.curso.marco === 2 ? "Principiante e intermedio" : "Intermedio", timeRequired: `PT${min}M`, teaches: l.claves, isAccessibleForFree: true, publisher: EDITOR,
    isPartOf: { "@type": "Course", name: "Escuela de ajedrez con Ron", description: "Curso gratis de ajedrez con 33 clases interactivas.", url: URL_ESCUELA, provider: EDITOR },
  };
  const otras = l.curso.lecciones.map((x) => `            <li><a href="../${x.s}/"${x.s === l.s ? ' aria-current="page"' : ""}><i>${l.curso.lecciones.indexOf(x) + 1}</i>${e(x.t)}</a></li>`).join("\n");
  return cabeza({ titulo: titulo(l), desc: l.desc, url, foto: fotoUrl(l.s), r, datos: [clase, preguntas(l.faq), migas(l)], extra: ` data-escuela="${l.s}"` }) + `      <section class="aj-stage aj-aula" id="stage">
        <div class="aj-sala" id="sala" aria-hidden="true"></div>
        <img class="aj-mesa" id="mesa" src="${r}assets/juegos/ajedrez/escena/mesa.webp?v=1" alt="" aria-hidden="true" draggable="false">
        <div class="aj-top aj-oculto" id="top">
          <span class="aj-chip" id="turno"></span>
          <button type="button" class="aj-redondo" id="sonido" aria-label="Silenciar">🔊</button>
          <button type="button" class="aj-redondo" id="salir" aria-label="Salir de la clase">✕</button>
          <div class="cl-pasos" id="pasos" aria-hidden="true"></div>
        </div>
        <div class="aj-rival aj-oculto" id="rival">
          <div class="aj-ron" id="ronCaja"><img id="ronImg" src="${r}assets/juegos/ajedrez/ron/profe-saluda.webp?v=1" alt="Ron, tu profesor de ajedrez" draggable="false"></div>
          <div class="aj-habla" id="habla"><p class="aj-globo" id="ronGlobo" aria-live="polite">¡Hola!</p></div>
        </div>
        <div class="aj-capturas aj-oculto" id="capRon"></div><div class="aj-capturas aj-oculto" id="capArriba"></div><div class="aj-capturas aj-oculto" id="capAbajo"></div>
        <div class="aj-zona" id="zona">
          <div class="aj-tablero" id="tablero">
            <svg id="fondoTab" aria-hidden="true"></svg>
            <img class="aj-base" id="base" alt="" draggable="false">
            <div id="coords" aria-hidden="true"></div>
            <svg id="marcas" aria-hidden="true"></svg>
            <div id="piezas"></div>
            <svg id="puntos" aria-hidden="true"></svg>
            <div class="aj-placa" id="placa" aria-hidden="true"></div>
            <div id="efectos"></div>
          </div>
          <p class="aj-aviso" id="aviso" aria-live="polite"></p>
        </div>
        <div class="cl-opciones aj-oculto" id="opciones"></div>
        <div class="aj-ficha" id="ficha" aria-live="polite"></div>
        <div class="aj-lista" id="lista"><b>Para recordar</b><ul class="cl-claves" id="claves"></ul></div>
        <div class="aj-acciones aj-oculto" id="acciones">
          <button type="button" class="aj-boton2" id="clRepite">↻ Repetir</button>
          <button type="button" class="aj-boton2" id="clPista">✦ Pista</button>
          <button type="button" class="aj-boton2 cl-sigue" id="clSigue">Siguiente ›</button>
        </div>

        <img class="aj-portada-ron" id="portadaRon" src="${r}assets/juegos/ajedrez/ron/profe-saluda.webp?v=1" alt="Ron, tu profesor de ajedrez">
        <div class="aj-portada" id="portada">
          <p class="cl-pre"><a href="../">Escuela de ajedrez</a> · ${e(l.curso.titulo)} · clase ${l.num} de ${l.curso.lecciones.length}</p>
          <h1>${e(l.h1)}</h1>
          <p class="cl-ya aj-oculto" id="yaHecha">✓ Ya la aprendiste</p>
          <p class="cl-dato">${min} minutos · ${n} ${n === 1 ? "ejercicio" : l.test ? "preguntas" : "ejercicios"} en el tablero · gratis y sin registro</p>
          <button type="button" class="j-boton" id="claseEmpieza">${l.test ? "Empezar el test" : "Empezar la clase"}</button>
          <a class="aj-enlace" href="../">Ver las 33 clases</a>
        </div>

        <div class="aj-velo aj-oculto" id="velo"><div class="aj-dialogo" id="dialogo" role="dialog" aria-modal="true"></div></div>
      </section>

      <article class="j-info">
        <p class="cl-migas"><a href="${r}juegos/">Sala de juegos</a> › <a href="${r}juegos/ajedrez/">Ajedrez mágico con Ron</a> › <a href="../">Aprender ajedrez</a> › ${e(l.t)}</p>
        <h2>${e(l.t)}: lo que vas a aprender</h2>
        <p>${e(l.txt)}</p>
        <figure class="cl-figura"><img src="${r}assets/juegos/ajedrez/escuela/${l.s}.jpg?v=${V.foto}" alt="${e(l.h1)}: Ron lo explica en el tablero" width="1200" height="630" loading="lazy"></figure>
        <h3>Para recordar</h3>
        <ul class="cl-puntos">
${l.claves.map((c) => `          <li>${e(c)}</li>`).join("\n")}
        </ul>
        <h3>La clase, paso a paso</h3>
        <ol class="cl-guion">
${l.pasos.filter((p) => p.d).map((p) => `          <li>${e(p.d)}</li>`).join("\n")}
        </ol>
        <h2>Preguntas frecuentes</h2>
${l.faq.map(([q, a]) => `        <h3>${e(q)}</h3>\n        <p>${e(a)}</p>`).join("\n")}
        <nav class="cl-nav" aria-label="Otras clases">${antes ? `<a href="../${antes.s}/">‹ ${e(antes.t)}</a>` : ""}${luego ? `<a href="../${luego.s}/">${e(luego.t)} ›</a>` : `<a href="../">Todas las clases ›</a>`}</nav>
        <h3>${e(l.curso.titulo)}</h3>
        <ol class="cl-lista">
${otras}
        </ol>
        <p style="margin-top:18px">¿Listo para jugar de verdad? <a href="${r}juegos/ajedrez/?src=escuela">Reta a Ron al ajedrez</a>. Y si lo quieres en tu mesa, en BoomArt fabricamos el <a href="${r}producto/ajedrez-de-hogwarts-4-casas/?src=escuela">ajedrez de Hogwarts de las 4 casas</a>.</p>
        ${FUENTE}
      </article>
    </main>
    <script src="${r}juegos/cromos.js?v=${V.cromos}"></script>
    <script src="${r}juegos/ajedrez/reglas.js?v=${V.reglas}" defer></script>
    <script src="${r}juegos/ajedrez/ron.js?v=${V.ron}" defer></script>
    <script src="${r}juegos/ajedrez/sala.js?v=${V.sala}" defer></script>
    <script src="${r}juegos/ajedrez/aspecto.js?v=${V.aspecto}" defer></script>
    <script src="${r}juegos/ajedrez/ajedrez.js?v=${V.ajedrez}" defer></script>
    <script src="../clases.js?v=${V.clases}" defer></script>
    <script src="../avance.js?v=${V.escuela}" defer></script>
    <script src="../escuela.js?v=${V.escuela}" defer></script>
    <script src="${r}juegos/nivel.js?v=${V.nivel}" defer></script>
    <script src="${r}juegos/cuenta.js?v=${V.cuenta}" defer></script>
    <script src="${r}src/track.js?v=${V.track}" defer></script>
  </body>
</html>
`;
}

// ---------- portada de la escuela ----------
const PREGUNTAS = [
  ["¿Cómo aprender a jugar ajedrez desde cero?", "Empieza por el curso «Primeros pasos»: diez clases cortas en las que Ron te enseña cómo se mueve cada ficha, qué es el jaque mate y las reglas especiales. Practicas cada cosa en el tablero y avanzas a tu ritmo."],
  ["¿Las clases de ajedrez son gratis?", "Sí. Las 33 clases son gratis, sin registro y sin descargar nada. Funcionan en el navegador del celular o la computadora."],
  ["¿Sirven para niños?", "Sí. Ron habla con frases cortas, no hay que leer notación de ajedrez y cada ejercicio tiene pistas. También sirve para adultos que empiezan o quieren repasar."],
  ["¿Qué aperturas y jugadas famosas enseña?", "La apertura italiana, la Ruy López o española, la defensa siciliana, el gambito de dama y el sistema Londres; además del mate del loco, el mate del pastor, el mate de Legal, el mate de la coz y la partida de la ópera de Paul Morphy."],
  ["¿Se guarda mi avance?", "Sí, en tu propio teléfono o computadora. Al terminar cada curso ganas un cromo mágico y, al completar las 33 clases, un diploma con tu nombre para compartir."],
];
const PREMIO = { 1: "bronce", 2: "plata", 3: "oro" };
function portada() {
  const r = "../../../", desc = "Aprende a jugar ajedrez gratis: 33 clases cortas en el tablero con Ron de profesor. Reglas, trucos, aperturas, mates famosos y estilos de maestro.";
  const curso = {
    "@context": "https://schema.org", "@type": "Course", name: "Escuela de ajedrez con Ron", description: desc, url: URL_ESCUELA, image: fotoUrl("escuela"), inLanguage: "es", isAccessibleForFree: true, educationalLevel: "Principiante", provider: EDITOR,
    offers: { "@type": "Offer", category: "Free", price: "0", priceCurrency: "PEN" }, hasCourseInstance: { "@type": "CourseInstance", courseMode: "Online", courseWorkload: `PT${Math.round(LISTA.reduce((s, l) => s + minutos(l), 0) / 5) * 5}M` },
    syllabusSections: CURSOS.map((c) => ({ "@type": "Syllabus", name: c.titulo, description: c.sub })),
    hasPart: LISTA.map((l) => ({ "@type": "LearningResource", name: l.h1, url: URL_ESCUELA + l.s + "/" })),
  };
  return cabeza({ titulo: "Aprender ajedrez gratis online: 33 clases con Ron | BoomArt", desc, url: URL_ESCUELA, foto: fotoUrl("escuela"), r, datos: [curso, preguntas(PREGUNTAS), migas()] }) + `      <section class="cl-hero">
        <div class="cl-hero-caja">
          <div class="cl-hero-txt">
            <a class="aj-volver" href="${r}juegos/ajedrez/">‹ Ajedrez mágico con Ron</a>
            <p class="cl-pre">Clases con Ron · gratis y sin registro</p>
            <h1>Aprende ajedrez gratis con <span>Ron de profesor</span></h1>
            <p class="cl-lema">33 clases cortas en el tablero: desde cómo se mueve un peón hasta las jugadas con nombre propio de los grandes maestros.</p>
            <div class="cl-total aj-oculto" id="total"><div class="cl-avance"><i></i></div><b></b></div>
            <a class="j-boton" id="seguir" href="${LISTA[0].s}/">Empezar desde cero</a>
            <button type="button" class="aj-enlace aj-oculto" id="diploma">🎓 Ver mi diploma</button>
            <p class="cl-mas"><a href="../reto/?src=escuela">♟ Reto del día</a> · <a href="../../carnet/?src=escuela">♞ Mi nivel de ajedrecista</a></p>
          </div>
          <img class="cl-hero-ron" src="${r}assets/juegos/ajedrez/ron/profe-saluda.webp?v=1" alt="Ron vestido de profesor de ajedrez" width="460" height="599">
        </div>
      </section>
      <section class="cl-cursos">
${CURSOS.map((c, k) => `        <div class="cl-curso">
          <div class="cl-curso-cab"><span class="cl-curso-num">${k + 1}</span><div><h2>${e(c.titulo)}</h2><p>${e(c.sub)}</p></div></div>
          <ol class="cl-lista">
${c.lecciones.map((l, i) => `            <li><a href="${l.s}/" data-s="${l.s}"><i>${i + 1}</i>${e(l.t)}</a></li>`).join("\n")}
          </ol>
          <p class="cl-premio">🃏 Completa el curso y llévate un cromo de ${PREMIO[c.marco]}</p>
        </div>`).join("\n")}
      </section>
      <section class="j-info">
        <h2>Clases de ajedrez online, gratis y en español</h2>
        <p>La escuela de Ron enseña a jugar ajedrez practicando: él explica con su voz, mueve las fichas y te pide la jugada en el tablero. Si te equivocas, te da una pista; si aciertas, sigue la clase.</p>
        <p>Los dos primeros cursos cubren las reglas y los trucos para ganar fichas. Los otros tres enseñan lo que tiene nombre propio: aperturas clásicas, mates famosos y los estilos de los maestros, de los románticos del siglo XIX a Capablanca, Réti y Tal.</p>
${PREGUNTAS.map(([q, a]) => `        <h3>${e(q)}</h3>\n        <p>${e(a)}</p>`).join("\n")}
        <p style="margin-top:18px">¿Ya sabes jugar? <a href="${r}juegos/ajedrez/?src=escuela">Reta a Ron o juega online con un amigo</a>. Y si lo quieres en tu mesa, en BoomArt fabricamos el <a href="${r}producto/ajedrez-de-hogwarts-4-casas/?src=escuela">ajedrez de Hogwarts de las 4 casas</a>.</p>
        ${FUENTE}
      </section>
    </main>
    <script src="avance.js?v=${V.escuela}"></script>
    <script src="${r}juegos/nivel.js?v=${V.nivel}"></script>
    <script src="${r}juegos/cuenta.js?v=${V.cuenta}" defer></script>
    <script>
      (function () {
        const a = Avance.lee(), l = Array.from(document.querySelectorAll(".cl-lista a")), h = l.filter((x) => a.hechas[x.dataset.s]);
        h.forEach((x) => { x.classList.add("hecha"); x.setAttribute("aria-label", x.textContent.trim() + " (aprendida)"); });
        const sig = l.find((x) => !a.hechas[x.dataset.s]), b = document.getElementById("seguir");
        if (h.length) {
          const t = document.getElementById("total"); t.classList.remove("aj-oculto");
          t.querySelector("i").style.width = (h.length / l.length) * 100 + "%"; t.querySelector("b").textContent = h.length + " de " + l.length + " clases";
          if (sig) { sig.classList.add("toca"); b.href = sig.getAttribute("href"); b.textContent = "Continuar: " + sig.lastChild.textContent; } else { b.href = "../?src=escuela"; b.textContent = "Retar a Ron"; }
        }
        if (h.length === l.length) { const d = document.getElementById("diploma"); d.classList.remove("aj-oculto"); d.addEventListener("click", Avance.diploma); }
      })();
    </script>
    <script src="${r}src/track.js?v=${V.track}" defer></script>
  </body>
</html>
`;
}

// ---------- el reto del día ----------
const AYUDA = [
  ["¿Qué es el reto de ajedrez del día?", "Un problema de mate nuevo cada día, igual para todos. Juegan las blancas y hay que dar jaque mate en una, dos o tres jugadas. Cambia a la medianoche de Lima."],
  ["¿Qué tan difícil es?", "Sube durante la semana: lunes y martes mate en 1; miércoles, jueves y viernes mate en 2; el sábado un mate en 2 difícil, sin jaque de entrada; y el domingo mate en 3."],
  ["¿Cómo se ganan las estrellas y los cromos?", "Tres estrellas si lo resuelves sin errores ni pistas, dos con un tropiezo y una con más. A los 3 días seguidos ganas un cromo de bronce, a los 7 uno de plata y cada 7 más uno de oro."],
  ["¿Hay que registrarse?", "No. Se juega gratis y sin registro. Si quieres guardar tu racha, tus cromos y tu nivel para otros aparatos, puedes crear tu carnet de ajedrecista."],
];
function paginaReto() {
  const r = "../../../", desc = "Un problema de ajedrez nuevo cada día, gratis: mate en 1, 2 o 3 con Ron. Arma tu racha, gana estrellas y cromos, y sube tu nivel de ajedrecista.";
  const juego = { "@context": "https://schema.org", "@type": "WebApplication", name: "Reto de ajedrez del día", description: desc, url: URL_RETO, image: fotoUrl("reto"), inLanguage: "es", applicationCategory: "GameApplication", operatingSystem: "Web", isAccessibleForFree: true, offers: { "@type": "Offer", price: "0", priceCurrency: "PEN" }, publisher: EDITOR };
  const miga = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [["Sala de juegos", SITE + "/juegos/"], ["Ajedrez mágico con Ron", SITE + "/juegos/ajedrez/"], ["Reto del día", URL_RETO]].map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })) };
  return cabeza({ titulo: "Reto de ajedrez del día: problema de mate gratis | BoomArt", desc, url: URL_RETO, foto: fotoUrl("reto"), r, datos: [juego, preguntas(AYUDA), miga], extra: ' data-escuela="reto"' }).replace(`juegos/ajedrez/aprender/escuela.css`, `juegos/ajedrez/aprender/escuela.css`) + `      <section class="aj-stage aj-aula" id="stage">
        <div class="aj-sala" id="sala" aria-hidden="true"></div>
        <img class="aj-mesa" id="mesa" src="${r}assets/juegos/ajedrez/escena/mesa.webp?v=1" alt="" aria-hidden="true" draggable="false">
        <div class="aj-top aj-oculto" id="top">
          <span class="aj-chip" id="turno"></span>
          <button type="button" class="aj-redondo" id="sonido" aria-label="Silenciar">🔊</button>
          <button type="button" class="aj-redondo" id="salir" aria-label="Salir del reto">✕</button>
          <div class="cl-pasos" id="pasos" aria-hidden="true"></div>
        </div>
        <div class="aj-rival aj-oculto" id="rival">
          <div class="aj-ron" id="ronCaja"><img id="ronImg" src="${r}assets/juegos/ajedrez/ron/profe-saluda.webp?v=1" alt="Ron, tu profesor de ajedrez" draggable="false"></div>
          <div class="aj-habla" id="habla"><p class="aj-globo" id="ronGlobo" aria-live="polite">¡Hola!</p></div>
        </div>
        <div class="aj-capturas aj-oculto" id="capRon"></div><div class="aj-capturas aj-oculto" id="capArriba"></div><div class="aj-capturas aj-oculto" id="capAbajo"></div>
        <div class="aj-zona" id="zona">
          <div class="aj-tablero" id="tablero">
            <svg id="fondoTab" aria-hidden="true"></svg>
            <img class="aj-base" id="base" alt="" draggable="false">
            <div id="coords" aria-hidden="true"></div>
            <svg id="marcas" aria-hidden="true"></svg>
            <div id="piezas"></div>
            <svg id="puntos" aria-hidden="true"></svg>
            <div class="aj-placa" id="placa" aria-hidden="true"></div>
            <div id="efectos"></div>
          </div>
          <p class="aj-aviso" id="aviso" aria-live="polite"></p>
        </div>
        <div class="aj-ficha" id="ficha" aria-live="polite"></div>
        <div class="aj-lista" id="lista"><b>Tus estrellas</b><ul class="cl-claves"><li>⭐⭐⭐ sin errores ni pistas.</li><li>⭐⭐ con un tropiezo.</li><li>⭐ si costó más.</li></ul></div>
        <div class="aj-acciones aj-oculto re-acciones" id="acciones">
          <button type="button" class="aj-boton2" id="clRepite">↻ Reiniciar</button>
          <button type="button" class="aj-boton2" id="clPista">✦ Pista</button>
        </div>

        <img class="aj-portada-ron" id="portadaRon" src="${r}assets/juegos/ajedrez/ron/profe-saluda.webp?v=1" alt="Ron, tu profesor de ajedrez">
        <div class="aj-portada" id="portada">
          <a class="aj-volver" href="${r}juegos/ajedrez/">‹ Ajedrez mágico con Ron</a>
          <p class="cl-pre" id="retoCuando">Reto de hoy</p>
          <h1>Reto de ajedrez del día</h1>
          <p class="cl-dato" id="retoDato">Un mate nuevo cada día · gratis y sin registro</p>
          <p class="cl-ya aj-oculto" id="retoHecho"></p>
          <p class="re-racha" id="retoRacha"></p>
          <button type="button" class="j-boton" id="retoEmpieza">Resolver el reto de hoy</button>
          <button type="button" class="j-boton wa aj-oculto" id="retoComparte">Compartir mi resultado</button>
          <p class="re-cuenta aj-oculto" id="retoCuenta"></p>
          <p class="cl-mas"><a href="../../carnet/?src=reto">♞ Mi nivel de ajedrecista</a> · <a href="../aprender/?src=reto">Clases de Ron</a></p>
        </div>

        <div class="aj-velo aj-oculto" id="velo"><div class="aj-dialogo" id="dialogo" role="dialog" aria-modal="true"></div></div>
      </section>

      <article class="j-info">
        <p class="cl-migas"><a href="${r}juegos/">Sala de juegos</a> › <a href="${r}juegos/ajedrez/">Ajedrez mágico con Ron</a> › Reto del día</p>
        <h2>Un problema de ajedrez nuevo cada día</h2>
        <p>Cada día Ron pone una posición en el tablero y tú buscas el jaque mate. Vale cualquier jugada que de verdad lo consiga, y si te trabas hay pistas. Es gratis, en el navegador del celular o la computadora.</p>
        <p>Vuelve mañana para mantener tu racha: cada reto resuelto suma puntos a tu <a href="${r}juegos/carnet/?src=reto">carnet de ajedrecista</a>.</p>
${AYUDA.map(([q, a]) => `        <h3>${e(q)}</h3>\n        <p>${e(a)}</p>`).join("\n")}
        <p style="margin-top:18px">¿No sabes dar mate todavía? Aprende en la <a href="../aprender/?src=reto">escuela de ajedrez de Ron</a>. Y si quieres el tablero en tu mesa, en BoomArt fabricamos el <a href="${r}producto/ajedrez-de-hogwarts-4-casas/?src=reto">ajedrez de Hogwarts de las 4 casas</a>.</p>
        ${FUENTE}
      </article>
    </main>
    <script src="${r}juegos/cromos.js?v=${V.cromos}"></script>
    <script src="${r}juegos/nivel.js?v=${V.nivel}" defer></script>
    <script src="${r}juegos/ajedrez/reglas.js?v=${V.reglas}" defer></script>
    <script src="mate.js?v=${V.mate}" defer></script>
    <script src="${r}juegos/ajedrez/ron.js?v=${V.ron}" defer></script>
    <script src="${r}juegos/ajedrez/sala.js?v=${V.sala}" defer></script>
    <script src="${r}juegos/ajedrez/aspecto.js?v=${V.aspecto}" defer></script>
    <script src="${r}juegos/ajedrez/ajedrez.js?v=${V.ajedrez}" defer></script>
    <script src="retos.js?v=${V.retos}" defer></script>
    <script src="reto.js?v=${V.reto}" defer></script>
    <script src="${r}juegos/cuenta.js?v=${V.cuenta}" defer></script>
    <script src="${r}src/track.js?v=${V.track}" defer></script>
  </body>
</html>
`;
}

// ---------- datos que usa el navegador ----------
const par = (d) => [d, voz(d)];
const datos = {
  CURSOS: CURSOS.map((c) => ({ id: c.id, titulo: c.titulo, marco: c.marco, lecciones: c.lecciones.map((l) => ({ s: l.s, t: l.t, titulo: titulo(l), claves: l.claves, lado: l.lado, practica: l.practica, test: l.test, pasos: l.pasos.map((p) => (p.d ? { ...p, v: voz(p.d) } : p)) })) })),
  RESULTADOS: Object.fromEntries(Object.entries(RESULTADOS).map(([k, r]) => [k, { ...r, v: voz(r.d) }])),
  SUELTAS: Object.fromEntries(Object.entries(SUELTAS).map(([k, l]) => [k, l.map(par)])),
};
const escribe = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
escribe(path.join(DEST, "clases.js"), "/* Armado por scripts/build-escuela-ajedrez.mjs a partir de scripts/escuela/. No editar a mano. */\nwindow.ESCUELA = " + JSON.stringify(datos) + ";\n");
escribe(path.join(DEST, "index.html"), portada());
const RETOS = path.join(RAIZ, "juegos/ajedrez/reto"), banco = JSON.parse(fs.readFileSync(path.join(RAIZ, "scripts/escuela/retos.json"), "utf8"));
escribe(path.join(RETOS, "retos.js"), "/* Armado por scripts/build-escuela-ajedrez.mjs. No editar a mano. */\nwindow.RETOS = " + JSON.stringify({ banco, FRASES: Object.fromEntries(Object.entries(RETO).map(([k, [d]]) => [k, par(d)])), SUELTAS: { mal: SUELTAS.mal.map(par), pista: SUELTAS.pista.map(par) } }) + ";\n");
escribe(path.join(RETOS, "index.html"), paginaReto());
LISTA.forEach((l, i) => escribe(path.join(DEST, l.s, "index.html"), pagina(l, i)));
console.log(`${LISTA.length} clases · títulos de ${Math.min(...LISTA.map((l) => titulo(l).length))} a ${Math.max(...LISTA.map((l) => titulo(l).length))} letras · ${LISTA.reduce((s, l) => s + minutos(l), 0)} minutos en total`);
