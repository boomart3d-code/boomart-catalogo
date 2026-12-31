// Ron comentarista: cada frase tiene su voz, cada emoji su sonido y ninguna frase da pistas de jugadas.
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import vm from "node:vm";
const J = "juegos/ajedrez/", A = "assets/juegos/ajedrez/", w = {}; w.window = w; w.self = w; vm.createContext(w);
vm.runInContext(fs.readFileSync(J + "narrador.js", "utf8"), w);
const F = w.NarradorAj.FRASES, gestos = fs.readdirSync(A + "ron").map((x) => x.replace(/^ron-|\.webp$/g, ""));
test("frases y voces coinciden una a una", () => {
  const pide = Object.entries(F).flatMap(([g, l]) => l.slice(1).map((_, i) => g + "-" + (i + 1) + ".mp3")).sort();
  assert.deepEqual(fs.readdirSync(A + "voz-online").sort(), pide);
});
test("cada gesto tiene su dibujo", () => { for (const [g, l] of Object.entries(F)) assert.ok(gestos.includes(l[0]), g + ": " + l[0]); });
test("no se nombran casillas ni jugadas", () => { for (const l of Object.values(F)) for (const x of l.slice(1)) assert.ok(!/\b[a-h][1-8]\b|\bmueve\b|\bcaptura\b/i.test(x), x); });
test("los grupos que usa el código existen", () => {
  const t = fs.readFileSync(J + "narrador.js", "utf8") + fs.readFileSync(J + "online.js", "utf8");
  for (const m of t.matchAll(/(?:ron\.di\(|[ ;]di\((?="[a-z_]+"[,)]\B)|luego\(\d+, )"(\w+)"/g)) if (m[1] !== "phoenix") assert.ok(F[m[1]] || F[m[1] + "_yo"], m[1]);
});
test("cada emoji y cada captura tiene su sonido", () => {
  const claves = [...fs.readFileSync(J + "emojis.js", "utf8").matchAll(/\["(\w+)",\s*"[^"]*",\s*"(?:Celebrar|Emoción|Cachita)"/g)].map((m) => m[1]);
  assert.equal(claves.length, 12); for (const k of [...claves, "cap_peon", "cap_pieza", "cap_reina"]) assert.ok(fs.existsSync(A + "efectos/" + k + ".mp3"), k);
});
