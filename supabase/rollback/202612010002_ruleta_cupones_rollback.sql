-- VUELTA ATRÁS de 202612010002_ruleta_cupones.sql (solo si Adrián lo pide).
-- Vuelve a la ruleta de 202612010001 (premio fijo 24 h, sin cupones): quita la regla que
-- reacciona a la validación de Studio y restaura ruleta_estado, ruleta_girar y
-- registro_web_pedido_enviar exactamente como en 202612010001. Conserva columnas y datos
-- (codigo, vence_en, ruleta_codigo, correos) y deja los estados nuevos permitidos.
drop trigger if exists ruleta_pedido_estado on public.pedidos_web;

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
