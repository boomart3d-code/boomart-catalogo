-- De dónde llegó cada cliente: lo que tocó al registrarse (opcional) y lo que ya sabía el contador de la web.
-- Se guarda solo la etiqueta (instagram, google, ...); nunca el identificador del navegador.
create table if not exists public.origen_clientes (
  telefono text primary key check (telefono ~ '^[0-9]{7,15}$'),
  elegido text not null default '' check (elegido in ('', 'instagram', 'tiktok', 'facebook', 'youtube', 'google', 'ia', 'recomendado', 'cliente')),
  detectado text not null default '' check (detectado in ('', 'instagram', 'tiktok', 'facebook', 'youtube', 'google', 'ia', 'recomendado', 'amigo_secreto', 'anuncio_meta', 'otro')),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
alter table public.origen_clientes enable row level security;
alter table public.origen_clientes force row level security;
revoke all on public.origen_clientes from public, anon, authenticated;
grant select on public.origen_clientes to service_role;

create index if not exists web_eventos_vid_idx on public.web_eventos (vid, creado);

create or replace function public._origen_etiqueta(p_fuente text, p_landing text)
returns text language sql immutable set search_path = '' as $$
  select case
    when f in ('ig', 'instagram') then 'instagram'
    when f in ('tiktok', 'tt') then 'tiktok'
    when f in ('facebook', 'fb') then 'facebook'
    when f in ('youtube', 'yt', 'youtube.com', 'm.youtube.com', 'youtu.be') then 'youtube'
    when f in ('google', 'bing', 'yahoo', 'duckduckgo', 'ecosia') then 'google'
    when f in ('chatgpt', 'chatgpt_ads', 'ia') then 'ia'
    when f = 'meta' then 'anuncio_meta'
    when f = 'compartir' then 'recomendado'
    when f in ('amigo-secreto', 'amigo_secreto') or l like '/amigo-secreto%' then 'amigo_secreto'
    -- Visitas directas y enlaces que mandamos nosotros no dicen cómo nos conoció.
    when f in ('', 'directo', 'whatsapp', 'l.wl.co', 'suscripcion', 'campana') or f like 'correo%' then null
    else 'otro' end
  from (select lower(coalesce(p_fuente, '')) f, lower(coalesce(p_landing, '')) l) x;
$$;
revoke all on function public._origen_etiqueta(text, text) from public, anon, authenticated;

create or replace function public.origen_guardar(p_token text, p_elegido text default '', p_vid text default '')
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_hash text; v_tel text; v_eleg text := lower(btrim(coalesce(p_elegido, ''))); v_det text := '';
begin
  if p_token is null or length(p_token) < 32 or length(p_token) > 128 then return false; end if;
  if v_eleg not in ('instagram', 'tiktok', 'facebook', 'youtube', 'google', 'ia', 'recomendado', 'cliente') then v_eleg := ''; end if;
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select s.phone into v_tel from public.customer_profile_submissions s
   where s.edit_token_hash = v_hash and s.completed_at is not null and s.revoked_at is null;
  if v_tel is null then
    select w.phone into v_tel from public.clientes_web w join public.clientes_web_tokens t on t.cliente_id = w.id where t.token_hash = v_hash;
  end if;
  v_tel := public._registro_cliente_telefono(v_tel);
  if coalesce(v_tel, '') !~ '^[0-9]{7,15}$' then return false; end if;

  if coalesce(p_vid, '') ~ '^[A-Za-z0-9_-]{8,64}$' then
    select x.e into v_det from (
      select public._origen_etiqueta(e.fuente, e.landing) e, e.creado from public.web_eventos e where e.vid = p_vid) x
     where x.e is not null order by x.creado limit 1;
  end if;
  v_det := coalesce(v_det, '');
  if v_eleg = '' and v_det = '' then return false; end if;

  -- Cuenta el primer contacto: lo detectado no se pisa y «ya era cliente» no borra una respuesta anterior.
  insert into public.origen_clientes as o (telefono, elegido, detectado) values (v_tel, v_eleg, v_det)
  on conflict (telefono) do update set
    elegido = case when excluded.elegido = '' or (excluded.elegido = 'cliente' and o.elegido <> '') then o.elegido else excluded.elegido end,
    detectado = case when o.detectado = '' then excluded.detectado else o.detectado end,
    actualizado_en = now();
  return true;
end;
$$;
revoke all on function public.origen_guardar(text, text, text) from public;
grant execute on function public.origen_guardar(text, text, text) to anon, authenticated;
