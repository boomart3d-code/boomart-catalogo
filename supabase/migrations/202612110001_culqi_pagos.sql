-- Pago en línea con Culqi (tarjeta y Yape) — pedido de Adrián, 11/12/2026. Modo de prueba.
--
-- Decisiones: venta web al 100 %; Culqi cobra solo productos (el envío se paga aparte al courier);
-- polos incluidos con su promoción por packs; SIN ruleta en Culqi por ahora.
--
-- Flujo:
--  1. Edge Function culqi-crear-pedido calcula el precio con el catálogo publicado
--     (_shared/precios.js) y llama culqi_crear_pedido: queda un pedido PENDIENTE en
--     pedidos_culqi con el monto en céntimos. El navegador no decide montos.
--  2. culqi-cobrar llama culqi_iniciar_cobro (pasa a 'cobrando', con un candado de 3 minutos
--     para que dos pestañas no cobren a la vez), crea el cargo en Culqi con el monto GUARDADO y,
--     si Culqi aprueba, culqi_marcar_pagado. Si rechaza, culqi_cobro_fallido (se puede reintentar).
--  3. culqi-webhook vuelve a consultar el cargo en la API de Culqi y llama culqi_marcar_pagado.
--     culqi_registrar_evento ignora avisos repetidos y culqi_marcar_pagado es idempotente.
--  Al pagarse, el pedido pasa a public.pedidos_web (estado 'por_validar', pago_verificado = true,
--  pasarela 'culqi'), así BoomArt Studio lo ve en su bandeja de siempre; y se encolan los correos
--  'aviso_pedido' (a BoomArt) y 'pago_confirmado' (al cliente). Studio no se modifica.
--
-- Las tablas no tienen acceso público (RLS sin políticas); solo culqi_estado_pedido se abre a anon,
-- y solo devuelve el estado del pedido del propio cliente (por su token del registro web).

create table if not exists public.pedidos_culqi (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique check (codigo ~ '^W-[A-HJ-NP-Z2-9]{5}$'),
  cliente_id uuid not null references public.clientes_web(id) on delete restrict,
  tienda text not null check (tienda in ('principal', 'polos')),
  items jsonb not null,
  subtotal_centimos bigint not null check (subtotal_centimos >= 0),
  descuento_centimos bigint not null default 0 check (descuento_centimos >= 0),
  descuento_tipo text not null default '',
  total_centimos bigint not null check (total_centimos between 100 and 10000000),
  moneda text not null default 'PEN' check (moneda = 'PEN'),
  correo text not null default '',
  destino text not null default '',
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'cobrando', 'pagado', 'fallido', 'vencido')),
  cobro_desde timestamptz,
  intentos integer not null default 0,
  ultimo_error text not null default '',
  culqi_cargo text unique,
  pagado_en timestamptz,
  pagado_por text not null default '' check (pagado_por in ('', 'cobro', 'webhook')),
  alertas text[] not null default '{}',
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index if not exists pedidos_culqi_cliente_idx on public.pedidos_culqi(cliente_id, creado_en desc);
alter table public.pedidos_culqi enable row level security;
revoke all on table public.pedidos_culqi from public, anon, authenticated;
grant select, insert, update on table public.pedidos_culqi to service_role;

create table if not exists public.culqi_eventos (
  id text primary key,
  tipo text not null default '',
  cargo text not null default '',
  recibido_en timestamptz not null default now()
);
alter table public.culqi_eventos enable row level security;
revoke all on table public.culqi_eventos from public, anon, authenticated;
grant select, insert on table public.culqi_eventos to service_role;

-- Correo nuevo al cliente: "pago_confirmado".
alter table public.clientes_web_correos drop constraint if exists clientes_web_correos_tipo_check;
alter table public.clientes_web_correos add constraint clientes_web_correos_tipo_check
  check (tipo in ('bienvenida', 'aviso_registro', 'aviso_actualizacion', 'aviso_pedido',
                  'remarketing_2h', 'remarketing_24h', 'remarketing_48h', 'cupon_ruleta',
                  'pago_confirmado'));

