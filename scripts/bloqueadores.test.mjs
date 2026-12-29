// Los bloqueadores de anuncios ocultan clases como «ad-panel» o «ad-top»: en Samsung Internet
// dejaron el adivinador sin botones para responder. Ninguna clase de los juegos puede empezar así.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const raiz = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const archivos = (dir) => readdirSync(join(raiz, dir)).flatMap((n) => {
  const ruta = dir + "/" + n;
  return statSync(join(raiz, ruta)).isDirectory() ? archivos(ruta) : /\.(html|js|css)$/.test(n) ? [ruta] : [];
});

test("los juegos no usan clases que los bloqueadores de anuncios esconden", () => {
  const malas = [];
  for (const ruta of ["adivina", "juegos", "sombrero"].flatMap(archivos)) {
    const texto = readFileSync(join(raiz, ruta), "utf8");
    for (const m of texto.matchAll(/(?<![A-Za-z0-9_-])(ad|ads|adv|banner|sponsor)-[a-z][a-z0-9-]*/g)) malas.push(ruta + ": " + m[0]);
  }
  assert.deepEqual([...new Set(malas)], []);
});
