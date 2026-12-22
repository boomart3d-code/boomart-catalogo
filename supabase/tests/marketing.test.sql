-- Cupones de campaña. Correr dentro de begin ... rollback en una base DESCARTABLE, después de 202612220001.
do $$
declare t1 text := repeat('m', 64); t2 text := repeat('n', 64); r jsonb; r2 jsonb; ca uuid; cb uuid; cod text; cod2 text; g public.ruleta_giros%rowtype;
  base jsonb := '{"full_name":"Prueba Uno","phone":"+51 987 700 111","email":"uno@ejemplo.com","document_type":"dni","document_number":"87700111","delivery_method":"pickup"}';
  ped jsonb := '{"codigo":"W-MK2AA","metodo":"yape","metodo_label":"Yape","modalidad":"total","tarjeta":false,"destino":"Recojo","total":180,"monto_a_pagar":180,"items":[{"id":"x","nombre":"X","cantidad":1,"precio":200}]}';
  calc jsonb := '{"items":[{"id":"x","nombre":"X","variante":"","variante_clave":"","cantidad":1,"precio":200,"subtotal":200}],"subtotal_centimos":20000,"descuento_centimos":0,"total_centimos":20000,"descuento_tipo":""}';
  envio jsonb := '{"clave":"987700111","canal":"whatsapp","porcentaje":10,"horas":72,"limite":2}';
