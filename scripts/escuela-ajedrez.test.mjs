// Cada clase de la escuela se juega completa, con todas las respuestas válidas del alumno.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { CURSOS, GESTOS, frases, revisa } from "./escuela/lecciones.mjs";

for (const c of CURSOS) test("escuela: " + c.titulo, () => {
  for (const l of c.lecciones) assert.deepEqual(revisa(l), [], l.t);
});

test("escuela: textos para buscadores", () => {
  const vistos = new Set();
  for (const c of CURSOS) for (const l of c.lecciones) {
    assert.ok(!vistos.has(l.s), "dirección repetida " + l.s); vistos.add(l.s);
    assert.ok(l.h1.length <= 62, l.s + ": título de " + l.h1.length);
    assert.ok(l.desc.length >= 90 && l.desc.length <= 160, l.s + ": descripción de " + l.desc.length);
    assert.ok(l.txt && l.claves.length >= 4 && l.faq.length, l.s + ": faltan textos");
  }
});

test("cada frase tiene su grabación y no sobra ninguna", () => {
  const dir = new URL("../assets/juegos/ajedrez/voz-escuela/", import.meta.url), hay = new Set(fs.readdirSync(dir)), deben = new Set([...frases().values()].map((v) => v + ".mp3"));
  for (const v of deben) { assert.ok(hay.has(v), `falta ${v}`); assert.ok(fs.statSync(new URL(v, dir)).size > 4000, `${v} está vacía`); }
  assert.deepEqual([...hay].filter((v) => !deben.has(v)), []);
});

test("Ron profesor tiene dibujado cada gesto", () => {
  for (const g of GESTOS) assert.ok(fs.existsSync(new URL(`../assets/juegos/ajedrez/ron/profe-${g}.webp`, import.meta.url)), g);
});

test("las páginas publicadas son las de estos datos y están en el mapa del sitio", () => {
  const leer = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8"), mapa = leer("sitemap.xml"), base = "juegos/ajedrez/aprender/";
  const window = {}; new Function("window", leer(base + "clases.js"))(window);
  const todas = CURSOS.flatMap((c) => c.lecciones);
  assert.deepEqual(window.ESCUELA.CURSOS.flatMap((c) => c.lecciones).map((l) => l.pasos.map((p) => p.d)), todas.map((l) => l.pasos.map((p) => p.d)), "falta correr build-escuela-ajedrez.mjs");
  const versiones = [...leer("juegos/ajedrez/index.html").matchAll(/(reglas|ron|sala|ajedrez)\.(js|css)\?v=\d+/g)].map((m) => m[0]);
  assert.ok(mapa.includes(`<loc>https://boomart.pe/${base}</loc>`));
  for (const l of todas) {
    const h = leer(`${base}${l.s}/index.html`);
    assert.ok(h.includes(`<link rel="canonical" href="https://boomart.pe/${base}${l.s}/">`), l.s);
    assert.ok(mapa.includes(`<loc>https://boomart.pe/${base}${l.s}/</loc>`), l.s + " no está en sitemap.xml");
    assert.ok(fs.existsSync(new URL(`../assets/juegos/ajedrez/escuela/${l.s}.jpg`, import.meta.url)), l.s + " sin imagen");
    assert.equal((h.match(/<h1/g) || []).length, 1, l.s);
    for (const v of versiones) assert.ok(h.includes(v), `${l.s} usa otra versión de ${v}`);
    for (const j of h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(j[1]);
  }
});
