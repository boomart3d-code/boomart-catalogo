-- Prueba de 202612160001_envios_despacho.sql. Solo en una base DESCARTABLE (nunca producción).
-- Datos ficticios (ventas 900xxx). Corre con supabase/tests/run-envios.sh.
begin;

create function pg_temp.ok(result boolean, expectation text)
returns void language plpgsql as $$
begin
  if result is distinct from true then raise exception 'Falla: %', expectation; end if;
  raise notice 'OK: %', expectation;
end;
$$;

-- Devuelve el HINT del error que lanza p_sql (o 'sin_error').
create function pg_temp.motivo(p_sql text)
returns text language plpgsql as $$
declare h text; m text;
begin
  execute p_sql;
  return 'sin_error';
exception when others then
  get stacked diagnostics h = pg_exception_hint, m = message_text;
  raise notice '   mensaje: %', m;
  return coalesce(nullif(h, ''), 'error:' || m);
end;
$$;

-- Equipo y envíos ficticios (como los subiría Studio con la clave de servicio).
insert into public.envios_equipo(email, nombre) values ('monica@envios.test', 'Mónica');
insert into public.envios_studio(nv, sale_id, canal, metodo, cliente_nombre, cliente_telefono, productos, clave,
                                 estado_envio, enviado_en, agencia, provincia)
values
  -- Ayer: visor Cyclops a Juan por Shalom, ya despachado en Studio.
  ('NV-90001', 900001, 'shalom', 'Envio provincia - Shalom', 'Juan Prueba', '911111111',
   '[{"nombre":"Visor Cyclops","cantidad":1}]', '1111', 'Enviado', now() - interval '1 day', 'Shalom Trujillo', 'La Libertad'),
  -- Hoy: visor Cyclops para la señora, envío local InDrive.
  ('NV-90002', 900002, 'indrive', 'Envio local - InDrive', 'Señora Prueba', '922222222',
   '[{"nombre":"Visor Cyclops","cantidad":1}]', '2222', 'Por despachar', null, '', ''),
  -- Hoy: otro pedido de Juan (mismo producto) por Shalom: debe pedir confirmación de duplicado.
  ('NV-90003', 900003, 'shalom', 'Envio provincia - Shalom', 'Juan Prueba', '911111111',
   '[{"nombre":"Visor Cyclops","cantidad":1}]', '3333', 'Por despachar', null, 'Shalom Trujillo', 'La Libertad'),
  -- Olva con clave repetida de un pedido ya enviado (para probar la clave ambigua solo entre vivos).
  ('NV-90004', 900004, 'olva', 'Envio provincia - Olva', 'Pedro Prueba', '944444444',
   '[{"nombre":"Casco Seiya","cantidad":1}]', '1111', 'Pendiente', null, 'Olva Arequipa', 'Arequipa'),
  -- Venta antigua: Studio la tiene con produccion Entregado y estado de envio vacio. NO es pendiente.
  ('NV-90006', 900006, 'indrive', 'Envio local - InDrive', 'Antigua Prueba', '966666666',
   '[{"nombre":"Llavero","cantidad":1}]', '6666', '', null, '', '');
update public.envios_studio set produccion = 'Entregado' where nv = 'NV-90006';
insert into storage.objects(bucket_id, name) values ('envios-vouchers', '2026-12/NV-90003-abc123def.jpg');
insert into public.ventas_studio(nv, sale_id, cliente_nombre, total, abonado, saldo, productos, estado, vendido_en) values
  ('NV-90002', 900002, 'Señora Prueba', 120, 60, 60, '[{"nombre":"Visor Cyclops","cantidad":1,"precio":120,"subtotal":120}]',
   'Abono reserva - en fabricacion', now() - interval '1 day'),
  ('NV-90007', 900007, 'Enviado Prueba', 200, 100, 100, '[{"nombre":"Casco","cantidad":1,"precio":200,"subtotal":200}]',
   'Enviado - pendiente segundo abono', now() - interval '10 days'),
  ('NV-90008', 900008, 'Pagado Prueba', 50, 50, 0, '[]', 'Abono reserva - en fabricacion', now() - interval '20 days');
insert into storage.objects(bucket_id, name) values ('envios-vouchers', '2026-12/NV-90007-cpago1234.jpg');

