-- Panel de visitas · Fase 2 (03/12/2026).
--
-- SOLO LECTURA: no modifica ni borra eventos guardados; cambia como se cuentan.
--
-- 1) Amigo secreto: los enlaces wa.me/?text= sin numero de BoomArt son personas
--    enviando el resultado del sorteo a sus amigos, no consultas a la tienda.
--    Hasta hoy se guardaban como clic_whatsapp con boton 'otro' en /amigo-secreto/.
--    Se excluyen de todos los conteos del panel (panel_wa_invitacion). Desde la
--    nueva version de track.js ya no se registran.
-- 2) Botones de WhatsApp: los clics antiguos con boton 'otro' se reparten por la
--    pagina donde ocurrieron (panel_boton_wa): personalizada, cosplay, catalogo...
-- 3) Tiempo con la ficha abierta en la tienda: track.js envia eventos 'tiempo' con
--    producto y origen 'ficha'. No cuentan como tiempo de pagina (producto is null)
--    y panel_detalle los resume por producto (seg_ficha, fichas_medidas).
--
-- Rollback: volver a aplicar schema_analitica_geo.sql (panel_resumen y
-- panel_entradas), 202612020001_panel_detalle.sql, 202610240001_panel_recorridos.sql
-- y 202611120001_panel_visitas_chatgpt.sql; luego
-- drop function public.panel_wa_invitacion(text, text, text);
-- drop function public.panel_boton_wa(text, text);

