#!/usr/bin/env node
// Acceso visible al Amigo Secreto (pedido de Adrián, 2026-12-01). Inserta en la portada y sus
// copias una franja delgada entre «Por qué comprar» y el catálogo (no tapa productos y se oculta
// al filtrar) y una entrada destacada al inicio del menú «Explorar». Idempotente.
// El parámetro ?desde= permite ver en Analytics de dónde llegan (franja o menú).
// Uso: node scripts/apply-amigo-secreto-acceso.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const paginas = ["index.html", "Halloween/index.html", "saintseiya/index.html"];

const REGALO = `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13"/><path d="M12 8C10.6 4.6 6.5 4.2 6.5 6.4S10 8 12 8Zm0 0c1.4-3.4 5.5-3.8 5.5-1.6S14 8 12 8Z"/></svg>`;

const franja = (eol) => [
  `      <section class="amigo-band-wrap" aria-label="Amigo Secreto gratis">`,
  `        <a class="amigo-band" href="amigo-secreto/?desde=franja">`,
  `          <span class="amigo-band-icon" aria-hidden="true">${REGALO}</span>`,
  `          <span class="amigo-band-text"><span class="amigo-band-tag">Gratis</span><strong>Organiza tu Amigo Secreto</strong><small class="amigo-band-larga">Escribe los nombres, sortea y cada uno recibe a quién le regala por WhatsApp o correo.</small><small class="amigo-band-corta">Gratis · WhatsApp o correo</small></span>`,
  `          <span class="amigo-band-cta"><span class="amigo-band-cta-texto">Organizar ahora</span> <span aria-hidden="true">↗</span></span>`,
  `        </a>`,
  `      </section>`,
  ``,
  ``,
].join(eol);

const menu = (eol) => [
  `<a class="quick-nav-service quick-nav-service-featured quick-nav-amigo" href="amigo-secreto/?desde=menu">`,
  `          <span class="quick-nav-service-icon" aria-hidden="true">🎁</span>`,
  `          <span><strong>Amigo Secreto gratis</strong><small>Sortea y avisa por WhatsApp o correo</small></span>`,
  `        </a>`,
  `        <div class="quick-nav-panel-divider" aria-hidden="true"></div>`,
  `        `,
].join(eol);

let cambiadas = 0;
for (const rel of paginas) {
  const file = path.join(ROOT, rel);
  let html = fs.readFileSync(file, "utf8");
  const antes = html;
  const eol = html.includes("\r\n") ? "\r\n" : "\n";

  if (!html.includes('class="amigo-band-wrap"')) {
    const marca = '      <section class="catalog-section" id="catalogo"';
    if (!html.includes(marca)) throw new Error(`sin catálogo: ${rel}`);
    html = html.replace(marca, franja(eol) + marca);
  }
  if (!html.includes("quick-nav-amigo")) {
    const marca = '<p class="quick-nav-panel-title">Productos</p>';
    if (!html.includes(marca)) throw new Error(`sin menú Explorar: ${rel}`);
    html = html.replace(marca, menu(eol) + marca);
  }
  if (html !== antes) { fs.writeFileSync(file, html); cambiadas++; }
}
console.log(`Amigo Secreto: ${cambiadas} página(s) actualizadas`);
