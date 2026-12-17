-- Envíos para Mónica: boomart.pe/envios/ (pedido de Adrián, 2026-12-16).
--
-- Problema: Mónica despachó por Shalom un visor que era para un envío local por InDrive, al
-- mismo chico al que ya se lo había enviado el día anterior. No faltaba información: faltaba
-- algo que la OBLIGUE a mirar el paquete antes de despacharlo.
--
-- Cómo funciona:
--   1. Studio (fuente de verdad) sube aquí cada venta con envío (InDrive, Yango, Shalom, Olva)
--      que falta despachar, y las despachadas de los últimos 30 días (para detectar duplicados).
--   2. Cada venta tiene una CLAVE DE PAQUETE de 4 dígitos que SOLO se imprime en el rótulo
--      (junto a un QR). La web nunca la muestra: para marcar «Enviado», Mónica escanea el QR
--      o escribe la clave que lee EN EL PAQUETE. Si el paquete es de otro pedido, o ya salió,
--      la web la detiene con el nombre y el canal correctos.
--   3. Shalom y Olva exigen número de guía y foto del voucher (bucket privado envios-vouchers).
--   4. El despacho queda PENDIENTE (tabla envios_despachos) hasta que Studio lo recoge
--      (igual que cierres_portal): marca la venta como enviada, guarda la guía y el voucher.
--      Studio nunca toca montos por un despacho.
--
-- Acceso: la cuenta administradora (panel_es_admin) y las personas de envios_equipo (Mónica,
-- rol «despacho»). Ingreso con código de 6 dígitos por correo (signInWithOtp + verifyOtp), que
-- funciona dentro de la app instalada en el iPhone. Nada de esto es visible para anon.

-- ---------------------------------------------------------------------------------------
-- Equipo de despacho
-- ---------------------------------------------------------------------------------------
create table if not exists public.envios_equipo (
  email text primary key check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  nombre text not null default '' check (length(nombre) <= 60),
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);
alter table public.envios_equipo enable row level security;
alter table public.envios_equipo force row level security;
revoke all on public.envios_equipo from public, anon, authenticated;
grant select, insert, update, delete on public.envios_equipo to service_role;

create or replace function public.envios_puede()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.panel_es_admin()
      or exists (select 1 from public.envios_equipo e
                  where e.activo and e.email = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;

-- Nombre corto de quien usa la web (para «despachado por»).
create or replace function public.envios_quien()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select nullif(e.nombre, '') from public.envios_equipo e
      where e.email = lower(coalesce(auth.jwt() ->> 'email', ''))),
    case when public.panel_es_admin() then 'Adrián' end,
    lower(coalesce(auth.jwt() ->> 'email', '')));
$$;

-- ---------------------------------------------------------------------------------------
-- Envíos que sube Studio
-- ---------------------------------------------------------------------------------------
create table if not exists public.envios_studio (
  nv text primary key check (nv ~ '^NV-[0-9]{5,}$'),
  sale_id integer not null unique,
  canal text not null check (canal in ('indrive', 'yango', 'shalom', 'olva', 'local')),
  metodo text not null default '',                           -- texto de Studio: «Envio provincia - Shalom»
  vendido_en timestamptz,
  fecha_prometida text not null default '',                  -- YYYY-MM-DD o vacío
  cliente_nombre text not null default '',
  cliente_telefono text not null default '',
  cliente_pais text not null default '51',
  cliente_correo text not null default '',
  cliente_usuario text not null default '',                  -- @ de WhatsApp/Instagram si lo hay
  recibe_otro boolean not null default false,
  recibe_nombre text not null default '',
  recibe_doc_tipo text not null default '',
  recibe_documento text not null default '',
  recibe_telefono text not null default '',
  direccion text not null default '',
  departamento text not null default '',
  provincia text not null default '',
  distrito text not null default '',
  agencia text not null default '',
  agencia_direccion text not null default '',
  notas_envio text not null default '',
  cobrar_envio_antes boolean not null default false,         -- agente Olva: cobrar el envío antes de salir
  productos jsonb not null default '[]'::jsonb,              -- [{nombre, cantidad, foto}]
  produccion text not null default '',                       -- estado de taller en Studio
  estado_envio text not null default '',                     -- Pendiente | Por despachar | Enviado | Entregado
  guia text not null default '',
  enviado_en timestamptz,                                    -- cuándo se despachó (según Studio)
  enviado_por text not null default '',
  clave text not null check (clave ~ '^[0-9]{4}$'),          -- SOLO en el rótulo; la web nunca la devuelve
  eliminada boolean not null default false,
  huella text not null default '',
  sincronizado_en timestamptz not null default now()
);
create index if not exists envios_studio_tel_idx on public.envios_studio(cliente_telefono);
create index if not exists envios_studio_recibe_tel_idx on public.envios_studio(recibe_telefono);
create index if not exists envios_studio_clave_idx on public.envios_studio(clave);
alter table public.envios_studio enable row level security;
alter table public.envios_studio force row level security;
revoke all on public.envios_studio from public, anon, authenticated;
grant select, insert, update on public.envios_studio to service_role;

