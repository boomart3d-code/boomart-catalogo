-- App de Mónica, fase «Inicio y Cobros» (pedido de Adrián, 19-dic-2026).
--
-- Cobros: ventas con saldo pendiente (de ventas_studio, lo que Studio ya sube para el portal), con el
-- canal de envío y si ya salió. Mónica puede reportar «el cliente dice que pagó» con monto, medio y
-- captura (opcional). El reporte NO registra dinero: Studio lo recoge y Adrián lo valida (registra el
-- abono o cierra la venta) o lo descarta.
-- Pedidos nuevos: ventas de los últimos días, para que sepa qué viene al taller.

create table if not exists public.cobros_reportes (
  id uuid primary key default gen_random_uuid(),
  nv text not null check (nv ~ '^NV-[0-9]{5,}$'),
  sale_id integer not null,
  monto numeric(10, 2) not null default 0 check (monto >= 0 and monto <= 100000),
  medio text not null default '' check (length(medio) <= 40),
  foto text not null default '' check (length(foto) <= 200),
  nota text not null default '' check (length(nota) <= 300),
  creado_en timestamptz not null default now(),
  creado_por text not null default '',
  creado_email text not null default '',
  estado text not null default 'pendiente' check (estado in ('pendiente', 'recibido', 'aplicado', 'anulado')),
  aplicado_en timestamptz,
  detalle text not null default ''
);
-- Un solo reporte vivo por venta (evita doble toque / dos reportes del mismo pago).
create unique index if not exists cobros_reportes_vivo_uidx on public.cobros_reportes(nv)
  where estado in ('pendiente', 'recibido');
create index if not exists cobros_reportes_estado_idx on public.cobros_reportes(estado, creado_en);
alter table public.cobros_reportes enable row level security;
alter table public.cobros_reportes force row level security;
revoke all on public.cobros_reportes from public, anon, authenticated;
grant select, insert, update on public.cobros_reportes to service_role;

-- Último reporte de pago de una venta (vivo, o resuelto en los últimos 7 días).
create or replace function public.envios__reporte(p_nv text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('estado', r.estado, 'monto', r.monto, 'medio', r.medio, 'creado_en', r.creado_en,
                            'creado_por', r.creado_por, 'detalle', r.detalle,
                            'deshacer', (r.estado = 'pendiente' and r.creado_en > now() - interval '30 minutes'
                                         and (r.creado_email = lower(coalesce(auth.jwt() ->> 'email', ''))
                                              or public.panel_es_admin())))
    from public.cobros_reportes r
   where r.nv = p_nv
     and (r.estado in ('pendiente', 'recibido') or r.aplicado_en > now() - interval '7 days')
   order by (r.estado in ('pendiente', 'recibido')) desc, r.creado_en desc limit 1;
$$;
revoke all on function public.envios__reporte(text) from public, anon, authenticated;

-- Lista de cobros: ventas abiertas con saldo. Primero las ya enviadas (hay que cobrar ya), luego por antigüedad.
create or replace function public.envios_cobros()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.envios_puede() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(x order by (x ->> 'enviado')::boolean desc, x ->> 'vendido_en')
      from (
        select jsonb_build_object(
                 'nv', v.nv, 'vendido_en', v.vendido_en, 'cliente_nombre', v.cliente_nombre,
                 'cliente_telefono', v.cliente_telefono, 'cliente_pais', v.cliente_pais,
                 'productos', v.productos, 'total', v.total, 'pagado', v.abonado, 'saldo', v.saldo,
                 'estado', v.estado, 'entrega', v.entrega, 'fecha_prometida', v.fecha_prometida,
                 'canal', e.canal,
                 'enviado', (v.estado = 'Enviado - pendiente segundo abono'
                             or coalesce((public.envios__fila(e) ->> 'enviado')::boolean, false)),
                 'reporte', public.envios__reporte(v.nv)) as x
          from public.ventas_studio v
          left join public.envios_studio e on e.nv = v.nv and not e.eliminada
         where not v.eliminada and not v.finalizada and v.saldo > 0.009
      ) t), '[]'::jsonb);
end;
$$;

