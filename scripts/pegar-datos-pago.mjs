// Pegar los datos que quedaron con marcador "[PEGAR AQUÍ ...]" (RUC, cuentas y CCI), 11/12/2026.
// Pedido de Adrián: que él mismo los escriba en su terminal, uno por uno.
//  - Solo pregunta por los marcadores que todavía existen en los archivos versionados.
//  - Revisa el formato (RUC 10 con su dígito verificador, cuenta y CCI) y, si algo no cuadra, lo vuelve a pedir.
//  - Muestra un resumen y solo escribe si confirmas con "s".
//  - No guarda los datos en ningún otro lugar ni en ningún registro; al final corre la prueba de datos del vendedor.
// Uso (en la carpeta de la rama): node scripts/pegar-datos-pago.mjs
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

const root = join(import.meta.dirname, "..");
const archivos = execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8" })
  .split("\n")
  .filter((f) => /\.(html|js|mjs|ts)$/i.test(f))
  .filter((f) => !f.startsWith("docs/") && !f.startsWith("supabase/migrations/") && !f.startsWith("scripts/"));

const soloDigitos = (v) => v.replace(/[\s-]/g, "");

function rucValido(v) {
  if (!/^10\d{9}$/.test(v)) return "El RUC 10 tiene 11 dígitos y empieza con 10.";
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((s, p, i) => s + p * Number(v[i]), 0);
  let d = 11 - (suma % 11);
  if (d === 10) d = 0;
  if (d === 11) d = 1;
  return d === Number(v[10]) ? "" : "El último dígito del RUC no cuadra (dígito verificador). Revísalo.";
}

// Cada marcador conocido: qué pedir y cómo revisarlo.
const DATOS = {
  "[PEGAR AQUÍ RUC 10]": { nombre: "RUC 10 (11 dígitos)", limpiar: soloDigitos, revisar: rucValido },
  "[PEGAR AQUÍ N.º DE CUENTA BCP]": {
    nombre: "Número de cuenta BCP (13 o 14 dígitos)", limpiar: soloDigitos,
    revisar: (v) => (/^\d{13,14}$/.test(v) ? "" : "La cuenta BCP tiene 13 o 14 dígitos."),
  },
  "[PEGAR AQUÍ CCI BCP]": {
    nombre: "CCI del BCP (20 dígitos, empieza con 002)", limpiar: soloDigitos,
    revisar: (v) => (/^002\d{17}$/.test(v) ? "" : "El CCI del BCP tiene 20 dígitos y empieza con 002."),
  },
  "[PEGAR AQUÍ N.º DE CUENTA INTERBANK]": {
    nombre: "Número de cuenta Interbank (13 dígitos)", limpiar: soloDigitos,
    revisar: (v) => (/^\d{13}$/.test(v) ? "" : "La cuenta Interbank tiene 13 dígitos."),
  },
  "[PEGAR AQUÍ CCI INTERBANK]": {
    nombre: "CCI de Interbank (20 dígitos, empieza con 003)", limpiar: soloDigitos,
    revisar: (v) => (/^003\d{17}$/.test(v) ? "" : "El CCI de Interbank tiene 20 dígitos y empieza con 003."),
  },
};

// El CCI incluye el número de cuenta (sin ceros de relleno): aviso si no se encuentra.
function avisoCuentaCci(cuenta, cci) {
  if (!cuenta || !cci) return "";
  const cola = cuenta.slice(-8);
  return cci.includes(cola) ? "" : "Ojo: no encuentro los últimos 8 dígitos de la cuenta dentro del CCI. Revisa que sean de la misma cuenta.";
}

const encontrados = new Map();
for (const f of archivos) {
  const texto = readFileSync(join(root, f), "utf8");
  for (const m of texto.matchAll(/\[PEGAR [^\]"\n]*\]/g)) {
    if (!encontrados.has(m[0])) encontrados.set(m[0], new Set());
    encontrados.get(m[0]).add(f);
  }
}
if (!encontrados.size) {
  console.log("No queda ningún dato por pegar.");
  process.exit(0);
}

const rl = createInterface({ input: stdin, terminal: false });
const lineas = rl[Symbol.asyncIterator]();
async function preguntar(texto) {
  stdout.write(texto);
  const r = await lineas.next();
  if (!stdin.isTTY) stdout.write("\n");
  return r.done ? "" : r.value;
}
const valores = new Map();
console.log("Datos por pegar (se escriben solo en los archivos de la web de esta rama):\n");
for (const marcador of encontrados.keys()) {
  const dato = DATOS[marcador];
  if (!dato) {
    console.log(`No sé revisar «${marcador}»: lo dejo como está.`);
    continue;
  }
  for (;;) {
    const v = dato.limpiar((await preguntar(`${dato.nombre} (Enter para dejarlo para después): `)).trim());
    if (!v) break;
    const error = dato.revisar(v);
    if (error) { console.log(`  ${error}`); continue; }
    valores.set(marcador, v);
    break;
  }
}
for (const [cuenta, cci] of [["[PEGAR AQUÍ N.º DE CUENTA BCP]", "[PEGAR AQUÍ CCI BCP]"], ["[PEGAR AQUÍ N.º DE CUENTA INTERBANK]", "[PEGAR AQUÍ CCI INTERBANK]"]]) {
  const aviso = avisoCuentaCci(valores.get(cuenta), valores.get(cci));
  if (aviso) console.log(`\n${aviso}`);
}
if (!valores.size) {
  console.log("\nNo escribiste ningún dato. No cambié nada.");
  rl.close();
  process.exit(0);
}

console.log("\nResumen:");
for (const [marcador, v] of valores) console.log(`  ${DATOS[marcador].nombre}: ${v}  (${encontrados.get(marcador).size} archivo/s)`);
const ok = (await preguntar("\n¿Escribo estos datos? (s/n): ")).trim().toLowerCase();
rl.close();
if (ok !== "s") {
  console.log("No cambié nada.");
  process.exit(0);
}

const tocados = new Set();
for (const [marcador, v] of valores) {
  for (const f of encontrados.get(marcador)) {
    const ruta = join(root, f);
    writeFileSync(ruta, readFileSync(ruta, "utf8").split(marcador).join(v));
    tocados.add(f);
  }
}
console.log(`\nListo: ${tocados.size} archivo/s actualizados.\n`);
if (tocados.has("src/checkout-config.js")) console.log("Cambió src/checkout-config.js: recuerda subir su número de versión (?v=) en las páginas antes de publicar.\n");
spawnSync(process.execPath, [join(root, "scripts/test-datos-vendedor.mjs")], { stdio: "inherit" });
