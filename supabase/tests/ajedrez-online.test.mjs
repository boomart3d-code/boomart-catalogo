// PGLITE=<carpeta> node --test supabase/tests/ajedrez-online.test.mjs
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import { base } from "./ajedrez-online-base.mjs";
const { db, rpc, juega, vuelta } = await base();
const K = (n) => String(n).padStart(64, "a"), AP = (n) => String(n).padStart(32, "b");
let ap = 100;
async function sala(min = 10) {
  const c = await rpc("ajedrez_crear", { p_casa: "gryffindor", p_minutos: min, p_nombre: "  Adrián <b> largo de más", p_llave: K(1), p_aparato: AP(++ap) }, "anon", "ip" + ap);
  assert.equal(c.ok, true, JSON.stringify(c));
  const u = await rpc("ajedrez_unir", { p_codigo: c.codigo, p_casa: "slytherin", p_nombre: "Mati", p_llave: K(2) });
  assert.equal(u.ok, true, JSON.stringify(u));
  let n = 0;
  const j = (quien, jugada, p = 1) => juega({ codigo: c.codigo, llave: K(quien), partida: p, n, jugada }).then((r) => { if (r.ok) n = r.n; return r; });
  return { cod: c.codigo, j, pon: (x) => (n = x), ver: (q, v = null) => rpc("ajedrez_ver", { p_codigo: c.codigo, p_llave: K(q), p_v: v }), acc: (q, a) => rpc("ajedrez_accion", { p_codigo: c.codigo, p_llave: K(q), p_accion: a }), di: (q, t, x) => rpc("ajedrez_decir", { p_codigo: c.codigo, p_llave: K(q), p_tipo: t, p_texto: x }) };
}
const atras = (cod, s) => db.query("update public.ajedrez_salas set turno_desde = turno_desde - make_interval(secs => $2) where codigo = $1", [cod, s]);
const calma = () => new Promise((r) => setTimeout(r, 1600));

