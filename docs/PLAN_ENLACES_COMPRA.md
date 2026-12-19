# Plan: enlaces de compra para productos personalizados

Pedido de Adrián (19-dic-2026).

**Estado (18-dic-2026): IMPLEMENTADO.** Base `202612180003_enlaces_compra` aplicada (prueba SQL 24/24);
`culqi-crear-pedido` v4 desplegada (pruebas 15/15); página `pedido/index.html`; `src/cart.js` v19 (producto del
enlace desde `localStorage` `boomart_enlaces_v1`, cantidad fija) y `src/checkout.js` v48; Venta BA con «Crear
enlace», «Mis enlaces» y «Anular» (fotos en `panel-productos/AAAA-MM/enlace-*.jpg`); Studio muestra la nota del
enlace y la foto (rama `feat/envios-monica`, `test_pedido_celular.py` 15/15).

## Objetivo
Desde la app **Venta BA** (`boomart.pe/panel/venta/`) Adrián crea un producto personalizado (nombre, precio
pactado, foto opcional, cantidad) y obtiene un enlace `boomart.pe/pedido/?p=CODIGO`. El cliente lo abre, compra
por el flujo web normal (registro, **ruleta**, Yape/Plin o **tarjeta Culqi**) y la compra llega a Studio como
pedido web («Pedidos web por validar»).

Decisiones ya tomadas por Adrián: **un solo uso**, **vence en 7 días**, **la ruleta aplica**, anulable desde la app.

## Lo que ya se sabe (no volver a investigar)
- Compra web sin tarjeta: `registro_web_pedido_enviar` (migración `202610160002_pedidos_web.sql`, ampliada por
  `202612010002_ruleta_cupones.sql`, `202612110001_culqi_pagos.sql`, `202612120001_ruleta_pago_linea.sql`).
  **Confía en el precio del navegador** (solo agrega alerta si el total no cuadra). Para enlaces: el precio debe
  salir SIEMPRE de la tabla de enlaces.
- Compra con tarjeta: Edge Functions `culqi-crear-pedido`, `culqi-cobrar`, `culqi-webhook`. El monto lo calcula el
  servidor con `supabase/functions/_shared/precios.js` → `calcularPedido(catalogo, tienda, lineas)` usando el
  catálogo publicado (`data/products.json`). Un producto fuera del catálogo hoy **no se puede cobrar**.
- ✅ Ruleta (confirmado por Adrián el 19-dic): TODO pago por Culqi (tarjeta crédito/débito, extranjera, Yape
  dentro de Culqi) usa la ruleta especial `linea` (casi siempre 5 %, por la comisión de ~4 %). Yape/Plin/
  transferencia directos usan la ruleta `manual` de siempre. La nota de `precios.js` línea 10 («sin ruleta»)
  quedó desactualizada: verificar que `culqi-crear-pedido` ya aplica el cupón `linea` y, si no, aplicarlo.
  Los enlaces de compra siguen exactamente esta regla.
- Flujo del cliente con enlace (lo que pidió Adrián): abre el enlace → ve producto, foto y precio → elige
  medio de pago → se registra con sus datos → gira la ruleta del medio elegido → paga igual que en la web.
- Carrito: `src/cart.js` (líneas guardan `productId + variant + quantity`; precio se resuelve contra
  `window.BOOMART_PRODUCTS`). `src/checkout.js` envía el pedido (línea ~1092 Culqi, `registro_web_pedido_enviar`).
- Studio: `map_web_item_to_studio` ya carga un ítem desconocido con su nombre («No está en el catálogo»).
  `_load_web_order_into_sale` ya lee `origen`/`extras` (se agregó para `panel`).
- Fotos: bucket público `panel-productos` (política: solo admin sube) ya existe.
- Copias de trabajo: web `D:/BOOMART-ENTREGAS/web-envios-20261216` (rama `claude/envios-monica-20261216`, se
  publica con `git rebase origin/main` + `git push origin HEAD:main`); Studio
  `D:/BOOMART-ENTREGAS/studio-envios-20261216` (rama `feat/envios-monica`, se pasa a la carpeta real con respaldo
  y `git merge --ff-only`). Pruebas SQL con Docker: patrón `supabase/tests/run-panel-venta.sh`.

## Pasos (en este orden)

