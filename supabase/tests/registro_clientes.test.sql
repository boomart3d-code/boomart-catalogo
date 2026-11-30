-- Pruebas del registro público de clientes (migraciones 202610140001 y 202610140002).
-- Se ejecutan en una base descartable (imagen de Supabase Postgres) con run-registro-clientes.sh.
-- NUNCA contra producción: borran y recrean las dos tablas.
\set ON_ERROR_STOP on
\set QUIET on
set client_min_messages = notice;

drop table if exists public.customer_profile_events, public.customer_profile_submissions cascade;
drop schema if exists t cascade;

-- En Supabase real auth.jwt() lo crea GoTrue; aquí se define igual para la base descartable.
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
$$;
grant execute on function auth.jwt() to anon, authenticated, service_role;
grant usage on schema auth to anon, authenticated, service_role;

create or replace function public.panel_es_admin()
returns boolean language sql stable set search_path = '' as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'boomart.3d@gmail.com';
$$;

\i /tmp/202610140001_registro_clientes.sql
\i /tmp/202610140002_registro_clientes_endurecer.sql

create schema t;
grant usage on schema t to anon, authenticated, service_role;
create or replace function t.ok(c boolean, m text) returns void language plpgsql as $$
begin
  if c is not true then raise exception 'FALLA: %', m; end if;
  raise notice '  [ok] %', m;
end $$;
grant execute on function t.ok(boolean, text) to anon, authenticated, service_role;

-- datos válidos de base; cada prueba cambia lo que necesita
create or replace function t.datos(p jsonb default '{}') returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'full_name', 'María Pérez López', 'phone', '+51 987 721 954', 'email', 'maria@ejemplo.com',
    'document_type', 'dni', 'document_number', '12345678', 'delivery_method', 'indriver',
    'local_address', 'Av. Lima 123', 'local_district', 'Miraflores', 'consent', true) || p;
$$;
grant execute on function t.datos(jsonb) to anon, authenticated, service_role;

-- ejecuta un registro_cliente_guardar y devuelve el mensaje de error (o NULL si salió bien)
create or replace function t.error_guardar(p_token text, p_data jsonb, p_complete boolean) returns text
language plpgsql as $$
begin
  perform public.registro_cliente_guardar(p_token, p_data, p_complete);
  return null;
exception when others then
  return sqlerrm;
end $$;
grant execute on function t.error_guardar(text, jsonb, boolean) to anon, authenticated, service_role;

\echo '== 1. Borrador y teléfono'
do $$ declare r jsonb; s public.customer_profile_submissions; begin
  set local role anon;
  r := public.registro_cliente_guardar(repeat('a', 32), t.datos('{"document_type":"","document_number":"","email":"","delivery_method":""}'), false);
  reset role;
  perform t.ok(r ->> 'status' = 'draft' and r ->> 'import_code' is null and (r ->> 'draft_ref') like 'BOR-%', 'borrador creado sin código importable');
  select * into s from public.customer_profile_submissions where draft_ref = r ->> 'draft_ref';
  perform t.ok(s.phone = '987721954', '"+51 987 721 954" se guarda como 987721954');
  perform t.ok(public._registro_cliente_telefono('0051987721954') = '987721954', '0051… también se normaliza');
  perform t.ok(public._registro_cliente_telefono('987 721 954') = '987721954', 'teléfono sin prefijo queda igual');
  perform t.ok(public._registro_cliente_telefono('+1 415 555 0100') = '14155550100', 'número extranjero no se toca');
end $$;

