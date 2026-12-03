-- Panel de visitas v2: detalle para las pestanas Origen, Productos y Comportamiento.
--
-- SOLO LECTURA. No crea tablas, no cambia la medicion ni modifica eventos.
-- Igual que panel_resumen(): solo responde al correo del administrador y lee
-- web_eventos (que el navegador no puede leer directamente). El criterio de
-- sesion, "Solo Peru" y clase (rebote/curioso/interesado/intencion) es el mismo
-- de panel_resumen, para que los numeros de ambas funciones cuadren.
--
-- Devuelve:
--   origenes        por fuente/medio/campana/dominio de referencia (primer contacto)
--   origen_entradas por fuente/medio y pagina de entrada
--   productos       vistas (tienda / pagina propia), tiempo en su pagina, carrito,
--                   WhatsApp, compartidos, corazones y si salio en un pedido
--   paginas         paginas vistas con tiempo activo y desplazamiento promedio
--   acciones        cuantas veces y en cuantas visitas paso cada accion
--   dia_hora        entradas por dia de la semana y hora (hora de Lima)
--
-- Rollback: drop function public.panel_detalle(timestamptz, timestamptz, boolean);

create or replace function public.panel_detalle(
  p_desde timestamptz,
  p_hasta timestamptz,
  p_solo_peru boolean default true
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_res jsonb;
begin
  if not public.panel_es_admin() then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta <= p_desde or p_hasta - p_desde > interval '3650 days' then
    raise exception 'Rango de fechas invalido' using errcode = '22023';
  end if;

  with ev as (
    select * from public.web_eventos
    where creado >= p_desde and creado < p_hasta
      and host in ('boomart.pe', 'www.boomart.pe')
  ),
  ses0 as (
    select
      sid,
      min(creado) as inicio,
      (array_agg(vid order by creado))[1] as vid,
      (array_agg(fuente order by creado))[1] as fuente,
      (array_agg(medio order by creado))[1] as medio,
      (array_agg(campana order by creado))[1] as campana,
      (array_agg(ref order by creado))[1] as ref,
      (array_agg(coalesce(landing, '/') order by creado))[1] as landing,
      (array_agg(tz order by creado))[1] as tz,
      (array_agg(pais order by creado) filter (where pais is not null and pais <> ''))[1] as pais,
      bool_or(humano) as humano,
      bool_or(nuevo) as nuevo,
      count(*) filter (where tipo = 'ver_producto') as n_ver,
      count(distinct producto) filter (where tipo = 'ver_producto') as n_prod,
      count(*) filter (where tipo = 'agregar_carrito') as n_add,
      count(*) filter (where tipo = 'abrir_carrito') as n_cart,
      count(*) filter (where tipo = 'iniciar_compra') as n_ini,
      count(*) filter (where tipo = 'pedido_whatsapp') as n_ped,
      count(*) filter (where tipo = 'clic_whatsapp') as n_wa,
      count(*) filter (where tipo = 'clic_whatsapp' and producto is not null) as n_wa_prod,
      count(*) filter (where tipo = 'compartir') as n_comp
    from ev
    group by sid
  ),
  -- Una fila por pagina vista (sid + pv): su ruta, tiempo activo y desplazamiento.
  vistas as (
    select sid, pv,
      (array_agg(pagina order by creado))[1] as pagina,
      coalesce(max(seg) filter (where tipo = 'tiempo'), 0) as seg,
      max(scroll) filter (where tipo = 'tiempo') as scroll
    from ev
    where pv is not null
    group by sid, pv
  ),
  tiempo as (
    select sid, sum(seg)::int as seg from vistas group by sid
  ),
  cls as (
    select s.*, coalesce(t.seg, 0) as seg,
      case
        when n_add > 0 or n_wa_prod > 0 or n_ini > 0 or n_ped > 0 then 'intencion'
        when n_prod >= 2 or n_comp > 0 or n_wa > 0 or n_cart > 0 then 'interesado'
        when n_ver > 0 or coalesce(t.seg, 0) >= 10 then 'curioso'
        else 'rebote'
      end as clase
    from ses0 s
    left join tiempo t using (sid)
    where (not coalesce(p_solo_peru, true)) or public.panel_es_peru(s.pais, s.tz)
  ),
  ev_c as (
    select e.* from ev e join cls c using (sid)
  ),
  prod_base as (
    select producto,
      count(distinct sid) filter (where tipo = 'ver_producto') as vistas,
      count(distinct sid) filter (where tipo = 'ver_producto' and origen = 'tienda') as vistas_tienda,
      count(distinct sid) filter (where tipo = 'ver_producto' and origen = 'pagina') as vistas_pagina,
      count(distinct sid) filter (where tipo = 'agregar_carrito') as agregados,
      coalesce(sum(cantidad) filter (where tipo = 'agregar_carrito'), 0) as unidades,
      count(distinct sid) filter (where tipo = 'clic_whatsapp') as wa,
      count(distinct sid) filter (where tipo = 'compartir') as compartidos,
      count(distinct sid) filter (where tipo = 'me_gusta') as corazones
    from ev_c
    where producto is not null
    group by producto
  ),
  prod_tiempo as (
    select substring(v.pagina from '^/producto/([^/?#]+)') as producto,
      count(*) as vistas_medidas,
      round(avg(v.seg))::int as seg_promedio,
      round(avg(v.scroll))::int as scroll_promedio
    from vistas v
    join cls c using (sid)
    where v.pagina ~ '^/producto/[^/?#]+'
    group by 1
  ),
  prod_pedido as (
    select it ->> 'id' as producto,
      count(distinct e.sid) as en_pedido,
      coalesce(sum(nullif(it ->> 'cantidad', '')::int), 0) as unidades_pedido
    from ev_c e
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(e.extra -> 'items') = 'array' then e.extra -> 'items' else '[]'::jsonb end
    ) it
    where e.tipo = 'pedido_whatsapp' and it ->> 'id' is not null
    group by 1
  ),
  prod as (
    select coalesce(b.producto, t.producto, p.producto) as producto,
      coalesce(b.vistas, 0) as vistas,
      coalesce(b.vistas_tienda, 0) as vistas_tienda,
      coalesce(b.vistas_pagina, 0) as vistas_pagina,
      coalesce(b.agregados, 0) as agregados,
      coalesce(b.unidades, 0) as unidades,
      coalesce(b.wa, 0) as wa,
      coalesce(b.compartidos, 0) as compartidos,
      coalesce(b.corazones, 0) as corazones,
      coalesce(t.vistas_medidas, 0) as vistas_medidas,
      coalesce(t.seg_promedio, 0) as seg_promedio,
      t.scroll_promedio,
      coalesce(p.en_pedido, 0) as en_pedido,
      coalesce(p.unidades_pedido, 0) as unidades_pedido
    from prod_base b
    full join prod_tiempo t on t.producto = b.producto
    full join prod_pedido p on p.producto = coalesce(b.producto, t.producto)
  )
  select jsonb_build_object(
    'generado', now(),
    'origenes', (select coalesce(jsonb_agg(o order by (o ->> 'sesiones')::int desc), '[]'::jsonb) from (
        select jsonb_build_object(
          'fuente', coalesce(fuente, 'directo'),
          'medio', coalesce(medio, ''),
          'campana', coalesce(campana, ''),
          'ref', coalesce(ref, ''),
          'sesiones', count(*),
          'visitantes', count(distinct vid),
          'nuevos', count(distinct vid) filter (where nuevo),
          'interaccion', count(*) filter (where humano),
          'seg_total', coalesce(sum(seg) filter (where humano), 0),
          'vieron', count(*) filter (where n_ver > 0),
          'agregaron', count(*) filter (where n_add > 0),
          'wa', count(*) filter (where n_wa > 0),
          'pedido', count(*) filter (where n_ped > 0),
          'interesados', count(*) filter (where clase = 'interesado'),
          'intencion', count(*) filter (where clase = 'intencion'),
          'rebote', count(*) filter (where clase = 'rebote')
        ) as o
        from cls
        group by fuente, medio, campana, ref
        order by count(*) desc
        limit 400
      ) q),
    'origen_entradas', (select coalesce(jsonb_agg(o order by (o ->> 'sesiones')::int desc), '[]'::jsonb) from (
        select jsonb_build_object(
          'fuente', coalesce(fuente, 'directo'),
          'medio', coalesce(medio, ''),
          'ref', coalesce(ref, ''),
          'landing', landing,
          'sesiones', count(*),
          'intencion', count(*) filter (where clase = 'intencion')
        ) as o
        from cls
        group by fuente, medio, ref, landing
        order by count(*) desc
        limit 400
      ) q),
    'productos', (select coalesce(jsonb_agg(to_jsonb(p) order by p.vistas desc, p.agregados desc, p.seg_promedio desc), '[]'::jsonb) from (
        select * from prod
        order by vistas desc, agregados desc
        limit 120
      ) p),
    'paginas', (select coalesce(jsonb_agg(g order by (g ->> 'vistas')::int desc), '[]'::jsonb) from (
        select jsonb_build_object(
          'pagina', coalesce(v.pagina, '/'),
          'vistas', count(*),
          'sesiones', count(distinct v.sid),
          'seg_promedio', coalesce(round(avg(v.seg))::int, 0),
          'scroll_promedio', round(avg(v.scroll))::int
        ) as g
        from vistas v
        join cls c using (sid)
        group by coalesce(v.pagina, '/')
        order by count(*) desc
        limit 40
      ) q),
    'acciones', (select coalesce(jsonb_agg(a order by (a ->> 'veces')::int desc), '[]'::jsonb) from (
        select jsonb_build_object('tipo', tipo, 'veces', count(*), 'sesiones', count(distinct sid)) as a
        from ev_c
        where tipo not in ('visita', 'tiempo')
        group by tipo
      ) q),
    'dia_hora', (select coalesce(jsonb_agg(h), '[]'::jsonb) from (
        select jsonb_build_object(
          'dow', extract(isodow from inicio at time zone 'America/Lima')::int,
          'hora', extract(hour from inicio at time zone 'America/Lima')::int,
          'sesiones', count(*),
          'intencion', count(*) filter (where clase = 'intencion')
        ) as h
        from cls
        group by extract(isodow from inicio at time zone 'America/Lima'), extract(hour from inicio at time zone 'America/Lima')
      ) q)
  ) into v_res;

  return v_res;
end;
$$;

revoke all on function public.panel_detalle(timestamptz, timestamptz, boolean) from public, anon;
grant execute on function public.panel_detalle(timestamptz, timestamptz, boolean) to authenticated;
