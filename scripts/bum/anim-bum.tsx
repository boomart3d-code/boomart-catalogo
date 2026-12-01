// Animación en bucle de Bum R1 para la portada (8 s a 15 fps), desde el componente original de la serie.
// Salida: JSON con tramos; cada tramo trae un SVG base y, por cuadro, solo los atributos que cambian.
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "node:fs";
import { ImpresoraRoja } from "D:/CLAUDE CODE/video-tools/boomart-videos/src/personaje/PersonajeRoja";
import { POSES, EXPR, GOLD } from "D:/CLAUDE CODE/video-tools/boomart-videos/src/personaje/ImpresoraPiloto";

const FPS = 15;
const out = process.argv[2];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const suave = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const mezclaPose = (a: number[], b: number[], t: number) => a.map((v, i) => lerp(v, b[i], suave(t))) as [number, number, number, number];
// parpadeo: 1 cerrado, rampa de 3 cuadros
const parpEn = (t: number, momentos: number[]) => Math.max(0, ...momentos.map((m) => { const d = Math.abs(t - m) * FPS; return d < 1 ? 1 : d < 2 ? 0.5 : 0; }));

const base = (o: any) => {
  const expr = o.expr ?? "proud";
  return { uid: "anim", ang: POSES.idle, expr, mira: [0.15, 0.35], boca: 1, parp: 0, lvl: 0.35, hop: 0, shake: 0,
    imprimiendo: true, progreso: 0.1, terminado: false, pieza: "estrella", x: 0, suelo: 0, escala: 1, carrete: GOLD, ...o, e: EXPR[expr] };
};

// Tramo 1: imprime (0 – 6.6 s)
const imprime = (t: number) => {
  let ang = POSES.idle as [number, number, number, number];
  let boca = 1, expr = "proud", mira: [number, number] = [0.12 * Math.sin(t * 1.6), 0.4];
  // saluda 1.5 – 3.1 s: sube el brazo, lo agita y lo baja
  if (t > 1.5 && t < 3.1) {
    const sube = suave((t - 1.5) / 0.3), baja = suave((t - 2.8) / 0.3);
    const ola: [number, number, number, number] = [18, -12, 150, 20 + 22 * Math.sin((t - 1.5) * 14)];
    ang = mezclaPose(mezclaPose(POSES.idle, ola, sube), POSES.idle, baja);
    boca = 2; mira = [0.25, -0.15];
  }
  // señala la impresión 4.2 – 5.6 s
  if (t > 4.2 && t < 5.6) {
    const ida = suave((t - 4.2) / 0.3), vuelta = suave((t - 5.3) / 0.3);
    ang = mezclaPose(mezclaPose(POSES.idle, POSES.senala, ida), POSES.idle, vuelta);
    mira = [-0.1, 0.55]; boca = 2;
  }
  const progreso = lerp(0.06, 1, Math.min(1, t / 6.4));
  return base({ f: t * 30, ang, boca, expr, mira, parp: parpEn(t, [0.9, 3.7, 6.1]), progreso, lvl: 0.35 });
};
// Tramo 2: listo y celebra (6.6 – 8.4 s)
const listo = (t: number) => {
  const u = t - 6.6;
  const arriba = suave(u / 0.25), abajo = suave((u - 1.1) / 0.35);
  const ang = mezclaPose(mezclaPose(POSES.idle, POSES.celebrate, arriba), POSES.idle, abajo);
  const hop = u < 1.1 ? -26 * Math.abs(Math.sin(u * Math.PI * 2.4)) : 0;
  return base({ f: t * 30, ang, boca: 2, expr: "happy", mira: [0, -0.2], parp: parpEn(t, [8.0]), imprimiendo: false, terminado: true, progreso: 1, hop, lvl: 0.5 });
};
const tramos = [
  { nombre: "imprime", desde: 0, hasta: 6.6, estado: imprime },
  { nombre: "listo", desde: 6.6, hasta: 8.4, estado: listo },
];

