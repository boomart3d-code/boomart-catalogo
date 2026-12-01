-- Pruebas de la tabla privada de pesos (migración 202612010004).
-- Correr dentro de begin ... rollback, después de 202612010003 y 202612010004.
-- Los pesos de esta prueba son de EJEMPLO, inventados para probar el mecanismo: no son los reales.
do $$
declare n int; v text; cnt jsonb := '{}'::jsonb; total int := 200000; ok boolean;
  t1 text := repeat('q', 64); d1 text := repeat('a7', 16); r jsonb;
  ejemplo jsonb := '{"pct5": 4000, "pct10": 3000, "otra_vez": 1000, "pct15": 1000, "pct20": 600, "pct25": 400}';
begin
  -- Tabla vacía: no hay premio por defecto, el sorteo falla.
  delete from public.ruleta_pesos;
  begin
    perform public._ruleta_sortear(false);
    ok := false;
  exception when others then ok := true;
  end;
  assert ok, 'sin pesos el sorteo debe fallar';

  -- Con pesos de ejemplo, el sorteo respeta la tabla (±0,4 puntos en 200 000 tiradas).
  insert into public.ruleta_pesos (premio, peso) select key, value::int from jsonb_each_text(ejemplo);
  for n in 1..total loop
    v := public._ruleta_sortear(false);
    cnt := jsonb_set(cnt, array[v], to_jsonb(coalesce((cnt ->> v)::int, 0) + 1));
  end loop;
  raise notice 'reparto de ejemplo: %', cnt;
  for v in select key from jsonb_each_text(ejemplo) loop
    assert abs(coalesce((cnt ->> v)::int, 0) - total * (ejemplo ->> v)::numeric / 10000) < total * 0.004,
      v || ': ' || cnt::text;
  end loop;

  -- Con los regiros agotados, «otra_vez» queda fuera.
  for n in 1..3000 loop
    assert public._ruleta_sortear(true) <> 'otra_vez', 'tope sin regiro';
  end loop;

  -- Un premio con peso 0 nunca sale.
  update public.ruleta_pesos set peso = 0 where premio = 'pct25';
  for n in 1..20000 loop
    assert public._ruleta_sortear(false) <> 'pct25', 'peso 0 no debe salir';
  end loop;
  update public.ruleta_pesos set peso = 400 where premio = 'pct25';

  -- El público no puede leer la tabla.
  begin
    set local role anon;
    perform 1 from public.ruleta_pesos limit 1;
    ok := false;
  exception when insufficient_privilege then ok := true;
  end;
  reset role;
  assert ok, 'anon no debe leer ruleta_pesos';

  -- Un giro completo sigue terminando con cupón.
  perform public.registro_web_guardar(t1, jsonb_build_object('full_name', 'Prueba Pesos', 'phone', '987900333',
     'email', 'pesos@ejemplo.com', 'document_type', 'dni', 'document_number', '87900333', 'delivery_method', 'pickup'), 'checkout');
  for n in 1..40 loop
    r := public.ruleta_girar(t1, d1, '[{"id":"x","cantidad":1,"precio":10}]'::jsonb);
    exit when r ->> 'estado' <> 'regiro';
  end loop;
  assert r ->> 'estado' = 'activo' and (r ->> 'codigo') ~ '^NAV-[0-9]{6}$'
     and (r ->> 'porcentaje')::int in (5, 10, 15, 20, 25), r::text;
  raise notice 'pesos privados: todas las pruebas OK';
end;
$$;
