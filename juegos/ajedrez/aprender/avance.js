/* Avance del alumno (se guarda solo en su navegador) y su diploma. Lo usan la portada de la escuela y cada clase. */
(function () {
  "use strict";
  const CLAVE = "bm_escuela_v1", raiz = document.documentElement.dataset.raiz, ENLACE = "https://boomart.pe/juegos/ajedrez/aprender/";
  const ga = (n, p) => { try { window.gtag && window.gtag("event", n, p || {}); } catch (_) {} };
  const bt = (n, p) => { try { window.BoomartTrack && window.BoomartTrack.event(n, p); } catch (_) {} };
  const vacio = () => ({ hechas: {}, cursos: {}, diploma: 0, nombre: "" });
  function lee() { try { return Object.assign(vacio(), JSON.parse(localStorage.getItem(CLAVE)) || {}); } catch (_) { return vacio(); } }
  function guarda(a) { try { localStorage.setItem(CLAVE, JSON.stringify(a)); } catch (_) {} }

  const img = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  async function dibuja(nombre) {
    const W = 1080, H = 1350, c = document.createElement("canvas"), x = c.getContext("2d");
    c.width = W; c.height = H;
    try { await Promise.all([document.fonts.load('900 90px "Cinzel"'), document.fonts.load('italic 50px "IM Fell English"'), document.fonts.load('800 50px "Barlow Condensed"')]); } catch (_) {}
    const A = raiz + "assets/", [ron, logo, ...esc] = await Promise.all([img(A + "juegos/ajedrez/ron/profe-orgulloso.webp?v=1"), img(A + "boomart-logo.svg"), ...["G", "H", "R", "S"].map((e) => img(A + "sombrero/escudo-" + e + ".webp"))]);
    const f = x.createRadialGradient(W / 2, H * 0.4, 100, W / 2, H / 2, H * 0.72); f.addColorStop(0, "#fffaf0"); f.addColorStop(0.6, "#f6e8c6"); f.addColorStop(1, "#d9b87c");
    x.fillStyle = f; x.fillRect(0, 0, W, H);
    x.strokeStyle = "#8a5a1e"; x.lineWidth = 10; x.strokeRect(34, 34, W - 68, H - 68); x.strokeStyle = "#c9973f"; x.lineWidth = 3; x.strokeRect(54, 54, W - 108, H - 108);
    x.textAlign = "center"; x.fillStyle = "#6b4414"; x.font = '700 38px "Cinzel", serif'; x.fillText("ESCUELA DE AJEDREZ DE RON", W / 2, 140);
    x.fillStyle = "#7a1f1f"; x.font = '900 128px "Cinzel", serif'; x.fillText("Diploma", W / 2, 275);
    esc.forEach((e, i) => { if (e) { const h = 104, w = (e.width * h) / e.height; x.drawImage(e, W / 2 + (i - 1.5) * 130 - w / 2, 312, w, h); } });
    x.fillStyle = "#4a3115"; x.font = 'italic 46px "IM Fell English", serif'; x.fillText("Se entrega con orgullo a", W / 2, 492);
    let t = 92; do { x.font = "900 " + t + 'px "Cinzel", serif'; t -= 4; } while (x.measureText(nombre).width > W - 200 && t > 36);
    x.fillStyle = "#2a1a0c"; x.fillText(nombre, W / 2, 598);
    x.strokeStyle = "#b08a4e"; x.lineWidth = 3; x.beginPath(); x.moveTo(190, 628); x.lineTo(W - 190, 628); x.stroke();
    x.fillStyle = "#4a3115"; x.font = 'italic 44px "IM Fell English", serif'; x.fillText("por completar las 33 clases: reglas, trucos,", W / 2, 700); x.fillText("aperturas, mates famosos y estilos de maestro", W / 2, 754);
    if (ron) { const h = 520, w = (ron.width * h) / ron.height; x.save(); x.beginPath(); x.rect(58, 700, W, H - 760); x.clip(); x.drawImage(ron, W - w - 84, H - 58 - h, w, h); x.restore(); }
    x.textAlign = "left"; x.fillStyle = "#6b4414"; x.font = '800 40px "Barlow Condensed", sans-serif';
    x.fillText(new Date().toLocaleDateString("es-PE", { day: "numeric", month: "long", year: "numeric" }).toUpperCase(), 110, 930);
    x.fillStyle = "#2a1a0c"; x.font = '900 46px "Barlow Condensed", sans-serif'; x.fillText("APRENDE GRATIS EN", 110, 1120);
    x.fillStyle = "#7a1f1f"; x.font = '900 60px "Barlow Condensed", sans-serif'; x.fillText("BOOMART.PE/JUEGOS", 110, 1184);
    if (logo) x.drawImage(logo, 110, 1210, 130, (130 * logo.height) / logo.width);
    return new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.92));
  }

  // pide el nombre (se queda en el teléfono), arma la imagen y deja compartirla o guardarla
  function diploma() {
    const v = document.createElement("div"), a = lee();
    v.className = "aj-velo cl-velo"; v.innerHTML = '<div class="aj-dialogo" role="dialog" aria-modal="true"><h2>Tu diploma</h2><p>Escribe tu nombre como quieres verlo. Se queda en tu teléfono: no lo guardamos.</p>' +
      '<input class="cl-nombre" id="dipNombre" maxlength="26" autocomplete="off" placeholder="Tu nombre" aria-label="Tu nombre"><button type="button" class="j-boton" id="dipHaz">Hacer mi diploma</button><button type="button" class="aj-enlace" id="dipCierra">Cerrar</button></div>';
    document.body.appendChild(v);
    const cierra = () => v.remove(), nom = v.querySelector("#dipNombre"); nom.value = a.nombre || ""; nom.focus();
    v.querySelector("#dipCierra").addEventListener("click", cierra);
    v.querySelector("#dipHaz").addEventListener("click", async () => {
      const n = nom.value.trim(); if (!n) { nom.focus(); return; }
      a.nombre = n; guarda(a); v.querySelector("#dipHaz").disabled = true;
      const b = await dibuja(n), url = URL.createObjectURL(b), f = new File([b], "diploma-ajedrez.jpg", { type: "image/jpeg" });
      const comparte = navigator.canShare && navigator.canShare({ files: [f] });
      v.querySelector(".aj-dialogo").innerHTML = '<img class="cl-diploma" alt="Tu diploma de ajedrez"><button type="button" class="j-boton" id="dipVa">' + (comparte ? "Compartir mi diploma" : "Descargar mi diploma") + '</button><button type="button" class="aj-enlace" id="dipFin">Cerrar</button>';
      v.querySelector("img").src = url;
      v.querySelector("#dipFin").addEventListener("click", cierra);
      v.querySelector("#dipVa").addEventListener("click", async () => {
        ga("escuela_compartir", { tipo: "diploma" }); bt("compartir", { o: "escuela", t: "imagen" });
        if (comparte) { try { await navigator.share({ files: [f], text: "¡Terminé la escuela de ajedrez de Ron! ♟ Aprende gratis: " + ENLACE + "?src=tarjeta" }); } catch (_) {} return; }
        const d = document.createElement("a"); d.href = url; d.download = "diploma-ajedrez.jpg"; d.click();
      });
    });
  }
  window.Avance = { lee, guarda, diploma };
})();
