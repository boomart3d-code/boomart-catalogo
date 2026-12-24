/* Servidor de prueba LOCAL: datos ficticios, RPC en memoria y WhatsApp
   interceptado. No registra clientes/pedidos ni envía correos o eventos reales.
   Uso: node scripts/serve-checkout-test.mjs [puerto] */
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.argv[2] || 8770);
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon" };

const bootstrap = `(() => {
  const scenario = new URL(location.href).searchParams.get('scenario') || 'new';
  let profile = scenario === 'saved' ? {
    full_name:'Cliente de Prueba',phone:'900000001',email:'cliente@example.test',
    document_type:'dni',document_number:'00000001',delivery_method:'pickup',
    local_address:'',local_district:'',local_reference:'',shalom_name:'',shalom_address:'',
    shalom_department:'',shalom_province:'',shalom_district:'',cupon_disponible:true
  } : null;
  let failSave = scenario === 'error', saves = 0, orders = 0, opened = 0, lastOrder = null;
  const premios = (new URL(location.href).searchParams.get('premio') || 'otra_vez,pct10').split(',');
  let ruleta = {estado:'disponible'}, tiradas = 0;
  localStorage.clear(); sessionStorage.clear();
  localStorage.setItem('boomart_cart_v1',JSON.stringify([
    {productId:'castillo-de-hogwarts',variant:null,quantity:1},
    {productId:'templo-aries',variant:'combo',quantity:1}
  ]));
  // Cupón de campaña: ?cupon=CUP-AAAAAAAA (10 %), CUP-VENCEDAA (vencido). No sale ninguna petición real.
  const CUPON = new URL(location.href).searchParams.get('cupon');
  if (CUPON) {
    const real = window.fetch.bind(window);
    window.fetch = async (u, o) => !String(u).includes('campana_cupon_ver') ? real(u, o) : ({ json: async () => ({ok:true,porcentaje:10,vence_en:new Date(Date.now()+72*36e5).toISOString(),estado:CUPON==='CUP-VENCEDAA'?'vencido':'activo'}) });
    addEventListener('DOMContentLoaded',() => { const s=document.createElement('script'); s.src='/src/cupon.js'; document.head.appendChild(s); });
  }
  function status() {
    const el = document.getElementById('checkoutTestStatus');
    if (el) el.textContent = 'PRUEBA LOCAL · Sin conexión real · Guardados: '+saves+' · Pedidos: '+orders+' · WhatsApp interceptados: '+opened;
  }
  addEventListener('DOMContentLoaded',() => {
    const el = document.createElement('aside'); el.id='checkoutTestStatus'; el.setAttribute('role','status');
    el.style.cssText='position:fixed;bottom:0;left:0;right:0;z-index:2147483647;padding:4px;background:#fff;color:#111;font:11px sans-serif;text-align:center';
    document.body.appendChild(el); status();
  });
  window.open = () => { opened++; status(); return {}; };
  const redReal = window.fetch.bind(window);
  window.fetch = async (u, o) => {
    if (!String(u).includes('/rest/v1/rpc/registro_web_pedido_enviar')) return redReal(u, o);
    const args = JSON.parse(o.body);
    orders++; if(profile)profile.cupon_disponible=false; window.__pedido = args.p_pedido; status();
    return { ok:true, json: async () => ({ok:true,codigo:args.p_pedido.codigo}) };
  };
  if (scenario !== 'unavailable') window.supabase = { createClient:() => ({ rpc:async(name,args) => {
    if (name === 'registro_web_perfil') return {data:profile,error:null};
    if (name === 'registro_cliente_guardar') return {data:{draft_ref:'REG-PRUEBA',import_code:args.p_complete?'BA-00000':null,status:'complete'},error:null};
    if (name === 'origen_guardar') { (window.__origenes = window.__origenes || []).push(args); return {data:true,error:null}; }
    if (name === 'registro_web_guardar') {
      if (failSave) { failSave=false; return {data:null,error:{code:'TEST'}}; }
      const nuevo=!profile, d=args.p_data, local=d.delivery_method==='indriver', agency=d.delivery_method==='shalom'||d.delivery_method==='olva';
      profile={...d,local_district:local?d.local_district:'',local_address:local?d.local_address:'',local_reference:local?d.local_reference:'',
        shalom_name:agency?d.shalom_name:'',shalom_address:agency?d.shalom_address:'',shalom_department:agency?d.shalom_department:'',
        shalom_province:agency?d.shalom_province:'',shalom_district:agency?d.shalom_district:'',cupon_disponible:true};
      saves++; status(); return {data:{nuevo,perfil:profile},error:null};
    }
    if (name === 'registro_web_pedido_enviar') { orders++; if(profile)profile.cupon_disponible=false; lastOrder={cupon:args.p_cupon,pedido:args.p_pedido}; window.__ultimoPedido=lastOrder; if(args.p_cupon&&ruleta.estado==='activo')ruleta={...ruleta,estado:'reservado',pedido_codigo:args.p_pedido.codigo}; status(); return {data:{ok:true},error:null}; }
    // Ruleta simulada con cupones NAV (el sorteo real vive en Supabase).
    // ?premio=otra_vez,pct15 fija la secuencia; también: sin_premio, bloqueado, limite,
    // reservado o vencido (cliente que ya tiene un cupón en ese estado).
    const VENCE = '2027-01-01T04:59:59Z';
    if (premios[0] === 'reservado' && ruleta.estado === 'disponible') ruleta = {estado:'reservado',premio:'pct10',porcentaje:10,codigo:'NAV-104233',vence_en:VENCE,pedido_codigo:'W-PR7QA',ultimo:'pct10'};
    if (premios[0] === 'vencido' && ruleta.estado === 'disponible') ruleta = {estado:'vencido',premio:'pct15',porcentaje:15,codigo:'NAV-775120',vence_en:'2026-11-30T04:59:59Z',ultimo:'pct15'};
    if (name === 'campana_cupon_reclamar') {
      if (!profile) return {data:{ok:false,error:'token'},error:null};
      ruleta = {estado:'activo',premio:'pct10',porcentaje:10,codigo:args.p_codigo,vence_en:new Date(Date.now()+72*36e5).toISOString(),ultimo:'',medio:'todos'};
      return {data:{ok:true,porcentaje:10},error:null};
    }
    if (name === 'ruleta_estado') {
      if (!profile) return {data:{ok:false,error:'token'},error:null};
      if (premios[0] === 'bloqueado') return {data:{ok:true,estado:'bloqueado',premio:'',porcentaje:0,codigo:''},error:null};
      if (ruleta.estado !== 'disponible') return {data:{ok:true,...ruleta},error:null};
      return {data:{ok:true,estado:'disponible',premio:'',porcentaje:0,codigo:''},error:null};
    }
    if (name === 'ruleta_girar') {
      if (!profile) return {data:{ok:false,error:'token'},error:null};
      if (premios[0] === 'bloqueado' || premios[0] === 'limite') return {data:{ok:false,error:premios[0]},error:null};
      if (['activo','reservado','sin_premio','vencido'].includes(ruleta.estado)) return {data:{ok:true,repetido:true,...ruleta},error:null};
      const res = premios[Math.min(tiradas, premios.length - 1)]; tiradas++;
      const pct = {pct5:5,pct10:10,pct15:15,pct20:20,pct25:25}[res] || 0;
      ruleta = {estado: res === 'otra_vez' ? 'regiro' : pct ? 'activo' : 'sin_premio', premio: res === 'otra_vez' ? '' : res, porcentaje: pct,
        codigo: pct ? 'NAV-' + String(100000 + Math.floor(Math.random() * 899999)) : '', vence_en: pct ? VENCE : null, ultimo: res, tiradas,
        medio: args.p_medio === 'linea' ? 'linea' : 'manual'};
      return {data:{ok:true,resultado:res,...ruleta},error:null};
    }
    return {data:{ok:true},error:null};
  }}) };
})();`;

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Security-Policy", "default-src 'self' data:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self'; form-action 'none'; frame-src 'none'");
    if (url.pathname === "/__test-bootstrap.js") {
      res.setHeader("Content-Type", "text/javascript; charset=utf-8"); res.end(bootstrap); return;
    }
    const decoded = decodeURIComponent(url.pathname);
    if (decoded.split("/").some(part => part.startsWith("."))) { res.writeHead(403).end(); return; }
    let file = path.resolve(root, "." + decoded);
    if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    if ((await stat(file)).isDirectory()) file = path.join(file, "index.html");
    let content = await readFile(file);
    if (path.extname(file) === ".html") {
      content = content.toString().replace(/<script\b[^>]*src=["']https?:[^"']*["'][^>]*>\s*<\/script>/gi, "")
        .replace(/<script\b[^>]*src=["'][^"']*src\/track\.js[^"']*["'][^>]*>\s*<\/script>/gi, "")
        .replace("<head>", '<head><script src="/__test-bootstrap.js"></script>');
    }
    res.setHeader("Content-Type", (mime[path.extname(file)] || "application/octet-stream") + (/[.](html|js|css|json|svg)$/.test(file) ? "; charset=utf-8" : ""));
    res.end(content);
  } catch { res.writeHead(404).end("Not found"); }
});
server.listen(port, "127.0.0.1", () => console.log(`Prueba aislada: http://127.0.0.1:${port}/ · escenario nuevo, ?scenario=saved, ?scenario=error, ?scenario=unavailable · ruleta: &premio=otra_vez,pct15 | sin_premio | pct20 | bloqueado | limite`));
