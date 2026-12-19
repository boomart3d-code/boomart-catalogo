-- Enlaces de compra para productos personalizados (pedido de Adrián, 18/19-dic-2026).
--
-- Adrián crea desde Venta BA un producto personalizado (nombre, precio pactado, cantidad, foto) y envía
-- el enlace boomart.pe/pedido/?p=CODIGO. El cliente compra por el flujo web normal (registro, ruleta,
-- Yape/Plin o tarjeta Culqi). En el carrito la línea va con id «enlace:CODIGO».
--
-- Seguridad del precio: un control en pedidos_web (antes de guardar) compara cada línea «enlace:» con la
-- tabla. Pago manual (Yape/Plin/transferencia): si el precio o la cantidad no coinciden, o el enlace no
-- está disponible, el pedido se RECHAZA. Pago con tarjeta: el precio ya lo calculó el servidor; si algo no
-- cuadra NO se rechaza (el cobro ya se hizo) y entra con una alerta para Adrián. En ambos casos el enlace
-- queda «usado» con el código W-. Si Adrián descarta el pedido en Studio, el enlace vuelve a «activo».
-- Reglas de Adrián: un solo uso, vence a los 7 días, anulable; la ruleta aplica igual que en la tienda.

create table if not exists public.enlaces_compra (
  codigo text primary key check (codigo ~ '^[A-HJ-NP-Z2-9]{6}$'),
  nombre text not null check (length(btrim(nombre)) between 2 and 150),
  descripcion text not null default '' check (length(descripcion) <= 500),
  precio numeric(10, 2) not null check (precio >= 1 and precio <= 100000),
  cantidad integer not null default 1 check (cantidad between 1 and 20),
  foto text not null default '' check (length(foto) <= 300),
  creado_en timestamptz not null default now(),
  vence_en timestamptz not null default now() + interval '7 days',
  estado text not null default 'activo' check (estado in ('activo', 'usado', 'anulado')),
  pedido_codigo text not null default '',
  usado_en timestamptz,
  creado_por text not null default ''
);
create index if not exists enlaces_compra_creado_idx on public.enlaces_compra(creado_en desc);
alter table public.enlaces_compra enable row level security;
alter table public.enlaces_compra force row level security;
revoke all on public.enlaces_compra from public, anon, authenticated;
grant select, insert, update on public.enlaces_compra to service_role;

-- Estado efectivo: un enlace activo pasado su fecha se considera vencido.
create or replace function public.enlace__estado(e public.enlaces_compra)
returns text language sql stable set search_path = '' as $$
  select case when e.estado = 'activo' and e.vence_en < now() then 'vencido' else e.estado end;
$$;
revoke all on function public.enlace__estado(public.enlaces_compra) from public, anon, authenticated;

-- ---------------------------------------------------------------- panel de Adrián
create or replace function public.panel_enlace_crear(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_code text; v_try integer := 0; v_alfabeto text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; e public.enlaces_compra;
  v_dias integer := least(greatest(coalesce((p ->> 'dias')::integer, 7), 1), 30);
begin
  if not public.panel_es_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if length(btrim(coalesce(p ->> 'nombre', ''))) < 2 then raise exception 'Escribe el nombre del producto.' using hint = 'nombre'; end if;
  if coalesce((p ->> 'precio')::numeric, 0) < 1 then raise exception 'Escribe el precio.' using hint = 'precio'; end if;
  loop
    v_try := v_try + 1;
    v_code := (select string_agg(substr(v_alfabeto, 1 + floor(random() * length(v_alfabeto))::int, 1), '') from generate_series(1, 6));
    exit when not exists (select 1 from public.enlaces_compra x where x.codigo = v_code);
    if v_try > 30 then raise exception 'No se pudo generar el código.'; end if;
  end loop;
  insert into public.enlaces_compra(codigo, nombre, descripcion, precio, cantidad, foto, vence_en, creado_por)
  values (v_code, left(btrim(p ->> 'nombre'), 150), left(btrim(coalesce(p ->> 'descripcion', '')), 500),
          round((p ->> 'precio')::numeric, 2), greatest(1, least(20, coalesce((p ->> 'cantidad')::integer, 1))),
          left(btrim(coalesce(p ->> 'foto', '')), 300), now() + make_interval(days => v_dias),
          lower(coalesce(auth.jwt() ->> 'email', '')))
  returning * into e;
  return to_jsonb(e) || jsonb_build_object('estado', public.enlace__estado(e));
end;
$$;

create or replace function public.panel_enlaces()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.panel_es_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(e) || jsonb_build_object('estado', public.enlace__estado(e)) order by e.creado_en desc)
                     from (select * from public.enlaces_compra order by creado_en desc limit 60) e), '[]'::jsonb);
end;
$$;

