# Envíos de Mónica · boomart.pe/panel/envios/

Pedido de Adrián (16-dic-2026). Mónica despacha (InDrive/Yango en Lima, Shalom y Olva a provincia) sin
computadora. El 16-dic despachó por Shalom un visor Cyclops que era para un envío local por InDrive, al mismo
cliente al que ya se lo había enviado el día anterior (segunda o tercera vez que pasa algo así).

## Fase Inicio y Cobros (19-dic-2026)

- Barra inferior: **Inicio · Envíos · Cobros**. Inicio: por enviar hoy (con atrasados), aún en taller,
  por cobrar (monto y cuántos ya enviados) y pedidos nuevos de los últimos 3 días.
- Cobros: ventas abiertas con saldo (de `ventas_studio`), primero las ya enviadas; WhatsApp con mensaje de
  cobro y saldo; «El cliente dice que pagó» (monto ≤ saldo, medio, captura opcional) → `cobros_reportes`.
- Studio recoge los avisos cada 3 minutos («💰 Pagos del celular»): registrar abono (ventana de abonos),
  pagó todo (FINALIZAR) o descartar. Nunca registra dinero solo. Mónica ve el estado del aviso.
- Migración `202612190001_envios_cobros.sql`; prueba SQL 57/57; Studio `test_envios_monica.py` 72/72.
- Pendiente de fases siguientes: Taller (armar/pintar por pieza) y «Reportar» con foto.

## Cambio del 18-dic-2026 (decisión de Adrián)

- **Marcar enviado ya NO pide clave de paquete, QR ni foto.** El rótulo sigue llevando la clave y, si se
  escribe, se valida igual, pero no es obligatoria. Se pierde el candado del paquete físico; se mantienen el
  aviso de posible duplicado y la validación de Adrián en Studio.
- Mónica elige **«Pagado completo»** o **«Falta completar el pago»** (obligatorio), y opcionalmente la
  **agencia desde donde envió** y la **foto del voucher**. Luego confirma una segunda vez.
- Studio: «Falta pago» deja la venta en «Enviado - pendiente segundo abono»; «Pagado completo» la deja
  enviada sin registrar dinero. La bandeja «📦 Envíos del celular» muestra pago y agencia; Adrián valida
  (si Mónica dijo pagado completo y Studio ve saldo, avisa de registrar el pago con FINALIZAR) o revierte.
- Pantalla: pestañas Locales / Agencias / Hechos por fecha acordada, WhatsApp directo y botón «Pedir InDrive»
  (copia la dirección y abre la app; InDrive no permite precargar el destino). Acceso con usuario `monica`.

## Cómo evitaba los cruces (diseño original del 16-dic)

1. **Clave del paquete.** Cada venta con envío tiene una clave de 4 dígitos que **solo** va impresa en el
   rótulo de Studio, junto a un QR (`BA-ENVIO|NV-00123|4821`) y el canal en letras grandes. La web nunca la
   muestra: para marcar «Enviado», Mónica tiene que leerla **en el paquete**.
2. **Paquete equivocado:** si la clave es de otro pedido, pantalla roja: «ALTO: ese paquete es de X, va por
   INDRIVE» (y si ese ya salió, también lo dice).
3. **Ya enviado:** un pedido despachado no se puede despachar otra vez (doble toque, dos teléfonos o el
   paquete repetido).
4. **Posible duplicado:** si la misma persona recibió el mismo producto en los últimos 15 días, pantalla
   amarilla que pide confirmar o preguntar a Adrián.
5. **Shalom / Olva:** no se puede terminar sin número de guía y foto del voucher.
6. **«Tengo un paquete en la mano»:** escribe la clave y la web dice a quién y por dónde va.

## Piezas

| Pieza | Dónde |
|---|---|
| Tablas, permisos y funciones | `supabase/migrations/202612160001_envios_despacho.sql` |
| Prueba SQL (38 casos, base descartable en Docker) | `supabase/tests/run-envios.sh` |
| Web (iPhone, instalable con «Agregar a inicio») | `panel/envios/` |
| Maqueta local con nube falsa y datos ficticios | `test/envios-maqueta.html` (código de acceso de la maqueta: 123456) |
| Studio: subir envíos, recoger despachos, rótulo con QR | rama `feat/envios-monica` del repo de Studio; prueba `test_envios_monica.py` |

Flujo de datos: Studio sube `envios_studio` (sin montos) → Mónica despacha → `envios_despachos` (pendiente)
→ Studio lo recoge cada 3 minutos (junto a los cierres del portal): envío = Enviado, guía, quién/cuándo,
voucher en `Vouchers envios/`; si falta cobrar, estado «Enviado - pendiente segundo abono». **Nunca registra
pagos ni finaliza.** Mónica puede deshacer durante 30 minutos mientras Studio no lo aplicó.

Acceso: cuenta administradora (`panel_es_admin`) y correos activos en `envios_equipo`. Ingreso con código de
6 dígitos por correo (funciona dentro de la app instalada en el iPhone; el enlace mágico abriría Safari).

## Puesta en marcha (cada paso con OK de Adrián)

1. **Supabase `boomart`:** aplicar la migración.
2. **Plantilla de correo** (Authentication → Email templates → Magic Link): agregar el código, por ejemplo
   `<p>Tu código para entrar: <b>{{ .Token }}</b></p>`, sin quitar el enlace (el panel de Adrián lo sigue usando).
3. **Usuaria de Mónica:** crearla en Authentication → Users → «Add user» con su correo (sin contraseña) y
   agregarla al equipo:
   `insert into public.envios_equipo(email, nombre) values ('correo-de-monica', 'Mónica');`
   Para quitarle el acceso: `update public.envios_equipo set activo = false where email = '…';`
4. **Sitio:** publicar `panel/envios/` (push a main). Queda en `https://boomart.pe/panel/envios/`.
5. **Studio:** integrar `feat/envios-monica` a la carpeta real con respaldo, relanzar Studio.
6. **Reimprimir los rótulos** de los pedidos ya embalados que estén pendientes: los rótulos viejos no tienen
   QR ni clave.
7. En el iPhone de Mónica: abrir el enlace en Safari → entrar con su código → Compartir → «Agregar a inicio».

## Pendiente opcional

Escanear el QR con la cámara del iPhone necesita una librería lectora (jsQR, licencia Apache 2.0). Sin ella,
la web pide escribir la clave de 4 dígitos (funciona igual y obliga a mirar el paquete). En Android/Chrome el
escáner ya funciona con el lector del navegador. Para activarlo en iPhone basta copiar `jsQR.js` en
`panel/envios/vendor/` y cargarlo antes de `envios.js`.
