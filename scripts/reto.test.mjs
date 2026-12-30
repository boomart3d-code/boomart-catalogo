// Reto de ajedrez del día, nivel de ajedrecista y carnet.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";

const req = createRequire(import.meta.url);
const Nivel = req("../juegos/nivel.js"), Mate = req("../juegos/ajedrez/reto/mate.js"), Ajedrez = req("../juegos/ajedrez/reglas.js");
const leer = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
const banco = JSON.parse(leer("scripts/escuela/retos.json"));
const sq = (t) => (+t[1] - 1) * 8 + t.charCodeAt(0) - 97;
const N = { m1: 1, m2: 2, d2: 2, m3: 3 };

test("hay problemas para muchas semanas y ninguno se repite", () => {
  assert.ok(banco.m1.length >= 100 && banco.m2.length >= 150 && banco.d2.length >= 40 && banco.m3.length >= 50, Object.entries(banco).map(([k, v]) => k + " " + v.length).join(", "));
  const todas = Object.values(banco).flat().map((x) => x.split(" ")[0]);
  assert.equal(new Set(todas).size, todas.length);
});

test("cada problema tiene una única primera jugada que da el mate en las jugadas anunciadas", () => {
  for (const [tipo, lista] of Object.entries(banco)) for (const linea of lista) {
    const [pos, clave] = linea.split(" "), g = Ajedrez.nuevo(pos + " w - - 0 1"), n = N[tipo];
    assert.ok(!g.enJaque(), `${linea}: las blancas empiezan en jaque`);
    if (n > 1) assert.ok(!Mate.hay(g, n - 1), `${linea}: hay un mate más corto`);
    const claves = Mate.claves(g, n);
    assert.equal(claves.length, 1, `${tipo} ${linea}: ${claves.length} soluciones`);
    assert.equal(claves[0].desde, sq(clave.slice(0, 2)), linea);
    assert.equal(claves[0].hasta, sq(clave.slice(2)), linea);
    if (tipo === "d2") {
      assert.ok(!claves[0].captura, `${linea}: la clave captura`);
      g.prueba(claves[0]); assert.ok(!g.enJaque(), `${linea}: la clave da jaque`); g.vuelve();
    }
  }
});

test("la respuesta del rival deja siempre un mate posible", () => {
  for (const tipo of ["m2", "d2", "m3"]) for (const linea of banco[tipo].slice(0, 25)) {
    const [pos] = linea.split(" "), g = Ajedrez.nuevo(pos + " w - - 0 1");
    let quedan = N[tipo];
    while (quedan > 1) {
      g.mover(Mate.claves(g, quedan)[0]); quedan--;
      if (g.estado().fin) break;
      g.mover(Mate.defensa(g, quedan));
      assert.ok(Mate.hay(g, quedan), `${linea}: sin mate tras la defensa`);
    }
  }
});

test("cada día toca el nivel que corresponde y el número avanza", () => {
  const dia = (f) => Nivel.retoDe(f, banco);
  assert.deepEqual(["2026-12-30", "2027-01-02", "2027-01-03", "2027-01-04", "2027-01-05", "2027-01-06"].map((f) => dia(f).tipo), ["m2", "d2", "m3", "m1", "m1", "m2"]);
  assert.equal(dia("2026-12-29").numero, 1);
  assert.equal(dia("2027-01-06").numero, 9);
  // dos retos seguidos del mismo nivel no repiten problema
  assert.notEqual(dia("2027-01-04").fen, dia("2027-01-05").fen);
  // el día de Lima cambia a la medianoche de Lima
  assert.equal(Nivel.hoy(Date.parse("2027-01-01T04:59:00Z")), "2026-12-31");
  assert.equal(Nivel.hoy(Date.parse("2027-01-01T05:01:00Z")), "2027-01-01");
});

