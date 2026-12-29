-- Medición de los juegos (sala, adivinador, Sombrero, TIMO, ajedrez y álbum).
-- Solo agrega: dos tipos de evento y una consulta para el panel. No cambia ni borra datos.

alter table public.web_eventos drop constraint web_eventos_tipo_chk;
alter table public.web_eventos add constraint web_eventos_tipo_chk check (tipo in (
  'visita', 'ver_producto', 'filtrar', 'buscar', 'agregar_carrito',
  'abrir_carrito', 'iniciar_compra', 'pedido_whatsapp', 'clic_whatsapp',
  'compartir', 'tiempo',
  'me_gusta', 'quitar_me_gusta',
  'juego_inicio', 'juego_fin'
));

create or replace function public.panel_juego_de(p_ruta text)
returns text language sql immutable set search_path to '' as $$
  select case
    when p_ruta like '/adivina%' then 'adivina'
    when p_ruta like '/sombrero%' then 'sombrero'
    when p_ruta like '/juegos/timo%' then 'timo'
    when p_ruta like '/juegos/ajedrez%' then 'ajedrez'
    when p_ruta like '/juegos/album%' then 'album'
    when p_ruta like '/juegos%' then 'sala'
  end
$$;

create or replace function public.panel_juegos(
  p_desde timestamptz, p_hasta timestamptz, p_solo_peru boolean default true
) returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  v_res jsonb;
begin
  if not public.panel_es_admin() then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if p_hasta <= p_desde or p_hasta - p_desde > interval '3650 days' then
    raise exception 'Rango de fechas invalido' using errcode = '22023';
  end if;

  with ev0 as (
    select e.*, public.panel_juego_de(e.pagina) as juego
    from public.web_eventos e
    where e.creado >= p_desde and e.creado < p_hasta
      and e.host in ('boomart.pe', 'www.boomart.pe')
      and not public.panel_wa_invitacion(e.tipo, e.boton, e.pagina)
  ),
  ev as (
    select ev0.*, min(creado) filter (where juego is not null) over (partition by sid) as primer_juego
    from ev0
  ),
  -- "después": lo que hizo en la tienda una vez que ya había entrado a un juego
  ses as (
    select sid,
      (array_agg(vid order by creado))[1] as vid,
      public.panel_juego_de((array_agg(coalesce(landing, '/') order by creado))[1]) as entro_por,
      (array_agg(coalesce(fuente, 'directo') order by creado))[1] as fuente,
      (array_agg(coalesce(medio, '') order by creado))[1] as medio,
      (array_agg(tz order by creado))[1] as tz,
      (array_agg(pais order by creado) filter (where pais is not null and pais <> ''))[1] as pais,
      bool_or(humano) as humano,
      coalesce(bool_or(creado > primer_juego and (juego is null or tipo = 'ver_producto')), false) as tienda,
      coalesce(bool_or(creado > primer_juego and tipo = 'agregar_carrito'), false) as agrego,
      coalesce(bool_or(creado > primer_juego and tipo = 'clic_whatsapp'), false) as wa,
      coalesce(bool_or(creado > primer_juego and tipo = 'pedido_whatsapp'), false) as pedido
    from ev
    group by sid
  ),
  f as (select * from ses where (not p_solo_peru) or public.panel_es_peru(pais, tz)),
  porjuego as (
    select juego, sid,
      count(*) filter (where tipo = 'juego_inicio') as inicios,
      count(*) filter (where tipo = 'juego_fin') as fines,
      count(*) filter (where tipo = 'compartir') as compartidas
    from ev
    where juego is not null
    group by juego, sid
  ),
  x as (select p.juego, p.inicios, p.fines, p.compartidas, f.* from porjuego p join f using (sid)),
  s as (
    select sid, vid, fuente, medio, humano, tienda, agrego, wa, pedido,
      (entro_por is not null) as entro,
      sum(inicios) as inicios, sum(fines) as fines, sum(compartidas) as compartidas
    from x
    group by sid, vid, fuente, medio, humano, tienda, agrego, wa, pedido, entro_por
  )
  select jsonb_build_object(
    'total', (select jsonb_build_object(
        'visitas_web', (select count(*) from f),
        'sesiones', count(*), 'personas', count(distinct vid),
        'entraron', count(*) filter (where entro),
        'partidas', coalesce(sum(inicios), 0), 'terminadas', coalesce(sum(fines), 0),
        'compartidas', coalesce(sum(compartidas), 0),
        'tienda', count(*) filter (where tienda), 'agregaron', count(*) filter (where agrego),
        'wa', count(*) filter (where wa), 'pedido', count(*) filter (where pedido)
      ) from s),
    'juegos', (select coalesce(jsonb_agg(g order by (g ->> 'sesiones')::int desc), '[]'::jsonb) from (
        select jsonb_build_object(
          'juego', juego, 'sesiones', count(*), 'personas', count(distinct vid),
          'entraron', count(*) filter (where entro_por = juego),
          'partidas', coalesce(sum(inicios), 0), 'terminadas', coalesce(sum(fines), 0),
          'compartidas', coalesce(sum(compartidas), 0),
          'tienda', count(*) filter (where tienda), 'agregaron', count(*) filter (where agrego),
          'wa', count(*) filter (where wa), 'pedido', count(*) filter (where pedido)
        ) as g
        from x group by juego
      ) q),
    'fuentes', (select coalesce(jsonb_agg(h), '[]'::jsonb) from (
        select jsonb_build_object('fuente', fuente, 'medio', medio,
          'sesiones', count(*), 'entraron', count(*) filter (where entro)) as h
        from s group by fuente, medio
        order by count(*) desc limit 60
      ) q)
  ) into v_res;

  return v_res;
end;
$function$;

revoke all on function public.panel_juegos(timestamptz, timestamptz, boolean) from public, anon;
grant execute on function public.panel_juegos(timestamptz, timestamptz, boolean) to authenticated;
