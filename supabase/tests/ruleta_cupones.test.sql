-- Pruebas de la ruleta con cupones NAV (migración 202612010002). Correr dentro de
-- begin ... rollback, después de 202612010001 y 202612010002.
do $$
declare
  t1 text := repeat('r', 64);   -- cliente A, dispositivo 1
  t2 text := repeat('s', 64);   -- cliente B, dispositivo 1 (mismo celular, otro teléfono)
  t3 text := repeat('u', 64);   -- cliente C, dispositivo 3
  d1 text := repeat('a1', 16);
  d3 text := repeat('c3', 16);
  r jsonb; ca uuid; cc uuid; g public.ruleta_giros%rowtype; p public.pedidos_web%rowtype;
  n int; v text; cod text; cnt jsonb := '{}'::jsonb;
  carrito jsonb := '[{"id":"templo-aries","cantidad":2,"precio":100},{"id":"tiara","cantidad":1,"precio":100}]'::jsonb;
  base jsonb := jsonb_build_object('full_name', 'Prueba Cupon', 'phone', '+51 987 800 111',
     'email', 'cupon@ejemplo.com', 'document_type', 'dni', 'document_number', '87800111',
     'delivery_method', 'pickup');
  pedido jsonb := jsonb_build_object(
     'codigo', 'W-CU2AA', 'metodo', 'yape', 'metodo_label', 'Yape', 'modalidad', 'total',
     'tarjeta', false, 'destino', 'Recojo coordinado', 'total', 255, 'monto_a_pagar', 255,
     'items', jsonb_build_array(
        jsonb_build_object('id', 'templo-aries', 'nombre', 'Templo de Aries', 'variante', 'Combo', 'variante_clave', 'combo', 'cantidad', 2, 'precio', 100),
        jsonb_build_object('id', 'tiara', 'nombre', 'Tiara de Ikki', 'cantidad', 1, 'precio', 100)));
