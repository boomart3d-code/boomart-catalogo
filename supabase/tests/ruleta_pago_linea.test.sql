-- Pruebas de la ruleta para pago en línea (migración 202612120001). Correr dentro de begin ... rollback,
-- en una base DESCARTABLE, después de la ruleta (202612010001-0004), Culqi (202612110001) y 202612120001.
-- Los pesos de esta prueba son de EJEMPLO, inventados para probar el mecanismo: no son los reales.
do $$
declare
  t1 text := repeat('g', 64);   -- cliente A: gira con pago en línea
  t2 text := repeat('h', 64);   -- cliente B: gira con pago manual
  d1 text := repeat('b1', 16);
  d2 text := repeat('b2', 16);
  r jsonb; ca uuid; cb uuid; g public.ruleta_giros%rowtype; p public.pedidos_culqi%rowtype;
  w public.pedidos_web%rowtype; cod text; cod2 text; nav text; n int; v text; ok boolean;
  cnt jsonb := '{}'::jsonb;
  carrito jsonb := '[{"id":"castillo-de-hogwarts","cantidad":2,"precio":80}]'::jsonb;
  base jsonb := jsonb_build_object('full_name', 'Prueba Linea', 'phone', '+51 987 600 111',
     'email', 'linea@ejemplo.com', 'document_type', 'dni', 'document_number', '87600111',
     'delivery_method', 'pickup');
  calculo jsonb := jsonb_build_object(
     'items', jsonb_build_array(jsonb_build_object('id', 'castillo-de-hogwarts', 'nombre', 'Castillo de Hogwarts',
              'variante', '', 'variante_clave', '', 'cantidad', 2, 'precio', 80, 'subtotal', 160)),
     'subtotal_centimos', 16000, 'descuento_centimos', 0, 'total_centimos', 16000, 'descuento_tipo', '');
  pedido jsonb := jsonb_build_object(
     'codigo', 'W-LN2AA', 'metodo', 'yape', 'metodo_label', 'Yape', 'modalidad', 'total',
     'tarjeta', false, 'destino', 'Recojo coordinado', 'total', 160, 'monto_a_pagar', 160,
     'items', jsonb_build_array(jsonb_build_object('id', 'castillo-de-hogwarts', 'nombre', 'Castillo de Hogwarts',
              'cantidad', 2, 'precio', 80)));
