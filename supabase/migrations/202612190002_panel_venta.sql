-- Registrar una venta desde el teléfono de Adrián (boomart.pe/panel/venta/, pedido del 19-dic-2026).
--
-- Cuando el cliente no compra por la web (negocia por WhatsApp, paga y manda su código de registro),
-- Adrián arma el pedido desde el teléfono: elige el registro del cliente, productos del catálogo web o
-- uno personalizado, descuento, pago recibido y plazo. Se guarda como un PEDIDO WEB más (código W-XXXXX,
-- origen 'panel'), así Studio lo recibe en «Pedidos web por validar» y lo convierte en venta igual que
-- una compra de la web. El pago lo recibió Adrián en persona: queda como verificado.
--
-- Solo la cuenta administradora (panel_es_admin). Nada de esto es visible para anon ni para Mónica.

alter table public.pedidos_web alter column cliente_id drop not null;
alter table public.pedidos_web add column if not exists origen text not null default 'web';
alter table public.pedidos_web drop constraint if exists pedidos_web_origen_check;
alter table public.pedidos_web add constraint pedidos_web_origen_check check (origen in ('web', 'panel'));
-- Datos que la web no tiene: plazo de entrega, fecha acordada, descuento manual, nota y fotos de
-- productos personalizados. Studio los lee al validar.
alter table public.pedidos_web add column if not exists extras jsonb not null default '{}'::jsonb;

-- Registros de clientes para elegir en el teléfono: por código, nombre, teléfono o documento; sin
-- búsqueda, los últimos 30 días. Nunca los revocados.
create or replace function public.panel_registros(p_buscar text default '')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_q text := btrim(coalesce(p_buscar, '')); v_digits text := regexp_replace(btrim(coalesce(p_buscar, '')), '\D', '', 'g');
begin
  if not public.panel_es_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.updated_at desc)
      from (
        select s.import_code, s.status, s.full_name, s.phone, s.document_type, s.document_number, s.email,
               s.delivery_method, s.local_address, s.local_district, s.local_reference,
               s.shalom_name, s.shalom_address, s.shalom_department, s.shalom_province, s.shalom_district,
               s.ship_to_other, s.recipient_name, s.recipient_document_type, s.recipient_document_number,
               s.recipient_phone, s.recipient_email, s.updated_at, s.imported_at
          from public.customer_profile_submissions s
         where s.revoked_at is null and coalesce(s.import_code, '') <> ''
           and s.status in ('complete', 'whatsapp_opened', 'imported')
           and (
             (v_q = '' and s.updated_at > now() - interval '30 days')
             or (v_q <> '' and (
                  upper(s.import_code) = upper(v_q)
                  or (length(replace(v_q, '-', '')) >= 4
                      and upper(replace(s.import_code, '-', '')) like '%' || upper(replace(replace(v_q, '-', ''), ' ', '')) || '%')
                  or s.full_name ilike '%' || v_q || '%'
                  or (length(v_digits) >= 6 and (regexp_replace(coalesce(s.phone, ''), '\D', '', 'g') like '%' || v_digits || '%'
                                                 or coalesce(s.document_number, '') like '%' || v_digits || '%')))))
         order by s.updated_at desc
         limit 30
      ) x), '[]'::jsonb);
end;
$$;