begin
  -- 0) Sorteo real: probabilidades aprobadas (50 000 tiradas, ±0,8 puntos).
  for n in 1..50000 loop
    v := public._ruleta_sortear(false);
    cnt := jsonb_set(cnt, array[v], to_jsonb(coalesce((cnt ->> v)::int, 0) + 1));
  end loop;
  assert abs((cnt ->> 'pct10')::int - 20000) < 400 and abs((cnt ->> 'pct5')::int - 20000) < 400
     and abs((cnt ->> 'otra_vez')::int - 4000) < 400 and abs((cnt ->> 'pct15')::int - 2500) < 400
     and abs((cnt ->> 'sin_premio')::int - 2500) < 400 and abs((cnt ->> 'pct20')::int - 1000) < 400, cnt::text;

  -- 1) Códigos NAV- + 6 dígitos y vencimiento de campaña.
  for n in 1..500 loop
    assert public._ruleta_nuevo_codigo() ~ '^NAV-[0-9]{6}$', 'formato del código';
  end loop;
  if now() < timestamptz '2027-01-01 00:00:00-05' then
    assert public._ruleta_vencimiento() = timestamptz '2026-12-31 23:59:59-05', 'vence el 31/12 23:59 Lima';
  else
    assert public._ruleta_vencimiento() between now() + interval '6 days 23 hours' and now() + interval '7 days 1 hour', '7 días desde enero';
  end if;

  -- Sorteo controlado para el resto de la prueba (se deshace con el rollback).
  execute $f$create or replace function public._ruleta_sortear(p_sin_regiro boolean default false)
    returns text language sql volatile set search_path = '' as
    $b$ select coalesce(nullif(current_setting('test.premio', true), ''), 'pct10') $b$ $f$;

  perform public.registro_web_guardar(t1, base, 'checkout');
  perform public.registro_web_guardar(t2, base || '{"phone":"987800222","document_number":"87800222","email":"b@ejemplo.com"}', 'checkout');
  perform public.registro_web_guardar(t3, base || '{"phone":"987800333","document_number":"87800333","email":"c@ejemplo.com"}', 'checkout');
  select id into ca from public.clientes_web where phone = '987800111';
  select id into cc from public.clientes_web where phone = '987800333';

  -- 2) Primer giro: "Inténtalo otra vez" y luego 15 % -> cupón activo, único, con correo.
  assert public.ruleta_estado(t1, d1) ->> 'estado' = 'disponible', 'disponible al inicio';
  perform set_config('test.premio', 'otra_vez', true);
  r := public.ruleta_girar(t1, d1, carrito);
  assert r ->> 'estado' = 'regiro' and r ->> 'codigo' = '', r::text;
  perform set_config('test.premio', 'pct15', true);
  r := public.ruleta_girar(t1, d1, carrito);
  cod := r ->> 'codigo';
  assert r ->> 'resultado' = 'pct15' and r ->> 'estado' = 'activo' and (r ->> 'porcentaje')::int = 15, r::text;
  assert cod ~ '^NAV-[0-9]{6}$', 'código del cupón: ' || coalesce(cod, 'null');
  assert (select count(*) from public.ruleta_giros where cliente_id = ca) = 1, 'el re-giro no crea otro giro';
  select * into g from public.ruleta_giros where cliente_id = ca;
  assert g.estado = 'activo' and g.codigo = cod and g.vence_en = public._ruleta_vencimiento() and g.tiradas = 2, 'cupón guardado';
  assert exists (select 1 from public.clientes_web_correos where cliente_id = ca and tipo = 'cupon_ruleta'
                  and ref = cod and enviado_en = 'epoch'), 'correo del cupón pendiente';
  -- En una transacción now() no avanza: el giro se fecha una hora antes para que los
  -- pedidos de la prueba sean posteriores (en producción cada llamada tiene su hora).
  update public.ruleta_giros set creado_en = now() - interval '1 hour' where cliente_id = ca;

  -- 3) Con cupón activo no gira de nuevo (ni desde otro dispositivo); ve su cupón.
  perform set_config('test.premio', 'pct20', true);
  r := public.ruleta_girar(t1, d1, carrito);
  assert (r ->> 'repetido')::boolean and r ->> 'codigo' = cod and r ->> 'estado' = 'activo', r::text;
  r := public.ruleta_girar(t1, d3, carrito);
  assert (r ->> 'repetido')::boolean and r ->> 'codigo' = cod, 'otro dispositivo, mismo cliente';
  r := public.ruleta_estado(t1, d1);
  assert r ->> 'estado' = 'activo' and r ->> 'codigo' = cod and (r ->> 'porcentaje')::int = 15, r::text;
  assert (select count(*) from public.ruleta_giros where cliente_id = ca) = 1, 'sin giros nuevos';

  -- 4) Mismo dispositivo con otro teléfono: bloqueado 24 h. Otro cliente y dispositivo: libre.
  assert public.ruleta_estado(t2, d1) ->> 'estado' = 'bloqueado', 'estado bloqueado';
  assert public.ruleta_girar(t2, d1, carrito) ->> 'error' = 'bloqueado', 'girar bloqueado';
  assert public.ruleta_estado(t3, d3) ->> 'estado' = 'disponible', 'otro cliente disponible';

  -- 5) Pedido con el cupón: 300 - 15 % = 255; el cupón queda reservado para el pedido.
  r := public.registro_web_pedido_enviar(t1, true, pedido);
  assert (r ->> 'cupon_aplicado')::boolean and r ->> 'ruleta_codigo' = cod and (r ->> 'ruleta_porcentaje')::int = 15, r::text;
  select * into p from public.pedidos_web where codigo = 'W-CU2AA';
  assert p.subtotal = 300 and p.descuento = 45 and p.total = 255 and p.cupon and p.ruleta_codigo = cod
     and coalesce(array_length(p.alertas, 1), 0) = 0, 'pedido con cupón: ' || p.alertas::text;
  select * into g from public.ruleta_giros where codigo = cod;
  assert g.estado = 'reservado' and g.pedido_codigo = 'W-CU2AA', 'cupón reservado';
  r := public.ruleta_estado(t1, d1);
  assert r ->> 'estado' = 'reservado' and r ->> 'pedido_codigo' = 'W-CU2AA' and r ->> 'codigo' = cod, r::text;
  assert (public.ruleta_girar(t1, d1, carrito) ->> 'repetido')::boolean, 'reservado: no gira';

  -- 6) Otro pedido mientras está reservado: no se reutiliza el cupón.
  r := public.registro_web_pedido_enviar(t1, true, pedido || '{"codigo":"W-CU3BB","total":300}');
  select * into p from public.pedidos_web where codigo = 'W-CU3BB';
  assert not p.cupon and p.total = 300 and p.ruleta_codigo = '' and array_length(p.alertas, 1) = 1, p.alertas::text;

  -- 7) Studio descarta el pedido: el cupón vuelve a estar activo.
  update public.pedidos_web set estado = 'descartado' where codigo = 'W-CU2AA';
  select * into g from public.ruleta_giros where codigo = cod;
  assert g.estado = 'activo' and g.pedido_codigo = '', 'descartado: cupón activo otra vez';
  -- Descartar un pedido sin cupón no toca nada.
  update public.pedidos_web set estado = 'descartado' where codigo = 'W-CU3BB';
  assert (select estado from public.ruleta_giros where codigo = cod) = 'activo', 'sin efectos colaterales';

  -- 8) Con tarjeta no se aplica y el cupón sigue activo; sin aplicarlo con Yape: alerta.
  r := public.registro_web_pedido_enviar(t1, true, pedido || '{"codigo":"W-CU4CC","tarjeta":true,"total":300}');
  select * into p from public.pedidos_web where codigo = 'W-CU4CC';
  assert p.pago_con_tarjeta and not p.cupon and p.total = 300 and coalesce(array_length(p.alertas, 1), 0) = 0, 'tarjeta';
  assert (select estado from public.ruleta_giros where codigo = cod) = 'activo', 'tarjeta no consume';
  r := public.registro_web_pedido_enviar(t1, false, pedido || '{"codigo":"W-CU5DD","total":300}');
  select * into p from public.pedidos_web where codigo = 'W-CU5DD';
  assert not p.cupon and array_length(p.alertas, 1) = 1 and p.alertas[1] like '%' || cod || '%', p.alertas::text;
  -- Validar una compra SIN el cupón no lo canjea ni libera la ruleta (sigue con cupón activo).
  update public.pedidos_web set estado = 'validado' where codigo = 'W-CU4CC';
  assert (select estado from public.ruleta_giros where codigo = cod) = 'activo', 'compra sin cupón no canjea';
  assert public.ruleta_estado(t1, d1) ->> 'estado' = 'activo', 'sigue con su cupón';

  -- 9) Pedido con el cupón y Studio lo valida: canjeado y puede volver a girar.
  r := public.registro_web_pedido_enviar(t1, true, pedido || '{"codigo":"W-CU6EE"}');
  assert (select estado from public.ruleta_giros where codigo = cod) = 'reservado', 'reservado de nuevo';
  update public.pedidos_web set estado = 'esperando_pago' where codigo = 'W-CU6EE';
  assert (select estado from public.ruleta_giros where codigo = cod) = 'reservado', 'esperando pago: sigue reservado';
  update public.pedidos_web set estado = 'validado' where codigo = 'W-CU6EE';
  select * into g from public.ruleta_giros where codigo = cod;
  assert g.estado = 'canjeado' and g.canjeado_en is not null, 'canjeado al validar';
  assert public.ruleta_estado(t1, d1) ->> 'estado' = 'disponible', 'canjeado: puede girar otra vez';
  -- Un cupón canjeado ya no aplica.
  r := public.registro_web_pedido_enviar(t1, true, pedido || '{"codigo":"W-CU7FF","total":300}');
  assert not (r ->> 'cupon_aplicado')::boolean, 'canjeado no aplica';

  -- 10) Nuevo giro sin premio: espera una compra validada posterior.
  perform set_config('test.premio', 'sin_premio', true);
  r := public.ruleta_girar(t1, d1, carrito);
  assert r ->> 'estado' = 'sin_premio' and r ->> 'codigo' = '', r::text;
  assert (select count(*) from public.ruleta_giros where cliente_id = ca) = 2, 'segundo giro';
  assert not exists (select 1 from public.clientes_web_correos where cliente_id = ca and tipo = 'cupon_ruleta' and ref <> cod), 'sin premio: sin correo';
  assert (public.ruleta_girar(t1, d1, carrito) ->> 'repetido')::boolean, 'sin premio: no gira';
  -- Un pedido anterior al giro, validado ahora, no cuenta; uno posterior validado, sí.
  update public.pedidos_web set estado = 'validado' where codigo = 'W-CU5DD';
  assert public.ruleta_estado(t1, d1) ->> 'estado' = 'sin_premio', 'pedido anterior no libera';
  r := public.registro_web_pedido_enviar(t1, false, pedido || '{"codigo":"W-CU8GG","total":300}');
  update public.pedidos_web set creado_en = now() + interval '1 minute' where codigo = 'W-CU8GG';
  assert public.ruleta_estado(t1, d1) ->> 'estado' = 'sin_premio', 'pendiente no libera';
  update public.pedidos_web set estado = 'validado' where codigo = 'W-CU8GG';
  assert public.ruleta_estado(t1, d1) ->> 'estado' = 'disponible', 'compra validada libera la ruleta';

  -- 11) Cupón vencido sin usar: no aplica y espera una compra validada.
  perform set_config('test.premio', 'pct10', true);
  r := public.ruleta_girar(t3, d3, carrito);
  update public.ruleta_giros set vence_en = now() - interval '1 minute', creado_en = now() - interval '1 hour' where cliente_id = cc;
  r := public.ruleta_estado(t3, d3);
  assert r ->> 'estado' = 'vencido' and (r ->> 'codigo') ~ '^NAV-', r::text;
  r := public.registro_web_pedido_enviar(t3, true, pedido || '{"codigo":"W-CU9HH","total":300}');
  select * into p from public.pedidos_web where codigo = 'W-CU9HH';
  assert not p.cupon and p.total = 300, 'vencido no aplica';
  update public.pedidos_web set estado = 'validado' where codigo = 'W-CU9HH';
  assert public.ruleta_estado(t3, d3) ->> 'estado' = 'disponible', 'vencido + compra validada: libre';

  -- 12) Códigos únicos y con formato; frenos y permisos.
  begin
    insert into public.ruleta_giros (cliente_id, codigo) values (cc, cod);
    raise exception 'debió rechazar código repetido';
  exception when unique_violation then null;
  end;
  begin
    insert into public.ruleta_giros (cliente_id, codigo) values (cc, 'NAV-12');
    raise exception 'debió rechazar código mal formado';
  exception when check_violation then null;
  end;
  delete from public.ruleta_giros where cliente_id = ca;
  for n in 1..3 loop
    insert into public.ruleta_giros (cliente_id, estado, pedido_codigo) values (ca, 'canjeado', 'W-X');
  end loop;
  assert public.ruleta_girar(t1, d1, carrito) ->> 'error' = 'limite', 'freno de 3 giros en 24 h';
  assert not has_table_privilege('anon', 'public.ruleta_giros', 'select'), 'anon sin lectura';
  assert not has_function_privilege('anon', 'public._ruleta_nuevo_codigo()', 'execute'), 'código interno no expuesto';
  assert not has_function_privilege('anon', 'public._ruleta_situacion(public.ruleta_giros)', 'execute'), 'situación interna no expuesta';
  assert has_function_privilege('anon', 'public.ruleta_girar(text, text, jsonb)', 'execute'), 'anon puede girar';

  raise notice 'ruleta con cupones: todas las pruebas OK';
end;
$$;
