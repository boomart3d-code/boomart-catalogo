/* El rival: busca la jugada con alfa-beta. Tres niveles. Necesita reglas.js. */
(function (raiz) {
  "use strict";
  const VALOR = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  const tabla = (fn) => Array.from({ length: 64 }, (_, i) => fn(i % 8, i >> 3));
  const centro = (c, f) => 3.5 - Math.max(Math.abs(c - 3.5), Math.abs(f - 3.5));       // 0 en el borde, 3 en el centro
  const POS = {
    p: tabla((c, f) => [0, 0, 4, 10, 22, 38, 60, 0][f] + (c >= 2 && c <= 5 && f >= 2 && f <= 4 ? 10 : 0) - (f === 1 && (c === 3 || c === 4) ? 18 : 0)),
    n: tabla((c, f) => -32 + centro(c, f) * 19),
    b: tabla((c, f) => -8 + centro(c, f) * 9 - (f === 0 ? 12 : 0)),
    r: tabla((c, f) => (f === 6 ? 20 : 0) + (f === 0 && (c === 3 || c === 4) ? 8 : 0)),
    q: tabla((c, f) => -6 + centro(c, f) * 4),
    k: tabla((c, f) => (f === 0 ? (c === 6 || c === 2 || c === 1 ? 32 : 0) : -22 * Math.min(f, 3))),
    final: tabla((c, f) => -30 + centro(c, f) * 20),
  };
  const NIVELES = {
    1: { hondo: 1, ms: 400, margen: 130, quietas: false, despiste: 0.22 },
    2: { hondo: 3, ms: 900, margen: 35, quietas: true, despiste: 0 },
    3: { hondo: 7, ms: 1600, margen: 6, quietas: true, despiste: 0 },
  };

  // puntaje desde el punto de vista de quien mueve
  function evalua(g) {
    let resto = 0;
    for (const p of g.tablero) if (p && p !== "p" && p !== "P") resto += VALOR[p.toLowerCase()];
    const final = resto <= 2600;
    let v = 0, ab = 0, an = 0;
    for (let i = 0; i < 64; i++) {
      const p = g.tablero[i];
      if (!p) continue;
      const t = p.toLowerCase(), blanca = p !== t, j = blanca ? i : i ^ 56;
      const x = VALOR[t] + (t === "k" && final ? POS.final[j] : POS[t][j]);
      if (t === "b") blanca ? ab++ : an++;
      v += blanca ? x : -x;
    }
    if (ab > 1) v += 30;
    if (an > 1) v -= 30;
    return g.turno === "w" ? v : -v;
  }

  const peso = (m) => (m.captura ? 1000 + VALOR[m.captura.toLowerCase()] * 10 - VALOR[m.pieza.toLowerCase()] : 0) + (m.corona ? 800 : 0) + (m.enroque ? 60 : 0);

  function busca(g, op) {
    let nodos = 0, fin = Date.now() + op.ms, corte = false;
    const reloj = () => { if ((++nodos & 511) === 0 && Date.now() > fin) corte = true; return corte; };
    function quietud(alfa, beta, ply) {
      if (reloj()) return alfa;
      const quieta = evalua(g);
      if (quieta >= beta) return beta;
      if (quieta > alfa) alfa = quieta;
      if (!op.quietas || ply > 7) return alfa;
      const ms = g.legales().filter((m) => m.captura || m.corona).sort((a, b) => peso(b) - peso(a));
      for (const m of ms) {
        g.prueba(m);
        const v = -quietud(-beta, -alfa, ply + 1);
        g.vuelve();
        if (v >= beta) return beta;
        if (v > alfa) alfa = v;
      }
      return alfa;
    }
    function negamax(hondo, alfa, beta, ply) {
      if (reloj()) return alfa;
      if (hondo <= 0) return quietud(alfa, beta, 0);
      const ms = g.legales();
      if (!ms.length) return g.enJaque() ? -30000 + ply : 0;
      if (g.medias >= 100) return 0;
      ms.sort((a, b) => peso(b) - peso(a));
      for (const m of ms) {
        g.prueba(m);
        const v = -negamax(hondo - 1, -beta, -alfa, ply + 1);
        g.vuelve();
        if (v >= beta) return beta;
        if (v > alfa) alfa = v;
      }
      return alfa;
    }

    let lista = g.legales().sort((a, b) => peso(b) - peso(a)).map((mv) => ({ mv, v: 0 }));
    // mate en una: no se deja pasar
    for (const x of lista) {
      g.prueba(x.mv);
      const mate = g.enJaque() && !g.legales().length;
      g.vuelve();
      if (mate) return [{ mv: x.mv, v: 30000 }];
    }
    let hecha = lista;
    for (let hondo = 1; hondo <= op.hondo; hondo++) {
      const nueva = [];
      let mejor = -40000;
      for (const x of lista) {
        g.mover(x.mv);
        const repite = g.claves.filter((k) => k === g.claves[g.claves.length - 1]).length >= 3;
        const v = repite ? 0 : -negamax(hondo - 1, -40000, -(mejor - op.margen - 1), 1);
        g.deshacer();
        if (corte && hondo > 1) break;
        nueva.push({ mv: x.mv, v });
        if (v > mejor) mejor = v;
      }
      if (corte && hondo > 1) break;
      hecha = lista = nueva.sort((a, b) => b.v - a.v);
      if (mejor > 29000 || lista.length === 1) break;
    }
    return hecha;
  }

  // aperturas de siempre: las primeras jugadas salen de aquí para que la partida empiece como un ajedrez de verdad
  const LIBRO = [
    "e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7", "e2e4 e7e5 g1f3 b8c6 f1b5 g8f6", "e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6",
    "e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3 f8c5", "e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f3d4 g8f6", "e2e4 e7e5 g1f3 b8c6 b1c3 g8f6", "e2e4 e7e5 b1c3 g8f6",
    "e2e4 e7e5 f1c4 g8f6 d2d3 b8c6", "e2e4 e7e5 f2f4 e5f4", "e2e4 e7e5 d2d4 e5d4", "e2e4 e7e5 d1h5 b8c6 f1c4 g7g6 h5f3 g8f6", "e2e4 e7e5 d2d3 g8f6",
    "e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6", "e2e4 c7c5 b1c3 b8c6", "e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 c8f5", "e2e4 e7e6 d2d4 d7d5 b1c3 g8f6",
    "d2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5 f8e7", "d2d4 d7d5 c2c4 c7c6 g1f3 g8f6", "d2d4 d7d5 g1f3 g8f6 c2c4 e7e6", "d2d4 d7d5 c1f4 g8f6 e2e3 e7e6", "d2d4 d7d5 e2e3 g8f6", "d2d4 d7d5 b1c3 g8f6",
    "d2d4 g8f6 c2c4 e7e6 b1c3 f8b4", "d2d4 g8f6 c2c4 g7g6 b1c3 f8g7 e2e4 d7d6", "c2c4 e7e5 b1c3 g8f6 g1f3 b8c6", "g1f3 d7d5 d2d4 g8f6", "g1f3 g8f6 c2c4 e7e6",
    "e2e3 d7d5", "d2d3 d7d5", "c2c3 d7d5", "b2b3 e7e5 c1b2 b8c6", "g2g3 d7d5 f1g2 g8f6", "f2f4 d7d5 g1f3 g8f6", "b1c3 d7d5", "f2f3 e7e5", "a2a3 e7e5", "h2h3 e7e5", "a2a4 e7e5", "h2h4 d7d5", "b2b4 e7e5", "g2g4 d7d5", "g1h3 d7d5", "b1a3 e7e5",
  ].map((x) => x.split(" "));
  const casilla = (x) => "abcdefgh"[x % 8] + ((x >> 3) + 1);
  function libro(g, r) {
    const ya = g.historia.map(({ mv }) => casilla(mv.desde) + casilla(mv.hasta)), n = ya.length;
    if (!n) return null;
    const sigue = LIBRO.filter((l) => l.length > n && ya.every((j, i) => l[i] === j));
    if (!sigue.length) return null;
    const j = sigue[Math.floor(r() * sigue.length)][n];
    return g.legales().find((m) => casilla(m.desde) + casilla(m.hasta) === j) || null;
  }

  // devuelve la jugada del nivel pedido (1 aprendiz, 2 prefecto, 3 en su mejor día)
  function elige(g, nivel, azar) {
    const op = NIVELES[nivel] || NIVELES[2], r = azar || Math.random;
    const sabida = nivel > 1 || g.historia.length < 3 ? libro(g, r) : null;
    if (sabida) return sabida;
    const lista = busca(g, op);
    if (!lista.length) return null;
    if (lista[0].v < 29000 && r() < op.despiste) return lista[Math.floor(r() * lista.length)].mv;
    const buenas = lista.filter((x) => x.v >= lista[0].v - op.margen);
    return buenas[Math.floor(r() * buenas.length)].mv;
  }

  const API = { elige, evalua, busca, NIVELES, LIBRO };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.IA = API;
})(typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : globalThis);
