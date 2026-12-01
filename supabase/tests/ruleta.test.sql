-- Pruebas de la ruleta de descuento (migración 202612010001). Correr dentro de
-- begin ... rollback, después de las migraciones del registro y de pedidos_web.
do $$
declare
  t1 text := repeat('r', 64);   -- cliente A, dispositivo 1
  t2 text := repeat('s', 64);   -- cliente B, dispositivo 1 (mismo celular, otro teléfono)
  t3 text := repeat('u', 64);   -- cliente C, dispositivo 3
  d1 text := repeat('a1', 16);
  d3 text := repeat('c3', 16);
  r jsonb; c public.clientes_web%rowtype; g public.ruleta_giros%rowtype; p public.pedidos_web%rowtype;
  n int; k int; v text;
  cnt jsonb := '{}'::jsonb;
  carrito jsonb := '[{"id":"templo-aries","cantidad":2,"precio":100},{"id":"tiara","cantidad":1,"precio":100}]'::jsonb;
  base jsonb := jsonb_build_object('full_name', 'Prueba Ruleta', 'phone', '+51 987 700 111',
     'email', 'ruleta@ejemplo.com', 'document_type', 'dni', 'document_number', '87700111',
     'delivery_method', 'pickup');
  pedido jsonb := jsonb_build_object(
     'codigo', 'W-RU2AA', 'metodo', 'yape', 'metodo_label', 'Yape', 'modalidad', 'total',
     'tarjeta', false, 'destino', 'Recojo coordinado', 'total', 255, 'monto_a_pagar', 255,
     'items', jsonb_build_array(
        jsonb_build_object('id', 'templo-aries', 'nombre', 'Templo de Aries', 'variante', 'Combo', 'variante_clave', 'combo', 'cantidad', 2, 'precio', 100),
        jsonb_build_object('id', 'tiara', 'nombre', 'Tiara de Ikki', 'cantidad', 1, 'precio', 100)));
