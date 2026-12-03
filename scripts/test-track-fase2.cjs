// Medidor src/track.js (Fase 2 del panel): tiempo con la ficha abierta, clics de
// WhatsApp (invitaciones descartadas, botones con nombre) y asistentes de IA.
// Navegador simulado en memoria; no envía nada a internet.
//   node scripts/test-track-fase2.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const codigo = fs.readFileSync(path.join(__dirname, '..', 'src', 'track.js'), 'utf8');

const cargar = ({ pathname = '/', referrer = '', search = '' } = {}) => {
  const enviados = [];
  const winL = {}; const docL = {}; const dlgL = {};
  const intervalos = [];
  const almacen = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  const document = {
    referrer, visibilityState: 'visible',
    documentElement: { scrollHeight: 2000 },
    head: { appendChild() {} },
    createElement: () => ({}),
    getElementsByTagName: () => [],
    querySelector: () => null,
    getElementById: (id) => (id === 'productModal' ? { dataset: {}, addEventListener: (n, f) => { dlgL[n] = f; } } : null),
    addEventListener: (n, f) => { (docL[n] = docL[n] || []).push(f); },
  };
  const window = {
    location: { hostname: 'boomart.pe', pathname, search },
    addEventListener: (n, f) => { (winL[n] = winL[n] || []).push(f); },
    localStorage: almacen(), sessionStorage: almacen(),
    crypto: { getRandomValues: (a) => { for (let i = 0; i < a.length; i += 1) a[i] = (i * 37 + 11) % 256; return a; } },
    performance: { getEntriesByType: () => [] },
    matchMedia: () => ({ matches: true }), innerWidth: 390, innerHeight: 800, scrollY: 0,
  };
  window.fbq = () => {}; // evita cargar el píxel de Meta
  class Blob { constructor(partes) { this.texto = partes.join(''); } }
  const contexto = {
    window, document, Blob, URL, URLSearchParams, Intl, JSON, Math, Date, String, Number, Array, Object, Uint8Array, Boolean, encodeURIComponent,
    navigator: { language: 'es-PE', webdriver: false, sendBeacon: (_u, b) => { enviados.push(JSON.parse(b.texto)); return true; } },
    setInterval: (f) => { intervalos.push(f); return intervalos.length; },
    setTimeout: () => 0, clearTimeout: () => {}, console,
  };
  vm.runInNewContext(codigo, contexto);
  const T = window.BoomartTrack;
  const tocar = () => (winL.pointerdown || []).forEach((f) => f({ isTrusted: true }));
  const segundos = (n) => { for (let i = 0; i < n; i += 1) { tocar(); intervalos.forEach((f) => f()); } };
  const clic = (href, extra = {}) => {
    const a = { getAttribute: () => href, dataset: extra.dataset || {}, id: extra.id || '', closest: (s) => (extra.dentro && extra.dentro.split(',').some((x) => s.includes(x.trim())) ? {} : null) };
    const target = { closest: (s) => (s === 'a[href]' ? a : null) };
    (docL.click || []).forEach((f) => f({ target }));
  };
  const eventos = () => { T.flush(); return enviados.flatMap((b) => b.evs.map((e) => ({ ...e, fu: b.fu, me: b.me }))); };
  const ocultar = (oculto) => { document.visibilityState = oculto ? 'hidden' : 'visible'; (docL.visibilitychange || []).forEach((f) => f()); };
  return { T, segundos, clic, eventos, dlgL, ocultar };
};

