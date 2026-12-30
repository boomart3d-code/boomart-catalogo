/* Mates forzados: lo usan el reto del día, el generador de problemas y las pruebas. Necesita reglas.js. */
(function (raiz) {
  "use strict";
  // ¿la jugada m da mate forzado en n jugadas o menos (contando m)?
  function sirve(g, m, n) {
    g.prueba(m);
    const jaque = g.enJaque();
    let ok = false;
    if (n > 1 || jaque) {
      const r = g.legales();
      if (!r.length) ok = jaque;
      else if (n > 1) ok = r.every((x) => { g.prueba(x); const f = hay(g, n - 1); g.vuelve(); return f; });
    }
    g.vuelve();
    return ok;
  }
  const hay = (g, n) => g.legales().some((m) => sirve(g, m, n));
  const claves = (g, n) => g.legales().filter((m) => sirve(g, m, n));
  // en cuántas jugadas hay mate forzado (0 si no lo hay en `tope` o menos)
  function distancia(g, tope) { for (let n = 1; n <= tope; n++) if (hay(g, n)) return n; return 0; }
  // la respuesta del rival cuando quedan n jugadas de mate: la que aguanta hasta el final y, si no hay, la que deja menos remates
  function defensa(g, n) {
    let mejor = null, nota = -1e9;
    for (const x of g.legales()) {
      g.prueba(x);
      const pronto = n > 1 && hay(g, n - 1);
      const v = (n > 1 && !pronto ? 1000 : -10 * claves(g, 1).length) + (x.captura ? 1 : 0);
      g.vuelve();
      if (v > nota) { nota = v; mejor = x; }
    }
    return mejor;
  }
  const API = { sirve, hay, claves, distancia, defensa };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.Mate = API;
})(typeof window !== "undefined" ? window : globalThis);
