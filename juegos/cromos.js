/*
 * Cromos coleccionables de la sala de juegos (boomart.pe/juegos) — 29-dic-2026.
 * El álbum se guarda solo en el navegador (localStorage), sin registro. Para reciclar con otro tema basta con otra
 * clave y otro archivo de cromos: Cromos.inicia({ clave, datos, arte }).
 * Marco: 1 bronce, 2 plata, 3 oro. Rareza del cromo: 1 común (peso 3), 2 rara (peso 2), 3 legendaria (peso 1).
 */
(function () {
  "use strict";
  const MARCO = { 1: "Bronce", 2: "Plata", 3: "Oro" };
  const PESO = { 1: 3, 2: 2, 3: 1 };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let cfg = { clave: "bm_cromos_hp_v1", datos: "/juegos/datos/cromos-hp.json", arte: "/assets/juegos/cromos/" };
  let lista = null;

  function lee() {
    try { const d = JSON.parse(localStorage.getItem(cfg.clave) || "{}"); d.cromos = d.cromos || {}; d.jugadas = d.jugadas || 0; d.mejor = d.mejor || 0; return d; }
    catch (_) { return { cromos: {}, jugadas: 0, mejor: 0 }; }
  }
  function guarda(d) { try { localStorage.setItem(cfg.clave, JSON.stringify(d)); } catch (_) {} }

  async function datos() {
    if (!lista) lista = fetch(cfg.datos).then((r) => r.json()).then((d) => d.cromos);
    return lista;
  }

  // da un cromo al azar (los legendarios salen menos); con el marco que ganó la nota
  async function otorga(marco) {
    const l = await datos(), d = lee();
    const bolsa = [];
    l.forEach((c) => { for (let i = 0; i < PESO[c.r]; i++) bolsa.push(c); });
    // un poco de suerte para completar: si sale uno repetido en su mismo marco, se intenta una vez más
    let c = bolsa[Math.floor(Math.random() * bolsa.length)];
    const ya = d.cromos[c.id];
    if (ya && ya.t >= marco) c = bolsa[Math.floor(Math.random() * bolsa.length)];
    const antes = d.cromos[c.id];
    const nuevo = !antes, mejora = !!antes && marco > antes.t;
    d.cromos[c.id] = { t: Math.max(marco, antes ? antes.t : 0), n: (antes ? antes.n : 0) + 1 };
    guarda(d);
    const total = Object.keys(d.cromos).length;
    return { cromo: c, marco, nuevo, mejora, repetido: !nuevo && !mejora, total, de: l.length, completo: total === l.length && nuevo };
  }

  function registraPartida(puntos) { const d = lee(); d.jugadas++; if (puntos > d.mejor) d.mejor = puntos; guarda(d); return d; }

  function html(c, marco, extra) {
    return '<div class="cromo m' + marco + (extra ? " " + extra : "") + '" data-id="' + esc(c.id) + '">' +
      '<div class="cromo-borde"><div class="cromo-cara">' +
      '<img class="cromo-arte" src="' + esc(cfg.arte + c.id + ".webp") + '" alt="' + esc(c.n) + '" loading="lazy">' +
      '<span class="cromo-sello">' + MARCO[marco] + "</span>" +
      '<p class="cromo-nombre">' + esc(c.n) + "</p>" +
      '<p class="cromo-dato">' + esc(c.dato) + "</p>" +
      "</div></div></div>";
  }
  function reverso() {
    return '<div class="cromo-reverso"><span class="cromo-reverso-sello">✦</span><b>Cromos mágicos</b><small>BoomArt</small></div>';
  }

  window.Cromos = {
    inicia(o) { cfg = Object.assign(cfg, o || {}); lista = null; return this; },
    lee, datos, otorga, registraPartida, html, reverso, MARCO,
    async progreso() { const l = await datos(), d = lee(); return { tiene: Object.keys(d.cromos).length, de: l.length, oro: Object.values(d.cromos).filter((x) => x.t === 3).length, d }; },
  };
})();
