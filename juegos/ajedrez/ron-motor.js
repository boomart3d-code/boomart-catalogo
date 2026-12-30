/* Piensa la jugada del rival fuera de la pantalla, para que el juego no se trabe. */
importScripts("reglas.js?v=3", "ia.js?v=2");
self.onmessage = (e) => {
  const { jugadas, nivel, id } = e.data;
  const g = self.Ajedrez.nuevo();
  for (const [d, h, c] of jugadas) g.mover(g.legales(d).find((m) => m.hasta === h && (m.corona || "") === c));
  const mv = self.IA.elige(g, nivel);
  self.postMessage({ id, mv: mv && [mv.desde, mv.hasta, mv.corona || ""] });
};
