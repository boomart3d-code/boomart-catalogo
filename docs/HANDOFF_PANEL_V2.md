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

## Fase 2 — 03/12/2026 · Claude Code (pedido de Adrián: «haz la fase 2»)
Rama `panel/fase2`. Estado: ver relevo del equipo (publicación solo con visto bueno).

- **Amigo secreto**: 250 de los 286 clics de WhatsApp «otro» eran enlaces
  `wa.me/?text=` sin número (personas enviando el resultado del sorteo a sus
  amigos), no consultas a BoomArt. Inflaban «Clics a WhatsApp» y marcaban esas
  visitas como «interesadas». `track.js` ya no registra enlaces de WhatsApp sin
  el número de BoomArt; la migración `202612030001_panel_fase2.sql` los excluye
  de los datos anteriores en las cinco funciones del panel (`panel_wa_invitacion`).
  No se modificó ni borró ningún evento.
- **Botones de WhatsApp**: `track.js` nombra asistente, pedido_reabrir y las
  páginas propias (personalizada, cosplay, catalogo, nosotros, corporativo,
  polos, amigo_secreto, producto, categoria) y acepta `data-wa="nombre"` en
  cualquier enlace. Los clics antiguos «otro» se reparten por página
  (`panel_boton_wa`).
- **Tiempo con la ficha abierta en la tienda**: `track.js` mide con el mismo
  contador de tiempo activo y envía `tiempo` con producto y origen `ficha`
  (también un tramo al ocultar la pestaña). No cuenta como tiempo de página
  (`producto is null`); `panel_detalle` devuelve `seg_ficha` y `fichas_medidas`.
  El panel combina ficha y página propia. Sin cambios en la Edge Function `track`
  ni en la tabla (el evento `tiempo` ya admitía producto y origen).
- **Más IA**: Grok, DeepSeek y Meta AI con familia y logo propios; `track.js`
  reconoce más dominios de IA y las apps de Android de Claude, Gemini,
  Perplexity, Copilot, DeepSeek, Grok y Meta AI.
- `track.js?v=7` en 317 páginas y en `scripts/build-ai-catalog.mjs`.
- Validación: `node scripts/test-panel-detalle.cjs` (PGlite; incluye sesiones
  de Amigo secreto, botones por página, tiempo de ficha y comprobación de que no
  altera el tiempo de página) y `node scripts/test-track-fase2.cjs` (navegador
  simulado) OK; `test-chatgpt-attribution.cjs` 3/3 y `test-panel-recorridos.cjs`
  OK; `git diff --check` limpio.
- Rollback: revertir el commit de la rama y volver a aplicar las definiciones
  indicadas en la cabecera de la migración.

## Pendiente
- Adrián revisa boomart.pe/panel/ con su sesión (datos reales).
