-- Prueba de enlaces de compra. Base DESCARTABLE, datos ficticios.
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
create temp table t(k text primary key, v text);
grant all on t to authenticated, anon;

-- Permisos
set local role anon;
select pg_temp.ok(not has_function_privilege(current_user, 'public.panel_enlace_crear(jsonb)', 'execute'), 'anon no crea enlaces');
select pg_temp.ok(not has_table_privilege(current_user, 'public.enlaces_compra', 'select'), 'anon no lee la tabla');
select pg_temp.ok(public.enlace_publico('ZZZZZZ') ->> 'estado' = 'no_existe', 'anon consulta un enlace inexistente');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"email":"monica@envios.test"}', true);
select pg_temp.ok(pg_temp.motivo($$select public.panel_enlace_crear('{"nombre":"Casco","precio":100}')$$) like 'error:No autorizado%', 'otra cuenta no crea enlaces');

-- Adrián crea enlaces
select set_config('request.jwt.claims', '{"email":"admin@panel.test"}', true);
select pg_temp.ok(pg_temp.motivo($$select public.panel_enlace_crear('{"nombre":"C","precio":100}')$$) = 'nombre', 'pide nombre');
select pg_temp.ok(pg_temp.motivo($$select public.panel_enlace_crear('{"nombre":"Casco"}')$$) = 'precio', 'pide precio');
insert into t select 'a', public.panel_enlace_crear('{"nombre":"Casco espartano personalizado","precio":590,"cantidad":3,"foto":"https://x.test/c.jpg"}') ->> 'codigo';
insert into t select 'b', public.panel_enlace_crear('{"nombre":"Escudo personalizado","precio":490}') ->> 'codigo';
insert into t select 'c', public.panel_enlace_crear('{"nombre":"Broche personalizado","precio":90}') ->> 'codigo';
select pg_temp.ok((select v ~ '^[A-HJ-NP-Z2-9]{6}$' from t where k = 'a'), 'código de 6 letras');
select pg_temp.ok(jsonb_array_length(public.panel_enlaces()) = 3, 'lista de enlaces');
select pg_temp.ok(public.panel_enlace_anular((select v from t where k = 'c')), 'anular');
reset role;

-- Público
set local role anon;
select pg_temp.ok((public.enlace_publico((select v from t where k = 'a')) ->> 'disponible')::boolean
                  and (public.enlace_publico((select v from t where k = 'a')) ->> 'precio')::numeric = 590, 'enlace disponible con su precio');
select pg_temp.ok(not (public.enlace_publico((select v from t where k = 'a')) ? 'creado_por'), 'no revela quién lo creó');
select pg_temp.ok(public.enlace_publico((select v from t where k = 'c')) ->> 'estado' = 'anulado', 'anulado no disponible');
reset role;

-- Pedido manual (Yape) con precio manipulado: se rechaza
select pg_temp.ok(pg_temp.motivo(format($$insert into public.pedidos_web(codigo, items) values ('W-MANIP',
  '[{"id":"enlace:%s","nombre":"Casco","precio":10,"cantidad":3}]')$$, (select v from t where k = 'a'))) = 'enlace',
  'Yape con precio manipulado: rechazado');
select pg_temp.ok(pg_temp.motivo(format($$insert into public.pedidos_web(codigo, items) values ('W-CANT1',
  '[{"id":"enlace:%s","nombre":"Casco","precio":590,"cantidad":1}]')$$, (select v from t where k = 'a'))) = 'enlace',
  'Yape con cantidad distinta: rechazado');
-- Pedido manual correcto
insert into public.pedidos_web(codigo, items) select 'W-OK001',
  jsonb_build_array(jsonb_build_object('id', 'enlace:' || v, 'nombre', 'X', 'precio', 590, 'cantidad', 3)) from t where k = 'a';