\echo '== 2. Completar: código y validaciones iguales a Studio'
do $$ declare r jsonb; r2 jsonb; begin
  set local role anon;
  r := public.registro_cliente_guardar(repeat('b', 32), t.datos(), true);
  perform t.ok(r ->> 'status' = 'complete' and (r ->> 'import_code') ~ '^BA-[A-FXY2-9]{4}-[A-FXY2-9]{4}$', 'registro completo con código BA-XXXX-XXXX');
  r2 := public.registro_cliente_guardar(repeat('b', 32), t.datos(), true);
  perform t.ok(r2 ->> 'import_code' = r ->> 'import_code', 'completar de nuevo conserva el mismo código');
  perform t.ok(t.error_guardar(repeat('c', 32), t.datos('{"document_type":"ce","document_number":"12345"}'), true) like '%carné de extranjería%', 'carné de 5 caracteres se rechaza (Studio pide 9-12)');
  perform t.ok(t.error_guardar(repeat('d', 32), t.datos('{"document_type":"pasaporte","document_number":"12345"}'), true) like '%pasaporte%', 'pasaporte de 5 caracteres se rechaza (Studio pide 6-12)');
  perform t.ok(t.error_guardar(repeat('e', 32), t.datos('{"document_type":"ce","document_number":"001-23456"}'), true) like '%carné%', 'carné de 9 caracteres con guion cuenta solo letras y números (8)');
  perform t.ok(t.error_guardar(repeat('f', 32), t.datos('{"document_type":"ce","document_number":"001234567"}'), true) is null, 'carné de 9 caracteres se acepta');
  perform t.ok(t.error_guardar(repeat('g', 32), t.datos('{"document_type":"pasaporte","document_number":"ab123456"}'), true) is null, 'pasaporte de 8 caracteres se acepta');
  perform t.ok(t.error_guardar(repeat('h', 32), t.datos('{"document_number":"1234567"}'), true) like '%8 dígitos%', 'DNI de 7 dígitos se rechaza');
  perform t.ok(t.error_guardar(repeat('i', 32), t.datos('{"document_number":"12.345.678"}'), true) is null, 'DNI con puntos se normaliza y se acepta');
  perform t.ok(t.error_guardar(repeat('j', 32), t.datos('{"email":"a@b.c"}'), true) like '%correo%', 'correo con dominio de 1 letra se rechaza');
  perform t.ok(t.error_guardar(repeat('k', 32), t.datos('{"full_name":"Al"}'), true) like '%nombre%', 'nombre muy corto se rechaza');
  perform t.ok(t.error_guardar(repeat('l', 32), t.datos('{"delivery_method":""}'), true) like '%recibirás%', 'sin forma de entrega se rechaza');
  perform t.ok(t.error_guardar(repeat('m', 32), t.datos('{"local_district":""}'), true) like '%distrito%', 'InDrive sin distrito se rechaza');
  perform t.ok(t.error_guardar(repeat('n', 32), t.datos('{"delivery_method":"shalom","shalom_name":"Terminal","shalom_address":"Av. X 1","shalom_province":"Arequipa"}'), true) like '%Shalom%', 'Shalom sin departamento se rechaza');
  perform t.ok(t.error_guardar(repeat('o', 32), t.datos('{"delivery_method":"shalom","shalom_name":"Terminal","shalom_address":"Av. X 1","shalom_department":"Arequipa","shalom_province":"Arequipa","shalom_district":"Cercado"}'), true) is null, 'Shalom con todos los datos se acepta');
  perform t.ok(t.error_guardar(repeat('p', 32), t.datos('{"delivery_method":"pickup"}'), true) is null, 'recojo no pide dirección');
  perform t.ok(t.error_guardar(repeat('q', 32), t.datos('{"consent":false}'), true) like '%aceptar%', 'sin consentimiento se rechaza');
  perform t.ok(t.error_guardar('corto', t.datos(), true) = 'Registro no válido', 'token corto se rechaza');
  perform t.ok(t.error_guardar(repeat('r', 32), t.datos('{"phone":"12345"}'), false) like '%teléfono%', 'teléfono de 5 dígitos se rechaza');
  reset role;
end $$;

\echo '== 3. Un registro completo no se degrada'
do $$ declare r jsonb; s public.customer_profile_submissions; begin
  set local role anon;
  -- autoguardado parcial (recarga + solo el teléfono) sobre el registro completo 'bbb…'
  r := public.registro_cliente_guardar(repeat('b', 32), jsonb_build_object('phone', '987721954', 'consent', true), false);
  reset role;
  perform t.ok((r ->> 'kept')::boolean and r ->> 'status' = 'complete', 'el autoguardado parcial se ignora (kept = true)');
  select * into s from public.customer_profile_submissions where import_code = r ->> 'import_code';
  perform t.ok(s.full_name = 'María Pérez López' and s.email = 'maria@ejemplo.com' and s.document_number = '12345678', 'nombre, correo y documento siguen intactos');
  set local role anon;
  r := public.registro_cliente_guardar(repeat('b', 32), t.datos('{"local_address":"Jr. Nueva 456"}'), false);
  reset role;
  select * into s from public.customer_profile_submissions where import_code = r ->> 'import_code';
  perform t.ok(not (r ->> 'kept')::boolean and s.local_address = 'Jr. Nueva 456', 'una corrección completa y válida SÍ se aplica');
  perform t.ok(s.status = 'complete' and s.import_code = r ->> 'import_code', 'y el registro sigue completo con el mismo código');
end $$;

