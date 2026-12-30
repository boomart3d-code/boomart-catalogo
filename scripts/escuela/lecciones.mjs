/* Reúne los cinco cursos de la escuela de ajedrez y revisa que cada paso se pueda jugar. */
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { PASOS, TRUCOS } from "./basico.mjs";
import { APERTURAS, MATES, ESTILOS, RESULTADOS, SUELTAS } from "./avanzado.mjs";
import { RETO } from "./reto-textos.mjs";

const Ajedrez = createRequire(import.meta.url)("../../juegos/ajedrez/reglas.js");
export const CURSOS = [PASOS, TRUCOS, APERTURAS, MATES, ESTILOS];
export { RESULTADOS, SUELTAS };
export const GESTOS = ["saluda", "explica", "senala", "pensando", "corrige", "sorprendido", "picaro", "secreto", "celebra", "orgulloso"];

export const sq = (s) => (+s[1] - 1) * 8 + s.charCodeAt(0) - 97;
const casillaOk = (s) => /^[a-h][1-8]$/.test(s);
const jugada = (g, j) => g.legales(sq(j.slice(0, 2))).filter((m) => m.hasta === sq(j.slice(2, 4)));
const copia = (g) => { const n = Ajedrez.nuevo(g.fenInicial); n.fenInicial = g.fenInicial; n.hechas = g.hechas.slice(); n.hechas.forEach((h) => aplica(n, h, true)); return n; };
function aplica(g, h, repite) {
  if (h.turno) { g.turno = h.turno; g.paso = -1; }
  else g.mover(g.legales(h[0]).find((m) => m.hasta === h[1] && (m.corona || "") === h[2]));
  if (!repite) g.hechas.push(h);
}
const nueva = (fen) => { const g = Ajedrez.nuevo(fen); g.fenInicial = fen; g.hechas = []; return g; };
const juega = (g, texto, err) => { for (const j of texto.split(" ")) { const m = jugada(g, j)[0]; if (!m) return err("jugada imposible " + j); aplica(g, [m.desde, m.hasta, m.corona || ""]); } return true; };

// recorre TODAS las respuestas válidas del alumno, para que ninguna deje la clase sin salida
export function revisa(l) {
  const fallas = new Set();
  const paso = (i, g, lado) => {
    if (i >= l.pasos.length) return;
    const p = l.pasos[i], err = (t) => { fallas.add(l.s + " · paso " + (i + 1) + ": " + t); return false; };
    if (p.resultado) return;
    if (p.lado) lado = p.lado;
    if (p.fen) g = nueva(p.fen);
    if (p.jugadas) { g = nueva(); if (!juega(g, p.jugadas, err)) return; }
    if (!g) return err("falta la posición");
    if (p.auto && !juega(g, p.auto, err)) return;
    if (!p.d) err("sin texto");
    if (!GESTOS.includes(p.g)) err("gesto desconocido " + p.g);
    for (const f of (p.fl || "").split(" ").filter(Boolean)) if (f.length !== 4 || !casillaOk(f.slice(0, 2)) || !casillaOk(f.slice(2))) err("flecha " + f);
    for (const c of (p.ca || "").split(" ").filter(Boolean)) if (!casillaOk(c)) err("casilla " + c);
    if (p.q) { if (!p.q.every((x) => x[0].length <= 26)) err("respuesta muy larga"); return paso(i + 1, g, lado); }
    if (p.sn) {
      const metas = p.sn.split(" ").map(sq), mia = g.tablero.findIndex((x) => x !== "");
      let ahora = new Set([mia]), dist = 0;
      for (const m of metas) {                                  // ¿se puede llegar a cada snitch?
        const visto = new Set(ahora); let frente = [...ahora], ok = visto.has(m);
        while (!ok && frente.length && dist < 50) {
          const sig = [];
          for (const x of frente) { const n = nueva(l.pasos.slice(0, i + 1).reverse().find((y) => y.fen).fen); const f = n.tablero[mia]; n.tablero[mia] = ""; n.tablero[x] = f; n.turno = lado; for (const mv of n.legales(x)) if (!visto.has(mv.hasta)) { visto.add(mv.hasta); sig.push(mv.hasta); } }
          ok = visto.has(m); frente = sig; dist++;
        }
        if (!ok) err("snitch inalcanzable"); ahora = new Set([m]);
      }
      return paso(i + 1, g, lado);
    }
    if (!p.j) return paso(i + 1, g, lado);
    if (g.turno !== lado) return err("no le toca al alumno");
    let ops = [];
    if (p.j === "*") ops = g.legales();
    else if (p.j === "mate") ops = g.legales().filter((m) => { g.mover(m); const f = g.estado().fin; g.deshacer(); return f === "mate"; });
    else for (const j of p.j) ops.push(...jugada(g, j));
    if (!ops.length) return err("no hay jugada correcta en " + p.j);
    for (const m of ops) {
      const n = copia(g);
      aplica(n, [m.desde, m.hasta, m.corona || ""]);
      if (p.r && !juega(n, p.r, err)) continue;
      paso(i + 1, n, lado);
    }
  };
  paso(0, null, l.lado || "w");
  return [...fallas];
}

// cada frase tiene su grabación; el nombre del archivo sale del texto, así que si el texto cambia hay que volver a grabarla
export const voz = (d) => createHash("sha1").update(d).digest("hex").slice(0, 8);
export function frases() {
  const v = new Map();
  const mete = (d) => { if (!v.has(d)) v.set(d, voz(d)); };
  CURSOS.forEach((c) => c.lecciones.forEach((l) => l.pasos.forEach((p) => p.d && mete(p.d))));
  Object.values(RESULTADOS).forEach((r) => mete(r.d));
  Object.values(SUELTAS).flat().forEach(mete);
  Object.values(RETO).flat().forEach(mete);
  return v;
}
