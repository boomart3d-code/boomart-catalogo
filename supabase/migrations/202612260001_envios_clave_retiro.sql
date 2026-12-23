-- Clave con la que cada cliente recoge su paquete en la agencia (Shalom / Olva). Distinta por cliente.
-- La escribe el equipo de envios desde la web; no va en el rotulo. (No es la clave interna del paquete.)
create table if not exists public.envios_retiro (
  nv text primary key check (nv ~ '^NV-[0-9]{5,}$'),
  clave text not null check (clave ~ '^[A-Za-z0-9-]{3,20}$'),
  guardada_por text not null default '',
  guardada_en timestamptz not null default now()
);
alter table public.envios_retiro enable row level security;
alter table public.envios_retiro force row level security;
revoke all on public.envios_retiro from public, anon, authenticated;

create or replace function public.envios_retiro_lista()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.envios_puede() then raise exception 'No autorizado'; end if;
  return (select coalesce(jsonb_object_agg(r.nv, r.clave), '{}'::jsonb) from public.envios_retiro r
           where r.guardada_en > now() - interval '90 days');
end $$;

-- Clave vacia = borrar.
create or replace function public.envios_retiro_guardar(p_nv text, p_clave text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_clave text := btrim(coalesce(p_clave, ''));
begin
  if not public.envios_puede() then raise exception 'No autorizado'; end if;
  if v_clave = '' then
    delete from public.envios_retiro where nv = p_nv;
    return '';
  end if;
  if v_clave !~ '^[A-Za-z0-9-]{3,20}$' then raise exception 'La clave debe tener de 3 a 20 letras o numeros.'; end if;
  if not exists (select 1 from public.envios_studio s where s.nv = p_nv and not s.eliminada) then
    raise exception 'Ese pedido ya no esta en la lista de envios.';
  end if;
  insert into public.envios_retiro (nv, clave, guardada_por, guardada_en)
  values (p_nv, v_clave, lower(coalesce(auth.jwt() ->> 'email', '')), now())
  on conflict (nv) do update set clave = excluded.clave, guardada_por = excluded.guardada_por, guardada_en = now();
  return v_clave;
end $$;

revoke all on function public.envios_retiro_lista() from public, anon;
revoke all on function public.envios_retiro_guardar(text, text) from public, anon;
grant execute on function public.envios_retiro_lista() to authenticated;
grant execute on function public.envios_retiro_guardar(text, text) to authenticated;
