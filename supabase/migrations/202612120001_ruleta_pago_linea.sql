-- Ruleta también para el pago en línea con Culqi (pedido de Adrián, 2026-12-12). Sobre 202612110001.
--
--  * Dos tablas de probabilidades en public.ruleta_pesos, separadas por «medio»:
--      'manual' = Yape, Plin o transferencia (los pesos de siempre, no cambian);
--      'linea'  = tarjeta o Yape en línea con Culqi (pesos propios).
--    Los pesos siguen privados: se cargan aparte, directamente en Supabase, nunca en el repositorio.
--  * El cliente elige primero cómo pagar y después gira: ruleta_girar recibe p_medio y sortea con
--    la tabla de ese medio. El cupón queda atado al medio con que se ganó (ruleta_giros.medio).
--  * Pedido manual (registro_web_pedido_enviar): solo usa cupones 'manual'.
--  * Pedido Culqi: culqi_crear_pedido aplica el cupón 'linea' activo (solo tienda principal) al monto
--    que cobrará Culqi; culqi_iniciar_cobro comprueba que el cupón siga libre (dos pestañas o dos
--    pedidos no lo usan dos veces); culqi_marcar_pagado lo deja 'reservado' para el pedido, y Studio
--    lo canjea o lo libera como siempre (trigger ruleta_pedido_estado).
--  * Cupones ya ganados antes de este cambio quedan como 'manual' (siguen igual que hoy).
--  * Sin tabla 'linea' cargada, girar con p_medio = 'linea' responde error 'interno' (como hoy sin pesos).

-- 1. Medio en los pesos y en los giros.
alter table public.ruleta_pesos add column if not exists medio text not null default 'manual';
alter table public.ruleta_pesos drop constraint if exists ruleta_pesos_medio_check;
alter table public.ruleta_pesos add constraint ruleta_pesos_medio_check check (medio in ('manual', 'linea'));
alter table public.ruleta_pesos drop constraint if exists ruleta_pesos_pkey;
alter table public.ruleta_pesos add constraint ruleta_pesos_pkey primary key (medio, premio);

alter table public.ruleta_giros add column if not exists medio text not null default 'manual';
alter table public.ruleta_giros drop constraint if exists ruleta_giros_medio_check;
alter table public.ruleta_giros add constraint ruleta_giros_medio_check check (medio in ('manual', 'linea'));

-- Cupón aplicado en el pedido de Culqi.
alter table public.pedidos_culqi add column if not exists ruleta_codigo text not null default '';
alter table public.pedidos_culqi add column if not exists ruleta_porcentaje smallint not null default 0;
create index if not exists pedidos_culqi_ruleta_idx on public.pedidos_culqi(ruleta_codigo) where ruleta_codigo <> '';

-- 2. Sorteo con la tabla del medio.
create or replace function public._ruleta_sortear(p_sin_regiro boolean, p_medio text)
returns text language plpgsql volatile set search_path = '' as $$
declare b bytea; n bigint; total bigint; acum bigint := 0; r record;
  sin_regiro boolean := coalesce(p_sin_regiro, false);
  v_medio text := case when p_medio = 'linea' then 'linea' else 'manual' end;
begin
  select coalesce(sum(peso), 0) into total from public.ruleta_pesos
   where medio = v_medio and peso > 0 and not (sin_regiro and premio = 'otra_vez');
  if total <= 0 then raise exception 'ruleta_pesos sin pesos para %', v_medio; end if;
  -- 48 bits aleatorios criptográficos: el sesgo del módulo es despreciable.
  b := extensions.gen_random_bytes(6);
  n := ((get_byte(b, 0)::bigint << 40) + (get_byte(b, 1)::bigint << 32) + (get_byte(b, 2)::bigint << 24)
        + (get_byte(b, 3)::bigint << 16) + (get_byte(b, 4)::bigint << 8) + get_byte(b, 5)::bigint) % total;
  for r in select premio, peso from public.ruleta_pesos
            where medio = v_medio and peso > 0 and not (sin_regiro and premio = 'otra_vez') order by premio loop
    acum := acum + r.peso;
    if n < acum then return r.premio; end if;
  end loop;
  raise exception 'ruleta_pesos inconsistente';