begin
  perform public.registro_web_guardar(t1, base, 'checkout');
  perform public.registro_web_guardar(t2, base || '{"phone":"987700222","document_number":"87700222","email":"dos@ejemplo.com"}', 'checkout');
  select id into ca from public.clientes_web where phone = '987700111';
  select id into cb from public.clientes_web where phone = '987700222';

  r := public.marketing_preparar(envio); cod := r ->> 'cupon';
  assert (r ->> 'ok')::boolean and cod ~ '^CUP-[A-HJ-NP-Z2-9]{8}$' and (r ->> 'hoy')::int = 1, r::text;
  assert public.marketing_preparar(envio) ->> 'error' = 'reciente', 'uno cada 30 días';
  assert public.marketing_preparar(envio || '{"clave":"otro@x.pe","claves":["987700111"]}') ->> 'error' = 'reciente', 'misma persona con otra clave';
  r2 := public.marketing_preparar(envio || '{"clave":"987700222","porcentaje":15}'); cod2 := r2 ->> 'cupon';
  assert public.marketing_preparar(envio || '{"clave":"987700333"}') ->> 'error' = 'limite', 'tope del día';
  assert (public.marketing_anular((r2 ->> 'id')::uuid) ->> 'ok')::boolean, 'no lo envié';
  assert public.campana_cupon_reclamar(t2, cod2) ->> 'error' = 'anulado', 'cupón anulado';
  r2 := public.marketing_preparar(envio || '{"clave":"987700222","porcentaje":15}'); cod2 := r2 ->> 'cupon';
  assert (r2 ->> 'ok')::boolean, 'el anulado no cuenta';

  -- Ver y reclamar.
  r := public.campana_cupon_ver(cod);
  assert r ->> 'estado' = 'activo' and (r ->> 'porcentaje')::int = 10 and (select count(*) from jsonb_object_keys(r)) = 4, r::text;
  assert public.campana_cupon_ver('CUP-22222222') ->> 'error' = 'codigo' and public.campana_cupon_ver('x') ->> 'error' = 'codigo';
  assert (public.campana_cupon_reclamar(t1, cod) ->> 'ok')::boolean;
  assert public.campana_cupon_reclamar(t1, cod) ->> 'error' = 'ya_reclamado';
  assert public.campana_cupon_reclamar(t2, cod) ->> 'error' = 'usado', 'otra persona no puede usarlo';
  r := public.ruleta_estado(t1);
  assert r ->> 'estado' = 'activo' and r ->> 'medio' = 'todos' and r ->> 'codigo' = cod, r::text;
  assert (public.ruleta_girar(t1, repeat('a', 32), '[{"id":"x","cantidad":1,"precio":200}]', 'manual') ->> 'repetido')::boolean, 'no gira con cupón activo';

  -- Pago manual: descuenta, se reserva y no se repite. Descartado vuelve; validado se consume.
  r := public.registro_web_pedido_enviar(t1, true, ped);
  assert (r ->> 'ruleta_porcentaje')::int = 10 and r ->> 'ruleta_codigo' = cod, r::text;
  r := public.registro_web_pedido_enviar(t1, true, ped || '{"codigo":"W-MK2BB","total":200}');
  assert (r ->> 'ruleta_porcentaje')::int = 0, 'segundo pedido sin descuento: ' || r::text;
  assert (select total from public.pedidos_web where codigo = 'W-MK2AA') = 180;
  update public.pedidos_web set estado = 'descartado' where codigo = 'W-MK2AA';
  assert public.ruleta_estado(t1) ->> 'estado' = 'activo', 'descartado: vuelve';

  -- Culqi con el mismo cupón.
  r := public.culqi_crear_pedido(t1, 'principal', calc, 'Recojo');
  assert (r ->> 'total_centimos')::int = 18000 and r ->> 'ruleta_codigo' = cod, r::text;
  assert (public.culqi_iniciar_cobro(t1, r ->> 'codigo') ->> 'ok')::boolean;
  r2 := public.culqi_marcar_pagado(r ->> 'codigo', 'chr_test_mk1', 18000, 'PEN', 'cobro');
  assert (r2 ->> 'ok')::boolean, r2::text;
  update public.pedidos_web set estado = 'validado' where codigo = r ->> 'codigo';
  select * into g from public.ruleta_giros where codigo = cod;
  assert g.estado = 'canjeado', g.estado;
  assert (public.culqi_crear_pedido(t1, 'principal', calc, 'Recojo') ->> 'total_centimos')::int = 20000, 'ya consumido';

  -- Solo el mejor cupón: con 20 % de la ruleta, el de 15 % no se gasta; con 5 %, lo reemplaza.
  insert into public.ruleta_giros(cliente_id, estado, premio, porcentaje, codigo, vence_en, medio) values (cb, 'activo', 'pct20', 20, 'NAV-000001', now() + interval '1 day', 'manual');
  assert public.campana_cupon_reclamar(t2, cod2) ->> 'error' = 'tiene_mejor';
  assert public.campana_cupon_ver(cod2) ->> 'estado' = 'activo';
  update public.ruleta_giros set porcentaje = 5, premio = 'pct5' where codigo = 'NAV-000001';
  assert (public.campana_cupon_reclamar(t2, cod2) ->> 'ok')::boolean;
  assert (public.ruleta_estado(t2) ->> 'porcentaje')::int = 15;
  -- Vencido: no descuenta y puede volver a girar.
  update public.ruleta_giros set vence_en = now() - interval '1 minute' where codigo = cod2;
  assert public.ruleta_estado(t2) ->> 'estado' = 'disponible', public.ruleta_estado(t2)::text;
  r := public.registro_web_pedido_enviar(t2, true, ped || '{"codigo":"W-MK2CC","total":200}');
  assert (r ->> 'ruleta_porcentaje')::int = 0, 'vencido no descuenta';

  -- Correo y baja.
  r := public.marketing_preparar('{"clave":"tres@ejemplo.com","correo":"tres@ejemplo.com","canal":"correo","porcentaje":0,"limite":50}');
  assert r ->> 'cupon' = '' and length(r ->> 'baja') = 48, r::text;
  assert (select estado from public.marketing_envios where id = (r ->> 'id')::uuid) = 'pendiente';
  assert not (public.marketing_baja(repeat('0', 48)) ->> 'ok')::boolean;
  assert (public.marketing_baja(r ->> 'baja') ->> 'ok')::boolean;
  assert public.marketing_preparar('{"clave":"tres@ejemplo.com","canal":"correo","limite":50,"repetir":true}') ->> 'error' = 'baja', 'la baja manda siempre';

  assert not has_table_privilege('anon', 'public.marketing_cupones', 'select') and not has_table_privilege('authenticated', 'public.marketing_envios', 'select');
  assert not has_function_privilege('anon', 'public.marketing_preparar(jsonb)', 'execute') and not has_function_privilege('anon', 'public.marketing_anular(uuid)', 'execute');
  raise notice 'marketing: todo bien';
end $$;
