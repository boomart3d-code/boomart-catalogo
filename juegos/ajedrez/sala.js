/* La sala donde se juega: fondo, velas que flotan, chimenea, chispas y la snitch. Solo decoración; todo se mueve con CSS. */
(function () {
  "use strict";
  const RAIZ = document.documentElement.dataset.raiz || "../../", RUTA = RAIZ + "assets/juegos/ajedrez/escena/", V = "?v=1";
  // posiciones medidas sobre cada dibujo, en porcentaje: vela = [centro x, arriba, alto]
  const FONDOS = {
    v: { w: 756, h: 1344, fuego: [44.44, 49.7, 11.64, 9.23], velas: [[80.42, 7.68, 9.7], [20.83, 8.79, 10], [67.72, 12.77, 7.4], [34.33, 13.99, 5.2], [62.83, 15.23, 7.4], [14.48, 15.85, 5.6], [84.72, 16.12, 7.2], [43.65, 16.61, 4.3], [37.7, 19.8, 5.2], [56.81, 20.84, 4.9], [74.14, 21.21, 5.4], [21.76, 21.47, 3.4], [44.51, 23.39, 3.8], [62.5, 26.89, 3.6]] },
    h: { w: 1344, h: 756, fuego: [45.98, 49.21, 8.78, 16.93], velas: [[64.21, 4.1, 10], [35.6, 4.9, 9.8], [41.59, 9.14, 9.4], [75.89, 12.57, 9.8], [67.78, 13.1, 9.8], [53.76, 14.33, 7.2], [58.59, 14.57, 8.6], [31.66, 15.65, 7], [45.91, 17.79, 5.1], [55.39, 21.6, 7.2], [40.18, 23.05, 7.4], [65.44, 23.59, 6.6], [60.16, 24.13, 5.6], [44.72, 26.77, 6.4]] },
  };
  // en computadora el techo queda fuera de cuadro: velas propias alrededor de la mesa (x %, y %, alto % de la pantalla)
  const SUELTAS = [[5, 9, 11], [12.5, 23, 8.5], [19.5, 6, 9.5], [27, 13, 7], [34.5, 4, 8], [65.5, 5, 8], [73, 14, 7], [80.5, 6, 9.5], [87.5, 22, 8.5], [95, 9, 11], [3, 44, 8], [97, 45, 8]];
  let caja = null, cuadro = null, sueltas = null, hecho = "", apaga = 0;
  const azar = (a, b) => a + Math.random() * (b - a);

  function vela([x, y, h], i) {
    return '<i class="aj-vela" style="left:' + x + "%;top:" + y + "%;height:" + h + "%;--t:" + (4.2 + (i * 1.37) % 3.4).toFixed(2) + "s;--d:-" + ((i * 2.31) % 6).toFixed(2) + 's"><b></b><img class="aj-llamita" src="' + RUTA + "llamita.webp" + V + '" alt=""><img class="aj-cera" src="' + RUTA + "vela.webp" + V + '" alt=""></i>';
  }
  function chispas(n, cls) {
    let s = "";
    for (let i = 0; i < n; i++) s += '<u class="' + cls + '" style="left:' + azar(4, 96).toFixed(1) + "%;--t:" + azar(5, 11).toFixed(1) + "s;--d:-" + azar(0, 11).toFixed(1) + "s;--x:" + azar(-40, 40).toFixed(0) + "px;--m:" + azar(2, 4.5).toFixed(1) + 'px"></u>';
    return s;
  }
  function inicia(el) {
    caja = el;
    caja.innerHTML = '<div class="aj-cuadro"></div><div class="aj-sueltas"></div><div class="aj-chispas">' + chispas(16, "aj-chispa") + '</div><img class="aj-snitch" src="' + RAIZ + 'assets/sombrero/snitch.webp" alt="">';
    cuadro = caja.querySelector(".aj-cuadro"); sueltas = caja.querySelector(".aj-sueltas");
  }
  function pinta(tipo) {
    if (hecho === tipo) return;
    hecho = tipo;
    const f = FONDOS[tipo], [x, y, w, h] = f.fuego, llama = '<img src="' + RUTA + "llama-" + tipo + ".webp" + V + '" alt="">';
    cuadro.innerHTML = '<img class="aj-pared" src="' + RUTA + "sala-" + tipo + ".webp" + V + '" alt=""><span class="aj-resplandor" style="left:' + (x + w / 2) + "%;top:" + (y + h * 0.6) + '%"></span><span class="aj-fuego" style="left:' + x + "%;top:" + y + "%;width:" + w + "%;height:" + h + '%">' + llama + llama + llama + "</span>" + f.velas.map(vela).join("");
  }
  // o = { W, H, partida, ancha, mesa: altura en px del borde lejano de la mesa }
  function encuadra(o) {
    if (!caja) return;
    let w, h, x, y;
    if (o.partida) {
      pinta("h");
      const f = FONDOS.h, fx = (f.fuego[0] + f.fuego[2] / 2) / 100, fy = (f.fuego[1] + f.fuego[3] * 0.55) / 100;
      if (o.ancha) { w = o.W * 1.1; h = (w * f.h) / f.w; x = o.W / 2 - fx * w; y = Math.min(0, o.mesa - 24 - fy * h); }
      else { h = Math.max(o.mesa / 0.7, o.W * 0.8); w = (h * f.w) / f.h; x = Math.max(o.W - w, Math.min(0, o.W * (o.solo ? 0.72 : 0.5) - fx * w)); y = Math.min(0, o.mesa - 6 - ((f.fuego[1] + f.fuego[3]) / 100) * h); }
    } else {
      const tipo = o.W > o.H ? "h" : "v", f = FONDOS[tipo], e = Math.max(o.W / f.w, o.H / f.h);
      pinta(tipo); w = f.w * e; h = f.h * e; x = (o.W - w) / 2; y = 0;
    }
    cuadro.style.cssText = "left:" + x + "px;top:" + y + "px;width:" + w + "px;height:" + h + "px";
    caja.classList.toggle("partida", !!o.partida);
    const van = !!(o.partida && o.ancha);
    if (van && !sueltas.firstChild) sueltas.innerHTML = SUELTAS.map(vela).join("");
    sueltas.style.display = van ? "" : "none";
  }
  // la sala responde a la partida: el fuego crece y saltan chispas
  function aviva(fuerza) {
    if (!caja) return;
    caja.classList.remove("viva"); void caja.offsetWidth; caja.classList.add("viva");
    clearTimeout(apaga); apaga = setTimeout(() => caja.classList.remove("viva"), 700 + 500 * (fuerza || 1));
  }
  window.Sala = { inicia, encuadra, aviva };
})();
