/* Crea los problemas del reto del día jugando partidas y guardando las posiciones con un mate de solución única.
   Uso: node scripts/escuela/retos-generar.mjs [segundos] [hilos]   (acumula en retos.json) */
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { createRequire } from "node:module";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const req = createRequire(import.meta.url);
const Ajedrez = req("../../juegos/ajedrez/reglas.js"), Mate = req("../../juegos/ajedrez/reto/mate.js");
const SALIDA = new URL("./retos.json", import.meta.url);
export const METAS = { m1: 130, m2: 180, d2: 70, m3: 60 };       // mate en 1, en 2, en 2 difícil, en 3
const VALOR = { p: 1, n: 3, b: 3.2, r: 5, q: 9, k: 0 };
const MAX = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };
const sq = (i) => "abcdefgh"[i % 8] + ((i >> 3) + 1);

function partida(azar) {
  const g = Ajedrez.nuevo(), ruido = 0.6 + azar() * 4, visto = [];
  for (let k = 0; k < 90; k++) {
    const ms = g.legales();
    if (!ms.length) break;
    if (k >= 14) visto.push(g.tablero.slice().concat(g.turno));
    let mejor = null, nota = -1e9;
    for (const m of ms) {
      const col = g.turno;
      g.prueba(m);
      let v = m.captura ? VALOR[m.captura.toLowerCase()] : 0;
      const jaque = g.enJaque();
      if (jaque) { v += 0.5; if (!g.legales().length) v += 1000; }
      else if (g.legales().some((x) => x.hasta === m.hasta)) v -= VALOR[m.pieza.toLowerCase()] * 0.7;
      g.vuelve();
      const p = m.pieza.toLowerCase(), c = m.hasta % 8, f = m.hasta >> 3;
      if (k < 16 && (p === "n" || p === "b") && (m.desde >> 3) === (col === "w" ? 0 : 7)) v += 1.2;
      if (p !== "k") v += (3.5 - Math.abs(3.5 - c) + 3.5 - Math.abs(3.5 - f)) * 0.12;
      if (p === "k" && k < 40 && !m.enroque) v -= 1;
      if (m.enroque) v += 1.5;
      v += azar() * ruido;
      if (v > nota) { nota = v; mejor = m; }
    }
    g.mover(mejor);
    if (g.estado().fin) break;
  }
  return visto;
}

// la posición vista siempre desde las blancas, sin enroques ni captura al paso
function canonica(foto) {
  const turno = foto[64];
  let t = foto.slice(0, 64);
  if (turno === "b") t = t.map((_, i) => { const p = t[(7 - (i >> 3)) * 8 + (i % 8)]; return p === "" ? "" : p === p.toUpperCase() ? p.toLowerCase() : p.toUpperCase(); });
  const filas = [];
  for (let f = 7; f >= 0; f--) {
    let s = "", n = 0;
    for (let c = 0; c < 8; c++) { const p = t[f * 8 + c]; if (!p) n++; else { if (n) s += n; n = 0; s += p; } }
    filas.push(s + (n || ""));
  }
  return { t, pos: filas.join("/") };
}
function creible(t) {
  const n = {};
  let saldo = 0, total = 0;
  t.forEach((p) => { if (!p) return; n[p] = (n[p] || 0) + 1; total++; saldo += (p === p.toUpperCase() ? 1 : -1) * VALOR[p.toLowerCase()]; });
  return total >= 11 && saldo <= 5 && saldo >= -7 && Object.entries(n).every(([p, k]) => k <= MAX[p.toLowerCase()]) && !t.slice(48, 56).includes("P");
}
const conJaques = (g, n) => g.legales().some((m) => {
  g.prueba(m);
  let ok = false;
  if (g.enJaque()) { const r = g.legales(); ok = !r.length || (n > 1 && r.every((x) => { g.prueba(x); const f = conJaques(g, n - 1); g.vuelve(); return f; })); }
  g.vuelve();
  return ok;
});

function analiza(foto, falta) {
  const { t, pos } = canonica(foto);
  if (!creible(t)) return null;
  const g = Ajedrez.nuevo(pos + " w - - 0 1");
  if (g.enJaque() || g.enJaque("b")) return null;
  const clave = (m) => sq(m.desde) + sq(m.hasta);
  const uno = Mate.claves(g, 1);
  if (uno.length) return falta.m1 && uno.length === 1 && !uno[0].corona ? { tipo: "m1", pos, k: clave(uno[0]) } : null;
  if (falta.m2 || falta.d2) {
    const dos = Mate.claves(g, 2);
    if (dos.length) {
      if (dos.length !== 1 || dos[0].corona) return null;
      const m = dos[0];
      g.prueba(m); const jaque = g.enJaque(), resp = g.legales().length; g.vuelve();
      const tipo = !jaque && !m.captura ? "d2" : "m2";
      return falta[tipo] && resp >= (jaque ? 1 : 3) ? { tipo, pos, k: clave(m) } : null;
    }
  }
  if (falta.m3 && conJaques(g, 3) && !Mate.hay(g, 2)) {
    const tres = Mate.claves(g, 3);
    if (tres.length === 1 && !tres[0].corona) return { tipo: "m3", pos, k: clave(tres[0]) };
  }
  return null;
}

if (!isMainThread) {
  let s = workerData.semilla, falta = workerData.falta;
  const azar = () => { s = (s * 48271) % 2147483647; return s / 2147483647; };
  parentPort.on("message", (f) => { falta = f; });
  const tanda = () => {
    const usados = new Set();
    for (const foto of partida(azar)) {
      const r = analiza(foto, falta);
      if (r && !usados.has(r.tipo)) { usados.add(r.tipo); parentPort.postMessage(r); }
    }
    setImmediate(tanda);
  };
  tanda();
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const segundos = +(process.argv[2] || 600), hilos = +(process.argv[3] || 6);
  const banco = fs.existsSync(SALIDA) ? JSON.parse(fs.readFileSync(SALIDA, "utf8")) : { m1: [], m2: [], d2: [], m3: [] };
  const vistos = new Set(Object.values(banco).flat().map((x) => x.split(" ")[0]));
  const falta = () => Object.fromEntries(Object.keys(METAS).map((t) => [t, Math.max(0, METAS[t] - banco[t].length)]));
  const cuenta = () => Object.keys(METAS).map((t) => `${t} ${banco[t].length}/${METAS[t]}`).join(" · ");
  const guarda = () => fs.writeFileSync(SALIDA, "{\n" + Object.keys(METAS).map((t) => ` "${t}": [\n${banco[t].map((x) => "  " + JSON.stringify(x)).join(",\n")}\n ]`).join(",\n") + "\n}\n");
  const fin = () => { guarda(); console.log("listo:", cuenta()); process.exit(0); };
  const obreros = Array.from({ length: hilos }, (_, i) => new Worker(fileURLToPath(import.meta.url), { workerData: { semilla: ((Date.now() + i * 7919) % 2147483000) + 1, falta: falta() } }));
  obreros.forEach((w) => {
    w.on("message", (r) => {
      if (vistos.has(r.pos) || banco[r.tipo].length >= METAS[r.tipo]) return;
      vistos.add(r.pos); banco[r.tipo].push(r.pos + " " + r.k);
      if (banco[r.tipo].length === METAS[r.tipo]) obreros.forEach((o) => o.postMessage(falta()));
      if (Object.values(falta()).every((n) => !n)) fin();
    });
    w.on("error", (e) => { console.error(e); process.exit(1); });
  });
  setInterval(() => { guarda(); console.log(cuenta()); }, 30000);
  setTimeout(fin, segundos * 1000);
}
