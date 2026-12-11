-- Pruebas del pago con Culqi (migración 202612110001). Correr dentro de begin ... rollback,
-- en una base DESCARTABLE, después del registro web, pedidos_web y 202612110001.
-- _registro_web_disparar_correos no llama a nadie si pg_net no está (base de prueba).
do $$
declare
  t1 text := repeat('k', 64);   -- cliente A
  t2 text := repeat('m', 64);   -- cliente B
  r jsonb; cod text; cod2 text; ca uuid; p public.pedidos_culqi%rowtype; w public.pedidos_web%rowtype; n int;
  base jsonb := jsonb_build_object('full_name', 'Prueba Culqi', 'phone', '+51 987 700 111',
     'email', 'culqi@ejemplo.com', 'document_type', 'dni', 'document_number', '87700111',
     'delivery_method', 'pickup');
  calculo jsonb := jsonb_build_object(
     'items', jsonb_build_array(jsonb_build_object('id', 'castillo-de-hogwarts', 'nombre', 'Castillo de Hogwarts',
              'variante', '', 'variante_clave', '', 'cantidad', 2, 'precio', 80, 'subtotal', 160)),
     'subtotal_centimos', 16000, 'descuento_centimos', 0, 'total_centimos', 16000, 'descuento_tipo', '');
