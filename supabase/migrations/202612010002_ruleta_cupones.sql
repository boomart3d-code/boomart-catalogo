-- Ruleta navideña con CUPONES (pedido de Adrián, 2026-12-01). Sobre 202612010001.
--
-- Cada premio de la ruleta crea un cupón único NAV-XXXXXX:
--  * Ligado al cliente que lo ganó (su WhatsApp); se aplica automáticamente en su checkout
--    (solo Yape, Plin o transferencia) y le llega por correo (tipo 'cupon_ruleta').
--  * Vence el 31/12/2026 23:59 (Lima). Desde el 1/1/2027 cada cupón nuevo dura 7 días.
--  * Al enviar un pedido con el cupón queda 'reservado' para ese pedido. Cuando BoomArt Studio
--    marca el pedido como 'validado' (Studio ya escribe pedidos_web.estado; Studio NO se
--    modifica) el cupón queda 'canjeado'. Si Studio lo marca 'descartado', vuelve a 'activo'.
--  * Volver a girar: no mientras tenga un cupón activo o reservado. Con premio o sin premio,
--    vuelve a girar solo después de una compra suya VALIDADA en Studio, posterior a su último giro.
--  * Probabilidades, dispositivo (24 h con otro teléfono), IP y frenos: igual que 202612010001.
--
-- Estados de ruleta_giros.estado: regiro (le salió "Inténtalo otra vez"), activo, reservado,
-- canjeado, sin_premio. ('fijo' y 'usado' quedan permitidos solo por la vuelta atrás.)

alter table public.ruleta_giros add column if not exists codigo text unique;
alter table public.ruleta_giros add column if not exists vence_en timestamptz;
alter table public.ruleta_giros add column if not exists canjeado_en timestamptz;
alter table public.ruleta_giros drop constraint if exists ruleta_giros_estado_check;
alter table public.ruleta_giros add constraint ruleta_giros_estado_check
  check (estado in ('regiro', 'activo', 'reservado', 'canjeado', 'sin_premio', 'fijo', 'usado'));
alter table public.ruleta_giros drop constraint if exists ruleta_giros_codigo_check;
alter table public.ruleta_giros add constraint ruleta_giros_codigo_check
  check (codigo is null or codigo ~ '^NAV-[0-9]{6}$');
create index if not exists ruleta_giros_pedido_idx on public.ruleta_giros(pedido_codigo) where pedido_codigo <> '';

-- Cupón aplicado en el pedido (informativo; Studio sigue usando cupon/descuento/total).
alter table public.pedidos_web add column if not exists ruleta_codigo text not null default '';

-- Nuevo correo al cliente con su cupón (ref = código NAV-).
alter table public.clientes_web_correos drop constraint if exists clientes_web_correos_tipo_check;
alter table public.clientes_web_correos add constraint clientes_web_correos_tipo_check
  check (tipo in ('bienvenida', 'aviso_registro', 'aviso_actualizacion', 'aviso_pedido',
                  'remarketing_2h', 'remarketing_24h', 'remarketing_48h', 'cupon_ruleta'));

-- Vencimiento de un cupón nuevo.
create or replace function public._ruleta_vencimiento()
returns timestamptz language sql volatile set search_path = '' as $$
  select case when now() < timestamptz '2027-01-01 00:00:00-05'
              then timestamptz '2026-12-31 23:59:59-05'
              else now() + interval '7 days' end;
$$;
revoke all on function public._ruleta_vencimiento() from public, anon, authenticated;

-- Código único NAV- + 6 dígitos.
create or replace function public._ruleta_nuevo_codigo()
returns text language plpgsql volatile set search_path = '' as $$
declare b bytea; v text;
begin
  loop
    b := extensions.gen_random_bytes(4);
    v := 'NAV-' || lpad((((get_byte(b, 0)::bigint << 24) + (get_byte(b, 1)::bigint << 16)
                          + (get_byte(b, 2)::bigint << 8) + get_byte(b, 3)::bigint) % 1000000)::text, 6, '0');
    exit when not exists (select 1 from public.ruleta_giros where codigo = v);
  end loop;
  return v;
end;
$$;
revoke all on function public._ruleta_nuevo_codigo() from public, anon, authenticated;

-- Situación del cliente respecto de la ruleta, a partir de su último giro:
--   disponible · regiro · activo · reservado · sin_premio (espera compra validada)
--   vencido (su cupón venció sin usarse; espera compra validada)
create or replace function public._ruleta_situacion(g public.ruleta_giros)
returns text language plpgsql stable set search_path = '' as $$
begin
  if g.id is null then return 'disponible'; end if;
  if g.estado = 'regiro' then return 'regiro'; end if;
  if g.estado = 'reservado' then return 'reservado'; end if;
  if g.estado = 'activo' and g.vence_en > now() then return 'activo'; end if;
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