\echo '== 4. Permisos'
do $$ declare m text; r jsonb; v_id uuid; begin
  select id into v_id from public.customer_profile_submissions where import_code is not null order by created_at limit 1;
  set local role anon;
  begin perform 1 from public.customer_profile_submissions limit 1; m := null; exception when others then m := sqlstate; end;
  perform t.ok(m = '42501', 'anon NO puede leer la tabla');
  begin perform * from public.registro_clientes_admin('', '', 5); m := null; exception when others then m := sqlstate; end;
  perform t.ok(m = '42501', 'anon NO puede usar la bandeja');
  begin perform public.registro_cliente_revocar(v_id, 'x'); m := null; exception when others then m := sqlstate; end;
  perform t.ok(m = '42501', 'anon NO puede revocar');
  begin perform public.registro_cliente_marcar_importado(v_id, 'x'); m := null; exception when others then m := sqlstate; end;
  perform t.ok(m = '42501', 'anon NO puede marcar como importado');
  begin perform public.registro_clientes_depurar(); m := null; exception when others then m := sqlstate; end;
  perform t.ok(m = '42501', 'anon NO puede ejecutar la limpieza');
  reset role;

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"role":"authenticated","email":"cliente@ejemplo.com"}', true);
  begin perform * from public.registro_clientes_admin('', '', 5); m := null; exception when others then m := sqlerrm; end;
  perform t.ok(m = 'No autorizado', 'un usuario cualquiera con sesión NO ve la bandeja');
  begin perform public.registro_cliente_revocar(v_id, 'x'); m := null; exception when others then m := sqlerrm; end;
  perform t.ok(m = 'No autorizado', 'un usuario cualquiera con sesión NO puede revocar');
  begin perform public.registro_cliente_marcar_importado(v_id, 'x'); m := null; exception when others then m := sqlstate; end;
  perform t.ok(m = '42501', 'un usuario con sesión NO puede marcar como importado');
  reset role;

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"role":"authenticated","email":"boomart.3d@gmail.com"}', true);
  perform t.ok((select count(*) from public.registro_clientes_admin('', '', 50)) >= 3, 'el administrador ve la bandeja');
  perform t.ok((select count(*) from public.registro_clientes_admin('complete', 'BA-', 50)) >= 1, 'el administrador filtra por estado y código');
  reset role;
end $$;

\echo '== 5. Marcar importado y revocar'
do $$ declare v_id uuid; v_id2 uuid; ok1 boolean; ok2 boolean; m text; ev int; r jsonb; begin
  select id into v_id from public.customer_profile_submissions where edit_token_hash = encode(extensions.digest(repeat('b', 32), 'sha256'), 'hex');
  select id into v_id2 from public.customer_profile_submissions where import_code is not null and id <> v_id order by draft_ref limit 1;

  set local role service_role;
  ok1 := public.registro_cliente_marcar_importado(v_id, 'BoomArt Studio');
  ok2 := public.registro_cliente_marcar_importado(v_id, 'BoomArt Studio');
  reset role;
  perform t.ok(ok1 and not ok2, 'Studio marca importado una sola vez (la segunda devuelve false)');
  select count(*) into ev from public.customer_profile_events where submission_id = v_id and event_type = 'imported' and actor = 'studio';
  perform t.ok(ev = 1, 'queda 1 evento "imported" en el historial');
  perform t.ok((select status from public.customer_profile_submissions where id = v_id) = 'imported'
               and (select imported_at from public.customer_profile_submissions where id = v_id) is not null, 'estado importado con fecha');

  set local role anon;
  m := t.error_guardar(repeat('b', 32), t.datos(), false);
  reset role;
  -- el token 'bbb…' pertenece al primer registro completo, el que se importó arriba
  perform t.ok(m = 'Este registro ya no se puede modificar', 'un registro importado ya no se modifica desde la web');

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"role":"authenticated","email":"boomart.3d@gmail.com"}', true);
  ok1 := public.registro_cliente_revocar(v_id2, 'cliente equivocado');
  ok2 := public.registro_cliente_revocar(v_id2, 'otra vez');
  reset role;
  perform t.ok(ok1 and not ok2, 'el administrador revoca una vez (la segunda devuelve false)');
  perform t.ok((select detail ->> 'motivo' from public.customer_profile_events where submission_id = v_id2 and event_type = 'revoked') = 'cliente equivocado', 'el motivo queda en el historial');
  set local role service_role;
  ok1 := public.registro_cliente_marcar_importado(v_id2, 'BoomArt Studio');
  reset role;
  perform t.ok(not ok1, 'un registro revocado no se puede importar');
end $$;

\echo '== 6. Eventos, tope por registro y tope global'
do $$ declare n int; v_hash text; begin
  set local role anon;
  perform public.registro_cliente_guardar(repeat('z', 32), t.datos('{"document_type":"","document_number":"","email":"","delivery_method":""}'), false);
  perform public.registro_cliente_guardar(repeat('z', 32), t.datos('{"full_name":"María P","document_type":"","document_number":"","email":"","delivery_method":""}'), false);
  perform public.registro_cliente_guardar(repeat('z', 32), t.datos('{"full_name":"María Pé","document_type":"","document_number":"","email":"","delivery_method":""}'), false);
  reset role;
  v_hash := encode(extensions.digest(repeat('z', 32), 'sha256'), 'hex');
  select count(*) into n from public.customer_profile_events e join public.customer_profile_submissions s on s.id = e.submission_id
   where s.edit_token_hash = v_hash and e.event_type = 'draft_saved';
  perform t.ok(n = 1, '3 autoguardados seguidos dejan 1 solo evento draft_saved');

  update public.customer_profile_submissions set version = 400 where edit_token_hash = v_hash;
  perform t.ok((select t.error_guardar(repeat('z', 32), t.datos(), false)) like '%demasiados cambios%', 'tope de 400 guardados por registro');

  insert into public.customer_profile_submissions(draft_ref, edit_token_hash, consent_at)
  select 'TOP-' || g, 'hash-top-' || g, now() from generate_series(1, 300) g;
  set local role anon;
  perform t.ok(t.error_guardar(repeat('y', 32), t.datos(), false) like '%muchas solicitudes%', 'tope global: 300 registros nuevos por hora');
  perform t.ok(t.error_guardar(repeat('z', 32), t.datos(), false) like '%demasiados cambios%', 'un registro existente no depende del tope global');
  reset role;
  delete from public.customer_profile_submissions where draft_ref like 'TOP-%';
