-- Pruebas del sorteo sin perdedores (migración 202612010003). Correr dentro de begin ... rollback.
do $$
declare n int; v text; cnt jsonb := '{}'::jsonb;
  t1 text := repeat('w', 64); d1 text := repeat('e5', 16); r jsonb;
begin
  -- 100 000 tiradas: 40 / 45 / 8 / 5 / 2 (±0,6 puntos) y nunca «sin premio».
  for n in 1..100000 loop
    v := public._ruleta_sortear(false);
    cnt := jsonb_set(cnt, array[v], to_jsonb(coalesce((cnt ->> v)::int, 0) + 1));
  end loop;
  assert cnt ->> 'sin_premio' is null, 'no existe sin premio: ' || cnt::text;
  assert abs((cnt ->> 'pct10')::int - 40000) < 600, cnt::text;
  assert abs((cnt ->> 'pct5')::int - 45000) < 600, cnt::text;
  assert abs((cnt ->> 'otra_vez')::int - 8000) < 600, cnt::text;
  assert abs((cnt ->> 'pct15')::int - 5000) < 600, cnt::text;
  assert abs((cnt ->> 'pct20')::int - 2000) < 600, cnt::text;
  raise notice 'probabilidades sin perdedores: %', cnt;
  for n in 1..3000 loop
    assert public._ruleta_sortear(true) not in ('otra_vez', 'sin_premio'), 'tope sin regiro';
  end loop;

  -- Un giro completo siempre termina con cupón (girando hasta salir de «Gira otra vez»).
  perform public.registro_web_guardar(t1, jsonb_build_object('full_name', 'Prueba Premio', 'phone', '987900111',
     'email', 'premio@ejemplo.com', 'document_type', 'dni', 'document_number', '87900111', 'delivery_method', 'pickup'), 'checkout');
  for n in 1..25 loop
    r := public.ruleta_girar(t1, d1, '[{"id":"x","cantidad":1,"precio":10}]'::jsonb);
    exit when r ->> 'estado' <> 'regiro';
  end loop;
  assert r ->> 'estado' = 'activo' and (r ->> 'codigo') ~ '^NAV-[0-9]{6}$' and (r ->> 'porcentaje')::int in (5, 10, 15, 20), r::text;
  raise notice 'sin perdedores: todas las pruebas OK';
end;
$$;
