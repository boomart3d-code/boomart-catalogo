// Panel de visitas: prueba de panel_juegos (cuántos entran por los juegos).
// PostgreSQL real embebido (PGlite) con datos SINTÉTICOS en memoria; no toca Supabase.
//
//   node scripts/test-panel-juegos.cjs
//
// Requiere PGlite fuera del checkout:
//   npm install --prefix D:/BOOMART-EQUIPO/tmp/qa-recorridos @electric-sql/pglite
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { PGlite } = require('D:/BOOMART-EQUIPO/tmp/qa-recorridos/node_modules/@electric-sql/pglite');

const raiz = path.join(__dirname, '..');
const leer = (p) => fs.readFileSync(path.join(raiz, p), 'utf8');

const ahora = Date.now();
const filas = [];
let n = 0;
// Una sesión: la primera página es su "landing"; cada paso es [tipo, página, origen].
const sesion = (sid, fuente, landing, pasos, extra) => {
  pasos.forEach(([tipo, pagina, origen], i) => {
    n += 1;
    filas.push({ vid: `vis-${sid}`, sid, host: 'boomart.pe', landing, pagina, pv: 'pv1', tipo, origen: origen || null, creado: new Date(ahora - 3600e3 + n * 1000 + i).toISOString(), fuente, medio: 'enlace', tz: 'America/Lima', pais: 'PE', humano: true, nuevo: true, ...extra });
  });
};
// A: entra por el adivinador, juega, comparte y compra algo después.
sesion('sintses-a', 'ig', '/adivina/', [
  ['visita', '/adivina/'], ['juego_inicio', '/adivina/', 'adivina'], ['juego_fin', '/adivina/', 'adivina'], ['compartir', '/adivina/', 'adivina'],
  ['visita', '/producto/x'], ['ver_producto', '/producto/x', 'pagina'], ['agregar_carrito', '/producto/x'], ['clic_whatsapp', '/producto/x'],
]);
// B: entra por el inicio, abre un producto y DESPUÉS va a jugar (no «entró por un juego» ni «pasó a la tienda»).
sesion('sintses-b', 'directo', '/', [
  ['visita', '/'], ['ver_producto', '/', 'tienda'], ['visita', '/juegos/'], ['visita', '/juegos/timo/'],
  ['juego_inicio', '/juegos/timo/', 'timo'], ['juego_fin', '/juegos/timo/', 'timo'], ['juego_inicio', '/juegos/timo/', 'timo'],
]);
// C: entra por un reto compartido del ajedrez y se va.
sesion('sintses-c', 'reto', '/juegos/ajedrez/', [['visita', '/juegos/ajedrez/']]);
// D: no toca los juegos.
sesion('sintses-d', 'google', '/polos/', [['visita', '/polos/']]);
// E: de fuera del Perú (solo cuenta con «Solo Perú» apagado).
sesion('sintses-e', 'tiktok', '/sombrero/', [['visita', '/sombrero/'], ['juego_inicio', '/sombrero/', 'sombrero']], { pais: 'US', tz: 'America/New_York' });
// F: fila de prueba con otro dominio (nunca cuenta).
sesion('sintses-f', 'prueba', '/adivina/', [['visita', '/adivina/'], ['juego_inicio', '/adivina/', 'adivina']], { host: 'prueba.claude' });

