# Panel de visitas v2 — 02/12/2026 · Claude Code

Estado: **LOCAL, rama `panel/visitas-v2`. No publicado, migración NO aplicada.**
Pedido y aprobación de la Fase 1 por Adrián en el chat (02/12/2026).

## Qué cambia
- `panel/index.html` reestructurado en pestañas: Resumen, De dónde vienen,
  Productos, Qué hacen, Quiénes y cuándo, Carritos y pedidos, Cómo se mide.
  Tema cálido Galería de Autor (sin fondos negros), Barlow Condensed + Inter.
- `panel/panel.js`: lógica nueva. Resumen automático «Lo más importante»
  (tráfico, origen, IA, calidad, rebote, productos, ventas, horario, búsquedas,
  equipo); indicadores con cambio contra el período anterior de igual duración
  (si incluye hoy, hasta la misma hora). Período por defecto: 7 días.
- `panel/origenes.js`: agrupa fuente/medio/campaña/dominio en familias
  (ChatGPT, Claude, Gemini, Perplexity, Copilot, otras IA, Google, Bing, otros
  buscadores, Instagram, Facebook, TikTok, YouTube, anuncios de Meta, ChatGPT
  Ads, Google Ads, WhatsApp, correo, enlaces compartidos, directo) y canales.
  Solo etiqueta en el navegador; no cambia la medición.
- `panel/panel.css`: estilos. Paleta de canales validada con el validador de
  dataviz (adyacentes CVD ≥ 9,1; tres tonos bajo 3:1 → siempre con nombre y cifra).
- Se conservan `recorridos.js`, `visitas-chatgpt.js` y `polos-gustan.js` sin
  cambios (se cargan al abrir su pestaña).
- `supabase/migrations/202612020001_panel_detalle.sql`: función nueva de
  **solo lectura** `panel_detalle` (orígenes con dominio, entradas por origen,
  productos con tiempo en su página y pedidos, páginas con tiempo y
  desplazamiento, acciones, día × hora). Mismo criterio de sesión, Perú y clase
  que `panel_resumen`. Solo administrador; anon sin EXECUTE.
  Rollback: `drop function public.panel_detalle(timestamptz, timestamptz, boolean);`

Sin `panel_detalle` el panel funciona igual con `panel_resumen`/`panel_entradas`
y muestra un aviso (probado). Se puede publicar la web antes o después de la
migración.

## Límites conocidos (Fase 2, sin hacer)
- Tiempo por producto solo en `/producto/…`; en la ventana de la tienda no se mide.
- 277 clics de WhatsApp «otro» sin clasificar (botón sin selector conocido).
- Claude y varias apps no envían referencia: caen en «Directo».
- Los navegadores solo dan el dominio de procedencia, nunca la URL completa
  ni lo buscado en Google.

## Validación
- `node scripts/test-panel-detalle.cjs`: PGlite en memoria, 5 143 eventos
  sintéticos; clasificación de orígenes, permisos, rango inválido, coherencia
  exacta con `panel_resumen` (Perú y mundo), tiempo por producto, pedidos. OK.
- `node scripts/test-panel-recorridos.cjs`: OK (regresión).
- Sintaxis JS y `git diff --check` OK.
- Vista previa local con datos sintéticos (no versionada):
  `D:/BOOMART-EQUIPO/tmp/qa-panel-v2/` (`server.mjs`, `demo-sb.js`,
  `datos-demo.js`; `DEMO_OUT=… node scripts/test-panel-detalle.cjs` la regenera).
  Revisadas las 7 pestañas en escritorio y en celular (375 px, sin desborde),
  modo sin `panel_detalle`, consola sin errores.

## Para publicar (requiere visto bueno de Adrián)
1. Aplicar la migración en Supabase (proyecto boomart).
2. Fusionar `panel/visitas-v2` en `main` y hacer push (GitHub Pages publica).
3. Revisar boomart.pe/panel/ con la sesión de Adrián.