-- Pedidos nuevos de los últimos p_dias (máx. 14), el más reciente primero.
create or replace function public.envios_nuevos(p_dias integer default 3)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_dias integer := least(greatest(coalesce(p_dias, 3), 1), 14);
begin
  if not public.envios_puede() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(x order by x ->> 'vendido_en' desc)
      from (
        select jsonb_build_object(
                 'nv', v.nv, 'vendido_en', v.vendido_en, 'cliente_nombre', v.cliente_nombre,
                 'productos', v.productos, 'total', v.total, 'pagado', v.abonado, 'saldo', v.saldo,
                 'entrega', v.entrega, 'fecha_prometida', v.fecha_prometida, 'origen', v.origen) as x
          from public.ventas_studio v
         where not v.eliminada and v.vendido_en > now() - make_interval(days => v_dias)
         order by v.vendido_en desc limit 60
      ) t), '[]'::jsonb);
end;
$$;

-- «El cliente dice que pagó»: queda pendiente hasta que Adrián lo valide en Studio.
create or replace function public.envios_reportar_pago(
  p_nv text, p_monto numeric default 0, p_medio text default '', p_foto text default '', p_nota text default '')
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v public.ventas_studio; v_foto text := btrim(coalesce(p_foto, '')); v_id uuid;
begin
  if not public.envios_puede() then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into v from public.ventas_studio s where s.nv = upper(btrim(coalesce(p_nv, ''))) and not s.eliminada;
  if not found then raise exception 'Esa venta ya no está.' using hint = 'no_existe'; end if;
  if v.finalizada or v.saldo <= 0.009 then
    raise exception 'Esta venta ya no tiene saldo pendiente.' using hint = 'sin_saldo';
  end if;
  if coalesce(p_monto, 0) <= 0 then
    raise exception 'Escribe cuánto pagó el cliente.' using hint = 'falta_monto';
  end if;
  if p_monto > v.saldo + 0.009 then
    raise exception 'El monto (S/ %) es mayor que el saldo pendiente (S/ %). Revísalo.', p_monto, v.saldo
      using hint = 'monto_mayor';
  end if;
  if v_foto <> '' then
    if v_foto !~ ('^[0-9]{4}-[0-9]{2}/' || v.nv || '-[A-Za-z0-9]{6,40}\.(jpg|png|webp)$')
       or not exists (select 1 from storage.objects o where o.bucket_id = 'envios-vouchers' and o.name = v_foto) then
      raise exception 'La foto del pago no se subió bien. Tómala otra vez.' using hint = 'falta_foto';
    end if;
  end if;
  begin
    insert into public.cobros_reportes(nv, sale_id, monto, medio, foto, nota, creado_por, creado_email)
    values (v.nv, v.sale_id, round(p_monto, 2), left(btrim(coalesce(p_medio, '')), 40), v_foto,
            left(btrim(coalesce(p_nota, '')), 300), public.envios_quien(), lower(coalesce(auth.jwt() ->> 'email', '')))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'Ya reportaste un pago de este pedido. Espera a que Adrián lo valide.' using hint = 'ya_reportado';
  end;
  return jsonb_build_object('id', v_id, 'nv', v.nv);
end;
$$;

-- Deshacer un reporte por error: 30 minutos, mientras Studio no lo haya recogido.
create or replace function public.envios_pago_deshacer(p_nv text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.envios_puede() then raise exception 'No autorizado' using errcode = '42501'; end if;
  update public.cobros_reportes r
     set estado = 'anulado', aplicado_en = now(), detalle = 'Deshecho desde la web por ' || public.envios_quien()
   where r.nv = upper(btrim(coalesce(p_nv, ''))) and r.estado = 'pendiente'
     and r.creado_en > now() - interval '30 minutes'
     and (r.creado_email = lower(coalesce(auth.jwt() ->> 'email', '')) or public.panel_es_admin());
  return found;
end;
$$;

revoke all on function public.envios_cobros() from public, anon;
revoke all on function public.envios_nuevos(integer) from public, anon;
revoke all on function public.envios_reportar_pago(text, numeric, text, text, text) from public, anon;
revoke all on function public.envios_pago_deshacer(text) from public, anon;
grant execute on function public.envios_cobros() to authenticated;
grant execute on function public.envios_nuevos(integer) to authenticated;
grant execute on function public.envios_reportar_pago(text, numeric, text, text, text) to authenticated;
grant execute on function public.envios_pago_deshacer(text) to authenticated;