begin
  perform public.registro_web_guardar(t1, base, 'checkout');
  perform public.registro_web_guardar(t2, base || '{"phone":"987600222","document_number":"87600222","email":"b2@ejemplo.com"}', 'checkout');
  select id into ca from public.clientes_web where phone = '987600111';
  select id into cb from public.clientes_web where phone = '987600222';

  -- 0) Dos tablas de pesos. Con una sola opción por tabla el resultado es seguro.
  delete from public.ruleta_pesos;
  insert into public.ruleta_pesos (medio, premio, peso) values ('manual', 'pct5', 100), ('linea', 'pct10', 100);
  for n in 1..200 loop
    assert public._ruleta_sortear(false, 'linea') = 'pct10', 'tabla en línea';
    assert public._ruleta_sortear(false, 'manual') = 'pct5', 'tabla manual';
    assert public._ruleta_sortear(false) = 'pct5', 'la firma anterior usa la tabla manual';
  end loop;
  -- Sin tabla en línea: el sorteo falla (no hay premio por defecto).
  delete from public.ruleta_pesos where medio = 'linea';
  begin
    perform public._ruleta_sortear(false, 'linea');
    ok := false;
  exception when others then ok := true;
  end;
  assert ok, 'sin pesos en línea el sorteo debe fallar';
  -- Reparto con pesos de ejemplo y «otra vez» (±0,5 puntos en 100 000 tiradas por tabla).
  insert into public.ruleta_pesos (medio, premio, peso)
  values ('linea', 'pct5', 3000), ('linea', 'pct10', 1000), ('linea', 'pct15', 500), ('linea', 'otra_vez', 5500);
  for n in 1..100000 loop
    v := public._ruleta_sortear(false, 'linea');
    cnt := jsonb_set(cnt, array[v], to_jsonb(coalesce((cnt ->> v)::int, 0) + 1));
  end loop;
  assert abs((cnt ->> 'pct5')::int - 30000) < 500 and abs((cnt ->> 'pct10')::int - 10000) < 500
     and abs((cnt ->> 'pct15')::int - 5000) < 500 and abs((cnt ->> 'otra_vez')::int - 55000) < 500
     and cnt ->> 'pct20' is null, cnt::text;
  for n in 1..3000 loop
    assert public._ruleta_sortear(true, 'linea') <> 'otra_vez', 'tope sin regiro en línea';
  end loop;
  delete from public.ruleta_pesos where medio = 'linea';
  insert into public.ruleta_pesos (medio, premio, peso) values ('linea', 'pct10', 100);

  -- 1) Medio inválido.
  assert public.ruleta_girar(t1, d1, carrito, 'otro') ->> 'error' = 'medio', 'medio inválido';

  -- 2) A gira con pago en línea: cupón del 10 % atado a 'linea'.
  r := public.ruleta_girar(t1, d1, carrito, 'linea');
  assert r ->> 'estado' = 'activo' and (r ->> 'porcentaje')::int = 10 and r ->> 'medio' = 'linea', r::text;
  nav := r ->> 'codigo';
  select * into g from public.ruleta_giros where cliente_id = ca;
  assert g.medio = 'linea' and g.estado = 'activo', 'giro en línea guardado';
  assert public.ruleta_estado(t1, d1) ->> 'medio' = 'linea', 'el estado muestra el medio';
  -- Con cupón activo no vuelve a girar, ni cambiando de medio.
  r := public.ruleta_girar(t1, d1, carrito, 'manual');
  assert (r ->> 'repetido')::boolean and r ->> 'codigo' = nav and r ->> 'medio' = 'linea', r::text;

  -- 3) El cupón en línea NO sirve en un pedido manual (queda activo y se avisa a Studio).
  r := public.registro_web_pedido_enviar(t1, true, pedido);
  assert (r ->> 'ok')::boolean and not (r ->> 'cupon_aplicado')::boolean and (r ->> 'ruleta_porcentaje')::int = 0, r::text;
  select * into w from public.pedidos_web where codigo = 'W-LN2AA';
  assert w.descuento = 0 and w.total = 160 and not w.cupon, 'pedido manual sin descuento';
  assert exists (select 1 from unnest(w.alertas) a where a like '%no tenía un cupón vigente%'), w.alertas::text;
  select * into g from public.ruleta_giros where cliente_id = ca;
  assert g.estado = 'activo' and g.pedido_codigo = '', 'el cupón en línea sigue libre';

  -- 4) Culqi aplica el cupón en línea a la tienda principal (no a polos).
  r := public.culqi_crear_pedido(t1, 'principal', calculo, 'Recojo');
  assert (r ->> 'total_centimos')::bigint = 14400 and (r ->> 'descuento_centimos')::bigint = 1600
     and (r ->> 'subtotal_centimos')::bigint = 16000 and (r ->> 'ruleta_porcentaje')::int = 10
     and r ->> 'ruleta_codigo' = nav, r::text;
  cod := r ->> 'codigo';
  select * into p from public.pedidos_culqi where codigo = cod;
  assert p.ruleta_codigo = nav and p.ruleta_porcentaje = 10 and p.descuento_tipo = 'ruleta'
     and p.total_centimos = 14400, 'pedido Culqi con cupón';
  r := public.culqi_crear_pedido(t1, 'principal', calculo, 'Recojo');
  assert r ->> 'codigo' = cod and (r ->> 'reutilizado')::boolean and (r ->> 'total_centimos')::bigint = 14400, 'reutiliza con cupón';
  r := public.culqi_crear_pedido(t1, 'polos', calculo, 'Recojo');
  assert (r ->> 'total_centimos')::bigint = 16000 and (r ->> 'ruleta_porcentaje')::int = 0, 'polos sin ruleta';

  -- 5) Dos pedidos con el mismo cupón: solo uno se cobra.
  r := public.culqi_crear_pedido(t1, 'principal', jsonb_set(jsonb_set(calculo, '{items,0,cantidad}', '3'),
         '{subtotal_centimos}', '24000') || '{"total_centimos": 24000}', 'Recojo');
  assert (r ->> 'total_centimos')::bigint = 21600 and r ->> 'ruleta_codigo' = nav, r::text;
  cod2 := r ->> 'codigo';
  assert (public.culqi_iniciar_cobro(t1, cod) ->> 'ok')::boolean, 'primer pedido se cobra';
  assert public.culqi_iniciar_cobro(t1, cod2) ->> 'error' = 'cupon', 'el segundo no usa el mismo cupón';
  select * into p from public.pedidos_culqi where codigo = cod2;
  assert p.estado = 'vencido', 'el segundo pedido vence';

  -- 6) Pago: el cupón queda reservado para el pedido y Studio lo ve.
  r := public.culqi_marcar_pagado(cod, 'chr_test_LIN001', 14400, 'PEN', 'cobro');
  assert (r ->> 'ok')::boolean, r::text;
  select * into g from public.ruleta_giros where cliente_id = ca;
  assert g.estado = 'reservado' and g.pedido_codigo = cod, 'cupón reservado';
  select * into w from public.pedidos_web where codigo = cod;
  assert w.cupon and w.ruleta_codigo = nav and w.ruleta_porcentaje = 10 and w.descuento = 16 and w.total = 144
     and w.pago_verificado, 'pedido de Studio con cupón';
  assert coalesce(array_length(w.alertas, 1), 0) = 0, w.alertas::text;
  -- Con el cupón reservado ya no hay descuento en un pedido nuevo.
  r := public.culqi_crear_pedido(t1, 'principal', jsonb_set(calculo, '{items,0,cantidad}', '5'), 'Recojo');
  assert (r ->> 'ruleta_porcentaje')::int = 0, 'sin cupón libre no hay descuento';
  -- Studio valida: el cupón se canjea (trigger de siempre).
  update public.pedidos_web set estado = 'validado' where codigo = cod;
  select * into g from public.ruleta_giros where cliente_id = ca;
  assert g.estado = 'canjeado', 'canjeado al validar';

  -- 7) B gira sin indicar medio (web anterior): pago manual, 5 %.
  r := public.ruleta_girar(t2, d2, carrito);
  assert r ->> 'estado' = 'activo' and (r ->> 'porcentaje')::int = 5 and r ->> 'medio' = 'manual', r::text;
  -- Culqi no aplica un cupón manual.
  r := public.culqi_crear_pedido(t2, 'principal', calculo, 'Recojo');
  assert (r ->> 'total_centimos')::bigint = 16000 and (r ->> 'ruleta_porcentaje')::int = 0, 'Culqi ignora el cupón manual';
  -- El pedido manual sí lo usa, como siempre.
  r := public.registro_web_pedido_enviar(t2, true, pedido || '{"codigo":"W-LN3BB","total":152}');
  assert (r ->> 'cupon_aplicado')::boolean and (r ->> 'ruleta_porcentaje')::int = 5, r::text;
  select * into w from public.pedidos_web where codigo = 'W-LN3BB';
  assert w.descuento = 8 and w.total = 152, 'pedido manual con su cupón';

  -- 8) Pago Culqi cuyo cupón ya no estaba activo: se registra con alerta para Studio.
  update public.ruleta_giros set estado = 'activo', medio = 'linea', pedido_codigo = '' where cliente_id = cb;
  r := public.culqi_crear_pedido(t2, 'principal', jsonb_set(calculo, '{items,0,cantidad}', '4')
         || '{"subtotal_centimos": 32000, "total_centimos": 32000}', 'Recojo');
  assert (r ->> 'total_centimos')::bigint = 30400, r::text;
  cod := r ->> 'codigo';
  update public.ruleta_giros set estado = 'canjeado' where cliente_id = cb;
  r := public.culqi_marcar_pagado(cod, 'chr_test_LIN002', 30400, 'PEN', 'webhook');
  assert (r ->> 'ok')::boolean, r::text;
  select * into w from public.pedidos_web where codigo = cod;
  assert exists (select 1 from unnest(w.alertas) a where a like '%ya no estaba activo%'), w.alertas::text;

  -- 9) Permisos.
  assert has_function_privilege('anon', 'public.ruleta_girar(text, text, jsonb, text)', 'execute'), 'anon puede girar';
  assert not has_function_privilege('anon', 'public._ruleta_sortear(boolean, text)', 'execute'), 'anon no sortea';
  begin
    set local role anon;
    perform 1 from public.ruleta_pesos limit 1;
    ok := false;
  exception when insufficient_privilege then ok := true;
  end;
  reset role;
  assert ok, 'anon no debe leer ruleta_pesos';
  raise notice 'ruleta en línea: todas las pruebas pasaron';
end;
$$;
