// La medición de los juegos no se debe perder al cambiar un juego o el panel.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";

const leer = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const O = createRequire(import.meta.url)("../panel/origenes.js");

test("cada juego avisa cuando empieza y cuando termina una partida", () => {
  for (const [archivo, juego] of [["adivina/adivina.js", "adivina"], ["sombrero/sombrero.js", "sombrero"], ["juegos/timo/timo.js", "timo"], ["juegos/ajedrez/ajedrez.js", "ajedrez"], ["juegos/ajedrez/aprender/escuela.js", "escuela"], ["juegos/ajedrez/reto/reto.js", "reto"], ["juegos/ceniza/entrada.js", "ceniza"]]) {
    const s = leer(archivo);
    assert.match(s, new RegExp(`bt\\("juego_inicio", \\{ o: "${juego}"`), `${archivo}: falta juego_inicio`);
    assert.match(s, new RegExp(`bt\\("juego_fin", \\{ o: "${juego}"`), `${archivo}: falta juego_fin`);
    assert.match(s, /const bt = /, `${archivo}: falta la función bt`);
  }
});

test("las páginas de los juegos cargan la medición", () => {
  for (const p of ["adivina", "sombrero", "juegos", "juegos/timo", "juegos/ajedrez", "juegos/ajedrez/aprender", "juegos/ajedrez/aprender/peon", "juegos/ajedrez/reto", "juegos/carnet", "juegos/album", "juegos/ceniza"]) {
    assert.match(leer(`${p}/index.html`), /src\/track\.js/, `${p} no carga track.js`);
  }
});

test("la función que recibe los avisos y la base de datos aceptan las partidas", () => {
  for (const archivo of ["supabase/functions/track/index.ts", "supabase/migrations/202612290001_panel_juegos.sql"]) {
    assert.match(leer(archivo), /juego_inicio.{1,6}juego_fin/, archivo);
  }
});

test("el panel tiene la pestaña Juegos y reconoce lo que se comparte desde ellos", () => {
  const html = leer("panel/index.html");
  assert.match(html, /data-tab="juegos"/);
  assert.match(html, /data-vista="juegos"/);
  assert.match(leer("panel/panel.js"), /rpc\("panel_juegos"/);
  for (const f of ["reto", "tarjeta", "cromo", "reto-sombrero", "wa-sombrero"]) {
    assert.equal(O.clasificar({ fuente: f, medio: "enlace" }).familia, "compartidos", f);
  }
});