test("la racha cuenta días seguidos y da cromos a los 3, a los 7 y cada 7", () => {
  const d = { "2027-01-01": 3, "2027-01-02": 2, "2027-01-03": 1 };
  assert.equal(Nivel.racha(d, "2027-01-03"), 3);
  assert.equal(Nivel.racha(d, "2027-01-04"), 3);                 // hoy sin jugar: sigue viva
  assert.equal(Nivel.racha(d, "2027-01-05"), 0);
  assert.equal(Nivel.mejorRacha(d), 3);
  assert.deepEqual([1, 2, 3, 4, 7, 14, 15, 21].map(Nivel.premioDe), [0, 0, 1, 0, 2, 3, 0, 3]);
});

test("el nivel sube de Peón a Rey y repetir lo fácil tiene tope", () => {
  assert.equal(Nivel.resumen({}).nivel, "Peón");
  const clases = Object.fromEntries(Array.from({ length: 33 }, (_, i) => ["c" + i, 1]));
  const r = Nivel.resumen({ escuela: { hechas: clases, cursos: { a: 1, b: 1, c: 1, d: 1 } } });
  assert.equal(r.puntos, 450); assert.equal(r.nivel, "Torre");
  assert.equal(Nivel.resumen({ ron: { gana: { 1: 500 } } }).puntos, 50);
  assert.equal(Nivel.resumen({ ron: { gana: { 3: 30 } } }).nivel, "Rey");
});

test("al juntar el avance de dos aparatos no se pierde nada", () => {
  const a = { cromos: { cromos: { harry: { t: 1, n: 2 } }, jugadas: 3 }, escuela: { hechas: { peon: 1 }, diploma: 200 }, reto: { dias: { "2027-01-01": 1 } }, ron: { gana: { 1: 2 } } };
  const b = { cromos: { cromos: { harry: { t: 3, n: 1 }, ron: { t: 1, n: 1 } } }, escuela: { hechas: { torre: 1 }, diploma: 100 }, reto: { dias: { "2027-01-01": 3, "2027-01-02": 2 } }, ron: { gana: { 2: 1 } } };
  const j = Nivel.junta(a, b);
  assert.deepEqual(j.cromos.cromos, { harry: { t: 3, n: 2 }, ron: { t: 1, n: 1 } });
  assert.deepEqual(Object.keys(j.escuela.hechas), ["peon", "torre"]);
  assert.equal(j.escuela.diploma, 100);
  assert.deepEqual(j.reto.dias, { "2027-01-01": 3, "2027-01-02": 2 });
  assert.deepEqual(j.ron.gana, { 1: 2, 2: 1 });
  assert.deepEqual(Nivel.junta(j, j), j);
  assert.deepEqual(Nivel.junta(j, { reto: { dias: { "<b>": 9 } } }), j);       // basura de la nube: fuera
});

test("las páginas del reto y del carnet están publicables", () => {
  const mapa = leer("sitemap.xml");
  for (const p of ["juegos/ajedrez/reto/", "juegos/carnet/"]) {
    const h = leer(p + "index.html");
    assert.ok(mapa.includes("https://boomart.pe/" + p), p + " no está en el sitemap");
    assert.ok(h.includes('<link rel="canonical" href="https://boomart.pe/' + p + '">'), p);
    for (const [, src] of h.matchAll(/(?:src|href)="((?:\.\.\/)*[^":#?]*\.(?:js|css|webp|svg|jpg))(?:\?[^"]*)?"/g))
      assert.ok(fs.existsSync(new URL(src, new URL("../" + p, import.meta.url))), `${p}: falta ${src}`);
  }
  const retos = leer("juegos/ajedrez/reto/retos.js");
  for (const v of retos.matchAll(/"([0-9a-f]{8})"\]/g)) assert.ok(fs.existsSync(new URL(`../assets/juegos/ajedrez/voz-escuela/${v[1]}.mp3`, import.meta.url)), "falta la voz " + v[1]);
  assert.match(leer("politicas.html"), /carnet de ajedrecista/);
});

test("la tabla del carnet solo deja ver y cambiar la fila propia", () => {
  const sql = leer("supabase/schema_juegos.sql");
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on public\.juego_perfiles from anon, authenticated/);
  assert.match(sql, /\(select auth\.uid\(\)\) = id\) with check \(\(select auth\.uid\(\)\) = id\)/);
  assert.doesNotMatch(sql, /to anon|to public/);
});