-- Lo que ve el cliente.
create or replace function public._ruleta_vista(g public.ruleta_giros, p_estado text)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'estado', p_estado,
    'premio', case when p_estado in ('activo', 'reservado', 'vencido', 'sin_premio') then g.premio else '' end,
    'porcentaje', case when p_estado in ('activo', 'reservado', 'vencido') then g.porcentaje else 0 end,
    'codigo', case when p_estado in ('activo', 'reservado', 'vencido') then coalesce(g.codigo, '') else '' end,
    'vence_en', case when p_estado in ('activo', 'reservado', 'vencido') then g.vence_en end,
    'pedido_codigo', case when p_estado = 'reservado' then g.pedido_codigo else '' end,
    'ultimo', coalesce(g.historial[array_length(g.historial, 1)], ''),
    'tiradas', coalesce(g.tiradas, 0));
$$;
revoke all on function public._ruleta_vista(public.ruleta_giros, text) from public, anon, authenticated;

create or replace function public.ruleta_estado(p_token text, p_dispositivo text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_hash text; c public.clientes_web%rowtype; g public.ruleta_giros%rowtype; v_disp text; v_sit text;
begin
  if p_token is null or length(p_token) < 32 or length(p_token) > 128 then
    return jsonb_build_object('ok', false, 'error', 'token');
  end if;
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select w.* into c from public.clientes_web w
    join public.clientes_web_tokens t on t.cliente_id = w.id
   where t.token_hash = v_hash;
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'token'); end if;

  select * into g from public.ruleta_giros where cliente_id = c.id order by creado_en desc limit 1;
  v_sit := public._ruleta_situacion(g);
  if v_sit = 'disponible' then
    v_disp := public._ruleta_dispositivo_hash(p_dispositivo);
    if v_disp <> '' and exists (select 1 from public.ruleta_giros
                                 where dispositivo_hash = v_disp and cliente_id <> c.id
                                   and creado_en > now() - interval '24 hours') then
      return jsonb_build_object('ok', true, 'estado', 'bloqueado', 'premio', '', 'porcentaje', 0, 'codigo', '');
    end if;
    return jsonb_build_object('ok', true, 'estado', 'disponible', 'premio', '', 'porcentaje', 0, 'codigo', '');
  end if;
  return jsonb_build_object('ok', true) || public._ruleta_vista(g, v_sit);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'interno');
end;
$$;
revoke all on function public.ruleta_estado(text, text) from public;
grant execute on function public.ruleta_estado(text, text) to anon, authenticated;

