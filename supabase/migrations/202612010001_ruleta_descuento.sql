-- Ruleta de descuento (pedido de Adrián, 2026-12-01). REEMPLAZA el cupón de bienvenida
-- del 10 %. Todo lo demás del pedido web queda igual.
--
-- Reglas aprobadas:
--  * Cada compra desde la web da una oportunidad de girar, en el paso final (Resumen y pago),
--    cuando el cliente ya dio nombre y teléfono (registro del paso 1).
--  * El sorteo se hace AQUÍ, en el servidor, nunca en el navegador:
--      10 % -> 40 %   ·  5 % -> 40 %  ·  "Inténtalo otra vez" -> 8 % (vuelve a girar)
--      15 % ->  5 %   ·  "Suerte para la próxima" (sin premio) -> 5 %  ·  20 % -> 2 %
--  * Candado: el resultado queda guardado por cliente (teléfono), dispositivo e IP, con el
--    carrito del momento. Si no completa la compra, queda fijo 24 horas: al volver ve el mismo
--    resultado y no puede girar otra vez. Desde otro teléfono en el mismo dispositivo tampoco.
--  * El descuento se aplica sobre el total de productos, solo con Yape/Plin/transferencia
--    (con tarjeta no, igual que el cupón anterior) y no se combina con otras promociones.
--  * Al enviar el pedido con el descuento, el giro queda "usado": la siguiente compra puede
--    girar de nuevo.
--
-- Compatibilidad con BoomArt Studio (NO se modifica Studio): el pedido sigue guardando
-- cupon / descuento / total exactamente como antes (cupon = true cuando hubo descuento de la
-- ruleta), así Studio crea la venta con el total correcto. La columna nueva
-- pedidos_web.ruleta_porcentaje solo agrega el dato del porcentaje.
--
-- Seguridad: la tabla no se lee ni escribe desde el navegador (RLS forzado, sin políticas);
-- solo las funciones ruleta_estado / ruleta_girar (con el token del registro) la usan.
-- Del dispositivo y de la IP solo se guarda un hash.

create table if not exists public.ruleta_giros (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes_web(id) on delete cascade,
  telefono text not null default '',
  dispositivo_hash text not null default '',
  ip_hash text not null default '',
  carrito jsonb not null default '[]'::jsonb,
  estado text not null default 'regiro' check (estado in ('regiro', 'fijo', 'usado')),
  premio text not null default '' check (premio in ('', 'pct5', 'pct10', 'pct15', 'pct20', 'sin_premio')),
  porcentaje smallint not null default 0 check (porcentaje in (0, 5, 10, 15, 20)),
  tiradas smallint not null default 0,
  historial text[] not null default '{}',
  pedido_codigo text not null default '',
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  expira_en timestamptz not null default now() + interval '24 hours',
  usado_en timestamptz
);
create index if not exists ruleta_giros_cliente_idx on public.ruleta_giros(cliente_id, creado_en desc);
create index if not exists ruleta_giros_dispositivo_idx on public.ruleta_giros(dispositivo_hash, creado_en desc);
create index if not exists ruleta_giros_ip_idx on public.ruleta_giros(ip_hash, creado_en desc);

alter table public.ruleta_giros enable row level security;
alter table public.ruleta_giros force row level security;
revoke all on public.ruleta_giros from public, anon, authenticated;
grant select, insert, update on public.ruleta_giros to service_role;

-- Porcentaje de la ruleta aplicado en el pedido (0 = sin descuento). Solo informativo para
-- Studio; los montos siguen en subtotal / descuento / total como siempre.
alter table public.pedidos_web add column if not exists ruleta_porcentaje smallint not null default 0;

