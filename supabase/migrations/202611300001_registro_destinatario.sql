-- Registro público de clientes (/registro-cliente/): comprador y destinatario separados.
--
-- Hasta ahora el formulario capturaba UNA persona: la que compra y la que recibe. Ahora:
--   * Los datos personales de la sección 1 son los de QUIEN COMPRA (nota de venta).
--   * Con envío por indriver / shalom / olva el cliente puede marcar "El envío es para otra
--     persona" (ship_to_other) y llenar los datos de QUIEN RECIBE (recipient_*).
--     La agencia Shalom/Olva o la dirección de InDrive siguen siendo el destino de entrega
--     (de quien recibe).
--   * Con recojo no existe destinatario: ship_to_other se fuerza a false.
--
-- Cambios (todos retrocompatibles; las claves ausentes se comportan exactamente como antes):
--   1. Columnas nuevas en customer_profile_submissions (vacías / false por defecto).
--   2. registro_cliente_guardar se conserva COMPLETA (incluido el generador de códigos cortos
--      de 202610240003 y la forma de entrega Olva de 202611220001): se renombra a
--      _registro_cliente_guardar_base y una función envoltorio con el mismo nombre valida y
--      guarda solo los campos del destinatario. Una función base sigue siendo la única que
--      crea filas, códigos y eventos.
--   3. registro_clientes_admin (bandeja) devuelve también los campos nuevos.
--   4. registro_clientes_depurar borra además los datos personales del destinatario.
-- Studio lee la tabla con la clave de servicio (select=*): recibe las columnas nuevas sin
-- cambios en la RPC registro_cliente_marcar_importado.
-- Se puede aplicar más de una vez. No toca filas existentes.
begin;

alter table public.customer_profile_submissions
  add column if not exists ship_to_other boolean not null default false,
  add column if not exists recipient_name text not null default '',
  add column if not exists recipient_document_type text not null default '',
  add column if not exists recipient_document_number text not null default '',
  add column if not exists recipient_phone text not null default '',
  add column if not exists recipient_email text not null default '';

alter table public.customer_profile_submissions
  drop constraint if exists customer_profile_recipient_doc_type_check;
alter table public.customer_profile_submissions
  add constraint customer_profile_recipient_doc_type_check
  check (recipient_document_type in ('', 'dni', 'ce', 'pasaporte'));

-- Primer problema de los datos de quien recibe (texto para el cliente) o NULL si están
-- completos. Mismas reglas de documento y teléfono que el comprador; el correo es opcional.
create or replace function public._registro_cliente_destinatario_error(
  p_name text, p_phone text, p_doc_type text, p_doc_number text, p_email text
) returns text language plpgsql immutable set search_path = '' as $$
declare
  v_doc text := regexp_replace(coalesce(p_doc_number, ''), '[^A-Za-z0-9]', '', 'g');
begin
  if length(trim(coalesce(p_name, ''))) < 3 then return 'Ingresa el nombre completo de quien recibe'; end if;
  if length(coalesce(p_phone, '')) < 9 or length(p_phone) > 15 then return 'Ingresa un teléfono válido de quien recibe'; end if;
  if p_doc_type = 'dni' then
    if coalesce(p_doc_number, '') !~ '^[0-9]{8}$' then return 'El DNI de quien recibe debe tener 8 dígitos'; end if;
  elsif p_doc_type = 'ce' then
    if length(v_doc) not between 9 and 12 then return 'El carné de extranjería de quien recibe debe tener entre 9 y 12 caracteres'; end if;
  elsif p_doc_type = 'pasaporte' then
    if length(v_doc) not between 6 and 12 then return 'El pasaporte de quien recibe debe tener entre 6 y 12 caracteres'; end if;
  else
    return 'Elige el tipo de documento de quien recibe';
  end if;
  if coalesce(p_email, '') <> '' and p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$' then
    return 'Ingresa un correo válido de quien recibe o déjalo vacío';
  end if;
  return null;