test("crear, invitar y entrar", async () => {
  const c = await rpc("ajedrez_crear", { p_casa: "gryffindor", p_minutos: 10, p_nombre: "Adrián García López", p_llave: K(1), p_aparato: AP(1) });
  assert.match(c.codigo, /^[A-HJ-NP-Z2-9]{8}$/); assert.equal(c.yo, 1); assert.equal(c.jugadores[0].nombre, "Adrián Garcí");
  const v = await rpc("ajedrez_ver", { p_codigo: c.codigo.toLowerCase() });
  assert.deepEqual([v.estado, v.yo, v.casa, v.minutos, v.jugadores], ["espera", 0, "gryffindor", 10, undefined]);
  assert.equal((await rpc("ajedrez_unir", { p_codigo: c.codigo, p_casa: "gryffindor", p_nombre: "", p_llave: K(2) })).error, "casa");
  const u = await rpc("ajedrez_unir", { p_codigo: c.codigo, p_casa: "ravenclaw", p_nombre: "", p_llave: K(2) });
  assert.deepEqual([u.estado, u.yo, u.blancas, u.corre], ["jugando", 2, 2, ""]);
  assert.equal((await rpc("ajedrez_unir", { p_codigo: c.codigo, p_casa: "hufflepuff", p_nombre: "", p_llave: K(3) })).error, "ocupada");
  assert.equal((await rpc("ajedrez_ver", { p_codigo: c.codigo, p_llave: K(3) })).error, "ocupada");
  assert.equal((await rpc("ajedrez_ver", { p_codigo: "ZZZZZZZZ" })).error, "no_existe");
  assert.equal(JSON.stringify(u).includes(K(1)) || JSON.stringify(u).includes("hash"), false);
});
test("trampas: turno ajeno, jugada ilegal, llave falsa, repetida", async () => {
  const s = await sala();
  assert.equal((await s.j(1, "e2e4")).error, "turno");
  assert.equal((await s.j(2, "e2e5")).error, "ilegal");
  assert.equal((await s.j(3, "e2e4")).error, "llave");
  assert.equal((await s.j(2, "e2e4")).ok, true);
  assert.equal((await s.j(2, "d2d4")).error, "turno");
  s.pon(0); const r = await s.j(2, "e2e4"); assert.deepEqual([r.ok, r.n, r.jugadas], [true, 1, "e2e4"]);   // reenvío por mala señal
  for (const x of [{}, { codigo: "x" }, { codigo: s.cod, llave: K(1), partida: 1, n: 1, jugada: "e7e5; drop" }]) assert.equal((await juega(x)).error, "datos");
});
test("mate del pastor, revancha con colores cambiados y chat que sigue", async () => {
  const s = await sala();
  for (const [q, m] of [[2, "e2e4"], [1, "e7e5"], [2, "d1h5"], [1, "b8c6"], [2, "f1c4"], [1, "g8f6"]]) assert.equal((await s.j(q, m)).ok, true, m);
  const f = await s.j(2, "h5f7"); assert.deepEqual([f.estado, f.fin, f.ganador], ["fin", "mate", "w"]);
  assert.equal((await s.di(1, "texto", "buena\u202e   partida")).texto, "buena partida");
  assert.equal((await s.acc(1, "revancha")).revancha_de, 1); assert.equal((await s.acc(1, "revancha")).estado, "fin");
  const r = await s.acc(2, "revancha"); assert.deepEqual([r.estado, r.partida, r.blancas, r.n, r.jugadas, r.mensajes.length], ["jugando", 2, 1, 0, "", 1]);
  s.pon(0); assert.equal((await s.j(1, "d2d4", 2)).ok, true); assert.equal((await s.j(2, "d7d5", 1)).n, 1);         // una jugada de la partida anterior no entra
});
test("reloj: arranca tras la primera jugada de ambos, descuenta y se agota", async () => {
  const s = await sala(3);
  await s.j(2, "e2e4"); await atras(s.cod, 50); const a = await s.j(1, "e7e5");
  assert.deepEqual([a.reloj.w, a.reloj.b, a.corre], [180000, 180000, "w"]);
  await atras(s.cod, 60); const b = await s.j(2, "g1f3"); assert.ok(Math.abs(b.reloj.w - 120500) < 400, b.reloj.w); assert.equal(b.reloj.b, 180000);
  await atras(s.cod, 200); const c = await s.j(1, "b8c6"); assert.deepEqual([c.estado, c.fin, c.ganador, c.n], ["fin", "tiempo", "w", 3]);
});
test("sin tiempo pero el rival no puede dar mate: tablas", async () => {
  const s = await sala(); await s.j(2, "e2e4"); await s.j(1, "e7e5");
  await db.query("update public.ajedrez_salas set puede_b = false where codigo = $1", [s.cod]); await atras(s.cod, 9999);
  const v = await s.ver(1); assert.deepEqual([v.fin, v.ganador], ["tiempo_tablas", ""]);
});
test("primera jugada que no llega y espera vencida: nadie pierde", async () => {
  const s = await sala(); await atras(s.cod, 121); const v = await s.ver(1); assert.deepEqual([v.estado, v.fin, v.ganador], ["cancelada", "sin_empezar", ""]);
  const c = await rpc("ajedrez_crear", { p_casa: "gryffindor", p_minutos: 10, p_nombre: "", p_llave: K(1), p_aparato: AP(2) });
  await db.query("update public.ajedrez_salas set creado_en = now() - interval '61 minutes' where codigo = $1", [c.codigo]);
  assert.equal((await rpc("ajedrez_ver", { p_codigo: c.codigo })).error, "no_existe");
});
test("tablas, rendición y lo que no existe", async () => {
  const s = await sala(); assert.equal((await s.acc(1, "tablas")).error, "pronto");
  await s.j(2, "e2e4"); await s.j(1, "e7e5"); assert.equal((await s.acc(1, "tablas")).tablas_de, 1); assert.equal((await s.acc(1, "tablas")).estado, "jugando");
  assert.equal((await s.j(2, "g1f3")).tablas_de, 0); assert.equal((await s.acc(1, "tablas")).error, "pronto");
  for (const [q, m] of [[1, "b8c6"], [2, "f1c4"], [1, "f8c5"], [2, "d2d3"], [1, "d7d6"]]) await s.j(q, m);
  assert.equal((await s.acc(2, "tablas")).tablas_de, 2); const t = await s.acc(1, "tablas"); assert.deepEqual([t.fin, t.ganador], ["acuerdo", ""]);
  const r = await sala(); await r.j(2, "e2e4"); await r.j(1, "e7e5"); for (const x of ["deshacer", "pista", ""]) assert.equal((await r.acc(1, x)).n, 2);
  const f = await r.acc(1, "rendirse"); assert.deepEqual([f.fin, f.ganador], ["rendicion", "w"]); assert.equal((await r.acc(2, "irse")).revancha_de, -1); assert.equal((await r.acc(1, "revancha")).estado, "fin");
});
test("chat: emojis propios, pausa y vacíos", async () => {
  const s = await sala(); assert.equal((await s.di(1, "emoji", "gallina")).ok, true); assert.equal((await s.di(1, "emoji", "chau")).error, "despacio"); assert.equal((await s.di(2, "texto", "hola")).ok, true);
  await calma(); assert.equal((await s.di(1, "emoji", "otro")).error, "datos"); assert.equal((await s.di(1, "texto", " \u200b ")).error, "datos"); assert.equal((await s.di(3, "texto", "hola")).error, "llave");
  assert.equal((await s.di(1, "texto", "x".repeat(500))).texto.length, 120); const v = await s.ver(2, (await s.ver(2)).v); assert.equal(v.mensajes.length, 3); assert.equal("jugadas" in v, false);
});
test("nadie lee las tablas ni usa lo interno", async () => {
  for (const q of ["select * from public.ajedrez_salas", "select * from public.ajedrez_mensajes", "update public.ajedrez_ajustes set activo = false", "select public.ajedrez_srv_leer('A','b')", "select public._ajedrez_cuenta()", "select public._ajedrez_avisa('A')"]) {
    await db.exec("set role anon"); await assert.rejects(db.query(q), /permission denied/, q); await db.exec("reset role");
  }
});
test("límites e interruptor", async () => {
  const crea = (a, ip) => rpc("ajedrez_crear", { p_casa: "gryffindor", p_minutos: 10, p_nombre: "", p_llave: K(1), p_aparato: AP(a) }, "anon", ip);
  for (let i = 0; i < 5; i++) { const c = await crea(7, "9.9.9.9"); assert.equal(c.ok, true); await rpc("ajedrez_unir", { p_codigo: c.codigo, p_casa: "slytherin", p_nombre: "", p_llave: K(2) }); }
  assert.equal((await crea(7, "9.9.9.9")).error, "tope");
  for (let i = 0; i < 15; i++) assert.equal((await crea(50 + i, "9.9.9.9")).ok, true); assert.equal((await crea(80, "9.9.9.9")).error, "tope");
  const c = await crea(90, "8.8.8.8"); await db.exec("update public.ajedrez_uso set partidas = 50");
  assert.equal((await rpc("ajedrez_unir", { p_codigo: c.codigo, p_casa: "slytherin", p_nombre: "", p_llave: K(2) })).error, "llenas"); assert.equal((await crea(91, "8.8.8.8")).error, "llenas");
  await db.exec("update public.ajedrez_ajustes set activo = false"); assert.equal((await crea(91, "8.8.8.8")).error, "cerrado");
});
test("la copia de las reglas es idéntica", () => assert.equal(fs.readFileSync("supabase/functions/ajedrez-mover/reglas.js", "utf8").replace(/\r/g, ""), fs.readFileSync("juegos/ajedrez/reglas.js", "utf8").replace(/\r/g, "")));
test("vuelta atrás limpia", async () => { await vuelta(); const r = await db.query("select count(*)::int n from pg_proc where proname like '%ajedrez%'"); assert.equal(r.rows[0].n, 0); });