create or replace function public.panel_wa_invitacion(p_tipo text, p_boton text, p_pagina text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_tipo = 'clic_whatsapp'
    and coalesce(p_boton, 'otro') = 'otro'
    and coalesce(p_pagina, '') like '/amigo-secreto%';
$$;

create or replace function public.panel_boton_wa(p_boton text, p_pagina text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when coalesce(p_boton, 'otro') <> 'otro' then p_boton
    when p_pagina like '/impresion-3d-personalizada%' then 'personalizada'
    when p_pagina like '/cosplay%' then 'cosplay'
    when p_pagina like '/catalogo%' then 'catalogo'
    when p_pagina like '/nosotros%' then 'nosotros'
    when p_pagina like '/merchandising-corporativo%' then 'corporativo'
    when p_pagina like '/polos%' then 'polos'
    when p_pagina like '/amigo-secreto%' then 'amigo_secreto'
    when p_pagina like '/producto/%' then 'producto'
    when p_pagina like '/categoria/%' then 'categoria'
    else 'otro'
  end;
$$;

revoke all on function public.panel_wa_invitacion(text, text, text) from public, anon, authenticated;
revoke all on function public.panel_boton_wa(text, text) from public, anon, authenticated;

create or replace function public.panel_resumen(
  p_desde timestamptz,
  p_hasta timestamptz,
  p_solo_peru boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res jsonb;
begin
  if not public.panel_es_admin() then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if p_hasta <= p_desde or p_hasta - p_desde > interval '3650 days' then
    raise exception 'Rango de fechas invalido' using errcode = '22023';
  end if;

  with ev as (
    select * from public.web_eventos
    where creado >= p_desde and creado < p_hasta
      and host in ('boomart.pe', 'www.boomart.pe')
      and not public.panel_wa_invitacion(tipo, boton, pagina)
  ),
  ses0 as (
    select
      sid,
      min(creado) as inicio,
      (array_agg(vid order by creado))[1] as vid,
      (array_agg(fuente order by creado))[1] as fuente,
      (array_agg(medio order by creado))[1] as medio,
      (array_agg(campana order by creado))[1] as campana,
      (array_agg(dispositivo order by creado))[1] as dispositivo,
      (array_agg(tz order by creado))[1] as tz,
      (array_agg(pais order by creado) filter (where pais is not null and pais <> ''))[1] as pais,
      (array_agg(region order by creado) filter (where region is not null and region <> ''))[1] as region,
      (array_agg(ciudad order by creado) filter (where ciudad is not null and ciudad <> ''))[1] as ciudad,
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
  tiempo as (
    select sid, sum(m)::int as seg
    from (
      select sid, pv, max(seg) as m from ev where tipo = 'tiempo' and producto is null group by sid, pv
    ) x
    group by sid
  ),
  ses as (
    select s.*, coalesce(t.seg, 0) as seg,
           public.panel_es_peru(s.pais, s.tz) as peru,
           coalesce(s.pais, public.panel_pais_aprox(s.tz)) as pais_fin,
           (s.pais is not null) as pais_exacto
    from ses0 s
    left join tiempo t using (sid)
  ),
  cls0 as (
    select s.*,
      case
        when n_add > 0 or n_wa_prod > 0 or n_ini > 0 or n_ped > 0 then 'intencion'
        when n_prod >= 2 or n_comp > 0 or n_wa > 0 or n_cart > 0 then 'interesado'
        when n_ver > 0 or seg >= 10 then 'curioso'
        else 'rebote'
      end as clase
    from ses s
  ),
  cls as (
    select * from cls0
    where (not p_solo_peru) or peru
  )
  select jsonb_build_object(
    'generado', now(),
    'solo_peru', p_solo_peru,
    'desde_datos', (select min(creado) from public.web_eventos where host in ('boomart.pe', 'www.boomart.pe')),
    'geo_desde', (select min(creado) from public.web_eventos where pais is not null and host in ('boomart.pe', 'www.boomart.pe')),
    'sesiones_total', (select count(*) from ses),
    'fuera_peru', (select count(*) from ses where not peru),
    'kpi', (select jsonb_build_object(
        'sesiones', count(*),
        'visitantes', count(distinct vid),
        'nuevos', count(distinct vid) filter (where nuevo),
        'con_interaccion', count(*) filter (where humano),
        'seg_promedio', coalesce(round(avg(seg) filter (where humano))::int, 0),
        'seg_mediana', coalesce(round(percentile_cont(0.5) within group (order by seg) filter (where humano))::int, 0)
      ) from cls),
    'embudo', (select jsonb_build_object(
        'entraron', count(*),
        'interaccion', count(*) filter (where humano),
        'vieron_producto', count(*) filter (where n_ver > 0),
        'agregaron', count(*) filter (where n_add > 0),
        'iniciaron', count(*) filter (where n_ini > 0),
        'pedido', count(*) filter (where n_ped > 0),
        'wa_clic', count(*) filter (where n_wa > 0),
        'wa_producto', count(*) filter (where n_wa_prod > 0)
      ) from cls),
    'clases', (select coalesce(jsonb_object_agg(clase, n), '{}'::jsonb)
               from (select clase, count(*) as n from cls group by clase) c),
    'tiempo', (select jsonb_build_object(
        'menos10', count(*) filter (where seg < 10),
        'de10a30', count(*) filter (where seg >= 10 and seg < 30),
        'de30a60', count(*) filter (where seg >= 30 and seg < 60),
        'de1a3', count(*) filter (where seg >= 60 and seg < 180),
        'mas3', count(*) filter (where seg >= 180)
      ) from cls),
    'fuentes', (select coalesce(jsonb_agg(f order by (f ->> 'sesiones')::int desc), '[]'::jsonb) from (
        select jsonb_build_object(
          'fuente', coalesce(fuente, 'directo'),
          'medio', coalesce(medio, ''),
          'campana', coalesce(campana, ''),
          'sesiones', count(*),
          'visitantes', count(distinct vid),
          'interaccion', count(*) filter (where humano),
          'seg_promedio', coalesce(round(avg(seg) filter (where humano))::int, 0),
          'vieron', count(*) filter (where n_ver > 0),
          'agregaron', count(*) filter (where n_add > 0),
          'wa', count(*) filter (where n_wa > 0),
          'pedido', count(*) filter (where n_ped > 0),
          'intencion', count(*) filter (where clase = 'intencion')
        ) as f
        from cls
        group by fuente, medio, campana
        order by count(*) desc
        limit 40
      ) q),
    'productos', (select coalesce(jsonb_agg(p order by (p ->> 'vistas')::int desc, (p ->> 'agregados')::int desc), '[]'::jsonb) from (
        select jsonb_build_object(
          'producto', e.producto,
          'vistas', count(distinct e.sid) filter (where e.tipo = 'ver_producto'),
          'agregados', count(distinct e.sid) filter (where e.tipo = 'agregar_carrito'),
          'unidades', coalesce(sum(e.cantidad) filter (where e.tipo = 'agregar_carrito'), 0),
          'wa', count(distinct e.sid) filter (where e.tipo = 'clic_whatsapp'),
          'compartidos', count(distinct e.sid) filter (where e.tipo = 'compartir')
        ) as p
        from ev e
        join cls c on c.sid = e.sid
        where e.producto is not null
        group by e.producto
        order by count(distinct e.sid) filter (where e.tipo = 'ver_producto') desc
        limit 60
      ) q),
    'dias', (select coalesce(jsonb_agg(d order by d ->> 'dia'), '[]'::jsonb) from (
        select jsonb_build_object(
          'dia', to_char((inicio at time zone 'America/Lima')::date, 'YYYY-MM-DD'),
          'sesiones', count(*),
          'visitantes', count(distinct vid),
          'interaccion', count(*) filter (where humano),
          'intencion', count(*) filter (where clase = 'intencion')
        ) as d
        from cls
        group by (inicio at time zone 'America/Lima')::date
      ) q),
    'horas', (select coalesce(jsonb_agg(h order by (h ->> 'hora')::int), '[]'::jsonb) from (
        select jsonb_build_object(
          'hora', extract(hour from inicio at time zone 'America/Lima')::int,
          'sesiones', count(*)
        ) as h
        from cls
        group by extract(hour from inicio at time zone 'America/Lima')
      ) q),
    'dispositivos', (select coalesce(jsonb_object_agg(coalesce(dispositivo, '?'), n), '{}'::jsonb)
                     from (select dispositivo, count(*) as n from cls group by dispositivo) q),
    'whatsapp_botones', (select coalesce(jsonb_agg(b order by (b ->> 'clics')::int desc), '[]'::jsonb) from (
        select jsonb_build_object(
          'boton', public.panel_boton_wa(e.boton, e.pagina),
          'clics', count(*),
          'sesiones', count(distinct e.sid)
        ) as b
        from ev e
        join cls c on c.sid = e.sid
        where e.tipo = 'clic_whatsapp'
        group by public.panel_boton_wa(e.boton, e.pagina)
      ) q),
    'busquedas', (select coalesce(jsonb_agg(b order by (b ->> 'veces')::int desc), '[]'::jsonb) from (
        select jsonb_build_object('texto', lower(e.extra ->> 'q'), 'veces', count(*)) as b
        from ev e
        join cls c on c.sid = e.sid
        where e.tipo = 'buscar' and e.extra ->> 'q' is not null
        group by lower(e.extra ->> 'q')
        order by count(*) desc
        limit 10
      ) q),
    'categorias', (select coalesce(jsonb_agg(b order by (b ->> 'veces')::int desc), '[]'::jsonb) from (
        select jsonb_build_object('categoria', e.extra ->> 'categoria', 'veces', count(*)) as b
        from ev e
        join cls c on c.sid = e.sid
        where e.tipo = 'filtrar' and e.extra ->> 'categoria' is not null
        group by e.extra ->> 'categoria'
        order by count(*) desc
        limit 10
      ) q),
    -- Paises y lugares: NO se filtran por "solo Peru" (se quiere ver todo el mundo).
    'paises', (select coalesce(jsonb_agg(p order by (p ->> 'sesiones')::int desc), '[]'::jsonb) from (
        select jsonb_build_object(
          'pais', pais_fin,
          'sesiones', count(*),
          'visitantes', count(distinct vid),
          'interaccion', count(*) filter (where humano),
          'interesados', count(*) filter (where clase = 'interesado'),
          'intencion', count(*) filter (where clase = 'intencion'),
          'seg_promedio', coalesce(round(avg(seg) filter (where humano))::int, 0),
          'exactas', count(*) filter (where pais_exacto)
        ) as p
        from cls0
        group by pais_fin
        order by count(*) desc
        limit 80
      ) q),
    'lugares', (select coalesce(jsonb_agg(l order by (l ->> 'sesiones')::int desc), '[]'::jsonb) from (
        select jsonb_build_object(
          'pais', pais_fin,
          'region', region,
          'ciudad', ciudad,
          'sesiones', count(*),
          'interaccion', count(*) filter (where humano),
          'intencion', count(*) filter (where clase = 'intencion')
        ) as l
        from cls0
        where pais_exacto
        group by pais_fin, region, ciudad
        order by count(*) desc
        limit 300
      ) q),
    'sin_geo', (select count(*) from cls0 where not pais_exacto)
  ) into v_res;

  return v_res;
end;
$$;

revoke all on function public.panel_resumen(timestamptz, timestamptz, boolean) from public, anon;
grant execute on function public.panel_resumen(timestamptz, timestamptz, boolean) to authenticated;

create or replace function public.panel_entradas(
  p_desde timestamptz,
  p_hasta timestamptz,
  p_solo_peru boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res jsonb;
begin
  if not public.panel_es_admin() then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if p_hasta <= p_desde or p_hasta - p_desde > interval '3650 days' then
    raise exception 'Rango de fechas invalido' using errcode = '22023';
  end if;

  with ev as (
    select * from public.web_eventos
    where creado >= p_desde and creado < p_hasta
      and host in ('boomart.pe', 'www.boomart.pe')
      and not public.panel_wa_invitacion(tipo, boton, pagina)
  ),
  ses as (
    select
      sid,
      (array_agg(vid order by creado))[1] as vid,
      (array_agg(coalesce(landing, '/') order by creado))[1] as landing,
      (array_agg(tz order by creado))[1] as tz,
      (array_agg(pais order by creado) filter (where pais is not null and pais <> ''))[1] as pais,
      bool_or(humano) as humano,
      count(*) filter (where tipo = 'ver_producto') as n_ver,
      count(*) filter (where tipo = 'agregar_carrito') as n_add,
      count(*) filter (where tipo = 'iniciar_compra') as n_ini,
      count(*) filter (where tipo = 'pedido_whatsapp') as n_ped,
      count(*) filter (where tipo = 'clic_whatsapp') as n_wa,
      count(*) filter (where tipo = 'clic_whatsapp' and producto is not null) as n_wa_prod
    from ev
    group by sid
  ),
  tiempo as (
    select sid, sum(m)::int as seg
    from (
      select sid, pv, max(seg) as m from ev where tipo = 'tiempo' and producto is null group by sid, pv
    ) x
    group by sid
  ),
  f as (
    select s.*, coalesce(t.seg, 0) as seg
    from ses s
    left join tiempo t using (sid)
    where (not p_solo_peru) or public.panel_es_peru(s.pais, s.tz)
  )
  select coalesce(jsonb_agg(r order by (r ->> 'sesiones')::int desc), '[]'::jsonb)
  into v_res
  from (
    select jsonb_build_object(
      'landing', landing,
      'sesiones', count(*),
      'visitantes', count(distinct vid),
      'interaccion', count(*) filter (where humano),
      'seg_promedio', coalesce(round(avg(seg) filter (where humano))::int, 0),
      'vieron', count(*) filter (where n_ver > 0),
      'agregaron', count(*) filter (where n_add > 0),
      'wa', count(*) filter (where n_wa > 0),
      'pedido', count(*) filter (where n_ped > 0),
      'intencion', count(*) filter (where n_add > 0 or n_wa_prod > 0 or n_ini > 0 or n_ped > 0)
    ) as r
    from f
    group by landing
    order by count(*) desc
    limit 40
  ) q;

  return v_res;
end;
$$;

revoke all on function public.panel_entradas(timestamptz, timestamptz, boolean) from public, anon;
grant execute on function public.panel_entradas(timestamptz, timestamptz, boolean) to authenticated;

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
      and not public.panel_wa_invitacion(tipo, boton, pagina)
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
      coalesce(max(seg) filter (where tipo = 'tiempo' and producto is null), 0) as seg,
      max(scroll) filter (where tipo = 'tiempo' and producto is null) as scroll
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
    where producto is not null and tipo <> 'tiempo'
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
  -- Tiempo con la ficha abierta dentro de la tienda (evento tiempo con origen 'ficha').
  -- Se suma por visita y producto (puede llegar en varios tramos) y se promedia.
  prod_ficha as (
    select producto, count(*) as fichas_medidas, round(avg(s))::int as seg_ficha
    from (
      select sid, producto, sum(seg) as s
      from ev_c
      where tipo = 'tiempo' and origen = 'ficha' and producto is not null and seg > 0
      group by sid, producto
    ) x
    group by producto
  ),
  prod as (
    select coalesce(b.producto, t.producto, p.producto, f.producto) as producto,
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
      coalesce(p.unidades_pedido, 0) as unidades_pedido,
      coalesce(f.fichas_medidas, 0) as fichas_medidas,
      coalesce(f.seg_ficha, 0) as seg_ficha
    from prod_base b
    full join prod_tiempo t on t.producto = b.producto
    full join prod_pedido p on p.producto = coalesce(b.producto, t.producto)
    full join prod_ficha f on f.producto = coalesce(b.producto, t.producto, p.producto)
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
    'whatsapp', (select coalesce(jsonb_agg(w order by (w ->> 'clics')::int desc), '[]'::jsonb) from (
        select jsonb_build_object(
          'boton', public.panel_boton_wa(boton, pagina),
          'clics', count(*),
          'sesiones', count(distinct sid),
          'con_producto', count(distinct sid) filter (where producto is not null)
        ) as w
        from ev_c
        where tipo = 'clic_whatsapp'
        group by public.panel_boton_wa(boton, pagina)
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

create or replace function public.panel_recorridos(
  p_desde timestamptz, p_hasta timestamptz, p_solo_peru boolean default true,
  p_sid text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare resultado jsonb;
begin
  if not public.panel_es_admin() then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta <= p_desde then
    raise exception 'Rango invalido' using errcode = '22023';
  end if;
  if p_sid is not null then
    -- La selección debe pertenecer al rango y filtro del panel.
    if not exists (select 1 from public.web_eventos e where e.sid = p_sid
      and e.creado >= p_desde and e.creado < p_hasta
      and e.host in ('boomart.pe','www.boomart.pe')
      and e.tipo in ('abrir_carrito','iniciar_compra','pedido_whatsapp','clic_whatsapp')
      and not public.panel_wa_invitacion(e.tipo,e.boton,e.pagina)
      and (not p_solo_peru or public.panel_es_peru(e.pais,e.tz))) then
      return '[]'::jsonb;
    end if;
    select coalesce(jsonb_agg(to_jsonb(x) order by x.creado,x.id),'[]'::jsonb) into resultado
    from (select e.id,e.creado,e.tipo,e.producto,e.boton,e.origen,e.valor,e.cantidad,
      e.extra,e.pagina,e.landing,e.fuente,e.medio,e.campana,e.ref,e.dispositivo,
      e.pais,e.region,e.ciudad,e.tz,e.idioma
      from public.web_eventos e where e.sid = p_sid
      and e.host in ('boomart.pe','www.boomart.pe')
      and e.creado < p_hasta
      and e.tipo <> 'tiempo' and not public.panel_wa_invitacion(e.tipo,e.boton,e.pagina)
      order by e.creado,e.id limit 501) x;
    return resultado;
  end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.ultima desc),'[]'::jsonb) into resultado
  from (select e.sid, min(e.creado) inicio,max(e.creado) ultima,
    (array_agg(e.fuente order by e.creado))[1] fuente,
    (array_agg(e.landing order by e.creado))[1] landing,
    bool_or(e.tipo='abrir_carrito') carrito,
    bool_or(e.tipo='iniciar_compra') inicio_compra,
    bool_or(e.tipo='pedido_whatsapp') pedido,
    bool_or(e.tipo='clic_whatsapp' and not public.panel_wa_invitacion(e.tipo,e.boton,e.pagina)) whatsapp
    from public.web_eventos e where e.creado >= p_desde and e.creado < p_hasta
    and e.host in ('boomart.pe','www.boomart.pe')
    and (not p_solo_peru or public.panel_es_peru(e.pais,e.tz))
    group by e.sid
    having bool_or(e.tipo in ('abrir_carrito','iniciar_compra','pedido_whatsapp','clic_whatsapp')
      and not public.panel_wa_invitacion(e.tipo,e.boton,e.pagina))
    order by max(e.creado) desc limit 100) x;
  return resultado;
end;
$$;
revoke all on function public.panel_recorridos(timestamptz,timestamptz,boolean,text) from public,anon;
grant execute on function public.panel_recorridos(timestamptz,timestamptz,boolean,text) to authenticated;

create or replace function public.panel_visitas_chatgpt(
  p_desde timestamptz, p_hasta timestamptz, p_solo_peru boolean default true,
  p_canal text default null, p_antes timestamptz default null, p_antes_id bigint default null
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare resultado jsonb;
begin
  if not public.panel_es_admin() then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta <= p_desde
    or (p_canal is not null and p_canal not in ('anuncio','referido'))
    or ((p_antes is null) <> (p_antes_id is null)) then
    raise exception 'Filtro invalido' using errcode = '22023';
  end if;

  with candidatas as (
    select e.id, e.sid, e.creado, e.campana, e.landing, e.dispositivo,
      case
        when e.fuente in ('chatgpt_ads','chatgpt-ads','openai_ads','openai-ads')
          or (e.fuente in ('chatgpt','chatgpt.com','chat.openai.com','openai','openai.com')
            and e.medio in ('paid','cpc','anuncio','paid_search','paid_social')) then 'anuncio'
        when e.fuente in ('chatgpt','chatgpt.com','chat.openai.com')
          or (e.fuente = 'ia' and e.medio in ('chatgpt.com','chat.openai.com')) then 'referido'
      end canal
    from public.web_eventos e
    where e.tipo = 'visita' and e.host in ('boomart.pe','www.boomart.pe')
      and e.creado >= p_desde and e.creado < p_hasta
      and (not coalesce(p_solo_peru, true) or public.panel_es_peru(e.pais,e.tz))
      and (p_antes is null or (e.creado,e.id) < (p_antes,p_antes_id))
  ), pagina as materialized (
    select c.*
    from candidatas c
    where c.canal is not null and (p_canal is null or c.canal = p_canal)
      and not exists (
        select 1 from public.web_eventos e
        where e.sid = c.sid and e.tipo = 'visita'
          and e.host in ('boomart.pe','www.boomart.pe') and (e.creado,e.id) < (c.creado,c.id)
      )
    order by c.creado desc,c.id desc limit 51
  )
  select jsonb_build_object(
    'hay_mas', (select count(*) > 50 from pagina),
    'visitas', coalesce(jsonb_agg(to_jsonb(fila) - 'orden' order by fila.creado desc,fila.orden desc),'[]'::jsonb)
  ) into resultado
  from (
    select p.id::text id, p.id orden, p.creado, p.canal, p.campana, p.landing, p.dispositivo,
      a.interaccion, a.productos, a.carrito, a.compra, a.whatsapp, a.pedido
    from (select * from pagina order by creado desc,id desc limit 50) p
    cross join lateral (
      select coalesce(bool_or(e.humano),false) interaccion,
        count(distinct e.producto) filter (where e.tipo = 'ver_producto') productos,
        coalesce(bool_or(e.tipo = 'agregar_carrito'),false) carrito,
        coalesce(bool_or(e.tipo = 'iniciar_compra'),false) compra,
        coalesce(bool_or(e.tipo = 'clic_whatsapp' and not public.panel_wa_invitacion(e.tipo,e.boton,e.pagina)),false) whatsapp,
        coalesce(bool_or(e.tipo = 'pedido_whatsapp'),false) pedido
      from public.web_eventos e
      where e.sid = p.sid and e.host in ('boomart.pe','www.boomart.pe')
        and e.creado < p_hasta
    ) a
  ) fila;
  return resultado;
end;
$$;

revoke all on function public.panel_visitas_chatgpt(timestamptz,timestamptz,boolean,text,timestamptz,bigint) from public,anon;
grant execute on function public.panel_visitas_chatgpt(timestamptz,timestamptz,boolean,text,timestamptz,bigint) to authenticated;
