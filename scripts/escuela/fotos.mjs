/* Hace la imagen 1200x630 de cada clase (Google, WhatsApp y la propia página) con el tablero real del juego.
   Uso: node scripts/escuela/fotos.mjs <dirección local> <Chrome> <carpeta con puppeteer-core> [parte] [partes] */
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CURSOS } from "./lecciones.mjs";
import banco from "./retos.json" with { type: "json" };
import Nivel from "../../juegos/nivel.js";

const [base, chrome, modulos, parte = 0, partes = 1] = process.argv.slice(2);
const DEST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../assets/juegos/ajedrez/escuela");
const pp = createRequire(path.join(modulos, "x.js"))("puppeteer-core"), espera = (ms) => new Promise((r) => setTimeout(r, ms));
// el paso más claro de cada clase: en las aperturas, la posición final; en las demás, el primero con flechas o con una jugada por hacer
const FINAL = new Set(CURSOS[2].lecciones.slice(1).map((l) => l.s));
const elige = (l) => { if (FINAL.has(l.s)) return l.pasos.length - 1; const i = l.pasos.findIndex((p) => p.fl && p.j); if (i >= 0) return i; const k = l.pasos.findIndex((p) => p.fl); return k >= 0 ? k : Math.max(0, l.pasos.findIndex((p) => p.j)); };
// jugadas que ya se hicieron desde la última posición puesta hasta ese paso
function previas(l, hasta) {
  let a = hasta; while (a > 0 && !l.pasos[a].fen && !l.pasos[a].jugadas) a--;
  const v = [l.pasos[a].jugadas];
  for (let k = a; k <= hasta; k++) { const p = l.pasos[k]; v.push(p.auto); if (k < hasta) v.push(Array.isArray(p.j) ? p.j[0] : "", p.r); }
  return { fen: l.pasos[a].fen, jugadas: v.filter(Boolean).join(" ") };
}
const L = CURSOS.flatMap((c) => c.lecciones.map((l) => ({ s: l.s, titulo: l.h1, curso: c.titulo, l }))).concat([{ s: "escuela", titulo: "Aprende ajedrez gratis con Ron", curso: "33 clases en el tablero", l: CURSOS[0].lecciones[0], portada: true }]).filter((_, i) => i % +partes === +parte);
// la del reto del día: su primera posición, sin flechas que delaten la solución
L.push({ s: "reto", titulo: "Reto de ajedrez del día", curso: "Un mate nuevo cada día", reto: true });
const CSS = `.aj-redondo,.cl-pasos,.aj-chip,.aj-lista,.aj-acciones,.aj-rival,.cl-opciones{display:none!important}
.f-txt{position:absolute;z-index:80;left:38px;top:0;bottom:0;width:352px;display:flex;flex-direction:column;justify-content:center;color:#fff}
.f-txt p{margin:0 0 12px;font:800 21px/1.15 "Barlow Condensed",sans-serif;letter-spacing:.07em;text-transform:uppercase;color:#ffe7a3;text-shadow:0 2px 4px #000}
.f-txt h1{margin:0 0 20px;font:900 45px/1.06 Cinzel,serif;color:#fff;text-wrap:balance;text-shadow:0 3px 0 rgba(0,0,0,.55),0 0 22px #000,0 0 40px #000}
.f-txt b{align-self:flex-start;padding:11px 18px;border-radius:26px;font:900 23px/1 "Barlow Condensed",sans-serif;letter-spacing:.04em;color:#2a1806;background:linear-gradient(180deg,#ffe7a3,#f2c14e 55%,#c98d2a)}
.f-som{position:absolute;z-index:70;inset:0;background:linear-gradient(90deg,rgba(9,6,20,.93),rgba(9,6,20,.72) 30%,rgba(9,6,20,0) 42%)}
.f-ron{position:absolute;z-index:75;right:-14px;bottom:-6px;height:548px;filter:drop-shadow(0 12px 20px rgba(0,0,0,.7))}`;
const n = await pp.launch({ executablePath: chrome, headless: "new", args: ["--mute-audio", "--no-first-run", "--hide-scrollbars"] });
const p = await n.newPage(); await p.setViewport({ width: 1200, height: 630 });
await p.setRequestInterception(true); p.on("request", (r) => (r.url().startsWith(base) || /fonts\.g|^data:|^blob:/.test(r.url()) ? r.continue() : r.abort()));
for (const x of L.filter((x) => !process.env.SOLO || x.s === process.env.SOLO)) {
  const paso = x.reto ? { g: "senala" } : x.portada ? { g: "saluda" } : x.l.pasos[elige(x.l)], antes = x.reto ? { fen: Nivel.retoDe(Nivel.EPOCA, banco).fen } : x.portada ? null : previas(x.l, elige(x.l));
  await p.goto(x.reto ? `${base}/juegos/ajedrez/reto/` : `${base}/juegos/ajedrez/aprender/${x.l.s}/`, { waitUntil: "load" });
  await p.addStyleTag({ content: CSS });
  await p.evaluate(async (o) => {
    document.getElementById("sonido").click(); document.getElementById(o.reto ? "retoEmpieza" : "claseEmpieza").click();
    await new Promise((r) => setTimeout(r, 900));
    const sq = (t) => (+t[1] - 1) * 8 + t.charCodeAt(0) - 97, lista = (t) => (t || "").split(" ").filter(Boolean);
    Mesa.dirige({ vale() {}, hecha() {}, mal() {}, sale() {} });
    await Mesa.pon(o.antes && o.antes.fen, o.antes && o.antes.jugadas, o.lado);
    const st = document.getElementById("stage"), z = document.getElementById("zona"); z.style.transform = "translateX(6px)";
    Mesa.marca({ fl: lista(o.paso.fl).map((f) => [sq(f), sq(f.slice(2))]), ca: lista(o.paso.ca).map(sq), sn: lista(o.paso.sn).map(sq) });
    st.insertAdjacentHTML("beforeend", '<div class="f-som"></div><img class="f-ron" src="' + Rival.retrato(o.paso.g) + '"><div class="f-txt"><p>' + o.curso + "</p><h1>" + o.titulo + "</h1><b>" + (o.reto ? "GRATIS" : "CLASE GRATIS") + " · BOOMART.PE</b></div>");
    await document.fonts.ready; await new Promise((r) => setTimeout(r, 700));
  }, { paso: { fl: paso.fl, ca: paso.ca, sn: paso.sn, g: paso.g }, antes, lado: (x.l && x.l.lado) || "w", reto: !!x.reto, titulo: x.titulo, curso: x.curso });
  await p.screenshot({ path: path.join(DEST, x.s + ".jpg"), type: "jpeg", quality: 82 });
}
await n.close(); console.log(`parte ${parte}: ${L.length} imágenes`);