-- Cliente del registro web a partir de su token (mismo criterio que registro_web_pedido_enviar).
create or replace function public._culqi_cliente(p_token text)
returns public.clientes_web language plpgsql stable security definer set search_path = '' as $$
declare c public.clientes_web%rowtype;
begin
  if p_token is null or length(p_token) < 32 or length(p_token) > 128 then return null; end if;
  select w.* into c from public.clientes_web w
    join public.clientes_web_tokens t on t.cliente_id = w.id
   where t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
  return c;
end;
$$;
revoke all on function public._culqi_cliente(text) from public, anon, authenticated;

-- Código W-XXXXX libre en pedidos_web y en pedidos_culqi (mismo alfabeto que la web).
create or replace function public._culqi_nuevo_codigo()
returns text language plpgsql volatile security definer set search_path = '' as $$
declare abc constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; v text; b bytea; i int;
begin
  for intento in 1..30 loop
    b := extensions.gen_random_bytes(5);
    v := 'W-';
    for i in 0..4 loop v := v || substr(abc, (get_byte(b, i) % 32) + 1, 1); end loop;
    if not exists (select 1 from public.pedidos_web where codigo = v)
       and not exists (select 1 from public.pedidos_culqi where codigo = v) then
      return v;
    end if;
  end loop;
  raise exception 'sin codigo libre';
end;
$$;
revoke all on function public._culqi_nuevo_codigo() from public, anon, authenticated;

-- 1. Pedido pendiente. p_calculo viene de _shared/precios.js (servidor), nunca del navegador:
--    {items, subtotal_centimos, descuento_centimos, total_centimos, descuento_tipo}.
create or replace function public.culqi_crear_pedido(p_token text, p_tienda text, p_calculo jsonb, p_destino text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.clientes_web%rowtype; v_code text; v_total bigint; v_sub bigint; v_desc bigint;
  v_recientes integer; v_previo public.pedidos_culqi%rowtype;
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
  if v_total is null or v_sub is null or v_total <> v_sub - v_desc or v_total < 100 or v_total > 10000000 then
    return jsonb_build_object('ok', false, 'error', 'monto');
  end if;

  -- Mismo carrito otra vez (reintento, doble clic): se reutiliza el pendiente reciente.
  select * into v_previo from public.pedidos_culqi
   where cliente_id = c.id and estado in ('pendiente', 'fallido') and tienda = p_tienda
     and items = p_calculo->'items' and total_centimos = v_total
     and creado_en > now() - interval '30 minutes'
   order by creado_en desc limit 1;
  if v_previo.id is not null then
    return jsonb_build_object('ok', true, 'codigo', v_previo.codigo, 'total_centimos', v_previo.total_centimos,
                              'moneda', 'PEN', 'correo', v_previo.correo, 'reutilizado', true);
  end if;

  select count(*) into v_recientes from public.pedidos_culqi
   where cliente_id = c.id and creado_en > now() - interval '1 hour';
  if v_recientes >= 10 then return jsonb_build_object('ok', false, 'error', 'demasiados'); end if;

  v_code := public._culqi_nuevo_codigo();
  insert into public.pedidos_culqi (codigo, cliente_id, tienda, items, subtotal_centimos, descuento_centimos,
                                    descuento_tipo, total_centimos, correo, destino)
  values (v_code, c.id, p_tienda, p_calculo->'items', v_sub, v_desc,
          left(coalesce(p_calculo->>'descuento_tipo', ''), 40), v_total, c.email, left(coalesce(p_destino, ''), 400));
  return jsonb_build_object('ok', true, 'codigo', v_code, 'total_centimos', v_total, 'moneda', 'PEN', 'correo', c.email);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'interno');