end;
$$;
revoke all on function public._registro_cliente_destinatario_error(text,text,text,text,text) from public, anon, authenticated;

-- La función vigente pasa a ser la base (una sola vez; reaplicar no la vuelve a renombrar).
do $$
begin
  if to_regprocedure('public._registro_cliente_guardar_base(text,jsonb,boolean)') is null then
    alter function public.registro_cliente_guardar(text, jsonb, boolean) rename to _registro_cliente_guardar_base;
  end if;
end;
$$;
revoke all on function public._registro_cliente_guardar_base(text, jsonb, boolean) from public, anon, authenticated;

create or replace function public.registro_cliente_guardar(p_token text, p_data jsonb, p_complete boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.customer_profile_submissions%rowtype;
  r jsonb;
  v_delivery text; v_ship boolean;
  v_rname text := ''; v_rtype text := ''; v_rdoc text := ''; v_rphone text := ''; v_remail text := '';
  v_err text;
begin
  -- Entrada mal formada: la función base la rechaza con su mensaje habitual.
  if p_token is null or length(p_token) < 32 or length(p_token) > 128 or jsonb_typeof(p_data) is distinct from 'object' then
    return public._registro_cliente_guardar_base(p_token, p_data, p_complete);
  end if;

  v_delivery := lower(trim(coalesce(p_data ->> 'delivery_method', '')));
  v_ship := coalesce(p_data -> 'ship_to_other' = 'true'::jsonb, false)
            and v_delivery in ('indriver', 'shalom', 'olva');

  if v_ship then
    v_rtype := lower(trim(coalesce(p_data ->> 'recipient_document_type', '')));
    if v_rtype not in ('', 'dni', 'ce', 'pasaporte') then
      raise exception 'Datos no válidos' using errcode = '22023';
    end if;
    v_rname  := left(trim(coalesce(p_data ->> 'recipient_name', '')), 160);
    v_rphone := left(public._registro_cliente_telefono(p_data ->> 'recipient_phone'), 15);
    v_rdoc   := left(case when v_rtype = 'dni'
                          then regexp_replace(coalesce(p_data ->> 'recipient_document_number', ''), '[^0-9]', '', 'g')
                          else upper(regexp_replace(coalesce(p_data ->> 'recipient_document_number', ''), '[^A-Za-z0-9]', '', 'g')) end, 30);
    v_remail := left(lower(trim(coalesce(p_data ->> 'recipient_email', ''))), 180);
    v_err := public._registro_cliente_destinatario_error(v_rname, v_rphone, v_rtype, v_rdoc, v_remail);
    if p_complete and v_err is not null then
      raise exception '%', v_err using errcode = '22023';
    end if;
    -- Un registro ya completo no se degrada con un autoguardado cuyo destinatario quedó a medias.
    if not p_complete and v_err is not null then
      select * into v from public.customer_profile_submissions
       where edit_token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
      if found and v.status in ('complete', 'whatsapp_opened') then
        return jsonb_build_object('draft_ref', v.draft_ref, 'import_code', v.import_code, 'status', v.status,
                                  'updated_at', v.updated_at, 'kept', true);
      end if;
    end if;
  end if;

  r := public._registro_cliente_guardar_base(p_token, p_data, p_complete);

  -- La base conservó un registro completo (los datos nuevos no eran válidos): no se toca nada.
  if coalesce((r ->> 'kept')::boolean, false) then
    return r;
  end if;

  update public.customer_profile_submissions set
    ship_to_other = v_ship,
    recipient_name = v_rname, recipient_document_type = v_rtype, recipient_document_number = v_rdoc,
    recipient_phone = v_rphone, recipient_email = v_remail
  where draft_ref = r ->> 'draft_ref';

  return r;
end;
$$;
revoke all on function public.registro_cliente_guardar(text, jsonb, boolean) from public;
grant execute on function public.registro_cliente_guardar(text, jsonb, boolean) to anon, authenticated;

-- Bandeja del portal: mismas columnas de antes + comprador/destinatario separados.
drop function if exists public.registro_clientes_admin(text, text, integer);
create function public.registro_clientes_admin(p_status text default '', p_query text default '', p_limit integer default 100)
returns table(id uuid,draft_ref text,import_code text,status text,full_name text,phone text,document_type text,document_number text,email text,
 delivery_method text,local_address text,local_district text,local_reference text,shalom_name text,shalom_address text,
 shalom_department text,shalom_province text,shalom_district text,created_at timestamptz,updated_at timestamptz,completed_at timestamptz,
 whatsapp_opened_at timestamptz,imported_at timestamptz,imported_by text,
 ship_to_other boolean,recipient_name text,recipient_document_type text,recipient_document_number text,recipient_phone text,recipient_email text)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.panel_es_admin() then raise exception 'No autorizado' using errcode='42501'; end if;
  return query select s.id,s.draft_ref,s.import_code,s.status,s.full_name,s.phone,s.document_type,s.document_number,s.email,
    s.delivery_method,s.local_address,s.local_district,s.local_reference,s.shalom_name,s.shalom_address,s.shalom_department,
    s.shalom_province,s.shalom_district,s.created_at,s.updated_at,s.completed_at,s.whatsapp_opened_at,s.imported_at,s.imported_by,
    s.ship_to_other,s.recipient_name,s.recipient_document_type,s.recipient_document_number,s.recipient_phone,s.recipient_email
  from public.customer_profile_submissions s
  where (coalesce(p_status,'')='' or s.status=p_status)
    and (coalesce(trim(p_query),'')='' or concat_ws(' ',s.full_name,s.phone,s.document_number,s.email,s.import_code,s.draft_ref,
                                                    s.recipient_name,s.recipient_phone,s.recipient_document_number) ilike '%'||trim(p_query)||'%')
  order by s.updated_at desc limit least(greatest(coalesce(p_limit,100),1),250);
end;
$$;
revoke all on function public.registro_clientes_admin(text,text,integer) from public,anon;
grant execute on function public.registro_clientes_admin(text,text,integer) to authenticated;

-- Depuración: igual que antes, y el vencido pierde también los datos de quien recibe.
create or replace function public.registro_clientes_depurar()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n_borradores int; n_vencidos int; n_importados int; n_antiguos int;
begin
  delete from public.customer_profile_submissions
   where status = 'draft' and updated_at < now() - interval '7 days';
  get diagnostics n_borradores = row_count;

  update public.customer_profile_submissions
     set status = 'expired', updated_at = now(),
         full_name = '', phone = '', document_type = '', document_number = '', email = '', delivery_method = '',
         local_address = '', local_district = '', local_reference = '',
         shalom_name = '', shalom_address = '', shalom_department = '', shalom_province = '', shalom_district = '',
         ship_to_other = false, recipient_name = '', recipient_document_type = '', recipient_document_number = '',
         recipient_phone = '', recipient_email = ''
   where status in ('complete', 'whatsapp_opened') and coalesce(completed_at, updated_at) < now() - interval '30 days';
  get diagnostics n_vencidos = row_count;

  delete from public.customer_profile_submissions
   where status = 'imported' and coalesce(imported_at, updated_at) < now() - interval '90 days';
  get diagnostics n_importados = row_count;

  delete from public.customer_profile_submissions
   where status in ('expired', 'revoked') and updated_at < now() - interval '90 days';
  get diagnostics n_antiguos = row_count;

  return jsonb_build_object('borradores_borrados', n_borradores, 'vencidos', n_vencidos,
                            'importados_borrados', n_importados, 'antiguos_borrados', n_antiguos);
end;
$$;
revoke all on function public.registro_clientes_depurar() from public, anon, authenticated;
grant execute on function public.registro_clientes_depurar() to service_role;

commit;
