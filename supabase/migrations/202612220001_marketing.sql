-- Marketing BoomArt (pedido de Adrián, 22-dic-2026): contactos, campañas, envíos y cupones por enlace.
--
-- El cupón de campaña es personal: CUP- + 8 caracteres, un solo uso y con vencimiento. Se envía como enlace
-- (boomart.pe/producto/X/?cupon=CUP-...). Cuando el cliente se registra en la compra, el cupón se RECLAMA y
-- pasa a ser una fila de ruleta_giros con medio = 'todos': desde ahí reutiliza lo que ya existe (el servidor
-- calcula el descuento, se reserva al pedir, se canjea cuando Studio valida, vuelve si se descarta) y no se
-- acumula con la ruleta, porque cada pedido usa un solo cupón. Sirve con Yape/Plin/transferencia y con Culqi.
--
-- Seguridad: las tablas no se leen desde el navegador. Público solo: ver un cupón por su código exacto (sin
-- datos de la persona), reclamarlo con el token del registro y darse de baja con el enlace del correo.

create table if not exists public.marketing_campanas (
  id bigint generated always as identity primary key,
  nombre text not null check (length(btrim(nombre)) between 2 and 80),
  datos jsonb not null default '{}'::jsonb check (jsonb_typeof(datos) = 'object' and length(datos::text) <= 20000),
  creada_en timestamptz not null default now()
);

-- Una fila solo cuando Adrián anota algo de la persona (baja, interés). Clave: celular de 9 dígitos o correo.
create table if not exists public.marketing_contactos (
  clave text primary key check (length(clave) between 5 and 200),
  baja_en timestamptz,
  baja_por text not null default '',
  interes text not null default '' check (length(interes) <= 60),
  actualizado_en timestamptz not null default now()
);

create table if not exists public.marketing_cupones (
  codigo text primary key check (codigo ~ '^CUP-[A-HJ-NP-Z2-9]{8}$'),
  porcentaje smallint not null check (porcentaje in (5, 10, 15, 20, 25)),
  estado text not null default 'activo' check (estado in ('activo', 'reclamado', 'anulado')),
  creado_en timestamptz not null default now(),
  vence_en timestamptz not null,
  abierto_en timestamptz,
  reclamado_en timestamptz,
  cliente_id uuid references public.clientes_web(id) on delete set null
);

create table if not exists public.marketing_envios (
  id uuid primary key default gen_random_uuid(),
  clave text not null,
  correo text not null default '',
  canal text not null check (canal in ('whatsapp', 'correo')),
  grupo text not null default '',
  producto text not null default '',
  campana_id bigint references public.marketing_campanas(id) on delete set null,
  cupon text references public.marketing_cupones(codigo) on delete set null,
  estado text not null default 'enviado' check (estado in ('pendiente', 'enviando', 'enviado', 'error', 'anulado')),
  detalle text not null default '',
  respondio_en timestamptz,
  baja_hash text unique,
  creado_en timestamptz not null default now()
);
create index if not exists marketing_envios_clave_idx on public.marketing_envios(clave, creado_en desc);
create index if not exists marketing_envios_creado_idx on public.marketing_envios(creado_en desc);