begin
  -- 0) Probabilidades: 100 000 tiradas, cada resultado dentro de ±0,6 puntos de lo aprobado.
  for n in 1..100000 loop
    v := public._ruleta_sortear(false);
    cnt := jsonb_set(cnt, array[v], to_jsonb(coalesce((cnt ->> v)::int, 0) + 1));
  end loop;
  assert abs((cnt ->> 'pct10')::int - 40000) < 600, 'pct10 ' || cnt::text;
  assert abs((cnt ->> 'pct5')::int - 40000) < 600, 'pct5 ' || cnt::text;
  assert abs((cnt ->> 'otra_vez')::int - 8000) < 600, 'otra_vez ' || cnt::text;
  assert abs((cnt ->> 'pct15')::int - 5000) < 600, 'pct15 ' || cnt::text;
  assert abs((cnt ->> 'sin_premio')::int - 5000) < 600, 'sin_premio ' || cnt::text;
  assert abs((cnt ->> 'pct20')::int - 2000) < 600, 'pct20 ' || cnt::text;
  -- Con el tope de seguridad nunca sale "otra vez".
  for n in 1..2000 loop
    assert public._ruleta_sortear(true) <> 'otra_vez', 'tope sin regiro';
  end loop;
  raise notice 'probabilidades: %', cnt;

  perform public.registro_web_guardar(t1, base, 'checkout');
  perform public.registro_web_guardar(t2, base || '{"phone":"987700222","document_number":"87700222","email":"b@ejemplo.com"}', 'checkout');
  perform public.registro_web_guardar(t3, base || '{"phone":"987700333","document_number":"87700333","email":"c@ejemplo.com"}', 'checkout');
  select * into c from public.clientes_web where phone = '987700111';

  -- 1) Entradas inválidas.
  assert public.ruleta_estado(repeat('z', 64), d1) ->> 'error' = 'token', 'estado sin registro';
  assert public.ruleta_girar(repeat('z', 64), d1, carrito) ->> 'error' = 'token', 'girar sin registro';
  assert public.ruleta_girar(t1, 'xyz', carrito) ->> 'error' = 'dispositivo', 'dispositivo inválido';
  assert public.ruleta_girar(t1, d1, '[]'::jsonb) ->> 'error' = 'carrito', 'carrito vacío';
  assert (select count(*) from public.ruleta_giros) = 0, 'nada guardado';
  assert public.ruleta_estado(t1, d1) ->> 'estado' = 'disponible', 'disponible al inicio';

  -- 2) Girar hasta que salga un resultado fijo ("otra vez" deja volver a girar).
  for i in 1..60 loop
    k := i;
    r := public.ruleta_girar(t1, d1, carrito);
    assert (r ->> 'ok')::boolean, r::text;
    exit when r ->> 'estado' = 'fijo';
    assert r ->> 'resultado' = 'otra_vez' and r ->> 'estado' = 'regiro', r::text;
    assert public.ruleta_estado(t1, d1) ->> 'estado' = 'regiro', 'regiro visible al recargar';
  end loop;
  assert r ->> 'estado' = 'fijo', 'terminó fijo';
  select * into g from public.ruleta_giros where cliente_id = c.id;
  assert (select count(*) from public.ruleta_giros where cliente_id = c.id) = 1, 'un solo giro (los regiros no crean otro)';
  assert g.telefono = '987700111' and g.dispositivo_hash <> '' and g.dispositivo_hash <> d1, 'teléfono y hash del dispositivo';
  assert g.tiradas = k and array_length(g.historial, 1) = k, 'historial de tiradas';
  assert g.expira_en between now() + interval '23 hours' and now() + interval '25 hours', 'candado de 24 horas';
  assert g.porcentaje = case g.premio when 'pct5' then 5 when 'pct10' then 10 when 'pct15' then 15 when 'pct20' then 20 else 0 end, 'porcentaje coherente';

  -- 3) Candado: volver a girar devuelve el MISMO resultado, sin tirada nueva.
  r := public.ruleta_girar(t1, d1, carrito);
  assert (r ->> 'repetido')::boolean and r ->> 'premio' = g.premio and (r ->> 'tiradas')::int = g.tiradas, 'no gira de nuevo';
  r := public.ruleta_girar(t1, d3, carrito);  -- desde otro dispositivo, mismo teléfono
  assert (r ->> 'repetido')::boolean and r ->> 'premio' = g.premio, 'mismo teléfono en otro dispositivo';
  r := public.ruleta_estado(t1, d1);
  assert r ->> 'estado' = 'fijo' and r ->> 'premio' = g.premio, 'estado al reabrir la página';

  -- 4) Mismo dispositivo con otro teléfono: bloqueado.
  assert public.ruleta_estado(t2, d1) ->> 'estado' = 'bloqueado', 'estado bloqueado';
  assert public.ruleta_girar(t2, d1, carrito) ->> 'error' = 'bloqueado', 'girar bloqueado';
  -- Otro cliente en otro dispositivo sí puede.
  assert public.ruleta_estado(t3, d3) ->> 'estado' = 'disponible', 'otro cliente disponible';

  -- 5) Pedido con el premio: forzamos 15 % para verificar montos (300 - 15 % = 255).
  update public.ruleta_giros set premio = 'pct15', porcentaje = 15, estado = 'fijo' where id = g.id;
  r := public.registro_web_pedido_enviar(t1, true, pedido);
  assert (r ->> 'ok')::boolean and (r ->> 'cupon_aplicado')::boolean and (r ->> 'ruleta_porcentaje')::int = 15, r::text;
  select * into p from public.pedidos_web where codigo = 'W-RU2AA';
  assert p.subtotal = 300 and p.descuento = 45 and p.total = 255 and p.cupon and p.ruleta_porcentaje = 15, 'montos con 15 %';
  assert coalesce(array_length(p.alertas, 1), 0) = 0, 'sin alertas: ' || p.alertas::text;
  select * into g from public.ruleta_giros where id = g.id;
  assert g.estado = 'usado' and g.pedido_codigo = 'W-RU2AA' and g.usado_en is not null, 'giro usado';
  select * into c from public.clientes_web where id = c.id;
  assert c.pedidos_web = 1 and c.carrito = '[]'::jsonb, 'pedido registrado en el cliente';
  -- Ya usado: la siguiente compra puede girar de nuevo.
  assert public.ruleta_estado(t1, d1) ->> 'estado' = 'disponible', 'nueva compra, nuevo giro';

  -- 6) Pedir descuento sin premio vigente: sin descuento y con alerta.
  r := public.registro_web_pedido_enviar(t1, true, pedido || '{"codigo":"W-RU3BB","total":300}');
  select * into p from public.pedidos_web where codigo = 'W-RU3BB';
  assert not p.cupon and p.total = 300 and p.ruleta_porcentaje = 0 and array_length(p.alertas, 1) = 1, p.alertas::text;

  -- 7) Con tarjeta: no aplica y el premio no se consume.
  r := public.ruleta_girar(t1, d1, carrito);
  select * into g from public.ruleta_giros where cliente_id = c.id and estado <> 'usado';
  update public.ruleta_giros set premio = 'pct10', porcentaje = 10, estado = 'fijo' where id = g.id;
  r := public.registro_web_pedido_enviar(t1, true, pedido || '{"codigo":"W-RU4CC","tarjeta":true,"total":300}');
  select * into p from public.pedidos_web where codigo = 'W-RU4CC';
  assert p.pago_con_tarjeta and not p.cupon and p.total = 300 and coalesce(array_length(p.alertas, 1), 0) = 0, 'tarjeta';
  assert (select estado from public.ruleta_giros where id = g.id) = 'fijo', 'premio sigue vigente tras tarjeta';

  -- 8) Tenía premio pero el pedido llegó sin descuento: se avisa a BoomArt.
  r := public.registro_web_pedido_enviar(t1, false, pedido || '{"codigo":"W-RU5DD","total":300}');
  select * into p from public.pedidos_web where codigo = 'W-RU5DD';
  assert not p.cupon and p.total = 300 and array_length(p.alertas, 1) = 1, p.alertas::text;

  -- 9) Total manipulado: se recalcula en el servidor y se alerta.
  r := public.registro_web_pedido_enviar(t1, true, pedido || '{"codigo":"W-RU6EE","total":1}');
  select * into p from public.pedidos_web where codigo = 'W-RU6EE';
  assert p.cupon and p.total = 270 and p.ruleta_porcentaje = 10 and array_length(p.alertas, 1) = 1, p.alertas::text;

  -- 10) Premio vencido: no aplica.
  r := public.ruleta_girar(t3, d3, carrito);
  update public.ruleta_giros set estado = 'fijo', premio = 'pct20', porcentaje = 20, expira_en = now() - interval '1 minute'
   where cliente_id = (select id from public.clientes_web where phone = '987700333');
  r := public.registro_web_pedido_enviar(t3, true, pedido || '{"codigo":"W-RU7FF","total":240}');
  select * into p from public.pedidos_web where codigo = 'W-RU7FF';
  assert not p.cupon and p.total = 300, 'vencido no aplica';
  assert public.ruleta_estado(t3, d3) ->> 'estado' = 'disponible', 'vencido: puede girar otra vez';

  -- 11) Freno: hasta 3 giros por cliente en 24 horas.
  delete from public.ruleta_giros where cliente_id = c.id;
  for n in 1..3 loop
    insert into public.ruleta_giros (cliente_id, telefono, dispositivo_hash, estado, pedido_codigo)
    values (c.id, c.phone, 'x', 'usado', 'W-X');
  end loop;
  assert public.ruleta_girar(t1, d1, carrito) ->> 'error' = 'limite', 'freno por cliente';

  -- 12) El navegador no puede leer ni escribir la tabla.
  assert not has_table_privilege('anon', 'public.ruleta_giros', 'select'), 'anon sin lectura';
  assert not has_table_privilege('authenticated', 'public.ruleta_giros', 'insert'), 'authenticated sin escritura';
  assert has_function_privilege('anon', 'public.ruleta_girar(text, text, jsonb)', 'execute'), 'anon puede girar';
  assert not has_function_privilege('anon', 'public._ruleta_sortear(boolean)', 'execute'), 'sorteo interno no expuesto';

  -- 13) IP: se toma la primera de x-forwarded-for y solo se guarda su hash.
  assert public._ruleta_ip_hash() = '', 'sin cabeceras, sin IP';
  perform set_config('request.headers', '{"x-forwarded-for":"190.1.2.3, 10.0.0.1"}', true);
  assert public._ruleta_ip_hash() = encode(extensions.digest('boomart-ruleta-ip:190.1.2.3', 'sha256'), 'hex'), 'hash de IP';

  raise notice 'ruleta: todas las pruebas OK';
end;
$$;