-- Hash de la IP de quien llama (PostgREST pasa las cabeceras). Sin IP: cadena vacía.
create or replace function public._ruleta_ip_hash()
returns text language plpgsql stable set search_path = '' as $$
declare v text := '';
begin
  begin
    v := trim(split_part(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', ''), ',', 1));
  exception when others then
    v := '';
  end;
  if v = '' then return ''; end if;
  return encode(extensions.digest('boomart-ruleta-ip:' || v, 'sha256'), 'hex');
end;
$$;
revoke all on function public._ruleta_ip_hash() from public, anon, authenticated;

-- Hash del identificador aleatorio del dispositivo (lo genera el navegador). Inválido: vacío.
create or replace function public._ruleta_dispositivo_hash(p_dispositivo text)
returns text language sql immutable set search_path = '' as $$
  select case when coalesce(p_dispositivo, '') ~ '^[0-9a-f]{32,64}$'
              then encode(extensions.digest('boomart-ruleta-disp:' || p_dispositivo, 'sha256'), 'hex')
              else '' end;
$$;
revoke all on function public._ruleta_dispositivo_hash(text) from public, anon, authenticated;

-- Una tirada con las probabilidades aprobadas (sobre 10 000 para no perder precisión).
-- p_sin_regiro: tope de seguridad tras muchas tiradas seguidas; se vuelve a sortear entre
-- los demás resultados, manteniendo sus proporciones.
create or replace function public._ruleta_sortear(p_sin_regiro boolean default false)
returns text language plpgsql volatile set search_path = '' as $$
declare b bytea; n bigint;
begin
  loop
    b := extensions.gen_random_bytes(4);
    n := ((get_byte(b, 0)::bigint << 24) + (get_byte(b, 1)::bigint << 16)
          + (get_byte(b, 2)::bigint << 8) + get_byte(b, 3)::bigint) % 10000;
    if n < 4000 then return 'pct10';
    elsif n < 8000 then return 'pct5';
    elsif n < 8800 then
      if not coalesce(p_sin_regiro, false) then return 'otra_vez'; end if;
    elsif n < 9300 then return 'pct15';
    elsif n < 9800 then return 'sin_premio';
    else return 'pct20';
    end if;
  end loop;
end;
$$;
revoke all on function public._ruleta_sortear(boolean) from public, anon, authenticated;

-- Lo que ve el cliente de su giro.
create or replace function public._ruleta_publico(g public.ruleta_giros)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'estado', g.estado, 'premio', g.premio, 'porcentaje', g.porcentaje,
    'ultimo', coalesce(g.historial[array_length(g.historial, 1)], ''),
    'tiradas', g.tiradas, 'expira_en', g.expira_en);
$$;
revoke all on function public._ruleta_publico(public.ruleta_giros) from public, anon, authenticated;

-- Estado de la ruleta para este cliente y dispositivo (al abrir el paso final o recargar).
--   disponible: puede girar · regiro: le salió "Inténtalo otra vez", puede girar
--   fijo: ya tiene resultado (no puede girar) · bloqueado: este dispositivo ya giró con
--   otro teléfono en las últimas 24 horas.
create or replace function public.ruleta_estado(p_token text, p_dispositivo text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_hash text; c public.clientes_web%rowtype; g public.ruleta_giros%rowtype; v_disp text;
begin
  if p_token is null or length(p_token) < 32 or length(p_token) > 128 then
    return jsonb_build_object('ok', false, 'error', 'token');
  end if;
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select w.* into c from public.clientes_web w
    join public.clientes_web_tokens t on t.cliente_id = w.id
   where t.token_hash = v_hash;
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'token'); end if;

  select * into g from public.ruleta_giros
   where cliente_id = c.id and estado in ('regiro', 'fijo') and expira_en > now()
   order by creado_en desc limit 1;
  if g.id is not null then
    return jsonb_build_object('ok', true) || public._ruleta_publico(g);
  end if;

  v_disp := public._ruleta_dispositivo_hash(p_dispositivo);
  if v_disp <> '' and exists (select 1 from public.ruleta_giros
                               where dispositivo_hash = v_disp and cliente_id <> c.id
                                 and estado in ('regiro', 'fijo') and expira_en > now()) then
    return jsonb_build_object('ok', true, 'estado', 'bloqueado', 'premio', '', 'porcentaje', 0);
  end if;
  return jsonb_build_object('ok', true, 'estado', 'disponible', 'premio', '', 'porcentaje', 0);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'interno');