### 1. Base de datos — migración `2026122x_enlaces_compra.sql`
- Tabla `enlaces_compra`: `codigo` (6 letras sin ambiguas, único), `nombre`, `descripcion`, `precio`
  numeric(10,2) > 0, `cantidad` (1..20, fija), `foto` (URL pública), `creado_en`, `vence_en` (+7 días),
  `estado` (`activo` | `reservado` | `usado` | `anulado` | `vencido`), `pedido_codigo` (W-…), `creado_por`.
  RLS forzado, solo `service_role`.
- `panel_enlace_crear(p jsonb)` y `panel_enlace_anular(codigo)`, `panel_enlaces()` (lista): solo `panel_es_admin()`.
- `enlace_publico(p_codigo)`: **anon** puede leer SOLO nombre, foto, precio, cantidad y si está disponible
  (nunca quién lo creó). Devuelve `disponible=false` si venció, se usó o se anuló.
- En `registro_web_pedido_enviar` (reemplazo con `create or replace`, conservando TODO lo actual): si un ítem
  tiene `id` que empieza con `enlace:`, tomar precio, nombre y cantidad de la tabla (ignorar lo del navegador),
  exigir `activo` y no vencido, marcarlo `usado` con el código W- (bloqueo `for update` para que dos compras no
  usen el mismo enlace). Pedido con enlace: solo ese ítem (no mezclar con carrito, decisión simple).
- Al **descartar** el pedido en Studio: el enlace vuelve a `activo` (agregar al trigger `_ruleta_pedido_estado`
  o un trigger propio).
- Prueba SQL en Docker (nuevo `run-enlaces.sh`): precio forzado, doble uso, vencido, anulado, anon sin ver
  datos internos, descarte libera.

### 2. Cobro con tarjeta (Edge Functions) — lo más delicado
- `_shared/precios.js`: `calcularPedido` acepta líneas `enlace:CODIGO` leyendo el precio desde la base (pasar
  los enlaces ya resueltos por el servidor, nunca del navegador).
- `culqi-crear-pedido`: resolver el enlace con `service_role`, verificar disponible, reservar (`reservado`) al
  crear el pedido Culqi; `culqi-cobrar`/`culqi-webhook`: al confirmar pago → `usado`; si el cobro falla o expira
  → `activo`.
- Probar con las **llaves de prueba de Culqi** (modo de prueba) y tarjetas de prueba publicadas por Culqi.
  Desplegar con `deploy_edge_function` (MCP de Supabase) SOLO tras la prueba. Leer antes el código actual de
  las tres funciones (están en `supabase/functions/`).

### 3. Página pública `boomart.pe/pedido/`
- Lee `?p=CODIGO` → `enlace_publico`. Muestra foto, nombre, precio, «Producto personalizado para ti», botón
  **Comprar** que agrega al carrito la línea `enlace:CODIGO` y abre el checkout normal.
- `src/cart.js`: resolver líneas `enlace:` desde un registro en memoria (`window.BOOMART_ENLACES`) cargado por
  la página, no desde el catálogo; mostrar foto y nombre en el carrito.
- Mensajes claros: «Este enlace ya se usó / venció / fue anulado. Escríbenos por WhatsApp».
- `noindex` (no aparece en Google).

### 4. App Venta BA
- Pestaña o botón **«Crear enlace de compra»**: nombre, precio, cantidad, foto (reusar el flujo de producto
  personalizado y el bucket `panel-productos`).
- Resultado: enlace + botón **WhatsApp** con mensaje («Hola X, aquí está el enlace para tu pedido: …») y copiar.
- Lista **«Mis enlaces»**: activos, usados (con su W-) y vencidos; botón **Anular**.

### 5. Studio
- Ítem `enlace:CODIGO`: mostrar «Producto personalizado (enlace K7Q2M)» y la foto en notas; precio = el del
  pedido. Prueba `test_pedido_celular.py` ampliada. Pasar a la carpeta real con respaldo.

### 6. Verificación final
- SQL en Docker, maqueta del navegador (enlace → carrito → checkout Yape), cobro Culqi en modo prueba de
  extremo a extremo, Studio con base temporal. Publicar web, aplicar migración, desplegar funciones.
- Relevo en `D:/BOOMART-EQUIPO` (claim al empezar, finish al terminar) y actualizar `docs/ENVIOS_MONICA.md`.

## Preguntas abiertas para Adrián (no bloquean el inicio)
1. ¿Ruleta también con tarjeta en enlaces, o igual que la tienda hoy? (ver la contradicción de arriba).
2. Seguridad del panel: quedó pendiente activar la verificación en dos pasos (Mónica tiene acceso al Gmail
   de la cuenta administradora).
