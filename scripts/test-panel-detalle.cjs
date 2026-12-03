// Panel de visitas v2: prueba de panel_detalle y de la clasificación de orígenes.
// PostgreSQL real embebido (PGlite) con datos SINTÉTICOS en memoria; no toca Supabase.
//
//   node scripts/test-panel-detalle.cjs
//   DEMO_OUT=ruta/datos-demo.js node scripts/test-panel-detalle.cjs   (además escribe los
//   resultados como datos de la vista previa local del panel)
//
// Requiere PGlite fuera del checkout:
//   npm install --prefix D:/BOOMART-EQUIPO/tmp/qa-recorridos @electric-sql/pglite
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { PGlite } = require('D:/BOOMART-EQUIPO/tmp/qa-recorridos/node_modules/@electric-sql/pglite');
const O = require('../panel/origenes.js');

const raiz = path.join(__dirname, '..');
const leer = (p) => fs.readFileSync(path.join(raiz, p), 'utf8');

// ---------- Clasificación de orígenes (sin base de datos) ----------
const fam = (fuente, medio, ref, campana) => O.clasificar({ fuente, medio, ref, campana }).familia;
assert.equal(fam('chatgpt', 'referido', ''), 'chatgpt');
assert.equal(fam('chatgpt.com', 'enlace', ''), 'chatgpt');
assert.equal(fam('chatgpt_ads', 'cpc', 'com.openai.chatgpt'), 'chatgpt_ads');
assert.equal(fam('ia', 'claude.ai', 'claude.ai'), 'claude');
assert.equal(fam('ia', 'gemini.google.com', 'gemini.google.com'), 'gemini');
assert.equal(fam('ia', 'perplexity.ai', 'perplexity.ai'), 'perplexity');
assert.equal(fam('ia', 'copilot.microsoft.com', 'copilot.microsoft.com'), 'copilot');
assert.equal(fam('chat.deepseek.com', 'referido', 'chat.deepseek.com'), 'deepseek');
assert.equal(fam('google', 'organico', 'google.com'), 'google');
assert.equal(fam('google', 'organico', 'com.google.android.googlequicksearchbox'), 'google');
assert.equal(fam('google', 'organico', 'com.google.android.gm'), 'correo');
assert.equal(fam('google', 'anuncio', ''), 'google_ads');
assert.equal(fam('bing', 'organico', 'bing.com'), 'bing');
assert.equal(fam('search.brave.com', 'referido', 'search.brave.com'), 'otros_buscadores');
assert.equal(fam('fb', 'paid', 'm.facebook.com'), 'meta_ads');
assert.equal(fam('ig', 'paid', 'instagram.com'), 'meta_ads');
assert.equal(fam('meta', 'anuncio', 'lm.facebook.com'), 'meta_ads');
assert.equal(fam('ig', 'social', 'l.instagram.com'), 'instagram');
assert.equal(fam('ig-historia-zelda', 'enlace', 'facebook.com'), 'instagram');
assert.equal(fam('facebook', 'referido', 'm.facebook.com'), 'facebook');
assert.equal(fam('yt-short-doom', 'enlace', 'google.com'), 'youtube');
assert.equal(fam('compartir', 'enlace', 'm.facebook.com'), 'compartidos');
assert.equal(fam('amigo-secreto', 'email', 'chatgpt.com'), 'correo');
assert.equal(fam('l.wl.co', 'referido', 'l.wl.co'), 'whatsapp');
assert.equal(fam('directo', 'ninguno', ''), 'directo');
assert.equal(fam('', '', ''), 'directo');
assert.equal(fam('ejemplo.com', 'referido', 'ejemplo.com'), 'otros');
// Fase 2: más asistentes de IA con familia propia
assert.equal(fam('ia', 'grok.com', 'grok.com'), 'grok');
assert.equal(fam('grok', 'enlace', ''), 'grok');
assert.equal(fam('ia', 'chat.deepseek.com', 'chat.deepseek.com'), 'deepseek');
assert.equal(fam('ia', 'meta.ai', 'meta.ai'), 'meta_ai');
assert.equal(fam('ia', 'com.anthropic.claude', 'com.anthropic.claude'), 'claude');
assert.equal(fam('ia', 'chat.mistral.ai', 'chat.mistral.ai'), 'otras_ia');
assert.equal(fam('x.com', 'referido', 'x.com'), 'otras_redes');
assert.equal(O.refLabel('com.openai.chatgpt'), 'App de ChatGPT (Android)');
const agr = O.agrupar([
  { fuente: 'chatgpt', medio: 'referido', ref: '', sesiones: 5, intencion: 1 },
  { fuente: 'chatgpt.com', medio: 'enlace', ref: '', sesiones: 3 },
  { fuente: 'ia', medio: 'claude.ai', ref: 'claude.ai', sesiones: 2 },
  { fuente: 'directo', medio: 'ninguno', ref: '', sesiones: 10 },
]);
assert.equal(agr.familias[0].familia, 'directo');
assert.equal(agr.familias.find((f) => f.familia === 'chatgpt').sesiones, 8);
assert.equal(agr.canales.find((c) => c.k === 'ia').sesiones, 10);