end $$;

\echo '== 7. Limpieza por plazos'
do $$ declare r jsonb; n int; begin
  delete from public.customer_profile_submissions;
  insert into public.customer_profile_submissions(draft_ref, edit_token_hash, consent_at, status, full_name, phone, email, document_type, document_number, import_code, completed_at, updated_at, imported_at) values
   ('BOR-VIEJO1', 'h1', now(), 'draft', 'Borrador Viejo', '987000001', '', '', '', null, null, now() - interval '8 days', null),
   ('BOR-NUEVO1', 'h2', now(), 'draft', 'Borrador Nuevo', '987000002', '', '', '', null, null, now() - interval '2 days', null),
   ('BOR-COMPL1', 'h3', now(), 'complete', 'Completo Viejo', '987000003', 'a@b.pe', 'dni', '11111111', 'BA-AAAA-BBBB', now() - interval '31 days', now() - interval '31 days', null),
   ('BOR-COMPL2', 'h4', now(), 'complete', 'Completo Nuevo', '987000004', 'c@d.pe', 'dni', '22222222', 'BA-CCCC-DDDD', now() - interval '3 days', now() - interval '3 days', null),
   ('BOR-WAPP1', 'h5', now(), 'whatsapp_opened', 'Wapp Viejo', '987000005', 'e@f.pe', 'dni', '33333333', 'BA-EEEE-FFFF', now() - interval '40 days', now() - interval '40 days', null),
   ('BOR-IMP1', 'h6', now(), 'imported', 'Importado Viejo', '987000006', 'g@h.pe', 'dni', '44444444', 'BA-2222-3333', now() - interval '100 days', now() - interval '100 days', now() - interval '95 days'),
   ('BOR-IMP2', 'h7', now(), 'imported', 'Importado Nuevo', '987000007', 'i@j.pe', 'dni', '55555555', 'BA-4444-5555', now() - interval '10 days', now() - interval '10 days', now() - interval '9 days'),
   ('BOR-REV1', 'h8', now(), 'revoked', 'Revocado Viejo', '987000008', 'k@l.pe', 'dni', '66666666', 'BA-6666-7777', now() - interval '120 days', now() - interval '100 days', null);
  set local role anon;
  r := null;
  begin r := public.registro_clientes_depurar(); exception when others then r := null; end;
  reset role;
  perform t.ok(r is null, 'anon no puede ejecutar la limpieza');
  set local role service_role;
  r := public.registro_clientes_depurar();
  reset role;
  perform t.ok((r ->> 'borradores_borrados')::int = 1, 'se borra el borrador de 8 días');
  perform t.ok((r ->> 'vencidos')::int = 2, 'los completos y "WhatsApp abierto" de 30+ días pasan a vencido');
  perform t.ok((r ->> 'importados_borrados')::int = 1, 'se borra el importado de 95 días');
  perform t.ok((r ->> 'antiguos_borrados')::int = 1, 'se borra el revocado de 100 días');
  perform t.ok(exists (select 1 from public.customer_profile_submissions where draft_ref = 'BOR-NUEVO1'), 'el borrador reciente se conserva');
  perform t.ok(exists (select 1 from public.customer_profile_submissions where draft_ref = 'BOR-COMPL2' and status = 'complete' and full_name = 'Completo Nuevo'), 'el completo reciente se conserva intacto');
  perform t.ok(exists (select 1 from public.customer_profile_submissions where draft_ref = 'BOR-IMP2'), 'el importado reciente se conserva');
  perform t.ok(exists (select 1 from public.customer_profile_submissions where draft_ref = 'BOR-COMPL1' and status = 'expired'
                        and full_name = '' and phone = '' and email = '' and document_number = '' and import_code = 'BA-AAAA-BBBB'), 'el vencido pierde los datos personales y conserva código y fechas');
  perform t.ok(not exists (select 1 from public.customer_profile_submissions where status = 'draft' and draft_ref = 'BOR-VIEJO1'), 'no queda el borrador viejo');
  r := public.registro_clientes_depurar();
  perform t.ok((r ->> 'vencidos')::int = 0 and (r ->> 'borradores_borrados')::int = 0, 'correr la limpieza dos veces no cambia nada más');
end $$;

\echo '== 8. Envío por Olva (migración 202611220001)'
do $$ begin
  set local role anon;
  perform t.ok(t.error_guardar(repeat('1', 32), t.datos('{"delivery_method":"olva","shalom_name":"TIENDA CHACHAPOYAS","shalom_address":"JR. ORTIZ ARRIETA 270","shalom_department":"Amazonas","shalom_province":"Chachapoyas","shalom_district":"Chachapoyas"}'), true) = 'Datos no válidos', 'antes de la migración, Olva se rechaza');
  reset role;
end $$;