-- Crea el pedido. p jsonb:
--   registro: código BA-XXXX-XXXX del registro del cliente (obligatorio)
--   items: [{id, nombre, variante, variante_clave, precio, cantidad, foto}]  (id vacío = personalizado)
--   descuento, pago_monto, pago_medio (yape|plin|bcp|interbank|efectivo), plazo, fecha_entrega (YYYY-MM-DD), nota
create or replace function public.panel_venta_crear(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.customer_profile_submissions; v_items jsonb := '[]'::jsonb; it jsonb;
  v_qty integer; v_price numeric; v_sub numeric := 0; v_desc numeric; v_total numeric; v_pago numeric;
  v_medio text; v_label text; v_code text; v_destino text; v_method text; v_cliente jsonb; v_fecha date;
  v_alfabeto text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; v_try integer := 0; v_id uuid;
begin
  if not public.panel_es_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into s from public.customer_profile_submissions x
   where upper(x.import_code) = upper(btrim(coalesce(p ->> 'registro', ''))) and x.revoked_at is null;
  if not found then raise exception 'No encuentro ese código de registro.' using hint = 'registro'; end if;

  if jsonb_typeof(p -> 'items') <> 'array' or jsonb_array_length(p -> 'items') < 1 or jsonb_array_length(p -> 'items') > 40 then
    raise exception 'Agrega al menos un producto.' using hint = 'items';
  end if;
  for it in select * from jsonb_array_elements(p -> 'items') loop
    v_qty := greatest(1, least(999, coalesce((it ->> 'cantidad')::integer, 1)));
    v_price := round(coalesce((it ->> 'precio')::numeric, -1), 2);
    if v_price < 0 or v_price > 100000 then raise exception 'Precio inválido en «%».', it ->> 'nombre' using hint = 'items'; end if;
    if length(btrim(coalesce(it ->> 'nombre', ''))) < 2 then raise exception 'Falta el nombre de un producto.' using hint = 'items'; end if;
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'id', left(btrim(coalesce(it ->> 'id', '')), 120),
      'nombre', left(btrim(it ->> 'nombre'), 200),
      'variante', left(btrim(coalesce(it ->> 'variante', '')), 120),
      'variante_clave', left(btrim(coalesce(it ->> 'variante_clave', '')), 60),
      'precio', v_price, 'cantidad', v_qty, 'subtotal', round(v_price * v_qty, 2),
      'foto', left(btrim(coalesce(it ->> 'foto', '')), 300),
      'personalizado', btrim(coalesce(it ->> 'id', '')) = ''));
    v_sub := v_sub + round(v_price * v_qty, 2);
  end loop;

  v_desc := round(greatest(0, coalesce((p ->> 'descuento')::numeric, 0)), 2);
  if v_desc > v_sub then raise exception 'El descuento es mayor que el total.' using hint = 'descuento'; end if;
  v_total := v_sub - v_desc;
  v_pago := round(greatest(0, coalesce((p ->> 'pago_monto')::numeric, 0)), 2);
  if v_pago > v_total + 0.009 then raise exception 'El pago es mayor que el total.' using hint = 'pago'; end if;
  v_medio := lower(btrim(coalesce(p ->> 'pago_medio', '')));
  if v_pago > 0 and v_medio not in ('yape', 'plin', 'bcp', 'interbank', 'efectivo') then
    raise exception 'Elige el medio de pago.' using hint = 'pago';
  end if;
  v_label := case v_medio when 'yape' then 'Yape' when 'plin' then 'Plin' when 'bcp' then 'Transferencia BCP'
                          when 'interbank' then 'Transferencia Interbank' when 'efectivo' then 'Efectivo' else '' end;
  begin
    v_fecha := nullif(btrim(coalesce(p ->> 'fecha_entrega', '')), '')::date;
  exception when others then
    raise exception 'Fecha de entrega inválida.' using hint = 'fecha';
  end;

  v_method := lower(coalesce(s.delivery_method, ''));
  v_destino := case
    when v_method = 'indriver' then 'Envío local (InDrive) — ' || concat_ws(' — ', nullif(s.local_district, ''), nullif(s.local_address, ''), nullif(s.local_reference, ''))
    when v_method in ('shalom', 'olva') then (case v_method when 'olva' then 'Olva' else 'Shalom' end) || ' — '
         || concat_ws(' / ', nullif(s.shalom_department, ''), nullif(s.shalom_province, ''), nullif(s.shalom_district, ''))
         || coalesce(' — ' || nullif(s.shalom_name, ''), '')
    when v_method = 'pickup' then 'Recojo en tienda'
    else '' end;
  -- Mismas claves que el registro web: Studio las traduce con registration_to_customer_fields.
  v_cliente := jsonb_build_object(
    'full_name', s.full_name, 'phone', s.phone, 'document_type', s.document_type, 'document_number', s.document_number,
    'email', s.email, 'delivery_method', s.delivery_method, 'local_address', s.local_address,
    'local_district', s.local_district, 'local_reference', s.local_reference, 'shalom_name', s.shalom_name,
    'shalom_address', s.shalom_address, 'shalom_department', s.shalom_department, 'shalom_province', s.shalom_province,
    'shalom_district', s.shalom_district, 'import_code', s.import_code,
    'ship_to_other', coalesce(s.ship_to_other, false), 'recipient_name', s.recipient_name,
    'recipient_document_type', s.recipient_document_type, 'recipient_document_number', s.recipient_document_number,
    'recipient_phone', s.recipient_phone, 'recipient_email', s.recipient_email);

  loop
    v_try := v_try + 1;
    v_code := 'W-' || (select string_agg(substr(v_alfabeto, 1 + floor(random() * length(v_alfabeto))::int, 1), '')
                         from generate_series(1, 5));
    exit when not exists (select 1 from public.pedidos_web w where w.codigo = v_code);
    if v_try > 20 then raise exception 'No se pudo generar el código del pedido.'; end if;
  end loop;

  insert into public.pedidos_web(codigo, cliente_id, estado, items, subtotal, descuento, total, cupon, metodo_pago,
                                 metodo_pago_label, modalidad, monto_a_pagar, pago_con_tarjeta, destino, cliente,
                                 alertas, pago_verificado, pago_pasarela, origen, extras)
  values (v_code, null, 'por_validar', v_items, v_sub, v_desc, v_total, false, v_medio, v_label,
          case when v_pago >= v_total - 0.009 then 'total' else 'adelanto' end, v_pago, false, left(v_destino, 400),
          v_cliente, '{}', v_pago > 0, 'panel', 'panel',
          jsonb_build_object('plazo', left(btrim(coalesce(p ->> 'plazo', '')), 120),
                             'fecha_entrega', v_fecha,
                             'descuento_manual', v_desc,
                             'nota', left(btrim(coalesce(p ->> 'nota', '')), 500),
                             'registrado_por', lower(coalesce(auth.jwt() ->> 'email', ''))))
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'codigo', v_code, 'subtotal', v_sub, 'descuento', v_desc, 'total', v_total,
                            'pagado', v_pago, 'saldo', v_total - v_pago, 'cliente', v_cliente, 'items', v_items,
                            'destino', v_destino, 'creado_en', now());
end;
$$;

-- Fotos de productos personalizados (públicas: van en el PDF y Studio las descarga).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('panel-productos', 'panel-productos', true, 4000000, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
drop policy if exists panel_productos_subir on storage.objects;
create policy panel_productos_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'panel-productos' and public.panel_es_admin()
              and name ~ '^[0-9]{4}-[0-9]{2}/[A-Za-z0-9-]{6,60}\.(jpg|png|webp)$');

revoke all on function public.panel_registros(text) from public, anon;
revoke all on function public.panel_venta_crear(jsonb) from public, anon;
grant execute on function public.panel_registros(text) to authenticated;
grant execute on function public.panel_venta_crear(jsonb) to authenticated;