// ---------- Datos sintéticos ----------
const azar = (() => { let s = 20261202; return () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
const elegir = (pares) => { const tot = pares.reduce((a, p) => a + p[1], 0); let x = azar() * tot; for (const p of pares) { x -= p[1]; if (x <= 0) return p[0]; } return pares[0][0]; };
const ORIGENES = [
  [['directo', 'ninguno', ''], 34], [['google', 'organico', 'google.com'], 16], [['google', 'organico', 'com.google.android.googlequicksearchbox'], 2],
  [['chatgpt', 'referido', ''], 8], [['chatgpt', 'referido', 'com.openai.chatgpt'], 1], [['chatgpt_ads', 'cpc', ''], 2],
  [['fb', 'paid', 'm.facebook.com'], 9], [['ig', 'paid', 'instagram.com'], 5], [['meta', 'anuncio', 'm.facebook.com'], 2],
  [['ig', 'social', 'l.instagram.com'], 5], [['ig-historia-navidad', 'enlace', 'l.instagram.com'], 1.5], [['facebook', 'referido', 'm.facebook.com'], 1.5],
  [['compartir', 'enlace', 'm.facebook.com'], 2], [['compartir', 'enlace', ''], 1.5], [['bing', 'organico', 'bing.com'], 1.2],
  [['ia', 'gemini.google.com', 'gemini.google.com'], 0.6], [['ia', 'claude.ai', 'claude.ai'], 0.4], [['ia', 'perplexity.ai', 'perplexity.ai'], 0.3],
  [['tiktok', 'referido', 'tiktok.com'], 1], [['l.wl.co', 'referido', 'l.wl.co'], 0.8], [['amigo-secreto', 'email', 'com.google.android.gm'], 0.6],
  [['yahoo', 'organico', 'pe.search.yahoo.com'], 0.3], [['yt-short-navidad', 'enlace', ''], 0.4],
];
const productos = JSON.parse(leer('data/products.json')).map((p) => p.id);
const destacados = productos.slice(0, 40);
const zipf = () => destacados[Math.min(destacados.length - 1, Math.floor(Math.pow(azar(), 2.2) * destacados.length))];
const LANDINGS = [['/', 60], ['/?categoria=saint-seiya', 8], ['/categoria/dragon-ball', 4], ['/polos/', 3]];
const BOTONES = [['flotante', 5], ['ficha', 2], ['producto', 3], ['ofertas', 1], ['menu', 1], ['pie', 1]];
const BUSQUEDAS = ['goku', 'saint seiya', 'mascara', 'zelda', 'harry potter', 'maceta', 'llavero'];
const CATEGORIAS = ['saint-seiya', 'harry-potter', 'marvel-dc', 'macetas', 'series-y-peliculas'];

const ahora = Date.now();
const hoyLima = new Date(ahora - 5 * 3600e3).toISOString().slice(0, 10);
const inicioLima = (f) => new Date(`${f}T00:00:00-05:00`).getTime();
const dia = 86400e3;
const filas = [];
let sesion = 0;
const crearSesion = (t0) => {
  sesion += 1;
  const sid = `sint-ses-${String(sesion).padStart(5, '0')}`;
  const vid = `sint-vis-${String(Math.floor(sesion * 0.83)).padStart(5, '0')}`;
  const [fuente, medio, ref] = elegir(ORIGENES);
  const pagado = /paid|anuncio|cpc/.test(medio);
  const humano = azar() < (pagado ? 0.55 : 0.85);
  const pais = azar() < 0.9 ? 'PE' : elegir([['US', 3], ['CL', 2], ['MX', 2], ['AR', 1]]);
  const region = pais === 'PE' ? elegir([['Lima Province', 6], ['Arequipa', 1], ['La Libertad', 1], ['Piura', 1]]) : null;
  let landing = elegir(LANDINGS);
  const base = { vid, sid, host: 'boomart.pe', fuente, medio, ref: ref || null, campana: null, dispositivo: elegir([['movil', 8], ['pc', 2.5], ['tablet', 0.3]]), tz: pais === 'PE' ? 'America/Lima' : 'America/New_York', pais, region, ciudad: region === 'Lima Province' ? 'Lima' : null, humano, nuevo: azar() < 0.7 };
  let t = t0;
  let pv = `pv${sesion}a`;
  const ev = (tipo, extra) => { t += 1000 + Math.floor(azar() * 40000); filas.push({ ...base, landing, pagina: extra && extra.pagina || '/', pv, tipo, creado: new Date(t).toISOString(), producto: null, boton: null, origen: null, valor: null, cantidad: null, seg: null, scroll: null, extra: null, ...extra }); };
  const directoProducto = azar() < 0.25 && fuente !== 'directo';
  if (directoProducto) landing = `/producto/${zipf()}`;
  ev('visita', { pagina: landing.startsWith('/producto/') ? landing : '/' });
  if (!humano) return;
  const sesSeg = Math.floor(Math.pow(azar(), 1.6) * 260) + 3;
  ev('tiempo', { seg: Math.min(sesSeg, 30), scroll: Math.floor(azar() * 70), pagina: landing.startsWith('/producto/') ? landing : '/' });
  if (landing.startsWith('/producto/')) {
    const p = landing.split('/')[2];
    ev('ver_producto', { producto: p, origen: 'pagina', pagina: landing });
    ev('tiempo', { seg: sesSeg, scroll: 30 + Math.floor(azar() * 70), pagina: landing });
  }
  if (azar() < 0.25) ev('filtrar', { extra: { categoria: CATEGORIAS[Math.floor(azar() * CATEGORIAS.length)] } });
  if (azar() < 0.06) ev('buscar', { extra: { q: BUSQUEDAS[Math.floor(Math.pow(azar(), 1.8) * BUSQUEDAS.length)] } });
  const nVer = azar() < 0.5 ? Math.floor(azar() * 4) : 0;
  const vistos = [];
  for (let i = 0; i < nVer; i += 1) {
    const p = zipf(); vistos.push(p);
    if (azar() < 0.5) { ev('ver_producto', { producto: p, origen: 'tienda' }); ev('tiempo', { producto: p, origen: 'ficha', seg: 4 + Math.floor(azar() * 80) }); }
    else { pv = `pv${sesion}${i}`; ev('ver_producto', { producto: p, origen: 'pagina', pagina: `/producto/${p}` }); ev('tiempo', { seg: 10 + Math.floor(azar() * 150), scroll: Math.floor(azar() * 100), pagina: `/producto/${p}` }); }
  }
  if (vistos.length && azar() < 0.12) ev('compartir', { producto: vistos[0] });
  if (vistos.length && azar() < (/chatgpt|google/.test(fuente) ? 0.16 : 0.08)) {
    ev('agregar_carrito', { producto: vistos[0], cantidad: 1, valor: 80 });
    ev('abrir_carrito', {});
    if (azar() < 0.6) {
      ev('iniciar_compra', { valor: 80, cantidad: 1 });
      if (azar() < 0.55) ev('pedido_whatsapp', { valor: 80, cantidad: 1, extra: { pedido: `W-SINT${sesion}`, metodo: 'yape', items: [{ id: vistos[0], cantidad: 1 }] } });
    }
  }
  if (azar() < 0.07) ev('clic_whatsapp', { boton: elegir(BOTONES), producto: vistos.length && azar() < 0.5 ? vistos[0] : null });
  // Clics antiguos sin botón reconocido en una página propia (se reparten por página).
  if (azar() < 0.02) ev('clic_whatsapp', { boton: 'otro', pagina: '/impresion-3d-personalizada/' });
};
// Sesiones de Amigo secreto: invitaciones a amigos (wa.me/?text=, antes boton 'otro').
// No son consultas: no deben contar como clic a WhatsApp ni como recorrido.
const crearAmigo = (t0, conConsulta) => {
  sesion += 1;
  const sid = `sint-amigo-${String(sesion).padStart(5, '0')}`;
  const base = { vid: `sint-vis-amigo-${sesion}`, sid, host: 'boomart.pe', fuente: 'directo', medio: 'ninguno', ref: null, campana: null, dispositivo: 'movil', tz: 'America/Lima', pais: 'PE', region: 'Lima Province', ciudad: 'Lima', humano: true, nuevo: true, landing: '/amigo-secreto/', pagina: '/amigo-secreto/', pv: `pv-amigo-${sesion}` };
  let t = t0;
  const ev = (tipo, extra) => { t += 5000; filas.push({ ...base, tipo, creado: new Date(t).toISOString(), producto: null, boton: null, origen: null, valor: null, cantidad: null, seg: null, scroll: null, extra: null, ...extra }); };
  ev('visita');
  ev('tiempo', { seg: 60, scroll: 80 });
  for (let i = 0; i < 4; i += 1) ev('clic_whatsapp', { boton: 'otro' });
  if (conConsulta) ev('clic_whatsapp', { boton: 'amigo_secreto' });
};
const sidsAmigoSolo = [];
for (let i = 0; i < 10; i += 1) {
  const t0 = ahora - (i + 1) * 3600e3;
  crearAmigo(t0, i < 2);
  if (i >= 2) sidsAmigoSolo.push(`sint-amigo-${String(sesion).padStart(5, '0')}`);
}
const horaPeso = (h) => (h < 7 ? 0.25 : h < 12 ? 0.8 : h < 18 ? 1 : h < 23 ? 1.6 : 0.7);
for (let d = 13; d >= 0; d -= 1) {
  const inicio = inicioLima(hoyLima) - d * dia;
  const cuantas = 70 + Math.floor(azar() * 50) + (d < 7 ? 15 : 0);
  for (let i = 0; i < cuantas; i += 1) {
    const h = elegir(Array.from({ length: 24 }, (_, k) => [k, horaPeso(k)]));
    const t0 = inicio + h * 3600e3 + Math.floor(azar() * 3600e3);
    if (t0 < ahora - 60e3) crearSesion(t0);
  }
}

(async () => {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth; create function auth.jwt() returns jsonb language sql as $$select jsonb_build_object('email',current_setting('test.email',true))$$;`);
  for (const f of ['supabase/schema_analitica.sql', 'supabase/schema_analitica_panel.sql', 'supabase/schema_analitica_entradas.sql',
    'supabase/schema_analitica_geo.sql', 'supabase/schema_analitica_polos.sql', 'supabase/migrations/202610240001_panel_recorridos.sql',
    'supabase/migrations/202611120001_panel_visitas_chatgpt.sql', 'supabase/migrations/202612020001_panel_detalle.sql',
    'supabase/migrations/202612030001_panel_fase2.sql']) {
    await db.exec(leer(f));
  }
  await db.query(`insert into public.web_eventos (vid,sid,host,landing,pagina,pv,tipo,creado,producto,boton,origen,valor,cantidad,seg,scroll,extra,fuente,medio,campana,ref,dispositivo,tz,pais,region,ciudad,humano,nuevo)
    select vid,sid,host,landing,pagina,pv,tipo,creado,producto,boton,origen,valor,cantidad,seg,scroll,extra,fuente,medio,campana,ref,dispositivo,tz,pais,region,ciudad,humano,nuevo
    from jsonb_to_recordset($1::jsonb) as x(vid text,sid text,host text,landing text,pagina text,pv text,tipo text,creado timestamptz,producto text,boton text,origen text,valor numeric,cantidad int,seg int,scroll int,extra jsonb,fuente text,medio text,campana text,ref text,dispositivo text,tz text,pais text,region text,ciudad text,humano boolean,nuevo boolean)`, [JSON.stringify(filas)]);

  const iso = (ms) => new Date(ms).toISOString();
  const cur = [iso(inicioLima(hoyLima) - 6 * dia), iso(inicioLima(hoyLima) + dia)];
  const prev = [iso(inicioLima(hoyLima) - 13 * dia), iso(ahora - 7 * dia)];
  const q = async (sql, params) => (await db.query(sql, params)).rows[0].data;

  // Permisos
  await db.exec("set test.email='otro@example.invalid'");
  await assert.rejects(db.query('select public.panel_detalle($1,$2) data', cur), /No autorizado/);
  let r = await db.query("select has_function_privilege('anon','public.panel_detalle(timestamptz,timestamptz,boolean)','EXECUTE') ok");
  assert.equal(r.rows[0].ok, false);
  r = await db.query("select has_function_privilege('authenticated','public.panel_detalle(timestamptz,timestamptz,boolean)','EXECUTE') ok");
  assert.equal(r.rows[0].ok, true);
  await db.exec("set test.email='boomart.3d@gmail.com'");
  await assert.rejects(db.query('select public.panel_detalle($2,$1) data', cur), /Rango de fechas invalido/);
  await assert.rejects(db.query('select public.panel_detalle(null,$1) data', [cur[1]]), /Rango de fechas invalido/);

  // Coherencia con panel_resumen (mismo criterio de sesión y de Perú)
  for (const soloPeru of [true, false]) {
    const res = await q('select public.panel_resumen($1,$2,$3) data', [...cur, soloPeru]);
    const det = await q('select public.panel_detalle($1,$2,$3) data', [...cur, soloPeru]);
    const suma = (arr, k) => arr.reduce((a, x) => a + Number(x[k] || 0), 0);
    assert.equal(suma(det.origenes, 'sesiones'), res.kpi.sesiones, 'orígenes suman las visitas');
    assert.equal(suma(det.origenes, 'intencion'), res.clases.intencion || 0, 'intención cuadra');
    assert.equal(suma(det.origen_entradas, 'sesiones'), res.kpi.sesiones, 'entradas suman las visitas');
    assert.equal(suma(det.dia_hora, 'sesiones'), res.kpi.sesiones, 'mapa día y hora suma las visitas');
    const top = res.productos[0];
    const igual = det.productos.find((p) => p.producto === top.producto);
    assert.equal(igual.vistas, top.vistas, 'vistas por producto cuadran');
    assert.equal(igual.agregados, top.agregados, 'carrito por producto cuadra');
    assert.ok(det.productos.some((p) => p.seg_promedio > 0 && p.vistas_medidas > 0), 'hay tiempo por producto');
    assert.ok(det.productos.some((p) => p.en_pedido > 0), 'hay productos en pedidos');
    assert.ok(det.paginas.length > 0 && det.acciones.length > 0);
    const agrupado = O.agrupar(det.origenes);
    assert.equal(agrupado.familias.reduce((a, f) => a + f.sesiones, 0), res.kpi.sesiones);
    assert.ok(agrupado.familias.some((f) => f.familia === 'claude'));
    if (soloPeru) assert.ok(res.kpi.sesiones < (await q('select public.panel_resumen($1,$2,false) data', cur)).kpi.sesiones);
  }

  // Fase 2: Amigo secreto, botones por página y tiempo en la ficha
  {
    const res = await q('select public.panel_resumen($1,$2,false) data', cur);
    const det = await q('select public.panel_detalle($1,$2,false) data', cur);
    const validas = (await db.query(`select count(distinct sid)::int n from public.web_eventos where creado >= $1 and creado < $2
      and tipo = 'clic_whatsapp' and not (coalesce(boton,'otro') = 'otro' and pagina like '/amigo-secreto%')`, cur)).rows[0].n;
    const todas = (await db.query("select count(distinct sid)::int n from public.web_eventos where creado >= $1 and creado < $2 and tipo = 'clic_whatsapp'", cur)).rows[0].n;
    assert.ok(todas > validas, 'hay invitaciones de Amigo secreto en los datos de prueba');
    assert.equal(res.embudo.wa_clic, validas, 'las invitaciones de Amigo secreto no cuentan como clic a WhatsApp');
    const botones = Object.fromEntries(det.whatsapp.map((w) => [w.boton, w]));
    assert.ok(botones.personalizada, 'los clics antiguos sin botón se reparten por página');
    assert.equal(botones.amigo_secreto.sesiones, 2, 'solo cuentan las consultas reales desde Amigo secreto');
    assert.ok(!botones.otro, 'no quedan clics sin clasificar');
    const resBot = Object.fromEntries(res.whatsapp_botones.map((w) => [w.boton, w.clics]));
    assert.ok(resBot.personalizada && !resBot.otro, 'panel_resumen usa los mismos nombres de botón');
    const rec = await q('select public.panel_recorridos($1,$2,false) data', cur);
    assert.ok(!rec.some((x) => sidsAmigoSolo.includes(x.sid)), 'las invitaciones no aparecen como pedidos o recorridos');
    assert.ok(rec.some((x) => x.sid.startsWith('sint-amigo-')), 'la consulta real desde Amigo secreto sí aparece');
    const solo = await q('select public.panel_recorridos($1,$2,false,$3) data', [...cur, sidsAmigoSolo[0]]);
    assert.deepEqual(solo, [], 'el detalle de una sesión solo con invitaciones queda vacío');
    assert.ok(det.productos.some((p) => p.seg_ficha > 0 && p.fichas_medidas > 0), 'hay tiempo con la ficha abierta');
    const prodFicha = det.productos.find((p) => p.fichas_medidas > 0);
    const resProd = res.productos.find((p) => p.producto === prodFicha.producto);
    if (resProd) assert.equal(resProd.vistas, prodFicha.vistas, 'la ficha no altera las vistas del producto');
  }

  // Datos para la vista previa local (opcional)
  if (process.env.DEMO_OUT) {
    const demo = {
      generado: new Date().toISOString(),
      corte: cur[0],
      actual: {
        panel_resumen: await q('select public.panel_resumen($1,$2,true) data', cur),
        panel_entradas: await q('select public.panel_entradas($1,$2,true) data', cur),
        panel_detalle: await q('select public.panel_detalle($1,$2,true) data', cur),
        panel_recorridos: await q('select public.panel_recorridos($1,$2,true) data', cur),
        panel_visitas_chatgpt: await q('select public.panel_visitas_chatgpt($1,$2,true) data', cur),
        panel_polos_gustan: [],
      },
      anterior: {
        panel_resumen: await q('select public.panel_resumen($1,$2,true) data', prev),
        panel_detalle: await q('select public.panel_detalle($1,$2,true) data', prev),
      },
    };
    const sesionDetalle = {};
    for (const s of demo.actual.panel_recorridos.slice(0, 15)) {
      sesionDetalle[s.sid] = await q('select public.panel_recorridos($1,$2,true,$3) data', [...cur, s.sid]);
    }
    demo.recorridos_sesion = sesionDetalle;
    fs.writeFileSync(process.env.DEMO_OUT, `window.BOOMART_PANEL_DATOS_DEMO = ${JSON.stringify(demo)};\n`);
    console.log(`Datos sintéticos de vista previa escritos en ${process.env.DEMO_OUT}`);
  }

  // El tiempo de la ficha no se suma al tiempo de página (se compara quitándolo).
  {
    const antes = await q('select public.panel_resumen($1,$2,false) data', cur);
    const entAntes = await q('select public.panel_entradas($1,$2,false) data', cur);
    await db.exec("delete from public.web_eventos where origen = 'ficha'");
    const despues = await q('select public.panel_resumen($1,$2,false) data', cur);
    const entDespues = await q('select public.panel_entradas($1,$2,false) data', cur);
    assert.deepEqual(despues.tiempo, antes.tiempo, 'reparto de tiempo igual con o sin ficha');
    assert.equal(despues.kpi.seg_promedio, antes.kpi.seg_promedio, 'tiempo promedio igual con o sin ficha');
    assert.deepEqual(entDespues, entAntes, 'entradas iguales con o sin ficha');
  }

  await db.close();
  console.log(`OK: ${filas.length} eventos sintéticos · orígenes (incl. Grok, DeepSeek, Meta AI) · permisos · rango · coherencia con panel_resumen · tiempo por producto y en la ficha · Amigo secreto excluido · botones de WhatsApp por página · pedidos.`);
})().catch((e) => { console.error(e); process.exitCode = 1; });
