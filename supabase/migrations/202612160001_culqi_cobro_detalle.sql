-- Detalle de la venta en el panel de Culqi (pedido de Adrián, 16/12/2026).
-- culqi_iniciar_cobro devuelve además productos, entrega, nombre y WhatsApp del cliente para que
-- culqi-cobrar los ponga en la descripción y los datos de la venta (antes solo «BoomArt pedido W-…»).
-- Solo agrega campos a la respuesta; el resto de la función es igual a 202612120001.

create or replace function public.culqi_iniciar_cobro(p_token text, p_codigo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.clientes_web%rowtype; p public.pedidos_culqi%rowtype; g public.ruleta_giros%rowtype;
begin
  c := public._culqi_cliente(p_token);
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'token'); end if;
  select * into p from public.pedidos_culqi where codigo = upper(coalesce(p_codigo, '')) for update;
  if p.id is null or p.cliente_id <> c.id then return jsonb_build_object('ok', false, 'error', 'pedido'); end if;
  if p.estado = 'pagado' then return jsonb_build_object('ok', false, 'error', 'pagado', 'codigo', p.codigo); end if;
  if p.estado = 'vencido' or p.creado_en < now() - interval '24 hours' then
    update public.pedidos_culqi set estado = 'vencido', actualizado_en = now() where id = p.id;
    return jsonb_build_object('ok', false, 'error', 'vencido');
  end if;
  if p.estado = 'cobrando' and p.cobro_desde > now() - interval '3 minutes' then
    return jsonb_build_object('ok', false, 'error', 'en_proceso');
  end if;
  if p.intentos >= 8 then return jsonb_build_object('ok', false, 'error', 'intentos'); end if;
  if p.ruleta_codigo <> '' then
    select * into g from public.ruleta_giros
     where codigo = p.ruleta_codigo and cliente_id = c.id for update;
    if g.id is null or g.estado <> 'activo' or g.medio <> 'linea'
       or exists (select 1 from public.pedidos_culqi o
                   where o.ruleta_codigo = p.ruleta_codigo and o.id <> p.id
                     and (o.estado = 'pagado' or (o.estado = 'cobrando' and o.cobro_desde > now() - interval '3 minutes'))) then
      update public.pedidos_culqi set estado = 'vencido', actualizado_en = now() where id = p.id;
      return jsonb_build_object('ok', false, 'error', 'cupon');
    end if;
  end if;
  update public.pedidos_culqi
     set estado = 'cobrando', cobro_desde = now(), intentos = intentos + 1, actualizado_en = now()
   where id = p.id;
  return jsonb_build_object('ok', true, 'codigo', p.codigo, 'total_centimos', p.total_centimos,
                            'moneda', p.moneda, 'correo', p.correo, 'tienda', p.tienda,
                            -- Detalle para el panel de ventas de Culqi (16/12/2026).
                            'items', p.items, 'destino', p.destino,
                            'cliente', c.full_name, 'telefono', c.phone);
end;
$$;
revoke all on function public.culqi_iniciar_cobro(text, text) from public, anon, authenticated;
grant execute on function public.culqi_iniciar_cobro(text, text) to service_role;