create or replace function public.panel_enlace_anular(p_codigo text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.panel_es_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  update public.enlaces_compra set estado = 'anulado' where codigo = upper(btrim(coalesce(p_codigo, ''))) and estado = 'activo';
  return found;
end;
$$;

-- ---------------------------------------------------------------- público (página del enlace y servidor de cobro)
-- Solo lo necesario para mostrar y cobrar: nunca quién lo creó ni a qué pedido fue.
create or replace function public.enlace_publico(p_codigo text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare e public.enlaces_compra; v_estado text;
begin
  select * into e from public.enlaces_compra x where x.codigo = upper(btrim(coalesce(p_codigo, '')));
  if not found then return jsonb_build_object('disponible', false, 'estado', 'no_existe'); end if;
  v_estado := public.enlace__estado(e);
  return jsonb_build_object('disponible', v_estado = 'activo', 'estado', v_estado, 'codigo', e.codigo, 'nombre', e.nombre,
                            'descripcion', e.descripcion, 'precio', e.precio, 'cantidad', e.cantidad, 'foto', e.foto,
                            'vence_en', e.vence_en);
end;
$$;

-- ---------------------------------------------------------------- control en pedidos_web
create or replace function public._enlaces_pedido_antes()
returns trigger language plpgsql security definer set search_path = '' as $$
declare it jsonb; v_items jsonb := '[]'::jsonb; v_code text; e public.enlaces_compra; v_estado text; v_falla text;
  v_tarjeta boolean := coalesce(new.pago_pasarela, '') ilike 'culqi%' or coalesce(new.pago_con_tarjeta, false);
  v_usados text[] := '{}';
begin
  if new.items is null or not exists (select 1 from jsonb_array_elements(new.items) x where x ->> 'id' like 'enlace:%') then
    return new;
  end if;
  for it in select * from jsonb_array_elements(new.items) loop
    if coalesce(it ->> 'id', '') like 'enlace:%' then
      v_code := upper(substr(it ->> 'id', 8));
      select * into e from public.enlaces_compra x where x.codigo = v_code for update;
      v_falla := null;
      if not found then v_falla := 'El enlace de compra ' || v_code || ' no existe.';
      else
        v_estado := public.enlace__estado(e);
        if v_estado <> 'activo' then v_falla := 'El enlace de compra ' || v_code || ' ya no está disponible (' || v_estado || ').';
        elsif abs(coalesce((it ->> 'precio')::numeric, -1) - e.precio) > 0.009 or coalesce((it ->> 'cantidad')::integer, 0) <> e.cantidad then
          v_falla := 'El precio o la cantidad del enlace ' || v_code || ' no coinciden con lo pactado.';
        end if;
      end if;
      if v_falla is not null then
        if not v_tarjeta then raise exception '%', v_falla using hint = 'enlace'; end if;
        new.alertas := array_append(coalesce(new.alertas, '{}'), v_falla);
      end if;
      if found and e.estado = 'activo' then
        update public.enlaces_compra set estado = 'usado', pedido_codigo = new.codigo, usado_en = now() where codigo = e.codigo;
        v_usados := array_append(v_usados, e.codigo);
      end if;
      it := it || jsonb_build_object('nombre', coalesce(e.nombre, it ->> 'nombre'), 'personalizado', true,
                                     'foto', coalesce(nullif(e.foto, ''), it ->> 'foto', ''), 'enlace', v_code);
    end if;
    v_items := v_items || jsonb_build_array(it);
  end loop;
  new.items := v_items;
  if array_length(v_usados, 1) > 0 then
    new.extras := coalesce(new.extras, '{}'::jsonb) || jsonb_build_object('enlaces', to_jsonb(v_usados));
  end if;
  return new;
end;
$$;
drop trigger if exists enlaces_pedido_antes on public.pedidos_web;
create trigger enlaces_pedido_antes before insert on public.pedidos_web
  for each row execute function public._enlaces_pedido_antes();

-- Si Adrián descarta el pedido en Studio, el enlace vuelve a estar disponible (si no venció).
create or replace function public._enlaces_pedido_descartado()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.estado = 'descartado' and old.estado is distinct from 'descartado' then
    update public.enlaces_compra set estado = 'activo', pedido_codigo = '', usado_en = null
     where estado = 'usado' and pedido_codigo = new.codigo;
  end if;
  return new;
end;
$$;
drop trigger if exists enlaces_pedido_descartado on public.pedidos_web;
create trigger enlaces_pedido_descartado after update on public.pedidos_web
  for each row execute function public._enlaces_pedido_descartado();

revoke all on function public._enlaces_pedido_antes() from public, anon, authenticated;
revoke all on function public._enlaces_pedido_descartado() from public, anon, authenticated;
revoke all on function public.panel_enlace_crear(jsonb) from public, anon;
revoke all on function public.panel_enlaces() from public, anon;
revoke all on function public.panel_enlace_anular(text) from public, anon;
revoke all on function public.enlace_publico(text) from public;
grant execute on function public.panel_enlace_crear(jsonb) to authenticated;
grant execute on function public.panel_enlaces() to authenticated;
grant execute on function public.panel_enlace_anular(text) to authenticated;
grant execute on function public.enlace_publico(text) to anon, authenticated, service_role;
