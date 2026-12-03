# Panel de visitas v2 — 02/12/2026 · Claude Code

Estado: **PUBLICADO el 02/12/2026** por Claude Code con autorización de Adrián
(«Publica»). Migración `panel_detalle` aplicada en Supabase (proyecto boomart) y
verificada: anon sin EXECUTE, otra cuenta rechazada (42501), totales de
orígenes y día × hora iguales a `panel_resumen` (7 días). Frontend en `main`.

## Versión visual e interactiva (pedido de Adrián, 02/12/2026)
Adrián pidió menos texto y más gráficos, y poder interactuar. Se rehízo
`panel.js`/`panel.css`: cifras con mini tendencias que cambian el gráfico
principal, gráfico circular de canales que filtra los orígenes, tarjetas
destacadas con logotipos y fotos, mosaico de productos ordenable, embudo en
barras, mapa de calor, fichas emergentes de origen y de producto (Esc o X para
cerrar), tablas largas en plegables y animaciones de entrada (se desactivan con
«reducir movimiento»). Logotipos desde el servicio público de íconos de Google y
banderas de flagcdn.com, con `referrerpolicy=no-referrer` y siglas si fallan.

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

## Pendiente
- Adrián revisa boomart.pe/panel/ con su sesión (datos reales).
- Fase 2 opcional: tiempo por producto en la ventana de la tienda, clasificar
  los clics de WhatsApp «otro», reconocer más asistentes de IA.
