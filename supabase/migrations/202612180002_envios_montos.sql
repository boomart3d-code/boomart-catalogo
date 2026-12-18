-- Envíos de Mónica (18-dic-2026, pedido de Adrián): mostrar el total del pedido, cuánto pagó, cuánto
-- falta y el precio de cada producto. Se toman de ventas_studio (lo que Studio ya sube para el portal
-- de ventas), así no hace falta cambiar Studio. Solo lo ve quien tiene acceso a envíos.
create or replace function public.envios__fila(e public.envios_studio)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'nv', e.nv, 'canal', e.canal, 'metodo', e.metodo, 'vendido_en', e.vendido_en,
    'fecha_prometida', e.fecha_prometida,
    'cliente_nombre', e.cliente_nombre, 'cliente_telefono', e.cliente_telefono, 'cliente_pais', e.cliente_pais,
    'cliente_correo', e.cliente_correo, 'cliente_usuario', e.cliente_usuario,
    'recibe_otro', e.recibe_otro, 'recibe_nombre', e.recibe_nombre, 'recibe_doc_tipo', e.recibe_doc_tipo,
    'recibe_documento', e.recibe_documento, 'recibe_telefono', e.recibe_telefono,
    'direccion', e.direccion, 'departamento', e.departamento, 'provincia', e.provincia, 'distrito', e.distrito,
    'agencia', e.agencia, 'agencia_direccion', e.agencia_direccion, 'notas_envio', e.notas_envio,
    'cobrar_envio_antes', e.cobrar_envio_antes, 'productos', e.productos, 'produccion', e.produccion,
    'estado_envio', e.estado_envio, 'guia', e.guia,
    -- Montos (18-dic, pedido de Adrián): Mónica ve total, lo pagado y el saldo, y el precio por producto.
    'total', v.total, 'pagado', v.abonado, 'saldo', v.saldo, 'venta_productos', v.productos,
    'enviado', (e.estado_envio in ('Enviado', 'Entregado') or e.produccion = 'Entregado' or d.id is not null),
    'enviado_en', coalesce(d.creado_en, e.enviado_en),
    'enviado_por', coalesce(d.creado_por, nullif(e.enviado_por, '')),
    'despacho', case when d.id is null then null else jsonb_build_object(
      'id', d.id, 'estado', d.estado, 'guia', d.guia, 'voucher', d.voucher, 'nota', d.nota,
      'creado_en', d.creado_en, 'creado_por', d.creado_por, 'confirmo_duplicado', d.confirmo_duplicado,
      'deshacer', (d.estado = 'pendiente' and d.creado_en > now() - interval '30 minutes'
                   and (d.creado_email = lower(coalesce(auth.jwt() ->> 'email', '')) or public.panel_es_admin())))
    end)
  from (select 1) x
  left join public.ventas_studio v on v.nv = e.nv and not v.eliminada
  left join lateral (
    select * from public.envios_despachos dd
     where dd.nv = e.nv and dd.estado in ('pendiente', 'aplicado')
     order by dd.creado_en desc limit 1) d on true;
$$;
revoke all on function public.envios__fila(public.envios_studio) from public, anon, authenticated;