-- ---------------------------------------------------------------------------------------
-- Despachos hechos desde el celular (cola que Studio recoge)
-- ---------------------------------------------------------------------------------------
create table if not exists public.envios_despachos (
  id uuid primary key default gen_random_uuid(),
  nv text not null check (nv ~ '^NV-[0-9]{5,}$'),
  sale_id integer not null,
  canal text not null,
  guia text not null default '' check (length(guia) <= 60),
  voucher text not null default '' check (length(voucher) <= 200),   -- ruta en el bucket envios-vouchers
  nota text not null default '' check (length(nota) <= 300),
  confirmo_duplicado boolean not null default false,
  creado_en timestamptz not null default now(),
  creado_por text not null default '',
  creado_email text not null default '',
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'aplicado', 'error', 'anulado')),
  aplicado_en timestamptz,
  detalle text not null default ''
);
-- Un pedido solo puede tener un despacho vivo (pendiente o aplicado): evita el doble envío.
create unique index if not exists envios_despachos_vivo_uidx
  on public.envios_despachos(nv) where estado in ('pendiente', 'aplicado');
create index if not exists envios_despachos_estado_idx on public.envios_despachos(estado, creado_en);
alter table public.envios_despachos enable row level security;
alter table public.envios_despachos force row level security;
revoke all on public.envios_despachos from public, anon, authenticated;
grant select, insert, update on public.envios_despachos to service_role;

-- ---------------------------------------------------------------------------------------
-- Fotos de vouchers (privadas). Ruta: AAAA-MM/NV-00123-<aleatorio>.jpg
-- ---------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('envios-vouchers', 'envios-vouchers', false, 4000000, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists envios_vouchers_subir on storage.objects;
create policy envios_vouchers_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'envios-vouchers' and public.envios_puede()
              and name ~ '^[0-9]{4}-[0-9]{2}/NV-[0-9]{5,}-[A-Za-z0-9]{6,40}\.(jpg|png|webp)$');

drop policy if exists envios_vouchers_ver on storage.objects;
create policy envios_vouchers_ver on storage.objects for select to authenticated
  using (bucket_id = 'envios-vouchers' and public.envios_puede());

-- ---------------------------------------------------------------------------------------
-- Funciones de la web
-- ---------------------------------------------------------------------------------------

-- Estado efectivo de un envío: lo que dice Studio + lo despachado desde el celular.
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
    'enviado', (e.estado_envio in ('Enviado', 'Entregado') or d.id is not null),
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

-- Lista para la pantalla: pendientes (todas) + despachados de los últimos p_dias.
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
          or (f ->> 'enviado_en')::timestamptz > now() - make_interval(days => v_dias)), '[]'::jsonb));
end;
$$;

-- Normaliza lo que se escaneó o escribió: QR «BA-ENVIO|NV-00123|4821» o solo «4821».
create or replace function public.envios__codigo(p_codigo text, out nv text, out clave text)
language plpgsql immutable set search_path = '' as $$
declare v text := upper(btrim(coalesce(p_codigo, ''))); m text[];
begin
  m := regexp_match(v, '^BA-ENVIO\|(NV-[0-9]{5,})\|([0-9]{4})$');
  if m is not null then nv := m[1]; clave := m[2]; return; end if;
  v := regexp_replace(v, '\D', '', 'g');
  if v ~ '^[0-9]{4}$' then clave := v; end if;
end;
$$;