\i /tmp/202611220001_registro_cliente_olva.sql
\i /tmp/202611220001_registro_cliente_olva.sql

do $$ declare r jsonb; s public.customer_profile_submissions; n int; begin
  set local role anon;
  perform t.ok(t.error_guardar(repeat('2', 32), t.datos('{"delivery_method":"olva","shalom_name":"TIENDA CHACHAPOYAS","shalom_address":"JR. ORTIZ ARRIETA 270","shalom_province":"Chachapoyas"}'), true) = 'Elige tu tienda o agente Olva de la lista', 'Olva sin departamento se rechaza con su propio mensaje');
  perform t.ok(t.error_guardar(repeat('3', 32), t.datos('{"delivery_method":"olva"}'), true) like '%Olva%', 'Olva sin agencia elegida se rechaza');
  r := public.registro_cliente_guardar(repeat('4', 32), t.datos('{"delivery_method":"olva","shalom_name":"TIENDA CHACHAPOYAS","shalom_address":"JR. ORTIZ ARRIETA 270","shalom_department":"Amazonas","shalom_province":"Chachapoyas","shalom_district":"Chachapoyas"}'), true);
  reset role;
  perform t.ok(r ->> 'status' = 'complete' and (r ->> 'import_code') like 'BA-%', 'Olva con todos los datos se acepta y recibe código');
  select * into s from public.customer_profile_submissions where import_code = r ->> 'import_code';
  perform t.ok(s.delivery_method = 'olva' and s.shalom_name = 'TIENDA CHACHAPOYAS' and s.shalom_address = 'JR. ORTIZ ARRIETA 270'
               and s.shalom_department = 'Amazonas' and s.shalom_province = 'Chachapoyas' and s.shalom_district = 'Chachapoyas',
               'el registro Olva guarda la agencia en las columnas de agencia');
  set local role anon;
  perform t.ok(t.error_guardar(repeat('5', 32), t.datos('{"delivery_method":"shalom","shalom_name":"Terminal","shalom_address":"Av. X 1","shalom_province":"Arequipa"}'), true) = 'Elige tu agencia Shalom de la lista', 'Shalom conserva su mensaje');
  perform t.ok(t.error_guardar(repeat('6', 32), t.datos('{"delivery_method":"shalom","shalom_name":"Terminal","shalom_address":"Av. X 1","shalom_department":"Arequipa","shalom_province":"Arequipa","shalom_district":"Cercado"}'), true) is null, 'Shalom completo se sigue aceptando');
  perform t.ok(t.error_guardar(repeat('7', 32), t.datos(), true) is null, 'InDrive se sigue aceptando');
  perform t.ok(t.error_guardar(repeat('8', 32), t.datos('{"delivery_method":"pickup"}'), true) is null, 'recojo se sigue aceptando');
  perform t.ok(t.error_guardar(repeat('9', 32), t.datos('{"delivery_method":"dhl"}'), true) = 'Datos no válidos', 'una forma de entrega desconocida se sigue rechazando');
  reset role;
  begin
    update public.customer_profile_submissions set delivery_method = 'dhl' where id = s.id;
    perform t.ok(false, 'la tabla no debe aceptar una forma de entrega desconocida');
  exception when check_violation then
    perform t.ok(true, 'la tabla rechaza una forma de entrega desconocida');
  end;
  select count(*) into n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
   where ns.nspname = 'public' and p.proname in ('registro_cliente_guardar', '_registro_cliente_error');
  perform t.ok(n = 2, 'aplicar la migración dos veces no duplica funciones');
  perform t.ok(not has_function_privilege('anon', 'public._registro_cliente_error(text,text,text,text,text,text,text,text,text,text,text,text)', 'execute')
               and has_function_privilege('anon', 'public.registro_cliente_guardar(text,jsonb,boolean)', 'execute'),
               'los permisos de las funciones no cambian');
end $$;

\echo '== 9. Comprador y destinatario separados (migración 202611300001)'
-- Antes de la migración las claves nuevas se ignoran: el registro se comporta como siempre.
do $$ declare r jsonb; begin
  set local role anon;
  r := public.registro_cliente_guardar(repeat('A', 32), t.datos('{"ship_to_other":true,"recipient_name":"Ignorado"}'), true);
  reset role;
  perform t.ok(r ->> 'status' = 'complete', 'antes de la migración, un registro con claves de destinatario se completa como antes');
end $$;

\i /tmp/202611300001_registro_destinatario.sql
\i /tmp/202611300001_registro_destinatario.sql

create or replace function t.dest(p jsonb default '{}') returns jsonb language sql immutable as $$
  select t.datos('{"ship_to_other":true,"recipient_name":"Luis Quispe Rojas","recipient_phone":"944333222","recipient_document_type":"dni","recipient_document_number":"87654321"}'::jsonb || p);
$$;
grant execute on function t.dest(jsonb) to anon, authenticated, service_role;

