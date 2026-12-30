// Comprueba las reglas del ajedrez con los conteos de referencia («perft») y casos de fin de partida.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const Ajedrez = createRequire(import.meta.url)("../juegos/ajedrez/reglas.js");

const CASOS = [
  ["inicio", undefined, [20, 400, 8902, 197281]],
  ["enroques y capturas", "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", [48, 2039, 97862]],
  ["captura al paso y clavadas", "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", [14, 191, 2812, 43238]],
  ["coronaciones", "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", [6, 264, 9467]],
  ["mezcla", "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", [44, 1486, 62379]],
];

for (const [nombre, fen, esperado] of CASOS) {
  test(`perft: ${nombre}`, () => {
    const g = Ajedrez.nuevo(fen);
    esperado.forEach((n, i) => assert.equal(g.perft(i + 1), n, `profundidad ${i + 1}`));
  });
}

const sq = (s) => (+s[1] - 1) * 8 + s.charCodeAt(0) - 97;
const juega = (g, texto) => {
  for (const j of texto.split(" ")) {
    const mv = g.legales(sq(j.slice(0, 2))).find((m) => m.hasta === sq(j.slice(2, 4)));
    assert.ok(mv, `jugada no permitida: ${j}`);
    g.mover(mv);
  }
};

test("mate del loco: ganan las negras", () => {
  const g = Ajedrez.nuevo();
  juega(g, "f2f3 e7e5 g2g4 d8h4");
  assert.deepEqual(g.estado(), { jaque: true, fin: "mate", ganador: "b" });
});

test("rey ahogado son tablas", () => {
  assert.equal(Ajedrez.nuevo("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1").estado().fin, "ahogado");
});

test("tres veces la misma posición son tablas", () => {
  const g = Ajedrez.nuevo();
  juega(g, "g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8");
  assert.equal(g.estado().fin, "repeticion");
});

test("sin material para dar mate son tablas", () => {
  assert.equal(Ajedrez.nuevo("8/8/4k3/8/8/3BK3/8/8 w - - 0 1").estado().fin, "material");
});

test("deshacer deja todo como estaba", () => {
  const g = Ajedrez.nuevo();
  const antes = JSON.stringify([g.tablero, g.turno, g.enroques, g.paso, g.medias, g.jugada, g.claves]);
  juega(g, "e2e4 d7d5 e4d5 c7c5 d5c6 g8f6 g1f3 e7e6 f1e2 f8e7 e1g1");
  while (g.deshacer());
  assert.equal(JSON.stringify([g.tablero, g.turno, g.enroques, g.paso, g.medias, g.jugada, g.claves]), antes);
});

const IA = createRequire(import.meta.url)("../juegos/ajedrez/ia.js");

test("el rival ve el mate en una", () => {
  const g = Ajedrez.nuevo("6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1");
  for (const nivel of [1, 2, 3]) assert.equal(IA.elige(g, nivel).hasta, sq("d8"), `nivel ${nivel}`);
});

test("el nivel medio no regala la reina", () => {
  const g = Ajedrez.nuevo("rnb1kbnr/pppp1ppp/8/4p1q1/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 1");
  assert.equal(IA.elige(g, 2).hasta, sq("g5"), "debe comerse la reina suelta");
});

test("el mejor nivel gana a quien juega al azar", () => {
  let semilla = 7;
  const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647);
  const g = Ajedrez.nuevo();
  const rapido = { ...IA.NIVELES[3], ms: 120 };
  let e = g.estado();
  for (let i = 0; i < 160 && !e.fin; i++) {
    const ms = g.legales();
    g.mover(g.turno === "w" ? IA.busca(g, rapido)[0].mv : ms[Math.floor(azar() * ms.length)]);
    e = g.estado();
  }
  assert.equal(e.fin, "mate");
  assert.equal(e.ganador, "w");
});

test("las aperturas del libro son jugadas permitidas y Ron las usa", () => {
  for (const linea of IA.LIBRO) juega(Ajedrez.nuevo(), linea.join(" "));
  const g = Ajedrez.nuevo();
  juega(g, "e2e4 e7e5 g1f3");
  assert.equal(IA.elige(g, 2, () => 0).hasta, sq("c6"));
  juega(g, "b8c6 f1c4");
  assert.ok(["c5", "f6"].map(sq).includes(IA.elige(g, 3).hasta));
});