end;
$$;
revoke all on function public.ruleta_estado(text, text) from public;
grant execute on function public.ruleta_estado(text, text) to anon, authenticated;

-- Girar. El resultado lo decide el servidor y queda guardado antes de responder.
create or replace function public.ruleta_girar(p_token text, p_dispositivo text, p_carrito jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_hash text; c public.clientes_web%rowtype; g public.ruleta_giros%rowtype;
  v_disp text; v_ip text; v_res text; v_pct smallint; v_n integer;
begin
  if p_token is null or length(p_token) < 32 or length(p_token) > 128 then
    return jsonb_build_object('ok', false, 'error', 'token');
  end if;
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select w.* into c from public.clientes_web w
    join public.clientes_web_tokens t on t.cliente_id = w.id
   where t.token_hash = v_hash;
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'token'); end if;

  v_disp := public._ruleta_dispositivo_hash(p_dispositivo);
  if v_disp = '' then return jsonb_build_object('ok', false, 'error', 'dispositivo'); end if;
  if p_carrito is null or jsonb_typeof(p_carrito) <> 'array'
     or jsonb_array_length(p_carrito) < 1 or jsonb_array_length(p_carrito) > 60
     or length(p_carrito::text) > 20000 then
    return jsonb_build_object('ok', false, 'error', 'carrito');
  end if;
  v_ip := public._ruleta_ip_hash();

  -- Un giro a la vez por cliente y por dispositivo (dos clics o dos pestañas no giran doble).
  perform pg_advisory_xact_lock(hashtext('ruleta-cliente:' || c.id::text));
  perform pg_advisory_xact_lock(hashtext('ruleta-disp:' || v_disp));

  select * into g from public.ruleta_giros
   where cliente_id = c.id and estado in ('regiro', 'fijo') and expira_en > now()
   order by creado_en desc limit 1 for update;

  if g.id is not null and g.estado = 'fijo' then
    -- Ya tiene resultado: no se vuelve a girar (candado de 24 horas).
    return jsonb_build_object('ok', true, 'repetido', true) || public._ruleta_publico(g);
  end if;

  if g.id is null then
    if exists (select 1 from public.ruleta_giros
                where dispositivo_hash = v_disp and cliente_id <> c.id
                  and estado in ('regiro', 'fijo') and expira_en > now()) then
      return jsonb_build_object('ok', false, 'error', 'bloqueado');
    end if;
    -- Frenos anti-abuso: hasta 3 giros por cliente y 6 por IP en 24 horas.
    select count(*) into v_n from public.ruleta_giros
     where cliente_id = c.id and creado_en > now() - interval '24 hours';
    if v_n >= 3 then return jsonb_build_object('ok', false, 'error', 'limite'); end if;
    if v_ip <> '' then
      select count(*) into v_n from public.ruleta_giros
       where ip_hash = v_ip and creado_en > now() - interval '24 hours';
      if v_n >= 6 then return jsonb_build_object('ok', false, 'error', 'limite'); end if;
    end if;
    insert into public.ruleta_giros (cliente_id, telefono, dispositivo_hash, ip_hash, carrito)
    values (c.id, c.phone, v_disp, v_ip, p_carrito)
    returning * into g;
  end if;

  v_res := public._ruleta_sortear(g.tiradas >= 19);
  v_pct := case v_res when 'pct5' then 5 when 'pct10' then 10 when 'pct15' then 15 when 'pct20' then 20 else 0 end;

  update public.ruleta_giros
     set tiradas = tiradas + 1,
         historial = historial || v_res,
         estado = case when v_res = 'otra_vez' then 'regiro' else 'fijo' end,
         premio = case when v_res = 'otra_vez' then '' else v_res end,
         porcentaje = v_pct,
         carrito = p_carrito,
         actualizado_en = now()
   where id = g.id
  returning * into g;

  return jsonb_build_object('ok', true, 'resultado', v_res) || public._ruleta_publico(g);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'interno');