begin
  perform public.registro_web_guardar(t1, base, 'checkout');
  perform public.registro_web_guardar(t2, base || '{"phone":"987700222","document_number":"87700222","email":"b@ejemplo.com"}', 'checkout');
  select id into ca from public.clientes_web where phone = '987700111';

  -- 1) Crear: token válido, monto coherente, código W- y estado pendiente.
  assert public.culqi_crear_pedido('corto', 'principal', calculo, 'Recojo') ->> 'error' = 'token', 'token inválido';
  assert public.culqi_crear_pedido(t1, 'otra', calculo, 'Recojo') ->> 'error' = 'pedido', 'tienda inválida';
  assert public.culqi_crear_pedido(t1, 'principal', calculo || '{"total_centimos": 100}', 'Recojo') ->> 'error' = 'monto',
         'total que no cuadra con subtotal - descuento';
  r := public.culqi_crear_pedido(t1, 'principal', calculo, 'Recojo coordinado');
  assert (r ->> 'ok')::boolean and r ->> 'codigo' ~ '^W-[A-HJ-NP-Z2-9]{5}$' and (r ->> 'total_centimos')::bigint = 16000, r::text;
  assert r ->> 'correo' = 'culqi@ejemplo.com', 'correo del cliente ya llenado';
  cod := r ->> 'codigo';
  select * into p from public.pedidos_culqi where codigo = cod;
  assert p.estado = 'pendiente' and p.cliente_id = ca and p.tienda = 'principal', 'pendiente';
  -- Mismo carrito otra vez: reutiliza el pendiente (doble clic).
  r := public.culqi_crear_pedido(t1, 'principal', calculo, 'Recojo coordinado');
  assert r ->> 'codigo' = cod and (r ->> 'reutilizado')::boolean, 'reutiliza';
  -- Carrito distinto: pedido nuevo.
  r := public.culqi_crear_pedido(t1, 'polos', calculo, 'Recojo coordinado');
  assert r ->> 'codigo' <> cod, 'tienda distinta = pedido nuevo';

  -- 2) Otro cliente no puede cobrar ni ver el pedido de A.
  assert public.culqi_iniciar_cobro(t2, cod) ->> 'error' = 'pedido', 'otro cliente';
  assert public.culqi_estado_pedido(t2, cod) ->> 'error' = 'pedido', 'otro cliente no ve el estado';

  -- 3) Cobro: candado, rechazo y reintento.
  r := public.culqi_iniciar_cobro(t1, cod);
  assert (r ->> 'ok')::boolean and (r ->> 'total_centimos')::bigint = 16000, r::text;
  assert public.culqi_iniciar_cobro(t1, cod) ->> 'error' = 'en_proceso', 'dos pestañas no cobran a la vez';
  assert (public.culqi_cobro_fallido(cod, 'Fondos insuficientes') ->> 'ok')::boolean, 'rechazo';
  select * into p from public.pedidos_culqi where codigo = cod;
  assert p.estado = 'fallido' and p.ultimo_error = 'Fondos insuficientes' and p.intentos = 1, 'fallido';
  assert (public.culqi_iniciar_cobro(t1, cod) ->> 'ok')::boolean, 'se puede reintentar';

  -- 4) Pago: monto o moneda distintos no marcan nada.
  assert public.culqi_marcar_pagado(cod, 'chr_test_ABC123', 100, 'PEN', 'cobro') ->> 'error' = 'monto', 'monto alterado';
  assert public.culqi_marcar_pagado(cod, 'chr_test_ABC123', 16000, 'USD', 'cobro') ->> 'error' = 'monto', 'moneda distinta';
  assert public.culqi_marcar_pagado(cod, 'no-es-cargo', 16000, 'PEN', 'cobro') ->> 'error' = 'cargo', 'id de cargo inválido';
  assert not exists (select 1 from public.pedidos_web where codigo = cod), 'nada en pedidos_web todavía';

  r := public.culqi_marcar_pagado(cod, 'chr_test_ABC123', 16000, 'PEN', 'cobro');
  assert (r ->> 'ok')::boolean and r ->> 'repetido' is null, r::text;
  select * into p from public.pedidos_culqi where codigo = cod;
  assert p.estado = 'pagado' and p.culqi_cargo = 'chr_test_ABC123' and p.pagado_por = 'cobro', 'pagado';
  select * into w from public.pedidos_web where codigo = cod;
  assert w.estado = 'por_validar' and w.pago_verificado and w.pago_pasarela = 'culqi' and w.pago_ref = 'chr_test_ABC123'
     and w.total = 160 and w.monto_a_pagar = 160 and w.modalidad = 'total' and not w.cupon, 'pasa a la bandeja de Studio';
  assert w.cliente ->> 'email' = 'culqi@ejemplo.com', 'foto de los datos del cliente';
  select count(*) into n from public.clientes_web_correos where ref = cod and tipo in ('aviso_pedido', 'pago_confirmado');
  assert n = 2, 'correo al cliente y aviso a BoomArt';

  -- 5) Webhook repetido / mismo cargo otra vez: sin duplicados.
  r := public.culqi_marcar_pagado(cod, 'chr_test_ABC123', 16000, 'PEN', 'webhook');
  assert (r ->> 'repetido')::boolean, 'idempotente';
  select count(*) into n from public.pedidos_web where codigo = cod;
  assert n = 1, 'un solo pedido';
  select count(*) into n from public.clientes_web_correos where ref = cod;
  assert n = 2, 'sin correos duplicados';
  assert public.culqi_registrar_evento('evt_test_1', 'charge.creation.succeeded', 'chr_test_ABC123'), 'evento nuevo';
  assert not public.culqi_registrar_evento('evt_test_1', 'charge.creation.succeeded', 'chr_test_ABC123'), 'evento repetido';
  -- Otro cargo distinto para el mismo pedido: alerta, sin tocar el pago.
  assert public.culqi_marcar_pagado(cod, 'chr_test_OTRO99', 16000, 'PEN', 'webhook') ->> 'error' = 'otro_cargo', 'doble cargo';
  select * into w from public.pedidos_web where codigo = cod;
  assert w.pago_ref = 'chr_test_ABC123' and w.alertas[array_length(w.alertas, 1)] like 'Culqi informó otro cargo pagado (chr_test_OTRO99)%', 'alerta de doble cargo: ' || coalesce(w.alertas::text, 'null');
  assert public.culqi_iniciar_cobro(t1, cod) ->> 'error' = 'pagado', 'no se vuelve a cobrar';

  -- 6) Estado para la página "pedido pagado".
  r := public.culqi_estado_pedido(t1, cod);
  assert r ->> 'estado' = 'pagado' and (r ->> 'total')::numeric = 160, r::text;

  -- 7) Webhook antes que cobrar (p. ej. Yape): también marca pagado.
  r := public.culqi_crear_pedido(t2, 'principal', calculo, 'Recojo');
  cod2 := r ->> 'codigo';
  assert (public.culqi_marcar_pagado(cod2, 'chr_test_YAPE01', 16000, 'PEN', 'webhook') ->> 'ok')::boolean, 'pagado por webhook';
  assert (select pagado_por from public.pedidos_culqi where codigo = cod2) = 'webhook', 'origen webhook';

  -- 8) Límite de pedidos por hora y vencimiento a las 24 h.
  for n in 1..12 loop
    r := public.culqi_crear_pedido(t2, 'principal',
           jsonb_set(calculo, '{items,0,cantidad}', to_jsonb(n + 2)), 'Recojo');
  end loop;
  assert r ->> 'error' = 'demasiados', r::text;
  update public.pedidos_culqi set creado_en = now() - interval '25 hours' where codigo = cod2 || '';
  r := public.culqi_crear_pedido(t1, 'principal', jsonb_set(calculo, '{items,0,cantidad}', '7'), 'Recojo');
  update public.pedidos_culqi set creado_en = now() - interval '25 hours' where codigo = r ->> 'codigo';
  assert public.culqi_iniciar_cobro(t1, r ->> 'codigo') ->> 'error' = 'vencido', 'vence a las 24 h';

  -- 9) Permisos: anon solo puede consultar el estado.
  assert not has_function_privilege('anon', 'public.culqi_crear_pedido(text, text, jsonb, text)', 'execute'), 'anon no crea';
  assert not has_function_privilege('anon', 'public.culqi_marcar_pagado(text, text, bigint, text, text)', 'execute'), 'anon no marca pagado';
  assert not has_function_privilege('anon', 'public.culqi_iniciar_cobro(text, text)', 'execute'), 'anon no cobra';
  assert has_function_privilege('anon', 'public.culqi_estado_pedido(text, text)', 'execute'), 'anon consulta estado';
  assert not has_table_privilege('anon', 'public.pedidos_culqi', 'select'), 'tabla privada';
  raise notice 'culqi_pagos: todas las pruebas pasaron';
end;
$$;