end;
$$;
revoke all on function public._ruleta_sortear(boolean, text) from public, anon, authenticated;

-- La firma anterior queda para el pago manual (por compatibilidad).
create or replace function public._ruleta_sortear(p_sin_regiro boolean default false)
returns text language sql volatile set search_path = '' as $$
  select public._ruleta_sortear(p_sin_regiro, 'manual');
$$;
revoke all on function public._ruleta_sortear(boolean) from public, anon, authenticated;

-- 3. Lo que ve el cliente: también el medio del cupón.
create or replace function public._ruleta_vista(g public.ruleta_giros, p_estado text)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'estado', p_estado,
    'premio', case when p_estado in ('activo', 'reservado', 'vencido', 'sin_premio') then g.premio else '' end,
    'porcentaje', case when p_estado in ('activo', 'reservado', 'vencido') then g.porcentaje else 0 end,
    'codigo', case when p_estado in ('activo', 'reservado', 'vencido') then coalesce(g.codigo, '') else '' end,
    'vence_en', case when p_estado in ('activo', 'reservado', 'vencido') then g.vence_en end,
    'pedido_codigo', case when p_estado = 'reservado' then g.pedido_codigo else '' end,
    'medio', coalesce(g.medio, 'manual'),
    'ultimo', coalesce(g.historial[array_length(g.historial, 1)], ''),
    'tiradas', coalesce(g.tiradas, 0));
$$;
revoke all on function public._ruleta_vista(public.ruleta_giros, text) from public, anon, authenticated;

-- 4. Girar: igual que en 202612010003, más p_medio (por defecto 'manual': la web anterior sigue igual).
drop function if exists public.ruleta_girar(text, text, jsonb);
create or replace function public.ruleta_girar(p_token text, p_dispositivo text, p_carrito jsonb, p_medio text default 'manual')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_hash text; c public.clientes_web%rowtype; g public.ruleta_giros%rowtype;
  v_disp text; v_ip text; v_res text; v_pct smallint; v_n integer; v_sit text;
  v_medio text := coalesce(p_medio, 'manual');
begin
  if v_medio not in ('manual', 'linea') then
    return jsonb_build_object('ok', false, 'error', 'medio');
  end if;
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
    insert into public.ruleta_giros (cliente_id, telefono, dispositivo_hash, ip_hash, carrito, medio)
    values (c.id, c.phone, v_disp, v_ip, p_carrito, v_medio)
    returning * into g;
  end if;

  -- El premio sale de la tabla del medio de ESTE giro, y el cupón queda atado a ese medio.
  v_res := public._ruleta_sortear(g.tiradas >= 19, v_medio);
  v_pct := case v_res when 'pct5' then 5 when 'pct10' then 10 when 'pct15' then 15 when 'pct20' then 20 when 'pct25' then 25 else 0 end;

  update public.ruleta_giros
     set tiradas = tiradas + 1,
         historial = historial || v_res,
         estado = case when v_res = 'otra_vez' then 'regiro' when v_pct > 0 then 'activo' else 'sin_premio' end,
         premio = case when v_res = 'otra_vez' then '' else v_res end,
         porcentaje = v_pct,
         codigo = case when v_pct > 0 then public._ruleta_nuevo_codigo() end,
         vence_en = case when v_pct > 0 then public._ruleta_vencimiento() end,
         carrito = p_carrito,
         medio = v_medio,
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
revoke all on function public.ruleta_girar(text, text, jsonb, text) from public;
grant execute on function public.ruleta_girar(text, text, jsonb, text) to anon, authenticated;

-- 5. Pedido manual: igual que en 202612010002, pero solo con cupones ganados para pago manual.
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

  -- Cupón de la ruleta: solo el del propio cliente, activo, vigente y ganado para pago manual
  -- (Yape, Plin o transferencia); queda reservado. El de pago en línea lo usa solo Culqi.
  select * into g from public.ruleta_giros
   where cliente_id = c.id and medio = 'manual' and estado = 'activo' and porcentaje > 0 and vence_en > now()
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