do $$
declare t text;
begin
  foreach t in array array['marketing_campanas', 'marketing_contactos', 'marketing_cupones', 'marketing_envios'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to service_role', t);
  end loop;
end $$;

-- 1. El cupón de campaña dentro de ruleta_giros.
alter table public.ruleta_giros drop constraint if exists ruleta_giros_medio_check;
alter table public.ruleta_giros add constraint ruleta_giros_medio_check check (medio in ('manual', 'linea', 'todos'));
alter table public.ruleta_giros drop constraint if exists ruleta_giros_codigo_check;
alter table public.ruleta_giros add constraint ruleta_giros_codigo_check
  check (codigo is null or codigo ~ '^(NAV-[0-9]{6}|CUP-[A-HJ-NP-Z2-9]{8})$');

-- Las funciones de pedido y cobro quedan idénticas salvo la condición del medio. Se cambian sobre su versión
-- vigente y, si el texto no aparece exactamente una vez, la migración se detiene sin tocar nada.
do $$
declare v record; def text;
begin
  for v in select * from (values
    ('public.registro_web_pedido_enviar(text, boolean, jsonb)', 'medio = ''manual''', 'medio in (''manual'', ''todos'')'),
    ('public.culqi_crear_pedido(text, text, jsonb, text)', 'medio = ''linea''', 'medio in (''linea'', ''todos'')'),
    ('public.culqi_iniciar_cobro(text, text)', 'g.medio <> ''linea''', 'g.medio not in (''linea'', ''todos'')')
  ) x(funcion, antes, despues) loop
    def := pg_get_functiondef(v.funcion::regprocedure);
    if position(v.despues in def) > 0 then continue; end if;
    if (length(def) - length(replace(def, v.antes, ''))) / length(v.antes) <> 1 then
      raise exception 'No se reconoce % : revisar antes de migrar', v.funcion;
    end if;
    execute replace(def, v.antes, v.despues);
  end loop;
end $$;

-- Un cupón de campaña vencido no le quita al cliente su derecho a girar la ruleta.
create or replace function public._ruleta_situacion(g public.ruleta_giros)
returns text language plpgsql stable set search_path = '' as $$
begin
  if g.id is null then return 'disponible'; end if;
  if g.estado = 'regiro' then return 'regiro'; end if;
  if g.estado = 'reservado' then return 'reservado'; end if;
  if g.estado = 'activo' and g.vence_en > now() then return 'activo'; end if;
  if g.medio = 'todos' then return 'disponible'; end if;
  if exists (select 1 from public.pedidos_web p
              where p.cliente_id = g.cliente_id and p.estado = 'validado' and p.creado_en > g.creado_en) then
    return 'disponible';
  end if;
  if g.estado = 'sin_premio' then return 'sin_premio'; end if;
  if g.estado = 'activo' then return 'vencido'; end if;
  return 'disponible';
end;
$$;
revoke all on function public._ruleta_situacion(public.ruleta_giros) from public, anon, authenticated;

-- 2. Lo que ve quien abre el enlace: solo el descuento y su vencimiento.
create or replace function public.campana_cupon_ver(p_codigo text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare c public.marketing_cupones%rowtype;
begin
  if coalesce(p_codigo, '') !~ '^CUP-[A-HJ-NP-Z2-9]{8}$' then return jsonb_build_object('ok', false, 'error', 'codigo'); end if;
  update public.marketing_cupones set abierto_en = coalesce(abierto_en, now()) where codigo = p_codigo returning * into c;
  if c.codigo is null then return jsonb_build_object('ok', false, 'error', 'codigo'); end if;
  return jsonb_build_object('ok', true, 'porcentaje', c.porcentaje, 'vence_en', c.vence_en,
    'estado', case when c.estado <> 'activo' then c.estado when c.vence_en <= now() then 'vencido' else 'activo' end);
end;
$$;
revoke all on function public.campana_cupon_ver(text) from public;
grant execute on function public.campana_cupon_ver(text) to anon, authenticated;

-- 3. Reclamarlo con el registro del cliente. Queda ligado a él; nadie más puede usarlo.
create or replace function public.campana_cupon_reclamar(p_token text, p_codigo text, p_dispositivo text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.clientes_web%rowtype; k public.marketing_cupones%rowtype; g public.ruleta_giros%rowtype;
begin
  if p_token is null or length(p_token) < 32 or length(p_token) > 128 then
    return jsonb_build_object('ok', false, 'error', 'token');
  end if;
  select w.* into c from public.clientes_web w
    join public.clientes_web_tokens t on t.cliente_id = w.id
   where t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'token'); end if;

  perform pg_advisory_xact_lock(hashtext('ruleta-cliente:' || c.id::text));
  select * into k from public.marketing_cupones where codigo = p_codigo for update;
  if k.codigo is null then return jsonb_build_object('ok', false, 'error', 'codigo'); end if;
  if k.estado = 'reclamado' then
    return jsonb_build_object('ok', false, 'error', case when k.cliente_id = c.id then 'ya_reclamado' else 'usado' end);
  end if;
  if k.estado <> 'activo' then return jsonb_build_object('ok', false, 'error', 'anulado'); end if;
  if k.vence_en <= now() then return jsonb_build_object('ok', false, 'error', 'vencido'); end if;

  -- Un solo cupón a la vez: se queda el mejor. Si ya tiene uno igual o mejor, el de campaña no se gasta.
  select * into g from public.ruleta_giros
   where cliente_id = c.id and estado = 'activo' and porcentaje > 0 and vence_en > now()
   order by porcentaje desc limit 1 for update;
  if g.id is not null and g.porcentaje >= k.porcentaje then
    return jsonb_build_object('ok', false, 'error', 'tiene_mejor');
  end if;
  update public.ruleta_giros set vence_en = now(), actualizado_en = now()
   where cliente_id = c.id and estado = 'activo' and vence_en > now();

  insert into public.ruleta_giros (cliente_id, telefono, estado, premio, porcentaje, codigo, vence_en, medio, creado_en)
  values (c.id, c.phone, 'activo', 'pct' || k.porcentaje, k.porcentaje, k.codigo, k.vence_en, 'todos', clock_timestamp());
  update public.marketing_cupones set estado = 'reclamado', reclamado_en = now(), cliente_id = c.id where codigo = k.codigo;
  return jsonb_build_object('ok', true, 'porcentaje', k.porcentaje);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'interno');
end;
$$;
revoke all on function public.campana_cupon_reclamar(text, text, text) from public;
grant execute on function public.campana_cupon_reclamar(text, text, text) to anon, authenticated;

-- 4. Preparar un envío (solo Studio). Todo o nada: respeta bajas, el tope del día y un mensaje cada 30 días.
create or replace function public.marketing_preparar(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_clave text := lower(btrim(coalesce(p ->> 'clave', ''))); v_canal text := p ->> 'canal';
  v_pct smallint := coalesce((p ->> 'porcentaje')::smallint, 0); v_cod text; v_id uuid; v_hoy integer; v_vence timestamptz;
  v_baja text; v_otras text[] := array(select jsonb_array_elements_text(coalesce(p -> 'claves', '[]'::jsonb)));
  v_alf text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; b bytea;
begin
  v_otras := array_append(v_otras, v_clave);
  perform pg_advisory_xact_lock(hashtext('marketing-envio'));
  if exists (select 1 from public.marketing_contactos where clave = any(v_otras) and baja_en is not null) then
    return jsonb_build_object('ok', false, 'error', 'baja');
  end if;
  if exists (select 1 from public.marketing_envios where clave = any(v_otras) and estado not in ('anulado', 'error')
              and creado_en > now() - interval '30 days') and not coalesce((p ->> 'repetir')::boolean, false) then
    return jsonb_build_object('ok', false, 'error', 'reciente');
  end if;
  select count(*) into v_hoy from public.marketing_envios
   where canal = v_canal and estado not in ('anulado', 'error')
     and (creado_en at time zone 'America/Lima')::date = (now() at time zone 'America/Lima')::date;
  if v_hoy >= coalesce((p ->> 'limite')::integer, 20) then return jsonb_build_object('ok', false, 'error', 'limite', 'hoy', v_hoy); end if;

  if v_pct > 0 then
    v_vence := now() + make_interval(hours => least(greatest(coalesce((p ->> 'horas')::integer, 72), 1), 720));
    loop
      b := extensions.gen_random_bytes(8);
      v_cod := 'CUP-' || (select string_agg(substr(v_alf, 1 + get_byte(b, i) % 32, 1), '') from generate_series(0, 7) i);
      exit when not exists (select 1 from public.marketing_cupones where codigo = v_cod);
    end loop;
    insert into public.marketing_cupones(codigo, porcentaje, vence_en) values (v_cod, v_pct, v_vence);
  end if;
  if v_canal = 'correo' then v_baja := encode(extensions.gen_random_bytes(24), 'hex'); end if;
  insert into public.marketing_envios(clave, correo, canal, grupo, producto, campana_id, cupon, estado, baja_hash)
  values (v_clave, lower(coalesce(p ->> 'correo', '')), v_canal, left(coalesce(p ->> 'grupo', ''), 30), left(coalesce(p ->> 'producto', ''), 120),
          (p ->> 'campana_id')::bigint, v_cod, case when v_canal = 'correo' then 'pendiente' else 'enviado' end,
          case when v_baja is not null then encode(extensions.digest(v_baja, 'sha256'), 'hex') end)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'cupon', coalesce(v_cod, ''), 'vence_en', v_vence, 'baja', coalesce(v_baja, ''), 'hoy', v_hoy + 1);
end;
$$;
revoke all on function public.marketing_preparar(jsonb) from public, anon, authenticated;
grant execute on function public.marketing_preparar(jsonb) to service_role;

-- «No lo envié»: el envío deja de contar y su cupón se anula (si nadie lo usó).
create or replace function public.marketing_anular(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare e public.marketing_envios%rowtype;
begin
  update public.marketing_envios set estado = 'anulado' where id = p_id and canal = 'whatsapp' and estado = 'enviado' returning * into e;
  if e.id is null then return jsonb_build_object('ok', false); end if;
  update public.marketing_cupones set estado = 'anulado' where codigo = e.cupon and estado = 'activo';
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.marketing_anular(uuid) from public, anon, authenticated;
grant execute on function public.marketing_anular(uuid) to service_role;

-- 5. Baja desde el enlace del correo.
create or replace function public.marketing_baja(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare e public.marketing_envios%rowtype;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{48}$' then return jsonb_build_object('ok', false); end if;
  select * into e from public.marketing_envios where baja_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
  if e.id is null then return jsonb_build_object('ok', false); end if;
  insert into public.marketing_contactos(clave, baja_en, baja_por)
  select distinct x, now(), 'correo' from unnest(array[e.clave, e.correo]) x where length(x) >= 5
  on conflict (clave) do update set baja_en = now(), baja_por = 'correo', actualizado_en = now();
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.marketing_baja(text) from public;
grant execute on function public.marketing_baja(text) to anon, authenticated;