// --- Tokenizador simple del SVG estático (React sin espacios ni comentarios) ---
type Tok = { tag: string; attrs: [string, string][]; cierre: boolean; texto?: string };
const tokens = (svg: string): Tok[] => {
  const res: Tok[] = [];
  const re = /<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(svg))) {
    if (m[5] !== undefined) { res.push({ tag: "#t", attrs: [], cierre: false, texto: m[5] }); continue; }
    const attrs: [string, string][] = [];
    const ra = /([\w:-]+)="([^"]*)"/g; let a: RegExpExecArray | null;
    while ((a = ra.exec(m[3]))) attrs.push([a[1], a[2]]);
    res.push({ tag: m[2], attrs, cierre: m[1] === "/" });
  }
  return res;
};
const firma = (ts: Tok[]) => ts.map((t) => (t.cierre ? "/" : "") + t.tag + (t.tag === "#t" ? "" : ":" + t.attrs.map((a) => a[0]).join(","))).join("|");
const redondea = (v: string) => v.replace(/-?\d+\.\d{2,}/g, (n) => String(Math.round(parseFloat(n) * 10) / 10));
const render = (s: any) => redondea(renderToStaticMarkup(<ImpresoraRoja s={s} />));

const salida: any = { fps: FPS, viewBox: "", tramos: [] };
// Todos los cuadros del bucle, agrupados en tramos consecutivos con la misma estructura
const todos: string[] = [];
for (const tr of tramos) { const n = Math.round((tr.hasta - tr.desde) * FPS); for (let i = 0; i < n; i++) todos.push(render(tr.estado(tr.desde + i / FPS))); }
const grupos: Tok[][][] = [];
let firmaActual = "";
for (const c of todos) { const t = tokens(c); const fi = firma(t); if (fi !== firmaActual) { grupos.push([]); firmaActual = fi; } grupos[grupos.length - 1].push(t); }
console.log("cuadros:", todos.length, "tramos por estructura:", grupos.map((g) => g.length).join(" + "));
for (const toks of grupos) {
  const f0 = firma(toks[0]);
  const tr = { nombre: "t" + salida.tramos.length };
  // índices de elementos que cambian
  const cambia = new Set<number>();
  toks.forEach((t) => { if (firma(t) !== f0) return; t.forEach((tok, k) => { const b = toks[0][k]; if (tok.texto !== b.texto || tok.attrs.some((a, j) => a[1] !== b.attrs[j][1])) cambia.add(k); }); });
  // SVG base con data-k en los elementos que cambian (para texto: el elemento padre)
  const ids = new Map<number, number>(); let sig = 0;
  const marca = (k: number) => { if (!ids.has(k)) ids.set(k, sig++); return ids.get(k)!; };
  const padreDe = (ts: Tok[], k: number) => { for (let j = k - 1; j >= 0; j--) if (!ts[j].cierre && ts[j].tag !== "#t") return j; return -1; };
  for (const k of cambia) marca(toks[0][k].tag === "#t" ? padreDe(toks[0], k) : k);
  const baseSvg = toks[0].map((t, k) => {
    if (t.tag === "#t") return t.texto;
    if (t.cierre) return `</${t.tag}>`;
    const extra = ids.has(k) ? ` data-k="${ids.get(k)}"` : "";
    return `<${t.tag}${t.attrs.map(([a, v]) => ` ${a}="${v}"`).join("")}${extra}>`;
  }).join("").replace(/<(path|rect|circle|ellipse|line|stop|use|polygon|polyline)([^>]*)><\/\1>/g, "<$1$2/>");
  // cuadros: cambios respecto al cuadro anterior → [id, atributo, valor] (atributo "#" = texto)
  const deltas: any[] = [];
  let previo = toks[0];
  toks.forEach((t, i) => {
    if (firma(t) !== f0) { deltas.push(null); return; }
    const d: any[] = [];
    if (i > 0) t.forEach((tok, k) => {
      const b = previo[k];
      if (tok.tag === "#t") { if (tok.texto !== b.texto) d.push([ids.get(padreDe(t, k)), "#", tok.texto]); return; }
      tok.attrs.forEach(([a, v], j) => { if (v !== b.attrs[j][1]) d.push([ids.get(k), a, v]); });
    });
    deltas.push(d); previo = t;
  });
  salida.tramos.push({ nombre: tr.nombre, base: baseSvg, cuadros: deltas });
}
fs.writeFileSync(out, JSON.stringify(salida));
console.log("bytes:", fs.statSync(out).size);