end;
$$;
revoke all on function public.culqi_crear_pedido(text, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.culqi_crear_pedido(text, text, jsonb, text) to service_role;

-- 2. Antes de llamar a Culqi: candado del cobro y monto guardado.
create or replace function public.culqi_iniciar_cobro(p_token text, p_codigo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.clientes_web%rowtype; p public.pedidos_culqi%rowtype;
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
  update public.pedidos_culqi
     set estado = 'cobrando', cobro_desde = now(), intentos = intentos + 1, actualizado_en = now()
   where id = p.id;
  return jsonb_build_object('ok', true, 'codigo', p.codigo, 'total_centimos', p.total_centimos,
                            'moneda', p.moneda, 'correo', p.correo, 'tienda', p.tienda);
end;
$$;
revoke all on function public.culqi_iniciar_cobro(text, text) from public, anon, authenticated;
grant execute on function public.culqi_iniciar_cobro(text, text) to service_role;

-- Culqi rechazó o falló la llamada: se libera el candado para reintentar.
create or replace function public.culqi_cobro_fallido(p_codigo text, p_mensaje text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  update public.pedidos_culqi
     set estado = 'fallido', cobro_desde = null, ultimo_error = left(coalesce(p_mensaje, ''), 300), actualizado_en = now()
   where codigo = p_codigo and estado = 'cobrando';
  return jsonb_build_object('ok', found);
end;
$$;
revoke all on function public.culqi_cobro_fallido(text, text) from public, anon, authenticated;
grant execute on function public.culqi_cobro_fallido(text, text) to service_role;

-- 3. Pago confirmado (desde cobrar o desde el webhook, con el cargo ya consultado en Culqi).
--    Idempotente: el mismo cargo dos veces devuelve 'repetido' sin duplicar nada.
create or replace function public.culqi_marcar_pagado(p_codigo text, p_cargo text, p_monto bigint, p_moneda text, p_origen text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.pedidos_culqi%rowtype; c public.clientes_web%rowtype; v_alerta text;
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

  select * into c from public.clientes_web where id = p.cliente_id;
  update public.pedidos_culqi
     set estado = 'pagado', culqi_cargo = p_cargo, pagado_en = now(), cobro_desde = null,
         pagado_por = case when p_origen = 'webhook' then 'webhook' else 'cobro' end, actualizado_en = now()
   where id = p.id;

  insert into public.pedidos_web (codigo, cliente_id, items, subtotal, descuento, total, cupon,
                                  metodo_pago, metodo_pago_label, modalidad, monto_a_pagar, pago_con_tarjeta,
                                  destino, cliente, alertas, pago_verificado, pago_ref, pago_pasarela)
  values (p.codigo, p.cliente_id, p.items, p.subtotal_centimos / 100.0, p.descuento_centimos / 100.0,
          p.total_centimos / 100.0, false, 'culqi', 'Culqi (tarjeta o Yape) — pagado en línea', 'total',
          p.total_centimos / 100.0, true, p.destino,
          jsonb_build_object(
            'full_name', c.full_name, 'phone', c.phone, 'email', c.email,
            'document_type', c.document_type, 'document_number', c.document_number,
            'delivery_method', c.delivery_method,
            'local_address', c.local_address, 'local_district', c.local_district, 'local_reference', c.local_reference,
            'shalom_name', c.shalom_name, 'shalom_address', c.shalom_address,
            'shalom_department', c.shalom_department, 'shalom_province', c.shalom_province,
            'shalom_district', c.shalom_district, 'import_code', c.import_code),
          p.alertas, true, p_cargo, 'culqi')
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

-- Aviso del webhook ya visto: devuelve false si es repetido.
create or replace function public.culqi_registrar_evento(p_id text, p_tipo text, p_cargo text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(p_id, '') = '' or length(p_id) > 120 then return true; end if;
  insert into public.culqi_eventos(id, tipo, cargo) values (p_id, left(coalesce(p_tipo, ''), 80), left(coalesce(p_cargo, ''), 80));
  return true;
exception when unique_violation then
  return false;
end;
$$;
revoke all on function public.culqi_registrar_evento(text, text, text) from public, anon, authenticated;
grant execute on function public.culqi_registrar_evento(text, text, text) to service_role;

-- Página "pedido pagado": estado del pedido del propio cliente.
create or replace function public.culqi_estado_pedido(p_token text, p_codigo text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.clientes_web%rowtype; p public.pedidos_culqi%rowtype;
begin
  c := public._culqi_cliente(p_token);
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'token'); end if;
  select * into p from public.pedidos_culqi where codigo = upper(coalesce(p_codigo, ''));
  if p.id is null or p.cliente_id <> c.id then return jsonb_build_object('ok', false, 'error', 'pedido'); end if;
  return jsonb_build_object('ok', true, 'codigo', p.codigo, 'estado', p.estado,
                            'total', p.total_centimos / 100.0, 'correo', p.correo, 'items', p.items);
end;
$$;
revoke all on function public.culqi_estado_pedido(text, text) from public;
grant execute on function public.culqi_estado_pedido(text, text) to anon, authenticated;