-- 6. Culqi, pedido pendiente: igual que en 202612110001, más el cupón 'linea' del cliente.
--    El descuento lo calcula la base sobre el subtotal del servidor; el navegador no decide nada.
create or replace function public.culqi_crear_pedido(p_token text, p_tienda text, p_calculo jsonb, p_destino text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.clientes_web%rowtype; v_code text; v_total bigint; v_sub bigint; v_desc bigint;
  v_recientes integer; v_previo public.pedidos_culqi%rowtype; g public.ruleta_giros%rowtype;
  v_pct smallint := 0; v_rcod text := ''; v_tipo text;
begin
  c := public._culqi_cliente(p_token);
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'token'); end if;
  if coalesce(c.email, '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('ok', false, 'error', 'correo');
  end if;
  if p_tienda not in ('principal', 'polos') or p_calculo is null
     or jsonb_typeof(p_calculo->'items') <> 'array' or jsonb_array_length(p_calculo->'items') < 1 then
    return jsonb_build_object('ok', false, 'error', 'pedido');
  end if;
  v_total := (p_calculo->>'total_centimos')::bigint;
  v_sub := (p_calculo->>'subtotal_centimos')::bigint;
  v_desc := coalesce((p_calculo->>'descuento_centimos')::bigint, 0);
  v_tipo := left(coalesce(p_calculo->>'descuento_tipo', ''), 40);
  if v_total is null or v_sub is null or v_total <> v_sub - v_desc or v_total < 100 or v_total > 10000000 then
    return jsonb_build_object('ok', false, 'error', 'monto');
  end if;

  -- Cupón de la ruleta ganado para pago en línea (solo tienda principal; polos tiene sus packs).
  if p_tienda = 'principal' then
    select * into g from public.ruleta_giros
     where cliente_id = c.id and medio = 'linea' and estado = 'activo' and porcentaje > 0 and vence_en > now()
     order by creado_en desc limit 1;
    if g.id is not null then
      v_pct := g.porcentaje;
      v_rcod := coalesce(g.codigo, '');
      v_desc := v_desc + round((v_sub - v_desc) * v_pct / 100.0)::bigint;
      v_total := v_sub - v_desc;
      v_tipo := 'ruleta';
      if v_total < 100 then return jsonb_build_object('ok', false, 'error', 'monto'); end if;
    end if;
  end if;

  -- Mismo carrito y mismo cupón otra vez (reintento, doble clic): se reutiliza el pendiente reciente.
  select * into v_previo from public.pedidos_culqi
   where cliente_id = c.id and estado in ('pendiente', 'fallido') and tienda = p_tienda
     and items = p_calculo->'items' and total_centimos = v_total and ruleta_codigo = v_rcod
     and creado_en > now() - interval '30 minutes'
   order by creado_en desc limit 1;
  if v_previo.id is not null then
    return jsonb_build_object('ok', true, 'codigo', v_previo.codigo, 'total_centimos', v_previo.total_centimos,
                              'subtotal_centimos', v_previo.subtotal_centimos, 'descuento_centimos', v_previo.descuento_centimos,
                              'ruleta_porcentaje', v_previo.ruleta_porcentaje, 'ruleta_codigo', v_previo.ruleta_codigo,
                              'moneda', 'PEN', 'correo', v_previo.correo, 'reutilizado', true);
  end if;

  select count(*) into v_recientes from public.pedidos_culqi
   where cliente_id = c.id and creado_en > now() - interval '1 hour';
  if v_recientes >= 10 then return jsonb_build_object('ok', false, 'error', 'demasiados'); end if;

  v_code := public._culqi_nuevo_codigo();
  insert into public.pedidos_culqi (codigo, cliente_id, tienda, items, subtotal_centimos, descuento_centimos,
                                    descuento_tipo, total_centimos, correo, destino, ruleta_codigo, ruleta_porcentaje)
  values (v_code, c.id, p_tienda, p_calculo->'items', v_sub, v_desc,
          v_tipo, v_total, c.email, left(coalesce(p_destino, ''), 400), v_rcod, v_pct);
  return jsonb_build_object('ok', true, 'codigo', v_code, 'total_centimos', v_total,
                            'subtotal_centimos', v_sub, 'descuento_centimos', v_desc,
                            'ruleta_porcentaje', v_pct, 'ruleta_codigo', v_rcod,
                            'moneda', 'PEN', 'correo', c.email);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'interno');