end;
$$;
revoke all on function public.ruleta_girar(text, text, jsonb) from public;
grant execute on function public.ruleta_girar(text, text, jsonb) to anon, authenticated;

-- Pedido web: idéntico a la versión vigente (202610160002) salvo el bloque del descuento,
-- que ahora toma el premio vigente de la ruleta en lugar del cupón del 10 %.
-- p_cupon conserva su nombre: significa "el navegador aplicó el descuento de la ruleta".
create or replace function public.registro_web_pedido_enviar(p_token text, p_cupon boolean, p_pedido jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_hash text; c public.clientes_web%rowtype; v_code text; v_items jsonb := '[]'::jsonb;
  v_item jsonb; v_qty integer; v_unit numeric; v_sub_cents bigint := 0; v_desc_cents bigint;
  v_alertas text[] := '{}'; v_cupon boolean := false; v_existing public.pedidos_web%rowtype;
  v_subtotal numeric; v_descuento numeric; v_total numeric; v_modalidad text; v_tarjeta boolean;
  v_recientes integer;
  g public.ruleta_giros%rowtype; v_pct smallint := 0;
begin
  if p_token is null or length(p_token) < 32 or length(p_token) > 128 then
    return jsonb_build_object('ok', false, 'error', 'token');
  end if;
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select w.* into c from public.clientes_web w
    join public.clientes_web_tokens t on t.cliente_id = w.id
   where t.token_hash = v_hash;
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'token'); end if;

  if p_pedido is null or jsonb_typeof(p_pedido) <> 'object' then
    return jsonb_build_object('ok', false, 'error', 'pedido');
  end if;
  v_code := upper(coalesce(p_pedido->>'codigo', ''));
  if v_code !~ '^W-[A-HJ-NP-Z2-9]{5}$' then
    return jsonb_build_object('ok', false, 'error', 'codigo');
  end if;

  -- Reintento del mismo pedido: devolver lo ya guardado.
  select * into v_existing from public.pedidos_web where codigo = v_code;
  if v_existing.id is not null then
    if v_existing.cliente_id = c.id then
      return jsonb_build_object('ok', true, 'codigo', v_existing.codigo, 'repetido', true);
    end if;
    return jsonb_build_object('ok', false, 'error', 'codigo_ocupado');
  end if;

  -- Freno anti-abuso: como máximo 10 pedidos por cliente en una hora.
  select count(*) into v_recientes from public.pedidos_web
   where cliente_id = c.id and creado_en > now() - interval '1 hour';
  if v_recientes >= 10 then
    return jsonb_build_object('ok', false, 'error', 'demasiados');
  end if;

  if jsonb_typeof(p_pedido->'items') <> 'array'
     or jsonb_array_length(p_pedido->'items') < 1 or jsonb_array_length(p_pedido->'items') > 60 then
    return jsonb_build_object('ok', false, 'error', 'items');
  end if;
  for v_item in select * from jsonb_array_elements(p_pedido->'items') loop
    begin
      v_qty := (v_item->>'cantidad')::integer;
      v_unit := round((v_item->>'precio')::numeric, 2);
    exception when others then
      return jsonb_build_object('ok', false, 'error', 'items');
    end;
    if v_qty is null or v_qty < 1 or v_qty > 999 or v_unit is null or v_unit < 0 or v_unit > 100000
       or length(coalesce(v_item->>'id', '')) > 120 or length(coalesce(v_item->>'nombre', '')) > 200
       or length(coalesce(v_item->>'variante', '')) > 120 then
      return jsonb_build_object('ok', false, 'error', 'items');
    end if;
    v_sub_cents := v_sub_cents + round(v_unit * 100)::bigint * v_qty;
    v_items := v_items || jsonb_build_object(
      'id', left(coalesce(v_item->>'id', ''), 120),
      'nombre', left(coalesce(v_item->>'nombre', ''), 200),
      'variante', left(coalesce(v_item->>'variante', ''), 120),
      'variante_clave', left(coalesce(v_item->>'variante_clave', ''), 120),
      'cantidad', v_qty,
      'precio', v_unit,
      'subtotal', round(v_unit * v_qty, 2));
  end loop;

  v_subtotal := v_sub_cents / 100.0;
  v_tarjeta := coalesce((p_pedido->>'tarjeta')::boolean, false);
  v_modalidad := case when p_pedido->>'modalidad' = 'adelanto' then 'adelanto' else 'total' end;

  -- Ruleta (reemplaza al cupón del 10 %): solo si el navegador aplicó el descuento, no es
  -- con tarjeta y el cliente tiene un premio vigente. Al aplicarse, el giro queda usado.
  select * into g from public.ruleta_giros
   where cliente_id = c.id and estado = 'fijo' and porcentaje > 0 and expira_en > now()
   order by creado_en desc limit 1 for update;
  if coalesce(p_cupon, false) and not v_tarjeta then
    if g.id is not null then
      v_pct := g.porcentaje;
      v_cupon := true;
      update public.ruleta_giros
         set estado = 'usado', usado_en = now(), pedido_codigo = v_code, actualizado_en = now()
       where id = g.id;
    else
      v_alertas := array_append(v_alertas, 'El cliente pidió el descuento de la ruleta, pero no tenía un premio vigente.'::text);
    end if;
  elsif g.id is not null and not v_tarjeta then
    v_alertas := array_append(v_alertas, format('El cliente tenía %s %% de la ruleta, pero el pedido llegó sin ese descuento.', g.porcentaje));
  end if;
  v_desc_cents := round(v_sub_cents * v_pct / 100.0)::bigint;
  v_descuento := v_desc_cents / 100.0;
  v_total := (v_sub_cents - v_desc_cents) / 100.0;

  if abs(coalesce((p_pedido->>'total')::numeric, -1) - v_total) > 0.05 then
    v_alertas := array_append(v_alertas, format('El total que vio el cliente (S/ %s) no coincide con el calculado (S/ %s).',
                                      coalesce(p_pedido->>'total', '?'), to_char(v_total, 'FM999990.00')));
  end if;

  insert into public.pedidos_web (codigo, cliente_id, items, subtotal, descuento, total, cupon,
                                  metodo_pago, metodo_pago_label, modalidad, monto_a_pagar, pago_con_tarjeta,
                                  destino, cliente, alertas, ruleta_porcentaje)
  values (v_code, c.id, v_items, v_subtotal, v_descuento, v_total, v_cupon,
          left(coalesce(p_pedido->>'metodo', ''), 40), left(coalesce(p_pedido->>'metodo_label', ''), 80),
          v_modalidad, greatest(0, least(coalesce(round((p_pedido->>'monto_a_pagar')::numeric, 2), 0), 100000)),
          v_tarjeta, left(coalesce(p_pedido->>'destino', ''), 400),
          jsonb_build_object(
            'full_name', c.full_name, 'phone', c.phone, 'email', c.email,
            'document_type', c.document_type, 'document_number', c.document_number,
            'delivery_method', c.delivery_method,
            'local_address', c.local_address, 'local_district', c.local_district, 'local_reference', c.local_reference,
            'shalom_name', c.shalom_name, 'shalom_address', c.shalom_address,
            'shalom_department', c.shalom_department, 'shalom_province', c.shalom_province,
            'shalom_district', c.shalom_district, 'import_code', c.import_code),
          v_alertas, v_pct);

  update public.clientes_web
     set ultimo_pedido_en = now(), pedidos_web = pedidos_web + 1, carrito = '[]'::jsonb
   where id = c.id;

  insert into public.clientes_web_correos(cliente_id, tipo, ref, enviado_en)
  values (c.id, 'aviso_pedido', v_code, 'epoch') on conflict do nothing;
  perform public._registro_web_disparar_correos(c.id);

  return jsonb_build_object('ok', true, 'codigo', v_code, 'cupon_aplicado', v_cupon, 'ruleta_porcentaje', v_pct);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'interno');
end;
$$;
revoke all on function public.registro_web_pedido_enviar(text, boolean, jsonb) from public;
grant execute on function public.registro_web_pedido_enviar(text, boolean, jsonb) to anon, authenticated;
