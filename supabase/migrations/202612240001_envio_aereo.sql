-- Shalom por avión: el cliente lo marca al registrar sus datos de envío.
-- No toca las funciones de registro ni de pedidos: columna, una función propia y un disparador.
begin;

alter table public.customer_profile_submissions add column if not exists shalom_air boolean not null default false;
alter table public.clientes_web add column if not exists shalom_air boolean not null default false;

-- Con p_aereo guarda la elección; sin él solo la lee. Solo alcanza a los datos del dueño del token.
create or replace function public.registro_envio_aereo(p_token text, p_aereo boolean default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_hash text; v_actual boolean;
begin
  if p_token is null or length(p_token) < 32 or length(p_token) > 128 then return false; end if;
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  if p_aereo is not null then
    update public.customer_profile_submissions s set shalom_air = p_aereo
     where s.edit_token_hash = v_hash and s.revoked_at is null and s.status <> 'imported';
    update public.clientes_web w set shalom_air = p_aereo
      from public.clientes_web_tokens t where t.cliente_id = w.id and t.token_hash = v_hash;
  end if;
  select w.shalom_air into v_actual from public.clientes_web w
    join public.clientes_web_tokens t on t.cliente_id = w.id where t.token_hash = v_hash;
  if v_actual is null then
    select s.shalom_air into v_actual from public.customer_profile_submissions s where s.edit_token_hash = v_hash;
  end if;
  return coalesce(v_actual, false);
end;
$$;
revoke all on function public.registro_envio_aereo(text, boolean) from public;
grant execute on function public.registro_envio_aereo(text, boolean) to anon, authenticated;

-- El pedido de la tienda guarda una copia de los datos del cliente: se le agrega la elección.
create or replace function public._pedido_web_envio_aereo()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.cliente ->> 'delivery_method' = 'shalom' then
    new.cliente := new.cliente || jsonb_build_object('shalom_air', coalesce(
      (select w.shalom_air from public.clientes_web w where w.id = new.cliente_id), false));
  end if;
  return new;
end;
$$;
revoke all on function public._pedido_web_envio_aereo() from public, anon, authenticated;
drop trigger if exists pedido_web_envio_aereo on public.pedidos_web;
create trigger pedido_web_envio_aereo before insert on public.pedidos_web
  for each row execute function public._pedido_web_envio_aereo();

commit;
