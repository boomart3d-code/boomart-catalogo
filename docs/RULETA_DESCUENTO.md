# Ruleta de descuento (reemplaza al cupón de bienvenida del 10 %)

Aprobada por Adrián el 1 de diciembre de 2026. Solo reemplaza el cupón del 10 %; el resto del
checkout, el registro, los pagos, la tienda de polos y BoomArt Studio siguen igual.

## Reglas
- Cada compra desde la web da un giro, en el paso final del checkout ("Resumen y pago"). Para
  llegar ahí el cliente ya dio nombre y teléfono (registro del paso 1, que no cambió).
- Probabilidades por giro, decididas en el servidor: 10 % → 40 %, 5 % → 40 %, «Inténtalo otra
  vez» → 8 % (vuelve a girar), 15 % → 5 %, «Suerte para la próxima» (sin premio) → 5 %, 20 % → 2 %.
- Candado: el resultado queda guardado en Supabase por cliente (teléfono), dispositivo (cookie +
  almacenamiento local) e IP, con el carrito del momento. Queda fijo 24 horas si no compra; al
  volver ve el mismo resultado. El mismo dispositivo con otro teléfono queda bloqueado 24 horas.
  Frenos: hasta 3 giros por cliente y 6 por IP en 24 horas. De dispositivo e IP solo se guarda un hash.
- El descuento se aplica automáticamente al total de productos, solo con Yape, Plin o
  transferencia (con tarjeta no). No se combina con otras promociones (polos no tiene ruleta).
- Al enviar el pedido con el descuento, el giro queda usado y la siguiente compra puede girar.
- Sin verificación del teléfono por SMS/WhatsApp (solo si aparece abuso real).

## Estética (temporada navideña, pedido de Adrián del 1 de diciembre de 2026)
- Tarjeta verde pino con nieve, guirnalda de luces y copos; aro dorado con focos que titilan;
  segmentos rojo, verde y crema. La vigencia («hasta fin de diciembre») va en la publicidad, no en la web.
- Varillas doradas en cada división del disco y una paleta roja con acebo que se levanta al pasar
  cada varilla, con un «clic» por varilla (Web Audio, sin archivos; botón para silenciar, recordado
  en el navegador). El giro dura unos 5,6 s y frena suave.
- Al ganar un descuento: cartel «¡Ganaste! X% de descuento», confeti navideño, tres fuegos
  artificiales y fanfarria con campanitas. Sin premio o «Inténtalo otra vez» no celebran.
- Con «reducir movimiento» del sistema: sin animaciones (la rueda se ubica directo en el resultado).

## Dónde está
- Servidor: `supabase/migrations/202612010001_ruleta_descuento.sql` (tabla `ruleta_giros`,
  funciones `ruleta_estado` y `ruleta_girar`, y `registro_web_pedido_enviar` con el bloque del
  descuento cambiado; el resto de esa función es idéntico). Vuelta atrás:
  `supabase/rollback/202612010001_ruleta_descuento_rollback.sql`.
- Web: `src/ruleta.js` + `src/ruleta.css` (se insertan solos en el paso final). `src/cart.js` toma
  el porcentaje de `window.BoomartRuleta`; `src/checkout.js` y `src/registro-web.js` solo cambian
  textos. Páginas con la ruleta: portada, `/Halloween/` y `/saintseiya/`.
- Correos (Edge Functions): `registro-web-correos` y `send-cart-reminders`, solo textos.
- Studio no se modificó: el pedido sigue guardando `cupon` / `descuento` / `total` como antes
  (`cupon = true` cuando hubo descuento de ruleta), así Studio crea la venta con el total correcto.
  Columna nueva informativa: `pedidos_web.ruleta_porcentaje`.

## Publicación (en este orden)
1. Publicar la web (merge a `main`). Mientras la migración no esté aplicada, la ruleta dice «no
   disponible» y no se da ningún descuento: es seguro.
2. Aplicar la migración en el proyecto Supabase `boomart`.
3. Desplegar las Edge Functions `registro-web-correos` y `send-cart-reminders`.

## Pruebas
- SQL en base descartable (Docker): `bash supabase/tests/run-ruleta.sh` — pedidos antes de la
  ruleta, migración doble, registro, ruleta (probabilidades con 100 000 tiradas, candado, bloqueo,
  tarjeta, vencimiento, frenos, permisos, IP) y vuelta atrás.
- `node --test scripts/test-checkout-two-steps.mjs scripts/test-confirmed-payments.mjs`
- `node scripts/test-official-prices.mjs`
- Interfaz aislada: `node scripts/serve-checkout-test.mjs` y abrir
  `/?scenario=saved&premio=otra_vez,pct15` (también `sin_premio`, `pct20`, `bloqueado`, `limite`).

## Límites conocidos
- Studio todavía rotula el descuento como «Cupón 10 %» en su detalle y nota, aunque el monto es
  el correcto. El porcentaje real está en `pedidos_web.ruleta_porcentaje` y en el correo de aviso.
- Como antes, los precios unitarios del pedido llegan del navegador y BoomArt valida cada pedido a
  mano.