-- ¿De quién es este paquete? Para «escanear primero». Nunca devuelve la clave.
-- {encontrado, nv, envio (fila)} o {encontrado: false}.
create or replace function public.envios_paquete(p_codigo text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c record; e public.envios_studio; n integer;
begin
  if not public.envios_puede() then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into c from public.envios__codigo(p_codigo);
  if c.clave is null then return jsonb_build_object('encontrado', false, 'motivo', 'codigo'); end if;
  if c.nv is not null then
    select * into e from public.envios_studio s where s.nv = c.nv and s.clave = c.clave and not s.eliminada;
  else
    -- Solo la clave: se busca entre los NO despachados; si dos pedidos vivos la compartieran, se pide el QR.
    select count(*) into n from public.envios_studio s
     where s.clave = c.clave and not s.eliminada and not (public.envios__fila(s) ->> 'enviado')::boolean;
    if n > 1 then return jsonb_build_object('encontrado', false, 'motivo', 'ambigua'); end if;
    select * into e from public.envios_studio s
     where s.clave = c.clave and not s.eliminada
     order by (public.envios__fila(s) ->> 'enviado')::boolean, s.sincronizado_en desc limit 1;
  end if;
  if e.nv is null then return jsonb_build_object('encontrado', false, 'motivo', 'no_existe'); end if;
  return jsonb_build_object('encontrado', true, 'nv', e.nv, 'envio', public.envios__fila(e));
end;
$$;

-- Marcar como enviado. Valida el paquete físico (clave), que no se haya enviado ya,
-- guía + voucher para Shalom/Olva y posibles duplicados al mismo cliente.
-- Errores con mensaje para Mónica; el código 'P0001' + HINT indica el motivo:
--   paquete_otro | ya_enviado | falta_guia | falta_voucher | duplicado | no_existe
create or replace function public.envios_despachar(
  p_nv text, p_codigo text, p_guia text default '', p_voucher text default '',
  p_confirmo_duplicado boolean default false, p_nota text default '')
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  e public.envios_studio; f jsonb; c record; otro public.envios_studio; dup jsonb;
  v_nv text := upper(btrim(coalesce(p_nv, '')));
  v_guia text := btrim(coalesce(p_guia, '')); v_voucher text := btrim(coalesce(p_voucher, ''));
  v_tel text; v_id uuid;
begin
  if not public.envios_puede() then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into e from public.envios_studio s where s.nv = v_nv and not s.eliminada for update;
  if not found then raise exception 'Ese pedido ya no está en la lista de envíos.' using hint = 'no_existe'; end if;
  f := public.envios__fila(e);
  if (f ->> 'enviado')::boolean then
    raise exception 'ESTE PEDIDO YA SE ENVIÓ (%). No lo despaches otra vez.',
      coalesce(to_char((f ->> 'enviado_en')::timestamptz at time zone 'America/Lima', 'DD/MM HH24:MI'), 'antes')
      using hint = 'ya_enviado';
  end if;

  -- 1) El paquete físico tiene que ser el de este pedido.
  select * into c from public.envios__codigo(p_codigo);
  if c.clave is null or (c.nv is not null and c.nv <> e.nv) or c.clave <> e.clave then
    select * into otro from public.envios_studio s
     where not s.eliminada and s.nv <> e.nv
       and ((c.nv is not null and s.nv = c.nv) or (c.nv is null and s.clave = c.clave))
     order by (public.envios__fila(s) ->> 'enviado')::boolean, s.sincronizado_en desc limit 1;
    if otro.nv is not null then
      raise exception 'ALTO: ese paquete NO es de este pedido. Es de % (%), va por %.%',
        coalesce(nullif(otro.recibe_nombre, ''), otro.cliente_nombre), otro.nv, upper(otro.canal),
        case when (public.envios__fila(otro) ->> 'enviado')::boolean then ' ¡Y ese YA SE ENVIÓ!' else '' end
        using hint = 'paquete_otro';
    end if;
    raise exception 'ALTO: la clave del paquete no coincide con este pedido. Revisa el rótulo.' using hint = 'paquete_otro';
  end if;

  -- 2) Shalom / Olva: guía y voucher obligatorios.
  if e.canal in ('shalom', 'olva') then
    if length(v_guia) < 3 then raise exception 'Escribe el número de guía o de orden de %.', initcap(e.canal) using hint = 'falta_guia'; end if;
    if v_voucher = '' then raise exception 'Falta la foto del voucher de %.', initcap(e.canal) using hint = 'falta_voucher'; end if;
  end if;
  if v_voucher <> '' then
    if v_voucher !~ ('^[0-9]{4}-[0-9]{2}/' || e.nv || '-[A-Za-z0-9]{6,40}\.(jpg|png|webp)$')
       or not exists (select 1 from storage.objects o where o.bucket_id = 'envios-vouchers' and o.name = v_voucher) then
      raise exception 'La foto del voucher no se subió bien. Tómala otra vez.' using hint = 'falta_voucher';
    end if;
  end if;

  -- 3) ¿Este cliente ya recibió lo mismo hace poco? (lo que pasó con el visor Cyclops)
  v_tel := coalesce(nullif(e.recibe_telefono, ''), e.cliente_telefono);
  if not coalesce(p_confirmo_duplicado, false) and length(v_tel) >= 7 then
    select jsonb_build_object('nv', s.nv, 'canal', s.canal, 'enviado_en', g.f ->> 'enviado_en',
                              'productos', s.productos)
      into dup
      from public.envios_studio s
      cross join lateral (select public.envios__fila(s) as f) g
     where s.nv <> e.nv and not s.eliminada
       and (g.f ->> 'enviado')::boolean
       and (g.f ->> 'enviado_en')::timestamptz > now() - interval '15 days'
       and v_tel in (s.cliente_telefono, nullif(s.recibe_telefono, ''))
       and exists (select 1 from jsonb_array_elements(s.productos) a, jsonb_array_elements(e.productos) b
                    where lower(btrim(a ->> 'nombre')) = lower(btrim(b ->> 'nombre')))
     order by (g.f ->> 'enviado_en')::timestamptz desc limit 1;
    if dup is not null then
      raise exception 'OJO: a esta misma persona ya se le envió «%» el % (%, por %). ¿Seguro que es otro?',
        (dup -> 'productos' -> 0 ->> 'nombre'),
        to_char((dup ->> 'enviado_en')::timestamptz at time zone 'America/Lima', 'DD/MM'),
        dup ->> 'nv', upper(dup ->> 'canal')
        using hint = 'duplicado';
    end if;
  end if;

  begin
    insert into public.envios_despachos(nv, sale_id, canal, guia, voucher, nota, confirmo_duplicado,
                                        creado_por, creado_email)
    values (e.nv, e.sale_id, e.canal, left(v_guia, 60), v_voucher, left(btrim(coalesce(p_nota, '')), 300),
            coalesce(p_confirmo_duplicado, false), public.envios_quien(),
            lower(coalesce(auth.jwt() ->> 'email', '')))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'ESTE PEDIDO YA SE ENVIÓ. No lo despaches otra vez.' using hint = 'ya_enviado';
  end;
  return jsonb_build_object('id', v_id, 'nv', e.nv);