do $$ declare r jsonb; s public.customer_profile_submissions; begin
  set local role anon;
  r := public.registro_cliente_guardar(repeat('B', 32), t.datos(
    '{"ship_to_other":true,"recipient_name":"Luis Quispe Rojas","recipient_phone":"+51 944 333 222","recipient_document_type":"dni","recipient_document_number":"87654321","recipient_email":"Luis@Ejemplo.com"}'), true);
  reset role;
  perform t.ok(r ->> 'status' = 'complete' and (r ->> 'import_code') like 'BA-%', 'comprador + destinatario válidos: se completa y recibe código');
  select * into s from public.customer_profile_submissions where import_code = r ->> 'import_code';
  perform t.ok(s.ship_to_other and s.recipient_name = 'Luis Quispe Rojas' and s.recipient_phone = '944333222'
               and s.recipient_document_type = 'dni' and s.recipient_document_number = '87654321' and s.recipient_email = 'luis@ejemplo.com',
               'se guardan los datos de quien recibe normalizados (teléfono 9 dígitos, correo en minúsculas)');
  perform t.ok(s.full_name = 'María Pérez López' and s.document_number = '12345678' and s.phone = '987721954',
               'los datos del comprador no se mezclan con los del destinatario');
end $$;

do $$ begin
  set local role anon;
  perform t.ok(t.error_guardar(repeat('C', 32), t.dest(), true) is null, 'el correo de quien recibe es opcional');
  perform t.ok(t.error_guardar(repeat('D', 32), t.dest('{"recipient_name":""}'), true) like '%nombre completo de quien recibe%', 'sin nombre del destinatario se rechaza');
  perform t.ok(t.error_guardar(repeat('E', 32), t.dest('{"recipient_phone":""}'), true) like '%teléfono válido de quien recibe%', 'sin teléfono del destinatario se rechaza');
  perform t.ok(t.error_guardar(repeat('F', 32), t.dest('{"recipient_document_number":"1234567"}'), true) like '%DNI de quien recibe%8 dígitos%', 'DNI de 7 dígitos del destinatario se rechaza');
  perform t.ok(t.error_guardar(repeat('G', 32), t.dest('{"recipient_document_type":""}'), true) like '%tipo de documento de quien recibe%', 'sin tipo de documento del destinatario se rechaza');
  perform t.ok(t.error_guardar(repeat('H', 32), t.dest('{"recipient_document_type":"ce","recipient_document_number":"12345"}'), true) like '%carné de extranjería de quien recibe%', 'carné corto del destinatario se rechaza');
  perform t.ok(t.error_guardar(repeat('I', 32), t.dest('{"recipient_document_type":"pasaporte","recipient_document_number":"ab123456"}'), true) is null, 'pasaporte válido del destinatario se acepta');
  perform t.ok(t.error_guardar(repeat('J', 32), t.dest('{"recipient_email":"a@b.c"}'), true) like '%correo válido de quien recibe%', 'correo inválido del destinatario se rechaza');
  perform t.ok(t.error_guardar(repeat('K', 32), t.dest('{"recipient_document_type":"xx"}'), true) = 'Datos no válidos', 'tipo de documento desconocido del destinatario se rechaza');
  perform t.ok(t.error_guardar(repeat('L', 32), t.dest('{"document_number":"1234567"}'), true) like '%8 dígitos%'
               and t.error_guardar(repeat('L', 32), t.dest('{"document_number":"1234567"}'), true) not like '%quien recibe%',
               'el comprador sigue validándose con su propio mensaje');
  perform t.ok(t.error_guardar(repeat('M', 32), t.dest('{"delivery_method":"shalom","shalom_name":"Terminal","shalom_address":"Av. X 1","shalom_department":"La Libertad","shalom_province":"Trujillo","shalom_district":"Trujillo"}'), true) is null, 'Shalom con destinatario se acepta');
  perform t.ok(t.error_guardar(repeat('N', 32), t.dest('{"delivery_method":"olva","shalom_name":"TIENDA TRUJILLO","shalom_address":"JR. X 1","shalom_department":"La Libertad","shalom_province":"Trujillo","shalom_district":"Trujillo"}'), true) is null, 'Olva con destinatario se acepta');
  perform t.ok(t.error_guardar(repeat('O', 32), t.dest('{"delivery_method":"shalom","shalom_name":"Terminal","shalom_address":"Av. X 1","shalom_province":"Trujillo"}'), true) = 'Elige tu agencia Shalom de la lista', 'Shalom incompleto sigue rechazándose aunque haya destinatario');
  reset role;
end $$;

