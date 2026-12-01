-- Pruebas del sorteo con premios 5/10/15/20/25 y sin perdedores (migración 202612010003).
-- Correr dentro de begin ... rollback, después de 202612010001 y 202612010002.
do $$
declare n int; v text; cnt jsonb := '{}'::jsonb; total int := 200000;
  t1 text := repeat('w', 64); d1 text := repeat('e5', 16); r jsonb; p public.pedidos_web%rowtype;
  t2 text := repeat('y', 64); d2 text := repeat('f6', 16); cod text;
  pedido jsonb := jsonb_build_object('codigo', 'W-PZ2AA', 'metodo', 'yape', 'metodo_label', 'Yape',
     'modalidad', 'total', 'tarjeta', false, 'destino', 'Recojo', 'total', 225, 'monto_a_pagar', 225,
     'items', jsonb_build_array(jsonb_build_object('id', 'x', 'nombre', 'Pieza', 'cantidad', 3, 'precio', 100)));
begin
  -- 200 000 tiradas: salen todos los premios, nunca «sin premio» y el descuento promedio queda en un
  -- rango razonable. (Las probabilidades exactas no se escriben aquí; desde 202612010004 viven en una
  -- tabla privada.)
  for n in 1..total loop
    v := public._ruleta_sortear(false);
    cnt := jsonb_set(cnt, array[v], to_jsonb(coalesce((cnt ->> v)::int, 0) + 1));
  end loop;
  assert cnt ->> 'sin_premio' is null, 'no existe sin premio: ' || cnt::text;
  assert (cnt ->> 'pct5') is not null and (cnt ->> 'pct10') is not null and (cnt ->> 'otra_vez') is not null
     and (cnt ->> 'pct15') is not null and (cnt ->> 'pct20') is not null and (cnt ->> 'pct25') is not null, cnt::text;
  assert (5.0 * (cnt ->> 'pct5')::int + 10 * (cnt ->> 'pct10')::int + 15 * (cnt ->> 'pct15')::int
          + 20 * (cnt ->> 'pct20')::int + 25 * (cnt ->> 'pct25')::int)
         / (total - (cnt ->> 'otra_vez')::int) between 6 and 10, 'promedio fuera de rango';
  for n in 1..3000 loop
    assert public._ruleta_sortear(true) not in ('otra_vez', 'sin_premio'), 'tope sin regiro';
  end loop;

  -- Un giro completo siempre termina con cupón.
  perform public.registro_web_guardar(t1, jsonb_build_object('full_name', 'Prueba Premio', 'phone', '987900111',
     'email', 'premio@ejemplo.com', 'document_type', 'dni', 'document_number', '87900111', 'delivery_method', 'pickup'), 'checkout');
  for n in 1..40 loop
    r := public.ruleta_girar(t1, d1, '[{"id":"x","cantidad":1,"precio":10}]'::jsonb);
    exit when r ->> 'estado' <> 'regiro';
  end loop;
  assert r ->> 'estado' = 'activo' and (r ->> 'codigo') ~ '^NAV-[0-9]{6}$'
     and (r ->> 'porcentaje')::int in (5, 10, 15, 20, 25), r::text;

  -- Premio de 25 % de punta a punta (sorteo controlado; se deshace con el rollback).
  execute $f$create or replace function public._ruleta_sortear(p_sin_regiro boolean default false)
    returns text language sql volatile set search_path = '' as $b$ select 'pct25'::text $b$ $f$;
  perform public.registro_web_guardar(t2, jsonb_build_object('full_name', 'Prueba Mayor', 'phone', '987900222',
     'email', 'mayor@ejemplo.com', 'document_type', 'dni', 'document_number', '87900222', 'delivery_method', 'pickup'), 'checkout');
  r := public.ruleta_girar(t2, d2, '[{"id":"x","cantidad":3,"precio":100}]'::jsonb);
  cod := r ->> 'codigo';
  assert r ->> 'resultado' = 'pct25' and r ->> 'estado' = 'activo' and (r ->> 'porcentaje')::int = 25, r::text;
  update public.ruleta_giros set creado_en = now() - interval '1 hour' where codigo = cod;
  r := public.registro_web_pedido_enviar(t2, true, pedido);
  select * into p from public.pedidos_web where codigo = 'W-PZ2AA';
  assert p.subtotal = 300 and p.descuento = 75 and p.total = 225 and p.cupon and p.ruleta_porcentaje = 25
     and p.ruleta_codigo = cod and coalesce(array_length(p.alertas, 1), 0) = 0, 'pedido con 25 %: ' || p.alertas::text;
  update public.pedidos_web set estado = 'validado' where codigo = 'W-PZ2AA';
  assert (select estado from public.ruleta_giros where codigo = cod) = 'canjeado', '25 % canjeado al validar';
  raise notice 'premios 5-25 por ciento: todas las pruebas OK';
end;
$$;
