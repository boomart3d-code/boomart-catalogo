-- Resumen del día para Venta BA (boomart.pe/panel/venta/), 19-dic-2026. Solo Adrián (panel_es_admin).
-- Lee lo que Studio ya sincroniza (ventas_studio), los pedidos web, los cobros que reporta Mónica y los
-- enlaces de compra. No guarda nada. Los envíos pendientes los cuenta la página con envios_lista (misma
-- regla que la app de Mónica).
create or replace function public.panel_resumen()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_hoy date := (now() at time zone 'America/Lima')::date;
  v_mes date := date_trunc('month', (now() at time zone 'America/Lima'))::date;
begin
  if not public.panel_es_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return jsonb_build_object(
    'hoy', v_hoy,
    'sincronizado_en', (select max(sincronizado_en) from public.ventas_studio),
    'ventas_hoy', (select jsonb_build_object('n', count(*), 'total', coalesce(sum(total), 0))
                     from public.ventas_studio
                    where not eliminada and (vendido_en at time zone 'America/Lima')::date = v_hoy),
    'ventas_mes', (select jsonb_build_object('n', count(*), 'total', coalesce(sum(total), 0))
                     from public.ventas_studio
                    where not eliminada and (vendido_en at time zone 'America/Lima')::date >= v_mes),
    'cobrado_hoy', (select coalesce(sum((a ->> 'monto')::numeric), 0)
                      from public.ventas_studio v, jsonb_array_elements(coalesce(v.abonos, '[]'::jsonb)) a
                     where not v.eliminada and left(a ->> 'fecha', 10) = to_char(v_hoy, 'YYYY-MM-DD')
                       and (a ->> 'monto') ~ '^-?[0-9]+(\.[0-9]+)?$'),
    'por_cobrar', (select jsonb_build_object('n', count(*), 'total', coalesce(sum(saldo), 0),
                                             'enviados', count(*) filter (where estado = 'Enviado - pendiente segundo abono'))
                     from public.ventas_studio
                    where not eliminada and not finalizada and saldo > 0.009),
    'pagos_reportados', (select count(*) from public.cobros_reportes where estado = 'pendiente'),
    'por_validar', coalesce((select jsonb_agg(jsonb_build_object(
                       'codigo', p.codigo, 'creado_en', p.creado_en, 'total', p.total,
                       'cliente', coalesce(p.cliente ->> 'full_name', ''), 'telefono', coalesce(p.cliente ->> 'phone', ''),
                       'pagado', p.pago_verificado and coalesce(p.pago_pasarela, '') ilike 'culqi%',
                       'medio', coalesce(p.metodo_pago_label, p.metodo_pago, ''), 'origen', p.origen,
                       'enlaces', coalesce(p.extras -> 'enlaces', '[]'::jsonb)) order by p.creado_en desc)
                     from public.pedidos_web p where p.estado in ('por_validar', 'esperando_pago')), '[]'::jsonb),
    'enlaces_activos', (select count(*) from public.enlaces_compra e where public.enlace__estado(e) = 'activo'),
    'enlaces_usados', coalesce((select jsonb_agg(jsonb_build_object(
                          'codigo', e.codigo, 'nombre', e.nombre, 'pedido', e.pedido_codigo, 'usado_en', e.usado_en,
                          'total', p.total, 'cliente', coalesce(p.cliente ->> 'full_name', ''),
                          'pagado', coalesce(p.pago_verificado, false) and coalesce(p.pago_pasarela, '') ilike 'culqi%',
                          'estado_pedido', p.estado) order by e.usado_en desc)
                        from public.enlaces_compra e left join public.pedidos_web p on p.codigo = e.pedido_codigo
                       where e.estado = 'usado' and e.usado_en > now() - interval '7 days'), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.panel_resumen() from public, anon;
grant execute on function public.panel_resumen() to authenticated;
