// Datos del vendedor y de pago a nombre de Adrian (pedido del 11/12/2026).
// 1. Ningun archivo versionado conserva el nombre, el celular, las cuentas ni el RUC anteriores.
// 2. No queda ningun marcador "[PEGAR ...]" sin completar: mientras quede uno, esta prueba
//    falla a proposito para que la rama no se publique con marcadores visibles.
// 3. Si un QR ya no esta pendiente, su imagen existe.
// Uso: node scripts/test-datos-vendedor.mjs
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const archivos = execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8" })
  .split("\n")
  .filter((f) => /\.(html|js|mjs|ts|json|sql|md|txt|csv|xml)$/i.test(f))
  .filter((f) => !f.startsWith("docs/") && !f.startsWith("supabase/migrations/") && f !== "scripts/test-datos-vendedor.mjs");

const ANTERIORES = [/m[oó]nica/i, /molina escalona/i, /928026092/, /2893430503921/, /00328901343050392163/,
  /19194306650040/, /00219119430665004056/, /15610001596/, /yape-qr\.jpeg|plin-qr\.jpeg/];
const MARCADOR = /\[PEGAR [^\]"\n]*\]/g;

const viejos = [];
const marcadores = [];
for (const f of archivos) {
  const texto = readFileSync(join(root, f), "utf8");
  for (const re of ANTERIORES) if (re.test(texto)) viejos.push(`${f}: ${re}`);
  for (const m of texto.matchAll(MARCADOR)) marcadores.push(`${f}: ${m[0]}`);
}

globalThis.window = {};
await import(new URL("../src/checkout-config.js", import.meta.url));
const qrFaltantes = Object.entries(window.BOOMART_CHECKOUT.paymentMethods)
  .filter(([, m]) => m.type === "qr" && m.available && !m.qrPendiente)
  .filter(([, m]) => !existsSync(join(root, m.qrImage.replace(/^\//, ""))))
  .map(([k, m]) => `${k}: ${m.qrImage}`);

const informe = (titulo, lista) => console.log(`${titulo}: ${lista.length}${lista.length ? "\n  " + [...new Set(lista)].join("\n  ") : ""}`);
informe("Datos anteriores encontrados", viejos);
informe("Marcadores sin completar", marcadores);
informe("QR sin imagen", qrFaltantes);
const qrPendientes = Object.entries(window.BOOMART_CHECKOUT.paymentMethods).filter(([, m]) => m.qrPendiente).map(([k]) => k);
informe("QR marcados como pendientes", qrPendientes);
process.exit(viejos.length || marcadores.length || qrFaltantes.length || qrPendientes.length ? 1 : 0);
