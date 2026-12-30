/* Reglas del ajedrez: movimientos legales (con enroque, captura al paso y coronación), jaque, mate y tablas.
   Casillas 0..63: fila * 8 + columna (0 = a1). Piezas: PNBRQK blancas, pnbrqk negras, "" vacía. */
(function (raiz) {
  "use strict";
  const INICIO = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const SALTOS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  const RECTAS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const DIAGONALES = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const TODAS = RECTAS.concat(DIAGONALES);
  const color = (p) => (p === "" ? "" : p === p.toUpperCase() ? "w" : "b");
  const dentro = (c, f) => c >= 0 && c < 8 && f >= 0 && f < 8;

  function nuevo(fen) {
    const [piezas, turno, enroques, paso, medias, jugada] = (fen || INICIO).split(" ");
    const g = { tablero: Array(64).fill(""), turno: turno || "w", enroques: enroques || "-", paso: -1,
      medias: +medias || 0, jugada: +jugada || 1, historia: [], claves: [] };
    piezas.split("/").forEach((fila, i) => {
      let c = 0;
      for (const x of fila) { if (x >= "1" && x <= "8") c += +x; else g.tablero[(7 - i) * 8 + c++] = x; }
    });
    if (paso && paso !== "-") g.paso = (+paso[1] - 1) * 8 + paso.charCodeAt(0) - 97;

    function atacada(sq, por) {
      if (sq < 0) return false;                              // en las clases hay tableros sin rey
      const t = g.tablero, c = sq % 8, f = sq >> 3;
      const pieza = (cc, ff) => (dentro(cc, ff) ? t[ff * 8 + cc] : "");
      const peon = por === "w" ? "P" : "p", df = por === "w" ? -1 : 1;
      if (pieza(c - 1, f + df) === peon || pieza(c + 1, f + df) === peon) return true;
      const N = por === "w" ? "N" : "n", K = por === "w" ? "K" : "k";
      for (const [a, b] of SALTOS) if (pieza(c + a, f + b) === N) return true;
      for (const [a, b] of TODAS) if (pieza(c + a, f + b) === K) return true;
      const Q = por === "w" ? "Q" : "q";
      for (const [lineas, propia] of [[RECTAS, por === "w" ? "R" : "r"], [DIAGONALES, por === "w" ? "B" : "b"]]) {
        for (const [a, b] of lineas) {
          let cc = c + a, ff = f + b;
          while (dentro(cc, ff)) {
            const p = t[ff * 8 + cc];
            if (p !== "") { if (p === propia || p === Q) return true; break; }
            cc += a; ff += b;
          }
        }
      }
      return false;
    }

    const rey = (col) => g.tablero.indexOf(col === "w" ? "K" : "k");
    const enJaque = (col = g.turno) => atacada(rey(col), col === "w" ? "b" : "w");

    function seudo(desde) {
      const t = g.tablero, p = t[desde], col = color(p), c = desde % 8, f = desde >> 3, m = [];
      const pon = (hasta, extra) => m.push(Object.assign({ desde, hasta, pieza: p, captura: t[hasta] }, extra));
      const tipo = p.toUpperCase();
      if (tipo === "P") {
        const d = col === "w" ? 1 : -1, inicio = col === "w" ? 1 : 6, final = col === "w" ? 7 : 0;
        const corona = (hasta, extra) => {
          if ((hasta >> 3) !== final) return pon(hasta, extra);
          for (const x of "QRBN") pon(hasta, Object.assign({ corona: col === "w" ? x : x.toLowerCase() }, extra));
        };
        const una = (f + d) * 8 + c;
        if (dentro(c, f + d) && t[una] === "") {
          corona(una);
          if (f === inicio && t[una + 8 * d] === "") pon(una + 8 * d, { doble: true });
        }
        for (const a of [-1, 1]) {
          if (!dentro(c + a, f + d)) continue;
          const x = (f + d) * 8 + c + a;
          if (t[x] !== "" && color(t[x]) !== col) corona(x);
          else if (x === g.paso && t[x] === "") pon(x, { alPaso: true, captura: col === "w" ? "p" : "P" });
        }
        return m;
      }
      if (tipo === "N" || tipo === "K") {
        for (const [a, b] of tipo === "N" ? SALTOS : TODAS) {
          if (!dentro(c + a, f + b)) continue;
          const x = (f + b) * 8 + c + a;
          if (color(t[x]) !== col) pon(x);
        }
        if (tipo === "K") {
          const base = col === "w" ? 0 : 56, rival = col === "w" ? "b" : "w", T = col === "w" ? "R" : "r";
          if (desde === base + 4 && !atacada(desde, rival)) {
            if (g.enroques.includes(col === "w" ? "K" : "k") && t[base + 7] === T && t[base + 5] === "" && t[base + 6] === "" &&
              !atacada(base + 5, rival) && !atacada(base + 6, rival)) pon(base + 6, { enroque: "corto" });
            if (g.enroques.includes(col === "w" ? "Q" : "q") && t[base] === T && t[base + 1] === "" && t[base + 2] === "" && t[base + 3] === "" &&
              !atacada(base + 3, rival) && !atacada(base + 2, rival)) pon(base + 2, { enroque: "largo" });
          }
        }
        return m;
      }
      for (const [a, b] of tipo === "R" ? RECTAS : tipo === "B" ? DIAGONALES : TODAS) {
        let cc = c + a, ff = f + b;
        while (dentro(cc, ff)) {
          const x = ff * 8 + cc;
          if (color(t[x]) === col) break;
          pon(x);
          if (t[x] !== "") break;
          cc += a; ff += b;
        }
      }
      return m;
    }

    function aplica(mv) {
      const t = g.tablero, col = color(mv.pieza);
      g.historia.push({ mv, enroques: g.enroques, paso: g.paso, medias: g.medias });
      t[mv.hasta] = mv.corona || mv.pieza;
      t[mv.desde] = "";
      if (mv.alPaso) t[mv.hasta + (col === "w" ? -8 : 8)] = "";
      if (mv.enroque) {
        const base = mv.desde - 4, de = mv.enroque === "corto" ? base + 7 : base, a = mv.enroque === "corto" ? base + 5 : base + 3;
        t[a] = t[de]; t[de] = "";
      }
      let e = g.enroques;
      const quita = (s) => { for (const x of s) e = e.replace(x, ""); };
      if (mv.pieza === "K") quita("KQ");
      if (mv.pieza === "k") quita("kq");
      for (const sq of [mv.desde, mv.hasta]) { if (sq === 0) quita("Q"); if (sq === 7) quita("K"); if (sq === 56) quita("q"); if (sq === 63) quita("k"); }
      g.enroques = e || "-";
      g.paso = mv.doble ? (mv.desde + mv.hasta) / 2 : -1;
      g.medias = mv.pieza.toUpperCase() === "P" || mv.captura ? 0 : g.medias + 1;
      if (col === "b") g.jugada++;
      g.turno = col === "w" ? "b" : "w";
    }

    function quita() {
      const h = g.historia.pop();
      if (!h) return null;
      const mv = h.mv, t = g.tablero, col = color(mv.pieza);
      t[mv.desde] = mv.pieza;
      t[mv.hasta] = mv.alPaso ? "" : mv.captura;
      if (mv.alPaso) t[mv.hasta + (col === "w" ? -8 : 8)] = mv.captura;
      if (mv.enroque) {
        const base = mv.desde - 4, de = mv.enroque === "corto" ? base + 7 : base, a = mv.enroque === "corto" ? base + 5 : base + 3;
        t[de] = t[a]; t[a] = "";
      }
      g.enroques = h.enroques; g.paso = h.paso; g.medias = h.medias; g.turno = col;
      if (col === "b") g.jugada--;
      return mv;
    }

    function legales(desde) {
      const lista = [], col = g.turno;
      const casillas = desde === undefined ? g.tablero.keys() : [desde];
      for (const sq of casillas) {
        if (color(g.tablero[sq]) !== col) continue;
        for (const mv of seudo(sq)) {
          aplica(mv);
          if (!atacada(rey(col), g.turno)) lista.push(mv);
          quita();
        }
      }
      return lista;
    }

    // la posición a efectos de repetición (mismas piezas, turno, enroques y captura al paso posible)
    function clave() {
      let paso = "-";
      if (g.paso >= 0) {
        const d = g.turno === "w" ? -8 : 8, P = g.turno === "w" ? "P" : "p", c = g.paso % 8;
        if ((c > 0 && g.tablero[g.paso + d - 1] === P) || (c < 7 && g.tablero[g.paso + d + 1] === P)) paso = g.paso;
      }
      return g.tablero.map((p) => p || ".").join("") + g.turno + g.enroques + paso;
    }

    function sinMaterial() {
      const otras = [];
      g.tablero.forEach((p, i) => { if (p && p.toUpperCase() !== "K") otras.push({ t: p.toUpperCase(), tono: (i % 8 + (i >> 3)) % 2 }); });
      if (!otras.length) return true;
      if (otras.length === 1) return otras[0].t === "N" || otras[0].t === "B";
      return otras.every((o) => o.t === "B" && o.tono === otras[0].tono);
    }

    g.claves.push(clave());
    g.legales = legales;
    g.prueba = aplica; g.vuelve = quita;      // probar y volver sin anotar la posición (lo usa la búsqueda)
    g.enJaque = enJaque;
    g.rey = rey;
    g.mover = (mv) => { aplica(mv); g.claves.push(clave()); return mv; };
    g.deshacer = () => { const mv = quita(); if (mv) g.claves.pop(); return mv; };
    g.estado = () => {
      const jaque = enJaque(), hay = legales().length > 0;
      let fin = null;
      if (!hay) fin = jaque ? "mate" : "ahogado";
      else if (sinMaterial()) fin = "material";
      else if (g.medias >= 100) fin = "cincuenta";
      else if (g.claves.filter((k) => k === g.claves[g.claves.length - 1]).length >= 3) fin = "repeticion";
      return { jaque, fin, ganador: fin === "mate" ? (g.turno === "w" ? "b" : "w") : null };
    };
    g.perft = function perft(n) {
      if (n === 0) return 1;
      let total = 0;
      for (const mv of legales()) { aplica(mv); total += perft(n - 1); quita(); }
      return total;
    };
    return g;
  }

  const API = { nuevo, color };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.Ajedrez = API;
})(typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : globalThis);
