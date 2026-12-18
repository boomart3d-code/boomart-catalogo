-- Prueba de panel_venta (registrar venta desde el teléfono). Base DESCARTABLE, datos ficticios.
begin;
create function pg_temp.ok(result boolean, expectation text) returns void language plpgsql as $$
begin
  if result is distinct from true then raise exception 'Falla: %', expectation; end if;
  raise notice 'OK: %', expectation;
end;
$$;
create function pg_temp.motivo(p_sql text) returns text language plpgsql as $$
declare h text; m text;
begin
  execute p_sql; return 'sin_error';
exception when others then
  get stacked diagnostics h = pg_exception_hint, m = message_text;
  return coalesce(nullif(h, ''), 'error:' || m);
end;
$$;

insert into public.customer_profile_submissions(import_code, status, full_name, phone, document_type, document_number, email,
  delivery_method, shalom_name, shalom_address, shalom_department, shalom_province, shalom_district,
  ship_to_other, recipient_name, recipient_document_number, recipient_phone)
values ('BA-AB12-CD34', 'complete', 'Cliente Ficticio Uno', '911111111', 'dni', '40000000', 'uno@example.test',
        'shalom', 'Shalom Trujillo Centro', 'Av. España 123', 'La Libertad', 'Trujillo', 'Trujillo',
        true, 'Receptora Ficticia', '41000000', '922222222'),
       ('BA-ZZ99-YY88', 'complete', 'Revocado Ficticio', '933333333', 'dni', '42000000', '', 'pickup',
        null, null, null, null, null, false, null, null, null);
update public.customer_profile_submissions set revoked_at = now() where import_code = 'BA-ZZ99-YY88';

set local role anon;
select pg_temp.ok(not has_function_privilege(current_user, 'public.panel_venta_crear(jsonb)', 'execute'), 'anon no crea ventas');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"email":"monica@envios.test"}', true);
select pg_temp.ok(pg_temp.motivo($$select public.panel_registros('')$$) like 'error:No autorizado%', 'Mónica no ve registros');
select pg_temp.ok(pg_temp.motivo($$select public.panel_venta_crear('{}')$$) like 'error:No autorizado%', 'Mónica no crea ventas');

select set_config('request.jwt.claims', '{"email":"admin@panel.test"}', true);
select pg_temp.ok(jsonb_array_length(public.panel_registros('')) = 1, 'registros recientes sin revocados');
select pg_temp.ok(public.panel_registros('ab12cd34') -> 0 ->> 'import_code' = 'BA-AB12-CD34', 'busca por código sin guiones');
select pg_temp.ok(public.panel_registros('911 111 111') -> 0 ->> 'full_name' = 'Cliente Ficticio Uno', 'busca por teléfono');
select pg_temp.ok(pg_temp.motivo($$select public.panel_venta_crear('{"registro":"BA-ZZ99-YY88","items":[{"nombre":"Llavero","precio":10}]}')$$) = 'registro', 'registro revocado no sirve');
select pg_temp.ok(pg_temp.motivo($$select public.panel_venta_crear('{"registro":"BA-AB12-CD34","items":[]}')$$) = 'items', 'sin productos');
select pg_temp.ok(pg_temp.motivo($$select public.panel_venta_crear('{"registro":"BA-AB12-CD34","items":[{"nombre":"Llavero","precio":10}],"descuento":20}')$$) = 'descuento', 'descuento mayor al total');
select pg_temp.ok(pg_temp.motivo($$select public.panel_venta_crear('{"registro":"BA-AB12-CD34","items":[{"nombre":"Llavero","precio":10}],"pago_monto":20,"pago_medio":"yape"}')$$) = 'pago', 'pago mayor al total');
select pg_temp.ok(pg_temp.motivo($$select public.panel_venta_crear('{"registro":"BA-AB12-CD34","items":[{"nombre":"Llavero","precio":10}],"pago_monto":5}')$$) = 'pago', 'pago sin medio');

select pg_temp.ok((public.panel_venta_crear(jsonb_build_object(
  'registro', 'ba-ab12-cd34',
  'items', jsonb_build_array(
     jsonb_build_object('id', 'templo-leo', 'nombre', 'Templo de Leo', 'variante', 'Templo solo', 'variante_clave', 'temple', 'precio', 100, 'cantidad', 1),
     jsonb_build_object('id', '', 'nombre', 'Figura personalizada', 'precio', 60, 'cantidad', 2, 'foto', 'https://ejemplo.test/f.jpg')),
  'descuento', 20, 'pago_monto', 100, 'pago_medio', 'yape', 'plazo', '5 días hábiles', 'fecha_entrega', '2026-12-28',
  'nota', 'Prueba')) ->> 'codigo') ~ '^W-[A-HJ-NP-Z2-9]{5}$', 'crea el pedido con código W-');
reset role;
select pg_temp.ok((select subtotal = 220 and descuento = 20 and total = 200 and monto_a_pagar = 100 and modalidad = 'adelanto'
                          and metodo_pago = 'yape' and pago_verificado and origen = 'panel' and estado = 'por_validar'
                     from public.pedidos_web), 'montos, adelanto y origen panel');
select pg_temp.ok((select cliente ->> 'import_code' = 'BA-AB12-CD34' and cliente ->> 'delivery_method' = 'shalom'
                          and (cliente ->> 'ship_to_other')::boolean and cliente ->> 'recipient_name' = 'Receptora Ficticia'
                     from public.pedidos_web), 'cliente con las claves del registro y destinatario');
select pg_temp.ok((select items -> 1 ->> 'id' = '' and (items -> 1 ->> 'personalizado')::boolean and (items -> 1 ->> 'subtotal')::numeric = 120
                     from public.pedidos_web), 'producto personalizado');
select pg_temp.ok((select extras ->> 'plazo' = '5 días hábiles' and extras ->> 'fecha_entrega' = '2026-12-28'
                          and (extras ->> 'descuento_manual')::numeric = 20 from public.pedidos_web), 'plazo, fecha y descuento en extras');
select pg_temp.ok((select destino like 'Shalom — La Libertad%' from public.pedidos_web), 'destino armado');
rollback;