end;
$$;
revoke all on function public.culqi_crear_pedido(text, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.culqi_crear_pedido(text, text, jsonb, text) to service_role;

-- 7. Antes de llamar a Culqi: igual que en 202612110001, más la comprobación del cupón.
--    Con el cupón bloqueado (for update) se mira que siga activo y que ningún otro pedido lo esté
--    cobrando o lo haya pagado; si no, este pedido vence y el cliente vuelve a abrir el pago.
create or replace function public.culqi_iniciar_cobro(p_token text, p_codigo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.clientes_web%rowtype; p public.pedidos_culqi%rowtype; g public.ruleta_giros%rowtype;
begin
  c := public._culqi_cliente(p_token);
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'token'); end if;
  select * into p from public.pedidos_culqi where codigo = upper(coalesce(p_codigo, '')) for update;
  if p.id is null or p.cliente_id <> c.id then return jsonb_build_object('ok', false, 'error', 'pedido'); end if;
  if p.estado = 'pagado' then return jsonb_build_object('ok', false, 'error', 'pagado', 'codigo', p.codigo); end if;
  if p.estado = 'vencido' or p.creado_en < now() - interval '24 hours' then
    update public.pedidos_culqi set estado = 'vencido', actualizado_en = now() where id = p.id;
    return jsonb_build_object('ok', false, 'error', 'vencido');
  end if;
  if p.estado = 'cobrando' and p.cobro_desde > now() - interval '3 minutes' then
    return jsonb_build_object('ok', false, 'error', 'en_proceso');
  end if;
  if p.intentos >= 8 then return jsonb_build_object('ok', false, 'error', 'intentos'); end if;
  if p.ruleta_codigo <> '' then
    select * into g from public.ruleta_giros
     where codigo = p.ruleta_codigo and cliente_id = c.id for update;
    if g.id is null or g.estado <> 'activo' or g.medio <> 'linea'
       or exists (select 1 from public.pedidos_culqi o
                   where o.ruleta_codigo = p.ruleta_codigo and o.id <> p.id
                     and (o.estado = 'pagado' or (o.estado = 'cobrando' and o.cobro_desde > now() - interval '3 minutes'))) then
      update public.pedidos_culqi set estado = 'vencido', actualizado_en = now() where id = p.id;
      return jsonb_build_object('ok', false, 'error', 'cupon');
    end if;
  end if;
  update public.pedidos_culqi
     set estado = 'cobrando', cobro_desde = now(), intentos = intentos + 1, actualizado_en = now()
   where id = p.id;
  return jsonb_build_object('ok', true, 'codigo', p.codigo, 'total_centimos', p.total_centimos,
                            'moneda', p.moneda, 'correo', p.correo, 'tienda', p.tienda);
end;
$$;
revoke all on function public.culqi_iniciar_cobro(text, text) from public, anon, authenticated;
grant execute on function public.culqi_iniciar_cobro(text, text) to service_role;

-- 8. Pago confirmado: igual que en 202612110001, más el cupón: queda 'reservado' para el pedido
--    (Studio lo canjea al validar) y el pedido de Studio muestra el cupón y su porcentaje.
create or replace function public.culqi_marcar_pagado(p_codigo text, p_cargo text, p_monto bigint, p_moneda text, p_origen text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.pedidos_culqi%rowtype; c public.clientes_web%rowtype; v_alerta text; v_alertas text[];
begin
  if coalesce(p_cargo, '') !~ '^chr_(test|live)_[A-Za-z0-9]+$' then
    return jsonb_build_object('ok', false, 'error', 'cargo');
  end if;
  select * into p from public.pedidos_culqi where codigo = upper(coalesce(p_codigo, '')) for update;
  if p.id is null then return jsonb_build_object('ok', false, 'error', 'pedido'); end if;
  if p.estado = 'pagado' then
    if p.culqi_cargo = p_cargo then
      return jsonb_build_object('ok', true, 'codigo', p.codigo, 'repetido', true);
    end if;
    -- Segundo cargo distinto para un pedido ya pagado: no se marca nada, queda la alerta.
    v_alerta := format('Culqi informó otro cargo pagado (%s) para este pedido ya pagado con %s: revisar y devolver si corresponde.', p_cargo, p.culqi_cargo);
    if not (v_alerta = any(p.alertas)) then
      update public.pedidos_culqi set alertas = array_append(alertas, v_alerta), actualizado_en = now() where id = p.id;
      update public.pedidos_web set alertas = array_append(alertas, v_alerta), actualizado_en = now() where codigo = p.codigo;
    end if;
    return jsonb_build_object('ok', false, 'error', 'otro_cargo', 'codigo', p.codigo);
  end if;
  if p_monto is distinct from p.total_centimos or coalesce(p_moneda, '') <> p.moneda then
    update public.pedidos_culqi
       set alertas = array_append(alertas, format('Cargo %s con %s %s no coincide con el pedido (%s PEN).',
                                                  p_cargo, coalesce(p_monto::text, '?'), coalesce(p_moneda, '?'), p.total_centimos)),
           actualizado_en = now()
     where id = p.id;
    return jsonb_build_object('ok', false, 'error', 'monto');
  end if;

  v_alertas := p.alertas;
  if p.ruleta_codigo <> '' then
    update public.ruleta_giros
       set estado = 'reservado', pedido_codigo = p.codigo, usado_en = now(), actualizado_en = now()
     where codigo = p.ruleta_codigo and cliente_id = p.cliente_id and estado = 'activo';
    if not found then
      v_alertas := array_append(v_alertas, format('Se cobró con el cupón %s (%s %%), pero el cupón ya no estaba activo: revisar.',
                                                  p.ruleta_codigo, p.ruleta_porcentaje));
    end if;
  end if;

  select * into c from public.clientes_web where id = p.cliente_id;
  update public.pedidos_culqi
     set estado = 'pagado', culqi_cargo = p_cargo, pagado_en = now(), cobro_desde = null, alertas = v_alertas,
         pagado_por = case when p_origen = 'webhook' then 'webhook' else 'cobro' end, actualizado_en = now()
   where id = p.id;

  insert into public.pedidos_web (codigo, cliente_id, items, subtotal, descuento, total, cupon,
                                  metodo_pago, metodo_pago_label, modalidad, monto_a_pagar, pago_con_tarjeta,
                                  destino, cliente, alertas, pago_verificado, pago_ref, pago_pasarela,
                                  ruleta_porcentaje, ruleta_codigo)
  values (p.codigo, p.cliente_id, p.items, p.subtotal_centimos / 100.0, p.descuento_centimos / 100.0,
          p.total_centimos / 100.0, p.ruleta_codigo <> '', 'culqi', 'Culqi (tarjeta o Yape) — pagado en línea', 'total',
          p.total_centimos / 100.0, true, p.destino,
          jsonb_build_object(
            'full_name', c.full_name, 'phone', c.phone, 'email', c.email,
            'document_type', c.document_type, 'document_number', c.document_number,
            'delivery_method', c.delivery_method,
            'local_address', c.local_address, 'local_district', c.local_district, 'local_reference', c.local_reference,
            'shalom_name', c.shalom_name, 'shalom_address', c.shalom_address,
            'shalom_department', c.shalom_department, 'shalom_province', c.shalom_province,
            'shalom_district', c.shalom_district, 'import_code', c.import_code),
          v_alertas, true, p_cargo, 'culqi', p.ruleta_porcentaje, p.ruleta_codigo)
  on conflict (codigo) do nothing;

  update public.clientes_web
     set ultimo_pedido_en = now(), pedidos_web = pedidos_web + 1, carrito = '[]'::jsonb
   where id = p.cliente_id;

  insert into public.clientes_web_correos(cliente_id, tipo, ref, enviado_en)
  values (p.cliente_id, 'aviso_pedido', p.codigo, 'epoch'), (p.cliente_id, 'pago_confirmado', p.codigo, 'epoch')
  on conflict do nothing;
  perform public._registro_web_disparar_correos(p.cliente_id);

  return jsonb_build_object('ok', true, 'codigo', p.codigo);
end;
$$;
revoke all on function public.culqi_marcar_pagado(text, text, bigint, text, text) from public, anon, authenticated;
grant execute on function public.culqi_marcar_pagado(text, text, bigint, text, text) to service_role;
