-- Envíos de Mónica (16-dic-2026, corrección): un pedido que Studio tiene con producción «Entregado»
-- ya salió, aunque su estado de envío esté vacío (ventas antiguas). No debe aparecer como pendiente.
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
  left join lateral (
    select * from public.envios_despachos dd
     where dd.nv = e.nv and dd.estado in ('pendiente', 'aplicado')
     order by dd.creado_en desc limit 1) d on true;
$$;
revoke all on function public.envios__fila(public.envios_studio) from public, anon, authenticated;

-- La lista solo trae lo pendiente + lo despachado DESDE LA APP en los últimos días (no el histórico de Studio).
create or replace function public.envios_lista(p_dias integer default 7)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_dias integer := least(greatest(coalesce(p_dias, 7), 1), 31);
begin
  if not public.envios_puede() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return jsonb_build_object(
    'quien', public.envios_quien(),
    'admin', public.panel_es_admin(),
    'ahora', now(),
    'sincronizado_en', (select max(s.sincronizado_en) from public.envios_studio s),
    'envios', coalesce((
      select jsonb_agg(f order by (f ->> 'enviado')::boolean, nullif(f ->> 'fecha_prometida', '') nulls last,
                       f ->> 'vendido_en')
        from (select public.envios__fila(e) as f from public.envios_studio e where not e.eliminada) t
       where not (f ->> 'enviado')::boolean
          or (f -> 'despacho' is not null and f -> 'despacho' <> 'null'::jsonb
              and (f ->> 'enviado_en')::timestamptz > now() - make_interval(days => v_dias))), '[]'::jsonb));
end;
$$;
