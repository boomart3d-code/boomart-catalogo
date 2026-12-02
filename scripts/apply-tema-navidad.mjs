#!/usr/bin/env node
// Agrega (o quita con --quitar-navidad) el tema cálido y la capa de Navidad en las páginas ya
// generadas: portada y sus copias, fichas de producto y categorías. Inserta antes de </head> y
// </body> para que la cascada sea la misma que se probó (después de los <style> en línea).
// Uso: node scripts/apply-tema-navidad.mjs [--quitar-navidad]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const quitarNavidad = process.argv.includes("--quitar-navidad");
const V = { tema: 8, navidad: 2 };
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
  const navCss = `<link rel="stylesheet" href="${base}src/navidad.css?v=${V.navidad}">`;
  const navJs = `<script src="${base}src/navidad.js?v=${V.navidad}" defer></script>`;
  // limpiar versiones anteriores para que el script sea repetible
  html = html.replace(/[ \t]*<link rel="stylesheet" href="[^"]*src\/(tema-calido|navidad)\.css[^"]*">\r?\n/g, "");
  html = html.replace(/[ \t]*<script src="[^"]*src\/navidad\.js[^"]*" defer><\/script>\r?\n/g, "");
  const cabeza = quitarNavidad ? `    ${tema}${eol}` : `    ${tema}${eol}    ${navCss}${eol}`;
  html = html.replace(/([ \t]*)<\/head>/, (s, sp) => `${cabeza}${sp}</head>`);
  if (!quitarNavidad) html = html.replace(/([ \t]*)<\/body>/, (s, sp) => `    ${navJs}${eol}${sp}</body>`);
  // Logo tipográfico BOOM / ART junto a cada bomba BA (el tema cálido lo muestra y oculta la bomba)
  html = html.replace(/(<img class="ba-mark" src="[^"]*boomart-icon-asistente\.png[^"]*" alt="">)(?!<span class="ba-wordmark")/g,
    `$1${WORDMARK}`);
  if (html !== antes) { fs.writeFileSync(file, html); cambiadas++; }
}
console.log(`páginas revisadas: ${paginas.length}, modificadas: ${cambiadas}`);
