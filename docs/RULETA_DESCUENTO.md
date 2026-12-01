# Ruleta navideña de descuento con cupones NAV (reemplaza al cupón de bienvenida del 10 %)

Aprobada por Adrián el 1 de diciembre de 2026. Solo reemplaza el cupón del 10 %; el resto del
checkout, el registro, los pagos, la tienda de polos y BoomArt Studio siguen igual.

## Reglas
- La ruleta está en el paso final del checkout ("Resumen y pago"). Para llegar ahí el cliente ya
  dio nombre y teléfono (registro del paso 1, que no cambió).
- Premios por giro: 5, 10, 15, 20 o 25 % de descuento, o «Gira otra vez» (vuelve a girar). Nadie se va
  sin cupón. Las probabilidades las decide el servidor y son **privadas**: desde la migración
  202612010004 viven en la tabla `public.ruleta_pesos` de Supabase, sin acceso público (RLS sin
  políticas). No se escriben en este repositorio, que es público. Los valores vigentes y el archivo
  para cambiarlos están en la carpeta privada del equipo (`D:/BOOMART-EQUIPO/privado/`).
  En la rueda hay un segmento por resultado (el 25 % en dorado con estrella), todos del mismo tamaño.
- Se gira con el botón o tocando el centro de la rueda (logo BA, con pulso dorado cuando se puede).
- **Cupón (migración 202612010002):** cada premio crea un cupón único `NAV-` + 6 dígitos.
  - Es personal: ligado al cliente que lo ganó (su WhatsApp). Se aplica automáticamente en su
    checkout, solo con Yape, Plin o transferencia (con tarjeta no se aplica y sigue disponible).
  - Le llega por correo (tipo `cupon_ruleta`) con código, porcentaje, vencimiento y condiciones.
  - Vence el 31/12/2026 a las 23:59 (Lima). Desde el 1/1/2027 la ruleta sigue activa y cada cupón
    nuevo dura 7 días desde que se gana.
  - Al enviar el pedido con el cupón queda **reservado** para ese pedido. Cuando Studio marca el
    pedido como **validado**, el cupón queda **canjeado**. Si Studio lo **descarta**, vuelve a activo.
    (Studio ya escribe `pedidos_web.estado`; un trigger en Supabase reacciona. Studio no se modificó.)
- **Volver a girar:** no mientras tenga un cupón activo o reservado. Después, vuelve a girar solo
  tras una compra suya **validada en Studio** posterior a su último giro.
  Un cupón vencido sin usar también espera una compra validada.
- Antiabuso: el mismo dispositivo con otro teléfono queda bloqueado 24 horas; hasta 3 giros por
  cliente y 6 por IP en 24 horas. De dispositivo e IP solo se guarda un hash.
- No se combina con otras promociones (polos no tiene ruleta).
- Sin verificación del teléfono por SMS/WhatsApp (solo si aparece abuso real).

## Estética (temporada navideña, pedido de Adrián del 1 de diciembre de 2026)
- Tarjeta verde pino con nieve, guirnalda de luces y copos; aro dorado con focos que titilan;
  segmentos rojo, verde y crema. La vigencia de la campaña va en la publicidad.
- Varillas doradas en cada división del disco y una paleta roja con acebo que se levanta al pasar
  cada varilla, con un «clic» por varilla (Web Audio, sin archivos; botón para silenciar).
- Giro con tensión: arranca rápido y frena largo (~7,6 s, 7 vueltas; los clics se espacian hasta
  ~0,6 s). Llega muy despacio casi al borde del segmento ganador, con la paleta presionada contra la
  varilla (~3° antes), suena un golpe seco y rebota despacio (~1,4 s) al centro del premio. El
  resultado siempre es el que decidió el servidor; la animación solo dramatiza la llegada.
- Al ganar: cartel «¡Ganaste! X% de descuento» con el código, confeti, fuegos artificiales y
  fanfarria. Debajo de la rueda queda el ticket del cupón (código, % y «válido hasta…», «reservado
  para W-…» o «vencido»).
- Con «reducir movimiento» del sistema: sin animaciones.

## Dónde está
- Servidor: `supabase/migrations/202612010001_ruleta_descuento.sql` (ruleta) y
  `supabase/migrations/202612010002_ruleta_cupones.sql` (cupones, trigger de validación, correo).
  `registro_web_pedido_enviar` solo cambia el bloque del descuento. Vueltas atrás en
  `supabase/rollback/` (202612010002 vuelve a la ruleta de 24 h; 202612010001 vuelve al cupón 10 %).
  Premios 5-25 %: `202612010003_ruleta_premios.sql`. Pesos privados: `202612010004_ruleta_pesos_privados.sql`
  (el sorteo lee la tabla `ruleta_pesos`; el reparto escrito en 202612010003 es antiguo y ya no rige).
- Web: `src/ruleta.js` + `src/ruleta.css` (se insertan solos en el paso final). `src/cart.js` toma
  el porcentaje de `window.BoomartRuleta`; `src/checkout.js` muestra «Cupón NAV-… (-X%)» en el
  resumen y en el mensaje de WhatsApp. Páginas con la ruleta: portada, `/Halloween/`, `/saintseiya/`.
- Correos (Edge Function `registro-web-correos`): cupón al cliente y código del cupón en el aviso
  de pedido a BoomArt. `send-cart-reminders` solo cambió textos.
- Studio no se modificó: el pedido sigue guardando `cupon` / `descuento` / `total`. Columnas nuevas
  informativas: `pedidos_web.ruleta_porcentaje` y `pedidos_web.ruleta_codigo`.

## Publicación de los cupones (en este orden)
1. Desplegar la Edge Function `registro-web-correos` (verify_jwt = false, como siempre); no
   cambia nada visible hasta que existan cupones.
2. Aplicar la migración 202612010002 en Supabase `boomart` y, enseguida, publicar la web (merge a
   `main`). Entre ambos pasos (1-2 minutos) la web vieja no reconoce los cupones nuevos: un premio
   ganado en ese lapso no se aplicaría en el carrito (el pedido llega con alerta). Hacerlo seguido.

## Pruebas
- SQL en base descartable (Docker): `bash supabase/tests/run-ruleta.sh` — pedidos con el cupón
  10 %, ruleta 24 h, cupones (código, reserva, validación y descarte desde Studio, tarjeta,
  vencimiento, sin premio, frenos, permisos), y las dos vueltas atrás.
- `node --test scripts/test-checkout-two-steps.mjs scripts/test-confirmed-payments.mjs`
- `node scripts/test-official-prices.mjs`
- Interfaz aislada: `node scripts/serve-checkout-test.mjs` y abrir
  `/?scenario=saved&premio=otra_vez,pct15` (también `sin_premio`, `pct20`, `bloqueado`, `limite`,
  `reservado`, `vencido`).

## Límites conocidos
- Studio todavía rotula el descuento como «Cupón 10 %» en su detalle y nota, aunque el monto es
  el correcto. El código y el porcentaje reales están en `pedidos_web.ruleta_codigo` /
  `ruleta_porcentaje`, en el mensaje de WhatsApp y en el correo de aviso.
- Como antes, los precios unitarios del pedido llegan del navegador y BoomArt valida cada pedido a
  mano.