do $$ declare r jsonb; s public.customer_profile_submissions; begin
  -- recojo: no hay destinatario
  set local role anon;
  r := public.registro_cliente_guardar(repeat('P', 32), t.dest('{"delivery_method":"pickup"}'), true);
  reset role;
  select * into s from public.customer_profile_submissions where import_code = r ->> 'import_code';
  perform t.ok(r ->> 'status' = 'complete' and s.ship_to_other is false and s.recipient_name = '' and s.recipient_phone = '' and s.recipient_document_number = '',
               'con recojo ship_to_other se fuerza a false y se limpian los datos del destinatario');
  set local role anon;
  perform t.ok(t.error_guardar(repeat('Q', 32), t.datos('{"delivery_method":"pickup","ship_to_other":true}'), true) is null, 'recojo con casilla marcada y sin datos de destinatario se completa');
  -- sin marcar la casilla: se ignoran y se limpian los datos del destinatario
  r := public.registro_cliente_guardar(repeat('R', 32), t.datos('{"ship_to_other":false,"recipient_name":"Fantasma","recipient_phone":"944333222"}'), true);
  reset role;
  select * into s from public.customer_profile_submissions where import_code = r ->> 'import_code';
  perform t.ok(s.ship_to_other is false and s.recipient_name = '' and s.recipient_phone = '', 'sin casilla marcada se ignoran los datos del destinatario');
  set local role anon;
  r := public.registro_cliente_guardar(repeat('S', 32), t.datos(), true);
  reset role;
  select * into s from public.customer_profile_submissions where import_code = r ->> 'import_code';
  perform t.ok(s.ship_to_other is false and s.recipient_name = '' and s.recipient_email = '', 'claves ausentes = comportamiento anterior (sin destinatario)');
  perform t.ok((select array_agg(k order by k) from jsonb_object_keys(r) k) = array['draft_ref','import_code','kept','status','updated_at'],
               'la respuesta mantiene su forma de siempre');
end $$;

\echo '   -- borradores, correcciones y registros ya completos'
do $$ declare r jsonb; r2 jsonb; s public.customer_profile_submissions; begin
  set local role anon;
  -- borrador con destinatario a medias: se guarda tal cual, sin código
  r := public.registro_cliente_guardar(repeat('T', 32), t.datos('{"ship_to_other":true,"recipient_name":"Lu"}'), false);
  reset role;
  select * into s from public.customer_profile_submissions where draft_ref = r ->> 'draft_ref';
  perform t.ok(r ->> 'status' = 'draft' and r ->> 'import_code' is null and s.ship_to_other and s.recipient_name = 'Lu',
               'un borrador con destinatario a medias se guarda sin código');
  -- se completa agregando lo que faltaba
  set local role anon;
  r2 := public.registro_cliente_guardar(repeat('T', 32), t.dest(), true);
  reset role;
  select * into s from public.customer_profile_submissions where draft_ref = r ->> 'draft_ref';
  perform t.ok(r2 ->> 'status' = 'complete' and s.recipient_name = 'Luis Quispe Rojas' and s.recipient_document_number = '87654321',
               'el borrador se completa con los datos del destinatario');
  -- un autoguardado con el destinatario a medias NO degrada el registro completo
  set local role anon;
  r2 := public.registro_cliente_guardar(repeat('T', 32), t.dest('{"recipient_name":"Lu","full_name":"Otro Nombre Distinto"}'), false);
  reset role;
  select * into s from public.customer_profile_submissions where draft_ref = r ->> 'draft_ref';
  perform t.ok((r2 ->> 'kept')::boolean and r2 ->> 'status' = 'complete' and s.recipient_name = 'Luis Quispe Rojas' and s.full_name = 'María Pérez López',
               'un autoguardado con el destinatario incompleto no degrada un registro completo');
  -- una corrección completa y válida sí se acepta
  set local role anon;
  r2 := public.registro_cliente_guardar(repeat('T', 32), t.dest('{"recipient_name":"Rosa Vega Díaz","recipient_phone":"955111000"}'), true);
  reset role;
  select * into s from public.customer_profile_submissions where draft_ref = r ->> 'draft_ref';
  perform t.ok(s.recipient_name = 'Rosa Vega Díaz' and s.recipient_phone = '955111000' and s.import_code is not null and s.status = 'complete',
               'una corrección completa cambia al destinatario y conserva el código');
  -- desmarcar la casilla limpia al destinatario
  set local role anon;
  r2 := public.registro_cliente_guardar(repeat('T', 32), t.datos('{"ship_to_other":false}'), true);
  reset role;
  select * into s from public.customer_profile_submissions where draft_ref = r ->> 'draft_ref';
  perform t.ok(s.ship_to_other is false and s.recipient_name = '' and s.recipient_document_number = '' and s.import_code is not null,
               'desmarcar "envío para otra persona" limpia los datos del destinatario');
  -- cambiar a recojo también lo limpia
  set local role anon;
  r2 := public.registro_cliente_guardar(repeat('T', 32), t.dest(), true);
  r2 := public.registro_cliente_guardar(repeat('T', 32), t.dest('{"delivery_method":"pickup"}'), true);
  reset role;
  select * into s from public.customer_profile_submissions where draft_ref = r ->> 'draft_ref';
  perform t.ok(s.delivery_method = 'pickup' and s.ship_to_other is false and s.recipient_name = '', 'pasar a recojo limpia los datos del destinatario');
end $$;