create or replace function public.ruleta_girar(p_token text, p_dispositivo text, p_carrito jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_hash text; c public.clientes_web%rowtype; g public.ruleta_giros%rowtype;
  v_disp text; v_ip text; v_res text; v_pct smallint; v_n integer; v_sit text;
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

  -- Un giro a la vez por cliente y por dispositivo.
  perform pg_advisory_xact_lock(hashtext('ruleta-cliente:' || c.id::text));
  perform pg_advisory_xact_lock(hashtext('ruleta-disp:' || v_disp));

  select * into g from public.ruleta_giros where cliente_id = c.id order by creado_en desc limit 1 for update;
  v_sit := public._ruleta_situacion(g);

  if v_sit in ('activo', 'reservado', 'sin_premio', 'vencido') then
    -- Tiene cupón sin usar o espera una compra validada: no gira, ve su situación.
    return jsonb_build_object('ok', true, 'repetido', true) || public._ruleta_vista(g, v_sit);
  end if;

  if v_sit = 'disponible' then
    if exists (select 1 from public.ruleta_giros
                where dispositivo_hash = v_disp and cliente_id <> c.id
                  and creado_en > now() - interval '24 hours') then
      return jsonb_build_object('ok', false, 'error', 'bloqueado');
    end if;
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
         estado = case when v_res = 'otra_vez' then 'regiro' when v_pct > 0 then 'activo' else 'sin_premio' end,
         premio = case when v_res = 'otra_vez' then '' else v_res end,
         porcentaje = v_pct,
         codigo = case when v_pct > 0 then public._ruleta_nuevo_codigo() end,
         vence_en = case when v_pct > 0 then public._ruleta_vencimiento() end,
         carrito = p_carrito,
         actualizado_en = now()
   where id = g.id
  returning * into g;

  if v_pct > 0 then
    insert into public.clientes_web_correos(cliente_id, tipo, ref, enviado_en)
    values (c.id, 'cupon_ruleta', g.codigo, 'epoch') on conflict do nothing;
    perform public._registro_web_disparar_correos(c.id);
  end if;

  return jsonb_build_object('ok', true, 'resultado', v_res) || public._ruleta_vista(g, public._ruleta_situacion(g));
exception when others then
  return jsonb_build_object('ok', false, 'error', 'interno');
end;
$$;
revoke all on function public.ruleta_girar(text, text, jsonb) from public;
grant execute on function public.ruleta_girar(text, text, jsonb) to anon, authenticated;

-- Studio valida o descarta el pedido (escribe pedidos_web.estado): el cupón reservado se
-- canjea o vuelve a estar activo. Nunca impide la actualización de Studio.
create or replace function public._ruleta_pedido_estado()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    if new.estado is distinct from old.estado then
      if new.estado = 'validado' then
        update public.ruleta_giros
           set estado = 'canjeado', canjeado_en = now(), actualizado_en = now()
         where pedido_codigo = new.codigo and estado = 'reservado';
      elsif new.estado = 'descartado' then
        update public.ruleta_giros
           set estado = 'activo', pedido_codigo = '', actualizado_en = now()
         where pedido_codigo = new.codigo and estado = 'reservado';
      end if;
    end if;
  exception when others then
    null;
  end;
  return new;
end;
$$;
revoke all on function public._ruleta_pedido_estado() from public, anon, authenticated;
drop trigger if exists ruleta_pedido_estado on public.pedidos_web;
create trigger ruleta_pedido_estado after update of estado on public.pedidos_web
  for each row execute function public._ruleta_pedido_estado();

-- Pedido web: igual que en 202612010001 salvo el bloque del descuento, que ahora usa el
-- cupón activo del cliente (lo deja reservado para este pedido) y guarda su código.
create or replace function public.registro_web_pedido_enviar(p_token text, p_cupon boolean, p_pedido jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_hash text; c public.clientes_web%rowtype; v_code text; v_items jsonb := '[]'::jsonb;
  v_item jsonb; v_qty integer; v_unit numeric; v_sub_cents bigint := 0; v_desc_cents bigint;
  v_alertas text[] := '{}'; v_cupon boolean := false; v_existing public.pedidos_web%rowtype;
  v_subtotal numeric; v_descuento numeric; v_total numeric; v_modalidad text; v_tarjeta boolean;
  v_recientes integer;
  g public.ruleta_giros%rowtype; v_pct smallint := 0; v_codigo text := '';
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

  select * into v_existing from public.pedidos_web where codigo = v_code;
  if v_existing.id is not null then
    if v_existing.cliente_id = c.id then
      return jsonb_build_object('ok', true, 'codigo', v_existing.codigo, 'repetido', true);
    end if;
    return jsonb_build_object('ok', false, 'error', 'codigo_ocupado');
  end if;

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

  -- Cupón de la ruleta: solo el del propio cliente, activo y vigente; queda reservado.
  select * into g from public.ruleta_giros
   where cliente_id = c.id and estado = 'activo' and porcentaje > 0 and vence_en > now()
   order by creado_en desc limit 1 for update;
  if coalesce(p_cupon, false) and not v_tarjeta then
    if g.id is not null then
      v_pct := g.porcentaje;
      v_codigo := coalesce(g.codigo, '');
      v_cupon := true;
      update public.ruleta_giros
         set estado = 'reservado', pedido_codigo = v_code, usado_en = now(), actualizado_en = now()
       where id = g.id;
    else
      v_alertas := array_append(v_alertas, 'El cliente pidió el cupón de la ruleta, pero no tenía un cupón vigente.'::text);
    end if;
  elsif g.id is not null and not v_tarjeta then
    v_alertas := array_append(v_alertas, format('El cliente tenía el cupón %s (%s %%), pero el pedido llegó sin ese descuento.', g.codigo, g.porcentaje));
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
                                  destino, cliente, alertas, ruleta_porcentaje, ruleta_codigo)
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
          v_alertas, v_pct, v_codigo);

  update public.clientes_web
     set ultimo_pedido_en = now(), pedidos_web = pedidos_web + 1, carrito = '[]'::jsonb
   where id = c.id;

  insert into public.clientes_web_correos(cliente_id, tipo, ref, enviado_en)
  values (c.id, 'aviso_pedido', v_code, 'epoch') on conflict do nothing;
  perform public._registro_web_disparar_correos(c.id);

  return jsonb_build_object('ok', true, 'codigo', v_code, 'cupon_aplicado', v_cupon,
                            'ruleta_porcentaje', v_pct, 'ruleta_codigo', v_codigo);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'interno');
end;
$$;
revoke all on function public.registro_web_pedido_enviar(text, boolean, jsonb) from public;
grant execute on function public.registro_web_pedido_enviar(text, boolean, jsonb) to anon, authenticated;