select pg_temp.ok((select estado = 'usado' and pedido_codigo = 'W-OK001' from public.enlaces_compra where codigo = (select v from t where k = 'a')),
  'enlace queda usado con su W-');
select pg_temp.ok((select items -> 0 ->> 'nombre' = 'Casco espartano personalizado' and (items -> 0 ->> 'personalizado')::boolean
                          and items -> 0 ->> 'foto' = 'https://x.test/c.jpg' and extras -> 'enlaces' ->> 0 = (select v from t where k = 'a')
                   from public.pedidos_web where codigo = 'W-OK001'), 'el pedido lleva nombre, foto y código del enlace');
-- Segundo uso: rechazado
select pg_temp.ok(pg_temp.motivo(format($$insert into public.pedidos_web(codigo, items) values ('W-DOBLE',
  '[{"id":"enlace:%s","nombre":"Casco","precio":590,"cantidad":3}]')$$, (select v from t where k = 'a'))) = 'enlace',
  'un solo uso: segundo pedido rechazado');
-- Anulado: rechazado
select pg_temp.ok(pg_temp.motivo(format($$insert into public.pedidos_web(codigo, items) values ('W-ANUL1',
  '[{"id":"enlace:%s","nombre":"Broche","precio":90,"cantidad":1}]')$$, (select v from t where k = 'c'))) = 'enlace',
  'anulado: rechazado');
-- Descartar en Studio libera el enlace
update public.pedidos_web set estado = 'descartado' where codigo = 'W-OK001';
select pg_temp.ok((select estado = 'activo' and pedido_codigo = '' from public.enlaces_compra where codigo = (select v from t where k = 'a')),
  'descartar el pedido libera el enlace');

-- Tarjeta: si no cuadra NO se rechaza (ya se cobró), entra con alerta
insert into public.pedidos_web(codigo, items, pago_pasarela, pago_con_tarjeta) select 'W-TARJ1',
  jsonb_build_array(jsonb_build_object('id', 'enlace:' || v, 'nombre', 'X', 'precio', 90, 'cantidad', 1)), 'culqi', true from t where k = 'c';
select pg_temp.ok((select array_length(alertas, 1) = 1 from public.pedidos_web where codigo = 'W-TARJ1'), 'tarjeta con enlace anulado: entra con alerta');
insert into public.pedidos_web(codigo, items, pago_pasarela, pago_con_tarjeta) select 'W-TARJ2',
  jsonb_build_array(jsonb_build_object('id', 'enlace:' || v, 'nombre', 'X', 'precio', 490, 'cantidad', 1)), 'culqi', true from t where k = 'b';
select pg_temp.ok((select coalesce(array_length(alertas, 1), 0) = 0 from public.pedidos_web where codigo = 'W-TARJ2')
                  and (select estado = 'usado' and pedido_codigo = 'W-TARJ2' from public.enlaces_compra where codigo = (select v from t where k = 'b')),
                  'tarjeta correcta: sin alerta y enlace usado');
-- Vencido
update public.enlaces_compra set vence_en = now() - interval '1 minute' where codigo = (select v from t where k = 'a');
select pg_temp.ok(public.enlace_publico((select v from t where k = 'a')) ->> 'estado' = 'vencido', 'vencido se informa');
select pg_temp.ok(pg_temp.motivo(format($$insert into public.pedidos_web(codigo, items) values ('W-VENC1',
  '[{"id":"enlace:%s","nombre":"Casco","precio":590,"cantidad":3}]')$$, (select v from t where k = 'a'))) = 'enlace',
  'vencido: rechazado');
-- Pedido sin enlaces: no se toca
insert into public.pedidos_web(codigo, items) values ('W-NORM1', '[{"id":"templo-leo","nombre":"Templo","precio":100,"cantidad":1}]');
select pg_temp.ok((select items -> 0 ->> 'id' = 'templo-leo' from public.pedidos_web where codigo = 'W-NORM1'), 'pedidos normales intactos');
rollback;