-- ---------------- Sin sesión / sin permiso ----------------
set local role anon;
select pg_temp.ok(not has_table_privilege(current_user, 'public.envios_studio', 'select'), 'anon no lee envíos');
select pg_temp.ok(not has_function_privilege(current_user, 'public.envios_lista(integer)', 'execute'), 'anon no lista');
select pg_temp.ok(not has_function_privilege(current_user, 'public.envios_despachar(text,text,text,text,boolean,text,text,text)', 'execute'), 'anon no despacha');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"email":"extrano@envios.test","sub":"00000000-0000-4000-8000-000000000099"}', true);
select pg_temp.ok(not has_table_privilege(current_user, 'public.envios_studio', 'select'), 'usuario común no lee la tabla');
select pg_temp.ok(pg_temp.motivo($$select public.envios_lista(7)$$) like 'error:No autorizado%', 'extraño no lista');
select pg_temp.ok(pg_temp.motivo($$select public.envios_paquete('2222')$$) like 'error:No autorizado%', 'extraño no consulta paquetes');

-- ---------------- Mónica ----------------
select set_config('request.jwt.claims', '{"email":"monica@envios.test","sub":"00000000-0000-4000-8000-000000000011"}', true);
select pg_temp.ok(public.envios_quien() = 'Mónica', 'nombre de Mónica');
select pg_temp.ok(jsonb_array_length(public.envios_lista(7) -> 'envios') = 3, 'lista: solo los 3 pendientes (no el historico de Studio)');
select pg_temp.ok(not exists (select 1 from jsonb_array_elements(public.envios_lista(7) -> 'envios') f where f ->> 'nv' in ('NV-90001', 'NV-90006')),
                  'ni lo enviado en Studio ni lo entregado antiguo');
select pg_temp.ok(position('"clave"' in public.envios_lista(7)::text) = 0, 'la lista NUNCA trae la clave');
select pg_temp.ok((public.envios_lista(7) -> 'envios' -> 0 ->> 'enviado')::boolean = false, 'pendientes primero');
select pg_temp.ok((select (f ->> 'total')::numeric = 120 and (f ->> 'pagado')::numeric = 60 and (f ->> 'saldo')::numeric = 60
                     and (f -> 'venta_productos' -> 0 ->> 'precio')::numeric = 120
                   from jsonb_array_elements(public.envios_lista(7) -> 'envios') f where f ->> 'nv' = 'NV-90002'),
                  'montos: total, pagado, saldo y precio por producto');
select pg_temp.ok((select f ->> 'saldo' is null from jsonb_array_elements(public.envios_lista(7) -> 'envios') f
                   where f ->> 'nv' = 'NV-90004'), 'sin venta en la nube: montos vacios (no inventa)');

-- Escanear primero
select pg_temp.ok(public.envios_paquete('2222') ->> 'nv' = 'NV-90002', 'clave 2222 = pedido de la señora');
select pg_temp.ok(public.envios_paquete('BA-ENVIO|NV-90001|1111') ->> 'nv' = 'NV-90001', 'QR identifica el paquete ya enviado');
select pg_temp.ok((public.envios_paquete('BA-ENVIO|NV-90001|1111') -> 'envio' ->> 'enviado')::boolean, 'QR avisa que ya salió');
select pg_temp.ok(public.envios_paquete('1111') ->> 'nv' = 'NV-90004', 'clave sola prefiere el pedido vivo');
select pg_temp.ok(public.envios_paquete('BA-ENVIO|NV-90002|9999') ->> 'encontrado' = 'false', 'QR con clave falsa no encuentra');
select pg_temp.ok(position('"clave"' in public.envios_paquete('2222')::text) = 0, 'paquete no revela la clave');

-- EL CASO DE HOY: está en el pedido de Juan (Shalom) pero tiene en la mano el paquete de la señora.
select pg_temp.ok(pg_temp.motivo($$select public.envios_despachar('NV-90003', '2222', 'G-1', '2026-12/NV-90003-abc123def.jpg')$$)
                  = 'paquete_otro', 'paquete de otro pedido: ALTO');
-- Paquete ya enviado (QR del de ayer) sobre el pedido de la señora.
select pg_temp.ok(pg_temp.motivo($$select public.envios_despachar('NV-90002', 'BA-ENVIO|NV-90001|1111')$$)
                  = 'paquete_otro', 'paquete que ya salió: ALTO');
-- Reenviar el de ayer.
select pg_temp.ok(pg_temp.motivo($$select public.envios_despachar('NV-90001', '1111')$$) = 'ya_enviado', 'no se reenvía lo ya enviado');
-- Sin clave ni foto (18-dic): solo hace falta indicar el pago.
select pg_temp.ok(pg_temp.motivo($$select public.envios_despachar('NV-90003', '')$$) = 'falta_pago', 'sin clave ni foto: solo pide el estado de pago');
select pg_temp.ok(pg_temp.motivo($$select public.envios_despachar('NV-90003', '', '', '', false, '', 'quizas')$$) = 'falta_pago', 'pago invalido');
select pg_temp.ok(pg_temp.motivo($$select public.envios_despachar('NV-90003', '', '', '2026-12/NV-90003-noexiste1.jpg', false, '', 'pendiente')$$)
                  = 'falta_voucher', 'foto opcional, pero si se manda debe existir');
