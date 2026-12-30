/* El carnet en pantalla: nivel y logros del aparato, y el registro opcional. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id), ver = (id, si) => $(id).classList.toggle("j-oculto", !si);
  const ga = (n, p) => { try { window.gtag && window.gtag("event", n, p || {}); } catch (_) {} };
  const FICHA = (f) => "../../assets/juegos/ajedrez/fichas/gryffindor-" + f + "-b-f.webp?v=1";

  function pinta(fila) {
    const r = Nivel.resumen(Nivel.lee()), s = Cuenta.sesion();
    $("ficha").src = FICHA(r.ficha); $("ficha").alt = "Ficha: " + r.nivel;
    $("apodo").textContent = (fila && fila.apodo) || (s && (s.nombre || "").split(" ")[0]) || "Ajedrecista";
    $("nivel").textContent = "Nivel " + r.numero + " · " + r.nivel;
    $("barra").style.width = Math.round(r.avance * 100) + "%";
    $("falta").textContent = r.siguiente ? r.puntos + " de " + r.meta + " puntos para " + r.siguiente : r.puntos + " puntos · nivel máximo";
    $("escala").innerHTML = Nivel.NIVELES.map(([n, , f], i) => '<li class="' + (i < r.numero ? "ya" : "") + '"><img src="' + FICHA(f) + '" alt=""><span>' + n + "</span></li>").join("");
    $("dClases").textContent = r.clases + " de 33"; $("dRetos").textContent = r.retos; $("dRacha").textContent = r.racha;
    $("dVictorias").textContent = r.victorias; $("dCromos").textContent = r.cromos + " de 24"; $("dDiploma").textContent = r.diploma ? "¡Ganado!" : "Pendiente";
    ver("sinCuenta", !s); ver("conCuenta", !!s);
    if (s) {
      $("quien").textContent = "Entraste como " + s.correo + ".";
      if (document.activeElement !== $("nuevoApodo")) $("nuevoApodo").value = $("apodo").textContent;
      if (fila) $("quieroSi").checked = !!fila.novedades;
    }
  }
  const aviso = (t) => { $("aviso").textContent = t || ""; };
  const fallo = () => aviso("No se pudo conectar. Tu avance sigue guardado en este aparato; inténtalo de nuevo en un momento.");

  // la casilla nace marcada: vale al crear el carnet; a quien ya tiene uno solo se le cambia si él la toca
  let tocada = false;
  $("quiero").addEventListener("change", () => { tocada = true; });

  function entrada() {
    if (Cuenta.sesion()) return;
    if (!Cuenta.activa) return ver("pronto", true);
    if (/Instagram|FBAN|FBAV|FB_IAB|Messenger|TikTok|musical_ly|BytedanceWebview|; wv\)/i.test(navigator.userAgent)) return ver("navegador", true);
    ver("filaQuiero", true);
    Cuenta.boton($("google"), (fila) => { aviso(""); ga("sign_up", { method: "google" }); pinta(fila); }, fallo, () => { const v = { novedades: $("quiero").checked }; return tocada ? { extra: v } : { alCrear: v }; }).catch(fallo);
  }

  Cuenta.alCambiar(pinta);
  $("copiar").addEventListener("click", async () => { try { await navigator.clipboard.writeText("https://boomart.pe/juegos/carnet/"); aviso("Enlace copiado."); } catch (_) { aviso("boomart.pe/juegos/carnet"); } });
  $("formApodo").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const apodo = $("nuevoApodo").value.trim().slice(0, 30);
    if (apodo) Cuenta.sincroniza({ apodo }).then((f) => { aviso("Apodo guardado."); pinta(f); }, fallo);
  });
  $("quieroSi").addEventListener("change", () => Cuenta.sincroniza({ novedades: $("quieroSi").checked }).then(() => aviso("Preferencia guardada."), fallo));
  $("salir").addEventListener("click", async () => { await Cuenta.sale(); aviso("Sesión cerrada. Tu avance sigue en este aparato."); pinta(); entrada(); });
  $("borrar").addEventListener("click", async () => {
    if (!window.confirm("¿Borrar de la nube tu carnet (nombre, correo y avance guardado)? Lo que tienes en este aparato no se borra.")) return;
    try { await Cuenta.borra(); aviso("Listo: borramos tu carnet de la nube. Para eliminar también tu acceso, escríbenos a contacto@boomart.pe."); pinta(); entrada(); } catch (_) { fallo(); }
  });
  pinta(); entrada();
})();