// ---------- Tiempo con la ficha abierta ----------
{
  const s = cargar();
  s.segundos(5);
  s.T.event('ver_producto', { p: 'prod-a', o: 'tienda' });
  s.segundos(7);
  assert.equal(typeof s.dlgL.close, 'function', 'escucha el cierre de la ficha');
  s.dlgL.close();
  let fichas = s.eventos().filter((e) => e.t === 'tiempo' && e.o === 'ficha');
  assert.equal(fichas.length, 1);
  assert.equal(fichas[0].p, 'prod-a');
  assert.equal(fichas[0].s, 7, 'cuenta solo el tiempo con la ficha abierta');

  // Ocultar la pestaña manda el tramo y sigue midiendo al volver.
  s.T.event('ver_producto', { p: 'prod-b', o: 'tienda' });
  s.segundos(3);
  s.ocultar(true);
  s.ocultar(false);
  s.segundos(2);
  s.dlgL.close();
  fichas = s.eventos().filter((e) => e.t === 'tiempo' && e.o === 'ficha' && e.p === 'prod-b');
  assert.deepEqual(fichas.map((e) => e.s), [3, 2], 'tramos sumables por visita');

  // Abrir otro producto cierra el anterior; una ficha cerrada no vuelve a contar.
  s.T.event('ver_producto', { p: 'prod-c', o: 'tienda' });
  s.segundos(4);
  s.T.event('ver_producto', { p: 'prod-d', o: 'tienda' });
  s.segundos(1);
  s.dlgL.close();
  s.dlgL.close();
  fichas = s.eventos().filter((e) => e.t === 'tiempo' && e.o === 'ficha');
  assert.equal(fichas.find((e) => e.p === 'prod-c').s, 4);
  assert.equal(fichas.filter((e) => e.p === 'prod-d').length, 1);
  // Las vistas desde la página propia no abren ficha.
  s.T.event('ver_producto', { p: 'prod-e', o: 'pagina' });
  s.segundos(3);
  s.dlgL.close();
  assert.ok(!s.eventos().some((e) => e.o === 'ficha' && e.p === 'prod-e'));
  // El tiempo de página sigue sin producto.
  assert.ok(s.eventos().filter((e) => e.t === 'tiempo' && !e.o).every((e) => !e.p));
}

// ---------- Clics de WhatsApp ----------
{
  const s = cargar({ pathname: '/amigo-secreto/' });
  s.clic('https://wa.me/?text=Te%20toc%C3%B3%20Ana');
  s.clic('https://api.whatsapp.com/send?text=hola');
  let wa = s.eventos().filter((e) => e.t === 'clic_whatsapp');
  assert.equal(wa.length, 0, 'las invitaciones a amigos no se registran');
  s.clic('https://wa.me/51925666542?text=Hola%20BoomArt');
  wa = s.eventos().filter((e) => e.t === 'clic_whatsapp');
  assert.equal(wa.length, 1);
  assert.equal(wa[0].b, 'amigo_secreto', 'la consulta a BoomArt desde Amigo secreto sí cuenta');
}
{
  const s = cargar({ pathname: '/impresion-3d-personalizada/' });
  s.clic('https://wa.me/51925666542?text=cotizar');
  assert.equal(s.eventos().find((e) => e.t === 'clic_whatsapp').b, 'personalizada');
}
{
  const s = cargar({ pathname: '/' });
  s.clic('https://wa.me/51925666542', { dataset: { wa: 'hero' } });
  s.clic('https://wa.me/51925666542?text=x', { dentro: '.shopping-assistant' });
  s.clic('https://wa.me/51925666542?text=y', { id: 'reopenWhatsapp' });
  s.clic('https://wa.me/message/G6YVVQO4AUR3A1', { dentro: '.ba-wa' });
  s.clic('https://wa.me/51925666542?text=z');
  const b = s.eventos().filter((e) => e.t === 'clic_whatsapp').map((e) => e.b);
  assert.deepEqual(b, ['hero', 'asistente', 'pedido_reabrir', 'flotante', 'otro']);
}

// ---------- Asistentes de IA por su dominio o app ----------
for (const [referrer, me] of [
  ['https://grok.com/', 'grok.com'], ['https://chat.deepseek.com/', 'chat.deepseek.com'], ['https://www.meta.ai/', 'meta.ai'],
  ['android-app://com.anthropic.claude/', 'com.anthropic.claude'], ['https://claude.ai/', 'claude.ai'], ['https://www.perplexity.ai/', 'perplexity.ai'],
]) {
  const s = cargar({ referrer });
  const v = s.eventos().find((e) => e.t === 'visita');
  assert.equal(v.fu, 'ia', referrer);
  assert.equal(v.me, me, referrer);
}
{
  const s = cargar({ referrer: 'android-app://com.openai.chatgpt/' });
  assert.equal(s.eventos().find((e) => e.t === 'visita').fu, 'chatgpt');
}

console.log('OK: tiempo con la ficha abierta (tramos, cambio de producto, sin duplicar) · invitaciones de WhatsApp descartadas · botones con nombre · IA por dominio y app.');
