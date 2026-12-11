-- Vuelta atrás de 202612110001_culqi_pagos.sql. Quita el pago con Culqi del servidor.
-- Los pedidos YA pagados quedan en public.pedidos_web (no se borran). Los pendientes de
-- pedidos_culqi se pierden: revisar antes que no haya ninguno en 'cobrando'.
drop function if exists public.culqi_estado_pedido(text, text);
drop function if exists public.culqi_registrar_evento(text, text, text);
drop function if exists public.culqi_marcar_pagado(text, text, bigint, text, text);
drop function if exists public.culqi_cobro_fallido(text, text);
drop function if exists public.culqi_iniciar_cobro(text, text);
drop function if exists public.culqi_crear_pedido(text, text, jsonb, text);
drop function if exists public._culqi_nuevo_codigo();
drop function if exists public._culqi_cliente(text);
drop table if exists public.culqi_eventos;
drop table if exists public.pedidos_culqi;
delete from public.clientes_web_correos where tipo = 'pago_confirmado';
alter table public.clientes_web_correos drop constraint if exists clientes_web_correos_tipo_check;
alter table public.clientes_web_correos add constraint clientes_web_correos_tipo_check
  check (tipo in ('bienvenida', 'aviso_registro', 'aviso_actualizacion', 'aviso_pedido',
                  'remarketing_2h', 'remarketing_24h', 'remarketing_48h', 'cupon_ruleta'));