\echo '   -- bandeja del portal, estado importado y permisos'
do $$ declare m text; row_ record; r jsonb; v_id uuid; ok1 boolean; begin
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"role":"authenticated","email":"cliente@ejemplo.com"}', true);
  begin perform * from public.registro_clientes_admin('', '', 5); m := null; exception when others then m := sqlerrm; end;
  perform t.ok(m = 'No autorizado', 'un usuario cualquiera sigue sin ver la bandeja');
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"role":"authenticated","email":"boomart.3d@gmail.com"}', true);
  select * into row_ from public.registro_clientes_admin('complete', 'Quispe', 50) limit 1;
  perform t.ok(row_.ship_to_other is true and row_.recipient_name like 'Luis Quispe%', 'la bandeja devuelve y busca por los datos del destinatario');
  perform t.ok((select count(*) from public.registro_clientes_admin('', '', 250)) >= 5, 'la bandeja sigue listando registros');
  reset role;
  -- Studio (clave de servicio) lee la tabla con select=* y marca importado
  set local role service_role;
  select id into v_id from public.customer_profile_submissions where recipient_name like 'Luis Quispe%' and status = 'complete' limit 1;
  select count(*) filter (where recipient_phone <> '') > 0 into ok1 from public.customer_profile_submissions where id = v_id;
  perform t.ok(ok1, 'Studio puede leer los campos del destinatario con la clave de servicio');
  perform t.ok(public.registro_cliente_marcar_importado(v_id, 'Prueba') is true, 'marcar importado sigue funcionando con destinatario');
  reset role;
  -- un registro importado ya no se puede modificar
  set local role anon;
  perform t.ok(t.error_guardar(repeat('B', 32), t.dest(), true) like '%ya no se puede modificar%', 'un registro importado no admite cambios de destinatario');
  -- permisos
  perform t.ok(t.error_guardar(repeat('U', 32), t.dest(), true) is null, 'anon puede guardar vía la RPC pública');
  reset role;
  perform t.ok(not has_function_privilege('anon', 'public._registro_cliente_guardar_base(text,jsonb,boolean)', 'execute')
               and not has_function_privilege('authenticated', 'public._registro_cliente_guardar_base(text,jsonb,boolean)', 'execute')
               and has_function_privilege('anon', 'public.registro_cliente_guardar(text,jsonb,boolean)', 'execute')
               and not has_function_privilege('anon', 'public._registro_cliente_destinatario_error(text,text,text,text,text)', 'execute'),
               'la función base y el validador no son públicos; la RPC pública sí');
  perform t.ok((select count(*) from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
                 where ns.nspname = 'public' and p.proname in ('registro_cliente_guardar', '_registro_cliente_guardar_base', '_registro_cliente_destinatario_error', 'registro_clientes_admin')) = 4,
               'aplicar la migración dos veces no duplica funciones');
  perform t.ok(not has_table_privilege('anon', 'public.customer_profile_submissions', 'select'), 'anon sigue sin acceso directo a la tabla');
  begin
    update public.customer_profile_submissions set recipient_document_type = 'xx' where id = v_id;
    perform t.ok(false, 'la tabla no debe aceptar un tipo de documento de destinatario desconocido');
  exception when check_violation then
    perform t.ok(true, 'la tabla rechaza un tipo de documento de destinatario desconocido');
  end;
end $$;

\echo '   -- limpieza por plazos con destinatario'
do $$ declare r jsonb; begin
  delete from public.customer_profile_submissions;
  insert into public.customer_profile_submissions(draft_ref, edit_token_hash, consent_at, status, full_name, phone, email, document_type, document_number, import_code,
      completed_at, updated_at, ship_to_other, recipient_name, recipient_document_type, recipient_document_number, recipient_phone, recipient_email) values
   ('BOR-DEST1', 'd1', now(), 'complete', 'Comprador Viejo', '987000011', 'a@b.pe', 'dni', '11111111', 'BA-DDDD-EEEE',
      now() - interval '31 days', now() - interval '31 days', true, 'Destinatario Viejo', 'dni', '99999999', '944000011', 'dest@b.pe'),
   ('BOR-DEST2', 'd2', now(), 'complete', 'Comprador Nuevo', '987000012', 'c@d.pe', 'dni', '22222222', 'BA-FFFF-GGGG',
      now() - interval '3 days', now() - interval '3 days', true, 'Destinatario Nuevo', 'dni', '88888888', '944000012', '');
  set local role service_role;
  r := public.registro_clientes_depurar();
  reset role;
  perform t.ok((r ->> 'vencidos')::int = 1, 'se vence el registro completo de 31 días');
  perform t.ok(exists (select 1 from public.customer_profile_submissions where draft_ref = 'BOR-DEST1' and status = 'expired'
                        and full_name = '' and ship_to_other is false and recipient_name = '' and recipient_document_type = ''
                        and recipient_document_number = '' and recipient_phone = '' and recipient_email = '' and import_code = 'BA-DDDD-EEEE'),
               'el vencido pierde también los datos personales del destinatario');
  perform t.ok(exists (select 1 from public.customer_profile_submissions where draft_ref = 'BOR-DEST2' and status = 'complete'
                        and recipient_name = 'Destinatario Nuevo' and recipient_document_number = '88888888'),
               'el registro reciente conserva al destinatario intacto');
end $$;

\echo '== TODAS LAS PRUEBAS PASARON =='
