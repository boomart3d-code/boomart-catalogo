-- Envíos de Mónica (18-dic-2026, pedido de Adrián): marcar enviado SIN clave de paquete ni foto.
-- Mónica indica si el cliente pagó completo o falta completar el pago, y opcionalmente la agencia
-- desde donde envió. La clave y la foto siguen aceptándose si se mandan. Studio recibe el estado de
-- pago indicado; Adrián valida o revierte desde Studio (no se registra dinero automáticamente).
alter table public.envios_despachos add column if not exists pago text not null default ''
  check (pago in ('', 'completo', 'pendiente'));
alter table public.envios_despachos add column if not exists agencia_envio text not null default ''
  check (length(agencia_envio) <= 120);
drop function if exists public.envios_despachar(text, text, text, text, boolean, text);

create or replace function public.envios_despachar(
  p_nv text, p_codigo text default '', p_guia text default '', p_voucher text default '',
  p_confirmo_duplicado boolean default false, p_nota text default '',
  p_pago text default '', p_agencia text default '')
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  e public.envios_studio; f jsonb; c record; otro public.envios_studio; dup jsonb;
  v_nv text := upper(btrim(coalesce(p_nv, '')));
  v_guia text := btrim(coalesce(p_guia, '')); v_voucher text := btrim(coalesce(p_voucher, ''));
  v_tel text; v_id uuid;
  v_pago text := lower(btrim(coalesce(p_pago, ''))); v_agencia text := left(btrim(coalesce(p_agencia, '')), 120);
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
  -- La clave del paquete ya NO es obligatoria (Adrián, 18-dic). Si se escribe o escanea, se valida igual.
  if btrim(coalesce(p_codigo, '')) <> '' then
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
  end if;

  -- Estado de pago que indica Mónica: obligatorio (completo / pendiente).
  if v_pago not in ('completo', 'pendiente') then
    raise exception 'Indica si el pedido está pagado completo o si falta completar el pago.' using hint = 'falta_pago';
  end if;

  -- La foto del voucher es opcional; si se manda, tiene que existir.
  if v_voucher <> '' then
    if v_voucher !~ ('^[0-9]{4}-[0-9]{2}/' || e.nv || '-[A-Za-z0-9]{6,40}\.(jpg|png|webp)$')
       or not exists (select 1 from storage.objects o where o.bucket_id = 'envios-vouchers' and o.name = v_voucher) then
      raise exception 'La foto del voucher no se subió bien. Tómala otra vez.' using hint = 'falta_voucher';
    end if;
  end if;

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
                                        pago, agencia_envio, creado_por, creado_email)
    values (e.nv, e.sale_id, e.canal, left(v_guia, 60), v_voucher, left(btrim(coalesce(p_nota, '')), 300),
            coalesce(p_confirmo_duplicado, false), v_pago, v_agencia, public.envios_quien(),
            lower(coalesce(auth.jwt() ->> 'email', '')))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'ESTE PEDIDO YA SE ENVIÓ. No lo despaches otra vez.' using hint = 'ya_enviado';
  end;
  return jsonb_build_object('id', v_id, 'nv', e.nv);
end;
$$;

revoke all on function public.envios_despachar(text, text, text, text, boolean, text, text, text) from public, anon;
grant execute on function public.envios_despachar(text, text, text, text, boolean, text, text, text) to authenticated;