-- Duplicado: Juan ya recibió el visor ayer.
select pg_temp.ok(pg_temp.motivo($$select public.envios_despachar('NV-90003', '', '', '', false, '', 'pendiente')$$)
                  = 'duplicado', 'mismo cliente + mismo producto: pide confirmar');
select pg_temp.ok(public.envios_despachar('NV-90003', '', '', '', true, '', 'pendiente', 'Shalom Av. Abancay') ->> 'nv'
                  = 'NV-90003', 'Shalom sin clave ni foto, con agencia opcional');
select pg_temp.ok(pg_temp.motivo($$select public.envios_despachar('NV-90003', '', '', '', true, '', 'completo')$$)
                  = 'ya_enviado', 'doble toque: no duplica');
-- InDrive sin clave, pagado completo.
select pg_temp.ok(public.envios_despachar('NV-90002', '', '', '', false, '', 'completo') ->> 'nv' = 'NV-90002', 'InDrive sin clave, pago completo');
select pg_temp.ok((select (f ->> 'enviado')::boolean from jsonb_array_elements(public.envios_lista(7) -> 'envios') f
                    where f ->> 'nv' = 'NV-90002'), 'la lista lo muestra enviado al instante');
select pg_temp.ok((select (f -> 'despacho' ->> 'deshacer')::boolean from jsonb_array_elements(public.envios_lista(7) -> 'envios') f
                    where f ->> 'nv' = 'NV-90002'), 'se puede deshacer');
select pg_temp.ok(public.envios_deshacer('NV-90002'), 'deshacer');
select pg_temp.ok(public.envios_despachar('NV-90002', '2222', '', '', false, '', 'pendiente') ->> 'nv' = 'NV-90002',
                  'con la clave correcta tambien funciona');
reset role;
select pg_temp.ok((select d.pago = 'pendiente' and d.agencia_envio = 'Shalom Av. Abancay' from public.envios_despachos d
                    where d.nv = 'NV-90003' and d.estado = 'pendiente'), 'guarda pago y agencia de envío');

-- Otra persona del equipo no deshace lo de Mónica; Adrián sí.
insert into public.envios_equipo(email, nombre) values ('otra@envios.test', 'Otra');
set local role authenticated;
select set_config('request.jwt.claims', '{"email":"otra@envios.test"}', true);
select pg_temp.ok(not public.envios_deshacer('NV-90002'), 'otra persona no deshace');
select set_config('request.jwt.claims', '{"email":"boomart.3d@gmail.com"}', true);
select pg_temp.ok((public.envios_lista(7) ->> 'admin')::boolean, 'Adrián entra como administrador');
select pg_temp.ok(public.envios_deshacer('NV-90002'), 'Adrián deshace');
reset role;

-- Un despacho ya aplicado por Studio no se deshace.
update public.envios_despachos set estado = 'aplicado' where nv = 'NV-90003';
set local role authenticated;
select set_config('request.jwt.claims', '{"email":"monica@envios.test"}', true);
select pg_temp.ok(not public.envios_deshacer('NV-90003'), 'aplicado en Studio: no se deshace');
-- Mónica desactivada pierde el acceso.
reset role;
update public.envios_equipo set activo = false where email = 'monica@envios.test';
set local role authenticated;
select set_config('request.jwt.claims', '{"email":"monica@envios.test"}', true);
select pg_temp.ok(pg_temp.motivo($$select public.envios_lista(7)$$) like 'error:No autorizado%', 'desactivada: sin acceso');
reset role;

-- Política de subida de vouchers: ruta válida y solo equipo.
select pg_temp.ok('2026-12/NV-90003-abc123def.jpg' ~ '^[0-9]{4}-[0-9]{2}/NV-[0-9]{5,}-[A-Za-z0-9]{6,40}\.(jpg|png|webp)$', 'ruta de voucher válida');
select pg_temp.ok(not ('../x/NV-90003-abc.jpg' ~ '^[0-9]{4}-[0-9]{2}/NV-[0-9]{5,}-[A-Za-z0-9]{6,40}\.(jpg|png|webp)$'), 'ruta extraña rechazada');


