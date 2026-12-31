#!/usr/bin/env node
// Agrega (o quita con --quitar) el tema cálido y la capa de temporada (Año Nuevo 2027) en las páginas
// ya generadas: portada y sus copias, fichas y categorías. Inserta antes de </head> y </body> para que
// la cascada sea la misma que se probó. También retira la capa de Navidad anterior.
// Uso: node scripts/apply-tema-temporada.mjs [--quitar]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const quitar = process.argv.includes("--quitar");
const V = { tema: 8, temporada: 3 };
const WORDMARK = `<span class="ba-wordmark" aria-hidden="true" hidden>BOOM<b>ART</b></span>`;

const paginas = ["index.html", "Halloween/index.html", "saintseiya/index.html", "amigo-secreto/index.html"];
for (const dir of ["producto", "categoria"]) {
  for (const sub of fs.readdirSync(path.join(ROOT, dir))) {
    const f = path.join(dir, sub, "index.html");
    if (fs.existsSync(path.join(ROOT, f))) paginas.push(f);
  }
}

let cambiadas = 0;
for (const rel of paginas) {
  const file = path.join(ROOT, rel);
  let html = fs.readFileSync(file, "utf8");
  const antes = html;
  const m = html.match(/href="([^"]*)src\/styles\.css/);
  if (!m) { console.warn("sin styles.css:", rel); continue; }
  const base = m[1];
  const eol = html.includes("\r\n") ? "\r\n" : "\n";
  const tema = `<link rel="stylesheet" href="${base}src/tema-calido.css?v=${V.tema}">`;
  const navCss = `<link rel="stylesheet" href="${base}src/anio-nuevo.css?v=${V.temporada}">`;
  const navJs = `<script src="${base}src/anio-nuevo.js?v=${V.temporada}" defer></script>`;
  // limpiar versiones anteriores para que el script sea repetible
  html = html.replace(/[ \t]*<link rel="stylesheet" href="[^"]*src\/(tema-calido|navidad|anio-nuevo)\.css[^"]*">\r?\n/g, "");
  html = html.replace(/[ \t]*<script src="[^"]*src\/(?:navidad|anio-nuevo)\.js[^"]*" defer><\/script>\r?\n/g, "");
  const cabeza = quitar ? `    ${tema}${eol}` : `    ${tema}${eol}    ${navCss}${eol}`;
  html = html.replace(/([ \t]*)<\/head>/, (s, sp) => `${cabeza}${sp}</head>`);
  if (!quitar) html = html.replace(/([ \t]*)<\/body>/, (s, sp) => `    ${navJs}${eol}${sp}</body>`);
  // Logo tipográfico BOOM / ART junto a cada bomba BA (el tema cálido lo muestra y oculta la bomba)
  html = html.replace(/(<img class="ba-mark" src="[^"]*boomart-icon-asistente\.png[^"]*" alt="">)(?!<span class="ba-wordmark")/g,
    `$1${WORDMARK}`);
  if (html !== antes) { fs.writeFileSync(file, html); cambiadas++; }
}
console.log(`páginas revisadas: ${paginas.length}, modificadas: ${cambiadas}`);
