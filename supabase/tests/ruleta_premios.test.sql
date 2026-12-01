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
  -- 200 000 tiradas: 48,97 / 26,79 / 15 / 4,62 / 2,77 / 1,85 (±0,4 puntos) y nunca «sin premio».
  for n in 1..total loop
    v := public._ruleta_sortear(false);
    cnt := jsonb_set(cnt, array[v], to_jsonb(coalesce((cnt ->> v)::int, 0) + 1));
  end loop;
  assert cnt ->> 'sin_premio' is null, 'no existe sin premio: ' || cnt::text;
  assert abs((cnt ->> 'pct5')::int  - total * 0.4897) < total * 0.004, cnt::text;
  assert abs((cnt ->> 'pct10')::int - total * 0.2679) < total * 0.004, cnt::text;
  assert abs((cnt ->> 'otra_vez')::int - total * 0.15) < total * 0.004, cnt::text;
  assert abs((cnt ->> 'pct15')::int - total * 0.0462) < total * 0.004, cnt::text;
  assert abs((cnt ->> 'pct20')::int - total * 0.0277) < total * 0.004, cnt::text;
  assert abs((cnt ->> 'pct25')::int - total * 0.0185) < total * 0.004, cnt::text;
  -- Descuento promedio por cupón (sin contar «Gira otra vez»): ≈ 8,04 %.
  assert abs((5.0 * (cnt ->> 'pct5')::int + 10 * (cnt ->> 'pct10')::int + 15 * (cnt ->> 'pct15')::int
              + 20 * (cnt ->> 'pct20')::int + 25 * (cnt ->> 'pct25')::int)
             / (total - (cnt ->> 'otra_vez')::int) - 8.04) < 0.1, 'promedio ≈ 8,04 %';
  raise notice 'probabilidades: %', cnt;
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