(async () => {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth; create function auth.jwt() returns jsonb language sql as $$select jsonb_build_object('email',current_setting('test.email',true))$$;`);
  for (const f of ['supabase/schema_analitica.sql', 'supabase/schema_analitica_panel.sql', 'supabase/schema_analitica_entradas.sql',
    'supabase/schema_analitica_geo.sql', 'supabase/schema_analitica_polos.sql', 'supabase/migrations/202610240001_panel_recorridos.sql',
    'supabase/migrations/202611120001_panel_visitas_chatgpt.sql', 'supabase/migrations/202612020001_panel_detalle.sql',
    'supabase/migrations/202612030001_panel_fase2.sql', 'supabase/migrations/202612290001_panel_juegos.sql']) {
    await db.exec(leer(f));
  }
  await db.query(`insert into public.web_eventos (vid,sid,host,landing,pagina,pv,tipo,origen,creado,fuente,medio,tz,pais,humano,nuevo)
    select vid,sid,host,landing,pagina,pv,tipo,origen,creado,fuente,medio,tz,pais,humano,nuevo
    from jsonb_to_recordset($1::jsonb) as x(vid text,sid text,host text,landing text,pagina text,pv text,tipo text,origen text,creado timestamptz,fuente text,medio text,tz text,pais text,humano boolean,nuevo boolean)`, [JSON.stringify(filas)]);

  const rango = [new Date(ahora - 86400e3).toISOString(), new Date(ahora + 86400e3).toISOString()];
  const juegos = async (soloPeru) => (await db.query('select public.panel_juegos($1,$2,$3) data', [...rango, soloPeru])).rows[0].data;

  await db.exec("set test.email='otro@example.invalid'");
  await assert.rejects(juegos(true), /No autorizado/);
  let r = await db.query("select has_function_privilege('anon','public.panel_juegos(timestamptz,timestamptz,boolean)','EXECUTE') ok");
  assert.equal(r.rows[0].ok, false);
  r = await db.query("select has_function_privilege('authenticated','public.panel_juegos(timestamptz,timestamptz,boolean)','EXECUTE') ok");
  assert.equal(r.rows[0].ok, true);
  await db.exec("set test.email='boomart.3d@gmail.com'");
  await assert.rejects(db.query('select public.panel_juegos($2,$1) data', rango), /Rango de fechas invalido/);

  const peru = await juegos(true);
  assert.deepEqual(peru.total, { visitas_web: 4, sesiones: 3, personas: 3, entraron: 2, partidas: 3, terminadas: 2, compartidas: 1, tienda: 1, agregaron: 1, wa: 1, pedido: 0 });
  const por = Object.fromEntries(peru.juegos.map((g) => [g.juego, g]));
  assert.deepEqual(Object.keys(por).sort(), ['adivina', 'ajedrez', 'sala', 'timo']);
  assert.deepEqual([por.adivina.sesiones, por.adivina.entraron, por.adivina.partidas, por.adivina.terminadas, por.adivina.compartidas, por.adivina.tienda], [1, 1, 1, 1, 1, 1]);
  assert.deepEqual([por.timo.sesiones, por.timo.entraron, por.timo.partidas, por.timo.terminadas, por.timo.tienda], [1, 0, 2, 1, 0]);
  assert.deepEqual([por.ajedrez.sesiones, por.ajedrez.entraron, por.ajedrez.partidas], [1, 1, 0]);
  const fuentes = Object.fromEntries(peru.fuentes.map((f) => [f.fuente, [f.sesiones, f.entraron]]));
  assert.deepEqual(fuentes, { ig: [1, 1], directo: [1, 0], reto: [1, 1] });

  const todo = await juegos(false);
  assert.equal(todo.total.visitas_web, 5);
  assert.equal(todo.total.sesiones, 4);
  assert.ok(todo.juegos.some((g) => g.juego === 'sombrero' && g.entraron === 1 && g.partidas === 1));

  const vacio = (await db.query('select public.panel_juegos($1,$2,true) data', [new Date(ahora - 5 * 86400e3).toISOString(), new Date(ahora - 4 * 86400e3).toISOString()])).rows[0].data;
  assert.equal(vacio.total.sesiones, 0);
  assert.equal(vacio.total.partidas, 0);
  assert.deepEqual(vacio.juegos, []);

  await db.close();
  console.log('OK: permisos · rango · entraron por un juego · partidas · paso a la tienda · Solo Perú · filas de prueba fuera · período vacío.');
})().catch((e) => { console.error(e); process.exitCode = 1; });