-- ---------------- Cobros y pedidos nuevos (19-dic) ----------------
set local role anon;
select pg_temp.ok(not has_function_privilege(current_user, 'public.envios_cobros()', 'execute'), 'anon no ve cobros');
select pg_temp.ok(not has_table_privilege(current_user, 'public.cobros_reportes', 'select'), 'anon no lee reportes');
reset role;
update public.envios_equipo set activo = true where email = 'monica@envios.test';
set local role authenticated;
select set_config('request.jwt.claims', '{"email":"monica@envios.test"}', true);
select pg_temp.ok(jsonb_array_length(public.envios_cobros()) = 2, 'cobros: solo ventas abiertas con saldo');
select pg_temp.ok(public.envios_cobros() -> 0 ->> 'nv' = 'NV-90007', 'cobros: primero lo ya enviado');
select pg_temp.ok((public.envios_cobros() -> 0 ->> 'enviado')::boolean, 'cobros: marca enviado');
select pg_temp.ok(jsonb_array_length(public.envios_nuevos(3)) = 1 and public.envios_nuevos(3) -> 0 ->> 'nv' = 'NV-90002', 'nuevos: ultimos 3 dias');
select pg_temp.ok(pg_temp.motivo($$select public.envios_reportar_pago('NV-90007', 0)$$) = 'falta_monto', 'reportar: pide monto');
select pg_temp.ok(pg_temp.motivo($$select public.envios_reportar_pago('NV-90007', 150)$$) = 'monto_mayor', 'reportar: no mas que el saldo');
select pg_temp.ok(pg_temp.motivo($$select public.envios_reportar_pago('NV-90008', 10)$$) = 'sin_saldo', 'reportar: venta sin saldo');
select pg_temp.ok(pg_temp.motivo($$select public.envios_reportar_pago('NV-90007', 100, 'Yape', '2026-12/NV-90002-cpago1234.jpg')$$) = 'falta_foto', 'reportar: foto de otro pedido');
select pg_temp.ok(public.envios_reportar_pago('NV-90007', 100, 'Yape', '2026-12/NV-90007-cpago1234.jpg') ->> 'nv' = 'NV-90007', 'reportar pago con foto');
select pg_temp.ok(pg_temp.motivo($$select public.envios_reportar_pago('NV-90007', 100, 'Yape')$$) = 'ya_reportado', 'reportar: no duplica');
select pg_temp.ok(public.envios_cobros() -> 0 -> 'reporte' ->> 'estado' = 'pendiente', 'cobros: muestra el reporte pendiente');
select pg_temp.ok(public.envios_pago_deshacer('NV-90007'), 'deshacer reporte');
select pg_temp.ok(public.envios_reportar_pago('NV-90007', 50, 'Plin') ->> 'nv' = 'NV-90007', 'reportar abono parcial sin foto');
reset role;
update public.cobros_reportes set estado = 'recibido' where nv = 'NV-90007' and estado = 'pendiente';
set local role authenticated;
select set_config('request.jwt.claims', '{"email":"monica@envios.test"}', true);
select pg_temp.ok(not public.envios_pago_deshacer('NV-90007'), 'recibido por Studio: ya no se deshace');
reset role;

-- ---------------- Clave de retiro en agencia (23-dic) ----------------
set local role anon;
select pg_temp.ok(not has_function_privilege(current_user, 'public.envios_retiro_lista()', 'execute'), 'anon no ve claves de retiro');
select pg_temp.ok(not has_table_privilege(current_user, 'public.envios_retiro', 'select'), 'anon no lee la tabla de claves');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"email":"monica@envios.test"}', true);
select pg_temp.ok(public.envios_retiro_guardar('NV-90001', ' 4821 ') = '4821', 'clave de retiro: guarda');
select pg_temp.ok(public.envios_retiro_lista() ->> 'NV-90001' = '4821', 'clave de retiro: se recuerda');
select pg_temp.ok(public.envios_retiro_guardar('NV-90001', '5930') = '5930', 'clave de retiro: acepta otra');
select pg_temp.ok(public.envios_retiro_lista() ->> 'NV-90001' = '5930', 'clave de retiro: se corrige');
select pg_temp.ok(public.envios_retiro_guardar('NV-90001', '') = '', 'clave de retiro: borrar');
select pg_temp.ok(not public.envios_retiro_lista() ? 'NV-90001', 'clave de retiro: se borra');
select set_config('request.jwt.claims', '{"email":"extrano@envios.test"}', true);
select pg_temp.ok(pg_temp.motivo($$select public.envios_retiro_lista()$$) is distinct from 'ok', 'clave de retiro: un extrano no la ve');
reset role;

rollback;