end;
$$;

-- Deshacer un despacho por error: solo quien lo hizo (o Adrián), en 30 minutos y si Studio
-- todavía no lo aplicó.
create or replace function public.envios_deshacer(p_nv text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.envios_puede() then raise exception 'No autorizado' using errcode = '42501'; end if;
  update public.envios_despachos d
     set estado = 'anulado', aplicado_en = now(), detalle = 'Deshecho desde la web por ' || public.envios_quien()
   where d.nv = upper(btrim(coalesce(p_nv, ''))) and d.estado = 'pendiente'
     and d.creado_en > now() - interval '30 minutes'
     and (d.creado_email = lower(coalesce(auth.jwt() ->> 'email', '')) or public.panel_es_admin());
  return found;
end;
$$;

revoke all on function public.envios_puede() from public, anon;
revoke all on function public.envios_quien() from public, anon;
revoke all on function public.envios_lista(integer) from public, anon;
revoke all on function public.envios__codigo(text) from public, anon, authenticated;
revoke all on function public.envios_paquete(text) from public, anon;
revoke all on function public.envios_despachar(text, text, text, text, boolean, text) from public, anon;
revoke all on function public.envios_deshacer(text) from public, anon;
grant execute on function public.envios_puede() to authenticated;
grant execute on function public.envios_quien() to authenticated;
grant execute on function public.envios_lista(integer) to authenticated;
grant execute on function public.envios_paquete(text) to authenticated;
grant execute on function public.envios_despachar(text, text, text, text, boolean, text) to authenticated;
grant execute on function public.envios_deshacer(text) to authenticated;
